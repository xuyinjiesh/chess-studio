import {freeStep,startFree,type FreePosition} from './free-play';
import {useFreeTable,useSteps} from './DesignDesk';
import { useTableFit } from './useTableFit';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Hand, ArrowLeft, RotateCcw, Undo2, Redo2, Maximize, Minimize, Users, Share2, Pause, ArrowRight, ChevronLeft, ChevronRight, Trophy, Copy, Download, Play } from 'lucide-react';
import { CustomRulePanel, useCustomPlay } from './custom-play';
import { PieceIcon } from './Board';
import { playBoardSound, playMoveSound } from './board-audio';
import { SoundToggle } from './SoundToggle';
import { BoardLegend } from './BoardTerrain';
import { BoardTable } from './BoardTable';
import {hasPieceBoxes} from './piece-box';
import { BotSetup, BotStatus, botControlsSide, type BotOptions } from './BotControls';
import { Modal } from './components';
import { applyMove, hints } from './engine';
import { chooseBotMove } from './bot';
import { navigateGameHistory } from './bot-history';
import { sameCell, sideLabel, uid, type Cell, type GameState, type Move, type Project } from './model';
import type { SearchResult } from './bot-search';
import { challengeProgress, decodePosition, loadSession, otherGame, positionUrl, saveSession, type SavedSession } from './gallery-session';
import { galleryHash, galleryShareUrl, type GalleryEntry } from './gallery-format';
import { downloadJson } from './gallery-client';
import { BookmarkButton } from './GalleryGrid';
import { GalleryRules } from './GalleryRules';
import { challengeFor } from './gallery-discovery';
import './gallery-session.css';
import './gallery-game.css';

const panels={game:'对局',rules:'规则',pieces:'图鉴',more:'更多'} as const;
type Panel=keyof typeof panels;

type PlayerProps = {
  project: Project; initial: GameState; versions: GalleryEntry[]; isFavorite:boolean; toggle:()=>void;
  onCopy:(project:Project,type?:string)=>void; onOnline:(project:Project)=>void;
  entry: GalleryEntry; launch: 'new' | 'resume' | 'shared'; shared?: string;
};

function freshGame(state: GameState, options: BotOptions | null): SavedSession {
  return { id: uid(), frames: [state], cursor: 0, paused: false, options };
}

type Loaded = { game: SavedSession; restored?:boolean; temporary: boolean; limit?: number };
export function GalleryPlayer(props: PlayerProps) {
  const { launch, shared, project, entry, initial } = props;
  const [load, setLoad] = useState<Loaded>();
  const [generation, setGeneration] = useState(0);
  function switchGame(next: Loaded) {
    setGeneration(n => n + 1);
    setLoad(next);
  }
  const [error, setError] = useState('');
  // Opening the guide and returning to the same edition must not restart the match.
  useEffect(() => {
    let current = true;
    setLoad(undefined); setError('');
    async function open() {
      if (launch === 'shared') {
        const {state, limit} = await decodePosition(entry, project, shared || '');
        const game = freshGame(state, limit ? {mode: 'human', humanSide: state.turn, difficulty: 'normal'} : null);
        if (current) setLoad({game, limit, temporary: true});
      } else {
        const game = launch === 'resume' ? loadSession(entry, project) : freshGame(initial, null);
        if (current) setLoad({game, temporary:false, restored:launch==='resume'});
      }
    }
    void open().catch(() => {
      if (current) setError(launch === 'shared' ? '无法读取分享局面，请检查链接是否完整、版本是否正确，或使用新版浏览器。' : '无法读取本机存档，可以开始新局。');
    });
    return () => { current = false; };
  }, [launch, shared, entry.id, entry.revision]);
  if (!load) return <div className="gallery-empty" role="status">
    {error ? <><p>{error}</p>{launch==='shared'?<a className="button" href={galleryHash(entry)}>打开普通对局</a>:
        <button className="button" onClick={()=>switchGame({game:freshGame(initial,null),temporary:false})}>开始新局</button>}
        <a href={galleryHash()} className="gallery-back">返回广场</a></> : '正在加载棋局…'}
  </div>;
  return <Match key={generation} {...props} {...load} switchGame={switchGame}/>;
}

