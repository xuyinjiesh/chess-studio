import { describe,expect,it } from 'vitest';
import { Chess,type Square } from 'chess.js';
import { createBoardTopology } from './board-geometry';
import { initialState } from './engine';
import { coord,validateProject,type GameState,type Move,type RuleResult } from './model';
import { TEMPLATES } from './templates';
import { asVisual,visualHints } from './visual';

const cell=(s:string)=>({row:8-Number(s[1]),col:s.charCodeAt(0)-97});
const encode=(move:Move)=>coord(move.from!,8)+coord(move.to,8)+(move.visualPromotion||'');
const decode=(s:string):Move=>({from:cell(s),to:cell(s.slice(2)),visualPromotion:s[4]});
function setup(layout?:string,black=false) {
  const p=asVisual(structuredClone(TEMPLATES[0]));
  if (layout) p.pieces=layout.split(' ').map(id=>({
    id,side:id[0]==='w'?'white':'black',type:id[1],...cell(id.slice(2))
  }));
  if (black) p.rules.firstTurn='black';
  return p;
}

// Use the portable rule source, just as a published game does.
function game(project=setup()) {
  const p=validateProject(JSON.parse(JSON.stringify(project)));
  const hooks=new Function('boardTopology',p.rules.code+'\nreturn {onMove,getLegalMoves,getGameView}')(createBoardTopology(p.board));
  let state=initialState(p);
  const play=(m:Move):RuleResult=>hooks.onMove(structuredClone(state),m,p);
  const moves=():Move[]=>hooks.getLegalMoves(state,p);
  return {
    get state(){return state;},
    get data(){return state.data.visual as {reason?:string;check?:boolean;quiet?:number;positions:string[]};},
    list:()=>moves().map(encode).sort(),
    reject:(s:string)=>expect(play(decode(s)).valid,s).toBe(false),
    at:(s:string)=>state.pieces.find(pc=>coord(pc,8)===s),
    view:()=>hooks.getGameView(state,p),
    run(...sequence:string[]){
      for (const s of sequence) {
        const move=decode(s);
        const r=play(move);
        expect(r.valid,s+' '+r.message).toBe(true);
        state={...state,...r,history:[...state.history,{...move,side:state.turn,text:r.message!}]} as GameState;
      }
    }
  };
}

