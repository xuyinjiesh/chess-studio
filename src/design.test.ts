import {it,expect,vi} from 'vitest';
import {basicCostume,blankDrawing,cropDrawing} from './design';
import {TEMPLATES} from './templates';
import {validateProject} from './model';
import {galleryCover} from './gallery-cover';
import {generateProject} from './ai';

const position={row:1,col:2},color='#663322';
const drawing={...blankDrawing,lines:[{a:position,b:{row:3,col:4},color,width:4,dashed:true}],
  labels:[{at:position,text:'<棋&>',color,size:38}],fills:[{at:position,color,opacity:50}]};
function sample(){
  const p=structuredClone(TEMPLATES[0]);
  p.board.drawing=structuredClone(drawing);
  p.pieceTypes[0].costume=structuredClone(basicCostume);
  return p;
}
it('round trips custom designs and escapes text on portable covers',()=>{
  const p=validateProject(JSON.parse(JSON.stringify(sample())));
  expect(p.board.drawing).toEqual(drawing);
  expect(p.pieceTypes[0].costume).toEqual(basicCostume);
  const cover=galleryCover(p);
  expect(cover).toContain('&lt;棋&amp;&gt;');
  expect(cover).toContain('stroke-dasharray="14 12"');
  expect(cover).toContain(basicCostume.black.edge);
});
it('rejects external images, SVG, malformed coordinates and non-color paint',()=>{
  const p=sample();
  for(const url of ['https://example.org/asset','data:image/svg+xml;base64,AA==']){
    p.board.drawing!.background=url;
    expect(()=>validateProject(p)).toThrow();
  }
  delete p.board.drawing!.background;
  p.board.drawing!.lines[0].a={row:22,col:0};
  expect(()=>validateProject(p)).toThrow();
  p.board.drawing=blankDrawing;
  p.pieceTypes[0].costume!.black.edge='url(bad)';
  expect(()=>validateProject(p)).toThrow();
});
it('clips paint and attached line endpoints on resize',()=>{
  const small=cropDrawing(drawing,c=>c.col<3);
  expect(small.lines).toEqual([]);
  expect(small.labels).toEqual(drawing.labels);
  expect(cropDrawing(small,()=>false)).toEqual(blankDrawing);
});
it('keeps local images out of AI prompts and restores them after generation',async()=>{
  const p=sample();
  p.board.drawing!.background='data:image/png;base64,AA==';
  const mock=vi.fn().mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(TEMPLATES[0])}}]})));
  vi.stubGlobal('fetch',mock);
  try{
    const next=await generateProject('保留外观',p,{endpoint:'https://example.com/v1',model:'test',key:'test'},new AbortController().signal);
    expect(mock.mock.calls[0][1].body).not.toContain('data:image');
    expect(next.board.drawing).toEqual(p.board.drawing);
    expect(next.pieceTypes[0].costume).toEqual(basicCostume);
  }finally{vi.unstubAllGlobals();}
});
