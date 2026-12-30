import {describe, expect, it} from 'vitest';
import {movementTemplate} from './visual';
import {copySymmetric, editableRange, groupAt, midpointPreset, pathConflict, setGroup, toggleCondition} from './range-conditions';
import {togglePoint, toggleUnlimited, setStepLimit} from './range-map';
import type {LandingCondition, RangeRule} from './visual-schema';

const leg={row:-1,col:0,kind:'empty'} as const;
const to={row:-2,col:1};
const rule:LandingCondition={to,cells:[leg]};

describe('painting conditions on the destination map',()=>{
  it('replaces one test per cell and removes the group when the last cell is cleared',()=>{
    const knight=movementTemplate('knight').move;
    const first=toggleCondition(knight,to,leg);
    const support={...leg,kind:'type',type:'p'} as const;
    const second=toggleCondition(first,to,support);
    expect(groupAt(first,to)).toEqual(rule);
    expect(groupAt(second,to)?.cells).toEqual([support]);
    expect(toggleCondition(second,to,support)).toEqual(knight);
  });

  it('rotates both the destination and its test without adding new destinations',()=>{
    const knight=movementTemplate('knight').move;
    const source=setGroup(knight,rule);
    const {next,count}=copySymmetric(source,rule,'all',false);
    expect(count).toBe(7);
    expect(midpointPreset(next,'horse').checked).toBe(true);
    expect(midpointPreset(next,'horse').next).toEqual(knight);
    const partial=togglePoint(source,{row:2,col:-1},false);
    expect(copySymmetric(partial,rule,'all',false).count).toBe(6);
    expect(copySymmetric(partial,rule,'rotate',false).count).toBe(2);
    expect(copySymmetric(partial,rule,'horizontal',false).next.conditions)
      .toContainEqual({...rule,to:{row:-2,col:-1}});
    expect(next.conditions).toHaveLength(8);
    expect(source.conditions).toEqual([rule]);
  });

  it('preserves tested piece types and any-match when mirrored on a hex board',()=>{
    const group:LandingCondition={to:{row:-2,col:2},any:true,
      cells:[{row:-1,col:1,kind:'type',type:'n'},leg]};
    const hex={...movementTemplate('rook').move,dirs:[0,1,2,3,4,5]};
    const {next,count}=copySymmetric(setGroup(hex,group),group,'horizontal',true);
    expect(count).toBe(1);
    expect(groupAt(next,{row:-2,col:0})).toEqual({to:{row:-2,col:0},any:true,
      cells:[{...leg,kind:'type',type:'n'},{row:-1,col:1,kind:'empty'}]});
    expect(copySymmetric(next,group,'rotate',true).count).toBe(5);
  });

  it('expands legacy horse blocking without mutating a saved range',()=>{
    const knight={...movementTemplate('knight').move,blockHorseLeg:true};
    const next=editableRange(knight,false);
    expect(next.blockHorseLeg).toBeUndefined();
    expect(groupAt(next,to)).toEqual(rule);
    expect(knight.conditions).toBeUndefined();
    expect(editableRange(knight,true)).toBe(knight);
  });

  it('keeps paths, tests and territory when changing a finite or infinite ray',()=>{
    const source:RangeRule={...movementTemplate('cannon').capture,conditions:[rule],homeHalf:true};
    const changed=setStepLimit(toggleUnlimited(togglePoint(source,to,false),[1,3,5,7],false),3,false);
    expect(changed).toMatchObject({path:source.path,conditions:[rule],homeHalf:true});
    const blocked:LandingCondition={to:{row:-2,col:0},cells:[leg]};
    expect(pathConflict(changed,blocked,false)).toBe(true);
    expect(pathConflict(changed,rule,false)).toBe(false);
    const occupied:LandingCondition={to:blocked.to,cells:[{...leg,kind:'occupied'}]};
    expect(pathConflict(changed,occupied,false)).toBe(false);
    expect(pathConflict(movementTemplate('rook').move,occupied,false)).toBe(true);
  });
});
