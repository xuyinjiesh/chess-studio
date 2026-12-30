import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEMPLATES } from './templates';
import { asVisual } from './visual';
import { applyTemplate, makeTemplate, readTemplates, saveTemplate, writeTemplates } from './piece-templates';

const chess=()=>asVisual(structuredClone(TEMPLATES[0]));
const xiangqi=()=>asVisual(structuredClone(TEMPLATES[5]));

describe('local piece templates',()=>{
  afterEach(()=>vi.unstubAllGlobals());

  it('stores only rule data and applies moves without overwriting appearance or triggers',()=>{
    const from=xiangqi(), to=chess();
    from.rules.visual!.pieces.c.events.push({when:'capture',effect:'again'});
    const before=structuredClone(to),template=makeTemplate(from,'c','movement');
    expect(template.rule.events).toEqual([]);
    expect(from.rules.visual!.pieces.c.events).toHaveLength(1);
    expect(JSON.stringify(template)).not.toContain('onMove');
    const next=applyTemplate(to,template,'p');
    expect(next.pieceTypes).toEqual(to.pieceTypes);
    expect(next.rules.visual!.pieces.p.capture.path).toEqual({op:'eq',count:1});
    expect(next.rules.visual!.pieces.p.events).toEqual(to.rules.visual!.pieces.p.events);
    expect(next.rules.visual!.pieces.p.doubleStep).toBe(false);
    expect(to).toEqual(before);
    expect(()=>applyTemplate(to,template)).toThrow(/已有棋子/);
  });

  it('imports a new piece, remapping self references, named types and named regions',()=>{
    const from=chess(), to=chess();
    const region={name:'城堡',id:'old',cells:[],tag:'',color:'#112233'};
    from.regions=[region];
    to.regions=[{...region,id:'castle'}];
    const rule=from.rules.visual!.pieces.p;
    rule.events=[{when:'enter',region:'old',effect:'promote',type:'q'}];
    rule.capture.path={op:'eq',count:1,type:'p'};
    rule.move.conditions=[{to:{row:-1,col:0},cells:[{row:0,col:1,kind:'notType',type:'q'}]}];
    const template=makeTemplate(from,'p','piece');
    const queen=to.pieceTypes.find(t=>t.id==='q')!;
    queen.id='q2';
    to.pieces.forEach(p=>{if(p.type==='q')p.type='q2';});
    const next=applyTemplate(asVisual(to),template);
    const added=next.pieceTypes.at(-1)!;
    expect(added.id).not.toBe('p');
    expect(added.name).toBe('兵');
    expect(next.pieceTypes).toHaveLength(to.pieceTypes.length+1);
    const applied=next.rules.visual!.pieces[added.id];
    expect(applied.events).toEqual([{when:'enter',region:'castle',effect:'promote',type:'q2'}]);
    expect(applied.move.conditions?.[0].cells[0].type).toBe('q2');
    expect(applied.capture.path?.type).toBe(added.id);
    expect(template.rule.capture.path?.type).toBe('p');
  });

  it('keeps the original side labels when importing a different piece style',()=>{
    const from=xiangqi(),to=chess();
    const next=applyTemplate(to,makeTemplate(from,'c','piece'));
    expect(next.ui.sideLabels).toEqual({white:'白方',black:'黑方'});
    expect(next.rules.visual!.pieces.c.capture.path).toEqual({op:'eq',count:1});
    expect(to.ui.sideLabels).toBeUndefined();
  });

  it('rejects ambiguous or missing references, scripts and incompatible geometry',()=>{
    const from=chess(),to=xiangqi();
    const template=makeTemplate(from,'p','piece');
    expect(()=>applyTemplate(to,template)).toThrow(/后/);
    to.pieceTypes.push({id:'first',name:'后',symbol:'后',shape:'token'},{id:'second',name:'后',symbol:'后',shape:'token'});
    expect(()=>applyTemplate(to,template)).toThrow(/多个同名/);
    expect(()=>makeTemplate(TEMPLATES[4],'token','piece')).toThrow(/可视化/);
    from.board.pattern='hex';
    expect(()=>applyTemplate(from,template,'n')).toThrow(/六边形/);
  });

  it('persists, deduplicates, renames and deletes templates, reporting blocked storage',()=>{
    let data='';
    vi.stubGlobal('localStorage',{getItem:()=>data,setItem:(_key:string,v:string)=>{data=v;}});
    expect(saveTemplate(makeTemplate(chess(),'n','piece'))).toBe(true);
    expect(saveTemplate(makeTemplate(chess(),'n','piece'))).toBe(false);
    const items=readTemplates();
    expect(items).toHaveLength(1);
    items[0].name='我的马';
    writeTemplates(items);
    expect(readTemplates()[0].name).toBe('我的马');
    writeTemplates([]);
    expect(readTemplates()).toEqual([]);
    data='{';
    expect(readTemplates()).toEqual([]);
    vi.stubGlobal('localStorage',undefined);
    expect(()=>writeTemplates([])).toThrow(/浏览器存储/);
  });
});
