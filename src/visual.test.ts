import { describe, expect, it } from 'vitest';
import { createBoardTopology } from './board-geometry';
import { customAdapter } from './bot-custom';
import { customMoveControls, validateCustomView } from './custom-play';
import { initialState } from './engine';
import { validateProject, type GameState, type Move, type Project, type RuleResult } from './model';
import { TEMPLATES } from './templates';
import { asVisual, visualHints } from './visual';
import { xiangqiLegalMoves } from './xiangqi';

function fixture() {
  const project = asVisual(structuredClone(TEMPLATES[4]));
  project.pieces = [
    {id:'a',side:'white',type:'token',row:4,col:3},
    {id:'b',side:'black',type:'token',row:0,col:4}
  ];
  return project;
}

// Load exactly the copy serialized in a release package, as in the worker.
function hooks(p:Project) {
  const f = new Function('boardTopology',p.rules.code+'\nreturn {onMove,getLegalMoves,getGameView,evaluate}')(createBoardTopology(p.board));
  return {
    play:(s:GameState,m:Move):RuleResult=>f.onMove(structuredClone(s),m,structuredClone(p)),
    moves:(s:GameState):Move[]=>f.getLegalMoves(s,p),
    view:(s:GameState)=>validateCustomView({...f.getGameView(s,p),actions:[],moves:f.getLegalMoves(s,p)},p)
  };
}

const from = {row:4,col:3};
const ahead = {row:3,col:3};
const far = {row:2,col:3};

