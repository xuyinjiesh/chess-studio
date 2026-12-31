import {boxCount,pieceBoxSides} from './piece-box';
import {hasReserveBoxes,type GameZone} from './game-zones';
import {sameCell,uid,validateProject,type GameState,type Cell,type Piece,type Project,type Side} from './model';

// Hands absent from the record are hidden. -1 is the portable infinity marker.
export type FreeHands=Partial<Record<Side,Record<string,number>>>;
export type FreePosition={pieces:Piece[];hands:FreeHands};
export function startFree(project:Project,state?:GameState,zones?:GameZone[]):FreePosition{
  const hands:FreeHands={};
  const live=(state?.data.visual as {hands?:FreeHands}|undefined)?.hands;
  for(const side of pieceBoxSides(project)){
    hands[side]=Object.fromEntries(project.pieceTypes.map(({id:type})=>{
      const n=boxCount(project,{side,type});
      const current=live?.[side]?.[type];
      return [type,n===Infinity?-1:typeof current==='number'&&Number.isSafeInteger(current)&&current>=0?current:n];
    }));
  }
  if(hasReserveBoxes(zones))for(const zone of zones!){
    if(zone.owner!=='shared')hands[zone.owner]=Object.fromEntries(zone.items.map(item=>[item.piece!.type,item.count!]));
  }
  return {pieces:state?.pieces??project.pieces,hands};
}
export function readFree(project:Project,position:FreePosition):FreePosition{
  const pieces=validateProject({...project,pieces:position.pieces}).pieces;
  const hands:FreeHands={};
  for(const side of ['white','black'] as const){
    const stock=position.hands[side];
    if(stock===undefined)continue;
    if(!stock||typeof stock!=='object'||Array.isArray(stock))throw new Error('无效棋盒');
    hands[side]=Object.fromEntries(Object.entries(stock).map(([id,n])=>{
      if(!project.pieceTypes.some(t=>t.id===id)||!Number.isSafeInteger(n)||n< -1)throw new Error('无效库存');
      return [id,n];
    }));
  }
  return {pieces,hands};
}
export function saveFree(project:Project,{pieces,hands}:FreePosition):Project{
  const visual=project.rules.visual;
  if(!visual||!hands.white&&!hands.black)return {...project,pieces};
  const next={...visual.hands};
  for(const side of ['white','black'] as const){
    if(!hands[side])continue;
    next[side]={...next[side]};
    for(const [type,n] of Object.entries(hands[side])){
      if(n>99)throw new Error('每种初始手牌最多保存 99 枚。');
      if(n>0)next[side][type]=n;
      if(n===0)delete next[side][type];
    }
  }
  return {...project,pieces,ui:{...project.ui,handSides:pieceBoxSides(project)},rules:{...project.rules,visual:{...visual,hands:next}}};
}
export type FreeAction =
  | {kind:'store';from:Cell;side:Side}
  | {kind:'deal';to:Cell;side:Side;type:string}
  | BoardAction;
type BoardAction =
  | {kind:'move';from:Cell;to:Cell}
  | {kind:'remove';to:Cell}
  | {kind:'place';to:Cell;type:string;side:Side};

// Commands may come from a remote player. Only the host creates IDs and
// replaces pieces, and only on playable cells of the current board.
export function freeMove(project:Project,pieces:Piece[],action:BoardAction):Piece[]{
  const {rows,cols,holes}=project.board;
  function check(c:Cell){
    if(!c||!Number.isInteger(c.row)||!Number.isInteger(c.col)||c.row<0||c.row>=rows||c.col<0||c.col>=cols||holes?.some(h=>sameCell(h,c)))
      throw new Error('请在有效的棋盘位置操作。');
  }
  if(!action)throw new Error('缺少自由操作。');
  check(action.to);
  const {row,col}=action.to;
  const rest=pieces.filter(p=>!sameCell(p,action.to));
  if(action.kind==='remove')return rest.length===pieces.length?pieces:rest;
  if(action.kind==='move'){
    check(action.from);
    const piece=pieces.find(p=>sameCell(p,action.from));
    if(!piece)throw new Error('原位置已没有棋子。');
    if(sameCell(action.from,action.to))return pieces;
    return [...rest.filter(p=>p!==piece),{...piece,row,col}];
  }
  if(action.kind!=='place'||!project.pieceTypes.some(t=>t.id===action.type)||(action.side!=='white'&&action.side!=='black'))
    throw new Error('无效的棋子或阵营。');
  return [...rest,{id:uid(),row,col,type:action.type,side:action.side}];
}

export function freeStep(project:Project,position:FreePosition,action:FreeAction):FreePosition{
  const {pieces,hands}=position;
  if(action.kind!=='store'&&action.kind!=='deal'){
    const next=freeMove(project,pieces,action);
    return next===pieces?position:{...position,pieces:next};
  }
  const {side}=action;
  if(side!=='white'&&side!=='black'||!hands[side])throw new Error('棋盒不存在。');
  const stock=hands[side]!;
  const type=action.kind==='deal'?action.type:pieces.find(p=>sameCell(p,action.from))?.type;
  if(!type||!project.pieceTypes.some(t=>t.id===type))throw new Error('棋子已移走。');
  const n=Object.hasOwn(stock,type)?stock[type]:0;
  if(action.kind==='deal'&&!n)throw new Error('棋盒里已没有这种棋子。');
  const next=freeMove(project,pieces,action.kind==='store'
    ?{kind:'remove',to:action.from}:{kind:'place',to:action.to,type,side});
  return {pieces:next,hands:n===-1?hands:{...hands,[side]:{...stock,[type]:n+(action.kind==='store'?1:-1)}}};
}
