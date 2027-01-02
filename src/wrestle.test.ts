import {expect,it} from 'vitest';
import original from '../scripts/rules/wrestle.js?raw';
import {readFileSync} from 'node:fs';
import {visualWrestleCopy} from './wrestle';
import {asVisual,visualHints} from './visual';
import {createBoardTopology} from './board-geometry';
import {initialState} from './engine';
import {validateProject,type Move,type GameState,type Side,type RuleResult} from './model';

const source=validateProject(JSON.parse(readFileSync(new URL('../public/gallery/wrestle-chess/v1/project.json',import.meta.url),'utf8')));
const project=validateProject(JSON.parse(JSON.stringify(asVisual(visualWrestleCopy(source)))));
const api=(code:string)=>new Function('boardTopology',code+'\nreturn {onMove,getLegalMoves}')(createBoardTopology(project.board));
const game=api(project.rules.code), legacy=api(original);
const cell=(i:number)=>({row:Math.floor(i/3),col:i%3});
const move=(a:number,b:number)=>({from:cell(a),to:cell(b)});
const piece=(type:string,n:number,side:Side='white')=>({type,id:'p'+n,side,...cell(n)});
const play=(s:GameState,m:Move,p=project):RuleResult=>game.onMove(structuredClone(s),m,p);
const encode=(m:Move)=>JSON.stringify([m.from?.row,m.from?.col,m.to.row,m.to.col,m.from?'move':
  m.action?.startsWith('place-')?m.action.slice(6):project.pieceTypes[Number(m.action?.split('-')[2])].id]);
const position=(s:GameState)=>s.pieces.map(p=>[p.side,p.type,p.row,p.col].join(':')).sort();

it('compares all legal actions, stock, captures and outcomes with the published script over seeded games',()=>{
  let seed=42;
  for(let i=0;i<20;i++){
    let s=initialState(project),old={...s,data:{}};
    for(let j=0;j<40&&!s.winner;j++){
      const moves:Move[]=game.getLegalMoves(s,project),other:Move[]=legacy.getLegalMoves(old,project);
      expect(moves.map(encode).sort()).toEqual(other.map(encode).sort());
      if(!j)expect(moves.length).toBe(56);
      if(!moves.length)break;
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const m=moves[seed%moves.length],n=other.find(v=>encode(v)===encode(m))!;
      const a=play(s,m),b=legacy.onMove(old,n,project);
      expect(a.valid).toBe(true);
      expect(b.valid).toBe(true);
      s={...s,...a,history:[...s.history,{...m,side:s.turn,text:''}]} as GameState;
      old={...old,...b,history:s.history};
      expect(position(s)).toEqual(position(old));
      expect(s.turn).toBe(old.turn);
      expect(s.winner).toBe(old.winner);
      expect((s.data.visual as {hands:unknown}).hands).toEqual(b.data.reserves);
    }
  }
});

it('resolves both victims, including a king on the path, and respects the friendly screen switch',()=>{
  const p=structuredClone(project),s=initialState(p);
  s.pieces=[piece('elephant',0),piece('king',4,'black'),piece('rook',8,'black')];
  const a=play(s,move(0,8));
  expect(a.winner).toBe('white');
  expect(a.pieces).toEqual([{...piece('elephant',0),...cell(8)}]);
  s.pieces.pop();
  expect(play(s,move(0,8)).winner).toBe('white');
  s.pieces[1].side='white';
  s.pieces.push(piece('pawn',8,'black'));
  expect(play(s,move(0,8)).pieces).toHaveLength(2);
  p.rules.visual!.pieces.elephant.pierce={path:true,end:true,empty:true,friend:false};
  expect(play(s,move(0,8),p).valid).toBe(false);
});

it('shows the horse leg condition in editor previews for either side',()=>{
  for(const side of ['white','black'] as const){
    const p=structuredClone(project),horse=piece('horse',0,side);
    p.pieces=[horse,piece('pawn',3,side)];
    expect(visualHints(p,horse).some(c=>c.row===2&&c.col===1)).toBe(true);
    p.pieces[1].side=side==='white'?'black':'white';
    expect(visualHints(p,horse).some(c=>c.row===2&&c.col===1)).toBe(false);
  }
});

it('counts specified pieces inside an area and gates only the selected action and type',()=>{
  const p=structuredClone(project),s=initialState(p);
  p.rules.visual!.match!.limits=[{measure:'enemy',countType:'pawn',countRegion:'center',op:'eq',value:1,type:'rook',action:'move'}];
  s.pieces=[piece('rook',1),piece('pawn',4,'black')];
  expect(play(s,move(1,0),p).valid).toBe(false);
  expect(play(s,move(1,4),p).valid).toBe(true);
  s.pieces[1].type='horse';
  expect(play(s,move(1,0),p).valid).toBe(true);
  p.regions=[];
  expect(asVisual(p).rules.visual!.match!.limits).toEqual([]);
});