describe('visual rules',()=>{
  it('round-trips version 1 projects, preserving arbitrary rule data but only known fields',()=>{
    const p = fixture();
    p.board.holes = [ahead];
    p.rules.visual!.hands.black.token = 3;
    const imported = validateProject(JSON.parse(JSON.stringify(p)));
    expect(imported).toEqual(p);
    const bad = structuredClone(p);
    bad.rules.visual!.hands.black.token = -1;
    expect(()=>validateProject(bad)).toThrow(/手牌/);
    bad.rules.visual!.hands.black.token = 0;
    bad.rules.visual!.pieces.token.events.push({when:'enter',region:'missing',effect:'again'});
    expect(()=>validateProject(bad)).toThrow(/区域/);
    expect(()=>validateProject({...p,board:{...p.board,holes:[from]}})).toThrow(/挖空/);
    expect(()=>validateProject({...p,board:{...p.board,holes:[ahead,ahead]}})).toThrow(/重复/);
    expect(asVisual(bad).rules.visual!.pieces.token.events).toEqual([]);
  });

  it('validates box options, keeps the finite supply, and clears removed types',()=>{
    const p = fixture(), spec = p.rules.visual!;
    spec.hands.black.token = 7;
    spec.infinite = {white:[],black:['token']};
    spec.recall = false;
    spec.captureToHand = true;
    const imported = validateProject(JSON.parse(JSON.stringify(p)));
    expect(asVisual(imported)).toEqual(p);
    const withBox = (fields:object) => ({...p,rules:{...p.rules,visual:{...spec,...fields}}});
    for (const bad of [
      {infinite:{white:[]}}, {infinite:{white:['other'],black:[]}},
      {infinite:{white:['token','token'],black:[]}}, {recall:'yes'}, {captureToHand:1}
    ]) expect(()=>validateProject(withBox(bad))).toThrow(/棋盒|无限|手牌/);
    spec.infinite.black.push('removed');
    spec.hands.black.removed = 2;
    expect(asVisual(p)).toEqual(imported);
  });

  it('keeps both stone boxes playable when converting placement games',()=>{
    for (const original of TEMPLATES.filter(t=>['gomoku','reversi'].includes(t.rules.engine))) {
      const p = asVisual(original), spec = p.rules.visual!;
      expect(spec.infinite).toEqual({white:['stone'],black:['stone']});
      const to=original.rules.engine==='reversi'?{row:2,col:3}:{row:0,col:0};
      expect(hooks(p).moves(initialState(p))).toContainEqual({action:'deploy-'+p.rules.firstTurn+'-0',to});
      spec.infinite!.white = [];
      expect(asVisual(p).rules.visual!.infinite!.white).toEqual([]);
    }
  });

  it('deploys unlimited pieces on empty cells and accepts returns without changing stock',async()=>{
    const p = fixture(), spec = p.rules.visual!;
    p.pieces = [];
    p.board.holes = [ahead];
    spec.hands.white.token = 5;
    spec.infinite = {white:['token'],black:['token']};
    spec.recall = true;
    const s = initialState(p), adapter = customAdapter(p), h = hooks(p);
    expect(s.winner).toBeNull();
    expect(h.moves(s)).toHaveLength(63);
    const item = h.view(s).zones!.find(z=>z.owner==='white')!.items[0];
    expect(item.count).toBeUndefined();
    expect(item.action).toBe('deploy-white-0');
    expect(h.play(s,{action:item.action,to:ahead}).valid).toBe(false);
    expect(h.play(s,{action:'deploy-black-0',to:from}).valid).toBe(false);
    const first = await adapter.play(s,{action:item.action,to:from});
    expect(first.winner).toBeNull();
    expect(h.play(first,{action:'deploy-black-0',to:from}).valid).toBe(false);
    const second = await adapter.play(first,{action:'deploy-black-0',to:far});
    const back = await adapter.play(second,{action:'recall',to:from});
    expect(back.pieces).toHaveLength(1);
    expect(back.data).toMatchObject({visual:{hands:spec.hands}});
    expect(back.turn).toBe('black');
    expect(back.winner).toBeNull();
    expect(await adapter.evaluate(s,'white')).toBe(0);
    expect(Number.isFinite(await adapter.evaluate(back,'black'))).toBe(true);
    expect(h.moves(back)).toContainEqual({to:from,action:'deploy-black-0'});
    expect(h.view(back).zones!.every(z=>z.items[0].count===undefined)).toBe(true);
    const empty = await adapter.play(back,{action:'recall',to:far});
    const again = await adapter.play(empty,{action:item.action,to:far});
    expect(again.pieces[0].id).toBe(first.pieces[0].id);
  });

  it('limits recall to eligible friendly pieces, spends a turn and does not fire move or death',async()=>{
    const p = fixture(), spec = p.rules.visual!, h = hooks(p);
    const recall = {to:from,action:'recall'};
    const legacy = initialState(p);
    expect(h.moves(legacy)).not.toContainEqual(recall);
    expect(h.play(legacy,recall).valid).toBe(false);
    spec.recall = true;
    spec.pieces.token.events = [{when:'death',effect:'win'},{when:'move',effect:'again'}];
    spec.pieces.token.move.dirs = [];
    spec.pieces.token.mode = 'none';
    p.pieceTypes.push({id:'rock',name:'石',symbol:'石',shape:'token',neutral:true});
    p.pieces.push({id:'wall',type:'rock',side:'white',...ahead});
    const v = asVisual(p), adapter = customAdapter(v), s = initialState(v);
    expect(s.winner).toBeNull();
    expect(hooks(v).moves(s)).toEqual([recall]);
    for (const invalid of [{...recall,from},{...recall,to:ahead},{...recall,to:far},{...recall,to:{row:0,col:4}}])
      expect(hooks(v).play(s,invalid).valid).toBe(false);
    const first = await adapter.play(s,recall);
    expect(first.turn).toBe('black');
    expect(first.winner).toBeNull();
    expect(first.history[0].text).toContain('收回棋盒');
    expect(first.data).toMatchObject({visual:{hands:{white:{token:1}}}});
    expect(first.pieces).toHaveLength(2);
    const second = await adapter.play(first,{action:'recall',to:{row:0,col:4}});
    const deploy = await adapter.play(second,{action:'deploy-white-0',to:from});
    expect(deploy.pieces).toContainEqual(v.pieces[0]);
    expect(deploy.data).toMatchObject({visual:{hands:{white:{token:0},black:{token:1}}}});
    expect(second.data).toMatchObject({visual:{hands:{white:{token:1},black:{token:1}}}});
    expect(s.pieces).toEqual(v.pieces);
  });

  it('reserves the IDs of boxed pieces and restores the most recently returned one first',async()=>{
    const p = fixture(), spec = p.rules.visual!;
    spec.recall = true;
    spec.hands.black.token = 1;
    p.pieces[0].id = 'hand-1';
    p.pieces.push({id:'top',side:'white',type:'token',...ahead});
    const bot = customAdapter(p);
    const a = await bot.play(initialState(p),{action:'recall',to:from});
    const b = await bot.play(a,{action:'deploy-black-0',to:far});
    expect(b.pieces.at(-1)!.id).not.toBe('hand-1');
    const c = await bot.play(b,{action:'recall',to:ahead});
    const d = await bot.play(c,{action:'recall',to:far});
    const e = await bot.play(d,{action:'deploy-white-0',to:from});
    expect(e.pieces.at(-1)!.id).toBe('top');
    const f = await bot.play(e,{action:'deploy-black-0',to:far});
    const g = await bot.play(f,{action:'deploy-white-0',to:ahead});
    expect(g.pieces.at(-1)!.id).toBe('hand-1');
  });

  it('matches movement, capture and bot hooks in a chess variation with double steps and rotating directions',async()=>{
    const p = asVisual(TEMPLATES[0]), h = hooks(p), s = initialState(p);
    expect(h.moves(s)).toHaveLength(20);
    const played = await customAdapter(p).play(s,{from:{row:6,col:1},to:{row:4,col:1}});
    expect(played.turn).toBe('black');
    expect(h.moves(played)).toContainEqual({from:{row:1,col:4},to:{row:3,col:4}});
    const pawn = played.pieces.find(pc=>pc.col===1 && pc.row===4)!;
    expect(visualHints({...p,pieces:played.pieces},pawn,'capture')).toEqual([]);
    const capture = {row:3,col:0};
    const reply = await customAdapter(p).play(played,{from:{row:1,col:0},to:capture});
    expect(visualHints({...p,pieces:reply.pieces},pawn,'capture')).toEqual([capture]);
    expect(played.pieces.some(pc=>pc.id==='white-6-1' && pc.row===4)).toBe(true);
  });

  it('blocks holes, even on a ray with jump enabled, and supports explicit leaps',()=>{
    const p = fixture();
    const move = p.rules.visual!.pieces.token.move;
    move.distance = 4;
    move.jump = true;
    p.board.holes = [ahead];
    const h = hooks(p),s = initialState(p);
    expect(h.play(s,{from,to:ahead}).valid).toBe(false);
    expect(h.play(s,{from,to:far}).valid).toBe(false);
    expect(visualHints(p,p.pieces[0])).not.toContainEqual(far);
    move.offsets = [{row:-2,col:0}];
    expect(h.play(s,{from,to:far}).valid).toBe(false);
    move.dirs = [];
    expect(h.play(s,{from,to:far}).valid).toBe(true);
    expect(h.moves(s)).toContainEqual({from,to:far});
    expect(visualHints(p,p.pieces[0])).toContainEqual(far);
  });

  it('separates ranged, disabled and jump captures and returns captured pieces to hand',()=>{
    const p = fixture(), rule = p.rules.visual!.pieces.token;
    p.pieces[1] = {...p.pieces[1],...ahead};
    rule.events.push({when:'death',effect:'hand'});
    const h = hooks(p),s = initialState(p);
    rule.mode='none';
    expect(h.play(s,{from,to:ahead}).valid).toBe(false);
    rule.mode='ranged';
    const attack = h.play(s,{from,to:ahead});
    expect(attack.pieces).toEqual([p.pieces[0]]);
    expect(attack.winner).toBeNull();
    const after = {...s,...attack} as GameState;
    const view = h.view(after);
    const card = view.zones![0].items[0];
    expect(card.count).toBe(1);
    expect(customMoveControls(view,card.action).hints()).toContainEqual(far);
    const deploy = h.play(after,{action:card.action,to:far});
    expect(deploy.pieces).toHaveLength(2);
    expect(deploy.pieces![1]).toMatchObject({id:'b',side:'black',...far});
    expect(h.view({...after,...deploy} as GameState).zones).toEqual([]);
    rule.mode='jump';
    const jumping = h.play(s,{from,to:far});
    expect(jumping.pieces).toEqual([{...p.pieces[0],...far}]);
    expect(h.play(s,{from,to:ahead}).valid).toBe(false);
    rule.mode='separate';
    rule.capture.dirs=[0];
    expect(h.play(s,{from,to:ahead}).valid).toBe(false);
  });

  it('transfers a captured piece to each successive captor with its type and identity intact',async()=>{
    const source = fixture();
    source.pieceTypes.push({id:'p',name:'兵',symbol:'兵',shape:'chess'});
    source.pieces.push({id:'pawn',side:'black',type:'p',...ahead});
    const p = asVisual(source);
    p.ui.handSides = ['white','black'];
    p.rules.visual!.captureToHand = true;
    const adapter = customAdapter(p), h = hooks(p), s = initialState(p);
    const first = await adapter.play(s,{from,to:ahead});
    expect(first.turn).toBe('black');
    expect(first.pieces).toEqual([{...p.pieces[0],...ahead},p.pieces[1]]);
    expect(first.history[0].text).toContain('兵转入己方棋盒');
    expect(h.view(first).zones).toMatchObject([{owner:'white',items:[
      {count:1,piece:{side:'white',type:'p'},action:'deploy-white-1'}
    ]}]);
    expect(h.play(first,{action:'deploy-white-1',to:far}).valid).toBe(false);
    const back = {row:1,col:3};
    const reply = await adapter.play(first,{from:{row:0,col:4},to:back});
    const drop = {action:'deploy-white-1',to:far};
    expect(h.moves(reply)).toContainEqual(drop);
    const placed = await adapter.play(reply,drop);
    expect(placed.pieces.at(-1)).toEqual({id:'pawn',side:'white',type:'p',...far});
    expect(h.view(placed).zones).toEqual([]);
    const retaken = await adapter.play(placed,{from:back,to:far});
    expect(h.view(retaken).zones).toMatchObject([{owner:'black',items:[
      {count:1,piece:{side:'black',type:'p'},action:'deploy-black-1'}
    ]}]);
    const retreat = await adapter.play(retaken,{from:ahead,to:from});
    const restored = await adapter.play(retreat,{action:'deploy-black-1',to:ahead});
    expect(restored.pieces.at(-1)).toEqual(source.pieces[2]);
    expect(h.view(restored).zones).toEqual([]);
    expect(h.view(first).zones![0].items[0].count).toBe(1);
    expect(s.pieces).toEqual(source.pieces);
  });

  it.each(['ranged','jump'] as const)('handles %s captures with a single box and a bonus action',async mode=>{
    const p = fixture(), spec = p.rules.visual!;
    p.ui.handSides = ['white'];
    p.pieces.push({id:'target',side:'black',type:'token',...ahead});
    spec.captureToHand = true;
    spec.pieces.token.mode = mode;
    spec.pieces.token.events = [{when:'capture',effect:'again'},{when:'death',effect:'hand'}];
    const adapter = customAdapter(p), h = hooks(p);
    const taken = await adapter.play(initialState(p),{from,to:mode==='jump'?far:ahead});
    expect(taken.pieces[0]).toEqual({...p.pieces[0],...(mode==='jump'?far:from)});
    expect(taken.turn).toBe('white');
    expect(h.view(taken).zones).toMatchObject([{owner:'white',items:[{count:1}]}]);
    const placed = await adapter.play(taken,{action:'deploy-white-0',to:ahead});
    expect(placed.pieces.at(-1)).toEqual({id:'target',side:'white',type:'token',...ahead});
    expect(placed.turn).toBe('black');
    expect(h.view(placed).zones).toEqual([]);
  });

  it('gives explicit death returns priority and keeps death effects on the original owner',()=>{
    const source = fixture();
    source.pieceTypes.push({id:'q',name:'后',shape:'token',symbol:'后'});
    const p = asVisual(source), spec = p.rules.visual!;
    p.pieces[1] = {...p.pieces[1],...ahead};
    p.ui.handSides = ['white','black'];
    spec.captureToHand = true;
    const h = hooks(p), s = initialState(p), move = {from,to:ahead};
    spec.pieces.token.events = [{when:'death',effect:'hand'}];
    expect(h.play(s,move).data).toHaveProperty('visual.hands',{white:{},black:{token:1}});
    spec.pieces.token.events = [{when:'death',effect:'promote',type:'q'}];
    const promoted = h.play(s,move);
    expect(promoted.winner).toBeNull();
    expect(h.view({...s,...promoted} as GameState).zones).toMatchObject([
      {owner:'black',items:[{count:1,piece:{type:'q'}}]}
    ]);
    spec.pieces.token.events = [{when:'death',effect:'win'}];
    expect(h.play(s,move).winner).toBe('black');
    spec.pieces.token.events = [{when:'death',effect:'lose'}];
    expect(h.play(s,move).winner).toBe('white');
  });

  it('ignores all hand operations, reserves and prompts for an absent box',async()=>{
    const p = fixture(), spec = p.rules.visual!;
    p.pieces[1] = {...p.pieces[1],...ahead};
    p.ui.handSides = [];
    spec.captureToHand = spec.recall = true;
    spec.hands.black.token = 5;
    spec.infinite = {white:['token'],black:[]};
    spec.pieces.token.events = [
      {when:'start',effect:'hand'}, {when:'move',effect:'hand'}, {when:'death',effect:'hand'}
    ];
    const h = hooks(p), s = initialState(p);
    expect(s.pieces).toEqual(p.pieces);
    expect(h.view(s).zones).toEqual([]);
    expect(h.view(s).message).not.toContain('棋盒');
    expect(h.moves(s).some(m=>m.action)).toBe(false);
    expect(h.play(s,{action:'recall',to:from}).valid).toBe(false);
    expect(h.play(s,{action:'deploy-white-0',to:far}).valid).toBe(false);
    expect(await customAdapter(p).evaluate(s,'white')).toBe(0);
    const taken = h.play(s,{from,to:ahead});
    expect(taken.pieces).toEqual([{...p.pieces[0],...ahead}]);
    expect(taken.winner).toBe('white');
    expect(taken.message).not.toContain('棋盒');
    expect(taken.data).toHaveProperty('visual.hands',spec.hands);
  });

  it('removes a victim normally unless capture transfer is enabled for the attacking side',()=>{
    const p = fixture(), spec = p.rules.visual!;
    p.pieces[1] = {...p.pieces[1],...ahead};
    const h = hooks(p), move = {from,to:ahead};
    const traditional = h.play(initialState(p),move);
    expect(traditional.winner).toBe('white');
    expect(traditional.data).toHaveProperty('visual.hands',spec.hands);
    spec.captureToHand = true;
    p.ui.handSides = ['black'];
    expect(h.play(initialState(p),move)).toEqual(traditional);
    p.ui.handSides = ['white'];
    const won = h.play(initialState(p),move);
    expect(won.winner).toBe('white');
    expect(won.data).toMatchObject({visual:{hands:{white:{token:1}}}});
  });

  it('triggers once on entry, limits repeat bonuses, handles turn start and preserves identities',async()=>{
    const p = fixture(),rule = p.rules.visual!.pieces.token;
    p.regions = [{id:'goal',name:'区域',tag:'',color:'#123456',cells:[ahead,far]}];
    rule.events = [{when:'enter',region:'goal',effect:'again'}];
    const adapter = customAdapter(p);
    const s = initialState(p);
    const first = await adapter.play(s,{from,to:ahead});
    expect(first.turn).toBe('white');
    expect(first.pieces[0].id).toBe('a');
    const second = await adapter.play(first,{from:ahead,to:far});
    expect(second.turn).toBe('black');
    expect(s.pieces).toEqual(p.pieces);
    rule.events = [{when:'start',effect:'hand'}];
    const opening = initialState(p);
    expect(opening.pieces).toEqual([p.pieces[1]]);
    expect(hooks(p).view(opening).zones![0].owner).toBe('white');
    expect(p.pieces).toHaveLength(2);
  });

  it('offers legal promotion choices and preserves identity across a selected capture',()=>{
    const p=fixture();
    p.pieceTypes.push({id:'queen',name:'后',shape:'token',symbol:'Q'},{id:'rook',name:'车',shape:'token',symbol:'R'});
    const v=asVisual(p);
    v.pieces[0].row=1;
    v.rules.visual!.pieces.token.events=[{when:'edge',effect:'promote',type:'queen',alternatives:['rook']}];
    const project=validateProject(JSON.parse(JSON.stringify(v)));
    const h=hooks(project),s=initialState(project);
    const move={from:{row:1,col:3},to:{row:0,col:4}};
    expect(h.moves(s).filter(m=>m.to.row===0&&m.to.col===4).map(m=>m.visualPromotion)).toEqual(['queen','rook']);
    expect(h.play(s,move).valid).toBe(false);
    expect(h.play(s,{...move,visualPromotion:'token'}).valid).toBe(false);
    expect(h.play(s,{...move,visualPromotion:'rook'}).pieces![0]).toMatchObject({id:'a',type:'rook'});
    v.pieceTypes=v.pieceTypes.filter(t=>t.id!=='queen');
    expect(asVisual(v).rules.visual!.pieces.token.events).toEqual([{when:'edge',effect:'promote',type:'rook'}]);
  });

  it('resolves deployment choices in trigger order and rejects invalid alternatives',()=>{
    const v=asVisual(structuredClone(TEMPLATES[0]));
    v.ui.handSides=['white'];
    const spec=v.rules.visual!;
    spec.hands.white.p=1;
    const events=spec.pieces.p.events;
    const h=hooks(v);
    expect(events).toEqual([{when:'edge',effect:'promote',type:'q',alternatives:['r','b','n']}]);
    v.pieces=v.pieces.filter(p=>p.row!==0);
    events.unshift({when:'deploy',effect:'promote',type:'r',alternatives:['b']});
    const action='deploy-white-'+v.pieceTypes.findIndex(t=>t.id==='p');
    const s=initialState(v);
    const drop={action,to:{row:0,col:3}};
    expect(h.play(s,{...drop,visualPromotion:'n'}).pieces?.some(p=>p.row===0&&p.type==='n')).toBe(true);
    expect(h.play(s,{action,to:ahead,visualPromotion:'n'}).valid).toBe(false);
    events.push({when:'edge',effect:'promote',type:'b'});
    expect(h.play(s,drop).pieces?.some(p=>p.row===0&&p.type==='b')).toBe(true);
    events[0].alternatives=['r'];
    expect(()=>validateProject(v)).toThrow(/升变/);
  });

  it('handles promotion and death events and evaluates turn starts for both sides',()=>{
    const p = fixture();
    p.pieceTypes.push({id:'queen',name:'后',shape:'token',symbol:'Q'});
    const v = asVisual(p);
    v.pieces[0].row=1;
    v.rules.visual!.pieces.token.events=[{when:'edge',effect:'promote',type:'queen'}];
    const h = hooks(v),s = initialState(v);
    const arrival = h.play(s,{from:{row:1,col:3},to:{row:0,col:3}});
    expect(arrival.pieces![0]).toMatchObject({id:'a',type:'queen'});
    v.rules.visual!.pieces.token.events=[{when:'death',effect:'win'}];
    expect(h.play(s,{from:{row:1,col:3},to:{row:0,col:4}}).winner).toBe('black');
    v.rules.visual!.pieces.token.events=[{when:'start',effect:'promote',type:'queen'}];
    const promoted = initialState(v);
    expect(promoted.pieces.map(pc=>pc.type)).toEqual(['queen','token']);
    expect(h.play(promoted,{from:{row:1,col:3},to:{row:0,col:3}}).pieces!.map(pc=>pc.type)).toEqual(['queen','queen']);
  });

  it('uses hex topology for directional and fixed-offset moves including odd rows',()=>{
    const p = fixture();
    p.board.pattern='hex';
    p.pieces[0].row=3;
    const v = asVisual(p,'checker');
    expect(validateProject(v).rules.visual!.pieces.token.move.dirs.sort()).toEqual([0,1,2,3,4,5]);
    expect(visualHints(v,v.pieces[0])).toHaveLength(6);
    v.rules.visual!.pieces.token.move={dirs:[],offsets:[{row:-1,col:1}],distance:1,jump:false};
    const expected = createBoardTopology(v.board).step(v.pieces[0],1);
    expect(visualHints(v,v.pieces[0])).toEqual([expected]);
    expect(hooks(v).moves(initialState(v))).toEqual([{from:ahead,to:expected}]);
  });
});


