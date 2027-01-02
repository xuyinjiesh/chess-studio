import {it,expect} from 'vitest';
import {shogi} from './templates';
import {asVisual} from './visual';
import {createBoardTopology} from './board-geometry';
import {initialState} from './engine';
import {validateProject,type Move,type GameState,type RuleResult} from './model';

const cell=(n:number)=>({row:Math.floor(n/10),col:n%10});
const move=(from:number,to:number,visualPromotion?:string)=>({from:cell(from),to:cell(to),visualPromotion});
const drop=(type:string,to:number)=>({action:'deploy-white-'+shogi.pieceTypes.findIndex(t=>t.id===type),to:cell(to)});
function game(white?:Record<string,number>,black:Record<string,number>={k:4},hand:Record<string,number>={},allowMate=false) {
  const p=asVisual(structuredClone(shogi));
  if(white)p.pieces=Object.entries({k:88,...white}).map(([type,n])=>({id:'w'+type,type,side:'white' as const,...cell(n)}));
  if(white)for(const [type,n] of Object.entries(black))p.pieces.push({id:'b'+type,type,side:'black',...cell(n)});
  p.rules.visual!.hands.white=hand;
  if(allowMate)p.rules.visual!.pieces.p.drop!.noMate=false;
  const project=validateProject(JSON.parse(JSON.stringify(p)));
  const api=new Function('boardTopology',project.rules.code+'\nreturn {onMove,getLegalMoves}')(createBoardTopology(project.board));
  let state=initialState(project);
  const play=(m:Move):RuleResult=>api.onMove(structuredClone(state),m,project);
  return {play,moves:():Move[]=>api.getLegalMoves(state,project),run(...moves:Move[]){
    for(const m of moves){
      const result=play(m);
      expect(result.valid,result.message).toBe(true);
      state={...state,...result,history:[...state.history,{...m,side:state.turn,text:result.message!}]} as GameState;
    }
    return state;
  }};
}

it('starts with 40 pieces and 30 actions and restores a captured horse to a bishop',()=>{
  const g=game();
  expect(g.run().pieces).toHaveLength(40);
  expect(g.moves()).toHaveLength(30);
  g.run(move(62,52),move(26,36),move(71,17,'horse'),move(6,17));
  const state=g.run(drop('b',44),{action:'deploy-black-2',to:cell(55)});
  expect(state.pieces.find(p=>p.row===5&&p.col===5)).toMatchObject({type:'b',id:'white-1-1',side:'black'});
});
it('allows promotion entering, within and leaving camp but not on a drop',()=>{
  const g=game({s:23},undefined,{p:1});
  for(const to of [13,32]){
    expect(g.play(move(23,to,'s')).valid).toBe(true);
    expect(g.play(move(23,to,'ps')).valid).toBe(true);
  }
  expect(g.play({...drop('p',22),visualPromotion:'tokin'}).valid).toBe(false);
  expect(g.play(drop('p',22)).pieces?.find(p=>p.row===2&&p.col===2)?.type).toBe('p');
});
it('forces promotion on dead ranks and bans drops there',()=>{
  for(const [type,from,to,result] of [['p',11,1,'tokin'],['l',31,1,'pl'],['n',32,11,'pn']] as const){
    const g=game({[type]:from},undefined,{[type]:1});
    expect(g.play(move(from,to,type)).valid).toBe(false);
    expect(g.play(drop(type,to)).valid).toBe(false);
    expect(g.run(move(from,to)).pieces.find(p=>p.id==='w'+type)?.type).toBe(result);
  }
});
it('counts only unpromoted friendly pawns for double pawn',()=>{
  const g=game({p:42,tokin:43},{k:4,p:45},{p:1});
  expect(g.play(drop('p',52)).valid).toBe(false);
  for(const n of [53,55])expect(g.play(drop('p',n)).valid).toBe(true);
});
it('rejects a mating pawn drop in both enumeration and submission, with an editable exception',()=>{
  const w={g:24}, b={k:4,l:3,n:5}, hand={p:1};
  const g=game(w,b,hand);
  expect(g.play(drop('p',14)).message).toContain('禁止');
  expect(g.moves()).not.toContainEqual(drop('p',14));
  expect(game(w,b,hand,true).run(drop('p',14)).winner).toBe('white');
  expect(game(w,undefined,hand).play(drop('p',14)).valid).toBe(true);
  expect(game({p:24,g:23,s:25},b).run(move(24,14,'p')).winner).toBe('white');
});
it('counts four occurrences even via different paths',()=>{
  const g=game({});
  for(const n of [87,78,77])g.run(move(88,n),move(4,5),move(n,88),move(5,4));
  expect(g.run().winner).toBe('draw');
});
it('penalizes the continuous checker',()=>{
  const g=game({r:45});
  for(let i=0;i<3;i++)g.run(move(45,44),move(4,5),move(44,45),move(5,4));
  expect(g.run().winner).toBe('black');
});
