import type {Cell, Side} from './model.ts';

export const fonts={kai:'KaiTi, STKaiti, serif',serif:'SimSun, serif',sans:'system-ui, sans-serif'};
export const facePaths={
  round:'M50 3a47 47 0 1 1 0 94a47 47 0 1 1 0 -94',
  shogi:'M50 3L87 16L96 96H4L13 16Z',
  square:'M15 4H85Q96 4 96 15V85Q96 96 85 96H15Q4 96 4 85V15Q4 4 15 4Z',
  hex:'M50 3L94 26V74L50 97L6 74V26Z',
  plain:''
};
export type Face = {fill:string; ink:string; edge:string; image?:string};
export type Costume = Record<Side,Face> & {
  cut:'round'|'square'|'shogi'|'hex'|'plain';
  font:'serif'|'sans'|'kai';
  scale:number;
};
export const basicCostume:Costume = {
  cut:'round', font:'kai', scale:88,
  white:{fill:'#fff2d1',ink:'#ac372b',edge:'#ae743b'},
  black:{fill:'#253938',ink:'#fff4dc',edge:'#162624'},
};
export type Drawing = {
  background?:string; opacity:number;
  lines:{a:Cell;b:Cell;color:string;width:number;dashed:boolean}[];
  labels:{at:Cell;text:string;color:string;size:number}[];
  fills:{at:Cell;color:string;opacity:number}[];
};
export const blankDrawing:Drawing={opacity:45,lines:[],labels:[],fills:[]};
function check(ok:unknown):asserts ok {
  if(!ok)throw new Error('棋盘绘制或棋子外观数据无效。');
}
function record(v:unknown):asserts v is Record<string,unknown> {
  check(v&&typeof v==='object'&&!Array.isArray(v));
}
function tint(v:unknown){
  check(typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v));
  return v;
}
function number(v:unknown,min:number,max:number){
  check(typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max);
  return v;
}
function raster(v:unknown,max:number){
  check(typeof v==='string'&&v.length<=max&&/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(v));
  return v;
}
export function costume(v:unknown):Costume{
  record(v);
  function face(f:unknown):Face{
    record(f);
    return {fill:tint(f.fill),ink:tint(f.ink),edge:tint(f.edge),...(f.image===undefined?{}:{image:raster(f.image,24000)})};
  }
  const {cut,font}=v;
  check(cut==='round'||cut==='square'||cut==='shogi'||cut==='hex'||cut==='plain');
  check(font==='serif'||font==='sans'||font==='kai');
  return {cut,font,scale:number(v.scale,55,100),white:face(v.white),black:face(v.black)};
}
export function drawing(v:unknown,valid:(c:unknown)=>boolean):Drawing{
  record(v);
  function cell(c:unknown){
    check(valid(c));
    const {row,col}=c as Cell;
    return {row,col};
  }
  const {lines,labels,fills}=v;
  check(Array.isArray(lines)&&lines.length<=576&&Array.isArray(labels)&&labels.length<=576&&Array.isArray(fills)&&fills.length<=576);
  return {
    ...(v.background===undefined?{}:{background:raster(v.background,120000)}),opacity:number(v.opacity,5,100),
    lines:lines.map(l=>{
      record(l);check(typeof l.dashed==='boolean');
      return {a:cell(l.a),b:cell(l.b),color:tint(l.color),width:number(l.width,1,12),dashed:l.dashed};
    }),
    labels:labels.map(l=>{
      record(l);check(typeof l.text==='string'&&l.text.length<=16);
      return {at:cell(l.at),text:l.text,color:tint(l.color),size:number(l.size,16,90)};
    }),
    fills:fills.map(f=>{record(f);return {at:cell(f.at),color:tint(f.color),opacity:number(f.opacity,5,100)};}),
  };
}
export function cropDrawing(d:Drawing,active:(c:Cell)=>boolean):Drawing{
  return {...d,lines:d.lines.filter(l=>active(l.a)&&active(l.b)),labels:d.labels.filter(l=>active(l.at)),fills:d.fills.filter(f=>active(f.at))};
}
