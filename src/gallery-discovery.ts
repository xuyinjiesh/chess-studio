import { galleryKey, latestEntries, type GalleryEntry } from './gallery-format';
import type { Piece, Project } from './model';

export const collections = ['全部作品','精选推荐','最近游玩','我的收藏','残局挑战'] as const;
export const durations = ['5 分钟内','6–15 分钟','16–30 分钟','30 分钟以上'];
export const sorts = ['最新发布','最近更新','名称排序'];
export const emptyFilter = { query:'', tag:'', category:'', level:'', duration:'', layout:'', method:'', sort:'最新发布' };
export type Filter = typeof emptyFilter;
export type Collection = typeof collections[number];
export type Library = {favorites: string[]; recent: string[]};
export const libraryKey = 'chess-studio:gallery-shelf:1';

export function readShelf():Library {
  try {
    const data = JSON.parse(localStorage.getItem(libraryKey) || '{}');
    const ids = (v: unknown): string[] => Array.isArray(v) ? v.filter(id=>typeof id==='string').slice(0,1000) : [];
    return { favorites:ids(data.favorites), recent:ids(data.recent) };
  } catch { return {favorites:[], recent:[]}; }
}

export function viewed(shelf:Library,entry:GalleryEntry):Library {
  return {...shelf,recent:[galleryKey(entry),...shelf.recent.filter(k=>k!==galleryKey(entry))].slice(0,50)};
}
export function favorite(shelf:Library,id:string):Library {
  return {...shelf,favorites:shelf.favorites.includes(id)?shelf.favorites.filter(k=>k!==id):[id,...shelf.favorites]};
}

export function discover(entries:GalleryEntry[], group:Collection, f:Filter, shelf:Library) {
  let list = latestEntries(entries);
  if (group==='最近游玩') {
    // A saved game belongs to a specific release, even after an update.
    const versions=new Map(entries.map(e=>[galleryKey(e),e]));
    list=shelf.recent.flatMap(k=>versions.get(k)??[]);
  }
  if (group==='精选推荐') list=list.filter(e=>e.profile?.featured);
  if (group==='我的收藏') list=list.filter(e=>shelf.favorites.includes(e.id));
  if (group==='残局挑战') list=entries.filter(e=>challengeFor(e));
  const words = f.query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const dates=new Map<string,string>();
  if (group!=='最近游玩' && f.sort==='最新发布') {
    for(const e of entries) if((dates.get(e.id)??'9999')>e.publishedAt) dates.set(e.id,e.publishedAt);
  }
  const matches=list.filter(e=>{
    const p=e.profile ?? {}, mins=p.minutes;
    const duration=mins ? durations[mins<=5?0:mins<=15?1:mins<=30?2:3] : '';
    const title = challengeFor(e)?.title;
    const text=[e.title,e.summary,e.author,...e.tags,p.category,p.level,p.layout,p.method,title].join(' ').toLocaleLowerCase();
    return (!f.tag || e.tags.includes(f.tag)) && (!f.category || p.category===f.category)
      && (!f.level || p.level===f.level) && (!f.duration || duration===f.duration)
      && (!f.layout || p.layout===f.layout) && (!f.method || p.method===f.method)
      && words.every(word=>text.includes(word));
  });
  if(group!=='最近游玩') {
    const date=(e:GalleryEntry)=>dates.get(e.id)??e.publishedAt;
    matches.sort((a,b)=>(f.sort==='名称排序'?0:date(b).localeCompare(date(a))) || a.title.localeCompare(b.title,'zh-CN'));
  }
  return matches;
}

// Small curated diagrams. Coordinates use the board's zero-based, top-left origin.
type Men = [type:string, row:number, col:number][];
function pieces(white: Men, black: Men): Piece[] {
  return ([['white',white],['black',black]] as const).flatMap(([side, group])=>group.map(([type,row,col],i)=>({type,row,col,side,id:side+i})));
}
const stones=(cells:number[]):Men=>cells.map(n=>['stone', Math.floor(n/10), n%10]);
const challenges = new Map([
  ['shock-chess/v1',{title:'一震成线',goal:'黑方先手，借助击退凑成四连。',limit:1,
    pieces:pieces(stones([24,36,55,56]),stones([41,43,52,53]))}],
]);
export function challengeFor(entry:GalleryEntry){return challenges.get(galleryKey(entry));}

// Cover illustrations are static, hand-picked diagram sequences. No rules are executed on hover.
const pictures:Record<string, Piece[][]> = {
  'hex/v1': [0,1,2,3].map(step=>pieces(
    stones([4,14,24,33,43,64,74,83,92,102,...(step>=1?[53]:[]),...(step>=3?[54]:[])]),
    stones([21,25,34,42,45,51,52,63,72,85,...(step>=2?[62]:[])]))),
  'wrestle-chess/v1':[0,1,2].map(i=>pieces(
    [['horse',2,0],['king',2,1],...(i>=1?[['cannon',1,2] as Men[number]]:[])],
    [['king',0,1],['elephant',0,0],...(i>=2?[['pawn',1,1] as Men[number]]:[])])),
  'shock-chess/v1':[
    pieces(stones([15,24,32,42,55,66]),stones([11,22,35,44,62,64])),
    pieces(stones([15,14,32,42,55,66]),stones([11,22,36,54,62,64,34])),
    pieces(stones([15,14,21,41,55,66,43]),stones([11,22,36,65,62,64,25]))
  ],
  'sansi/v1': [0,1,2].map(i=>pieces(
    [['sansi-god',7,2],['sansi-2',6,1],['sansi-4',6,3],['sansi-1',5,2],['sansi-3',i>0?4:6,4]],
    [['sansi-god',2,7],['sansi-5',3,5],['sansi-1',3,7],['sansi-2',i>1?4:3,6]])),
};
export function coverFrames(entry:GalleryEntry,project:Project) {
  if (project.id!==entry.id) return [];
  return pictures[galleryKey(entry)]??[];
}
export const hasFrames=(entry:GalleryEntry)=>Object.hasOwn(pictures,galleryKey(entry));
