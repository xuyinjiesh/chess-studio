/// <reference types="vite/client" />
import { horseSteps } from './range-map';
import { createBoardTopology } from './board-geometry';
import type { Cell, GameState, Piece, Project, Side } from './model';
import type { PieceRule, RangeRule, VisualSpec } from './visual-schema';
import visualGame from './visual-runtime.js';
import source from './visual-runtime.js?raw';

export type { ConditionCell, LandingCondition, PathRule, PieceRule, RangeRule, VisualSpec, VisualEvent } from './visual-schema';

// Ship a stable source copy with the project. This does not depend on the
// bundler's function names and never splices user-edited text into the script.
export const VISUAL_CODE = source.replace(/^export default /m, '') + `
function onMove(state, move, project) {
  return visualGame(project,state,boardTopology).play(move);
}
function getLegalMoves(state, project) {
  return visualGame(project,state,boardTopology).moves();
}
function getGameView(state, project) {
  return visualGame(project,state,boardTopology).view();
}
function evaluate(state, side, project) {
  return visualGame(project,state,boardTopology).evaluate(side);
}`;

export function isVisual(project:Project) {
  return project.rules.engine === 'custom' && !!project.rules.visual;
}

function range(dirs:number[],distance=1,offsets:Cell[]=[]):RangeRule {
  return {dirs,distance,jump:false,offsets};
}

export type MovementTemplateId = 'cannon' | 'horse' | 'elephant' | 'knight' | 'rook';

// Copy only the movement and attack fields. Existing events and identity stay intact.
export function movementTemplate(id:MovementTemplateId):Pick<PieceRule,'move'|'capture'|'mode'|'doubleStep'> {
  let move:RangeRule;
  if (id==='rook' || id==='cannon') {
    move = range([0,2,4,6],24);
  } else {
    const offsets = id==='elephant'
      ? [-2,2].flatMap(row=>[-2,2].map(col=>({row,col})))
      : structuredClone(horseSteps);
    move = range([],1,offsets);
    if (id==='elephant') move.homeHalf = true;
    if (id!=='knight') {
      // The first step along the long axis is the leg, or both axes for the eye.
      const middle = (n:number)=>Math.abs(n)===2 ? n/2 : 0;
      move.conditions = offsets.map(({row,col})=>({
        to:{row,col},cells:[{row:middle(row),col:middle(col),kind:'empty'}]
      }));
    }
  }
  const capture = structuredClone(move);
  if (id==='cannon') capture.path = {op:'eq',count:1};
  return {move,capture,mode:id==='cannon'?'separate':'same',doubleStep:false};
}

export function defaultRule(project:Project, type:string):PieceRule {
  const shape = project.pieceTypes.find(t=>t.id===type)?.shape;
  const hex = project.board.pattern === 'hex';
  const all = hex ? [0,1,2,3,4,5] : [0,1,2,3,4,5,6,7];
  const orthogonal = [0,2,4,6], diagonal = [1,3,5,7];
  const rule: PieceRule = {move:range(all),capture:range(all),mode:'same',events:[]};
  if (hex || shape !== 'chess' && shape !== 'xiangqi') return rule;
  const xiangqi = shape === 'xiangqi';
  switch (type) {
    case 'k':
      if (xiangqi) rule.move = range(orthogonal);
      rule.events.push({when:'death',effect:'lose'});
      break;
    case 'q': rule.move = range(all,24); break;
    case 'c': return {...movementTemplate(xiangqi?'cannon':'rook'),events:[]};
    case 'r': return {...movementTemplate('rook'),events:[]};
    case 'a': rule.move = range(diagonal); break;
    case 'b':
      if (xiangqi) return {...movementTemplate('elephant'),events:[]};
      rule.move = range(diagonal,24);
      break;
    case 'n': return {...movementTemplate(xiangqi?'horse':'knight'),events:[]};
    case 'p':
      rule.move = range([2]);
      if (!xiangqi) {
        rule.doubleStep = true;
        rule.mode = 'separate';
        rule.capture = range([1,3]);
        if (project.pieceTypes.some(t=>t.id==='q')) rule.events.push({when:'edge',effect:'promote',type:'q'});
      }
      break;
  }
  if (rule.mode === 'same') rule.capture = structuredClone(rule.move);
  return rule;
}