function Match({ project, entry, game, restored, temporary, limit, versions, isFavorite, toggle, onCopy, onOnline, switchGame }: PlayerProps & Loaded & { switchGame: (load: Loaded) => void }) {
  const start = game.frames[0];
  const [panel,setPanel]=useState<Panel>('game');
  const [inspected,setInspected]=useState<Cell>();
  const [expanded,setExpanded]=useState(false);
  const guideOpen=panel!=='game';
  const info=useRef<HTMLDivElement>(null);
  function openPanel(next:Panel,cell?:Cell){
    setExpanded(false);
    setPanel(next);
    setInspected(next==='pieces'?cell:undefined);
    setAutoReplay(false);
    info.current?.scrollTo(0,0);
  }
  useEffect(()=>{
    if(!guideOpen&&!expanded)return;
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!document.querySelector('[role="dialog"]')){
        e.preventDefault();openPanel('game');
      }
    };
    document.addEventListener('keydown',escape,true);
    return ()=>document.removeEventListener('keydown',escape,true);
  },[guideOpen,expanded]);
  // Opening a save must not write it back until something changes.
  const pristine=useRef(restored);
  const [saveId, setSaveId] = useState(game.id);
  const [live, setState] = useState(game.frames[game.cursor]), [selected, setSelected] = useState<Cell>();
  const [options, setOptions] = useState(game.options), [paused, setPaused] = useState(game.paused), [thinking, setThinking] = useState(false);
  const [sharing, setSharing] = useState<'position' | 'challenge'>(), [replay, setReplay] = useState<number>();
  const [autoReplay, setAutoReplay] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [alternate, setAlternate] = useState(() => temporary ? undefined : otherGame(entry, saveId));
  const past = useRef(game.frames.slice(0, game.cursor)), future = useRef(game.frames.slice(game.cursor + 1).reverse());
  const frames = [...past.current, live, ...future.current.slice().reverse()];
  const state = replay === undefined ? live : frames[replay];
  const progress = limit ? challengeProgress(start, state, limit) : undefined;
  const [free,setFree]=useState<FreePosition>();
  const locked = !!free || guideOpen || replay !== undefined || !!progress?.done || !!state.winner;
  const current = useRef(live), revision = useRef(0), pending = useRef<AbortController | null>(null), search = useRef<AbortController | null>(null);
  useEffect(() => {
    if(pristine.current && live===game.frames[game.cursor] && options===game.options && paused===game.paused)return;
    pristine.current=false;
    if (temporary || (!live.history.length && !future.current.length)) return;
    try {
      saveSession(entry, {
        id: saveId, cursor: past.current.length, frames: [...past.current, live, ...future.current.slice().reverse()], options, paused
      });
      setSaveError('');
      setAlternate(otherGame(entry, saveId));
    } catch {
      setSaveError('存储空间不足或不可用，本局进度未保存。可通过分享局面保留当前棋局。');
    }
  }, [live, options, paused, temporary, entry, saveId, game]);
  function openPrevious() {
    try {
      const previous = loadSession(entry, project, alternate);
      cancel();
      switchGame({game:previous, temporary:false});
    } catch { setSaveError('无法读取上局存档。'); }
  }
  const [stats, setStats] = useState<SearchResult | null>(null), [error, setError] = useState('');
  const [settings, setSettings] = useState(false), [promotion, setPromotion] = useState<Move | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const section = useRef<HTMLElement>(null);
  const playArea = useRef<HTMLDivElement>(null), fullscreenButton = useRef<HTMLButtonElement>(null), nativeFullscreen = useRef(false);
  useLayoutEffect(() => { section.current?.closest('.gallery-page')?.scrollTo(0, 0); window.scrollTo(0, 0); }, []);
  useEffect(() => {
    const changed = () => {
      if (nativeFullscreen.current && !document.fullscreenElement) { nativeFullscreen.current = false; setFullscreen(false); fullscreenButton.current?.focus(); }
    };
    document.addEventListener('fullscreenchange', changed);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      if (nativeFullscreen.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (!fullscreen) return;
    const previous = document.body.style.overflow; document.body.style.overflow = 'hidden';
    fullscreenButton.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role="dialog"]')) { event.preventDefault(); exitFullscreen(); }
    };
    document.addEventListener('keydown', escape);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', escape); };
  }, [fullscreen]);
  function exitFullscreen() {
    setFullscreen(false);
    if (nativeFullscreen.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    nativeFullscreen.current = false;
    fullscreenButton.current?.focus();
  }
  function toggleFullscreen() {
    if (fullscreen) { exitFullscreen(); return; }
    setFullscreen(true);
    // Keep dialogs and theme styles inside the browser's fullscreen surface.
    // Browsers without this API still get the same viewport-filling layout.
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      nativeFullscreen.current = true;
      try {
        void document.documentElement.requestFullscreen().then(() => {
          if (!section.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        }).catch(() => { nativeFullscreen.current = false; });
      } catch { nativeFullscreen.current = false; }
    }
  }
  current.current = live;
  const custom = useCustomPlay(project,state,!free);
  const hasZones = hasPieceBoxes(project) || !!custom.view.zones?.length || !!free?.hands.white || !!free?.hands.black;
  useTableFit(playArea);
  function cancel() { revision.current++; search.current?.abort(); pending.current?.abort(); setThinking(false); }
  useEffect(() => () => { search.current?.abort(); pending.current?.abort(); }, []);
  async function move(move: Move, expected = revision.current, controller = new AbortController()) {
    if (pending.current || expected !== revision.current || controller.signal.aborted) return;
    const before = current.current; pending.current = controller;
    try {
      const next = await applyMove(project, before, move, controller.signal);
      if (controller.signal.aborted || expected !== revision.current) return;
      past.current.push(before); future.current = []; current.current = next; revision.current++;
      setState(next); setSelected(undefined); setError('');
      playMoveSound(before, next);
    } catch (error) { if (!controller.signal.aborted) throw error; }
    finally { if (pending.current === controller) pending.current = null; }
  }
  useEffect(() => {
    if (!options || paused || locked || sharing || settings || !botControlsSide(options, state.turn)) return;
    const controller = new AbortController(), expected = revision.current;
    search.current = controller; setThinking(true); setError('');
    const timer = setTimeout(() => { void (async () => {
      try {
        const result = await chooseBotMove(project, state, options.difficulty, controller.signal);
        if (controller.signal.aborted || revision.current !== expected) return;
        if (!result.move) throw new Error('当前没有可用走法，电脑已暂停。');
        await move(result.move, expected, controller);
        if (!controller.signal.aborted) setStats(result);
      } catch (error) { if (!controller.signal.aborted) { setError((error as Error).message); setPaused(true); } }
      finally { if (search.current === controller) { search.current = null; setThinking(false); } }
    })(); }, 180);
    return () => { clearTimeout(timer); controller.abort(); setThinking(false); };
  }, [state, options, paused, project, locked, sharing, settings]);
  function reset(nextOptions = options) {
    openPanel('game');
    cancel();
    // A restart gets its own slot, preserving the old game until the first new move.
    const nextId = uid();
    setSaveId(nextId); setAlternate(temporary ? undefined : otherGame(entry, nextId));
    past.current = []; future.current = []; current.current = start;
    setState(start); setSelected(undefined); setPromotion(null); setReplay(undefined);
    setOptions(nextOptions); setPaused(false); setError(''); setStats(null); setSettings(false); setSaveError('');
  }
  function seek(index?: number) {
    cancel(); setAutoReplay(false); setSelected(undefined); setReplay(index); setPromotion(null); setError('');
  }
  function playReplay() {
    if (autoReplay) { setAutoReplay(false); return; }
    seek(replay === undefined || replay === frames.length - 1 ? 0 : replay);
    setAutoReplay(true);
  }
  useEffect(() => {
    if (!autoReplay || replay === undefined || sharing || custom.pending) return;
    if (replay >= frames.length - 1) { setAutoReplay(false); return; }
    const timer = setTimeout(() => setReplay(replay + 1), 1000);
    return () => clearTimeout(timer);
  }, [autoReplay, replay, frames.length, custom.pending, sharing]);
  function inspect(cell?: Cell) {
    openPanel('pieces',cell);
  }
  function branch() {
    openPanel('game');
    if (replay === undefined) return;
    const cursor = replay;
    seek();
    past.current = frames.slice(0, cursor);
    future.current = frames.slice(cursor + 1).reverse();
    current.current = state; setState(state); setStats(null);
    if (options?.mode === 'watch') setPaused(true);
  }
  function history(redo = false) {
    openPanel('game');
    const next = navigateGameHistory(state, past.current, future.current, redo, options?.mode === 'human' ? options.humanSide : undefined);
    if (!next) return;
    cancel(); if (options?.mode === 'watch') setPaused(true);
    current.current = next; setState(next); setSelected(undefined); setPromotion(null); setError(''); setStats(null);
  }
  function submit(candidate: Move) {
    if (locked || !custom.ready || botControlsSide(options, state.turn)) return;
    candidate = custom.prepareMove(candidate);
    const piece = candidate.from && state.pieces.find(p => sameCell(p, candidate.from!));
    if (!candidate.promotion && project.rules.engine === 'chess' && piece?.type === 'p' && [0, 7].includes(candidate.to.row)) { setPromotion(candidate); return; }
    void move(candidate).catch(error => setError(error.message));
  }
  function pick(cell?: Cell) {
    if (cell && (!selected || !sameCell(selected, cell))) playBoardSound('pick');
    setSelected(cell);
  }
  function click(cell: Cell) {
    setExpanded(false);
    if(guideOpen){
      if(state.pieces.some(p=>sameCell(p,cell)))inspect(cell);
      else openPanel('game');
      return;
    }
    if (locked || botControlsSide(options, state.turn)) return;
    if (project.rules.engine === 'custom') { custom.click(cell, selected, pick, submit); return; }
    if (['gomoku', 'reversi'].includes(project.rules.engine)) { submit({ to: cell }); return; }
    const piece = state.pieces.find(p => sameCell(p, cell));
    if (piece?.side === state.turn) { pick(selected && sameCell(selected, cell) ? undefined : cell); return; }
    if (selected) submit({ from: selected, to: cell });
  }
  const rulePanel = <CustomRulePanel view={custom.view} error={custom.error} pending={custom.pending} disabled={locked || botControlsSide(options,custom.viewTurn)} onMove={submit} selectedAction={custom.selectedAction} onSelectAction={custom.selectAction}/>;
  const cursor = replay ?? past.current.length;
  const scratch=useSteps<FreePosition>({pieces:[],hands:{}});
  const freeUI=useFreeTable({project,controls:free?{
    initial:free,value:scratch.value,replace:scratch.commit,
    send:action=>scratch.commit(freeStep(project,scratch.value,action))
  }:undefined});
  function toggleFree(){
    cancel();openPanel('game');setSelected(undefined);
    if(free){setFree(undefined);return;}
    const position=startFree(project,state,custom.view.zones);
    scratch.reset(position);setFree(position);
  }
  return <section ref={section} className={`gallery-player ${free?'free-table':''} ${fullscreen ? 'gallery-fullscreen' : ''}`} aria-label="作品试玩"
    onContextMenu={event => {
      const target = (event.target as Element).closest<HTMLElement>('.board [data-row][data-col]');
      if (free||!target) return;
      const cell = {row:Number(target.dataset.row), col:Number(target.dataset.col)};
      if (!state.pieces.some(p => sameCell(p,cell))) return;
      event.preventDefault(); event.stopPropagation();
      inspect(cell);
    }}>
    <div className="gallery-player-top">
      <a className="gallery-back" aria-label="返回广场" href={galleryHash()} onClick={()=>{exitFullscreen();cancel();}}><ArrowLeft size={18}/><span>返回广场</span></a>
      <h1 title={entry.title}>{entry.title}</h1>
      <div className="session-buttons">
        <BookmarkButton entry={entry} active={isFavorite} toggle={toggle}/>
        {!limit&&<button className="button free-switch" aria-pressed={!!free} aria-label={free?'退出自由模式':'自由模式'}
          title={free?'退出自由模式':'自由模式'} disabled={replay!==undefined} onClick={toggleFree}><Hand size={16}/><span>自由模式</span></button>}
        <button className="text-button" aria-label="分享局面" disabled={!!free} title={free?'退出自由模式后可分享正式局面':'分享局面与残局挑战'} onClick={() => setSharing('position')}><Share2 size={16}/><span>分享局面</span></button>
        <button ref={fullscreenButton} className="button" aria-pressed={fullscreen} onClick={toggleFullscreen} aria-label={fullscreen?'退出全屏':'全屏试玩'} title={fullscreen ? '退出全屏 · Esc' : '全屏试玩'}>{fullscreen ? <Minimize size={16}/> : <Maximize size={16}/>} <span>{fullscreen ? '退出全屏' : '全屏'}</span></button></div></div>
    <div className="gallery-player-layout">
      <div className={`gallery-play-board ${hasZones ? 'has-game-zones' : ''}`}><div className="gallery-turn" role="status">{free?'自由模式 · 不限回合':replay !== undefined ? '棋谱回放 · 第 ' + state.history.length + ' 步' : progress?.done ? progress.passed ? '挑战成功' : '挑战未完成' : state.winner ? state.winner === 'draw' ? '本局和棋' : `${sideLabel(project, state.winner)}获胜` : `${sideLabel(project, state.turn)}回合${thinking ? ' · 电脑思考中' : ''}`}
          {progress && <span className="session-target"><Trophy size={14}/>{sideLabel(project,start.turn)} {limit} 步内取胜 · 已用 {progress.used} 步</span>}
        </div>
        <div className="gallery-fit" ref={playArea}>
          {freeUI?.table??<BoardTable zones={custom.view.zones} turn={custom.viewTurn} disabled={locked || botControlsSide(options,custom.viewTurn)}
            selectedAction={custom.selectedAction} onSelect={action=>{setSelected(undefined);custom.selectAction(action);}} onMove={submit}
            board={{
              project, pieces:state.pieces, pending:custom.pending, markers:custom.view.markers, selected:panel==='pieces'?inspected:selected,
              hints:!locked && project.ui.showHints ? project.rules.engine === 'custom' ? custom.hints(selected) : hints(project, state, selected) : [],
              lastMove:state.history.at(-1), onCell:click, onDrop:(from,to)=>submit({from,to}), onPick:guideOpen?undefined:pick,
              canDrag:p=>!locked && p.side===state.turn && custom.canDrag(p) && !botControlsSide(options,state.turn), tool:'play'
            }}/>}
        </div>
        <BoardLegend project={project}/>

        {replay === undefined ? <div className="gallery-play-toolbar">
          <SoundToggle className="button"/>
          <button className="button" onClick={() => free?scratch.undo():history()} disabled={free?!scratch.canUndo:!past.current.length}><Undo2 size={16}/>悔棋</button>
          <button className="button" onClick={() => free?scratch.undo(true):history(true)} disabled={free?!scratch.canRedo:!future.current.length}><Redo2 size={16}/>重做</button>
          <button className="button" onClick={() => freeUI?freeUI.reset():reset()}><RotateCcw size={16}/>{limit ? '重新挑战' : '重新开始'}</button>
        </div> : <div className="gallery-play-toolbar">
          <button className="button" onClick={() => seek()}>退出回放</button>
          <button className="button primary" onClick={branch} disabled={!!state.winner || progress?.done}><Play size={14}/>从此步继续</button>
        </div>}
      </div>
      <aside className={expanded?'gallery-play-info expanded':'gallery-play-info'} data-panel={panel}>
        <nav className="match-tabs" aria-label="游戏面板">
          {(Object.keys(panels) as Panel[]).map(key=><button key={key} aria-pressed={panel===key}
            onClick={()=>key==='game'&&panel==='game'?setExpanded(!expanded):openPanel(key===panel?'game':key,selected)}>{free&&key==='game'?'自由操作':panels[key]}</button>)}
        </nav>
        <div className="match-content" ref={info}>
        {panel==='more'?<GameMore {...{entry,project,versions,onCopy}}/>:
          panel==='rules'||panel==='pieces'?<>
            {panel==='rules'&&<p className="match-summary">{entry.summary}</p>}
            <GalleryRules panel={panel} entry={entry} project={project} state={state} selected={inspected} onSelect={setInspected} onCopy={onCopy}/>
          </>:<>
        {freeUI?freeUI.tools:<>
        {replay === undefined && rulePanel}
        <div className="session-meta">
          <p className="gallery-step-count">已走 <strong>{state.history.length}</strong> 步</p>
          {temporary ? <span>临时局面</span> : <>
            {!saveError && frames.length > 1 && <span>已自动保存</span>}
            {alternate && <button className="text-button" title="本机保留最近两局" onClick={openPrevious}>切换上局</button>}
          </>}
        </div>
        {saveError && <p className="error-box" role="alert">{saveError}</p>}
        {frames.length > 1 && <div className="session-timeline">
          <button className="text-button" onClick={playReplay} title={autoReplay ? '暂停回放' : '自动播放棋谱'}>
            {autoReplay ? <><Pause size={15}/>暂停</> : <><Play size={15}/>回放</>}
          </button>
          <button className="icon-button" onClick={() => seek(cursor-1)} aria-label="上一步" disabled={!cursor}><ChevronLeft size={16}/></button>
          <input aria-label="棋谱回放" type="range" min={0} max={frames.length - 1} value={cursor} onChange={e => seek(Number(e.target.value))}/>
          <button className="icon-button" onClick={() => seek(cursor+1)} aria-label="下一步" disabled={cursor === frames.length-1}><ChevronRight size={16}/></button>
        </div>}
        {replay === undefined && (limit ? <>
          <p className="session-note">电脑应战，每次己方操作计一步。{progress?.done ? '可重新挑战或回放棋谱。' : ''}</p>
          {error && <p className="error-box" role="alert">{error}{paused && <button className="text-button" onClick={() => setPaused(false)}>重试</button>}</p>}
        </> : options ? <BotStatus options={options} thinking={thinking} paused={paused} error={error} stats={stats} onPause={() => { cancel(); setPaused(p => !p); setError(''); }} onSettings={() => setSettings(true)} onManual={() => { cancel(); setOptions(null); setError(''); }}/> : <>
          <div className="session-send">

            <button className="button" onClick={() => setSettings(true)}>开始人机对弈</button>
            <button className="button" onClick={()=>{exitFullscreen();onOnline(project);}}><Users size={14}/>联机游玩</button>
          </div>
          {error && <p className="error-box" role="alert">{error}</p>}
        </>)}
        {project.ui.showHistory && <div className="gallery-moves" aria-label="试玩棋谱">
          {start.history.map((move,i) => <div key={'before-' + i} title="分享前的棋谱">
            <span>{i + 1}.</span><span>{sideLabel(project,move.side)}</span><strong>{move.text}</strong>
          </div>)}
          {frames.slice(1).map((frame, i) => {
            const m = frame.history.at(-1)!;
            return <button key={i} className="session-move" aria-current={cursor === i + 1 ? 'step' : undefined} onClick={() => seek(i + 1)}>
              <span>{frame.history.length}.</span><span>{sideLabel(project, m.side)}</span><strong>{m.text}</strong>
            </button>;
          })}
          {!start.history.length && frames.length === 1 && <p>落子后，棋谱会记录在这里。</p>}
        </div>}
        </>}
        </>}
        </div>
      </aside>
    </div>

    {sharing && <SharePosition entry={entry} state={state} project={project} puzzleByDefault={sharing === 'challenge'} onClose={() => setSharing(undefined)}
      challenge={n => switchGame({game:freshGame(state, {mode:'human',humanSide:state.turn,difficulty:'normal'}), temporary:true, limit:n})}/>}
    {settings && <BotSetup project={project} options={options} onClose={() => setSettings(false)} onStart={reset}/>}
    {promotion && <Modal title="选择升变棋子" onClose={() => setPromotion(null)}><div className="promotion-options">{(['q', 'r', 'b', 'n'] as const).map((p, i) => <button key={p} onClick={() => { setPromotion(null); submit({ ...promotion, promotion: p }); }}><PieceIcon type={p} side={state.turn}/><span>{['后', '车', '象', '马'][i]}</span></button>)}</div></Modal>}
  </section>;
}

