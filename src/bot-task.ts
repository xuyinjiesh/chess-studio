import type { Project, GameState, Side, Cell } from './model';
import type { BoardTopology } from './board-geometry';
import type { SearchAdapter, SearchLimits, SearchResult, searchGame } from './bot-search';
import type { BotStrategy, withStrategy } from './bot-strategy';

export interface BotTask {
  project: Project;
  state: GameState;
  limits: SearchLimits;
  baseline?: BotStrategy;
  trial?: { candidate: BotStrategy; side: Side; maxPlies: number };
}
export type TrialResult = { side: Side; winner: GameState['winner']; moves: string[] };

// One worker per game. Both opponents share the exact same rule adapter,
// search budget and starting position. Assign controllers by turn, not ply.
export async function runBotTask(base: SearchAdapter, topology: BoardTopology, job: BotTask,
  decorate: typeof withStrategy, search: typeof searchGame): Promise<SearchResult | TrialResult> {
  const { project, limits, trial } = job;
  let state = job.state;
  const baseline = decorate(base, project, topology, job.baseline);
  if (!trial) return search(baseline, state, limits);
  const candidate = decorate(base, project, topology, trial.candidate);
  const moves: string[] = [];
  const cell = (c: Cell) => String.fromCharCode(97 + c.col) + (project.board.rows - c.row);
  while (!state.winner && moves.length < trial.maxPlies) {
    const opponent = state.turn === trial.side ? candidate : baseline;
    const { move } = await search(opponent, state, limits);
    if (!move) break;
    moves.push((state.turn === 'white' ? 'W ' : 'B ') + (move.action ? move.action + ':' : '') +
      (move.from ? cell(move.from) + '-' : '') + cell(move.to) + (move.promotion || ''));
    state = await base.play(state, move);
  }
  if (!moves.length) throw new Error('初始局面没有合法走法，请先检查规则和布局。');
  return { side: trial.side, winner: state.winner, moves };
}

export function validateTrial(value: unknown, trial: NonNullable<BotTask['trial']>): TrialResult {
  const v = value as TrialResult | undefined;
  if (!v || v.side !== trial.side || ![null, 'white', 'black', 'draw'].includes(v.winner) ||
      !Array.isArray(v.moves) || !v.moves.length || v.moves.length > trial.maxPlies ||
      !v.moves.every(s => typeof s === 'string' && /^[WB] (?:[a-z0-9-]{1,64}:)?(?:[a-x]\d{1,2}-)?[a-x]\d{1,2}[qrbn]?$/.test(s)))
    throw new Error('试对弈返回了无效结果。');
  return { side: trial.side, winner: v.winner, moves: [...v.moves] };
}
