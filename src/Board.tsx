import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { CustomFace, DrawingLayer } from './DesignArt';
import { boardAppearance, pieceLetterLayout } from './appearance';
import { tokenArtwork } from './piece-art';
import { BoardTerrain } from './BoardTerrain';
import { boardMetrics, cellAtPoint, cellCenter, cellVertices, hexGridPath, polygonPath } from './board-geometry';
import { ChessArt } from './ChessArt';
import './board-inspector.css';
import type { RuleMarker } from './custom-play';
import { dropImpact, type DropPreview, type PreviewCell } from './editor-preview';
import { coord, sameCell, sideLabel, pieceSymbol, type Cell, type Piece, type PieceType, type Side, type Project } from './model';
const CHESS_GLYPHS:Record<string,[string,string]>={k:['♔','♚'],q:['♕','♛'],r:['♖','♜'],b:['♗','♝'],n:['♘','♞'],p:['♙','♟']};
function RiverStone(){
  const id=useId().replace(/:/g,'');
  const outline='M20 18Q41 10 66 14L83 30Q89 46 83 67L70 83Q49 89 30 82L14 64Q9 43 20 18Z';
  return <span className="token neutral river-stone" aria-hidden="true"><svg viewBox="0 0 100 100"><defs><linearGradient id={`${id}-stone`} x1="20%" y1="0" x2="80%" y2="100%"><stop stopColor="var(--stone-light)"/><stop offset="1" stopColor="var(--stone-mid)"/></linearGradient></defs><path d={outline} transform="translate(0 3)" fill="var(--stone-edge)"/><path d={outline} fill={`url(#${id}-stone)`} stroke="var(--stone-edge)" strokeWidth="1"/><path d="M24 23Q40 15 59 19M17 44L21 32M34 78L46 81" fill="none" stroke="var(--stone-light)" strokeWidth="2"/><path className="stone-texture" d="M23 32L39 28L51 33M58 69L73 61M23 61L32 69M64 28L72 36M37 74L45 71" fill="none" stroke="var(--stone-edge)" strokeWidth=".8"/><path d="M50 38L61 50L50 62L39 50Z" fill="none" stroke="var(--stone-symbol)" strokeWidth="3" strokeLinejoin="round"/></svg></span>;
}
export function PieceIcon({type,side='white',symbol,shape='chess',costume}:{costume?:PieceType['costume'];type:string;side?:string;symbol?:string;shape?:PieceType['shape']}){
  if(costume)return <CustomFace design={costume} side={side==='black'?'black':'white'} symbol={symbol||''}/>;
  if(shape==='stone')return <span className={`stone ${side}`} aria-hidden="true"/>;
  if(shape==='token'&&side==='neutral'&&type==='river-stone')return <RiverStone/>;
  if(shape==='xiangqi'||shape==='token'){
    const artwork=tokenArtwork(type,symbol,shape);
    if(artwork)return <span className={`token letter-piece illustrated-piece ${side}`} aria-hidden="true"><span className="piece-grain"/><svg className="piece-artwork" viewBox="0 0 64 64" focusable="false" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">{artwork.paths.map((path,i)=><path key={i} {...path}/>)}</svg></span>;
    const {chars,columns,size}=pieceLetterLayout(symbol||(shape==='xiangqi'?'棋':'✦'));
    return <span className={`${shape==='xiangqi'?'xiangqi-piece':'token'} letter-piece ${side}`} style={{'--glyph-cols':columns,'--glyph-size':`${size}cqi`} as CSSProperties} aria-hidden="true"><span className="piece-grain"/><span className="piece-glyph">{chars.map((c,i)=><span className="piece-letter" key={i}>{c}</span>)}</span></span>;
  }
  const glyphs=CHESS_GLYPHS[type];
  // Older exports contain only the white symbol; still show the black glyph.
  const glyph=glyphs&&(!symbol||glyphs.includes(symbol))?glyphs[side==='black'?1:0]:symbol||'♟';
  if(glyphs&&glyphs.includes(glyph))return <ChessArt type={type} side={side}/>;
  return <span className={`chess-piece chess-glyph ${side}`} aria-hidden="true">{glyph}</span>;
}