describe('horse leg blocking',()=>{
  it.each(['white','black'] as const)('checks both long axes for %s, including capture and preview',side=>{
    for(const engine of ['xiangqi','chess']){
      const p=asVisual(TEMPLATES.find(t=>t.rules.engine===engine)!);
      // Deliberately partial movement fixtures omit both royals.
      if (engine==='xiangqi') p.rules.visual!.match!.setup=false;
      const enemy=side==='white'?'black':'white';
      const horse={id:'horse',type:'n',side,...from};
      const target={row:2,col:4};
      p.pieces=[horse,{id:'leg',type:'p',side,...ahead},
        {id:'victim',type:'p',side:enemy,...target},
        {id:'other-leg',type:'p',side:enemy,row:4,col:4}];
      const saved=validateProject(JSON.parse(JSON.stringify(p)));
      const state={...initialState(saved),turn:side};
      const moves=hooks(saved).moves(state).filter(m=>m.from?.row===4&&m.from.col===3).map(m=>m.to);
      expect(moves).toHaveLength(engine==='xiangqi'?4:8);
      expect(moves).toContainEqual({row:5,col:1});
      expect(moves.some(t=>t.row===target.row&&t.col===target.col)).toBe(engine==='chess');
      expect(visualHints(saved,horse,'capture')).toEqual(engine==='chess'?[target]:[]);
      expect(visualHints(saved,horse,'move')).toHaveLength(engine==='xiangqi'?4:7);
      expect(visualHints(saved,horse,'legal')).toEqual(moves);
      const rule=saved.rules.visual!.pieces.n;
      rule.mode='separate';
      rule.capture={...rule.move,conditions:undefined,blockHorseLeg:engine!=='xiangqi'};
      const changed=visualHints(saved,horse,'legal');
      expect(changed.some(t=>t.row===target.row&&t.col===target.col)).toBe(engine==='xiangqi');
    }
  });
});

