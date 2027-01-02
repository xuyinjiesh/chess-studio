import { describe, expect, it } from 'vitest';
import { createBoardTopology } from './board-geometry';
import { customAdapter } from './bot-custom';
import { applyMove, hints, initialState } from './engine';
import { dropHints, dropImpact } from './editor-preview';
import { customMoveControls, validateCustomView } from './custom-play';
import { validateProject, type Cell, type GameState, type Move, type Project, type RuleResult, type Side } from './model';
import { TEMPLATES } from './templates';
import { asVisual, placementTemplate } from './visual';
import { applyTemplate, makeTemplate } from './piece-templates';

const gomoku=()=>placementTemplate(TEMPLATES[1]);
const reversi=()=>placementTemplate(TEMPLATES[2]);
const c=(row:number,col:number)=>({row,col});
const key=(p:Cell)=>p.row*24+p.col;
const stones=(cells:Cell[],side:Side='black',type='stone')=>cells.map(p=>({...p,type,side,id:'s'+key(p)}));
const black={type:'stone',side:'black'} as const;
const action='deploy-black-0';

// Exercise exactly the self-contained code serialized into a gallery project.
function game(source:Project) {
  const p=validateProject(JSON.parse(JSON.stringify(source)));
  const hooks=new Function('boardTopology',p.rules.code+'\nreturn {onMove,getLegalMoves,getGameView}')(createBoardTopology(p.board));
  let state=initialState(p);
  const play=(to:Cell,extra:Partial<Move>={}):RuleResult=>hooks.onMove(structuredClone(state),{to,action:'deploy-'+state.turn+'-0',...extra},p);
  const moves=():Move[]=>hooks.getLegalMoves(state,p);
  return {
    get state(){return state;},play,moves,
    view:()=>validateCustomView({...hooks.getGameView(state,p),actions:[],moves:moves()},p),
    run(to:Cell){
      const result=play(to);
      expect(result.valid,result.message).toBe(true);
      state={...state,...result,history:[...state.history,{to,side:state.turn,text:result.message}]} as GameState;
    }
  };
}

describe('visual Reversi',()=>{
  it('matches native moves, turns, flips and results through whole games on three topologies',async()=>{
    for (const layout of ['square','offset','rhombus'] as const) {
      const p=structuredClone(TEMPLATES[2]);
      if (layout!=='square') Object.assign(p.board,{pattern:'hex',hexLayout:layout});
      const g=game(placementTemplate(p));
      let state=initialState(p), seed=128;
      const board=(s:GameState)=>s.pieces.map(p=>key(p)+p.side).sort();
      while(!state.winner){
        const legal=hints(p,state);
        expect(g.moves()).toEqual(legal.map(to=>({to,action:'deploy-'+state.turn+'-0'})));
        seed=seed*16807%2147483647;
        const to=legal[seed%legal.length];
        state=await applyMove(p,state,{to});
        g.run(to);
        expect(g.state.turn).toBe(state.turn);
        expect(g.state.winner).toBe(state.winner);
        expect(board(g.state)).toEqual(board(state));
      }
      expect(state.history.length).toBeGreaterThan(10);
      expect(g.moves()).toEqual([]);
    }
  });
  it('only allows legal placements and gives matching hover and click results',()=>{
    const p=reversi(), g=game(p), to=c(2,3);
    expect(g.view()).toMatchObject({interaction:'place',zones:[],choices:[]});
    const controls=customMoveControls(g.view(),action);
    expect(dropHints(p,black)).toEqual(controls.hints());
    expect(controls.hints()).toHaveLength(4);
    expect(controls.prepareMove({to})).toEqual({to,action});
    expect(g.play(c(0,0)).valid).toBe(false);
    expect(g.play(to,{action:undefined}).valid).toBe(true);
    expect(g.play(c(0,0),{from:c(3,4),action:undefined}).valid).toBe(false);
    const impact=dropImpact(p,p.pieces,black,to);
    expect(impact.hits?.map(v=>v.id)).toEqual(['r1']);
    g.run(to);
    expect(g.state.pieces.find(v=>v.id==='r1')?.side).toBe('black');
    expect(g.view().message).toMatch(/黑方 4.*1 白方/);
    expect(p.pieces[0].side).toBe('white');
  });
  it('skips a blocked opening and finishes with empty cells when both are blocked',()=>{
    const p=reversi();
    p.pieces=[...stones([c(0,0)],'white'),...stones([c(0,1)])];
    const g=game(p);
    expect(g.state.turn).toBe('white');
    expect(g.view().message).toContain('自动跳过');
    g.run(c(0,2));
    expect(g.state.winner).toBe('white');
    expect(g.state.pieces).toHaveLength(3);
    expect(g.view().message).toContain('双方均无合法行动');
  });
  it('limits by direction and number on each ray, respects holes and can chain without flipping twice',()=>{
    const p=reversi(), b=p.rules.visual!.pieces.stone.drop!.bracket!;
    p.pieces=[...stones([c(3,4),c(5,3),c(5,2)]),...stones([c(3,3),c(4,3),c(4,2)],'white')];
    const to=c(3,2);
    b.dirs=[0,6];
    expect(dropImpact(p,p.pieces,black,to).hits).toHaveLength(2);
    b.min=2;
    expect(game(p).play(to).valid).toBe(false);
    b.min=1;b.dirs=[0];
    expect(dropImpact(p,p.pieces,black,to).hits).toHaveLength(1);
    b.dirs=[0,6];b.chain=true;
    expect(game(p).play(to).pieces?.every(t=>t.side==='black')).toBe(true);
    b.dirs=[0];
    p.pieces.push(...stones([c(3,5)]));
    p.pieces[0].side='white';
    b.max=1;
    expect(dropImpact(p,p.pieces,black,to).error).toBeTruthy();
    b.max=2;
    expect(dropImpact(p,p.pieces,black,to).hits).toHaveLength(2);
    p.pieces=p.pieces.filter(t=>key(t)!==key(c(3,4)));
    p.board.holes=[c(3,4)];
    expect(dropImpact(p,p.pieces,black,to).error).toBeTruthy();
  });
  it('filters victim and anchor types, supports immune walls, conversion, removal and capture into stock',()=>{
    const p=reversi(), spec=p.rules.visual!, b=spec.pieces.stone.drop!.bracket!;
    p.pieceTypes.push({...p.pieceTypes[0],id:'wall',name:'墙'});
    spec.pieces.wall={...spec.pieces.stone,action:'fixed',drop:undefined};
    p.pieces[0].type='wall';
    const to=c(2,3);
    b.target='stone';
    expect(game(p).play(to).valid).toBe(false);
    b.target='wall';b.anchor='wall';
    expect(game(p).play(to).valid).toBe(false);
    b.anchor='stone';spec.pieces.wall.immune=true;
    expect(game(p).play(to).valid).toBe(false);
    spec.pieces.wall.immune=false;
    b.effect='convert';b.convert='stone';
    expect(game(p).play(to).pieces?.find(t=>t.id==='r1')).toMatchObject({side:'black',type:'stone'});
    b.effect='remove';
    expect(game(p).play(to).pieces).toHaveLength(4);
    b.effect='hand';p.ui.handSides=['black'];
    expect(game(p).play(to).data).toMatchObject({visual:{hands:{black:{wall:1}}}});
  });
  it('scores ties, reverse victory, per-type values and overlapping regions',()=>{
    const p=reversi(), score=p.rules.visual!.match!.score!;
    p.pieces=[...stones([c(0,0)]),...stones([c(4,4)],'white')];
    expect(game(p).state.winner).toBe('draw');
    score.types=[{type:'stone',value:3}];
    p.regions=['a','b'].map(id=>({id,name:id,tag:'',color:'#112233',cells:[c(0,0)]}));
    score.regions=p.regions.map(r=>({region:r.id,value:2}));
    expect(game(p).state.winner).toBe('black');
    expect(game(p).view().message).toMatch(/黑方 7.*3 白方/);
    score.order='less';
    expect(game(p).state.winner).toBe('white');
  });
});

