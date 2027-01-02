import { Chess } from 'chess.js';
import type { BotOptions } from './BotControls';
import { galleryKey, galleryShareUrl, type GalleryEntry } from './gallery-format';
import { validateProject, type GameState, type Project, type Side } from './model';
import { validateRuleViewMove } from './rule-view-move';

type Edition = Pick<GalleryEntry, 'id' | 'revision'>;
export type Position = { state: GameState; limit?: number };
export type SavedSession = { id: string; frames: GameState[]; cursor: number; options: BotOptions | null; paused: boolean };
const side = (value: unknown): value is Side => value === 'white' || value === 'black';
const validLimit = (n: number) => Number.isInteger(n) && n >= 1 && n <= 99;
const invalid = () => new Error('局面数据无效，或与此作品版本不符。');
const maxPositionBytes = 256_000;

function validateData(value: unknown, depth = 0) {
  if (depth > 40 || (typeof value === 'number' && !Number.isFinite(value))) throw invalid();
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw invalid();
    validateData(child, depth + 1);
  }
}

// Only the trusted, versioned gallery project supplies code and definitions.
// The fragment can carry a board position and game-specific JSON, never a project.
function readHistory(project: Project, moves: GameState['history']) {
  return moves.map(m => {
    if (!m || !side(m.side) || typeof m.text !== 'string' || m.text.length > 10000) throw invalid();
    return { ...validateRuleViewMove(m, project), text: m.text, side: m.side };
  });
}

function validateState(project: Project, state: GameState, verifiedHistory?: GameState['history']): GameState {
  if (!state || !side(state.turn) || !(state.winner === null || side(state.winner) || state.winner === 'draw') ||
    !Array.isArray(state.history) || state.history.length > 4096 || !state.data || typeof state.data !== 'object' || Array.isArray(state.data)) throw invalid();
  validateData(state.data);
  if (JSON.stringify(state.data).length > 50_000) throw invalid();
  const pieces = validateProject({...project, pieces: state.pieces}).pieces;
  const history = verifiedHistory || readHistory(project, state.history);
  const result: GameState = { pieces, turn: state.turn, winner: state.winner, data: state.data, history };
  if (project.rules.engine === 'chess') {
    const {fen, fenHistory} = state;
    if (typeof fen !== 'string' || !Array.isArray(fenHistory) || fenHistory.length !== history.length + 1 ||
      fenHistory.at(-1) !== fen || fenHistory.some(f => typeof f !== 'string' || f.length > 160)) throw invalid();
    const chess = new Chess(fen);
    const board = chess.board().flat().filter(p => p !== null);
    if ((chess.turn() === 'w') !== (state.turn === 'white') || board.length !== pieces.length || !pieces.every(p => {
      const cell = board.find(x => x.square === String.fromCharCode(97 + p.col) + (8 - p.row));
      return cell && cell.type === p.type && (cell.color === 'w') === (p.side === 'white');
    })) throw invalid();
    result.fen = fen;
    result.fenHistory = fenHistory;
  }
  return result;
}

function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function positionBytes(entry: Edition, state: GameState, limit?: number) {
  if (limit !== undefined && (!validLimit(limit) || state.winner)) throw new Error('请选择未结束的局面，并填写 1–99 的整数步数。');
  const bytes = new TextEncoder().encode(JSON.stringify({ version: 1, game: galleryKey(entry), state, limit }));
  if (bytes.length > maxPositionBytes) throw new Error('局面过大，请在回放中选择较早的一步。');
  return bytes;
}

export function encodePosition(entry: Edition, state: GameState, limit?: number) {
  return 'p' + toBase64(positionBytes(entry, state, limit));
}

export async function positionUrl(pageUrl: string, entry: GalleryEntry, state: GameState, limit?: number) {
  const bytes = positionBytes(entry, state, limit);
  let token: string;
  if (typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    token = 'z' + toBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
  } else token = 'p' + toBase64(bytes);
  return galleryShareUrl(pageUrl, entry) + '?play=' + token;
}

async function inflate(bytes: Uint8Array<ArrayBuffer>) {
  if (typeof DecompressionStream === 'undefined') throw new Error('此浏览器不支持压缩局面，请使用新版浏览器打开。');
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const output = new Uint8Array(maxPositionBytes);
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) return output.subarray(0, size);
    if (size + value.length > maxPositionBytes) { await reader.cancel(); throw invalid(); }
    output.set(value, size);
    size += value.length;
  }
}

