import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, LoaderCircle, RefreshCw } from 'lucide-react';
import { GalleryPlayer } from './GalleryPlayer';
import { GalleryGrid } from './GalleryGrid';
import { initialState } from './engine';
import type { Project } from './model';
import { galleryHash, galleryKey, latestEntries, type GalleryCatalog, type GalleryEntry, type GalleryRoute } from './gallery-format';
import { loadGallery, loadGalleryProject } from './gallery-client';
import { challengeFor, emptyFilter, favorite, libraryKey, readShelf, viewed, type Collection, type Library } from './gallery-discovery';
import { encodePosition, savedGame } from './gallery-session';
import './gallery-discovery.css';
import './gallery-pagination.css';

import type {GalleryPosition} from './gallery-display';
type Actions = { onCopy:(project:Project,type?:string)=>void; onOnline:(position:GalleryPosition)=>void };
const back=<a href={galleryHash()} className="gallery-back"><ArrowLeft size={16}/>返回广场</a>;

export function GalleryPage({route,onCopy,onOnline}:Actions & {route:Extract<GalleryRoute,{page:'gallery'}>}) {
  const [catalog,setCatalog]=useState<GalleryCatalog|null>(null);
  const [error,setError]=useState(''), [retry,setRetry]=useState(0);
  const [filter,setFilter]=useState(emptyFilter), [group,setGroup]=useState<Collection>('全部作品');
  const [shelf,setShelf]=useState(readShelf), [storageError,setStorageError]=useState(false);
  const [anchor,setAnchor]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setError('');
    loadGallery(controller.signal).then(data=>{if(!controller.signal.aborted)setCatalog(data);})
      .catch(err=>{if(!controller.signal.aborted)setError(err.message);});
    return ()=>controller.abort();
  },[retry]);
  useEffect(()=>{
    const update=(e:StorageEvent)=>{if(e.key===libraryKey||e.key===null)setShelf(readShelf());};
    window.addEventListener('storage',update);
    return ()=>window.removeEventListener('storage',update);
  },[]);
  const entries=catalog?.entries??[];
  const selected=useMemo(()=>{
    if(!catalog||!route.id)return;
    return (route.revision?catalog.entries:latestEntries(catalog.entries))
      .find(e=>e.id===route.id&&(!route.revision||e.revision===route.revision));
  },[catalog,route.id,route.revision]);
  function changeShelf(next:Library){
    setShelf(next);
    try{localStorage.setItem(libraryKey,JSON.stringify(next));setStorageError(false);}
    catch{setStorageError(true);}
  }
  const toggle=(id:string)=>changeShelf(favorite(shelf,id));
  return <main className="gallery-page" aria-label="作品广场">
    {storageError&&<p className="gallery-guide" role="status">浏览器未能保存收藏和最近游玩记录，本次浏览仍可使用。</p>}
    {error?<div className="gallery-empty" role="alert"><BookOpen size={32}/><h2>暂时无法打开广场</h2><p>{error}</p>
      <button className="button" onClick={()=>setRetry(n=>n+1)}><RefreshCw size={15}/>重新加载</button></div>
    :!catalog?<div className="gallery-empty" role="status"><LoaderCircle className="spin" size={28}/>正在打开作品广场…</div>
    :route.invalid||(route.id&&!selected)?<div className="gallery-empty"><BookOpen size={32}/><h2>没有找到这个作品版本</h2><p>链接可能有误，或该版本已经下架。</p>{back}</div>
    :selected?<GamePage key={galleryKey(selected)+(route.shared??'')} entry={selected}
      versions={entries.filter(e=>e.id===selected.id).sort((a,b)=>b.revision-a.revision)}
      shared={route.shared} isFavorite={shelf.favorites.includes(selected.id)} toggle={()=>toggle(selected.id)}
      onPlay={()=>changeShelf(viewed(shelf,selected))} onCopy={onCopy} onOnline={onOnline}/>
    :<GalleryGrid anchor={anchor} onAnchor={setAnchor} entries={entries} group={group} filter={filter} shelf={shelf} onBrowse={(g,f)=>{setGroup(g);setFilter(f);setAnchor(0);}}
      onFavorite={toggle}/>}
  </main>;
}

type GamePageProps=Actions & {
  entry:GalleryEntry; versions:GalleryEntry[]; isFavorite:boolean; toggle:()=>void; onPlay:()=>void;
  shared?:string;
};

function GamePage({entry,versions,isFavorite,toggle,onPlay,onCopy,onOnline,shared}:GamePageProps) {
  const [error,setError]=useState(''), [retry,setRetry]=useState(0);
  const [game,setGame]=useState<{project:Project;initial:ReturnType<typeof initialState>;token?:string;resume:boolean}>();
  const opened=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    setError('');
    loadGalleryProject(entry,controller.signal).then(project=>{
      if(controller.signal.aborted)return;
      const puzzle=shared==='challenge'?challengeFor(entry):undefined;
      if(shared==='challenge'&&!puzzle)throw new Error('这个版本没有预设挑战。');
      const initial=initialState(puzzle?{...project,pieces:puzzle.pieces}:project);
      const token=puzzle?encodePosition(entry,initial,puzzle.limit):shared;
      setGame({project,initial,token,resume:!token&&!!savedGame(entry)});
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);});
    return ()=>controller.abort();
  },[entry,retry,shared]);
  useEffect(()=>{
    if(game&&!opened.current){opened.current=true;onPlay();}
  },[game,onPlay]);
  if(error)return <div className="gallery-empty" role="alert"><p>{error}</p>
    <button className="button" onClick={()=>setRetry(n=>n+1)}>重新加载</button>{back}</div>;
  if(!game)return <div className="gallery-empty" role="status"><LoaderCircle className="spin" size={28}/>正在打开棋局…</div>;
  return <GalleryPlayer project={game.project} entry={entry} initial={game.initial}
    launch={game.token?'shared':game.resume?'resume':'new'} shared={game.token}
    versions={versions} isFavorite={isFavorite} toggle={toggle} onCopy={onCopy} onOnline={onOnline}/>;
}
