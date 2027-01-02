/// <reference types="vite/client" />
import { horseSteps } from './range-map';
import { createBoardTopology } from './board-geometry';
import type { Cell, GameState, Piece, Project, Side } from './model';
import type { Area, ConditionalRange, Threat, MatchRules, SpecialMove, PieceRule, RangeRule, VisualSpec } from './visual-schema';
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

// These presets only emit editable data. No engine branch depends on a
// template name, an international chess piece ID or the size of its board.
export function castle(short:boolean, type?:string):SpecialMove {
  const d=short?1:-1;
  return {
    name:short?'短易位':'长易位',kind:'link',rank:1,file:5,
    to:{row:0,col:2*d},at:{row:0,col:short?3:-4},bring:{row:0,col:d},
    ...(type?{type}:{}),first:true,partnerFirst:true,clear:true,safe:true
  };
}

export function enPassant(type:string):SpecialMove {
  return {
    name:'吃过路兵',kind:'take',rank:5,type,mirror:true,
    to:{row:-1,col:1},at:{row:0,col:1},last:{row:-2,col:1}
  };
}

export function chessMatch():MatchRules {
  return {royal:'k',protect:true,mate:true,stuck:'draw',repeat:3,quiet:50,reset:['p'],
    material:{single:['n','b'],sameColor:['b']}};
}

export function crossedRiver():ConditionalRange {
  return {when:{kind:'away'},use:'both',range:range([0,4])};
}

export function facingLine(type:string):Threat {
  return {type,range:range([2,6],24)};
}

export function xiangqiMatch():MatchRules {
  return {royal:'k',protect:true,mate:true,stuck:'lose',setup:true,
    repeat:3,quiet:50,checkLimit:10,material:{single:[],sameColor:[],passive:['a','b']},
    pursuit:{check:true,chase:true,warn:true,exempt:['k','p'],homeSafe:['p'],attackers:['n','c'],priority:['r']}};
}

function xiangqiPlacement(type:string):PieceRule['placement'] {
  const cells=(ranks:number[],files:number[])=>ranks.flatMap(row=>files.map(col=>({row,col})));
  switch(type) {
    case 'a': return {limit:2,cells:[...cells([0,2],[3,5]),{row:1,col:4}]};
    case 'b': return {limit:2,cells:[...cells([0,4],[2,6]),...cells([2],[0,4,8])]};
    case 'p': return {limit:5,homeFile:true,cells:[
      ...cells([3,4],[0,2,4,6,8]),...cells([5,6,7,8,9],[0,1,2,3,4,5,6,7,8])]};
    case 'n': case 'c': case 'r': return {limit:2};
  }
}

export function areaName(project:Project,area?:Area) {
  if (!area) return '不限';
  if ('region' in area) {
    const name=project.regions.find(r=>r.id===area.region)?.name || '未命名区域';
    return (area.kind==='outside'?'避开':'')+name+(area.mirror?' · 镜像':'');
  }
  return {home:'己方半场',away:'对方半场',palace:'己方九宫'}[area.kind];
}

function keepMatch(match:MatchRules,ids:Set<string>):MatchRules {
  const result={...match};
  if (result.royal && !ids.has(result.royal)) delete result.royal;
  if (match.reset) result.reset=match.reset.filter(id=>ids.has(id));
  if (match.pursuit) {
    const p=match.pursuit;
    const keep=(t:string)=>ids.has(t);
    result.pursuit={...p,exempt:p.exempt.filter(keep),homeSafe:p.homeSafe.filter(keep),
      attackers:p.attackers.filter(keep),priority:p.priority.filter(keep)};
  }
  if (match.material) result.material={
    ...(match.material.passive?{passive:match.material.passive.filter(id=>ids.has(id))}:{}),
    single:match.material.single.filter(id=>ids.has(id)),
    sameColor:match.material.sameColor.filter(id=>ids.has(id))
  };
  return result;
}

export function defaultRule(project:Project, type:string):PieceRule {
  const rule=baseRule(project,type);
  const placement=project.rules.engine==='xiangqi' && project.board.rows===10 && project.board.cols===9 &&
    project.board.pattern!=='hex' && xiangqiPlacement(type);
  return placement?{...rule,placement}:rule;
}