export async function decodePosition(entry: Edition, project: Project, token: string): Promise<Position> {
  if (!token || token.length > 350_000 || !/^[pz][\w-]+$/.test(token)) throw invalid();
  const bytes = Uint8Array.from(atob(token.slice(1).replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  const data = token[0] === 'z' ? await inflate(bytes) : bytes;
  if (data.length > maxPositionBytes) throw invalid();
  const payload = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(data));
  if (payload?.version !== 1 || payload.game !== galleryKey(entry)) throw invalid();
  const state = validateState(project, payload.state);
  const { limit } = payload;
  if (limit !== undefined && (!validLimit(limit) || state.winner)) throw invalid();
  return { state, limit };
}

export function challengeProgress(start: GameState, current: GameState, limit: number) {
  const used = current.history.slice(start.history.length).filter(move => move.side === start.turn).length;
  const passed = current.winner === start.turn && used <= limit;
  return { used, passed, done: !!current.winner || used >= limit };
}

const saveKey = (entry: Edition) => 'chess-studio:gallery-play:1:' + galleryKey(entry);
const maxSaveSize = 800_000;
// Store one move per frame. Never re-run random or custom moves to reconstruct earlier boards.
type Frame = Omit<GameState, 'history' | 'fenHistory' | 'pieces'> & {pieces: number[]; positionRange?: [number,number]};
type PackedGame = Omit<SavedSession, 'frames'> & {
  positionLog?: string[];
  dictionary: GameState['pieces']; frames: Frame[]; history: GameState['history']; fenHistory?: string[]; steps: number;
};

function pack(session: SavedSession): PackedGame {
  const end = session.frames.at(-1)!;
  if (end.history.length > 4096) throw invalid();
  // Piece placements repeat across most frames, especially on large boards.
  const dictionary: GameState['pieces'] = [];
  const placements = new Map<string,number>();
  const packPiece = (piece: GameState['pieces'][number]) => {
    const token = JSON.stringify(piece);
    const old = placements.get(token);
    if (old !== undefined) return old;
    const index = dictionary.push(piece) - 1;
    placements.set(token,index);
    return index;
  };
  // A visual game appends at most one repetition key per step. Share
  // overlapping history across snapshots, including undo and redo frames.
  const positionLog:string[]=[];
  function packFrame({pieces,turn,winner,data,fen}:GameState):Frame {
    const frame:Frame={pieces:pieces.map(packPiece),turn,winner,data,fen};
    const visual=data.visual as {positions?:unknown}|undefined;
    const keys=visual?.positions;
    if (!Array.isArray(keys)||!keys.length||keys.length>4097||!keys.every(k=>typeof k==='string')) return frame;
    const previous=positionLog.length-keys.length;
    const same=previous>=0 && keys.every((k,i)=>k===positionLog[previous+i]);
    if (!same) {
      const offset=previous+1;
      if (offset>=0 && keys.every((k,i)=>i===keys.length-1 || k===positionLog[offset+i]))
        positionLog.push(keys[keys.length-1]);
      else positionLog.push(...keys);
    }
    frame.positionRange=[positionLog.length-keys.length,positionLog.length];
    frame.data={...data,visual:{...visual,positions:undefined}};
    return frame;
  }
  const frames=session.frames.map(packFrame);
  return {
    ...session, dictionary, frames, ...(positionLog.length?{positionLog}:{}),
    steps: session.frames[session.cursor].history.length,
    history: end.history, fenHistory: end.fenHistory,
  };
}

function readSlots(entry: Edition): PackedGame[] {
  const raw = localStorage.getItem(saveKey(entry));
  if (!raw || raw.length > maxSaveSize) return [];
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed) || parsed.length > 2 || parsed.some(s => !s || typeof s.id !== 'string' || !Number.isInteger(s.steps) || s.steps < 0)) return [];
  return parsed;
}

export function savedGame(entry: Edition): {steps:number} | null {
  try {
    const latest = readSlots(entry)[0];
    return latest ? {steps: latest.steps} : null;
  } catch { return null; }
}

export function otherGame(entry: Edition, id: string) {
  try { return readSlots(entry).find(s => s.id !== id)?.id; }
  catch { return undefined; }
}

export function saveSession(entry: Edition, session: SavedSession) {
  const current = pack(session);
  const previous = readSlots(entry).find(s => s.id !== current.id);
  const serialized = JSON.stringify(previous ? [current, previous] : [current]);
  if (serialized.length > maxSaveSize) throw new Error('本局记录过长，已暂停自动存档。');
  localStorage.setItem(saveKey(entry), serialized);
}

export function loadSession(entry: Edition, project: Project, id?: string): SavedSession {
  const packed = readSlots(entry).find(s => !id || s.id === id);
  if (!packed) throw new Error('未找到此版本的本机存档。');
  const { options, paused, frames, cursor, history, fenHistory, dictionary } = packed;
  if (!Array.isArray(frames) || !Array.isArray(dictionary) || !Array.isArray(history) || !frames[cursor] || !Number.isInteger(cursor) ||
    frames.length !== history.length + 1 || frames.length > 4097 || packed.steps !== cursor ||
    typeof paused !== 'boolean' || (options !== null && (!side(options.humanSide) || !['watch','human'].includes(options.mode) ||
    !['easy','normal','hard'].includes(options.difficulty)))) throw invalid();
  const checked = readHistory(project, history);
  const states = frames.map((frame, index) => {
    const moves = checked.slice(0, index);
    const pieces = frame.pieces.map(key => dictionary[key]);
    let data=frame.data;
    if (frame.positionRange!==undefined) {
      const log=packed.positionLog;
      if (!Array.isArray(log)||!Array.isArray(frame.positionRange)||!data?.visual||typeof data.visual!=='object') throw invalid();
      const [start,end]=frame.positionRange;
      if (!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>log.length||end-start>4097) throw invalid();
      const positions=log.slice(start,end);
      if (!positions.every(k=>typeof k==='string')) throw invalid();
      data={...data,visual:{...data.visual,positions}};
    }
    return validateState(project, {...frame, data, pieces, history:moves, fenHistory:fenHistory?.slice(0,index+1)}, moves);
  });
  return { id: packed.id, frames: states, cursor, options, paused };
}
