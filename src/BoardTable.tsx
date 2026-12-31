import {useEffect, useRef, useState, type CSSProperties, type PointerEvent} from 'react';
import {ArrowDownToLine, Inbox, SlidersHorizontal} from 'lucide-react';
import {Board, boardPoint, PieceIcon, type BoardProps} from './Board';
import {GameTable, hasReserveBoxes, type GameZone} from './game-zones';
import {pieceSymbol, sameCell, sideLabel, type Cell, type Move, type Piece, type PieceType, type Side} from './model';
import {boxCount, pieceBoxSides, usesStoneSupply, type Stock} from './piece-box';
import {StoneBowl} from './StoneBowl';

type Editor = {
  held?:Stock;
  choose:(item?:Stock)=>void;
  deal:(item:Stock,cell:Cell)=>void;
  store:(piece:Piece,side:Side)=>void;
  settings?:()=>void;
  hands?:import('./free-play').FreeHands;
};
interface Props {
  board:BoardProps;
  editor?:Editor;
  zones?:GameZone[];
  disabled:boolean;
  turn:Side;
  selectedAction?:string;
  onSelect:(action:string)=>void;
  onMove:(move:Move)=>void;
}
type Stack = Stock & {definition:PieceType;count:number;action?:string;disabled?:boolean};
type Drag = {item:Stack;x:number;y:number;target?:Cell};

function Token({item}:{item:Stack}) {
  const {definition:t,side}=item;
  return <PieceIcon costume={t.costume} type={t.id} side={t.neutral?'neutral':side} shape={t.shape} symbol={pieceSymbol(t,side)}/>;
}

export function BoardTable(props:Props){
  const {board,editor,...play}=props;
  const reserves=!editor && hasReserveBoxes(play.zones);
  const sides:Side[]=editor?.hands ? (['white','black'] as const).filter(side=>editor.hands?.[side]) : reserves ? ['white','black'] : pieceBoxSides(board.project);
  if(!sides.length) {
    return <GameTable {...play} project={board.project} pending={board.pending} flipped={board.flipped}>
      <Board {...board}/>
    </GameTable>;
  }
  return <HandTable {...props} sides={sides} reserves={reserves}/>;
}

