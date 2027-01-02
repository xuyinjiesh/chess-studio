import { sameCell, type Cell } from './model';
import { horseSteps, rangePoint, rayAt } from './range-map';
import type { ConditionCell, LandingCondition, RangeRule } from './visual-schema';

export function groupAt(range:RangeRule,to:Cell){
  return range.conditions?.find(g=>sameCell(g.to,to));
}

export function setGroup(range:RangeRule,group:LandingCondition):RangeRule{
  const {conditions=[],...rest}=range;
  const other=conditions.filter(g=>!sameCell(g.to,group.to));
  if(group.cells.length)other.push(group);
  return other.length?{...rest,conditions:other}:rest;
}

export function toggleCondition(range:RangeRule,to:Cell,field:ConditionCell){
  const group=groupAt(range,to)??{to,cells:[]};
  const cells=group.cells.filter(c=>!sameCell(c,field));
  if(!group.cells.some(c=>sameCell(c,field)&&c.kind===field.kind&&c.type===field.type))
    cells.push(field);
  return setGroup(range,{...group,cells});
}

export function tooManyConditions({conditions=[]}:RangeRule){
  return conditions.length>248||conditions.some(g=>g.cells.length>64)
    ||conditions.reduce((n,g)=>n+g.cells.length,0)>512;
}

// Quick settings use exactly the same editable cells as hand-painted rules.
const diagonalSteps=[-2,2].flatMap(row=>[-2,2].map(col=>({row,col})));
export function midpointPreset(range:RangeRule,kind:'horse'|'eye'){
  const points=(kind==='horse'?horseSteps:diagonalSteps).filter(to=>
    range.offsets.some(c=>sameCell(c,to))&&rangePoint(range,to,false).active);
  const middle=(to:Cell)=>({row:Math.trunc(to.row/2)+0,col:Math.trunc(to.col/2)+0});
  const checked=points.length>0&&points.every(to=>{
    const group=groupAt(range,to);
    return group&&(!group.any||group.cells.length===1)&&group.cells.some(c=>c.kind==='empty'&&sameCell(c,middle(to)));
  });
  let next=range;
  for(const to of points){
    const group=groupAt(next,to);
    const mid=middle(to);
    const cells=group?.cells.filter(c=>!sameCell(c,mid))??[];
    if(!checked)cells.push({...mid,kind:'empty'});
    next=setGroup(next,{to,cells});
  }
  return {checked,next,visible:points.length>0};
}

// Older drafts used a single horse flag. Expand only for editing and keep
// the original draft untouched until the user changes the range.
export function editableRange(range:RangeRule,hex:boolean){
  if(!range.blockHorseLeg||hex)return range;
  const rest={...range};
  delete rest.blockHorseLeg;
  const preset=midpointPreset(rest,'horse');
  return preset.checked?rest:preset.next;
}

// Fixed offsets leap independently, while a landing on a ray also has to
// satisfy the shared path rule. Flag mutually exclusive requirements.
export function pathConflict(range:RangeRule,group:LandingCondition,hex:boolean){
  const {dir,distance,limit}=rangePoint(range,group.to,hex);
  if(dir<0||distance<2||distance>limit)return false;
  const {path,jump}=range;
  const minimum=path&&path.op!=='max'?path.count:0;
  const maximum=path?path.op==='min'?Infinity:path.count:jump?Infinity:0;
  let required=0,forbidden=0;
  for(const test of group.cells){
    const ray=rayAt(test,hex);
    if(ray.dir!==dir||ray.distance>=distance||['notType','notFriend','notEnemy'].includes(test.kind))continue;
    if(test.kind==='empty')forbidden++;
    else required++;
  }
  if(group.any&&group.cells.length>1){
    required=Number(required===group.cells.length);
    forbidden=Number(forbidden===group.cells.length);
  }
  return required>maximum||minimum>distance-1-forbidden;
}

export type Symmetry='horizontal'|'vertical'|'rotate'|'all';
export function copySymmetric(range:RangeRule,group:LandingCondition,mode:Symmetry,hex:boolean,jumpOnly=false){
  const mirror=({row,col}:Cell):Cell=>mode==='vertical'
    ?{row:0-row,col:hex?col+row:col}
    :{row,col:0-col-(hex?row:0)};
  const turn=({row,col}:Cell):Cell=>hex?{row:row+col,col:0-row}:{row:col,col:0-row};
  const seen=[group.to];
  let next=range;
  function apply(transform:(p:Cell)=>Cell){
    const to=transform(group.to);
    if(seen.some(p=>sameCell(p,to))||!rangePoint(range,to,hex,jumpOnly).active)return;
    const cells=group.cells.map(c=>({...c,...transform(c)}));
    if(cells.some(c=>Math.abs(c.row)>23||Math.abs(c.col)>23))return;
    seen.push(to);
    next=setGroup(next,{...group,to,cells});
  }
  if(mode==='vertical'||mode==='horizontal')apply(mirror);
  else {
    for(let i=0;i<(hex?6:4);i++){
      const rotate=(p:Cell)=>{
        for(let k=0;k<i;k++)p=turn(p);
        return p;
      };
      apply(rotate);
      if(mode==='all')apply(c=>rotate(mirror(c)));
    }
  }
  return {next,count:seen.length-1};
}
