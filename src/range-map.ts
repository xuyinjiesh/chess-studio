import { createBoardTopology } from './board-geometry';
import { sameCell, type Cell } from './model';
import type { RangeRule } from './visual-schema';

const origin={row:0,col:0};
const topology=(hex:boolean)=>createBoardTopology({
  pattern:hex?'hex':'cells', hexLayout:'rhombus', rows:24,cols:24,
});
const square=topology(false), honeycomb=topology(true);

export function rayAt(cell:Cell,hex:boolean){
  const board=hex?honeycomb:square;
  const distance=board.distance(origin,cell);
  for(let d=0;d<board.directionCount;d++){
    if(sameCell(board.step(origin,d,distance),cell))return {dir:d,distance};
  }
  return {dir:-1,distance};
}

// Existing projects store unlimited rays in dirs with distance=24.
// Keep finite rays underneath a new unlimited option so it can be turned off.
export function splitRange(r:RangeRule){
  return {
    ...r,
    dirs:r.distance===24?[]:r.dirs,
    distance:r.distance===24?1:r.distance,
    unlimited:[...new Set([...(r.distance===24?r.dirs:[]),...(r.unlimited||[])])],
    skip:r.skip||[],
  };
}

function pack(r:ReturnType<typeof splitRange>):RangeRule {
  const {dirs,distance,unlimited,skip,...rest}=r;
  const onlyInfinite=!dirs.length&&unlimited.length>0;
  return {
    ...rest,
    dirs:onlyInfinite?unlimited:dirs,
    distance:onlyInfinite?24:distance,
    ...(!onlyInfinite&&unlimited.length?{unlimited}:{}),
    ...(skip.length?{skip}:{}),
  };
}

export function rangePoint(range:RangeRule,cell:Cell,hex:boolean,jumpOnly=false){
  const {dir,distance}=rayAt(cell,hex);
  if(jumpOnly)return {dir,distance,active:distance===2&&range.dirs.includes(dir),limit:2};
  const unlimited=(range.distance===24&&range.dirs.includes(dir))||range.unlimited?.includes(dir);
  const limit=unlimited?24:range.dirs.includes(dir)?range.distance:0;
  const active=(distance<=limit||range.offsets.some(p=>sameCell(p,cell)))&&!range.skip?.some(p=>sameCell(p,cell));
  return {dir,distance,active,limit};
}

export function toggleUnlimited(range:RangeRule,group:number[],hex:boolean):RangeRule{
  const r=splitRange(range);
  const remove=group.every(d=>r.unlimited.includes(d));
  r.unlimited=remove?r.unlimited.filter(d=>!group.includes(d)):[...new Set([...r.unlimited,...group])];
  r.skip=r.skip.filter(c=>{
    const {dir,distance}=rayAt(c,hex);
    return !group.includes(dir)||r.dirs.includes(dir)&&distance<=r.distance;
  });
  return pack(r);
}

export function togglePoint(range:RangeRule,cell:Cell,hex:boolean,jumpOnly=false):RangeRule{
  const {dir,distance,active,limit}=rangePoint(range,cell,hex,jumpOnly);
  if(jumpOnly){
    if(dir===-1||distance!==2)return range;
    return {...range,dirs:active?range.dirs.filter(d=>d!==dir):[...range.dirs,dir]};
  }
  const r=splitRange(range);
  const other=(p:Cell)=>!sameCell(cell,p);
  if(r.skip.some(p=>sameCell(cell,p))){
    r.skip=r.skip.filter(other);
  }else if(active){
    r.offsets=r.offsets.filter(other);
    if(limit===1)r.dirs=r.dirs.filter(d=>d!==dir);
    else if(distance<=limit)r.skip=[...r.skip,cell];
  }else if(distance===1&&r.distance===1){
    r.dirs=[...r.dirs,dir];
  }else{
    if(r.offsets.length>=64)return range;
    r.offsets=[...r.offsets,cell];
  }
  return pack(r);
}

export function setStepLimit(range:RangeRule,distance:number,hex:boolean):RangeRule{
  const r=splitRange(range);
  r.distance=distance;
  r.skip=r.skip.filter(c=>{
    const ray=rayAt(c,hex);
    return r.unlimited.includes(ray.dir)||ray.distance<=distance;
  });
  return pack(r);
}


export const horseSteps=[-2,-1,1,2].flatMap(row=>
  [1,-1].map(sign=>({row,col:(3-Math.abs(row))*sign})));
export const isHorseStep=({row,col}:Cell)=>Math.abs(row*col)===2;

export function horsePreset(range:RangeRule){
  const checked=horseSteps.every(c=>rangePoint(range,c,false).active);
  const other=range.offsets.filter(c=>!isHorseStep(c));
  return {checked,disabled:!checked&&other.length+horseSteps.length>64,
    next:{...range,offsets:checked?other:[...other,...horseSteps],skip:range.skip?.filter(c=>!isHorseStep(c))}};
}

// Keep one-step directions underneath unlimited rays. For longer finite
// ranges edit just the adjacent destinations, preserving the farther cells.
export function adjacentPreset(range:RangeRule,hex:boolean){
  const r=splitRange(range);
  const board=hex?honeycomb:square;
  const dirs=Array.from({length:board.directionCount},(_,i)=>i);
  const cells=dirs.map(d=>board.step(origin,d));
  const adjacent=(c:Cell)=>board.distance(origin,c)===1;
  const checked=cells.every((cell,d)=>
    (r.dirs.includes(d)||r.offsets.some(p=>sameCell(p,cell)))&&!r.skip.some(p=>sameCell(p,cell)));
  r.offsets=r.offsets.filter(c=>!adjacent(c));
  r.skip=r.skip.filter(c=>!adjacent(c));
  if(r.distance===1||!r.dirs.length){
    r.distance=1;
    r.dirs=checked?[]:dirs;
  }else if(checked){
    r.skip.push(...cells.filter((_,d)=>r.dirs.includes(d)));
  }else{
    r.offsets.push(...cells.filter((_,d)=>!r.dirs.includes(d)));
  }
  return {checked,disabled:r.offsets.length>64||r.skip.length>184,next:pack(r)};
}
