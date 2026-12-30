import {describe,expect,it} from 'vitest';
import {asVisual,visualHints} from './visual';
import {adjacentPreset,horsePreset,rangePoint,setStepLimit,togglePoint,toggleUnlimited} from './range-map';
import {TEMPLATES} from './templates';
import {validateProject} from './model';
import {initialState} from './engine';
import {customAdapter} from './bot-custom';

const axes=[0,2,4,6];
const empty={dirs:[],distance:1,jump:false,offsets:[]};
const up={row:-1,col:0};
const far={row:-2,col:0};
const leap={row:-2,col:-1};

describe('combined destination map',()=>{
  it('reads legacy unlimited ranges, and restores existing finite rays and leaps after unchecking',()=>{
    const rook=asVisual(TEMPLATES[0]).rules.visual!.pieces.r.move;
    expect(rangePoint(rook,far,false)).toMatchObject({active:true,limit:24});
    expect(toggleUnlimited(rook,axes,false)).toEqual(empty);
    const start={...empty,dirs:[1,2],distance:2,offsets:[leap]};
    const mixed=toggleUnlimited(start,axes,false);
    expect(rangePoint(mixed,leap,false).active).toBe(true);
    expect(rangePoint(mixed,far,false).limit).toBe(24);
    expect(rangePoint(mixed,{row:-1,col:1},false).limit).toBe(2);
    expect(toggleUnlimited(mixed,axes,false)).toEqual(start);
    expect(rangePoint(setStepLimit(start,23,false),up,false).limit).toBe(23);
  });

  it('removes a single destination without turning subsequent steps into jumps',async()=>{
    const project=asVisual(TEMPLATES[4]);
    const piece={...project.pieces[0],row:4,col:3};
    project.pieces=[piece,{...project.pieces[1],row:0,col:7}];
    const rule=project.rules.visual!.pieces.token;
    rule.move=togglePoint(toggleUnlimited({...empty,dirs:[1],offsets:[leap]},axes,false),up,false);
    expect(rangePoint(rule.move,up,false).active).toBe(false);
    expect(rangePoint(rule.move,far,false).active).toBe(true);
    const saved=validateProject(JSON.parse(JSON.stringify(project)));
    const to={row:2,col:3};
    expect(visualHints(saved,piece,'legal')).toContainEqual(to);
    expect(visualHints(saved,piece,'legal')).not.toContainEqual({row:3,col:3});
    const played=await customAdapter(saved).play(initialState(saved),{from:{row:4,col:3},to});
    expect(played.pieces[0]).toMatchObject(to);
    saved.pieces.push({...piece,id:'block',row:3});
    expect(visualHints(saved,piece,'legal')).not.toContainEqual(to);
    expect(visualHints(saved,piece,'legal')).toContainEqual({row:2,col:2});
  });

  it('uses axial coordinates on hexes and represents only the landing square for jump captures',()=>{
    const range=toggleUnlimited({...empty,dirs:[0]},[1,4],true);
    expect(rangePoint(range,{row:-3,col:3},true).limit).toBe(24);
    expect(rangePoint(range,{row:-3,col:0},true).active).toBe(false);
    expect(rangePoint(range,{row:0,col:1},true,true).active).toBe(false);
    expect(rangePoint(range,{row:0,col:2},true,true).active).toBe(true);
    const p=asVisual(TEMPLATES[4]);
    p.rules.visual!.pieces.token.move=range;
    expect(asVisual(p,'hex').rules.visual!.pieces.token.move.unlimited).toEqual([1,5]);
  });
});

it('combines and removes one-step and horse groups without replacing rays or custom jumps',()=>{
  const base=toggleUnlimited({...empty,offsets:[{row:3,col:1}],blockHorseLeg:true},axes,false);
  const mixed=horsePreset(adjacentPreset(base,false).next).next;
  expect(horsePreset(mixed).checked).toBe(true);
  expect(adjacentPreset(mixed,false).checked).toBe(true);
  expect(horsePreset(adjacentPreset(mixed,false).next).next).toEqual(base);
  const extended=setStepLimit(mixed,3,false);
  const allRays=toggleUnlimited(extended,[1,3,5,7],false);
  expect(adjacentPreset(adjacentPreset(allRays,false).next,false).checked).toBe(false);
  const withoutAdjacent=adjacentPreset(extended,false).next;
  expect(rangePoint(withoutAdjacent,{row:1,col:1},false).active).toBe(false);
  expect(rangePoint(withoutAdjacent,{row:2,col:2},false).active).toBe(true);
  expect(adjacentPreset(withoutAdjacent,false).next).toEqual(extended);
});
