import {it,expect} from 'vitest';
import {asVisual} from './visual';
import {initialState} from './engine';
import {TEMPLATES} from './templates';
import {freeMove,freeStep,startFree,readFree,saveFree} from './free-play';

it('allows either side to move repeatedly, replacing occupied squares, without mutating setup',()=>{
  const p=structuredClone(TEMPLATES[0]),from={row:0,col:0},to={row:6,col:3};
  const original=structuredClone(p.pieces);
  const pieces=freeMove(p,p.pieces,{kind:'move',from,to});
  expect(pieces.length).toBe(original.length-1);
  expect(pieces.at(-1)).toMatchObject({...to,side:'black',type:'r'});
  const again=freeMove(p,pieces,{kind:'move',from:to,to:from});
  expect(again.at(-1)?.id).toBe(pieces.at(-1)?.id);
  expect(p.pieces).toEqual(original);
});

it('accepts placement and removal without allowing invalid remote actions',()=>{
  const p=structuredClone(TEMPLATES[0]),to={row:2,col:4};
  p.board.holes=[{row:3,col:3}];
  const place={kind:'place',to,type:'n',side:'white'} as const;
  const pieces=freeMove(p,[],place);
  expect(freeMove(p,pieces,{kind:'remove',to})).toEqual([]);
  for(const action of [{...place,type:'missing'},{...place,side:'spectator'},{...place,to:p.board.holes[0]},
    {...place,to:{row:0,col:-1}},{kind:'move',from:{row:4,col:5},to},{kind:'clear',to}]){
    expect(()=>freeMove(p,pieces,action as Parameters<typeof freeMove>[2])).toThrow();
  }
});
it('uses live stock, transfers to either side and saves the whole setup',()=>{
  const p=asVisual(structuredClone(TEMPLATES[0]));
  p.ui.handSides=['white','black'];
  p.rules.visual!.hands.white.n=3;
  const state=initialState(p);
  state.data.visual={hands:{white:{n:1},black:{}}};
  const original=startFree(p,state);
  const to={row:3,col:4};
  const deal={kind:'deal',type:'n',side:'white',to} as const;
  const used=freeStep(p,original,deal);
  expect(used.hands.white!.n).toBe(0);
  expect(()=>freeStep(p,used,deal)).toThrow();
  const stored=freeStep(p,used,{kind:'store',from:to,side:'black'});
  expect(stored.pieces).toEqual(original.pieces);
  expect(readFree(p,JSON.parse(JSON.stringify(stored)))).toEqual(stored);
  expect(saveFree(p,stored).rules.visual!.hands.black.n).toBe(1);
  expect(p.rules.visual!.hands.white.n).toBe(3);
  expect(freeStep(p,stored,{...deal,side:'black'}).pieces.at(-1)?.side).toBe('black');
});
it('keeps infinite stock and rejects missing boxes',()=>{
  const p=asVisual(structuredClone(TEMPLATES[0]));
  p.ui.handSides=['white'];p.rules.visual!.infinite={white:['n'],black:[]};
  const pos=startFree(p),to={row:4,col:4};
  const used=freeStep(p,pos,{kind:'deal',type:'n',side:'white',to});
  expect(used.hands.white!.n).toBe(-1);
  expect(()=>freeStep(p,used,{kind:'store',from:to,side:'black'})).toThrow();
  expect(freeStep(p,used,{kind:'store',from:to,side:'white'})).toEqual(pos);
});
