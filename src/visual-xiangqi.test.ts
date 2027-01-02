import { describe, expect, it } from 'vitest';
import { createBoardTopology } from './board-geometry';
import { initialState } from './engine';
import { editorPreview } from './editor-preview';
import { validateProject, type GameState, type Move, type RuleResult } from './model';
import { makeTemplate, applyTemplate } from './piece-templates';
import { TEMPLATES } from './templates';
import { asVisual, visualHints, visualSetupIssue } from './visual';
import { xiangqiInCheck, xiangqiLegalMoves } from './xiangqi';

// Fixtures use zero-based column/row pairs (top-left is 00).
const cell=(s:string)=>({col:Number(s[0]),row:Number(s[1])});
const decode=(s:string):Move=>({from:cell(s),to:cell(s.slice(2))});
const code=(m:Move)=>''+m.from!.col+m.from!.row+m.to.col+m.to.row;
function setup(layout?:string,black=false) {
  const p=asVisual(structuredClone(TEMPLATES[5]));
  if (layout) p.pieces=layout.split(' ').map(id=>({
    id,type:id[1],side:id[0]==='w'?'white':'black',...cell(id.slice(2))
  }));
  if (black) p.rules.firstTurn='black';
  return p;
}

function game(source=setup()) {
  const p=validateProject(JSON.parse(JSON.stringify(source)));
  const hooks=new Function('boardTopology',p.rules.code+'\nreturn {onMove,getLegalMoves,getGameView}')(createBoardTopology(p.board));
  let state=initialState(p);
  const play=(m:Move):RuleResult=>hooks.onMove(structuredClone(state),m,p);
  return {
    get state(){return state;},
    play,
    moves:():Move[]=>hooks.getLegalMoves(state,p),
    get status(){return state.data.visual as {reason?:string;check?:boolean;quiet?:number;warning?:string};},
    list:():string[]=>hooks.getLegalMoves(state,p).map(code).sort(),
    view:()=>hooks.getGameView(state,p),
    reject:(s:string)=>expect(play(decode(s)).valid,s).toBe(false),
    run(...sequence:string[]){
      for (const s of sequence) {
        const m=decode(s), result=play(m);
        expect(result.valid,s+' '+result.message).toBe(true);
        state={...state,...result,history:[...state.history,{...m,side:state.turn,text:result.message!}]} as GameState;
      }
    }
  };
}

