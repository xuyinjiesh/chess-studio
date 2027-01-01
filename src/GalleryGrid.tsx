import {GalleryDisplay} from './gallery-display';
import {Board} from './Board';
import {boardMetrics} from './board-geometry';
import './gallery-ink.css';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Check, ChevronLeft, ChevronRight, Clock3, Dices, History, LayoutGrid, Play, Search, SlidersHorizontal, Star, Trophy, X } from 'lucide-react';
import { galleryAsset, galleryHash, galleryKey, type GalleryEntry, categories, layouts, levels, methods } from './gallery-format';
import { GALLERY_BASE, loadGalleryProject } from './gallery-client';
import { challengeFor, coverFrames, hasFrames, collections, discover, durations, emptyFilter, sorts, type Collection, type Filter, type Library } from './gallery-discovery';
import { savedGame } from './gallery-session';
import { galleryCover } from './gallery-cover';
import type { Project } from './model';

type Props = {
  entries:GalleryEntry[]; shelf:Library; group:Collection; filter:Filter;
  anchor:number; onAnchor:(index:number)=>void;
  onBrowse:(group:Collection,filter:Filter)=>void;
  onFavorite:(id:string)=>void;
};

const tabIcons=[LayoutGrid,Star,History,Bookmark,Trophy];
export function BookmarkButton({entry,active,toggle}:{entry:GalleryEntry;active:boolean;toggle:()=>void}) {
  const label=(active?'取消收藏':'收藏')+entry.title;
  return <button type="button" className="gallery-bookmark" title={label} aria-label={label} aria-pressed={active} onClick={toggle}>
    <Bookmark size={17} fill={active?'currentColor':'none'}/>
  </button>;
}

