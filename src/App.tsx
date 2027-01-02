import { AppInstall } from './AppInstall';
import { GalleryDisplay, useGalleryInk } from './gallery-display';
import {freeStep,saveFree,startFree,type FreePosition,type FreeAction} from './free-play';
import {useFreeTable} from './DesignDesk';
import {Hand, BookOpen} from 'lucide-react';
import { useTableFit } from './useTableFit';
import {Toolbox,categories} from './Toolbox';
import {Assistant} from './Assistant';
import {StudioMenu,type Brush} from './StudioMenu';
import {BoardInspector,paintCells} from './BoardInspector';
import {PieceInspector} from './PieceInspector';
import {asVisual,isVisual,placementTemplate} from './visual';
import {dropHints, editorPreview, type PreviewMode} from './editor-preview';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, ArrowUpRight, Check, ChevronDown, ChevronRight, Code2, Copy, Crown, Eraser, FolderOpen, Grid2X2, LoaderCircle, Maximize, Minimize, Moon, Sun, Minus, Monitor, MousePointer2, Paintbrush, Play, Plus, Redo2, RotateCcw, Save, Settings2, ShieldCheck, Sparkles, LayoutGrid, Scissors, Square, Undo2, Users, Wifi, X, ZoomIn, RefreshCw } from 'lucide-react';
import { CustomRulePanel, neutralPiece, useCustomPlay } from './custom-play';
import { ProjectLibrary } from './ProjectLibrary';
import { Promotion, promotionTargets } from './Promotion';
import { Board, PieceIcon } from './Board';
import { listenForBoardAudio, playBoardSound, playMoveSound } from './board-audio';
import { SoundToggle } from './SoundToggle';
import { BoardLegend } from './BoardTerrain';
import {BoardTable} from './BoardTable';
import {dealPiece, storePiece, usesStoneSupply, hasPieceBoxes, type Stock} from './piece-box';
import { galleryHash, parseGalleryHash } from './gallery-format';
import { Inspector, Modal, type Tab } from './components';
import { coord, clone, sameCell, sideLabel, usesRedSide, uid, validateProject, type Cell, type GameState, type Move, type Piece, type Project, type Side } from './model';
import originalIntransitive from '../scripts/rules/intransitive.js?raw';
import {visualIntransitiveCopy} from './intransitive';
import originalWrestle from '../scripts/rules/wrestle.js?raw';
import { visualWrestleCopy } from './wrestle';
import { TEMPLATES, CLASSIC_TEMPLATES, TEMPLATE_TAGS, CUSTOM_CODE } from './templates';
import { applyMove, hints, initialState } from './engine';
import { runRule } from './sandbox';
import { type AISettings } from './ai';
import { chooseBotMove } from './bot';
import { BotSetup, BotStatus, botControlsSide, type BotOptions } from './BotControls';
import { navigateGameHistory } from './bot-history';
import type { SearchResult } from './bot-search';
import {QRCodeSVG} from 'qrcode.react';
import type {GalleryPosition} from './gallery-display';
import { Room, type NetworkConfig, type RoomInfo, type Snapshot } from './network';
import { useTheme, type ThemeMode, themeAccent, shortcutFor, isTypingTarget, SHORTCUTS, useBoardFit } from './interactions';

const GalleryPage=lazy(()=>import('./Gallery').then(m=>({default:m.GalleryPage})));
const PublishDialog=lazy(()=>import('./PublishDialog').then(m=>({default:m.PublishDialog})));