function SharePosition({entry, project, state, puzzleByDefault, challenge, onClose}: {
  entry: GalleryEntry; project: Project; state: GameState; puzzleByDefault: boolean; challenge: (limit:number) => void; onClose: () => void;
}) {
  const [puzzle, setPuzzle] = useState(puzzleByDefault), [steps, setSteps] = useState('3');
  const [link, setLink] = useState(''), [message, setMessage] = useState('');
  const limit = puzzle ? Number(steps) : undefined;
  useEffect(() => {
    let alive = true;
    setLink(''); setMessage('');
    void positionUrl(location.href,entry,state,limit)
      .then(value => { if (alive) setLink(value); })
      .catch(error => { if (alive) setMessage(error.message); });
    return () => { alive = false; };
  }, [entry, state, limit]);
  async function copy() {
    try { await navigator.clipboard.writeText(link); setMessage('链接已复制。'); }
    catch { setMessage('请手动复制上方的完整链接。'); }
  }
  return <Modal title="分享局面" subtitle={entry.title + ' · 第 ' + state.history.length + ' 步 · v' + entry.revision} onClose={onClose}>
    <div className="modal-body session-share">
      {!state.winner && <label className="session-check"><input type="checkbox" checked={puzzle} onChange={e => setPuzzle(e.target.checked)}/>创建残局挑战</label>}
      {puzzle ? <>
        <label className="session-limit">{sideLabel(project,state.turn)}需在 <input type="number" aria-label="挑战步数" min={1} max={99} value={steps} onChange={e => setSteps(e.target.value)}/> 步内取胜</label>
        <p>由电脑应战，每次己方操作计一步。可先亲自尝试，再将挑战发给好友。</p>
      </> : <p>链接包含此刻的棋盘、手牌和此前的棋谱。打开后可{state.winner ? '查看终局' : '从这里继续对弈'}，不会改动本机存档。</p>}
      <input readOnly value={link} onFocus={e => e.target.select()} aria-label="局面分享链接" placeholder="正在生成链接…"/>
      {message && <p role="status">{message}</p>}
      <div className="session-send">
        <button className="button primary" disabled={!link} onClick={copy}><Copy size={15}/>{puzzle ? '复制挑战链接' : '复制局面链接'}</button>
        {limit !== undefined ? <button className="button" disabled={!link} onClick={() => challenge(limit)}>开始挑战<ArrowRight size={15}/></button> :
          <button className="text-button" onClick={() => downloadJson({game:entry.id,revision:entry.revision,history:state.history},entry.id+'-moves.json')}><Download size={15}/>导出棋谱</button>}
      </div>
    </div>
  </Modal>;
}