// Refresh references when a type or region is removed. Existing rules and
// inventory remain intact when another type is added or a board is resized.
export function asVisual(project:Project, oldPattern = project.board.pattern):Project {
  const old = project.rules.visual;
  const ids = new Set(project.pieceTypes.map(t=>t.id));
  const hex = project.board.pattern === 'hex';
  function convert(r:RangeRule):RangeRule {
    if (r.path?.type && !ids.has(r.path.type)) {
      const path = {...r.path};
      delete path.type;
      r = {...r,path};
    }
    if (r.conditions?.some(g=>g.cells.some(c=>c.type && !ids.has(c.type)))) {
      const conditions = r.conditions.map(group=>({
        ...group,cells:group.cells.filter(c=>!c.type || ids.has(c.type))
      })).filter(group=>group.cells.length);
      r = {...r,conditions};
    }
    if ((oldPattern === 'hex') === hex) return r;
    const map = hex ? [[0],[1],[1,2],[2],[3],[4],[4,5],[5]] : [[0],[1],[3],[4],[5],[7]];
    const convertDirs=(dirs:number[])=>[...new Set(dirs.flatMap(i=>map[i]||[]))];
    return {...r,dirs:convertDirs(r.dirs),...(r.unlimited?{unlimited:convertDirs(r.unlimited)}:{})};
  }
  const pieces = Object.fromEntries(project.pieceTypes.map(({id}):[string,PieceRule]=>{
    if (!old || !Object.hasOwn(old.pieces,id)) return [id,defaultRule(project,id)];
    const rule = old.pieces[id];
    return [id,{
      ...rule,move:convert(rule.move),capture:convert(rule.capture),
      events:rule.events.filter(e =>
        (e.effect!=='promote' || e.type && ids.has(e.type)) &&
        (e.when!=='enter' || project.regions.some(r=>r.id===e.region)))
    }];
  }));
  const hand = (side:Side) => Object.fromEntries(Object.entries(old?.hands[side] || {}).filter(([id])=>ids.has(id)));
  const visual:VisualSpec = {pieces,hands:{white:hand('white'),black:hand('black')}};
  if (old?.recall !== undefined) visual.recall = old.recall;
  if (old?.captureToHand !== undefined) visual.captureToHand = old.captureToHand;
  if (old?.infinite) visual.infinite = {
    white:old.infinite.white.filter(id=>ids.has(id)),
    black:old.infinite.black.filter(id=>ids.has(id))
  };
  if (!old && (project.rules.engine === 'gomoku' || project.rules.engine === 'reversi')) {
    const stone = project.pieceTypes[0].id;
    const supply = (side:Side) => project.ui.handSides?.includes(side) === false ? [] : [stone];
    visual.infinite = {white:supply('white'),black:supply('black')};
  }
  return {...project,rules:{...project.rules,engine:'custom',visual,code:VISUAL_CODE}};
}

export function visualTargets(project:Project,piece:Piece,mode:'move'|'capture'|'legal'='legal',blocked?:Map<number,string>) {
  const design = isVisual(project) ? project : asVisual(project);
  const state:GameState = {turn:piece.side,pieces:project.pieces,winner:null,history:[],data:{}};
  const game = visualGame(design,state,createBoardTopology(project.board));
  return game.targets(piece,mode==='legal'?undefined:mode,blocked);
}

export function visualHints(project:Project,piece:Piece,mode:'move'|'capture'|'legal'='move'):Cell[] {
  return Array.from(visualTargets(project,piece,mode).values(),target=>target.to);
}

export function startVisual(project:Project,state:GameState):GameState {
  const game = visualGame(project,state,createBoardTopology(project.board));
  const {pieces,data,winner} = game.initial();
  return {...state,pieces,data,winner};
}
