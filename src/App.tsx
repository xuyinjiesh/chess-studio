import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, ArrowUpRight, ArrowUp, Check, CheckCheck, ChevronDown, ChevronRight, CircleHelp, Code2, Copy, Crown, Eraser, FileJson, FolderOpen, Grid2X2, Layers, LoaderCircle, Maximize, Minimize, Moon, Sun, Minus, Monitor, MousePointer2, Paintbrush, Play, Plus, Redo2, RotateCcw, Save, Settings2, ShieldCheck, Sparkles, Square, Undo2, Users, Wifi, X, ZoomIn, RefreshCw } from 'lucide-react';
import { CustomRulePanel, neutralPiece, useCustomPlay } from './custom-play';
import { Board, PieceIcon } from './Board';
import { listenForBoardAudio, playBoardSound, playMoveSound } from './board-audio';
import { SoundToggle } from './SoundToggle';
import { BoardLegend } from './BoardTerrain';
import { GameTable } from './game-zones';
import { galleryHash, parseGalleryHash } from './gallery-format';
import { Inspector, Modal, type Tab } from './components';
import { clone, sameCell, sideLabel, usesRedSide, uid, validateProject, type Cell, type GameState, type Move, type Project, type Side } from './model';
import { TEMPLATES, CLASSIC_TEMPLATES, TEMPLATE_TAGS, ENGINE_NAMES } from './templates';
import { applyMove, hints, initialState } from './engine';
import { runRule } from './sandbox';
import { generateProject, type AISettings } from './ai';
import { chooseBotMove } from './bot';
import { BotSetup, BotStatus, botControlsSide, type BotOptions } from './BotControls';
import { navigateGameHistory } from './bot-history';
import type { SearchResult } from './bot-search';
import { Room, type NetworkConfig, type RoomInfo } from './network';
import { initialTheme, THEME_KEY, themeAccent, shortcutFor, isTypingTarget, SHORTCUTS, useBoardFit } from './interactions';

const GalleryPage=lazy(()=>import('./Gallery').then(m=>({default:m.GalleryPage})));
const PublishDialog=lazy(()=>import('./PublishDialog').then(m=>({default:m.PublishDialog})));

const STORAGE='qijing-project-v1', LIBRARY='qijing-library-v1';
function loadProject(){try{const raw=localStorage.getItem(STORAGE);if(raw)return validateProject(JSON.parse(raw));}catch{/* recover with classic template */}return clone(TEMPLATES[0]);}
function loadLibrary():Project[]{try{return JSON.parse(localStorage.getItem(LIBRARY)||'[]').map(validateProject);}catch{return [];}}
function safeState(p:Project):GameState{try{return initialState(p);}catch{return {pieces:clone(p.pieces),turn:p.rules.firstTurn,winner:null,history:[],data:{}};}}
const tabs:{id:Tab;name:string;icon:typeof Grid2X2}[]=[{id:'board',name:'棋盘',icon:Grid2X2},{id:'pieces',name:'棋子',icon:Crown},{id:'regions',name:'区域',icon:Layers},{id:'rules',name:'规则',icon:Code2},{id:'ui',name:'界面',icon:Monitor}];