function HandTable({board,editor,zones,turn,disabled,selectedAction,onSelect,onMove,sides,reserves}:Props & {sides:Side[];reserves?:boolean}){
  const {project,pieces,selected,flipped=false,pending}=board;
  const {ui,rules,pieceTypes}=project;
  const supply=usesStoneSupply(project);
  const top=flipped?'white':'black', bottom=flipped?'black':'white';
  const single=sides.length===1;
  const layout=single && ui.handLayout==='sides' ? (sides[0]===top?'left':'right') : ui.handLayout || (reserves||editor?.hands&&!rules.visual&&rules.engine==='custom'?'rows':'right');
  const picked=selected && pieces.find(p=>sameCell(p,selected));
  const table=useRef<HTMLDivElement>(null);
  const [stone,setStone]=useState<Piece[]>();
  const [drag,setDrag]=useState<Drag>();
  const gesture=useRef<{id:number;item:Stack;x:number;y:number;active:boolean} | undefined>(undefined);
  const suppressClick=useRef(false);
  const [over,setOver]=useState<string>();
  function cancelDrag(){gesture.current=undefined;setDrag(undefined);}
  useEffect(()=>{cancelDrag();setOver(undefined);setStone(undefined);},[project,pieces,flipped,disabled,pending,!!editor]);

  function stacks(side:Side):Stack[] {
    const items=zones?.find(zone=>zone.owner===side)?.items;
    return pieceTypes.flatMap(definition=>{
      const stock={side,type:definition.id};
      if(editor || supply){
        const hand=editor?.hands?.[side];
        const n=hand?(Object.hasOwn(hand,definition.id)?hand[definition.id]:0):boxCount(project,stock);
        const count=n===-1?Infinity:n;
        return count ? [{...stock,definition,count}] : [];
      }
      // Use the validated sandbox view, including turn-start and capture effects.
      const item=items?.find(i=>i.piece?.type===definition.id);
      if(reserves && item)return [{...stock,definition,count:item.count!,action:item.action,disabled:!item.action||item.disabled||!item.count}];
      return item?.action && item.count!==0 ? [{...stock,definition,count:item.count??Infinity,action:item.action}] : [];
    });
  }
  function active(item:Stack) {
    if(editor)return editor.held?.side===item.side && editor.held.type===item.type;
    return supply ? stone===pieces && turn===item.side : !!item.action && selectedAction===item.action;
  }
  function choose(item:Stack) {
    if(editor)editor.choose(active(item)?undefined:item);
    else if(item.action)onSelect(item.action);
    else if(supply)setStone(active(item)?undefined:pieces);
  }
  function deal(item:Stack,to:Cell){
    if(editor)editor.deal(item,to);
    else if(!disabled && turn===item.side)onMove(item.action ? {to,action:item.action}:{to});
  }
  function store(piece:Piece,side:Side){
    if(editor)editor.store(piece,side);
    else if(!disabled && side===turn && side===piece.side && rules.visual?.recall && !pieceTypes.find(t=>t.id===piece.type)?.neutral)
      onMove({to:{row:piece.row,col:piece.col},action:'recall'});
  }
  function start(e:PointerEvent<HTMLButtonElement>,item:Stack){
    if(!e.isPrimary||e.button!==0)return;
    suppressClick.current=false;
    gesture.current={id:e.pointerId,item,x:e.clientX,y:e.clientY,active:false};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function point(e:PointerEvent){
    const grid=table.current?.querySelector<HTMLElement>('[role=grid]');
    if(grid)return boardPoint(grid,project.board,flipped,e.clientX,e.clientY).target;
  }
  function move(e:PointerEvent<HTMLButtonElement>){
    const g=gesture.current;
    if(!g||e.pointerId!==g.id)return;
    if(!e.buttons){cancelDrag();return;}
    if(!g.active && Math.hypot(e.clientX-g.x,e.clientY-g.y)<6)return;
    g.active=true;
    suppressClick.current=true;
    const rect=table.current!.getBoundingClientRect();
    const target=point(e);
    setDrag({item:g.item,x:(e.clientX-rect.left)*table.current!.offsetWidth/(rect.width||1),
      y:(e.clientY-rect.top)*table.current!.offsetHeight/(rect.height||1),
      target:target&&(editor?.hands||!pieces.some(p=>sameCell(p,target)))?target:undefined});
  }
  function end(e:PointerEvent<HTMLButtonElement>){
    const g=gesture.current;
    if(!g||e.pointerId!==g.id)return;
    cancelDrag();
    if(!g.active)return;
    const to=point(e);
    if(to)deal(g.item,to);
  }
  function box(side:Side,position:'top'|'bottom'){
    if(!sides.includes(side))return null;
    const items=stacks(side);
    const label=sideLabel(project,side);
    const blocked=editor?!!editor.hands&&disabled:disabled||side!==turn;
    const canReturn=!blocked&&(!!editor||!!rules.visual?.recall);
    const current=(editor?.hands||picked?.side===side) && picked && canReturn && (editor || !pieceTypes.find(t=>t.id===picked.type)?.neutral) ? picked : undefined;
    const name=current && pieceTypes.find(t=>t.id===current.type)?.name;
    const title=label+'棋盒';
    return <div key={side} className={`box-slot box-${position}`}>
      <section className={`piece-box ${!editor&&!blocked?'on-turn':''} ${over===side&&(current||editor?.hands&&!blocked)?'over-box':''}`}
      data-piece-box={side} data-zone-position={position} aria-label={title}>
      <header>
        <i className={'box-dot '+side}/><strong title={title}>{title}</strong>
        {editor?.settings && <button type="button" title="设置棋盒位置与数量" aria-label={'设置'+title} onClick={editor.settings}><SlidersHorizontal size={14}/></button>}
      </header>
      {items.length>0 && <div className={'box-items'+(items.length===1?' single':'')}>
        {items.map(item=>{
          const unavailable=blocked||item.disabled;
          const infinite=item.count===Infinity;
          const bowl=infinite && item.definition.shape==='stone';
          const text=label+item.definition.name+' · '+(infinite?'无限取用':item.count+' 枚');
          return <button type="button" key={item.type} disabled={unavailable} aria-pressed={active(item)}
            className={`box-stack ${bowl?'is-bowl':''} ${item.count>1&&!bowl?'stacked':''}`}
            title={text+(unavailable?'':editor?.hands?'，点击或拖到棋盘':'，点击或拖到空格')} aria-label={'选择棋子：'+(reserves?label+item.definition.name:text)}
            aria-description={reserves?item.count+' 枚':undefined}
            onPointerDown={e=>start(e,item)} onPointerMove={move} onPointerUp={end}
            onLostPointerCapture={cancelDrag} onPointerCancel={cancelDrag}
            onClick={e=>{if(e.detail && suppressClick.current)return;choose(item);}}>
            <span className="box-art">{bowl?<StoneBowl side={side}/>:<>
              {item.count>1&&<span className="stack-back"><Token item={item}/></span>}
              <span className="stack-front"><Token item={item}/></span>
            </>}<b className={infinite?'unlimited':''}>{infinite?'∞':item.count}</b></span>
            {!bowl&&<span className="box-name">{item.definition.name}</span>}
          </button>;
        })}
      </div>}
      {current ? <button type="button" className="box-return" onClick={()=>store(current,side)}
        title={(editor?'放入棋盒':'花一步收回')+' · '+name} aria-label={'收回'+label+name+'到棋盒'}>
        <ArrowDownToLine size={15}/><span>收回{name}</span>
      </button> : !items.length && <div className="box-empty">
        <Inbox size={21} strokeWidth={1.6}/><span>{canReturn?'拖入棋子':rules.visual?.captureToHand?'吃子入手':'暂无棋子'}</span>
      </div>}
      </section>
    </div>;
  }

  return <div ref={table} className={`game-table hand-table boxes-${layout}${single?' single-box':''}`} data-reserves={reserves||undefined} aria-label="棋盘与手牌区" inert={pending} aria-busy={pending}
    style={{'--piece-white':ui.sideColors?.white,'--piece-black':ui.sideColors?.black} as CSSProperties}
    onPointerMoveCapture={e=>{
      if(!e.buttons || gesture.current || !table.current?.querySelector('.is-dragging'))return;
      setOver(document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-piece-box]')?.dataset.pieceBox);
    }}
    onPointerUpCapture={()=>setOver(undefined)} onPointerCancelCapture={()=>setOver(undefined)}>
    {box(top,'top')}
    <div className="game-table-board">
      <Board {...board} onStore={editor?.hands&&disabled?undefined:editor||rules.visual?.recall?store:undefined} handTarget={drag?.target}/>
    </div>
    {box(bottom,'bottom')}
    {drag&&<span className="box-ghost" aria-hidden="true" style={{left:drag.x,top:drag.y}}><Token item={drag.item}/></span>}
  </div>;
}
