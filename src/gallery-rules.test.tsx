import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { GalleryRules } from './GalleryRules';
import { TEMPLATES } from './templates';
import { asVisual } from './visual';
import { scriptNote } from './gallery-rules-guide';
import { type GalleryEntry } from './gallery-format';

const entry:GalleryEntry={id:'mini-eternal',title:'迷你永恒棋',summary:'速查',author:'创作者',revision:1,publishedAt:'2026-12-30',instructions:'先布阵，再走棋。',tags:[]};
describe('gallery rules',()=>{
  it('shows opening instructions until a piece is selected',()=>{
    const project=asVisual(TEMPLATES[5]);
    const html=renderToStaticMarkup(<GalleryRules project={project} entry={entry}/>);
    expect(html).toContain('先布阵，再走棋。');
    expect(html).not.toContain('落点图');
  });
  it('presents the real movement and capture patterns including screens and offset conditions',()=>{
    const project=asVisual(TEMPLATES[5]);
    const inspect=(type:string)=>renderToStaticMarkup(<GalleryRules project={project} entry={entry} selected={project.pieces.find(t=>t.type===type)}/>);
    const cannon=inspect('c');
    expect(cannon).toContain('移动范围落点图');
    expect(cannon).toContain('吃子范围落点图');
    expect(cannon).toContain('沿途恰好隔 1 枚棋子');
    expect(cannon).toContain('收藏走法');
    expect(inspect('n')).toContain('马腿须为空');
    expect(inspect('b')).toContain('象眼须为空');
  });
  it('uses versioned notes without running scripts or inventing movement maps',()=>{
    const project=structuredClone(TEMPLATES[4]);
    project.pieces=[{id:'a',side:'white',type:'token',col:1,row:1}];
    project.rules.code='throw Error("preview must not execute any code")';
    const html=renderToStaticMarkup(<GalleryRules project={project} entry={entry} selected={project.pieces[0]}/>);
    expect(html).not.toContain('落点图');
    expect(html).not.toContain('收藏走法');
    expect(scriptNote(entry,'cannon','炮')).toContain('隔一枚');
    expect(scriptNote({...entry,revision:2},'cannon','炮')).toBe(entry.summary);
  });
});