function baseRule(project:Project, type:string):PieceRule {
  const shape = project.pieceTypes.find(t=>t.id===type)?.shape;
  const hex = project.board.pattern === 'hex';
  const all = hex ? [0,1,2,3,4,5] : [0,1,2,3,4,5,6,7];
  const orthogonal = [0,2,4,6], diagonal = [1,3,5,7];
  const rule: PieceRule = {move:range(all),capture:range(all),mode:'same',events:[]};
  if (hex || shape !== 'chess' && shape !== 'xiangqi') return rule;
  const xiangqi = shape === 'xiangqi';
  switch (type) {
    case 'k':
      if (xiangqi) {
        rule.move = range(orthogonal);
        rule.zone = {kind:'palace'};
        rule.threats = [facingLine(type)];
      }
      else if (project.rules.engine==='chess' && project.pieceTypes.some(t=>t.id==='r'))
        rule.specials=[castle(true,'r'),castle(false,'r')];
      rule.events.push({when:'death',effect:'lose'});
      break;
    case 'q': rule.move = range(all,24); break;
    case 'c': return {...movementTemplate(xiangqi?'cannon':'rook'),events:[]};
    case 'r': return {...movementTemplate('rook'),events:[]};
    case 'a':
      rule.move = range(diagonal);
      if (xiangqi) rule.zone = {kind:'palace'};
      break;
    case 'b':
      if (xiangqi) return {...movementTemplate('elephant'),events:[]};
      rule.move = range(diagonal,24);
      break;
    case 'n': return {...movementTemplate(xiangqi?'horse':'knight'),events:[]};
    case 'p':
      rule.move = range([2]);
      if (xiangqi) {
        rule.conditional=[crossedRiver()];
      } else {
        rule.doubleStep = true;
        if (project.rules.engine==='chess') rule.specials=[enPassant(type)];
        rule.mode = 'separate';
        rule.capture = range([1,3]);
        const [first,...rest] = ['q','r','b','n'].filter(id=>project.pieceTypes.some(t=>t.id===id));
        if (first) rule.events.push({when:'edge',effect:'promote',type:first,...(rest.length?{alternatives:rest}:{})});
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
  const validArea=(a:Area)=>!('region' in a)||project.regions.some(r=>r.id===a.region);
  const pieces = Object.fromEntries(project.pieceTypes.map(({id}):[string,PieceRule]=>{
    if (!old || !Object.hasOwn(old.pieces,id)) return [id,defaultRule(project,id)];
    const rule = old.pieces[id];
    return [id,{
      ...rule,move:convert(rule.move),capture:convert(rule.capture),
      ...(rule.zone&&!validArea(rule.zone)?{zone:undefined}:{}),
      ...(rule.conditional?{conditional:rule.conditional.filter(c=>validArea(c.when)).map(c=>({...c,range:convert(c.range)}))}:{}),
      ...(rule.threats?{threats:rule.threats.filter(t=>ids.has(t.type)).map(t=>({...t,range:convert(t.range)}))}:{}),
      ...(rule.specials?{specials:rule.specials.filter(s=>!s.type||ids.has(s.type))}:{}),
      events:rule.events.map(e=>{
        if (!e.alternatives) return e;
        const {alternatives,...base}=e;
        const [type,...rest]=[e.type!,...alternatives].filter(t=>ids.has(t));
        return {...base,type,...(rest.length?{alternatives:rest}:{})};
      }).filter(e =>
        (e.effect!=='promote' || e.type && ids.has(e.type)) &&
        (e.when!=='enter' || project.regions.some(r=>r.id===e.region)))
    }];
  }));
  const hand = (side:Side) => Object.fromEntries(Object.entries(old?.hands[side] || {}).filter(([id])=>ids.has(id)));
  const visual:VisualSpec = {pieces,hands:{white:hand('white'),black:hand('black')}};
  const match=old?.match ?? (!old && project.rules.engine==='chess'?chessMatch():
    !old && project.rules.engine==='xiangqi'?xiangqiMatch():undefined);
  if (match) visual.match=keepMatch(match,ids);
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

export function visualSetupIssue(project:Project) {
  if (!project.rules.visual?.match?.setup) return;
  const state:GameState={pieces:project.pieces,turn:project.rules.firstTurn,winner:null,history:[],data:{}};
  return visualGame(project,state,createBoardTopology(project.board)).setupIssue();
}

export function startVisual(project:Project,state:GameState):GameState {
  const game = visualGame(project,state,createBoardTopology(project.board));
  const {pieces,data,winner} = game.initial();
  return {...state,pieces,data,winner};
}