describe('editable Chinese chess',()=>{
  it('matches every opening move and both check and move sets after changing positions',()=>{
    for (let seed=1;seed<=3;seed++) {
      const g=game();
      expect(g.list()).toHaveLength(44);
      let n=seed;
      for(let i=0;i<55&&!g.state.winner;i++){
        const {pieces,turn}=g.state;
        const list=g.list();
        expect(g.status.check).toBe(xiangqiInCheck(pieces,turn));
        expect(list).toEqual(xiangqiLegalMoves(pieces,turn).map(code).sort());
        n=(Math.imul(n,1664525)+1013904223)>>>0;
        g.run(list[n%list.length]);
      }
    }
  },15000);

  it('applies the right territory before moves and captures in either direction',()=>{
    const p=setup('wk39 bk40 wp65 bp44 br74 wp34');
    const hints=(id:string)=>visualHints(p,p.pieces.find(pc=>pc.id===id)!,'legal');
    expect(hints('wp65')).toEqual([cell('64')]);
    expect(hints('bp44')).toEqual([cell('45')]);
    expect(hints('wp34')).toContainEqual(cell('44'));
    const g=game(p);
    g.run('6564','4445');
    expect(g.list()).toEqual(expect.arrayContaining(['6474','6454','6463']));
    g.run('6474');
    expect(g.list()).toEqual(expect.arrayContaining(['4546','4555','4535']));
    expect(g.state.pieces.find(pc=>pc.id==='wp65')?.type).toBe('p');
    expect(g.state.pieces.some(pc=>pc.id==='br74')).toBe(false);
  });

  it('excludes off-palace destinations and explains moves uncovering a threat',()=>{
    const p=setup('wk49 bk40 wn45 wa39');
    const blocked=new Map<number,string>();
    const horse=p.pieces[2];
    expect(editorPreview(p,horse,blocked)).toEqual([]);
    expect(blocked.get(3*9+3)).toMatch(/威胁|照面/);
    const g=game(p);
    g.reject('4533');g.reject('3928');
    expect(g.list()).toContain('3948');
    p.rules.visual!.pieces.k.threats=[];
    expect(game(p).list()).toContain('4533');
    const king=setup('wk39 bk40 wr77');
    game(king).reject('3929');
    delete king.rules.visual!.pieces.k.zone;
    expect(game(king).list()).toContain('3929');
  });

  it('checks custom layouts before starting while allowing a puzzle to start in check',()=>{
    for(const [layout,message] of [
      ['wk49','核心'],['wk49 bk40','威胁'],['wk29 bk40','九宫'],
      ['wk39 bk40 wa49','不能摆'],['wk39 bk40 bb00','不能摆'],['wk39 bk40 wp55','不能摆'],
      ['wk39 bk40 wp26 wp25','每列'],['wk39 bk40 wn11 wn56 wn78','最多'],
      ['wk39 bk40 wa69','九宫'],['wk39 bk40 wb44','半场'],['wk39 bk40 wr46','受攻']
    ]) {
      const p=setup(layout);
      expect(visualSetupIssue(p)).toContain(message);
      expect(()=>initialState(p)).toThrow(message);
      p.rules.visual!.match!.setup=false;
      expect(()=>initialState(p)).not.toThrow();
    }
    const checked=game(setup('wk39 bk40 br35 wp26'));
    expect(checked.status.check).toBe(true);
    checked.reject('2625');
  });

  it('distinguishes checkmate, stalemate, configurable results and passive material',()=>{
    const p=setup('wk39 bk40 wr31 wr51',true);
    const stuck=game(p);
    expect(stuck.state.winner).toBe('white');
    expect(stuck.status.check).toBe(false);
    p.rules.visual!.match!.stuck='draw';
    expect(game(p).state.winner).toBe('draw');
    const mate=game(setup('wk39 bk40 wr31 wr51 wp42'));
    mate.run('4241');
    expect(mate.state.winner).toBe('white');
    expect(mate.status.reason).toBe('将死');
    expect(game(setup('wk39 bk40 wa48 bb20')).status.reason).toContain('子力不足');
  });

  it('enforces mirrored custom areas for both sides, independent conditional uses, and template references',()=>{
    const p=setup('wk39 bk40 wp46 bp43 br06');
    const spec=p.rules.visual!;
    const pawn=spec.pieces.p;
    p.regions=[{id:'path',tag:'special',name:'峡谷',color:'#111111',cells:[cell('46'),cell('56')]}];
    pawn.zone={kind:'inside',region:'path',mirror:true};
    pawn.conditional![0].when={...pawn.zone};
    pawn.conditional![0].use='move';
    pawn.conditional![0].range.dirs=[0,4];
    const g=game(p);
    expect(g.list().filter(m=>m.startsWith('46'))).toEqual(['4656']);
    g.run('4656','4353');
    const copy=applyTemplate(p,makeTemplate(p,'p','movement'),'r');
    expect(copy.rules.visual!.pieces.r.conditional).toEqual(pawn.conditional);
    const clean=asVisual({...p,regions:[]});
    expect(validateProject(clean).rules.visual!.pieces.p.zone).toBeUndefined();
    expect(clean.rules.visual!.pieces.p.conditional).toEqual([]);
    expect(()=>validateProject({...p,regions:[]})).toThrow(/区域/);
    pawn.zone.kind='outside';
    spec.match!.setup=false;
    const h=game(p);
    h.reject('4656');
    expect(h.list()).toContain('4645');
  });

  it('keeps a conditional capture distinct from movement when changing a named piece',()=>{
    const p=setup('wk39 bk40 wp34 bn44');
    const spec=p.rules.visual!;
    const pawn=spec.pieces.p;
    pawn.conditional![0].use='capture';
    const capture=game(p);
    expect(capture.list()).toContain('3444');
    capture.reject('3424');
    pawn.conditional![0].use='move';
    const move=game(p);
    expect(move.list()).toContain('3424');
    move.reject('3444');
    pawn.conditional![0].when={kind:'home'};
    game(p).reject('3424');
  });

  it('changes the target, range and blockers of a threat without giving it a capture',()=>{
    const p=setup('wk39 bk40 wr66 bn13');
    const spec=p.rules.visual!;
    p.pieceTypes.push({id:'watch',shape:'token',name:'哨兵',symbol:'哨'});
    p.pieces.push({id:'watch1',side:'black',type:'watch',...cell('03')});
    spec.pieces.watch={mode:'none',events:[],move:{dirs:[],jump:false,distance:1,offsets:[]},
      capture:{dirs:[],jump:false,distance:1,offsets:[]},
      threats:[{type:'r',range:{dirs:[4],jump:false,distance:24,offsets:[],path:{op:'eq',count:1}}}]};
    game(p).reject('6663');
    spec.pieces.watch.threats![0].range.path!.count=0;
    const g=game(p);
    g.run('6663');
    expect(g.list().filter(s=>s.startsWith('03'))).toEqual([]);
    expect(g.status.check).toBe(false);
  });

  it('applies territory, but not opening masks, to hand drops and extra moves',()=>{
    const p=setup('wk39 bk40 wr66');
    const spec=p.rules.visual!;
    p.ui.handSides=['white'];
    spec.hands.white.a=1;
    const a=spec.pieces.a;
    a.placement={cells:[]};
    const g=game(p);
    const drops=g.moves().filter(m=>!m.from);
    expect(drops).toHaveLength(8);
    expect(drops.every(m=>m.to.row>=7&&m.to.col>=3&&m.to.col<=5)).toBe(true);
    expect(g.play({...drops[0],to:cell('14')}).valid).toBe(false);
    expect(g.play(drops[0]).valid).toBe(true);
    spec.pieces.k.specials=[{name:'侧跳',kind:'move',to:{row:0,col:-2}}];
    expect(visualHints(p,p.pieces[0],'legal')).not.toContainEqual(cell('19'));
    a.placement.cells=[cell('14'),cell('14')];
    expect(()=>validateProject(p)).toThrow(/摆棋/);
  });

  it('validates condition and threat data, and preserves a custom threat direction on save',()=>{
    const p=setup();
    const k=p.rules.visual!.pieces.k;
    k.threats![0].range={dirs:[0,4],distance:3,jump:false,offsets:[],path:{op:'eq',count:1}};
    expect(validateProject(p).rules.visual!.pieces.k).toEqual(k);
    k.threats![0].type='no-such-target';
    expect(()=>validateProject(p)).toThrow(/目标/);
    expect(asVisual(p).rules.visual!.pieces.k.threats).toEqual([]);
    k.threats=[];
    p.rules.visual!.pieces.p.conditional![0].range.dirs=[8];
    expect(()=>validateProject(p)).toThrow(/方向/);
  });
});

