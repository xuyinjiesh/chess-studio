import {describe,expect,it} from 'vitest';
import {validateProject} from './model';
import {TEMPLATES} from './templates';
import {asVisual,movementTemplate} from './visual';

const xiangqi = TEMPLATES.find(p=>p.rules.engine==='xiangqi')!;
const leg = {row:-1,col:0,kind:'empty'} as const;
const landing = {to:{row:-2,col:1},cells:[leg]};

describe('editable movement templates',()=>{
  it('copies Xiangqi defaults and keeps a customized rule after reopening',()=>{
    const p = asVisual(xiangqi);
    const rules = p.rules.visual!.pieces;
    expect(rules.n.move.conditions).toHaveLength(8);
    expect(rules.n.move.conditions).toContainEqual(landing);
    expect(rules.b.move.conditions).toHaveLength(4);
    expect(rules.b.move.homeHalf).toBe(true);
    expect(rules.c.mode).toBe('separate');
    expect(rules.c.move).toEqual(movementTemplate('rook').move);
    expect(rules.c.capture.path).toEqual({op:'eq',count:1});
    rules.c.capture.path = {op:'min',count:2,side:'enemy',type:'p'};
    rules.n.move.conditions = [{...landing,any:true,cells:[leg,{row:-1,col:1,kind:'type',type:'p'}]}];
    expect(rules.n.capture.conditions).toHaveLength(8);
    expect(movementTemplate('horse').move.conditions).toHaveLength(8);
    expect(asVisual(validateProject(JSON.parse(JSON.stringify(p))))).toEqual(p);
  });

  it('keeps legacy jump rules and drops references to deleted piece types without mutating history',()=>{
    const p = asVisual(xiangqi);
    const rules = p.rules.visual!.pieces;
    rules.n.move = {...movementTemplate('knight').move,blockHorseLeg:true};
    rules.c.capture.path = {op:'eq',count:1,type:'p',side:'friend'};
    rules.c.move.conditions = [
      {...landing,cells:[leg,{row:0,col:-1,kind:'notType',type:'p'}]},
      {to:{row:3,col:0},cells:[{row:1,col:0,kind:'type',type:'p'}]},
    ];
    const clean = asVisual({...p,pieceTypes:p.pieceTypes.filter(t=>t.id!=='p'),pieces:p.pieces.filter(t=>t.type!=='p')});
    const saved = validateProject(clean).rules.visual!.pieces;
    expect(saved.c.capture.path).toEqual({op:'eq',count:1,side:'friend'});
    expect(saved.c.move.conditions).toEqual([landing]);
    expect(saved.n.move).toEqual(rules.n.move);
    expect(rules.c.capture.path.type).toBe('p');
    expect(rules.c.move.conditions).toHaveLength(2);
  });

  it('rejects malformed path and landing checks at import time',()=>{
    const p = asVisual(xiangqi);
    const range = p.rules.visual!.pieces.c.capture;
    const check = (patch:object)=>{
      p.rules.visual!.pieces.c.capture = {...range,...patch};
      expect(()=>validateProject(p)).toThrow();
    };
    for (const patch of [{count:-1},{count:23},{count:0.5},{op:'any'},{side:'white'},{type:'missing'}])
      check({path:{...range.path,...patch}});
    check({homeHalf:'yes'});
    for (const patch of [{any:1},{to:{row:0,col:0}},{cells:[]},{cells:[leg,leg]}])
      check({conditions:[{...landing,...patch}]});
    for (const patch of [{row:24},{col:1.1},landing.to,{kind:'unknown'},{kind:'type'},{kind:'notType',type:'missing'}])
      check({conditions:[{...landing,cells:[{...leg,...patch}]}]});
    check({conditions:[landing,landing]});
    const cells = Array.from({length:64},(_,i)=>({...leg,row:1+i%8,col:Math.floor(i/8)}));
    check({conditions:Array.from({length:9},(_,i)=>({to:{row:-1,col:i},cells}))});
  });
});