describe('editable international chess',()=>{
  it('compares every legal choice with the built-in engine across deterministic games',()=>{
    let seed=123;
    for (let run=0;run<4;run++) {
      const ref=new Chess(),g=game();
      for (let n=0;n<65;n++) {
        const moves=ref.moves({verbose:true});
        expect(g.list(),ref.fen()).toEqual(moves.map(m=>m.from+m.to+(m.promotion||'')).sort());
        expect(g.data.check).toBe(ref.isCheck());
        if (!moves.length) break;
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const m=moves[seed%moves.length];
        ref.move(m);
        g.run(m.from+m.to+(m.promotion||''));
        expect(g.state.pieces.every(pc=>ref.get(coord(pc,8) as Square)?.type===pc.type)).toBe(true);
        expect(!!g.state.winner).toBe(ref.isGameOver());
        if (ref.isGameOver()) break;
      }
    }
  },20000);

  it('moves the original partners for either side and either wing, even with b1 attacked',()=>{
    for (const side of ['w','b']) for (const short of [true,false]) {
      const row=side==='w'?1:8;
      const g=game(setup('wke1 wra1 wrh1 bke8 bra8 brh8'+(side==='w'?' brb7':''),side==='b'));
      g.run('e'+row+(short?'g':'c')+row);
      expect(g.at((short?'g':'c')+row)?.id).toBe(side+'ke'+row);
      expect(g.at((short?'f':'d')+row)?.id).toBe(side+'r'+(short?'h':'a')+row);
    }
  });

  it('checks affected squares for castling and retains lost rights after returning',()=>{
    for(const attacker of ['bre7','brf7','brg7','bpe2','wbf1']) {
      const g=game(setup('wke1 wrh1 bka8 '+attacker));
      g.reject('e1g1');
      expect(g.list()).not.toContain('e1g1');
    }
    for(const from of ['e','h']) {
      const g=game(setup('wke1 wrh1 bka8'));
      g.run(from+'1'+from+'2','a8a7',from+'2'+from+'1','a7a8');
      g.reject('e1g1');
      expect(g.data.positions[0]).not.toBe(g.data.positions.at(-1));
    }
  });

  it('requires the immediately preceding double step, removes the right pawn and handles discovered check',()=>{
    const g=game();
    g.run('e2e4','a7a6','e4e5','d7d5');
    expect(g.list()).toContain('e5d6');
    g.run('e5d6');
    expect(g.at('d5')).toBeUndefined();
    expect(g.at('d6')?.id).toBe('white-6-4');
    const b=game(setup('wka1 bkh8 wpf2 bpe4'));
    b.run('f2f4','e4f3');
    expect(b.at('f4')).toBeUndefined();
    const late=game(setup('wka1 bkh8 wpe5 bpd7',true));
    late.run('d7d5','a1a2','h8h7');
    late.reject('e5d6');
    const pinned=game(setup('wkh5 bkh8 wpg5 bpf7 bra5',true));
    pinned.run('f7f5');
    pinned.reject('g5f6');
    expect(pinned.list()).not.toContain('g5f6');
    expect(pinned.data.positions.at(-1)).toBe(game(setup('wkh5 bkh8 wpg5 bpf5 bra5')).data.positions[0]);
  });

  it('filters pins in preview and distinguishes checkmate, stalemate and insufficient material',()=>{
    const p=setup('wke1 wre2 bre8 bka8');
    expect(visualHints(p,p.pieces[1],'legal')).not.toContainEqual(cell('f2'));
    game(p).reject('e2f2');
    const g=game();
    g.run('f2f3','e7e5','g2g4','d8h4');
    expect(g.state.winner).toBe('black');
    expect(g.data.reason).toBe('将死');
    expect(g.list()).toEqual([]);
    expect(game(setup('bka8 wkc6 wqb6',true)).state.winner).toBe('draw');
    for(const rest of ['',' wbc1',' wng1',' wbc1 bbf8'])
      expect(game(setup('wka1 bkh8'+rest)).data.reason).toContain('子力不足');
    expect(game(setup('wka1 bkh8 wbc1 bbc8')).state.winner).toBeNull();
  });

  it('uses configured draw thresholds and resets the clock on a pawn move or capture',()=>{
    const g=game(),cycle=['g1f3','g8f6','f3g1','f6g8'];
    g.run(...cycle);
    expect(g.state.winner).toBeNull();
    g.run(...cycle);
    expect(g.data.reason).toContain('重复 3 次');
    const p=setup();
    p.rules.visual!.match!.quiet=1;
    const clock=game(p);
    clock.run('g1f3','e7e5');
    expect(clock.data.quiet).toBe(0);
    clock.run('f3e5');
    expect(clock.data.quiet).toBe(0);
    clock.run('b8c6','e5f3');
    expect(clock.state.winner).toBe('draw');
    expect(clock.data.reason).toContain('1 回合');
  });

  it('counts repeated cycles on a large board and distinguishes a legal last-move capture',()=>{
    const p=setup();
    p.board.rows=24;p.board.cols=24;
    p.rules.visual!.match={repeat:99};
    p.pieces=p.pieces.filter(t=>['white-7-1','black-0-1'].includes(t.id));
    const g=game(p);
    for(let i=0;i<98;i++) g.run('b1c3','b8c6','c3b1','c6b8');
    expect(g.state.winner).toBe('draw');
    expect(g.data.positions.length).toBe(4);
    const ep=game(setup('wka1 bkh8 wpe5 bpd7',true));
    ep.run('d7d5');
    expect(ep.data.positions.at(-1)).not.toBe(game(setup('wka1 bkh8 wpe5 bpd5')).data.positions[0]);
  });

  it('uses changed capture ranges to determine check, including pinned attackers',()=>{
    const p=setup('wke1 wre2 bre8 bka8');
    const r=p.rules.visual!.pieces.r;
    r.mode='separate';
    r.capture={dirs:[2],distance:24,jump:true,offsets:[]};
    expect(game(p).data.check).toBe(true);
    r.mode='none';
    expect(game(p).data.check).toBe(false);
    const pinned=setup('wke1 wrb1 bkb8 bnb2');
    // The knight on b2 is pinned to its king, yet still attacks d1.
    game(pinned).reject('e1d1');
  });

  it('supports changed pieces, movement, royal and linked offsets without engine IDs',()=>{
    const p=setup('wke1 wnb1 wra1 bkh8');
    const spec=p.rules.visual!;
    spec.match={royal:'n',protect:true};
    spec.pieces.n.specials=[{kind:'link',name:'换防',to:{row:-1,col:0},at:{row:0,col:-1},type:'r',bring:{row:0,col:0},first:true}];
    const g=game(p);
    g.run('b1b2');
    expect(g.at('b1')?.type).toBe('r');
    expect(g.at('b2')?.type).toBe('n');
    expect(g.state.history[0].text).toContain('换防');
    spec.pieces.n.specials[0].type='unknown';
    expect(()=>validateProject(p)).toThrow(/棋种/);
    const trimmed=asVisual(p);
    expect(trimmed.rules.visual!.pieces.n.specials).toEqual([]);
    trimmed.rules.visual!.match!.repeat=1;
    expect(()=>validateProject(trimmed)).toThrow(/重复/);
  });
});