describe('landing and path conditions',()=>{
  it('matches both sides of the built-in xiangqi opening for horses, elephants and cannons',()=>{
    const p = asVisual(TEMPLATES[5]);
    for (const piece of p.pieces.filter(pc=>['n','b','c'].includes(pc.type))) {
      const expected = xiangqiLegalMoves(p.pieces,piece.side,piece).map(m=>m.to);
      const actual = visualHints(p,piece,'legal');
      expect(actual).toHaveLength(expected.length);
      expect(actual).toEqual(expect.arrayContaining(expected));
    }
  });

  it.each(['white','black'] as const)('prevents a %s elephant crossing the river or jumping a blocked eye',side=>{
    const p = asVisual(TEMPLATES[5]);
    p.rules.visual!.match!.setup=false; // Geometry only, no generals on this board.
    p.rules.firstTurn = side;
    const enemy = side==='white'?'black':'white';
    const row = side==='white'?5:4;
    const step = side==='white'?1:-1;
    const origin = {row,col:4};
    const target = {row:row+2*step,col:6};
    const eye = {row:row+step,col:5};
    const elephant = {id:'elephant',type:'b',side,...origin};
    p.pieces = [elephant,{id:'target',type:'p',side:enemy,...target}];
    const h = hooks(p);
    expect(visualHints(p,elephant,'move')).toEqual([{row:target.row,col:2}]);
    expect(visualHints(p,elephant,'capture')).toEqual([target]);
    expect(h.play(initialState(p),{from:origin,to:target}).valid).toBe(true);
    p.pieces.push({id:'screen',type:'p',side,...eye});
    expect(visualHints(p,elephant,'capture')).toEqual([]);
    expect(h.play(initialState(p),{from:origin,to:target}).valid).toBe(false);
    p.pieces.pop();
    p.board = {...p.board,holes:[eye]};
    expect(visualHints(p,elephant,'capture')).toEqual([]);
  });

  it.each(['white','black'] as const)('uses exactly one physical screen of either color for a %s cannon',side=>{
    const p = asVisual(TEMPLATES[5]);
    p.rules.visual!.match!.setup=false; // Geometry only, no generals on this board.
    p.rules.firstTurn = side;
    const enemy = side==='white'?'black':'white';
    const origin = {row:3,col:0};
    const cannon = {id:'cannon',type:'c',side,...origin};
    const to = {row:3,col:5};
    const beyond = {row:3,col:7};
    const screen = {row:3,col:2};
    p.pieces = [cannon,{id:'target',type:'r',side:enemy,...to},
      {id:'farther',type:'b',side:enemy,...beyond}];
    expect(visualHints(p,cannon,'capture')).toEqual([beyond]);
    for (const color of [side,enemy] as const) {
      p.pieces[3] = {id:'screen',type:'p',side:color,...screen};
      const saved = validateProject(JSON.parse(JSON.stringify(p)));
      const h = hooks(saved), s = initialState(saved);
      expect(visualHints(saved,cannon,'capture')).toEqual([to]);
      expect(visualHints(saved,cannon,'move').filter(c=>c.row===3)).toEqual([{row:3,col:1}]);
      expect(h.moves(s).filter(m=>m.from?.col===0 && m.from.row===3).map(m=>m.to))
        .toEqual(visualHints(saved,cannon,'legal'));
      expect(h.play(s,{from:origin,to:screen}).valid).toBe(false);
      expect(h.play(s,{from:origin,to:beyond}).valid).toBe(false);
      expect(h.play(s,{from:origin,to}).pieces).toContainEqual({...cannon,...to});
    }
  });

  it('counts intervening pieces, applies allegiance and type to every screen and excludes the destination',()=>{
    const p = fixture();
    p.pieces[1] = {...p.pieces[1],row:0,col:3};
    p.pieces.push({id:'screen',side:'white',type:'token',...ahead},
      {id:'second',side:'black',type:'token',...far});
    const rule = p.rules.visual!.pieces.token;
    rule.mode = 'separate';
    rule.capture = {dirs:[2],distance:24,offsets:[{row:-4,col:0}],jump:true};
    const to = {row:0,col:3};
    const capture = ()=>visualHints(p,p.pieces[0],'capture');
    expect(capture()).toEqual([far,to]);
    rule.capture.jump = false;
    expect(capture()).toEqual([]);
    rule.capture.path = {op:'eq',count:1,side:'friend',type:'token'};
    expect(capture()).toEqual([far]);
    rule.capture.path.side = 'enemy';
    expect(capture()).toEqual([]);
    rule.capture.path = {op:'min',count:2};
    expect(capture()).toEqual([to]);
    rule.capture.path.side = 'friend';
    expect(capture()).toEqual([]);
    rule.capture.path = {op:'max',count:1};
    rule.capture.jump = true;
    expect(capture()).toEqual([far]);
    rule.move = {dirs:[2],distance:24,jump:false,offsets:[],path:{op:'eq',count:2}};
    expect(visualHints(p,p.pieces[0],'move')).toEqual([{row:1,col:3}]);
    p.pieceTypes.push({id:'other',name:'石',symbol:'石',shape:'token'});
    p.pieces[2].type = 'other';
    rule.capture.path.type = 'token';
    expect(visualHints(asVisual(p),p.pieces[0],'capture')).toEqual([]);
  });

  it('evaluates all or any relative tests on a black hex ray, including empty, absent and off-board cells',()=>{
    const base = fixture();
    base.board.pattern = 'hex';
    const p = asVisual(base,'cells');
    p.rules.firstTurn = 'black';
    const origin = {row:3,col:3};
    const mover = {id:'mover',type:'token',side:'black' as const,...origin};
    const topology = createBoardTopology(p.board);
    const to = topology.step(origin,4,2);
    const test = topology.step(origin,4);
    const other = topology.step(origin,3);
    p.pieces = [mover,{id:'a',type:'token',side:'white',...test},{id:'b',type:'token',side:'black',...other}];
    const rule = p.rules.visual!.pieces.token;
    rule.move = {dirs:[1],distance:2,offsets:[],jump:true,conditions:[{
      to:{row:-2,col:2},cells:[{row:-1,col:1,kind:'enemy'},{row:0,col:1,kind:'friend'}]
    }]};
    const condition = rule.move.conditions![0];
    const hints = ()=>visualHints(p,mover,'move');
    expect(hints()).toEqual([to]);
    expect(hooks(p).play(initialState(p),{from:origin,to}).valid).toBe(true);
    condition.cells = [{row:-1,col:1,kind:'type',type:'token'},{row:0,col:1,kind:'notType',type:'token'}];
    expect(hints()).toEqual([]);
    condition.any = true;
    expect(hints()).toEqual([to]);
    condition.cells = [{row:-1,col:1,kind:'occupied'}];
    expect(hints()).toEqual([to]);
    condition.cells = [{row:0,col:2,kind:'empty'}];
    expect(hints()).toEqual([to]);
    p.board.holes = [topology.step(origin,3,2)];
    expect(hints()).toEqual([]);
    condition.cells = [{row:0,col:5,kind:'notType',type:'token'}];
    expect(hints()).toEqual([]);
  });

  it('checks conditions on first-step and jump landings and gives captures priority over ordinary moves',()=>{
    const p = fixture();
    p.pieces[0].row = 6;
    const mover = p.pieces[0];
    const rule = p.rules.visual!.pieces.token;
    const condition = {to:{row:-2,col:0},cells:[{row:0,col:1,kind:'occupied' as const}]};
    rule.doubleStep = true;
    rule.move.conditions = [condition];
    expect(visualHints(p,mover,'move')).not.toContainEqual(from);
    p.pieces.push({id:'support',type:'token',side:'white',row:6,col:4});
    expect(visualHints(p,mover,'move')).toContainEqual(from);
    rule.mode = 'jump';
    rule.capture.conditions = [condition];
    rule.capture.skip = [condition.to]; // Ordinary ray exclusions are dormant in jump mode.
    p.pieces[1] = {...p.pieces[1],row:5,col:3};
    rule.move = {dirs:[],distance:1,jump:false,offsets:[condition.to]};
    expect(visualHints(p,mover,'move')).toEqual([]);
    expect(visualHints(p,mover,'capture')).toEqual([from]);
    p.pieces.pop();
    expect(visualHints(p,mover,'move')).toEqual([from]);
    expect(visualHints(p,mover,'capture')).toEqual([]);
  });
});