function Diagram({entry,puzzle}:{entry:GalleryEntry;puzzle:boolean}) {
  const {ink}=useContext(GalleryDisplay);
  const [project,setProject]=useState<Project>();
  const [animate,setAnimate]=useState(false), [step,setStep]=useState(0);
  const challenge=puzzle?challengeFor(entry):undefined;
  useEffect(()=>{
    if (project || (!ink && !puzzle && !hasFrames(entry))) return;
    const abort=new AbortController();
    loadGalleryProject(entry,abort.signal).then(p=>{if(!abort.signal.aborted)setProject(p);}).catch(()=>{/* Keep the release cover. */});
    return ()=>abort.abort();
  },[entry,puzzle,ink,project]);
  const covers=useMemo(()=>{
    if(ink||!project) return [];
    const frames=challenge?[challenge.pieces]:coverFrames(entry,project);
    if(frames.some(frame=>frame.some(pc=>!project.pieceTypes.some(t=>t.id===pc.type))))return [];
    return frames.map(pieces=>'data:image/svg+xml,'+encodeURIComponent(galleryCover({...project,pieces})));
  },[project,challenge,entry,ink]);
  useEffect(()=>{
    if (ink || !animate || covers.length<2 || window.matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const timer=setInterval(()=>setStep(v=>(v+1)%covers.length),930);
    return ()=>clearInterval(timer);
  },[animate,covers,ink]);
  if(ink&&project){
    const {width,height}=boardMetrics(project.board);
    const pieces=challenge?.pieces??coverFrames(entry,project)[0]??project.pieces;
    return <div className="gallery-card-cover ink-cover" data-game={entry.id}>
      <div style={{width:`min(100cqw, ${width/height*100}cqh)`}}>
        <Board project={project} pieces={pieces} mini/>
      </div>
    </div>;
  }
  return <div className="gallery-card-cover" data-game={entry.id} onPointerEnter={e=>setAnimate(e.pointerType==='mouse')} onPointerLeave={()=>{setAnimate(false);setStep(0);}}>
    <img alt="" loading="lazy" src={covers[step]??galleryAsset(GALLERY_BASE,entry,'cover.svg')}/>

  </div>;
}

function Card({entry,puzzle,active,onFavorite,onOpen}:{entry:GalleryEntry;puzzle:boolean;active:boolean;onOpen:()=>void}&Pick<Props,'onFavorite'>) {
  const challenge=puzzle?challengeFor(entry):undefined;
  const save=useMemo(()=>puzzle?null:savedGame(entry),[entry,puzzle]);
  const p=entry.profile;
  const label=challenge?'开始挑战':save?'继续游玩':'开始游玩';
  return <article className="gallery-card">
    <BookmarkButton entry={entry} active={active} toggle={()=>onFavorite(entry.id)}/>
    <a href={galleryHash(entry)+(challenge?'?challenge':'')} className="gallery-card-link" onClick={onOpen} aria-label={'查看'+entry.title} aria-description={label}>
      <Diagram entry={entry} puzzle={puzzle}/>
      <div className="gallery-card-content">
        <h2>{challenge?.title??entry.title}
          {challenge?<span className="cover-label"><Trophy size={13}/>{challenge.limit} 步挑战</span>:
            p?.method==='可视化规则'?<span className="cover-label"><SlidersHorizontal size={13}/>可视化改编</span>:null}
        </h2>
        <div className="gallery-traits">
          {challenge?<span>{entry.title}</span>:entry.tags.filter(tag=>tag!=='策略'&&tag!=='原创').slice(0,2).map(tag=><span key={tag}>{tag}</span>)}
          {p?.level && !challenge && <span>{p.level}</span>}
          {p?.minutes && !challenge && <span title="预计单局时长"><Clock3 size={12}/>约 {p.minutes} 分钟</span>}
        </div>
        <p>{challenge?.goal??entry.summary}</p>
      </div>
      <div className="gallery-card-meta">
        <span title={entry.author}>{save?'已走 '+save.steps+' 步 · v'+entry.revision:entry.author.split(' · ')[0]}</span>
        <span className="card-start">
          <Play size={13} fill="currentColor"/>{label}
        </span>
      </div>
    </a>
  </article>;
}

export function GalleryGrid({entries,shelf,group,filter:f,onBrowse,onFavorite,anchor,onAnchor}:Props) {
  const {ink}=useContext(GalleryDisplay);
  const [open,setOpen]=useState(false);
  const tags=[...new Set(entries.flatMap(e=>e.tags))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
  const list=discover(entries,group,f,shelf);
  const area=useRef<HTMLDivElement>(null);
  const refine=useRef<HTMLElement>(null);
  const filterButton=useRef<HTMLButtonElement>(null);
  const touch=useRef<{x:number;y:number}|null>(null);
  const [{rows,cols},setLayout]=useState({rows:1,cols:1});
  useLayoutEffect(()=>{
    const el=area.current;
    if(!el)return;
    function measure(){
      if(!el)return;
      const width=el.clientWidth, height=el.clientHeight;
      const paper=ink&&width>=650;
      const cols=paper&&height>=width?2:width>=1400?4:width>=870?3:width>=525?2:1;
      const gap=width<870?10:16;
      const cardHeight=paper?Math.max(245,width/cols*0.57):cols===1?136:230;
      const minimumRows=height>=2*172+gap?2:1;
      // Keep the pager's space stable, even on the last page and during filtering.
      const rows=Math.max(minimumRows,Math.min(paper?Math.ceil(entries.length/cols):5,Math.floor((height+gap)/(cardHeight+gap))));
      setLayout(old=>old.cols===cols&&old.rows===rows?old:{cols,rows});
    }
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[ink,entries.length]);
  const size=rows*cols, pages=Math.max(1,Math.ceil(list.length/size));
  const page=Math.min(pages-1,Math.floor(anchor/size));
  const start=page*size;
  const visible=list.slice(start,start+size);
  function turn(next:number){
    if(next<0||next>=pages||next===page)return;
    onAnchor(next*size);
  }
  useEffect(()=>{
    if(anchor>=list.length&&anchor>0)onAnchor(Math.max(0,list.length-1));
  },[list.length,anchor,onAnchor]);
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(open&&e.key==='Escape'){setOpen(false);filterButton.current?.focus();return;}
      if(pages===1||open||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||
        (e.target instanceof Element&&e.target.closest('input,select,textarea,[contenteditable=true],[role=dialog]'))||
        document.querySelector('[role=dialog]'))return;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();
        turn(page+(e.key==='ArrowLeft'?-1:1));
      }
    }
    function outside(e:PointerEvent){
      if(open&&e.target instanceof Node&&!refine.current?.contains(e.target)&&!filterButton.current?.contains(e.target))setOpen(false);
    }
    document.addEventListener('keydown',key);
    document.addEventListener('pointerdown',outside);
    return ()=>{document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside);};
  });
  const groups:[keyof Filter,string,readonly string[]][]=[
    ['category','棋类类型',categories],['level','上手难度',levels],['duration','预计时长',durations],
    ['layout','棋盘类型',layouts],['method','创作方式',methods],['sort','排序方式',sorts]
  ];
  const filters=groups.filter(([key])=>f[key]!==emptyFilter[key]);
  const puzzle=group==='残局挑战';
  const update=(key:keyof Filter,value:string)=>onBrowse(group,{...f,[key]:value});
  const clear=()=>onBrowse(group,emptyFilter);
  const hasFilters=!!(f.query||f.tag||filters.length);
  function random() {
    const index=Math.floor(Math.random()*list.length);
    const choice=list[index];
    if(choice)onAnchor(index);
    if(choice) location.hash=galleryHash(choice)+(puzzle?'?challenge':'');
  }
  return <div className="gallery-catalog">
    <div className="gallery-heading">
      <h1>作品广场</h1>
      <div className="gallery-toolbar">
        <label className="gallery-search"><Search size={17}/><input aria-label="搜索作品" type="search" placeholder="搜索作品、作者或玩法" value={f.query} onChange={e=>update('query',e.target.value)}/></label>
        <button type="button" className="gallery-random" disabled={!list.length} onClick={random}><Dices size={17}/>随机一局</button>
      </div>
    </div>
    <div className="gallery-bar">
      <nav aria-label="作品集">{collections.map((name,i)=>{
        const Icon=tabIcons[i];
        return <button key={name} aria-pressed={group===name} onClick={()=>onBrowse(name,emptyFilter)}><Icon size={15}/>{name}</button>;
      })}</nav>
      <div className="gallery-selectors">
        <span className="gallery-results" role="status">{list.length} {puzzle?'项挑战':'款作品'}</span>
        <select className="gallery-filter" value={f.tag} aria-label="筛选作品分类" onChange={e=>update('tag',e.target.value)}>
          <option value="">全部玩法</option>{tags.map(t=><option key={t}>{t}</option>)}
        </select>
        <button ref={filterButton} className="gallery-more" onClick={()=>setOpen(v=>!v)} aria-expanded={open}><SlidersHorizontal size={15}/>筛选{filters.length?' · '+filters.length:''}</button>
      </div>
    </div>
    {open&&<section ref={refine} className="gallery-refine" aria-label="更多筛选">
      {groups.map(([key,label,options])=><label key={key}>{label}
        <select value={f[key]} onChange={e=>update(key,e.target.value)} disabled={key==='sort'&&group==='最近游玩'}>
          {key!=='sort'&&<option value="">不限</option>}{options.map(option=><option key={option}>{option}</option>)}
        </select>
      </label>)}
      <button className="text-button" onClick={clear}>重置</button>
      <button className="text-button" onClick={()=>setOpen(false)}><Check size={14}/>收起</button>
    </section>}
    {filters.length>0&&<div className="gallery-current">{filters.map(([key])=><button key={key} onClick={()=>update(key,emptyFilter[key])}>{f[key]}<X size={12}/></button>)}</div>}
    {puzzle&&<p className="gallery-guide">在限定步数内战胜电脑。也可以在任意对局中点「分享局面」，出题给朋友。</p>}
    <div className="gallery-window" ref={area}
      onTouchStart={e=>{const t=e.touches[0];touch.current=e.touches.length===1?{x:t.clientX,y:t.clientY}:null;}}
      onTouchCancel={()=>{touch.current=null;}}
      onTouchEnd={e=>{
        const from=touch.current;touch.current=null;
        if(!from||open)return;
        const t=e.changedTouches[0], dx=t.clientX-from.x;
        if(Math.abs(dx)>55&&Math.abs(dx)>1.6*Math.abs(t.clientY-from.y))turn(page+(dx<0?1:-1));
      }}>
    {list.length?<div className="gallery-grid" style={{gridTemplateColumns:'repeat('+cols+',minmax(0,1fr))',gridTemplateRows:'repeat('+rows+',minmax(0,1fr))'}}>
      {visible.map((entry,index)=>
      <Card key={galleryKey(entry)} onOpen={()=>onAnchor(start+index)} entry={entry} puzzle={puzzle} active={shelf.favorites.includes(entry.id)} onFavorite={onFavorite}/>
    )}</div>:<div className="gallery-empty"><Search size={30}/><h2>
      {!entries.length?'第一款作品，等你发布':hasFilters?'没有找到匹配的作品':group==='我的收藏'?'还没有收藏作品':group==='最近游玩'?'还没有游玩记录':'暂无作品'}
    </h2><p>{!entries.length?'在编辑器完成设计后，导出发布包并加入作品目录。':hasFilters?'换个关键词，或清除筛选。':group==='我的收藏'?'点击卡片右上角的书签，作品会保存在当前浏览器。':'去广场挑一款喜欢的棋吧。'}</p>
    {entries.length>0&&<button className="button" onClick={hasFilters?clear:()=>onBrowse('全部作品',emptyFilter)}>{hasFilters?'清除筛选':'浏览全部作品'}</button>}</div>}
    </div>
    <nav className="gallery-pager" aria-label="作品分页">
      {pages>1&&<>
        <button aria-label="上一页" title="上一页 · ←" disabled={!page} onClick={()=>turn(page-1)}><ChevronLeft size={17}/></button>
        {Array.from({length:Math.min(pages,5)},(_,i)=>i+Math.max(0,Math.min(page-2,pages-5))).map(index=>
          <button key={index} aria-label={'第 '+(index+1)+' 页'} aria-current={index===page?'page':undefined} onClick={()=>turn(index)}>{index+1}</button>)}
        <button aria-label="下一页" title="下一页 · →" disabled={page===pages-1} onClick={()=>turn(page+1)}><ChevronRight size={17}/></button>
      </>}
      <span role="status" className="gallery-range">{list.length? (start+1)+'–'+(start+visible.length)+' / '+list.length:''}</span>
    </nav>
  </div>;
}
