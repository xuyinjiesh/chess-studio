import {sameCell, uid, type Cell, type Piece, type Project, type Side} from './model';
import {asVisual, type VisualEvent} from './visual';

export type Stock = Pick<Piece, 'type' | 'side'>;

export function usesStoneSupply(project:Project) {
  return project.rules.engine==='gomoku' || project.rules.engine==='reversi';
}

export function returnsToHand(event:VisualEvent) {
  return event.effect==='hand' || event.when==='death' && event.effect==='promote';
}

// An absent list is a legacy design. Keep existing supplies and effects
// usable without reserving two empty columns for games that never use hands.
export function pieceBoxSides(project:Project):Side[] {
  const spec=project.rules.visual;
  if(project.rules.engine==='custom' && !spec)return []; // Scripted games own their zones.
  if(project.ui.handSides)return project.ui.handSides;
  const both:Side[]=['white','black'];
  if(usesStoneSupply(project))return both;
  if(!spec)return [];
  if(spec.recall || spec.captureToHand || Object.values(spec.pieces).some(rule=>rule.events.some(returnsToHand)) ||
    both.some(s=>spec.infinite?.[s].length || Object.values(spec.hands[s]).some(n=>n>0)))return both;
  return [];
}

export function hasPieceBoxes(project:Project) {
  return pieceBoxSides(project).length>0;
}

// Changing the layout of a built-in game must not replace its rules. Visual
// games need a refreshed worker and removal of the deleted side's inventory.
export function setPieceBoxSides(project:Project,sides:Side[]):Project {
  const next=project.rules.engine==='custom' ? asVisual(project) : {...project};
  next.ui={...project.ui,handSides:[...sides]};
  const spec=next.rules.visual;
  if(spec){
    for(const side of ['white','black'] as const){
      if(sides.includes(side))continue;
      spec.hands[side]={};
      if(spec.infinite)spec.infinite[side]=[];
    }
    if(!sides.length){
      delete spec.recall;
      delete spec.captureToHand;
    }
  }
  return next;
}

// Infinity is a display value only. The JSON keeps the underlying finite count.
export function boxCount(project:Project, {type,side}:Stock) {
  if(project.ui.handSides?.includes(side)===false)return 0;
  if(usesStoneSupply(project) && type===project.pieceTypes[0].id)return Infinity;
  const visual=project.rules.visual;
  const rule=visual?.pieces[type];
  if(rule?.drop?.supply==='free' && (rule.action==='place'||rule.action==='both') && project.ui.handSides?.includes(side))return Infinity;
  if(visual?.infinite?.[side].includes(type))return Infinity;
  const hand=visual?.hands[side];
  return hand && Object.hasOwn(hand,type) ? hand[type] : 0;
}

function changeStock(project:Project, item:Stock, delta:number) {
  const count=boxCount(project,item);
  if(count===Infinity)return project;
  const design=asVisual(project), spec=design.rules.visual!;
  // Remember legacy boxes before dealing the last piece that made them visible.
  if(!project.ui.handSides)design.ui={...project.ui,handSides:pieceBoxSides(project)};
  spec.hands[item.side]={...spec.hands[item.side],[item.type]:count+delta};
  return design;
}

// Each exchange returns one snapshot, so undo restores both destinations.
export function storePiece(project:Project,piece:Piece,side:Side):Project {
  if(piece.side!==side)throw new Error('请把棋子放进同阵营的棋盒。');
  // The context menu can create a missing box and store a piece in one undo step.
  const sides=pieceBoxSides(project);
  if(!sides.includes(side))project=setPieceBoxSides(project,[...sides,side]);
  const count=boxCount(project,piece);
  if(count!==Infinity && count>=99)throw new Error('该棋种已达到 99 枚的上限。');
  if(!project.pieces.some(p=>p.id===piece.id))throw new Error('这枚棋子已经移走。');
  return {...changeStock(project,piece,1),pieces:project.pieces.filter(p=>p.id!==piece.id)};
}

export function dealPiece(project:Project,item:Stock,to:Cell):Project {
  if(!boxCount(project,item))throw new Error('棋盒中已没有这类棋子。');
  const {rows,cols,holes}=project.board;
  if(to.row<0 || to.col<0 || to.row>=rows || to.col>=cols || holes?.some(c=>sameCell(c,to)))
    throw new Error('请选择棋盘内的空格。');
  if(project.pieces.some(p=>sameCell(p,to)))throw new Error('请把棋子放到空格。');
  const piece={id:uid(),type:item.type,side:item.side,row:to.row,col:to.col};
  return {...changeStock(project,item,-1),pieces:[...project.pieces,piece]};
}
