import {editorPreview} from './editor-preview';
import {expect,it} from 'vitest';
import original from '../scripts/rules/intransitive.js?raw';
import {readFileSync} from 'node:fs';
import {visualIntransitiveCopy} from './intransitive';
import {asVisual} from './visual';
import {createBoardTopology} from './board-geometry';
import {initialState} from './engine';
import {validateProject,type Move,type GameState,type Side,type RuleResult} from './model';

const source=validateProject(JSON.parse(readFileSync(new URL('../public/gallery/intransitive/v1/project.json',import.meta.url),'utf8')));
const project=validateProject(JSON.parse(JSON.stringify(asVisual(visualIntransitiveCopy(source)))));
const api=(code:string)=>new Function('boardTopology',code+'\nreturn {onMove,getLegalMoves,getGameView}')(createBoardTopology(project.board));
const game=api(project.rules.code), legacy=api(original);
const cell=(i:number)=>({row:Math.floor(i/9),col:i%9});
const move=(a:number,b:number)=>({from:cell(a),to:cell(b)});
const piece=(type:string,n:number,side:Side='white')=>({type,id:'p'+n,side,...cell(n)});
const play=(s:GameState,m:Move,p=project):RuleResult=>game.onMove(structuredClone(s),m,p);

const encode=(m:Move)=>[m.from?.row,m.from?.col,m.to.row,m.to.col].join(',');
const position=(s:GameState)=>s.pieces.map(p=>[p.id,p.side,p.type,p.row,p.col].join(':')).sort();
it('matches the published game on every turn, including captures, counters and terminal results',()=>{
  let seed=893;
  for(let i=0;i<6;i++){
    let s=initialState(project),old={...s,data:{}};
    for(let j=0;j<90&&!s.winner;j++){
      const moves:Move[]=game.getLegalMoves(s,project),other:Move[]=legacy.getLegalMoves(old,source);
      expect(moves.map(encode).sort()).toEqual(other.map(encode).sort());
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const m=other[seed%Math.min(other.length,i+2)];
      const a=play(s,m),b=legacy.onMove(old,m,source);
      expect(a.valid).toBe(true);
      s={...s,...a,history:[...s.history,{...m,side:s.turn,text:''}]} as GameState;
      old={...old,...b,history:s.history};
      expect(position(s)).toEqual(position(old));
      expect(s.turn).toBe(old.turn);
      expect(s.winner).toBe(old.winner);
      expect((s.data.visual as {quiet:number}).quiet).toBe(b.data.quietPlies);
    }
  }
});

it('uses the acting side for bases and prioritizes a winning move on ply 200',()=>{
  for(const side of ['white','black'] as const){
    const s=initialState(project);
    s.turn=side;
    const goal=side==='white'?8:72;
    const enemy=side==='white'?'black':'white';
    s.pieces=[piece('rock',goal===8?16:64,side),piece('paper',40,enemy)];
    (s.data.visual as {quiet:number}).quiet=199;
    expect(play(s,move(goal===8?16:64,goal)).winner).toBe(side);
    s.pieces[0]=piece('rock',goal===8?64:16,side);
    expect(play(s,move(goal===8?64:16,80-goal)).winner).toBe('draw');
  }
});

it('distinguishes elimination, stalemate and capture resets',()=>{
  const s=initialState(project);
  s.pieces=[piece('rock',20),piece('scissors',10,'black')];
  expect(play(s,move(20,10)).winner).toBe('white');
  s.pieces.push(piece('rock',0,'black'),piece('rock',1),piece('rock',9));
  expect(play(s,move(20,10))).toMatchObject({winner:'white',data:{visual:{reason:'无合法行动'}}});
  s.pieces.pop();
  (s.data.visual as {quiet:number}).quiet=199;
  expect(play(s,move(20,10))).toMatchObject({winner:null,data:{visual:{quiet:0}}});
});

it('filters capture previews and supports exclusion, neutral regions and deleting referenced types',()=>{
  const p=structuredClone(project);
  p.pieces=[piece('rock',40),piece('paper',41,'black'),piece('scissors',39,'black'),piece('rock',49,'black')];
  const blocked=new Map<number,string>();
  const hints=editorPreview(p,p.pieces[0],blocked);
  expect(hints.filter(c=>c.preview==='capture')).toEqual([{row:4,col:3,preview:'capture'}]);
  expect(blocked.get(41)).toBe('石头不能吃布');
  expect(blocked.get(49)).toBe('石头不能吃石头');
  const r=p.rules.visual!.pieces.rock;
  r.targets={mode:'except',types:['scissors']};
  r.events=[{when:'enter',ownership:'neutral',effect:'win'}];
  p.regions.push({id:'goal',name:'终点',color:'#123456',tag:'goal',cells:[cell(41)]});
  const s=initialState(p);
  expect(play(s,move(40,39),p).valid).toBe(false);
  expect(play(s,move(40,41),p).winner).toBe('white');
  p.pieceTypes=p.pieceTypes.filter(t=>t.id!=='scissors');
  p.pieces=p.pieces.filter(t=>t.type!=='scissors');
  delete p.rules.visual!.pieces.scissors;
  expect(()=>validateProject(p)).toThrow(/吃子对象/);
  expect(validateProject(asVisual(p)).rules.visual!.pieces.rock.targets?.types).toEqual([]);
});