describe('visual alignment games',()=>{
  it('converts the legacy freestyle rule, and uses exact five in fresh games',()=>{
    const p=gomoku();
    p.pieces=stones([1,2,3,5,6].map(i=>c(7,i)));
    expect(game(p).play(c(7,4)).winner).toBeNull();
    const legacy=asVisual({...TEMPLATES[1],pieces:p.pieces});
    expect(game(legacy).play(c(7,4)).winner).toBe('black');
    p.rules.visual!.match!.line!.forbidden={side:'black',overline:true};
    expect(game(p).play(c(7,4)).message).toContain('长连禁手');
    const blocked=new Map<number,string>();
    expect(dropHints(p,black,blocked)).not.toContainEqual(c(7,4));
    expect(blocked.get(7*p.board.cols+4)).toBe('长连禁手');
    p.pieces.push(...stones([3,4,5,6].map(i=>c(i,4))));
    expect(game(p).play(c(7,4)).winner).toBe('black');
  });
  it('plays from an empty grid, recognizes all square and hex axes and stops at holes',()=>{
    const plain=gomoku(), opening=game(plain);
    expect(opening.moves()).toHaveLength(225);
    for (let i=0;i<4;i++) {opening.run(c(3,i));opening.run(c(4,i));}
    opening.run(c(3,4));
    expect(opening.state.winner).toBe('black');
    for(const layout of ['square','offset','rhombus'] as const) {
      const original=gomoku();
      const p=layout==='square'?original:asVisual({...original,board:{...original.board,pattern:'hex',hexLayout:layout}},'grid');
      const topology=createBoardTopology(p.board);
      for(let a=0;a<topology.axisCount;a++){
        const to=c(7,7), line=[-2,-1,1,2].map(n=>topology.step(to,a,n));
        p.pieces=stones(line);
        delete p.board.holes;
        expect(game(p).play(to).winner).toBe('black');
        p.board.holes=[line[1]];
        p.pieces=stones(line.filter((_,i)=>i!==1).concat(topology.step(to,a,-3)));
        expect(game(p).play(to).winner).toBeNull();
      }
    }
  });
  it('prioritizes urgent placements and values a block for the computer player',async()=>{
    const p=gomoku();
    p.pieces=stones([0,1,2,3].map(i=>c(7,i)),'white');
    const g=game(p), adapter=customAdapter(p), block=c(7,4);
    expect(g.moves()[0].to).toEqual(block);
    const good=await adapter.play(g.state,{to:block,action});
    const bad=await adapter.play(g.state,{to:c(4,2),action});
    expect(await adapter.evaluate(good,'black')).toBeGreaterThan(await adapter.evaluate(bad,'black'));
  });
  it('applies double-three to real open threes, including broken threes and excluding a blocked continuation',()=>{
    const p=gomoku(), to=c(7,7);
    p.rules.visual!.match!.line!.forbidden={side:'black',doubleThree:true,doubleFour:true,overline:true};
    p.pieces=stones([c(7,6),c(7,9),c(6,7),c(8,7)]);
    expect(game(p).play(to).message).toContain('三三禁手');
    p.pieces.push(...stones([c(7,5)],'white'));
    expect(game(p).play(to).valid).toBe(true);
    p.pieces.pop();
    // Extending the broken three at (7,8) would itself make an overline.
    p.pieces.push(...stones([4,5,6,8,9].map(row=>c(row,8))));
    expect(game(p).play(to).valid).toBe(true);
  });
  it('treats one open four as a single threat, and finds two broken fours on one axis',()=>{
    const p=gomoku(), to=c(7,7);
    p.rules.visual!.match!.line!.forbidden={side:'black',doubleFour:true};
    p.pieces=stones([5,6,8].map(i=>c(7,i)));
    expect(game(p).play(to).valid).toBe(true);
    p.pieces=stones([3,5,6,9].map(i=>c(7,i)));
    expect(game(p).play(to).message).toContain('四四禁手');
    p.rules.firstTurn='white';
    p.pieces=p.pieces.map(t=>({...t,side:'white'}));
    expect(game(p).play(to).valid).toBe(true);
  });
  it('supports changed goals, full-board draws and line wins by moving a piece',()=>{
    const tic=placementTemplate(TEMPLATES[3]), g=game(tic);
    for(const k of [0,1,2,4,3,5,7,6,8]) g.run(c(Math.floor(k/3),k%3));
    expect(g.state.winner).toBe('draw');
    tic.pieces=stones([c(0,0),c(0,1),c(1,2)],'white');
    const rule=tic.rules.visual!.pieces.stone;
    rule.action='both';
    expect(game(tic).play(c(0,2),{from:c(1,2),action:undefined}).winner).toBe('white');
    expect(game(tic).play(c(0,2)).winner).toBe('white');
    rule.action='fixed';
    expect(game(tic).moves()).toHaveLength(0);
  });
  it('keeps finite supplies and mirrored drop zones independent from movement',()=>{
    const p=gomoku(), spec=p.rules.visual!;
    spec.pieces.stone.drop={supply:'hand',area:{kind:'home'}};
    p.ui.handSides=['black','white'];
    spec.hands={black:{stone:1},white:{stone:1}};
    const g=game(p);
    expect(g.play(c(14,0)).valid).toBe(false);
    g.run(c(0,0));
    expect(g.play(c(0,1)).valid).toBe(false);
    g.run(c(14,0));
    expect(g.state.winner).toBe('draw');
    expect(g.state.data).toMatchObject({visual:{hands:{black:{stone:0},white:{stone:0}}}});
  });
  it('validates new data, remaps template references and cleans up deleted areas and types',()=>{
    const p=reversi(), spec=p.rules.visual!, drop=spec.pieces.stone.drop!;
    const b=drop.bracket!;
    p.regions=[{id:'a',name:'A',tag:'',cells:[c(2,3)],color:'#abcdef'}];
    drop.area={kind:'inside',region:'a'};
    spec.match!.score!.regions=[{region:'a',value:2}];
    b.target='stone';b.anchor='stone';
    const q=applyTemplate(p,makeTemplate(p,'stone','piece'));
    expect(q.rules.visual!.pieces[q.pieceTypes[1].id].drop!.bracket!.target).toBe(q.pieceTypes[1].id);
    q.pieceTypes.shift();q.pieces=[];q.regions=[];
    const clean=asVisual(q);
    expect(clean.rules.visual!.match!.score!.regions).toEqual([]);
    expect(clean.rules.visual!.pieces[q.pieceTypes[0].id].drop!.area).toBeUndefined();
    expect(validateProject(clean)).toEqual(clean);
    for (const bad of [{dirs:[]},{dirs:[8]},{max:0},{anchor:'unknown'},{effect:'convert'},{min:23}]){
      drop.bracket={...b,...bad} as typeof b;
      expect(()=>validateProject(p)).toThrow();
    }
    drop.bracket=b;
    spec.match!.line={length:4,forbidden:{side:'both',doubleThree:true}};
    expect(()=>validateProject(p)).toThrow(/五连/);
    delete spec.match!.line;
    spec.match!.score!.types=[{type:'stone',value:1.5}];
    expect(()=>validateProject(p)).toThrow(/计分/);
  });
});