describe('repetition responsibility and the no-capture clock',()=>{
  const check=['5141','4050','4151','5040'];
  const chase=['6646','4364','4666','6443'];
  it('warns the checking player, adjudicates another cycle and permits changing course',()=>{
    const p=setup('wk39 bk40 wr51');
    const g=game(p);
    g.run(...check,...check);
    expect(g.view().message).toContain('红方长将');
    expect(g.state.winner).toBeNull();
    g.run(...check);
    expect(g.state.winner).toBe('black');
    expect(g.status.reason).toContain('长将');
    const h=game(p);
    h.run(...check,...check,'5161');
    expect(h.status.warning).toBeUndefined();
    expect(h.state.winner).toBeNull();
    // Returning to the original square by another route cancels the warning.
    h.run('4050','6151','5040');
    expect(h.status.warning).toBeUndefined();
    expect(h.state.winner).toBeNull();
  });

  it('distinguishes a sustained chase, true and pinned protectors, and a legal exchange',()=>{
    for (const [extra,winner] of [['','black'],[' br03','draw'],[' br33 wr38','black']]) {
      const p=setup('wk59 bk30 wr66 bn43'+extra);
      p.rules.visual!.match!.pursuit!.warn=false;
      const g=game(p);
      g.run(...chase,...chase);
      expect(g.state.winner,extra).toBe(winner);
      if(winner==='black') expect(g.status.reason).toContain('长捉');
    }
    const same=game(setup('wk59 bk30 wr66 br43'));
    const trade=['6646','4363','4666','6343'];
    same.run(...trade,...trade,...trade);
    expect(same.state.winner).toBe('draw');
  });

  it('respects priority targets, switchable penalties and quiet repetitions',()=>{
    const p=setup('wk59 bk30 wr66 bn43 br03');
    const policy=p.rules.visual!.match!.pursuit!;
    policy.warn=false;
    policy.attackers=['r'];
    policy.priority=['n'];
    const priority=game(p);
    priority.run(...chase,...chase);
    expect(priority.status.reason).toContain('长捉');
    policy.chase=false;
    const quiet=game(p);
    quiet.run(...chase,...chase);
    expect(quiet.state.winner).toBe('draw');
    const normal=game();
    const cycle=['1927','1022','2719','2210'];
    normal.run(...cycle,...cycle,...cycle);
    expect(normal.state.winner).toBe('draw');
  });

  it('supports a variant with custom exemptions, clocks, check cap and resets',()=>{
    const p=setup('wk59 bk30 wr66 bn43');
    const m=p.rules.visual!.match!;
    m.pursuit!.warn=false;
    m.pursuit!.exempt.push('r');
    const g=game(p);
    g.run(...chase,...chase);
    expect(g.state.winner).toBe('draw');
    const q=setup('wk39 bk40 wr51');
    Object.assign(q.rules.visual!.match!,{checkLimit:0,quiet:1});
    const h=game(q);
    h.run(...check.slice(0,2));
    expect(h.status.quiet).toBe(1);
    expect(h.state.winner).toBeNull();
    h.run(...check.slice(2));
    expect(h.status.reason).toMatch(/1 回合/);
    m.quiet=1;
    m.reset=['n'];
    const clock=game(p);
    clock.run(...chase.slice(0,2));
    expect(clock.status.quiet).toBe(0);
  });
});