const STORAGE='qijing-project-v1', LIBRARY='qijing-library-v1';
const themeModes = { light: '浅色模式', dark: '深色模式', system: '跟随系统' } satisfies Record<ThemeMode, string>;
function loadProject(){
  try{
    const raw=localStorage.getItem(STORAGE);
    if(raw)return validateProject(JSON.parse(raw));
  }catch{/* A previous draft could not be loaded. */}
  const project=clone(TEMPLATES[0]);
  project.name='国际象棋变体';
  project.id=uid();
  project.board={...project.board,theme:'sage',light:'#eff1dc',dark:'#89aa92'};
  return validateProject(asVisual(project));
}
function entryPiece(project:Project){
  return project.pieces.find(p=>p.type==='n'&&p.side==='white')??project.pieces[0];
}
function loadLibrary():Project[]{return JSON.parse(localStorage.getItem(LIBRARY)||'[]').map(validateProject);}
function safeState(p:Project):GameState{try{return initialState(p);}catch{return {pieces:clone(p.pieces),turn:p.rules.firstTurn,winner:null,history:[],data:{}};}}
type Dialog='settings'|'room'|'code'|'help'|'templates'|'library'|'bot'|'publish'|null;
export default function App(){
  const [galleryRoute,setGalleryRoute]=useState(()=>parseGalleryHash(location.hash));
  const inGallery=galleryRoute.page==='gallery';
  // Online rooms own their game. The draft, local play and both undo stacks stay untouched.
  const [draft,setProject]=useState<Project>(loadProject);
  const [galleryPosition,setGalleryPosition]=useState<GalleryPosition>();
  const galleryRoomProject=galleryPosition?.project;
  const [fromCurrent,setFromCurrent]=useState(true);
  const [online,setOnline]=useState<{project:Project;state:GameState;returnHash:string;free?:FreePosition;startedFree?:boolean}>();
  const project=online?.project??draft;
  const [library,setLibrary]=useState<Project[]>([]);
  const [localState,setState]=useState<GameState>(()=>safeState(draft));
  const state=online?.state??localState;
  const [localPlay,setPlaying]=useState(false),[tab,setTab]=useState<Tab>('pieces');
  const [localFree,setLocalFree]=useState<FreePosition>(),[createFree,setCreateFree]=useState(false);
  const free=online?online.free:localFree;
  const localStack=useRef({initial:undefined as FreePosition|undefined,past:[] as FreePosition[],future:[] as FreePosition[]});
  const roomStack=useRef({initial:undefined as FreePosition|undefined,past:[] as FreePosition[],future:[] as FreePosition[]});
  const stack=online?roomStack.current:localStack.current;
  const playing=!!online||localPlay;
  const match=playing||!!free;
  const [localBot,setBotOptions]=useState<BotOptions|null>(null),[botPaused,setBotPaused]=useState(false),[botThinking,setBotThinking]=useState(false);
  const botOptions=online?null:localBot;
  const [botError,setBotError]=useState(''),[botStats,setBotStats]=useState<SearchResult|null>(null);
  const botAbort=useRef<AbortController|null>(null);
  const [tool,setTool]=useState('select'),[selected,setSelected]=useState<Cell|undefined>(()=>entryPiece(project)),[flipped,setFlipped]=useState(false),[editorZoom,setEditorZoom]=useState(100);
  const [matchZoom,setMatchZoom]=useState(100);
  const galleryMatch=!!online?.returnHash&&!inGallery;
  const [ink,setInk]=useGalleryInk();
  const galleryTheme=inGallery||galleryMatch;
  const inkActive=galleryTheme&&ink;
  const { theme, mode: themeMode, setMode: setThemeMode } = useTheme(inkActive);
  const [focused,setFocused]=useState(false),[invalid,setInvalid]=useState<{cell:Cell;sequence:number}>();
  const customPlay=useCustomPlay(project,state,playing&&!inGallery&&!free);
  const boardFit=useBoardFit(project.board.rows,project.board.cols,project.board.coordinates,!inGallery,hasPieceBoxes(project)||!!free?.hands.white||!!free?.hands.black||playing&&!!customPlay.view.zones?.length,project.board.pattern,project.board.hexLayout,match);
  useTableFit(boardFit.ref,galleryMatch);
  const [zoom,setZoom]=galleryMatch ? [matchZoom,setMatchZoom] as const : [editorZoom,setEditorZoom] as const;
  const maxZoom=galleryMatch?100:140;
  const focusButton=useRef<HTMLButtonElement>(null),lastFocus=useRef<HTMLElement|null>(null);
  const [activeBrush,setBrush]=useState<Brush>(()=>({type:entryPiece(project)?.type??project.pieceTypes[0].id,side:entryPiece(project)?.side??'white'}));
  const brush=project.pieceTypes.some(t=>t.id===activeBrush.type)?activeBrush:{...activeBrush,type:project.pieceTypes[0].id};
  const [region,setRegion]=useState(''),[preview,setPreview]=useState<PreviewMode>('legal');
  const [aiType,setAIType]=useState<string>();
  const [aiPieceOnly,setAIPieceOnly]=useState(false);
  const [aiStrategy,setAIStrategy]=useState(false);
  const sidePanel=useRef<HTMLElement>(null);
  const [dialog,setDialog]=useState<Dialog>(null),[panel,setPanel]=useState<'properties'|'ai'>('properties');
  const [notification,setNotification]=useState(''),[saved,setSaved]=useState(true),[storageError,setStorageError]=useState(false);
  const [aiSettings,setAISettings]=useState<AISettings>(()=>{try{return {...JSON.parse(localStorage.getItem('qijing-ai-config')||'{}'),key:''};}catch{return {endpoint:'',model:'',key:''};}});
  const [code,setCode]=useState(''),[codeError,setCodeError]=useState(''),[codeTesting,setCodeTesting]=useState(false);
  const [network,setNetwork]=useState<NetworkConfig>({mode:'p2p',server:'ws://localhost:8787',signal:'',iceServers:'',name:'棋友'});
  const [room,setRoom]=useState<RoomInfo|null>(null),[roomCode,setRoomCode]=useState(new URLSearchParams(location.search).get('room')||''),[joining,setJoining]=useState(false),[networkError,setNetworkError]=useState('');
  const [promotion,setPromotion]=useState<Move|null>(null);
  const [projectMenuOpen,setProjectMenuOpen]=useState(false);
  const projectMenu=useRef<HTMLDivElement>(null),projectMenuButton=useRef<HTMLButtonElement>(null);
  const projectPast=useRef<Project[]>([]),projectFuture=useRef<Project[]>([]),gamePast=useRef<GameState[]>([]),gameFuture=useRef<GameState[]>([]);
  const current=useRef({project,state,playing,room,free,revision:0});current.current={...current.current,project,state,playing,room,free};
  const roomRef=useRef<Room|null>(null),busy=useRef(false),toastTimer=useRef<ReturnType<typeof setTimeout>>(undefined),fileRef=useRef<HTMLInputElement>(null);
  const toast=useCallback((text:string)=>{setNotification(text);clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setNotification(''),4200);},[]);
  const closeDialog=useCallback(()=>setDialog(null),[]);
  useEffect(listenForBoardAudio,[]);
  useEffect(()=>{const handle=()=>{
    if(roomRef.current&&!current.current.room)roomRef.current.close();
    setGalleryPosition(undefined);
    setGalleryRoute(parseGalleryHash(location.hash));
  };window.addEventListener('hashchange',handle);return()=>window.removeEventListener('hashchange',handle);},[]);
  useEffect(()=>{if(inGallery){if(!current.current.room){cancelBot();setBotPaused(true);}setDialog(null);setPromotion(null);setFocused(false);setProjectMenuOpen(false);setNotification('');}},[inGallery]);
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
  function copyGalleryProject(source:Project,type?:string){
    if(room||joining){toast('请先离开联机房间，再复制作品。');return;}
    try{
      // Convert only the published original. Never overwrite a modified script or saved draft.
      const original=source.id==='wrestle-chess'&&source.rules.code.replaceAll('\r','').trim()===originalWrestle.replaceAll('\r','').trim();
      const rps=source.id==='intransitive'&&source.rules.code.replaceAll('\r','').trim()===originalIntransitive.replaceAll('\r','').trim();
      const design=original?asVisual(visualWrestleCopy(source)):rps?asVisual(visualIntransitiveCopy(source)):source;
      const draft=validateProject(project),copy={...validateProject(design),id:uid(),name:source.name.slice(0,55)+' · 副本'};
      const next=[copy,draft,...loadLibrary().filter(p=>p.id!==draft.id)];
      localStorage.setItem(LIBRARY,JSON.stringify(next));setLibrary(next);update(copy);
      const kind=type??(isVisual(copy)?entryPiece(copy)?.type:undefined);
      const piece=copy.pieces.find(p=>p.type===kind&&p.side==='white')??copy.pieces.find(p=>p.type===kind);
      setBrush({type:kind??copy.pieceTypes[0].id,side:piece?.side??'white'});setSelected(piece);
      setRegion('');setTab(kind?'pieces':'board');setTool('select');setPanel('properties');openEditor();
      toast('已创建作品副本，原草稿已保存在「我的作品」中。');
    }catch(error){toast('复制失败：'+(error as Error).message);}
  }
  function cancelBot(){botAbort.current?.abort();botAbort.current=null;setBotThinking(false);current.current.revision++;}
  useEffect(()=>{
    if(inGallery||free||!playing||room||joining||!botOptions||botPaused||state.winner||!botControlsSide(botOptions,state.turn))return;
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
  },[inGallery,free,playing,room,joining,botOptions,botPaused,state,project]);
  const skipInitialSave=useRef(Boolean(roomCode)||inGallery);
  useEffect(()=>{
    // Opening an invite in another tab must not write an older draft over the editor's latest changes.
    if(skipInitialSave.current){skipInitialSave.current=false;return;}
    setSaved(false);
    const timeout=setTimeout(()=>{
      try{
        localStorage.setItem(STORAGE,JSON.stringify(draft));
        setSaved(true);setStorageError(false);
      }catch{setStorageError(true);}
    },450);
    return ()=>clearTimeout(timeout);
  },[draft]);
  useEffect(()=>()=>{const c=roomRef.current;roomRef.current=null;c?.close();clearTimeout(toastTimer.current);},[]);
  useEffect(()=>{
    if(!match)setFocused(false);
    else if(!inGallery&&matchMedia('(max-width:820px)').matches)window.scrollTo(0,0);
  },[match,inGallery]);
  useEffect(()=>{if(!invalid)return;const timeout=setTimeout(()=>setInvalid(undefined),450);return()=>clearTimeout(timeout);},[invalid]);
  useEffect(()=>{if(!focused)return;setProjectMenuOpen(false);lastFocus.current=document.activeElement as HTMLElement;focusButton.current?.focus();return()=>{if(lastFocus.current?.isConnected)lastFocus.current.focus();};},[focused]);
  useEffect(()=>{
    if(!roomCode)return;
    const url=new URL(location.href),search=url.searchParams;
    const server=search.get('server');
    if(search.get('mode')==='server')setNetwork(n=>({...n,mode:'server',server:server||n.server}));
    // Invitations are single-use navigation, not part of the work's share URL.
    for(const key of ['room','mode','server'])search.delete(key);
    history.replaceState(history.state,'',url);
    setDialog('room');
  },[]);
  function update(p:Project){
    if(p===project)return;
    if(current.current.room){toast('请先离开房间，再修改项目。');return;}
    cancelBot();setBotOptions(null);setBotError('');setPromotion(null);
    projectPast.current.push(clone(project));
    projectPast.current=projectPast.current.slice(-80);
    projectFuture.current=[];
    setProject(p);
    if(tool==='hand')setTool('select');
    setSelected(prev=>prev&&project.id===p.id&&p.pieces.some(pc=>
      sameCell(pc,prev)&&pc.type===brush.type&&pc.side===brush.side
    )?prev:undefined);
    setLocalFree(undefined);setState(safeState(p));setPlaying(false);
    current.current.revision++;
  }
  function chooseTemplate(template:Project){if(room){toast('请先离开房间，再切换模板。');return;}
    const stones=['reversi','gomoku'].includes(template.rules.engine);
    const p=stones?placementTemplate(template):asVisual(clone(template));
    p.id=uid();update(p);setBrush({type:p.pieceTypes[0].id,side:p.rules.firstTurn});setPreview('legal');
    setRegion('');setTab('pieces');setTool('select');setPanel('properties');setDialog(null);toast(`已载入「${p.name}」。`);}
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
  function save(){if(online||joining){toast('联机对局不会写入我的作品。');return;}try{const p=validateProject(project);const list=[p,...loadLibrary().filter(x=>x.id!==p.id)];localStorage.setItem(STORAGE,JSON.stringify(p));localStorage.setItem(LIBRARY,JSON.stringify(list));setLibrary(list);setSaved(true);toast('项目已保存到「我的作品」。');}catch(error){toast(`保存失败：${(error as Error).message}`);}}
  function showLibrary(){
    try{setLibrary(loadLibrary());setNotification('');setDialog('library');}
    catch{toast('读取作品库失败，请检查浏览器存储。');}
  }
  function changeLibrary(next:Project[]){
    try{
      const latest=loadLibrary();
      if(JSON.stringify(latest)!==JSON.stringify(library)){
        setLibrary(latest);toast('作品库已有变化，请重新确认。');return false;
      }
      localStorage.setItem(LIBRARY,JSON.stringify(next));
      setLibrary(next);
      return true;
    }catch{toast('作品库更新失败，请检查浏览器存储空间。');return false;}
  }
  function exportProject(source:Project=project){try{const p=validateProject(source);const blob=new Blob([JSON.stringify(p,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`${p.name.replace(/[<>:"/\\|?*]/g,'-')}.qijing.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('完整项目已导出，包含棋盘、棋子、区域、规则与界面设置。');}catch(error){toast((error as Error).message);}}
  async function importFile(file?:File){if(!file)return;if(room){toast('请先离开房间，再导入项目。');return;}try{if(file.size>500000)throw new Error('项目文件不能超过 500 KB。');const p=validateProject(JSON.parse(await file.text()));update(p);setBrush({type:p.pieceTypes[0].id,side:'white'});setRegion('');setTool('select');setPanel('properties');setTab('pieces');toast(`已导入「${p.name}」。${p.rules.engine==='custom'?'自定义代码将在试玩时运行。':''}`);}catch(error){toast(`导入失败：${(error as Error).message}`);}finally{if(fileRef.current)fileRef.current.value='';}}
  function syncFree(next:FreePosition|undefined,base=current.current.state){
    const before=current.current;
    const revision=before.revision+1;
    current.current={...before,free:next,state:base,revision};
    if(before.room){
      setOnline(g=>g&&{...g,state:base,free:next,startedFree:next?g.startedFree:false});
      roomRef.current?.broadcast({project:before.project,state:base,free:next,revision});
    }else setLocalFree(next);
  }
  function switchFree(){
    if(joining||room&&!room.host||busy.current)return;
    try{
      const base=free&&online?.startedFree?initialState(project):state;
      cancelBot();setPanel('properties');setSelected(undefined);setPromotion(null);
      stack.past=[];stack.future=[];
      stack.initial=free?undefined:startFree(project,playing?base:undefined,customPlay.view.zones);
      syncFree(stack.initial,base);
    }catch(error){toast('暂时无法使用规则模式：'+(error as Error).message);}
  }
  function replaceFree(next:FreePosition){
    const before=current.current;
    if(!before.free||before.free===next||before.room&&!before.room.host)return;
    const history=before.room?roomStack.current:localStack.current;
    history.past=[...history.past.slice(-59),before.free];history.future=[];
    syncFree(next);
  }
  function sendFree(action:FreeAction){
    if(room&&!room.host){
      if(room.side!=='spectator')roomRef.current?.requestFree(action,current.current.revision);
    }else if(current.current.free)replaceFree(freeStep(project,current.current.free,action));
  }
  function undo(redo=false){
    if(free){
      if(room&&!room.host)return;
      const next=(redo?stack.future:stack.past).pop();
      if(next){(redo?stack.past:stack.future).push(free);syncFree(next);}
      return;
    }
    if(room){toast('联机对局中不能撤销，请由房主重新开始。');return;}
    if(playing){
      const next=navigateGameHistory(state,gamePast.current,gameFuture.current,redo,botOptions?.mode==='human'?botOptions.humanSide:undefined);
      if(!next){toast(redo?'没有可重做的走子。':'还没有可撤销的走子。');return;}
      cancelBot();if(botOptions?.mode==='watch')setBotPaused(true);setBotError('');setBotStats(null);setPromotion(null);
      setState(next);current.current.state=next;setSelected(undefined);
    }else{
      const from=redo?projectFuture.current:projectPast.current,to=redo?projectPast.current:projectFuture.current,p=from.pop();
      if(p){if(tool==='hand')setTool('select');to.push(clone(project));setProject(p);setState(safeState(p));setSelected(s=>s&&p.pieces.some(pc=>sameCell(pc,s)&&pc.type===brush.type&&pc.side===brush.side)?s:undefined);current.current.revision++;}
      else toast(redo?'没有可重做的修改。':'还没有修改记录。');
    }
  }
  useEffect(()=>{
    const handle=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||inGallery||(e.target as HTMLElement).closest?.('[role="dialog"],[role="menu"]'))return;
      if(projectMenuOpen&&e.key==='Escape'){e.preventDefault();closeProjectMenu();return;}

      const action=shortcutFor(e,isTypingTarget(e.target),!!dialog||!!promotion);if(!action)return;
      if(free&&!['escape','undo','redo','flip','focus','zoom-in','zoom-out','zoom-reset','theme'].includes(action))return;
      if(action==='escape'){
        if(dialog||promotion)return; // The modal owns Escape and restores focus.
        if(focused)setFocused(false);else {setSelected(undefined);setTool('select');}
        e.preventDefault();return;
      }
      // A focused button keeps its usual Space/Enter activation.
      if(action==='play'&&(e.target as HTMLElement).closest('button:not([role="gridcell"]),a,[role="button"]'))return;
      e.preventDefault();
      if(action==='save')save();else if(action==='export')exportProject();else if(action==='import')fileRef.current?.click();
      else if(action==='undo'||action==='redo')undo(action==='redo');
      else if(action==='flip')setFlipped(f=>!f);else if(action==='theme')setThemeMode(theme==='dark'?'light':'dark');
      else if(action==='focus')setFocused(f=>!f);else if(action==='play')start();else if(action==='help')setDialog('help');
      else if(action==='zoom-in')setZoom(z=>Math.min(maxZoom,z+10));else if(action==='zoom-out')setZoom(z=>Math.max(60,z-10));else if(action==='zoom-reset')setZoom(100);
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
      setNotification('');
    }catch(error){toast('无法开始：'+(error as Error).message);}
  }
  function start(){
    if(room||joining){setDialog('room');return;}
    if(free){setLocalFree(undefined);localStack.current={initial:undefined,past:[],future:[]};}
    if(match){cancelBot();setPlaying(false);current.current.playing=false;
      setSelected(tab==='pieces'?project.pieces.find(p=>p.side===brush.side&&p.type===brush.type):undefined);
      setNotification('');setTool('select');setPromotion(null);return;}
    beginLocal(null);
  }
  async function performMove(move:Move,side?:Side,revision?:number,signal?:AbortSignal){
    const before={...current.current},connection=roomRef.current;
    if(before.free)throw new Error('当前为自由模式。');
    if(busy.current)throw new Error('上一步正在处理，请稍后。');
    if(side&&side!==before.state.turn)throw new Error('尚未轮到你落子。');
    if(revision!==undefined&&revision!==before.revision)throw new Error('棋局已经更新，请重新落子。');
    busy.current=true;
    try{
      if(signal?.aborted)throw new DOMException('已取消','AbortError');
      const next=await applyMove(before.project,before.state,move,signal);
      if(signal?.aborted||current.current.revision!==before.revision||connection!==roomRef.current)throw new Error('棋局已更新，此次走子未应用。');
      if(before.room)setOnline(game=>game&&{...game,state:next});
      else {gamePast.current.push(clone(before.state));gameFuture.current=[];setState(next);}
      setSelected(undefined);
      current.current={...current.current,state:next,revision:before.revision+1};
      playMoveSound(before.state,next);
      connection?.broadcast({project:before.project,state:next,revision:current.current.revision});
      if(next.winner)toast(next.winner==='draw'?'本局和棋。':sideLabel(before.project,next.winner)+'获胜！');
    }finally{busy.current=false;}
  }
  async function submitMove(move:Move){try{if(!room&&botControlsSide(botOptions,current.current.state.turn))throw new Error('当前由电脑走子，可先暂停或改为双人操作。');if(room&&!room.host){if(room.side==='spectator')throw new Error('你正在观战。');if(room.side!==state.turn)throw new Error('尚未轮到你落子。');roomRef.current?.requestMove(move,current.current.revision);setSelected(undefined);return;}await performMove(move,room?.side==='white'?'white':undefined);}catch(error){setInvalid({cell:move.from||move.to,sequence:performance.now()});toast((error as Error).message);}}
  function tryMove(move:Move){if(!customPlay.ready)return;if(!room&&botControlsSide(botOptions,state.turn)){toast('当前由电脑走子。');return;}move=customPlay.prepareMove(move);if(promotionTargets(project,state,move).length){setPromotion(move);return;}void submitMove(move);}
  function pick(cell?:Cell){if(cell&&(!selected||!sameCell(selected,cell))&&(playing?state.pieces:project.pieces).some(p=>sameCell(p,cell)))playBoardSound('pick');setSelected(cell);}
  function cellClick(cell:Cell){
    if(playing){if(state.winner)return;if(!room&&botControlsSide(botOptions,state.turn)){toast('当前由电脑走子。');return;}if(room?.side==='spectator'){toast('你正在观战。');return;}if(room&&room.side!==state.turn){toast('尚未轮到你落子。');return;}if(project.rules.engine==='custom'){customPlay.click(cell,selected,pick,tryMove);return;}if(['gomoku','reversi'].includes(project.rules.engine)){tryMove({to:cell});return;}const p=state.pieces.find(p=>sameCell(p,cell));if(p?.side===state.turn){pick(selected&&sameCell(selected,cell)?undefined:cell);return;}if(selected)tryMove({from:selected,to:cell});else toast('先选择一枚当前阵营的棋子。');return;}
    if(room)return;
    if(tool==='hand' && !project.pieces.some(p=>sameCell(p,cell))){deal(brush,cell);return;}
    if(tool==='erase'){update({...project,pieces:project.pieces.filter(p=>!sameCell(p,cell))});return;}
    if(tool==='place'){place(cell,brush);return;}
    if(tool==='mask'||tool==='region'){paint([cell]);return;}
    if(project.pieces.some(p=>sameCell(p,cell)))inspect(cell);
    else pick();
  }
  function chooseStock(stock?:Stock){
    setSelected(undefined);
    if(stock){setBrush({type:stock.type,side:stock.side});playBoardSound('pick');}
    setTool(stock?'hand':'select');
  }
  function deal(stock:Stock,to:Cell){
    if(room||playing)return;
    try{
      update(dealPiece(project,stock,to));
      setTool('select');setSelected(to);setBrush({type:stock.type,side:stock.side});
      playBoardSound('place');
    }catch(error){toast((error as Error).message);}
  }
  function store(piece:Piece,side:Side){
    if(room||playing)return;
    if(side!==piece.side){toast('请把棋子放进同阵营的棋盒。');return;}
    if(!isVisual(project) && !(usesStoneSupply(project)&&piece.type===project.pieceTypes[0].id)
      && !confirm('转入手牌会将当前引擎替换为可视化规则，继续吗？'))return;
    try{
      update(storePiece(project,piece,side));
      setSelected(undefined);setTool('select');playBoardSound('place');
    }catch(error){toast((error as Error).message);}
  }
  function paint(cells:Cell[]){
    if(tool==='region'&&!project.regions.some(r=>r.id===region)){toast('请先添加或选择区域。');return;}
    update(paintCells(project,tool,region,cells));
  }
  function place(cell:Cell,b:Brush){
    update({...project,pieces:[...project.pieces.filter(p=>!sameCell(p,cell)),{id:uid(),...b,...cell}]});
    setSelected(cell);setBrush(b);playBoardSound('place');
  }
  function inspect(cell:Cell){
    const p=project.pieces.find(p=>sameCell(p,cell));
    if(!p)return;
    setTool('select');setPanel('properties');setTab('pieces');
    setBrush({side:p.side,type:p.type});pick(cell);setPreview('legal');
  }
  function chooseBrush(b:Brush){
    setBrush(b);setPreview('legal');setTab('pieces');setPanel('properties');
    setSelected(project.pieces.find(p=>p.type===b.type&&p.side===b.side));
    setTool(tool==='place'?'place':'select');
  }
  function addType(){
    const id='p'+uid().slice(0,12);
    const next:Project={...project,pieceTypes:[...project.pieceTypes,{id,name:'新棋子',shape:'token',symbol:'✦'}]};
    update(isVisual(project)||['chess','xiangqi'].includes(project.rules.engine)?asVisual(next):next);
    chooseBrush({...brush,type:id});setTool('place');
    if(!isVisual(project)&&['chess','xiangqi'].includes(project.rules.engine))toast('新增棋子已启用可视化规则，可撤销。');
  }
  function selectTab(id:Tab){
    setTab(id);setPanel('properties');setTool('select');
    if(id==='pieces')chooseBrush(brush);
    else setSelected(undefined);
    if(matchMedia('(max-width: 820px)').matches)sidePanel.current?.scrollIntoView({block:'start'});
  }
  function openHandSettings(){
    selectTab('regions');
    requestAnimationFrame(()=>sidePanel.current?.querySelector('.bi-boxes h3')?.scrollIntoView({block:'nearest'}));
  }
  function openAI(type?:string,strategy=false){
    setAIStrategy(strategy);
    setAIType(type);setAIPieceOnly(!!type);setPanel('ai');
    if(matchMedia('(max-width: 820px)').matches)sidePanel.current?.scrollIntoView({block:'start'});
  }
  function drop(from:Cell,to:Cell){if(playing){if(room&&room.side!==state.turn){toast('尚未轮到你落子。');return;}tryMove({from,to});return;}if(room)return;const piece=project.pieces.find(p=>sameCell(p,from));if(!piece||sameCell(from,to))return;update({...project,pieces:project.pieces.filter(p=>!sameCell(p,to)).map(p=>p.id===piece.id?{...p,...to}:p)});setSelected(to);setBrush({type:piece.type,side:piece.side});setTab('pieces');setPanel('properties');playBoardSound('place');}
  function resetGame(){
    if(room&&!room.host){toast('只有房主可以重新开始。');return;}
    try{
      const next=initialState(project);
      setPromotion(null);
      if(online)setOnline({...online,state:next});
      else {
        cancelBot();setBotPaused(false);setBotError('');setBotStats(null);
        setState(next);gamePast.current=[];gameFuture.current=[];
      }
      setSelected(undefined);
      current.current={...current.current,state:next,revision:current.current.revision+1};
      roomRef.current?.broadcast({project,state:next,revision:current.current.revision});
      toast('棋局已重置。');
    }catch(error){toast((error as Error).message);}
  }
  function openGalleryRoom(source:GalleryPosition){
    if(room){openEditor('room');return;}
    if(joining)return;
    setGalleryPosition(clone(source));
    setFromCurrent(!!source.free || !source.state.winner);
    setCreateFree(false);
    setNetworkError('');
    setDialog('room');
  }
  function closeRoomDialog(){
    if(joining)roomRef.current?.close();
    if(!room){setGalleryPosition(undefined);setRoomCode('');}
    setDialog(null);
  }
  function leaveRoom(){
    roomRef.current?.close();
    toast('已离开房间。');
  }
  function showRoomRoute(hash:string){
    const url=new URL(location.href);
    url.hash=hash;
    history.replaceState(history.state,'',url);
    setGalleryRoute(parseGalleryHash(hash));
    window.scrollTo(0,0);
  }
  async function connectRoom(join=false){
    if(roomRef.current||joining)return;
    const source=galleryRoomProject??draft;
    const returnHash=inGallery?location.hash:'';
    const selection=selected;
    cancelBot();
    setPromotion(null);
    setJoining(true);
    setNetworkError('');
    let active=false;
    let first:Snapshot|undefined;
    let roster:RoomInfo|null=null;
    const connection=new Room(network,{
      snapshot:()=>active
        ?{project:current.current.project,state:current.current.state,revision:current.current.revision,free:current.current.free}
        :first!,
      update:s=>{
        if(roomRef.current!==connection)return;
        if(!active){first=s;return;}
        const prev=current.current;
        if(s.revision<prev.revision)return;
        if(s.revision>prev.revision&&s.project.id===prev.project.id&&s.state.history.length===prev.state.history.length+1)playMoveSound(prev.state,s.state);
        current.current={...prev,...s};
        setOnline({project:s.project,state:s.state,free:s.free,returnHash});
        setSelected(undefined);
        setPromotion(null);
      },
      info:r=>{
        if(roomRef.current!==connection)return;
        roster=r;
        if(!active)return;
        setRoom(r);
        current.current.room=r;
        if(!r){
          // Discard only the transient game, including any in-flight move.
          roomRef.current=null;
          current.current.revision++;
          setOnline(undefined);
          setSelected(selection);
          setPanel(panel);
          setPromotion(null);
          setDialog(null);
          if(returnHash)showRoomRoute(returnHash);
        }
      },
      error:message=>{if(roomRef.current===connection){toast(message);setNetworkError(message);}},
      free:(action,revision)=>{
        const before=current.current;
        if(!active||roomRef.current!==connection||!before.room?.host||!before.free)throw new Error('当前未开启自由模式。');
        if(before.revision!==revision)throw new Error('棋盘已更新，请重新操作。');
        replaceFree(freeStep(before.project,before.free,action));
      },
      move:async(move,side,revision)=>{
        if(!active||roomRef.current!==connection)throw new Error('房间已关闭。');
        await performMove(move,side,revision);
      },
    });
    roomRef.current=connection;
    try{
      if(!join){
        const hostProject=validateProject(source);
        const position=fromCurrent?galleryPosition:undefined;
        const setup=position?.free ?? (!galleryRoomProject && localFree ? localFree : !position && createFree ? startFree(hostProject) : undefined);
        first={project:hostProject,revision:0,free:setup,state:setup
          ?{pieces:setup.pieces,history:[],turn:hostProject.rules.firstTurn,winner:null,data:{}}
          :position?.state ?? initialState(hostProject)};
      }
      await connection.open(join?roomCode:undefined);
      if(!first||!roster||roomRef.current!==connection)throw new Error('尚未收到有效棋局，请重试。');
      active=true;
      if(returnHash)showRoomRoute('');
      setGalleryPosition(undefined);
      current.current={...current.current,...first,playing:true,room:roster};
      roomStack.current={initial:first.free,past:[],future:[]};setCreateFree(false);
      setOnline({project:first.project,state:first.state,free:first.free,startedFree:!join&&!!first.free,returnHash});
      setRoomCode('');
      setRoom(roster);
      setPanel('properties');
      setSelected(undefined);
      toast(join?'已加入房间。':'房间已创建，分享房间码邀请朋友。');
    }catch(error){
      connection.close();
      roomRef.current=null;
      setNetworkError((error as Error).message);
    }finally{setJoining(false);}
  }
  async function copy(text:string){try{await navigator.clipboard.writeText(text);toast('已复制到剪贴板。');}catch{toast('浏览器未允许复制，请手动选中文本复制。');}}
  function openCode(){setCode(isVisual(project)?CUSTOM_CODE:project.rules.code);setCodeError('');setDialog('code');}
  async function testCode(){setCodeTesting(true);setCodeError('');try{const p={...project,rules:{...project.rules,engine:'custom' as const,visual:undefined,code}};const testState=safeState(p);const piece=testState.pieces.find(p=>p.side===testState.turn);const move:Move={from:piece?{row:piece.row,col:piece.col}:undefined,to:{row:piece?Math.max(0,piece.row-1):0,col:piece?.col||0}};const result=await runRule(code,testState,move,p);setCodeError(result.valid?'✓ 沙箱执行成功，测试走子通过。':`✓ 沙箱执行成功；测试走子被规则拒绝：${result.message||'不合法'}`);}catch(error){setCodeError(`错误：${(error as Error).message}`);}finally{setCodeTesting(false);}}
  async function testBotCode(){
    setCodeTesting(true);setCodeError('');const abort=new AbortController();
    try{const p={...project,rules:{...project.rules,engine:'custom' as const,visual:undefined,code}};validateProject(p);const result=await chooseBotMove(p,initialState(p),'normal',abort.signal);setCodeError(result.move?'✓ 电脑找到走法：'+JSON.stringify(result.move)+' · 搜索 '+result.depth+' 层':'✓ 执行成功，但当前没有合法走法。');}
    catch(error){setCodeError('错误：'+(error as Error).message);}finally{setCodeTesting(false);}
  }
  const freeUI=useFreeTable({
    project,flip:flipped,roomStart:online?.startedFree,
    role:!room?'local':room.host?'host':room.side==='spectator'?'spectator':'guest',
    controls:free?{value:free,initial:stack.initial??free,send:sendFree,replace:replaceFree}:undefined,
    apply:playing?undefined:position=>{
      update(saveFree(project,position));setSelected(undefined);setTool('select');toast('已设为初始布局，可撤销。');
    }
  });
  const visiblePieces=free?.pieces??(playing?state.pieces:project.pieces);
  const whiteCount=visiblePieces.filter(p=>p.side==='white'&&!neutralPiece(project,p)).length,blackCount=visiblePieces.filter(p=>p.side==='black'&&!neutralPiece(project,p)).length;
  const sideName=(side:string)=>sideLabel(project,side);
  const canEdit=!match&&!room;
  const focusLabel=focused?'退出棋盘放大':match?'放大试玩棋盘':'放大棋盘视图';
  const playerName=(side:Side)=>room?room.players.find(p=>p.side===side)?.name||'等待棋友…':sideName(side)+(playing&&botOptions?(botControlsSide(botOptions,side)?' · 电脑':' · 你'):'');
  const chosen=selected&&project.pieces.find(p=>sameCell(p,selected));
  const previewPiece=!match&&tab==='pieces'&&tool==='select'&&chosen?.type===brush.type&&chosen.side===brush.side
    &&(isVisual(project)||['chess','xiangqi'].includes(project.rules.engine))?chosen:undefined;
  const editDrop=!match&&tab==='pieces'&&tool==='select'&&project.rules.visual?.pieces[brush.type]?.action==='place';
  const {destinations,blocked}=useMemo(()=>{
    const blocked=new Map<number,string>();
    const destinations=editDrop?dropHints(project,brush,blocked):previewPiece?editorPreview(project,previewPiece,blocked):[];
    return {destinations,blocked};
  },[project,previewPiece,brush,editDrop]);
  const previewCells=editDrop||preview==='legal'?destinations:destinations.filter(c=>'preview' in c&&c.preview===preview);
  function previewRule(mode:PreviewMode){
    setPreview(mode);
    if(tool!=='select'&&chosen?.type===brush.type&&chosen.side===brush.side)setTool('select');
  }
  const propertyLabel=categories.find(c=>c.id===tab)!.name;
  const themePicker=<div className="icon-button theme-picker">
          {inkActive?<BookOpen size={17} aria-hidden="true"/>:themeMode==='system'?<Monitor size={17} aria-hidden="true"/>:themeMode==='dark'?<Moon size={17} aria-hidden="true"/>:<Sun size={17} aria-hidden="true"/>}
          <ChevronDown size={12} aria-hidden="true"/>
          <select aria-label="外观主题" title={inkActive?'墨水屏模式':themeModes[themeMode]} value={inkActive?'ink':themeMode} onChange={event=>{
            const value=event.target.value;
            if(galleryTheme)setInk(value==='ink');
            if(value!=='ink')setThemeMode(value as ThemeMode);
          }}>
            <option value="light">{themeModes.light}</option>
            <option value="dark">{themeModes.dark}</option>
            <option value="system">{themeModes.system}</option>
            {galleryTheme&&<option value="ink">墨水屏模式</option>}
          </select>
        </div>;
  const invite=new URL(location.origin+location.pathname);
  if(room){
    invite.searchParams.set('room',room.code);
    if(online?.returnHash)invite.hash=online.returnHash.split('?')[0];
    if(room.mode==='server'){
      invite.searchParams.set('mode','server');
      invite.searchParams.set('server',network.server);
    }
  }
  return <div data-gallery-ink={inkActive||undefined} className={`app studio ${galleryMatch?'gallery-match':''} ${usesRedSide(project)?'red-side':''} ${!inGallery&&match?'is-playing':''} ${focused&&!inGallery?'focus-mode':''}`} style={{'--accent':themeAccent(project.ui.accent,theme)} as CSSProperties}>
    {!(galleryRoute.page==='gallery'&&galleryRoute.id)&&<header className="app-header">
      <span className="brand"><span className="brand-icon" aria-hidden="true"><PieceIcon type="n"/></span><span>棋局工坊</span></span>
      {inGallery?<nav className="top-nav" aria-label="主导航">
        <button className={!inGallery?'active':''} aria-current={!inGallery?'page':undefined} onClick={()=>openEditor()}>{online?'返回联机':'编辑器'}</button>
        <button className={inGallery?'active':''} aria-current={inGallery?'page':undefined} onClick={()=>{location.hash=galleryHash();}}>作品广场</button>
      </nav>:<div className="project-heading">
          {online?<span className="project-picker project-breadcrumb"><strong>{project.name}</strong></span>:<><div className="project-menu" ref={projectMenu}>
            <button ref={projectMenuButton} className="project-picker project-breadcrumb" aria-label="项目" title="项目菜单 · 模板、保存、导入与导出" aria-expanded={projectMenuOpen} onClick={()=>setProjectMenuOpen(open=>!open)}><strong>{project.name||"未命名项目"}</strong><ChevronDown size={13}/></button>
            {projectMenuOpen&&<div className="project-menu-items" role="group" aria-label="项目操作">
              <button onClick={()=>runProjectAction(()=>setDialog('templates'))} disabled={!!room||joining}><Grid2X2 size={16}/>模板库</button>
              <button onClick={()=>runProjectAction(showLibrary)} disabled={!!room||joining}><FolderOpen size={16}/>我的作品</button>
              <button onClick={()=>runProjectAction(save)} title="Ctrl+S"><Save size={16}/>保存作品</button>
              <button onClick={()=>runProjectAction(()=>fileRef.current?.click())} title="Ctrl+O" disabled={!!room||joining}><ArrowUpFromLine size={16}/>导入 JSON</button>
              <button onClick={()=>runProjectAction(exportProject)} title="Ctrl+Shift+S"><ArrowDownToLine size={16}/>导出 JSON</button>
              <button onClick={()=>runProjectAction(()=>setDialog('publish'))} disabled={!!room||joining}><ArrowUpRight size={16}/>准备发布作品</button>
            </div>}
          </div>
          <span className={`save-status ${storageError?'error':''}`} title={storageError?'本地存储已满':saved?'已自动保存':'保存中…'}>
            <span className="status-dot"/><span className="save-status-label">{storageError?'本地存储已满':saved?'已自动保存':'保存中…'}</span>
          </span></>}
        </div>}
      <div className="header-end">
        {inGallery&&import.meta.env.PROD&&<AppInstall/>}
        {!inGallery&&<button className="gallery-link" aria-label="作品广场" onClick={()=>{location.hash=galleryHash();}}><LayoutGrid size={16}/><span>作品广场</span></button>}
        {themePicker}
      </div>
      {!inGallery&&<div className="project-actions">
          {!online&&<button className="button play-option" disabled={!!free||!!room||joining} onClick={()=>setDialog('bot')} aria-label="人机对弈" title="人机对弈"><Monitor size={16}/><span>人机对弈</span></button>}
          <button className={online?"button primary":"button play-option"} onClick={()=>{setNetworkError('');setDialog('room');}} aria-label="联机房间" title={room?`联机房间 · ${room.players.length} 人在线`:'联机房间'}><Users size={16}/><span>联机房间</span>{room&&<i className="online-dot"/>}</button>
          <button className="button play-option free-switch" disabled={joining||!!room&&!room.host} aria-pressed={!!free}
            aria-label={free&&(!room||room.host)?online?.startedFree?'切换到规则模式':'退出自由模式':'自由模式'}
            title={room&&!room.host?'由房主切换模式':free?online?.startedFree?'切换到规则模式':'退出自由模式':'自由模式'} onClick={switchFree}>
            <Hand size={16}/><span>自由模式</span>
          </button>
          {!online&&<button className="button primary" onClick={start} title={free?'结束自由模式，返回编辑':'切换编辑 / 试玩 · Space'}>{match?<Square size={14}/>:<Play size={15}/>}<span>{match?'返回编辑':'开始试玩'}</span></button>}
        </div>}
    </header>}
    {galleryRoute.page==='gallery'?<Suspense fallback={<main className="gallery-page gallery-empty" role="status">正在打开作品广场…</main>}><GalleryDisplay.Provider value={{ink,playerTools:themePicker,roomOpen:dialog==='room'}}><GalleryPage route={galleryRoute} onCopy={copyGalleryProject} onOnline={openGalleryRoom}/></GalleryDisplay.Provider></Suspense>:<main className={free?'workspace free-table':'workspace'}>
      <div className="editor-body">

        {!match&&<Toolbox project={project} tab={tab} brush={brush} onTab={selectTab} choose={chooseBrush} add={addType} help={()=>setDialog('help')} templates={()=>setDialog('templates')}/>}
        <section className={`canvas ${isVisual(project)?'visual-board':''}`} aria-label="棋盘工作区">
          <div className="board-viewport" ref={boardFit.ref}><div className="board-stage" style={{'--board-zoom':zoom/100,'--fit-board':`${boardFit.size}px`} as CSSProperties}><div className="player-strip"><span className={`player-avatar ${flipped?'white':'black'}`}><Crown size={16}/></span><div><strong>{playerName(flipped?'white':'black')}</strong><small>{flipped?whiteCount:blackCount} 枚棋子</small></div>{freeUI?<span className="turn-badge free-title">自由模式 · {freeUI.label}</span>:playing&&state.turn===(flipped?'white':'black')&&!state.winner?<span className="turn-badge" role="status"><span/>{botThinking?'电脑思考中':botPaused&&botControlsSide(botOptions,state.turn)?'电脑已暂停':'轮到落子'}</span>:null}</div>
            {freeUI?.table??<BoardTable turn={customPlay.viewTurn} zones={playing?customPlay.view.zones:undefined}
              disabled={!!state.winner||(!room&&botControlsSide(botOptions,customPlay.viewTurn))||!!room&&room.side!==customPlay.viewTurn}
              selectedAction={customPlay.selectedAction} onSelect={action=>{setSelected(undefined);customPlay.selectAction(action);}} onMove={tryMove}
              editor={canEdit?{held:tool==='hand'?brush:undefined,choose:chooseStock,deal,store,settings:openHandSettings}:undefined}
              board={{
                project,pieces:visiblePieces,pending:playing&&customPlay.pending,markers:playing?customPlay.view.markers:undefined,selected,
                dropPreview:playing?customPlay.dropPreview:editDrop?brush:undefined,
                onPaint:playing?undefined:paint,blocked,
                hints:playing?project.ui.showHints?project.rules.engine==='custom'?customPlay.hints(selected):hints(project,state,selected):[]:previewCells,
                lastMove:playing?state.history.at(-1):undefined,flipped,onCell:cellClick,onDrop:drop,
                onPick:cell=>{if(playing||tab==='regions')pick(cell);else inspect(cell);},
                canDrag:piece=>!playing||(!state.winner&&piece.side===state.turn&&customPlay.canDrag(piece)&&(!room||room.side===state.turn)&&(!!room||!botControlsSide(botOptions,state.turn))),
                invalid,tool:playing?'play':tool==='hand'?'select':tool,
              }}/>}
            <div className="player-strip bottom"><span className={`player-avatar ${flipped?'black':'white'}`}><Crown size={16}/></span><div><strong>{playerName(flipped?'black':'white')}</strong><small>{flipped?blackCount:whiteCount} 枚棋子</small></div>{!free&&playing&&state.turn===(flipped?'black':'white')&&!state.winner?<span className="turn-badge" role="status"><span/>{botThinking?'电脑思考中':botPaused&&botControlsSide(botOptions,state.turn)?'电脑已暂停':'轮到落子'}</span>:null}</div>
          </div></div>
          <BoardLegend project={project}/>
          {playing&&!free&&<CustomRulePanel view={customPlay.view} error={customPlay.error} pending={customPlay.pending} disabled={!!state.winner||(!room&&botControlsSide(botOptions,customPlay.viewTurn))||!!room&&room.side!==customPlay.viewTurn} onMove={tryMove} selectedAction={customPlay.selectedAction} onSelectAction={customPlay.selectAction}/>}
          {state.winner&&playing&&!free&&<div className="result-banner" role="status"><Crown size={18}/>{state.winner==='draw'?'本局和棋':`${sideName(state.winner)}获胜`}</div>}
          <div className="canvas-bottom">
            <div className="board-controls">
              <div className="floating-toolbar" role="group" aria-label="棋盘工具">
                {!match&&<>
                  <button className={tool==='select'?'active':''} title="选择 / 移动棋子 · V" aria-label="选择工具" aria-pressed={tool==='select'} onClick={()=>setTool('select')}><MousePointer2 size={18}/></button>
                  <button className={tool==='place'?'active':''} title="放置棋子 · P" aria-label="放置棋子工具" aria-pressed={tool==='place'} onClick={()=>{setTool('place');setTab('pieces');setPanel('properties');}}><Plus size={19}/></button>
                  <button className={tool==='erase'?'active':''} title="擦除棋子 · E" aria-label="擦除棋子工具" aria-pressed={tool==='erase'} onClick={()=>setTool('erase')}><Eraser size={18}/></button>
                  <button className={tool==='region'?'active':''} title="绘制区域 · R" aria-label="绘制区域工具" aria-pressed={tool==='region'} onClick={()=>{setTool('region');setTab('regions');setPanel('properties');}}><Paintbrush size={17}/></button>

                  <button className={tool==='mask'?'active':''} title="挖空或恢复棋格" aria-label="形状画笔" aria-pressed={tool==='mask'} onClick={()=>{setTool('mask');setTab('board');setPanel('properties');}}><Scissors size={17}/></button>
                  <i/>
                </>}
                <button title="撤销 · Ctrl+Z" aria-label="撤销" onClick={()=>undo()} disabled={freeUI?!freeUI.owner||!stack.past.length:!!room}><Undo2 size={17}/></button>
                <button title="重做 · Ctrl+Shift+Z" aria-label="重做" onClick={()=>undo(true)} disabled={freeUI?!freeUI.owner||!stack.future.length:!!room}><Redo2 size={17}/></button>
                <i/>
                <button title="翻转棋盘 · F" aria-label="翻转棋盘" aria-keyshortcuts="F" aria-pressed={flipped} onClick={()=>setFlipped(!flipped)}><RotateCcw size={17}/></button>
                {match&&<button title={free?'恢复自由模式初始局面':'重新开始'} aria-label="重新开始" disabled={!!freeUI&&!freeUI.owner} onClick={freeUI?.reset??resetGame}><RefreshCw size={17}/></button>}
                <SoundToggle/>
                <button ref={focusButton} title={`${focusLabel} · G / Esc`} aria-label={focusLabel} aria-keyshortcuts="G" aria-pressed={focused} onClick={()=>setFocused(f=>!f)}>{focused?<Minimize size={17}/>:<Maximize size={17}/>}</button>
              </div>
              <div className="floating-toolbar board-zoom" role="group" aria-label="棋盘缩放">
                <button aria-label="缩小棋盘" title="缩小棋盘 · −" disabled={zoom<=60} onClick={()=>setZoom(z=>Math.max(60,z-10))}><Minus size={15}/></button>
                <button className="zoom-reset" title="还原显示比例 · 0" aria-label={`还原显示比例（当前 ${zoom}%）`} onClick={()=>setZoom(100)}>{zoom}%</button>
                <button aria-label="放大棋盘" title="放大棋盘 · +" disabled={zoom>=maxZoom} onClick={()=>setZoom(z=>Math.min(maxZoom,z+10))}><ZoomIn size={15}/></button>
              </div>
            </div>

            {!match&&!focused&&<div className="canvas-hint">
              <span><i/>{tool==='hand'?'从棋盒放置 · '+sideName(brush.side)+project.pieceTypes.find(t=>t.id===brush.type)?.name:tool==='mask'?'拖动挖空或恢复棋格':tool==='erase'?'点击棋子擦除':tool==='place'?'点击放置 · '+sideName(brush.side)+project.pieceTypes.find(t=>t.id===brush.type)?.name:tool==='region'?'拖动绘制或擦除区域':chosen&&tab==='pieces'?coord(chosen,project.board.rows)+' · '+sideName(chosen.side)+project.pieceTypes.find(t=>t.id===chosen.type)?.name:'点击编辑 · 拖动摆放'}</span>
            </div>}
          </div>
        </section>
        <aside ref={sidePanel} className="right-panel" aria-label={match?'对局侧栏':'编辑侧栏'}>
          <div className="panel-tabs">
            <button className={panel==='properties'?'active':''} aria-pressed={panel==='properties'} onClick={()=>setPanel('properties')}><Settings2 size={16}/>{free?'自由操作':playing?'对局信息':propertyLabel}</button>
            <button className={panel==='ai'?'active':''} aria-pressed={panel==='ai'} onClick={()=>{if(panel!=='ai')openAI(!playing&&tab==='pieces'?brush.type:undefined);}}><Sparkles size={16}/>AI 助手</button>
          </div>

          <div className="panel-scroll" hidden={panel!=='ai'}>
            <Assistant key={project.id} project={project} type={aiType} strategy={aiStrategy} setStrategy={setAIStrategy} visible={panel==='ai'&&!inGallery} pieceOnly={aiPieceOnly} setPieceOnly={setAIPieceOnly} settings={aiSettings} configure={()=>setDialog('settings')} disabled={!canEdit} apply={p=>{
              if(aiStrategy){update(p);toast(p.botStrategy?'已应用电脑策略，可在人机对弈中试玩。':'已恢复原始局面评分。');return;}
              update({...p,id:project.id});
              if(!p.pieceTypes.some(t=>t.id===brush.type))setBrush({type:p.pieceTypes[0].id,side:'white'});
              setPanel('properties');setTool('select');setTab('pieces');setPreview('legal');toast('已应用设计，可撤销或开始试玩。');
            }}/>
          </div>
          <div className="panel-scroll" hidden={panel!=='properties'} key={free?'free':playing?'play':tab+(tab==='pieces'?brush.type:'')}>
            {freeUI?freeUI.tools:playing?<div className="game-panel">
              <div className="game-metrics"><div><strong>{state.history.length}</strong><span>步</span></div></div>
              {project.rules.engine==='xiangqi'&&state.data.check===true&&!state.winner&&<p className="check-banner">将军 · 请先解除将帅受到的攻击</p>}
              {!room&&botOptions&&<BotStatus options={botOptions} thinking={botThinking} paused={botPaused} error={botError} stats={botStats} onPause={()=>{cancelBot();setBotPaused(p=>!p);setBotError('');}} onManual={()=>{cancelBot();setBotOptions(null);setBotError('');}}/>}
              {project.ui.showHistory&&<>
                <h2 className="section-caption history-heading">对局记录</h2>
                {state.history.length?<div className="move-list">{Array.from({length:Math.ceil(state.history.length/2)},(_,i)=><div key={i}><span>{i+1}.</span>{state.history.slice(i*2,i*2+2).map((m,j)=><span key={j}><i className={`side-dot ${m.side}`}/>{m.text}</span>)}</div>)}</div>:<p className="empty-history">暂无走子记录</p>}
              </>}

            </div>:tab==='pieces'?<PieceInspector project={project} dropCount={editDrop?destinations.length:undefined} blocked={blocked} type={brush.type} side={brush.side} update={update} onAI={()=>openAI(brush.type)} onPlace={()=>setTool('place')} onPreview={previewRule} onMatch={()=>selectTab('rules')} onHandSettings={openHandSettings}/>
              :tab==='regions'||tab==='board'?<BoardInspector project={project} mode={tab} update={update} tool={tool} setTool={setTool} region={region} setRegion={setRegion}/>
              :<Inspector editPiece={type=>{
                chooseBrush({type,side:brush.side});
                requestAnimationFrame(()=>sidePanel.current?.querySelector('.vr-specials')?.scrollIntoView({block:'center'}));
              }} tab={tab} project={project} update={update} openCode={openCode} toast={toast}/>}
          </div>
        </aside>
      </div>
    </main>}

    <StudioMenu project={project} gallery={inGallery} playing={playing||!!free} locked={!!room||joining} brush={brush} store={piece=>store(piece,piece.side)} update={update} select={inspect} place={place} flip={()=>setFlipped(v=>!v)} start={start} undo={undo} save={save} toast={toast} editor={()=>openEditor()} assistant={openAI}/>
    <input type="file" accept=".json,application/json" ref={fileRef} hidden onChange={e=>void importFile(e.target.files?.[0])}/>
    {notification&&<div className="toast" role="status"><Check size={17}/><span>{notification}</span><button aria-label="关闭提示" onClick={()=>setNotification('')}><X size={14}/></button></div>}

    {dialog==='publish'&&<Suspense fallback={null}><PublishDialog project={project} currentPieces={playing?state.pieces:undefined} onClose={closeDialog}/></Suspense>}
    {dialog==='bot'&&<BotSetup project={project} options={botOptions} onClose={closeDialog} onStart={beginLocal} onStrategy={canEdit?()=>{setDialog(null);openAI(undefined,true);}:undefined}/>}
    {dialog==='settings'&&<Modal title="连接你的 AI 模型" subtitle="支持兼容 Chat Completions 的云端接口与本地模型服务。" onClose={closeDialog}><div className="modal-body"><label className="field-label">API 地址<input placeholder="https://your-api.example.com/v1" value={aiSettings.endpoint||''} onChange={e=>setAISettings({...aiSettings,endpoint:e.target.value})}/></label><label className="field-label">模型名称<input placeholder="输入服务商提供的模型 ID" value={aiSettings.model||''} onChange={e=>setAISettings({...aiSettings,model:e.target.value})}/></label><label className="field-label">API Key <small>本地无鉴权服务可留空</small><input type="password" autoComplete="off" placeholder="sk-…" value={aiSettings.key} onChange={e=>setAISettings({...aiSettings,key:e.target.value})}/></label><div className="info-note"><ShieldCheck size={18}/><p>请求由浏览器直接发送到你指定的接口；该接口需支持跨域（CORS）。密钥仅保存在当前页面内存中，刷新即清除。当前项目与设计描述会发送给该模型。</p></div><button className="button primary full" onClick={()=>{if(!aiSettings.endpoint||!aiSettings.model){toast('请填写 API 地址和模型名称。');return;}try{localStorage.setItem('qijing-ai-config',JSON.stringify({endpoint:aiSettings.endpoint,model:aiSettings.model}));}catch{/* key is never persisted */}setDialog(null);setPanel('ai');toast('模型配置已更新。');}}><Check size={16}/>保存配置</button></div></Modal>}
    {dialog==='room'&&<Modal title={room?'一起下盘好棋':galleryRoomProject?galleryRoomProject.name+' · 联机游玩':roomCode?'加入朋友的房间':'联机房间'} subtitle={room?'分享房间码，邀请朋友加入这场对局。':galleryRoomProject?'联机对局独立进行，离开后返回作品。':'联机对局独立运行，保留编辑器中的草稿。'} onClose={closeRoomDialog}><div className="modal-body">{room?<><div className="room-code"><span>房间码</span><strong>{room.code}</strong><button className="icon-button" aria-label="复制房间码" onClick={()=>void copy(room.code)}><Copy size={18}/></button></div><div className="room-transport"><Wifi size={14}/>{room.mode==='p2p'?'WebRTC 点对点连接':'自定义 WebSocket 服务器'}<span>{room.host?'你是房主':sideName(room.side)}</span></div><div className="players-list">{room.players.map((p,i)=><div key={p.id}><span className={`player-avatar ${p.side}`}><Users size={16}/></span><strong>{p.name}</strong><span>{i===0?'房主 · ':''}{sideName(p.side)}</span></div>)}{room.players.length===1&&<div className="waiting-player"><LoaderCircle size={17}/><span>等待朋友加入……</span></div>}</div><button className="button full" onClick={()=>void copy(invite.href)}><Copy size={15}/>复制邀请链接</button>
    {invite.href.length<=2000&&<details className="advanced-settings"><summary>扫码加入房间</summary>
      <QRCodeSVG value={invite.href} size={192} marginSize={4} title="房间邀请二维码" style={{display:'block',margin:'auto'}}/>
    </details>}<p className="muted tiny">房间最多 8 人；房主执{sideName('white')}，首位加入者执{sideName('black')}，其他人观战。房主关闭页面后房间结束。</p><button className="button danger full" onClick={leaveRoom}>离开房间</button></>:<><label className="field-label">你的昵称<input maxLength={20} value={network.name} onChange={e=>setNetwork({...network,name:e.target.value})}/></label><div className="segmented"><button className={network.mode==='p2p'?'active':''} onClick={()=>setNetwork({...network,mode:'p2p'})}><Wifi size={15}/>房主托管</button><button className={network.mode==='server'?'active':''} onClick={()=>setNetwork({...network,mode:'server'})}><Monitor size={15}/>指定服务器</button></div>{network.mode==='server'?<label className="field-label">WebSocket 服务器地址<input value={network.server} placeholder="wss://your-server.example.com" onChange={e=>setNetwork({...network,server:e.target.value})}/><small>使用项目内 server/relay.mjs 启动，生产环境需 WSS。</small></label>:<><p className="muted small">默认通过 PeerJS 公共信令服务建立 WebRTC 连接。部分网络需要自备 TURN 服务，或切换到指定服务器。</p><details className="advanced-settings"><summary>自定义信令 / TURN 服务</summary><label className="field-label">PeerServer 地址<input value={network.signal} placeholder="留空使用公共信令服务" onChange={e=>setNetwork({...network,signal:e.target.value})}/></label><label className="field-label">ICE servers JSON<textarea rows={3} placeholder={'[{"urls":"turn:your-server:3478","username":"user","credential":"…"}]'} value={network.iceServers} onChange={e=>setNetwork({...network,iceServers:e.target.value})}/></label></details></>}{networkError&&<p className="error-box">{networkError}</p>}{(!inGallery||galleryRoomProject)&&<>{galleryPosition&&<>
      <div className="segmented" role="group" aria-label="开局方式">
        <button disabled={joining} aria-pressed={!fromCurrent} className={!fromCurrent?'active':''} onClick={()=>setFromCurrent(false)}>初始布局</button>
        <button disabled={joining} aria-pressed={fromCurrent} className={fromCurrent?'active':''} onClick={()=>setFromCurrent(true)}>当前局面</button>
      </div>
      {fromCurrent&&<p className="muted small">{galleryPosition.free?'自由模式 · 保留当前摆法和手牌，切回规则模式时重新开局。':
        '已走 '+galleryPosition.state.history.length+' 步 · '+(galleryPosition.state.winner?'本局已结束，可在房间内重新开始。':sideLabel(galleryPosition.project,galleryPosition.state.turn)+'回合 · 保留棋谱和手牌')}</p>}
    </>}
    {(!galleryPosition||!fromCurrent)&&<label className="free-room"><input type="checkbox" checked={!!(localFree&&!galleryRoomProject)||createFree} disabled={joining||!!(localFree&&!galleryRoomProject)} onChange={e=>setCreateFree(e.target.checked)}/>自由模式 · 双方可任意摆棋</label>}<button className="button primary full" disabled={joining} onClick={()=>void connectRoom()}>{joining?<LoaderCircle className="spin" size={16}/>:<Plus size={17}/>}{galleryRoomProject?'创建房间':'用当前项目创建房间'}</button><div className="or-divider"><span>或加入已有房间</span></div></>}<div className="join-row"><input aria-label="房间码" placeholder="输入房间码" maxLength={12} value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase())}/><button className="button" disabled={joining||roomCode.trim().length<6} onClick={()=>void connectRoom(true)}>加入<ChevronRight size={14}/></button></div>{joining&&<button className="text-button" onClick={()=>roomRef.current?.close()}>取消连接</button>}</>}</div></Modal>}
    {dialog==='code'&&<Modal title="用代码，定义每一步。" subtitle={isVisual(project)?"这里从示例脚本开始。应用脚本将替换可视化走法、触发器及手牌配置。":"规则在隔离 Worker 中执行，可读取棋盘、棋子、区域与自定义状态。"} onClose={closeDialog} wide><div className="code-dialog-body"><div className="code-file"><Code2 size={15}/>rules.js<span>JavaScript</span><span className="sandbox-badge"><ShieldCheck size={12}/>隔离沙箱 · 2s 超时</span></div><textarea className="code-editor" spellCheck={false} aria-label="JavaScript 规则代码" value={code} onChange={e=>setCode(e.target.value)} onKeyDown={e=>{if(e.key==='Tab'){e.preventDefault();const input=e.currentTarget,start=input.selectionStart,end=input.selectionEnd;setCode(code.slice(0,start)+'  '+code.slice(end));requestAnimationFrame(()=>{input.selectionStart=input.selectionEnd=start+2;});}}}/><div className="code-help"><code>onMove(state, move, project)</code><span>返回 <code>{'{ valid, pieces, turn, winner?, data?, message? }'}</code></span></div>{codeError&&<p className={codeError.startsWith('✓')?'success-box':'error-box'}>{codeError}</p>}<div className="modal-actions"><button className="button" disabled={codeTesting} onClick={()=>void testCode()}>{codeTesting?<LoaderCircle size={15} className="spin"/>:<Play size={15}/>}运行示例走子</button><button className="button" disabled={codeTesting} onClick={()=>void testBotCode()}><Monitor size={15}/>测试电脑走子</button><button className="button primary" disabled={!canEdit} onClick={()=>{if(code.length>200000){setCodeError('代码不能超过 200,000 字符。');return;}update({...project,ui:{...project.ui,handSides:undefined},rules:{...project.rules,engine:'custom',visual:undefined,code}});setDialog(null);toast('已应用自定义规则，开始试玩即可运行。');}}><Check size={16}/>应用规则</button></div><p className="muted tiny">不提供 DOM、存储或网络访问。示例运行仅验证一次走子；完整行为请在试玩中检查。自定义胜负、回合状态可存入 state.data。人机对弈可在同一代码中添加 getLegalMoves(state, project) 和 evaluate(state, side, project)，由 AI 助手协助生成。</p></div></Modal>}
    {dialog==='templates'&&<Modal title="模板库" subtitle="切换前可将当前项目保存到「我的作品」。" onClose={closeDialog} wide>
      <div className="template-gallery">{[...CLASSIC_TEMPLATES,TEMPLATES[4]].map(t=><button key={t.id} onClick={()=>chooseTemplate(t)}><div><Board mini project={t} pieces={t.pieces}/></div><h3>{t.name}<ArrowUpRight size={16}/></h3><p>{t.description}</p><span>{TEMPLATE_TAGS[t.id]}</span></button>)}</div>
    </Modal>}
    {dialog==='library'&&<ProjectLibrary projects={library} current={draft.id} onClose={closeDialog}
      onOpen={openSavedProject} onExport={exportProject} onChange={changeLibrary}/>}
    {dialog==='help'&&<Modal title="棋局工坊使用指南" subtitle="一个让你自由定义棋类游戏的创作空间。" onClose={closeDialog}><div className="modal-body help-body">{[['01','从经典出发','选择国际象棋、中国象棋、五子棋、黑白棋或井字棋模板，也可新建空白项目。'],['02','点选棋子，编辑规则','点击棋子修改同类走法、吃子和触发器，拖动可调整位置。右键棋格可放置或复制。可视化棋盘与棋盒之间可双向拖放，点击棋盒中的棋子再点空格也能摆放。在「区域与手牌」中按阵营增删棋盒，设置初始数量、无限取用、吃子转为己方手牌和主动收回。'],['03','和 AI 一起创作','在 AI 助手中配置兼容接口，描述设计要求。生成内容会先展示预览，点击应用后才修改项目。'],['04','与朋友一起下棋','创建房间并分享房间码。默认房主浏览器托管，或连接自行部署的 WebSocket 服务器。'],['05','让作品自由流动','项目自动保存在当前浏览器。保存作品可加入本地作品库，导出 JSON 可跨设备分享完整设计。']].map(([n,title,text])=><div className="help-step" key={n}><span>{n}</span><div><h4>{title}</h4><p>{text}</p></div></div>)}<h4 className="shortcut-heading">快捷键</h4><p className="shortcut-note">输入文字或编辑代码时，棋盘快捷键会暂停。Mac 使用 ⌘；编辑工具仅在编辑模式下生效。系统启用减少动态效果时，棋子动画自动关闭。</p><div className="shortcuts">{SHORTCUTS.map(([label,key])=><span key={label}>{label}<kbd>{key}</kbd></span>)}</div></div></Modal>}
    {promotion&&<Promotion project={project} state={state} move={promotion} onClose={()=>setPromotion(null)} onSelect={submitMove}/>}
  </div>;
}