function GameMore({entry,project,versions,onCopy}:Pick<PlayerProps,'entry'|'project'|'versions'|'onCopy'>){
  const [copied,setCopied]=useState<boolean>();
  const link=galleryShareUrl(location.href,entry);
  const challenge=challengeFor(entry);
  return <div className="match-more">
    <p>{entry.author} · {entry.publishedAt}</p>
    {versions.length>1?<select aria-label="作品版本" value={entry.revision} onChange={e=>{
      location.hash=galleryHash({id:entry.id,revision:Number(e.target.value)});
    }}>{versions.map((v,i)=><option key={v.revision} value={v.revision}>v{v.revision}{!i?' · 最新':''}</option>)}</select>:<span>v{entry.revision}</span>}
    {challenge&&<a className="button" href={galleryHash(entry)+'?challenge'}><Trophy size={16}/>{challenge.title} · 开始挑战</a>}
    <button className="button" onClick={()=>onCopy(project)}><Copy size={15}/>{project.rules.visual?'复制并改编':'复制到编辑器'}</button>
    <button className="button" onClick={async()=>{
      try{await navigator.clipboard.writeText(link);setCopied(true);}catch{setCopied(false);}
    }}><Share2 size={15}/>{copied?'已复制':'分享作品'}</button>
    {copied!==undefined&&<input readOnly aria-label="作品分享链接" value={link} onFocus={e=>e.target.select()}/>}
    <button className="button" onClick={()=>downloadJson(project,entry.id+'-v'+entry.revision+'.qijing.json')}><Download size={15}/>下载作品</button>
    {(entry.credits||!!entry.sources?.length)&&<section aria-label="来源与权利说明">
      <h3>来源与权利说明</h3>
      {entry.credits&&<p>{entry.credits}</p>}
      {entry.sources?.map(source=><a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.label} ↗</a>)}
    </section>}
  </div>;
}