type Dialog='settings'|'room'|'code'|'help'|'templates'|'library'|'bot'|'publish'|null;
export default function App(){
  const [galleryRoute,setGalleryRoute]=useState(()=>parseGalleryHash(location.hash));
  const inGallery=galleryRoute.page==='gallery';
  const [project,setProject]=useState<Project>(loadProject);
  const [library,setLibrary]=useState<Project[]>(loadLibrary);
  const [state,setState]=useState<GameState>(()=>safeState(project));
  const [playing,setPlaying]=useState(false),[tab,setTab]=useState<Tab>('board');
  const [botOptions,setBotOptions]=useState<BotOptions|null>(null),[botPaused,setBotPaused]=useState(false),[botThinking,setBotThinking]=useState(false);
  const [botError,setBotError]=useState(''),[botStats,setBotStats]=useState<SearchResult|null>(null);
  const botAbort=useRef<AbortController|null>(null);
  const [tool,setTool]=useState('select'),[selected,setSelected]=useState<Cell>(),[flipped,setFlipped]=useState(false),[zoom,setZoom]=useState(100);
  const [theme,setTheme]=useState(initialTheme),[focused,setFocused]=useState(false),[invalid,setInvalid]=useState<{cell:Cell;sequence:number}>();
  const customPlay=useCustomPlay(project,state,playing&&!inGallery);
  const boardFit=useBoardFit(project.board.rows,project.board.cols,project.board.coordinates,!inGallery,playing&&!!customPlay.view.zones?.length,project.board.pattern,project.board.hexLayout);
  const focusButton=useRef<HTMLButtonElement>(null),lastFocus=useRef<HTMLElement|null>(null);
  const [brush,setBrush]=useState<{type:string;side:Side}>({type:project.pieceTypes[0].id,side:'white'}),[region,setRegion]=useState('');
  const [dialog,setDialog]=useState<Dialog>(null),[panel,setPanel]=useState<'properties'|'ai'>('properties');
  const [notification,setNotification]=useState(''),[saved,setSaved]=useState(true),[storageError,setStorageError]=useState(false);
  const [aiSettings,setAISettings]=useState<AISettings>(()=>{try{return {...JSON.parse(localStorage.getItem('qijing-ai-config')||'{}'),key:''};}catch{return {endpoint:'',model:'',key:''};}});
  const [prompt,setPrompt]=useState(''),[generating,setGenerating]=useState(false),[proposal,setProposal]=useState<Project|null>(null),[aiError,setAIError]=useState('');
  const [code,setCode]=useState(''),[codeError,setCodeError]=useState(''),[codeTesting,setCodeTesting]=useState(false);
  const [network,setNetwork]=useState<NetworkConfig>({mode:'p2p',server:'ws://localhost:8787',signal:'',iceServers:'',name:'棋友'});
  const [room,setRoom]=useState<RoomInfo|null>(null),[roomCode,setRoomCode]=useState(new URLSearchParams(location.search).get('room')||''),[joining,setJoining]=useState(false),[networkError,setNetworkError]=useState('');
  const [promotion,setPromotion]=useState<Move|null>(null);
  const [projectMenuOpen,setProjectMenuOpen]=useState(false);
  const projectMenu=useRef<HTMLDivElement>(null),projectMenuButton=useRef<HTMLButtonElement>(null);
  const projectPast=useRef<Project[]>([]),projectFuture=useRef<Project[]>([]),gamePast=useRef<GameState[]>([]),gameFuture=useRef<GameState[]>([]);
  const current=useRef({project,state,playing,room,revision:0});current.current={...current.current,project,state,playing,room};
  const roomRef=useRef<Room|null>(null),busy=useRef(false),aiAbort=useRef<AbortController|null>(null),toastTimer=useRef<ReturnType<typeof setTimeout>>(undefined),fileRef=useRef<HTMLInputElement>(null);
  const toast=useCallback((text:string)=>{setNotification(text);clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setNotification(''),4200);},[]);
  const closeDialog=useCallback(()=>setDialog(null),[]);
  useEffect(listenForBoardAudio,[]);
  useEffect(()=>{const handle=()=>setGalleryRoute(parseGalleryHash(location.hash));window.addEventListener('hashchange',handle);return()=>window.removeEventListener('hashchange',handle);},[]);
  useEffect(()=>{if(inGallery){cancelBot();setBotPaused(true);setDialog(null);setPromotion(null);setFocused(false);setProjectMenuOpen(false);setNotification('');}},[inGallery]);
  useEffect(()=>{
    if(!projectMenuOpen)return;
    const dismiss=(event:Event)=>{if(!projectMenu.current?.contains(event.target as Node))setProjectMenuOpen(false);};
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('focusin',dismiss);
    return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('focusin',dismiss);};
  },[projectMenuOpen]);
  function closeProjectMenu(){
    setProjectMenuOpen(false);
    projectMenuButton.current?.focus();
  }
  function runProjectAction(action:()=>void){
    closeProjectMenu();
    action();
  }
  function openEditor(next:Dialog=null){
    if(inGallery)window.scrollTo(0,0);
    location.hash='';
    setGalleryRoute({page:'editor'});
    setDialog(next);
    setProjectMenuOpen(false);
  }
  function copyGalleryProject(source:Project,nextDialog:Dialog=null){
    if(room||joining){toast('请先离开联机房间，再复制作品。');return;}
    try{
      const draft=validateProject(project),copy={...validateProject(source),id:uid(),name:source.name.slice(0,55)+' · 副本'};
      const next=[copy,draft,...library.filter(p=>p.id!==draft.id)].slice(0,20);
      localStorage.setItem(LIBRARY,JSON.stringify(next));setLibrary(next);update(copy);
      setBrush({type:copy.pieceTypes[0].id,side:'white'});setRegion('');setTab('board');setTool('select');setPanel('properties');openEditor(nextDialog);
      toast(nextDialog==='room'?'已载入作品，创建房间即可邀请朋友。原草稿已保存在「我的作品」中。':'已创建作品副本，原草稿已保存在「我的作品」中。');
    }catch(error){toast('复制失败：'+(error as Error).message);}
  }
  function cancelBot(){botAbort.current?.abort();botAbort.current=null;setBotThinking(false);current.current.revision++;}
  useEffect(()=>{
    if(inGallery||!playing||room||joining||!botOptions||botPaused||state.winner||!botControlsSide(botOptions,state.turn))return;
    const abort=new AbortController(),revision=current.current.revision;
    botAbort.current=abort;setBotThinking(true);setBotError('');
    const timer=setTimeout(()=>{void (async()=>{
      try{
        const result=await chooseBotMove(project,state,botOptions.difficulty,abort.signal);
        if(abort.signal.aborted||current.current.revision!==revision)return;
        if(!result.move)throw new Error('当前没有可用走法。自定义规则需在 onMove 中正确返回胜负；电脑已暂停。');
        await performMove(result.move,undefined,revision,abort.signal);
        if(!abort.signal.aborted)setBotStats(result);
      }catch(error){if(!abort.signal.aborted){setBotError((error as Error).message);setBotPaused(true);}}
      finally{if(botAbort.current===abort){botAbort.current=null;setBotThinking(false);}}
    })();},180);
    return()=>{clearTimeout(timer);abort.abort();if(botAbort.current===abort)botAbort.current=null;};
  },[inGallery,playing,room,joining,botOptions,botPaused,state,project]);
  useEffect(()=>{setSaved(false);const timeout=setTimeout(()=>{try{localStorage.setItem(STORAGE,JSON.stringify(project));setSaved(true);setStorageError(false);}catch{setStorageError(true);}},450);return()=>clearTimeout(timeout);},[project]);
  useEffect(()=>()=>{roomRef.current?.close();aiAbort.current?.abort();clearTimeout(toastTimer.current);},[]);
  useEffect(()=>{document.documentElement.dataset.theme=theme;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#151a19':'#f6f5f1');try{localStorage.setItem(THEME_KEY,theme);}catch{/* theme remains usable without storage */}},[theme]);
  useEffect(()=>{if(!playing)setFocused(false);},[playing]);
  useEffect(()=>{if(!invalid)return;const timeout=setTimeout(()=>setInvalid(undefined),450);return()=>clearTimeout(timeout);},[invalid]);
  useEffect(()=>{if(!focused)return;setProjectMenuOpen(false);lastFocus.current=document.activeElement as HTMLElement;focusButton.current?.focus();return()=>{if(lastFocus.current?.isConnected)lastFocus.current.focus();};},[focused]);
  useEffect(()=>{if(roomCode&&!inGallery){setDialog('room');const search=new URLSearchParams(location.search);if(search.get('mode')==='server')setNetwork(n=>({...n,mode:'server',server:search.get('server')||n.server}));}},[]);
  function update(p:Project){if(current.current.room){toast('请先离开房间，再修改项目。');return;}cancelBot();setBotOptions(null);setBotError('');setPromotion(null);projectPast.current.push(clone(project));projectPast.current=projectPast.current.slice(-80);projectFuture.current=[];setProject(p);setSelected(undefined);setState(safeState(p));setPlaying(false);current.current.revision++;}
  function chooseTemplate(template:Project){if(room){toast('请先离开房间，再切换模板。');return;}const p=clone(template);p.id=uid();update(p);setBrush({type:p.pieceTypes[0].id,side:'white'});setRegion('');setTab('board');setTool('select');setPanel('properties');setDialog(null);toast(`已载入「${p.name}」。`);}
  function openSavedProject(savedProject:Project){
    update(clone(savedProject));
    setBrush({type:savedProject.pieceTypes[0].id,side:'white'});
    setRegion('');
    setTab('board');
    setTool('select');
    setPanel('properties');
    setDialog(null);
    toast(`已打开「${savedProject.name}」。`);
  }
  function save(){try{const p=validateProject(project);const list=[p,...library.filter(x=>x.id!==p.id)].slice(0,20);localStorage.setItem(STORAGE,JSON.stringify(p));localStorage.setItem(LIBRARY,JSON.stringify(list));setLibrary(list);setSaved(true);toast('项目已保存到「我的作品」。');}catch(error){toast(`保存失败：${(error as Error).message}`);}}
  function exportProject(){try{const p=validateProject(project);const blob=new Blob([JSON.stringify(p,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`${p.name.replace(/[<>:"/\\|?*]/g,'-')}.qijing.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('完整项目已导出，包含棋盘、棋子、区域、规则与界面设置。');}catch(error){toast((error as Error).message);}}
  async function importFile(file?:File){if(!file)return;if(room){toast('请先离开房间，再导入项目。');return;}try{if(file.size>500000)throw new Error('项目文件不能超过 500 KB。');const p=validateProject(JSON.parse(await file.text()));update(p);setBrush({type:p.pieceTypes[0].id,side:'white'});setRegion('');toast(`已导入「${p.name}」。${p.rules.engine==='custom'?'自定义代码将在试玩时运行。':''}`);}catch(error){toast(`导入失败：${(error as Error).message}`);}finally{if(fileRef.current)fileRef.current.value='';}}
  function undo(redo=false){
    if(room){toast('联机对局中不能撤销，请由房主重新开始。');return;}
    if(playing){
      const next=navigateGameHistory(state,gamePast.current,gameFuture.current,redo,botOptions?.mode==='human'?botOptions.humanSide:undefined);
      if(!next){toast(redo?'没有可重做的走子。':'还没有可撤销的走子。');return;}
      cancelBot();if(botOptions?.mode==='watch')setBotPaused(true);setBotError('');setBotStats(null);setPromotion(null);
      setState(next);current.current.state=next;setSelected(undefined);
    }else{
      const from=redo?projectFuture.current:projectPast.current,to=redo?projectPast.current:projectFuture.current,p=from.pop();
      if(p){to.push(clone(project));setProject(p);setState(safeState(p));setSelected(undefined);current.current.revision++;}
      else toast(redo?'没有可重做的修改。':'还没有修改记录。');
    }
  }
  useEffect(()=>{
    const handle=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||inGallery)return;
      if(projectMenuOpen&&e.key==='Escape'){e.preventDefault();closeProjectMenu();return;}
      const action=shortcutFor(e,isTypingTarget(e.target),!!dialog||!!promotion);if(!action)return;
      if(action==='escape'){
        if(dialog||promotion)return; // The modal owns Escape and restores focus.
        if(focused)setFocused(false);else setSelected(undefined);
        e.preventDefault();return;
      }
      // A focused button keeps its usual Space/Enter activation.
      if(action==='play'&&(e.target as HTMLElement).closest('button:not([role="gridcell"]),a,[role="button"]'))return;
      e.preventDefault();
      if(action==='save')save();else if(action==='export')exportProject();else if(action==='import')fileRef.current?.click();
      else if(action==='undo'||action==='redo')undo(action==='redo');
      else if(action==='flip')setFlipped(f=>!f);else if(action==='theme')setTheme(t=>t==='dark'?'light':'dark');
      else if(action==='focus')setFocused(f=>!f);else if(action==='play')start();else if(action==='help')setDialog('help');
      else if(action==='zoom-in')setZoom(z=>Math.min(140,z+10));else if(action==='zoom-out')setZoom(z=>Math.max(60,z-10));else if(action==='zoom-reset')setZoom(100);
      else if(!playing&&!room){
        if(['select','place','erase','region'].includes(action)){setTool(action);if(action==='place'||action==='region'){setTab(action==='place'?'pieces':'regions');setPanel('properties');}}
        else if(action==='delete'&&selected&&project.pieces.some(p=>sameCell(p,selected))){update({...project,pieces:project.pieces.filter(p=>!sameCell(p,selected))});}
        else if(action.startsWith('piece-')){const type=project.pieceTypes[Number(action.slice(6))-1];if(type){setBrush(b=>({...b,type:type.id}));setTool('place');setTab('pieces');setPanel('properties');}}
      }
    };
    window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle);
  });
  function beginLocal(options:BotOptions|null){
    if(room||joining){toast('请先离开联机房间。');return;}
    try{
      validateProject(project);const next=initialState(project);cancelBot();setBotOptions(options);setBotPaused(false);setBotError('');setBotStats(null);setPromotion(null);
      setState(next);current.current.state=next;setPlaying(true);setSelected(undefined);gamePast.current=[];gameFuture.current=[];setDialog(null);setPanel('properties');
      toast(options?'本地人机对弈已开始。':'试玩已开始，双方可在本机轮流操作。');
    }catch(error){toast('无法开始：'+(error as Error).message);}
  }
  function start(){
    if(room||joining){toast('请先离开房间，再返回编辑。');return;}
    if(playing){cancelBot();setPlaying(false);current.current.playing=false;setSelected(undefined);setPromotion(null);return;}
    beginLocal(null);
  }
  async function performMove(move:Move,side?:Side,revision?:number,signal?:AbortSignal){
    const before={...current.current};
    if(busy.current)throw new Error('上一步正在处理，请稍后。');
    if(side&&side!==before.state.turn)throw new Error('尚未轮到你落子。');
    if(revision!==undefined&&revision!==before.revision)throw new Error('棋局已经更新，请重新落子。');
    busy.current=true;
    try{if(signal?.aborted)throw new DOMException('已取消','AbortError');const next=await applyMove(before.project,before.state,move,signal);if(signal?.aborted||current.current.revision!==before.revision)throw new Error('棋局已更新，此次走子未应用。');gamePast.current.push(clone(before.state));gameFuture.current=[];setState(next);setSelected(undefined);current.current={...current.current,state:next,revision:before.revision+1};playMoveSound(before.state,next);roomRef.current?.broadcast({project:before.project,state:next,revision:current.current.revision});if(next.winner)toast(next.winner==='draw'?'本局和棋。':`${sideLabel(before.project,next.winner)}获胜！`);}finally{busy.current=false;}
  }
  async function submitMove(move:Move){try{if(!room&&botControlsSide(botOptions,current.current.state.turn))throw new Error('当前由电脑走子，可先暂停或改为双人操作。');if(room&&!room.host){if(room.side==='spectator')throw new Error('你正在观战。');if(room.side!==state.turn)throw new Error('尚未轮到你落子。');roomRef.current?.requestMove(move,current.current.revision);setSelected(undefined);return;}await performMove(move,room?.side==='white'?'white':undefined);}catch(error){setInvalid({cell:move.from||move.to,sequence:performance.now()});toast((error as Error).message);}}
  function tryMove(move:Move){if(!customPlay.ready)return;if(!room&&botControlsSide(botOptions,state.turn)){toast('当前由电脑走子。');return;}move=customPlay.prepareMove(move);const piece=move.from&&state.pieces.find(p=>sameCell(p,move.from!));if(project.rules.engine==='chess'&&piece?.type==='p'&&(move.to.row===0||move.to.row===7)){setPromotion(move);return;}void submitMove(move);}
  function pick(cell?:Cell){if(cell&&(!selected||!sameCell(selected,cell))&&(playing?state.pieces:project.pieces).some(p=>sameCell(p,cell)))playBoardSound('pick');setSelected(cell);}
  function cellClick(cell:Cell){
    if(playing){if(state.winner)return;if(!room&&botControlsSide(botOptions,state.turn)){toast('当前由电脑走子。');return;}if(room?.side==='spectator'){toast('你正在观战。');return;}if(room&&room.side!==state.turn){toast('尚未轮到你落子。');return;}if(project.rules.engine==='custom'){customPlay.click(cell,selected,pick,tryMove);return;}if(['gomoku','reversi'].includes(project.rules.engine)){tryMove({to:cell});return;}const p=state.pieces.find(p=>sameCell(p,cell));if(p?.side===state.turn){pick(selected&&sameCell(selected,cell)?undefined:cell);return;}if(selected)tryMove({from:selected,to:cell});else toast('先选择一枚当前阵营的棋子。');return;}
    if(room)return;
    if(tool==='erase'){update({...project,pieces:project.pieces.filter(p=>!sameCell(p,cell))});return;}
    if(tool==='place'){update({...project,pieces:[...project.pieces.filter(p=>!sameCell(p,cell)),{id:uid(),type:brush.type,side:brush.side,...cell}]});playBoardSound('place');return;}
    if(tool==='region'){if(!region){toast('请先在属性面板添加或选择区域。');return;}update({...project,regions:project.regions.map(r=>r.id!==region?r:{...r,cells:r.cells.some(c=>sameCell(c,cell))?r.cells.filter(c=>!sameCell(c,cell)):[...r.cells,cell]})});return;}
    if(selected&&!sameCell(selected,cell)&&project.pieces.some(p=>sameCell(p,selected)))drop(selected,cell);else pick(selected&&sameCell(selected,cell)?undefined:cell);
  }
  function drop(from:Cell,to:Cell){if(playing){if(room&&room.side!==state.turn){toast('尚未轮到你落子。');return;}tryMove({from,to});return;}if(room)return;const piece=project.pieces.find(p=>sameCell(p,from));if(!piece||sameCell(from,to))return;update({...project,pieces:project.pieces.filter(p=>!sameCell(p,to)).map(p=>p.id===piece.id?{...p,...to}:p)});setSelected(to);playBoardSound('place');}
  function resetGame(){if(room&&!room.host){toast('只有房主可以重新开始。');return;}try{const next=initialState(project);cancelBot();setBotPaused(false);setBotError('');setBotStats(null);setPromotion(null);setState(next);setSelected(undefined);gamePast.current=[];gameFuture.current=[];current.current={...current.current,state:next,revision:current.current.revision+1};roomRef.current?.broadcast({project,state:next,revision:current.current.revision});toast('棋局已重置。');}catch(error){toast((error as Error).message);}}
  async function runAI(){if(!prompt.trim())return;if(!aiSettings.endpoint||!aiSettings.model){setDialog('settings');return;}setGenerating(true);setAIError('');setProposal(null);const abort=new AbortController();aiAbort.current=abort;const timeout=setTimeout(()=>abort.abort(),120000);try{setProposal(await generateProject(prompt,project,aiSettings,abort.signal));}catch(error){setAIError(abort.signal.aborted?'生成已取消或超时，请重试。':`${(error as Error).message}。若网络请求失败，请确认接口支持浏览器跨域访问。`);}finally{clearTimeout(timeout);setGenerating(false);}}
  async function connectRoom(join=false){cancelBot();setBotOptions(null);setBotError('');setPromotion(null);setJoining(true);setNetworkError('');let connection:Room|null=null,receivedSnapshot=false;try{if(!join){validateProject(project);const next=initialState(project);setState(next);current.current={...current.current,state:next,revision:current.current.revision+1};}roomRef.current?.close();connection=new Room(network,{snapshot:()=>({project:current.current.project,state:current.current.state,revision:current.current.revision}),update:s=>{if(receivedSnapshot&&s.revision>current.current.revision&&s.project.id===current.current.project.id&&s.state.history.length===current.current.state.history.length+1)playMoveSound(current.current.state,s.state);receivedSnapshot=true;setProject(s.project);setState(s.state);setPlaying(true);setSelected(undefined);current.current={...current.current,...s};},info:r=>{setRoom(r);current.current.room=r;},error:message=>{toast(message);setNetworkError(message);},move:performMove});roomRef.current=connection;await connection.open(join?roomCode:undefined);setPlaying(true);setSelected(undefined);gamePast.current=[];gameFuture.current=[];toast(join?'已加入房间。':'房间已创建，分享房间码邀请朋友。');}catch(error){connection?.close();roomRef.current=null;setNetworkError((error as Error).message);}finally{setJoining(false);}}
  async function copy(text:string){try{await navigator.clipboard.writeText(text);toast('已复制到剪贴板。');}catch{toast('浏览器未允许复制，请手动选中文本复制。');}}
  function openCode(){setCode(project.rules.code);setCodeError('');setDialog('code');}
  async function testCode(){setCodeTesting(true);setCodeError('');try{const p={...project,rules:{...project.rules,engine:'custom' as const,code}};const testState=safeState(p);const piece=testState.pieces.find(p=>p.side===testState.turn);const move:Move={from:piece?{row:piece.row,col:piece.col}:undefined,to:{row:piece?Math.max(0,piece.row-1):0,col:piece?.col||0}};const result=await runRule(code,testState,move,p);setCodeError(result.valid?'✓ 沙箱执行成功，测试走子通过。':`✓ 沙箱执行成功；测试走子被规则拒绝：${result.message||'不合法'}`);}catch(error){setCodeError(`错误：${(error as Error).message}`);}finally{setCodeTesting(false);}}
  async function testBotCode(){
    setCodeTesting(true);setCodeError('');const abort=new AbortController();
    try{const p={...project,rules:{...project.rules,engine:'custom' as const,code}};validateProject(p);const result=await chooseBotMove(p,initialState(p),'normal',abort.signal);setCodeError(result.move?'✓ 电脑找到走法：'+JSON.stringify(result.move)+' · 搜索 '+result.depth+' 层':'✓ 执行成功，但当前没有合法走法。');}
    catch(error){setCodeError('错误：'+(error as Error).message);}finally{setCodeTesting(false);}
  }
  const visiblePieces=playing?state.pieces:project.pieces;
  const whiteCount=visiblePieces.filter(p=>p.side==='white'&&!neutralPiece(project,p)).length,blackCount=visiblePieces.filter(p=>p.side==='black'&&!neutralPiece(project,p)).length;
  const sideName=(side:string)=>sideLabel(project,side);
  const canEdit=!playing&&!room;
  const focusLabel=focused?'退出棋盘放大':playing?'放大试玩棋盘':'放大棋盘视图';
  const playerName=(side:Side)=>room?room.players.find(p=>p.side===side)?.name||'等待棋友…':sideName(side)+(playing&&botOptions?(botControlsSide(botOptions,side)?' · 电脑':' · 你'):'');
  const aiPanel=<div className="ai-panel"><div className="suggestion-label">创作示例</div>{['设计一个带有传送门的国际象棋变体','把五子棋改为 9×9 棋盘，四子连线获胜','设计一款以森林为主题的原创棋类','保持当前玩法，为人机对弈补齐 getLegalMoves 和 evaluate'].map((s,i)=><button className="ai-suggestion" key={s} onClick={()=>setPrompt(s)}><span>{['✧','⌘','❋','◇'][i]}</span>{s}<ArrowUpRight size={14}/></button>)}{proposal&&<div className="proposal"><div><CheckCheck size={18}/><strong>方案已生成</strong></div><h4>{proposal.name}</h4><p>{proposal.description}</p><div className="tags"><span>{proposal.board.cols} × {proposal.board.rows}</span><span>{proposal.pieceTypes.length} 种棋子</span><span>{ENGINE_NAMES[proposal.rules.engine]}</span></div><Board mini project={proposal} pieces={proposal.pieces}/><details><summary>查看规则代码与配置</summary><pre>{JSON.stringify(proposal,null,2)}</pre></details><button className="button primary full" disabled={!canEdit} onClick={()=>{update({...proposal,id:project.id});setBrush({type:proposal.pieceTypes[0].id,side:'white'});setProposal(null);toast('设计方案已应用，可以开始试玩。');}}><Check size={15}/>应用这个设计</button></div>}{aiError&&<p className="error-box">{aiError}</p>}<div className="ai-composer"><textarea aria-label="描述你的棋类设计" placeholder="例如：让马可以连续跳跃两次……" rows={4} value={prompt} onChange={e=>setPrompt(e.target.value)} disabled={generating}/><div><button className="text-button" onClick={()=>setDialog('settings')}><Settings2 size={13}/>{aiSettings.model||'配置模型'}</button><button className="send-button" aria-label={generating?'取消生成':'生成设计'} disabled={!generating&&!prompt.trim()} onClick={()=>generating?aiAbort.current?.abort():void runAI()}>{generating?<Square size={14}/>:<ArrowUp size={18}/>}</button></div></div><p className="ai-privacy"><ShieldCheck size={12}/>密钥仅在当前页面内存中使用</p></div>;
  return <div className={`app ${usesRedSide(project)?'red-side':''} ${!inGallery&&playing?'is-playing':''} ${focused&&!inGallery?'focus-mode':''}`} style={{'--accent':themeAccent(project.ui.accent,theme)} as CSSProperties}>
    <header className="app-header">
      <span className="brand"><span className="brand-icon" aria-hidden="true"><PieceIcon type="n"/></span><span>棋局工坊</span></span>
      <nav className="top-nav" aria-label="主导航">
        <button className={!inGallery?'active':''} aria-current={!inGallery?'page':undefined} onClick={()=>openEditor()}>编辑器</button>
        <button className={inGallery?'active':''} aria-current={inGallery?'page':undefined} onClick={()=>{location.hash=galleryHash();}}>作品广场</button>
      </nav>
      <div className="header-end">
        <button className="icon-button theme-toggle" title={`${theme==='dark'?'切换日间模式':'切换夜间模式'} · D`} aria-label={theme==='dark'?'切换日间模式':'切换夜间模式'} aria-keyshortcuts="D" onClick={()=>setTheme(t=>t==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
        <button className="icon-button" title="使用指南 · ?" aria-label="使用指南" onClick={()=>setDialog('help')}><CircleHelp size={19}/></button>
      </div>
    </header>
    {galleryRoute.page==='gallery'?<Suspense fallback={<main className="gallery-page gallery-empty" role="status">正在打开作品广场…</main>}><GalleryPage route={galleryRoute} onCopy={copyGalleryProject} onOnline={source=>copyGalleryProject(source,'room')}/></Suspense>:<main className="workspace">
      <div className="project-bar">
        <div className="project-heading">
          <h1 className="project-breadcrumb" title={project.name}><strong>{project.name||'未命名项目'}</strong></h1>
          <span className={`save-status ${storageError?'error':''}`} title={storageError?'本地存储已满':saved?'已自动保存':'保存中…'}>
            <span className="status-dot"/><span className="save-status-label">{storageError?'本地存储已满':saved?'已自动保存':'保存中…'}</span>
          </span>
        </div>
        <div className="project-actions">
          <div className="project-menu" ref={projectMenu}>
            <button ref={projectMenuButton} className="button" aria-expanded={projectMenuOpen} onClick={()=>setProjectMenuOpen(open=>!open)}><FolderOpen size={16}/>项目<ChevronDown size={13}/></button>
            {projectMenuOpen&&<div className="project-menu-items" role="group" aria-label="项目操作">
              <button onClick={()=>runProjectAction(()=>setDialog('templates'))} disabled={!!room||joining}><Grid2X2 size={16}/>模板库</button>
              <button onClick={()=>runProjectAction(()=>setDialog('library'))} disabled={!!room||joining}><FolderOpen size={16}/>我的作品</button>
              <button onClick={()=>runProjectAction(save)} title="Ctrl+S"><Save size={16}/>保存作品</button>
              <button onClick={()=>runProjectAction(()=>fileRef.current?.click())} title="Ctrl+O" disabled={!!room||joining}><ArrowUpFromLine size={16}/>导入 JSON</button>
              <button onClick={()=>runProjectAction(exportProject)} title="Ctrl+Shift+S"><ArrowDownToLine size={16}/>导出 JSON</button>
              <button onClick={()=>runProjectAction(()=>setDialog('publish'))} disabled={!!room||joining}><ArrowUpRight size={16}/>准备发布作品</button>
            </div>}
          </div>
          <button className="button play-option" disabled={!!room||joining} onClick={()=>setDialog('bot')} aria-label="人机对弈" title="人机对弈"><Monitor size={16}/><span>人机对弈</span></button>
          <button className="button play-option" onClick={()=>setDialog('room')} aria-label="联机房间" title={room?`联机房间 · ${room.players.length} 人在线`:'联机房间'}><Users size={16}/><span>联机房间</span>{room&&<i className="online-dot"/>}</button>
          <button className="button primary" onClick={start} title="切换编辑 / 试玩 · Space">{playing?<Square size={14}/>:<Play size={15}/>}<span>{playing?'返回编辑':'开始试玩'}</span></button>
        </div>
      </div>
      <div className="editor-body">
        <section className="canvas" aria-label="棋盘工作区">
          <div className="board-viewport" ref={boardFit.ref}><div className="board-stage" style={{'--board-zoom':zoom/100,'--fit-board':`${boardFit.size}px`} as CSSProperties}><div className="player-strip"><span className={`player-avatar ${flipped?'white':'black'}`}><Crown size={16}/></span><div><strong>{playerName(flipped?'white':'black')}</strong><small>{flipped?whiteCount:blackCount} 枚棋子</small></div>{playing&&state.turn===(flipped?'white':'black')&&!state.winner?<span className="turn-badge" role="status"><span/>{botThinking?'电脑思考中':botPaused&&botControlsSide(botOptions,state.turn)?'电脑已暂停':'轮到落子'}</span>:null}</div>
            <GameTable zones={playing?customPlay.view.zones:undefined} project={project} turn={customPlay.viewTurn} pending={playing&&customPlay.pending} flipped={flipped} disabled={!!state.winner||(!room&&botControlsSide(botOptions,customPlay.viewTurn))||!!room&&room.side!==customPlay.viewTurn} selectedAction={customPlay.selectedAction} onSelect={customPlay.selectAction} onMove={tryMove}>
              <Board project={project} pieces={visiblePieces} pending={playing&&customPlay.pending} markers={playing?customPlay.view.markers:undefined} selected={selected} hints={playing&&project.ui.showHints?project.rules.engine==='custom'?customPlay.hints(selected):hints(project,state,selected):[]} lastMove={playing?state.history.at(-1):undefined} flipped={flipped} onCell={cellClick} onDrop={drop} onPick={cell=>{playBoardSound('pick');setSelected(cell);}} canDrag={piece=>!playing||(!state.winner&&piece.side===state.turn&&customPlay.canDrag(piece)&&(!room||room.side===state.turn)&&(!!room||!botControlsSide(botOptions,state.turn)))} invalid={invalid} tool={playing?'play':tool}/>
            </GameTable>
            <div className="player-strip bottom"><span className={`player-avatar ${flipped?'black':'white'}`}><Crown size={16}/></span><div><strong>{playerName(flipped?'black':'white')}</strong><small>{flipped?blackCount:whiteCount} 枚棋子</small></div>{playing&&state.turn===(flipped?'black':'white')&&!state.winner?<span className="turn-badge" role="status"><span/>{botThinking?'电脑思考中':botPaused&&botControlsSide(botOptions,state.turn)?'电脑已暂停':'轮到落子'}</span>:null}</div>
          </div></div>
          <BoardLegend project={project}/>
          {playing&&<CustomRulePanel view={customPlay.view} error={customPlay.error} pending={customPlay.pending} disabled={!!state.winner||(!room&&botControlsSide(botOptions,customPlay.viewTurn))||!!room&&room.side!==customPlay.viewTurn} onMove={tryMove} selectedAction={customPlay.selectedAction} onSelectAction={customPlay.selectAction}/>}
          {state.winner&&playing&&<div className="result-banner" role="status"><Crown size={18}/>{state.winner==='draw'?'本局和棋':`${sideName(state.winner)}获胜`}</div>}
          <div className="canvas-bottom">
            <div className="board-controls">
              <div className="floating-toolbar" role="group" aria-label="棋盘工具">
                {!playing&&<>
                  <button className={tool==='select'?'active':''} title="选择 / 移动棋子 · V" aria-label="选择工具" aria-pressed={tool==='select'} onClick={()=>setTool('select')}><MousePointer2 size={18}/></button>
                  <button className={tool==='place'?'active':''} title="放置棋子 · P" aria-label="放置棋子工具" aria-pressed={tool==='place'} onClick={()=>{setTool('place');setTab('pieces');setPanel('properties');}}><Plus size={19}/></button>
                  <button className={tool==='erase'?'active':''} title="擦除棋子 · E" aria-label="擦除棋子工具" aria-pressed={tool==='erase'} onClick={()=>setTool('erase')}><Eraser size={18}/></button>
                  <button className={tool==='region'?'active':''} title="绘制区域 · R" aria-label="绘制区域工具" aria-pressed={tool==='region'} onClick={()=>{setTool('region');setTab('regions');setPanel('properties');}}><Paintbrush size={17}/></button>
                  <i/>
                </>}
                <button title="撤销 · Ctrl+Z" aria-label="撤销" onClick={()=>undo()} disabled={!!room}><Undo2 size={17}/></button>
                <button title="重做 · Ctrl+Shift+Z" aria-label="重做" onClick={()=>undo(true)} disabled={!!room}><Redo2 size={17}/></button>
                <i/>
                <button title="翻转棋盘 · F" aria-label="翻转棋盘" aria-keyshortcuts="F" aria-pressed={flipped} onClick={()=>setFlipped(!flipped)}><RotateCcw size={17}/></button>
                {playing&&<button title="重新开始" aria-label="重新开始" onClick={resetGame}><RefreshCw size={17}/></button>}
                <SoundToggle/>
                <button ref={focusButton} title={`${focusLabel} · G / Esc`} aria-label={focusLabel} aria-keyshortcuts="G" aria-pressed={focused} onClick={()=>setFocused(f=>!f)}>{focused?<Minimize size={17}/>:<Maximize size={17}/>}</button>
              </div>
              <div className="floating-toolbar board-zoom" role="group" aria-label="棋盘缩放">
                <button aria-label="缩小棋盘" title="缩小棋盘 · −" disabled={zoom<=60} onClick={()=>setZoom(z=>Math.max(60,z-10))}><Minus size={15}/></button>
                <button className="zoom-reset" title="还原显示比例 · 0" aria-label={`还原显示比例（当前 ${zoom}%）`} onClick={()=>setZoom(100)}>{zoom}%</button>
                <button aria-label="放大棋盘" title="放大棋盘 · +" disabled={zoom>=140} onClick={()=>setZoom(z=>Math.min(140,z+10))}><ZoomIn size={15}/></button>
              </div>
            </div>
            {!playing&&!focused&&<p className="canvas-hint">{tool==='erase'?'点击棋子擦除':tool==='place'?'从属性面板选择棋子，再点击棋盘放置':tool==='region'?'从属性面板选择区域，再点击棋格标记':'点击或拖动棋子调整布局'}</p>}
          </div>
        </section>
        <aside className="right-panel" aria-label={playing?'对局侧栏':'编辑侧栏'}>
          <div className="panel-tabs">
            <button className={panel==='properties'?'active':''} aria-pressed={panel==='properties'} onClick={()=>setPanel('properties')}><Settings2 size={16}/>{playing?'对局信息':'属性设置'}</button>
            <button className={panel==='ai'?'active':''} aria-pressed={panel==='ai'} onClick={()=>setPanel('ai')}><Sparkles size={16}/>AI 助手</button>
          </div>
          {panel==='properties'&&!playing&&<div className="editor-tabs" role="group" aria-label="属性分类">
            {tabs.map(({id,name,icon:Icon})=><button key={id} className={tab===id?'active':''} aria-pressed={tab===id} onClick={()=>{setTab(id);if(canEdit)setTool(id==='pieces'?'place':id==='regions'?'region':'select');}}><Icon size={14}/>{name}</button>)}
          </div>}
          <div className="panel-scroll">
            {panel==='ai'?aiPanel:playing?<div className="game-panel">
              <div className="game-metrics"><div><strong>{state.history.length}</strong><span>步</span></div></div>
              {project.rules.engine==='xiangqi'&&state.data.check===true&&!state.winner&&<p className="check-banner">将军 · 请先解除将帅受到的攻击</p>}
              {!room&&botOptions&&<BotStatus options={botOptions} thinking={botThinking} paused={botPaused} error={botError} stats={botStats} onPause={()=>{cancelBot();setBotPaused(p=>!p);setBotError('');}} onManual={()=>{cancelBot();setBotOptions(null);setBotError('');}}/>}
              {project.ui.showHistory&&<>
                <h2 className="section-caption history-heading">对局记录</h2>
                {state.history.length?<div className="move-list">{Array.from({length:Math.ceil(state.history.length/2)},(_,i)=><div key={i}><span>{i+1}.</span>{state.history.slice(i*2,i*2+2).map((m,j)=><span key={j}><i className={`side-dot ${m.side}`}/>{m.text}</span>)}</div>)}</div>:<p className="empty-history">暂无走子记录</p>}
              </>}
            </div>:<Inspector tab={tab} project={project} update={update} brush={brush} setBrush={b=>{setBrush(b);setTool('place');}} region={region} setRegion={id=>{setRegion(id);setTool('region');}} openCode={openCode} toast={toast}/>}
          </div>
        </aside>
      </div>
    </main>}
    <input type="file" accept=".json,application/json" ref={fileRef} hidden onChange={e=>void importFile(e.target.files?.[0])}/>
    {notification&&<div className="toast" role="status"><Check size={17}/><span>{notification}</span><button aria-label="关闭提示" onClick={()=>setNotification('')}><X size={14}/></button></div>}
    {dialog==='publish'&&<Suspense fallback={null}><PublishDialog project={project} onClose={closeDialog}/></Suspense>}
    {dialog==='bot'&&<BotSetup project={project} options={botOptions} onClose={closeDialog} onStart={beginLocal}/>}
    {dialog==='settings'&&<Modal title="连接你的 AI 模型" subtitle="支持兼容 Chat Completions 的云端接口与本地模型服务。" onClose={closeDialog}><div className="modal-body"><label className="field-label">API 地址<input placeholder="https://your-api.example.com/v1" value={aiSettings.endpoint||''} onChange={e=>setAISettings({...aiSettings,endpoint:e.target.value})}/></label><label className="field-label">模型名称<input placeholder="输入服务商提供的模型 ID" value={aiSettings.model||''} onChange={e=>setAISettings({...aiSettings,model:e.target.value})}/></label><label className="field-label">API Key <small>本地无鉴权服务可留空</small><input type="password" autoComplete="off" placeholder="sk-…" value={aiSettings.key} onChange={e=>setAISettings({...aiSettings,key:e.target.value})}/></label><div className="info-note"><ShieldCheck size={18}/><p>请求由浏览器直接发送到你指定的接口；该接口需支持跨域（CORS）。密钥仅保存在当前页面内存中，刷新即清除。当前项目与设计描述会发送给该模型。</p></div><button className="button primary full" onClick={()=>{if(!aiSettings.endpoint||!aiSettings.model){toast('请填写 API 地址和模型名称。');return;}try{localStorage.setItem('qijing-ai-config',JSON.stringify({endpoint:aiSettings.endpoint,model:aiSettings.model}));}catch{/* key is never persisted */}setDialog(null);setPanel('ai');toast('模型配置已更新。');}}><Check size={16}/>保存配置</button></div></Modal>}
    {dialog==='room'&&<Modal title={room?'一起下盘好棋':'让棋局，连接彼此。'} subtitle={room?'分享房间码，邀请朋友加入这场对局。':'由房主浏览器处理规则，落子实时同步。'} onClose={closeDialog}><div className="modal-body">{room?<><div className="room-code"><span>房间码</span><strong>{room.code}</strong><button className="icon-button" aria-label="复制房间码" onClick={()=>void copy(room.code)}><Copy size={18}/></button></div><div className="room-transport"><Wifi size={14}/>{room.mode==='p2p'?'WebRTC 点对点连接':'自定义 WebSocket 服务器'}<span>{room.host?'你是房主':sideName(room.side)}</span></div><div className="players-list">{room.players.map((p,i)=><div key={p.id}><span className={`player-avatar ${p.side}`}><Users size={16}/></span><strong>{p.name}</strong><span>{i===0?'房主 · ':''}{sideName(p.side)}</span></div>)}{room.players.length===1&&<div className="waiting-player"><LoaderCircle size={17}/><span>等待朋友加入……</span></div>}</div><button className="button full" onClick={()=>{const url=new URL(location.origin+location.pathname);url.searchParams.set('room',room.code);if(room.mode==='server'){url.searchParams.set('mode','server');url.searchParams.set('server',network.server);}void copy(url.toString());}}><Copy size={15}/>复制邀请链接</button><p className="muted tiny">房间最多 8 人；房主执{sideName('white')}，首位加入者执{sideName('black')}，其他人观战。房主关闭页面后房间结束。</p><button className="button danger full" onClick={()=>{roomRef.current?.close();roomRef.current=null;setDialog(null);toast('已离开房间，棋局保留在本地。');}}>离开房间</button></>:<><label className="field-label">你的昵称<input maxLength={20} value={network.name} onChange={e=>setNetwork({...network,name:e.target.value})}/></label><div className="segmented"><button className={network.mode==='p2p'?'active':''} onClick={()=>setNetwork({...network,mode:'p2p'})}><Wifi size={15}/>房主托管</button><button className={network.mode==='server'?'active':''} onClick={()=>setNetwork({...network,mode:'server'})}><Monitor size={15}/>指定服务器</button></div>{network.mode==='server'?<label className="field-label">WebSocket 服务器地址<input value={network.server} placeholder="wss://your-server.example.com" onChange={e=>setNetwork({...network,server:e.target.value})}/><small>使用项目内 server/relay.mjs 启动，生产环境需 WSS。</small></label>:<><p className="muted small">默认通过 PeerJS 公共信令服务建立 WebRTC 连接。部分网络需要自备 TURN 服务，或切换到指定服务器。</p><details className="advanced-settings"><summary>自定义信令 / TURN 服务</summary><label className="field-label">PeerServer 地址<input value={network.signal} placeholder="留空使用公共信令服务" onChange={e=>setNetwork({...network,signal:e.target.value})}/></label><label className="field-label">ICE servers JSON<textarea rows={3} placeholder={'[{"urls":"turn:your-server:3478","username":"user","credential":"…"}]'} value={network.iceServers} onChange={e=>setNetwork({...network,iceServers:e.target.value})}/></label></details></>}{networkError&&<p className="error-box">{networkError}</p>}<button className="button primary full" disabled={joining} onClick={()=>void connectRoom()}>{joining?<LoaderCircle className="spin" size={16}/>:<Plus size={17}/>}用当前项目创建房间</button><div className="or-divider"><span>或加入已有房间</span></div><div className="join-row"><input aria-label="房间码" placeholder="输入房间码" maxLength={12} value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase())}/><button className="button" disabled={joining||roomCode.trim().length<6} onClick={()=>void connectRoom(true)}>加入<ChevronRight size={14}/></button></div>{joining&&<button className="text-button" onClick={()=>roomRef.current?.close()}>取消连接</button>}</>}</div></Modal>}
    {dialog==='code'&&<Modal title="用代码，定义每一步。" subtitle="JavaScript 规则在隔离 Worker 中执行，可读取棋盘、棋子、区域与自定义状态。" onClose={closeDialog} wide><div className="code-dialog-body"><div className="code-file"><Code2 size={15}/>rules.js<span>JavaScript</span><span className="sandbox-badge"><ShieldCheck size={12}/>隔离沙箱 · 2s 超时</span></div><textarea className="code-editor" spellCheck={false} aria-label="JavaScript 规则代码" value={code} onChange={e=>setCode(e.target.value)} onKeyDown={e=>{if(e.key==='Tab'){e.preventDefault();const input=e.currentTarget,start=input.selectionStart,end=input.selectionEnd;setCode(code.slice(0,start)+'  '+code.slice(end));requestAnimationFrame(()=>{input.selectionStart=input.selectionEnd=start+2;});}}}/><div className="code-help"><code>onMove(state, move, project)</code><span>返回 <code>{'{ valid, pieces, turn, winner?, data?, message? }'}</code></span></div>{codeError&&<p className={codeError.startsWith('✓')?'success-box':'error-box'}>{codeError}</p>}<div className="modal-actions"><button className="button" disabled={codeTesting} onClick={()=>void testCode()}>{codeTesting?<LoaderCircle size={15} className="spin"/>:<Play size={15}/>}运行示例走子</button><button className="button" disabled={codeTesting} onClick={()=>void testBotCode()}><Monitor size={15}/>测试电脑走子</button><button className="button primary" disabled={!canEdit} onClick={()=>{if(code.length>200000){setCodeError('代码不能超过 200,000 字符。');return;}update({...project,rules:{...project.rules,engine:'custom',code}});setDialog(null);toast('已应用自定义规则，开始试玩即可运行。');}}><Check size={16}/>应用规则</button></div><p className="muted tiny">不提供 DOM、存储或网络访问。示例运行仅验证一次走子；完整行为请在试玩中检查。自定义胜负、回合状态可存入 state.data。人机对弈可在同一代码中添加 getLegalMoves(state, project) 和 evaluate(state, side, project)，由 AI 助手协助生成。</p></div></Modal>}
    {dialog==='templates'&&<Modal title="模板库" subtitle="切换前可将当前项目保存到「我的作品」。" onClose={closeDialog} wide>
      <div className="template-gallery">{[...CLASSIC_TEMPLATES,TEMPLATES[4]].map(t=><button key={t.id} onClick={()=>chooseTemplate(t)}><div><Board mini project={t} pieces={t.pieces}/></div><h3>{t.name}<ArrowUpRight size={16}/></h3><p>{t.description}</p><span>{TEMPLATE_TAGS[t.id]}</span></button>)}</div>
    </Modal>}
    {dialog==='library'&&<Modal title="我的作品" onClose={closeDialog}>
      <div className="modal-body">
        {library.length?<div className="saved-projects">{library.map(p=><button key={p.id} className="button saved-project" onClick={()=>openSavedProject(p)}><FileJson size={16}/><span>{p.name}</span><ChevronRight size={14}/></button>)}</div>:<p className="muted">暂无已保存的作品。可在「项目」菜单中保存当前作品。</p>}
      </div>
    </Modal>}
    {dialog==='help'&&<Modal title="欢迎来到棋局工坊 v2" subtitle="一个让你自由定义棋类游戏的创作空间。" onClose={closeDialog}><div className="modal-body help-body">{[['01','从经典出发','选择国际象棋、中国象棋、五子棋、黑白棋或井字棋模板，也可新建空白项目。'],['02','定义你的规则','编辑棋盘尺寸与配色，摆放棋子，绘制特殊区域。内置规则可直接试玩，自定义规则可用 JavaScript 编写。'],['03','和 AI 一起创作','在 AI 助手中配置兼容接口，描述设计要求。生成内容会先展示预览，点击应用后才修改项目。'],['04','与朋友一起下棋','创建房间并分享房间码。默认房主浏览器托管，或连接自行部署的 WebSocket 服务器。'],['05','让作品自由流动','项目自动保存在当前浏览器。保存作品可加入本地作品库，导出 JSON 可跨设备分享完整设计。']].map(([n,title,text])=><div className="help-step" key={n}><span>{n}</span><div><h4>{title}</h4><p>{text}</p></div></div>)}<h4 className="shortcut-heading">快捷键</h4><p className="shortcut-note">输入文字或编辑代码时，棋盘快捷键会暂停。Mac 使用 ⌘；编辑工具仅在编辑模式下生效。系统启用减少动态效果时，棋子动画自动关闭。</p><div className="shortcuts">{SHORTCUTS.map(([label,key])=><span key={label}>{label}<kbd>{key}</kbd></span>)}</div></div></Modal>}
    {promotion&&<Modal title="选择升变棋子" subtitle="你的兵已抵达底线。" onClose={()=>setPromotion(null)}><div className="promotion-options">{(['q','r','b','n'] as const).map((p,i)=><button key={p} onClick={()=>{setPromotion(null);void submitMove({...promotion,promotion:p});}}><PieceIcon type={p} side={state.turn}/><span>{['后','车','象','马'][i]}</span></button>)}</div></Modal>}
  </div>;
}
