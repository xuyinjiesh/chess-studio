import { describe, expect, it } from 'vitest';
import { editorPreview } from './editor-preview';
import { TEMPLATES } from './templates';
import { asVisual } from './visual';

describe('editor board preview', () => {
  it('matches the classic and visual cannon on both sides, even in a partial setup', () => {
    const project = structuredClone(TEMPLATES.find(t => t.rules.engine==='xiangqi')!);
    for (const side of ['white','black'] as const) {
      const cannon = project.pieces.find(p => p.side===side && p.type==='c' && p.col===1)!;
      const far = side==='white'?0:9, screen = side==='white'?2:7;
      const positions = [project,asVisual(project),{...project,pieces:project.pieces.filter(p=>p.type!=='k')}];
      for (const position of positions) {
        const preview = editorPreview(position,cannon);
        expect(preview.filter(c=>c.preview==='capture')).toEqual([{row:far,col:1,preview:'capture'}]);
        expect(preview.some(c=>c.row===screen && c.col===1)).toBe(false);
        expect(preview).toContainEqual({row:cannon.row,col:2,preview:'move'});
      }
    }
  });

  it('uses the victim to mark a jump capture on an empty landing', () => {
    const project = asVisual(TEMPLATES[0]);
    const jumping = {...project.pieces[0],side:'white' as const,type:'r',row:4,col:3};
    project.pieces = [jumping,{...project.pieces[1],side:'black',row:3,col:3}];
    project.rules.visual!.pieces.r.mode = 'jump';
    const preview = editorPreview(project,jumping);
    expect(preview.filter(c=>c.row===2 && c.col===3)).toEqual([{row:2,col:3,preview:'capture'}]);
    expect(preview.some(c=>c.row===3 && c.col===3)).toBe(false);
  });

  it('excludes moves that expose a classic king', () => {
    const project = structuredClone(TEMPLATES[0]);
    const rook = {...project.pieces[0],type:'r',side:'white' as const,row:6,col:4};
    project.pieces = [rook,
      {...rook,id:'w',type:'k',row:7},
      {...rook,id:'b',side:'black',type:'k',row:0,col:0},
      {...rook,id:'pin',side:'black',row:0},
    ];
    const preview = editorPreview(project,rook);
    expect(preview).toContainEqual({row:0,col:4,preview:'capture'});
    expect(preview.every(c=>c.col===4)).toBe(true);
  });
});

it('describes blocked targets without changing any legal destinations',()=>{
  const classic=TEMPLATES.find(t=>t.rules.engine==='xiangqi')!;
  for(const p of [structuredClone(classic),asVisual(structuredClone(classic))]){
    const horse=p.pieces.find(pc=>pc.type==='n'&&pc.side==='white'&&pc.col===1)!;
    const soldier=p.pieces.find(pc=>pc.type==='p'&&pc.side==='white')!;
    soldier.row=8;soldier.col=1;
    const blocked=new Map<number,string>();
    expect(editorPreview(p,horse,blocked)).toEqual(editorPreview(p,horse));
    expect(blocked.get(7*9)).toBe('b2 须为空');
    const cannon=p.pieces.find(pc=>pc.type==='c'&&pc.side==='white'&&pc.col===1)!;
    blocked.clear();
    expect(editorPreview(p,cannon,blocked)).toEqual(editorPreview(p,cannon));
    expect(blocked.get(2*9+1)).toContain('沿途须恰好1枚棋子');
    expect(blocked.has(1)).toBe(false);
  }
});