// Draw shared lines once, terminating at the outermost playable intersections.
// Cell-centered games instead place their grid on the boundaries of each cell.
function BoardLines({rows,cols,pattern,hexLayout,flipped=false}:{rows:number;cols:number;pattern:Project['board']['pattern'];hexLayout?:Project['board']['hexLayout'];flipped?:boolean}){
  if(pattern==='hex'){
    const board={rows,cols,pattern,hexLayout},m=boardMetrics(board);
    return <svg className="board-lines hex-lines" viewBox={`0 0 ${m.width} ${m.height}`} aria-hidden="true"><path d={hexGridPath(board,flipped)}/></svg>;
  }
  if(!['grid','cells','xiangqi'].includes(pattern))return null;
  const w=cols*100,h=rows*100;
  if(pattern==='cells')return <svg className="board-lines cell-lines" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"><g>{Array.from({length:cols-1},(_,i)=><line key={`v${i}`} x1={(i+1)*100} y1="0" x2={(i+1)*100} y2={h}/>)}{Array.from({length:rows-1},(_,i)=><line key={`h${i}`} x1="0" y1={(i+1)*100} x2={w} y2={(i+1)*100}/>)}</g></svg>;
  const xiangqi=pattern==='xiangqi',riverTop=450,riverBottom=550;
  const marks=xiangqi?[[2,1],[2,7],[7,1],[7,7],...[0,2,4,6,8].flatMap(c=>[[3,c],[6,c]])]:[];
  return <svg className="board-lines" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
    <g>{Array.from({length:rows},(_,r)=><line key={`h${r}`} x1="50" y1={r*100+50} x2={w-50} y2={r*100+50}/>)}
      {Array.from({length:cols},(_,c)=>{const x=c*100+50;return xiangqi&&c>0&&c<cols-1?<path key={`v${c}`} d={`M${x} 50V${riverTop}M${x} ${riverBottom}V${h-50}`}/>:<line key={`v${c}`} x1={x} y1="50" x2={x} y2={h-50}/>;})}
      {xiangqi&&<path d="M350 50L550 250M550 50L350 250M350 750L550 950M550 750L350 950"/>}
      {marks.map(([r,c])=><path className="starting-mark" key={`${r}-${c}`} d={[-1,1].flatMap(dx=>[-1,1].map(dy=>{if((c===0&&dx<0)||(c===8&&dx>0))return '';const x=c*100+50+dx*12,y=r*100+50+dy*12;return `M${x+dx*13} ${y}H${x}V${y+dy*13}`;})).join('')}/>)}
    </g>
    {xiangqi?<g className="river-labels"><text x="250" y="503">楚 河</text><text x="650" y="503">漢 界</text></g>:rows===15&&cols===15&&<g className="star-points">{[[3,3],[3,11],[7,7],[11,3],[11,11]].map(([r,c])=><circle key={`${r}-${c}`} cx={c*100+50} cy={r*100+50} r="7"/>)}</g>}
  </svg>;
}
function PieceSprite({piece,impact,definition,row,col,selected,exiting,entering,drag,invalid,marker,position}:{impact?:'hit'|'anchor';position?:CSSProperties;marker?:string;piece:Piece;definition?:PieceType;row:number;col:number;selected:boolean;exiting:boolean;entering:boolean;drag?:{x:number;y:number};invalid?:number}){
  const body=useRef<HTMLDivElement>(null),previous=useRef({side:piece.side,type:piece.type}),arriving=useRef(entering);
  useEffect(()=>{
    const old=previous.current;previous.current={side:piece.side,type:piece.type};
    if(body.current?.closest('[data-gallery-ink]')||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    if(old.side!==piece.side)body.current?.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(90deg)',offset:.5},{transform:'rotateY(0deg)'}],{duration:320,easing:'ease-in-out'});
    else if(old.type!==piece.type)body.current?.animate([{transform:'scale(.7)',opacity:.4},{transform:'scale(1.12)'},{transform:'scale(1)',opacity:1}],{duration:300});
  },[piece.side,piece.type]);
  useEffect(()=>{
    if(!invalid||body.current?.closest('[data-gallery-ink]')||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    body.current?.animate([0,-6,6,-4,4,0].map(x=>({transform:`translateX(${x}px)`})),{duration:320});
  },[invalid]);
  return <div className={`piece-sprite ${selected?'is-selected':''} ${exiting?'is-exiting':''} ${drag?'is-dragging':''}`} data-impact={impact} data-piece-id={piece.id} style={{...position,transform:drag?`translate(${drag.x}px,${drag.y}px)`:position?.transform??`translate(${col*100}%,${row*100}%)`}} aria-hidden="true"><div className={`piece-body ${arriving.current?'is-arriving':''}`} ref={body}><PieceIcon costume={definition?.costume} type={piece.type} side={definition?.neutral?'neutral':piece.side} shape={definition?.shape} symbol={definition&&pieceSymbol(definition,piece.side)}/>{marker&&<span className="piece-status-marker">{marker}</span>}</div></div>;
}

// A piece dragged in from a box uses the same hit testing as a board move.
export function boardPoint(el:HTMLElement,board:Project['board'],flipped:boolean,clientX:number,clientY:number){
  const metrics=boardMetrics(board),rect=el.getBoundingClientRect();
  // The gallery scales the whole table, including both hand trays.
  const x=(clientX-rect.left)*el.offsetWidth/(rect.width||1)-el.clientLeft;
  const y=(clientY-rect.top)*el.offsetHeight/(rect.height||1)-el.clientTop;
  const cell=cellAtPoint(board,{x:x/el.clientWidth*metrics.width,y:y/el.clientHeight*metrics.height},flipped);
  const target=cell&&!board.holes?.some(h=>sameCell(h,cell))?cell:undefined;
  return {x:x-el.clientWidth/metrics.width*50,y:y-el.clientHeight/metrics.height*50,target};
}

export type BoardProps={dropPreview?:DropPreview;onStore?:(piece:Piece,side:Side)=>void;handTarget?:Cell;project:Project;pieces:Piece[];selected?:Cell;hints?:(Cell | PreviewCell)[];blocked?:ReadonlyMap<number,string>;markers?:RuleMarker[];pending?:boolean;lastMove?:{from?:Cell;to:Cell};flipped?:boolean;mini?:boolean;onCell?:(c:Cell)=>void;onPaint?:(cells:Cell[])=>void;onDrop?:(from:Cell,to:Cell)=>void;onPick?:(cell:Cell)=>void;canDrag?:(piece:Piece)=>boolean;invalid?:{cell:Cell;sequence:number};tool?:string};
export function Board({project,pieces,dropPreview,onStore,handTarget,selected,hints=[],blocked,markers=[],pending=false,lastMove,flipped=false,mini=false,onCell,onPaint,onDrop,onPick,canDrag,invalid,tool='select'}:BoardProps){
  const {rows,cols,pattern,light,dark,coordinates}=project.board;
  const hex=pattern==='hex',metrics=boardMetrics(project.board);
  const holes=project.board.holes||[],maskId=useId().replace(/:/g,'');
  const keyOf=(c:Cell)=>c.row*cols+c.col;
  const missing=new Set(holes.map(keyOf));
  const hintAt=new Map(hints.map(h=>[keyOf(h),h]));
  const [hover,setHover]=useState<{cell:Cell;pieces:Piece[]}>();
  const drop=dropPreview&&project.rules.visual?.pieces[dropPreview.type]?.drop;
  const ghost=dropPreview&&project.pieceTypes.find(t=>t.id===dropPreview.type);
  const focus=dropPreview && hover?.pieces===pieces && hintAt.has(keyOf(hover.cell)) ? hover.cell:undefined;
  const impact=focus && dropPreview && drop?.bracket ? dropImpact(project,pieces,dropPreview,focus):undefined;
  const marked=new Set(impact?.hits?.map(p=>p.id));
  const anchors=new Set(impact?.ends?.map(p=>p.id));
  const affected=impact?.hits?.length||0;
  const showDots=!dropPreview||drop?.area||drop?.bracket&&!drop.bracket.optional;
  const clip=useMemo(()=>{
    const b=project.board;
    if(!b.holes?.length&&!(b.pattern==='hex'&&b.drawing?.background))return '';
    const {width,height}=boardMetrics(b);
    const skipped=new Set((b.holes??[]).map(c=>c.row*b.cols+c.col));
    let path='';
    for(let row=0;row<b.rows;row++)for(let col=0;col<b.cols;col++){
      if(skipped.has(row*b.cols+col))continue;
      const vertices=cellVertices(b,{row,col},flipped);
      path+=polygonPath(vertices.map(({x,y})=>({x:x/width,y:y/height})));
    }
    return path;
  },[project.board,flipped]);
  const paint=useRef<{id:number;x:number;y:number;cells:Map<number,Cell>} | undefined>(undefined);
  const [stroke,setStroke]=useState<Set<number>>();
  function cellPosition(cell:Cell):CSSProperties|undefined{
    if(!hex)return;
    const {x,y}=cellCenter(project.board,cell,flipped);
    return {left:`${(x-50)/metrics.width*100}%`,top:`${(y-metrics.cellHeight/2)/metrics.height*100}%`,width:`${100/metrics.width*100}%`,height:`${metrics.cellHeight/metrics.height*100}%`};
  }
  function piecePosition(cell:Cell):CSSProperties|undefined{
    if(!hex)return;
    const {x,y}=cellCenter(project.board,cell,flipped);
    return {width:`${100/metrics.width*100}%`,height:`${100/metrics.height*100}%`,transform:`translate(${x-50}%,${y-50}%)`};
  }
  const appearance=boardAppearance(project.board);
  const rowList=Array.from({length:rows},(_,i)=>flipped?rows-1-i:i),colList=Array.from({length:cols},(_,i)=>flipped?cols-1-i:i);
  const board=useRef<HTMLDivElement>(null),previous=useRef(pieces),ready=useRef(false),gesture=useRef<{id:number;piece:Piece;startX:number;startY:number;active:boolean}|undefined>(undefined),lastDrag=useRef(-Infinity);
  const [exits,setExits]=useState<Piece[]>([]),[drag,setDrag]=useState<{id:string;x:number;y:number;target?:Cell}>();
  useLayoutEffect(()=>{
    const removed=previous.current.filter(p=>!pieces.some(n=>n.id===p.id));previous.current=pieces;ready.current=true;
    setExits(old=>[...old.filter(p=>!pieces.some(n=>n.id===p.id)),...removed.filter(p=>!old.some(n=>n.id===p.id))]);
    const timer=setTimeout(()=>setExits([]),220);return()=>clearTimeout(timer);
  },[pieces]);
  useEffect(()=>{gesture.current=undefined;paint.current=undefined;setStroke(undefined);setDrag(undefined);},[flipped,rows,cols,pattern,project.board.hexLayout,tool]);
  useEffect(()=>{if(gesture.current){gesture.current=undefined;setDrag(undefined);}},[pieces]);
  function point(event:PointerEvent<HTMLDivElement>){
    return boardPoint(board.current!,project.board,flipped,event.clientX,event.clientY);
  }
  // Sample between pointer events so fast strokes don't skip small cells.
  // Commit the entire stroke as one undo step.
  function extendStroke(event:PointerEvent<HTMLDivElement>){
    const line=paint.current,el=board.current;
    if(!line||!el||event.pointerId!==line.id)return;
    const rect=el.getBoundingClientRect(),dx=event.clientX-line.x,dy=event.clientY-line.y;
    const steps=Math.min(256,Math.ceil(Math.hypot(dx,dy)/Math.max(1,rect.width/metrics.width*35)));
    const size=line.cells.size;
    for(let i=1;i<=steps;i++){
      const x=(line.x+dx*i/steps-rect.left-el.clientLeft)/el.clientWidth*metrics.width;
      const y=(line.y+dy*i/steps-rect.top-el.clientTop)/el.clientHeight*metrics.height;
      const c=cellAtPoint(project.board,{x,y},flipped);
      if(c&&(tool==='mask'||!missing.has(keyOf(c))))line.cells.set(keyOf(c),c);
    }
    line.x=event.clientX;line.y=event.clientY;
    if(size!==line.cells.size)setStroke(new Set(line.cells.keys()));
  }
  function pointerDown(event:PointerEvent<HTMLDivElement>){
    if(mini||event.button!==0||!event.isPrimary)return;
    const cell=(event.target as HTMLElement).closest<HTMLElement>('[data-row]');if(!cell)return;
    // A new pointer press is never the synthetic click following a drag.
    lastDrag.current=-Infinity;
    if(onPaint&&(tool==='mask'||tool==='region')){
      const c={row:Number(cell.dataset.row),col:Number(cell.dataset.col)};
      if(tool!=='mask'&&missing.has(keyOf(c)))return;
      paint.current={id:event.pointerId,x:event.clientX,y:event.clientY,cells:new Map([[keyOf(c),c]])};
      cell.setPointerCapture(event.pointerId);
      lastDrag.current=-Infinity;
      return;
    }
    if(!onDrop||!['select','play'].includes(tool))return;
    const piece=pieces.find(p=>p.row===Number(cell.dataset.row)&&p.col===Number(cell.dataset.col));
    if(!piece||canDrag&&!canDrag(piece))return;
    cell.setPointerCapture(event.pointerId);
    gesture.current={id:event.pointerId,piece,startX:event.clientX,startY:event.clientY,active:false};
  }
  function pointerMove(event:PointerEvent<HTMLDivElement>){
    if(paint.current){extendStroke(event);return;}
    const g=gesture.current;if(!g||g.id!==event.pointerId)return;
    if(event.buttons===0){gesture.current=undefined;setDrag(undefined);return;}
    if(!g.active&&Math.hypot(event.clientX-g.startX,event.clientY-g.startY)<6)return;
    if(!g.active){g.active=true;onPick?.(g.piece);}
    event.preventDefault();setDrag({id:g.piece.id,...point(event)});
  }
  function pointerEnd(event:PointerEvent<HTMLDivElement>,cancel=false){
    const line=paint.current;
    if(line&&line.id===event.pointerId){
      if(!cancel)extendStroke(event);
      paint.current=undefined;setStroke(undefined);
      if(!cancel&&line.cells.size>1){
        lastDrag.current=performance.now();
        onPaint?.([...line.cells.values()]);
      }
      return;
    }
    const g=gesture.current;if(!g||g.id!==event.pointerId)return;
    gesture.current=undefined;setDrag(undefined);
    if(!g.active)return;
    lastDrag.current=performance.now();
    if(cancel)return;
    if(onStore){
      const box=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-piece-box]');
      const side=box?.dataset.pieceBox;
      if(box && (side==='black'||side==='white') && board.current?.closest('.hand-table')?.contains(box)){
        onStore(g.piece,side);
        return;
      }
    }
    const {target}=point(event);if(target&&!sameCell(g.piece,target))onDrop?.({row:g.piece.row,col:g.piece.col},target);
  }
  return <div className={`board-frame ${hex?'hex-frame':''} ${mini?'mini':''} ${coordinates&&!mini?'with-coordinates':''}`} style={{'--light':light,'--dark':dark,'--board-text':appearance.text,'--piece-white':project.ui.sideColors?.white,'--piece-black':project.ui.sideColors?.black} as CSSProperties} aria-hidden={mini||undefined}>
    {coordinates&&!mini&&<div className="rank-labels">{rowList.map(r=><span key={r} style={hex?{top:`${cellCenter(project.board,{row:r,col:0},flipped).y/metrics.height*100}%`}:undefined}>{rows-r}</span>)}</div>}
    <div className={`board-surface ${holes.length?'cut-board':''}`} data-board-theme={appearance.id} data-dark-board={appearance.id==='midnight'||appearance.id==='nebula'||(appearance.id==='custom'&&appearance.text==='#b9c4d2')} style={{'--frame-a':appearance.frameA,'--frame-b':appearance.frameB,'--board-line':appearance.line,'--board-text':appearance.text} as CSSProperties}><div ref={board} className={`board pattern-${pattern} tool-${tool} ${drag?'is-dragging':''}`} role={mini?undefined:'grid'} aria-busy={pending||undefined} inert={pending} aria-label={mini?undefined:`${project.name}棋盘`} style={{'--rows':rows,'--cols':cols,'--light':light,'--dark':dark,'--board-clip':clip?`url(#${maskId})`:undefined,aspectRatio:`${metrics.width} / ${metrics.height}`} as CSSProperties} onPointerLeave={()=>setHover(undefined)} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={e=>pointerEnd(e)} onPointerCancel={e=>pointerEnd(e,true)} onLostPointerCapture={()=>{paint.current=undefined;setStroke(undefined);gesture.current=undefined;setDrag(undefined);}}>
      {!!clip&&<>
        <svg width="0" height="0" className="board-clip" aria-hidden="true">
          <defs><clipPath id={maskId} clipPathUnits="objectBoundingBox">
            <path d={clip}/>
          </clipPath></defs>
        </svg>
        {!hex&&pattern!=='checker'&&<div className="board-mat"/>}
      </>}
      {project.board.drawing&&<DrawingLayer board={project.board} flipped={flipped}/>}
      <BoardTerrain project={project} flipped={flipped}/>
      <BoardLines rows={rows} cols={cols} pattern={pattern} hexLayout={project.board.hexLayout} flipped={flipped}/>
      {rowList.flatMap(row=>colList.map(col=>{
        const cell={row,col},piece=pieces.find(p=>sameCell(p,cell)),definition=piece&&project.pieceTypes.find(t=>t.id===piece.type),regions=project.regions.filter(r=>r.cells.some(c=>sameCell(c,cell)));
        const hole=missing.has(keyOf(cell)),painted=stroke?.has(keyOf(cell));
        const hint=hintAt.get(keyOf(cell));
        const preview=hint&&'preview' in hint?hint.preview:undefined;
        const hintLabel=dropPreview&&hint?'可落子':preview==='capture'?'可吃子':preview==='move'?'可移动':blocked?.get(keyOf(cell));
        const outside=regions.some(r=>r.tag==='board-void'),legacyRegions=pattern==='checker'?regions.filter(r=>r.tag!=='board-void'):[];
        const cellStyle={...cellPosition(cell),...(outside?{'--void-color':regions.find(r=>r.tag==='board-void')!.color}:{})} as CSSProperties;
        if(mini)return <div key={`${row}-${col}`} style={cellStyle} className={`cell ${hole?'board-hole':''} ${(row+col)%2?'dark':'light'} ${outside?'board-void':''}`}>{legacyRegions.map(r=><span key={r.id} className="region-mark" style={{background:r.color+'55',borderColor:r.color}}/>)}{piece&&<span className={hex?'hex-mini-piece':'mini-piece'}><PieceIcon costume={definition?.costume} type={piece.type} side={definition?.neutral?'neutral':piece.side} shape={definition?.shape} symbol={definition&&pieceSymbol(definition,piece.side)}/></span>}</div>;
        return <button type="button" key={`${row}-${col}`} data-row={row} data-col={col} style={cellStyle} aria-disabled={hole&&tool!=='mask'||undefined} disabled={outside&&tool==='play'} className={`cell ${hole?'board-hole':''} ${painted?'is-painted':''} ${(row+col)%2?'dark':'light'} ${outside?'board-void':''} ${selected&&sameCell(selected,cell)?'selected':''} ${lastMove&&(sameCell(lastMove.to,cell)||(lastMove.from&&sameCell(lastMove.from,cell)))?'last-move':''} ${(drag?.target&&sameCell(drag.target,cell)||handTarget&&sameCell(handTarget,cell))?'drag-target':''} ${invalid&&sameCell(invalid.cell,cell)?'invalid-target':''}`}
          aria-label={`${coord(cell,rows)}${hole||outside?' 棋盘外':piece?` ${definition?.neutral?'中立':sideLabel(project,piece.side)}${definition?.shape==='xiangqi'?pieceSymbol(definition,piece.side):definition?.name||piece.type}`:' 空格'}${markers.find(m=>sameCell(m.cell,cell))?' '+markers.find(m=>sameCell(m.cell,cell))!.label:''}`} aria-description={hintLabel||undefined} title={[hintLabel,...regions.map(r=>r.name)].filter(Boolean).join(' · ')||undefined} role={mini?undefined:'gridcell'} tabIndex={hole&&tool!=='mask'?-1:0}
          onPointerEnter={dropPreview?e=>{if(e.pointerType!=='touch')setHover(hint?{cell,pieces}:undefined);}:undefined}
          onFocus={dropPreview?e=>{if(e.currentTarget.matches(':focus-visible'))setHover(hint?{cell,pieces}:undefined);}:undefined}
          onBlur={dropPreview?()=>setHover(undefined):undefined}
          onClick={e=>{if(hole&&tool!=='mask'||e.detail>0&&performance.now()-lastDrag.current<250)return;onCell?.(cell);}}>
          {legacyRegions.map(r=><span key={r.id} className="region-mark" style={{background:r.color+'55',borderColor:r.color}} title={r.name}/>)}
          {!hole&&!hint&&hintLabel&&<span aria-hidden="true" className={'vr-cross'+(piece?' occupied':'')}>×</span>}
          {focus&&ghost&&sameCell(cell,focus)?<span className="pl-ghost" aria-hidden="true">
            <PieceIcon type={ghost.id} shape={ghost.shape} costume={ghost.costume} symbol={pieceSymbol(ghost,dropPreview!.side)} side={dropPreview!.side}/>
            {affected>0&&<b>{affected}</b>}
          </span>:!hole&&hint&&showDots&&<span className={`move-hint ${(preview?preview==='capture':piece)?'capture':''}`} data-preview={preview}/>}
        </button>;
      }))}
      {!mini&&<div className="piece-layer">{[...pieces,...exits.filter(p=>!pieces.some(n=>n.id===p.id))].map(piece=><PieceSprite key={piece.id} impact={marked.has(piece.id)?'hit':anchors.has(piece.id)?'anchor':undefined} piece={piece} position={piecePosition(piece)} marker={pieces.some(p=>p.id===piece.id)?markers.find(m=>sameCell(m.cell,piece))?.label:undefined} definition={project.pieceTypes.find(t=>t.id===piece.type)} row={flipped?rows-1-piece.row:piece.row} col={flipped?cols-1-piece.col:piece.col} selected={!!selected&&sameCell(selected,piece)} exiting={!pieces.some(p=>p.id===piece.id)} entering={ready.current} drag={drag?.id===piece.id?drag:undefined} invalid={invalid&&sameCell(invalid.cell,piece)?invalid.sequence:undefined}/>)}</div>}
    </div></div>
    {coordinates&&!mini&&<div className="file-labels">{colList.map(c=><span key={c} style={hex?{left:`${cellCenter(project.board,{row:flipped?0:rows-1,col:c},flipped).x/metrics.width*100}%`}:undefined}>{String.fromCharCode(97+c)}</span>)}</div>}
  </div>;
}
