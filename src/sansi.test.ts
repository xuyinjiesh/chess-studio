import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { initialState } from './engine';
import { validateProject, type GameState, type Move, type Piece, type Project, type RuleResult, type Side } from './model';
import { validateCustomView } from './custom-play';
import { customAdapter } from './bot-custom';
import { searchGame } from './bot-search';
import { galleryCover } from './gallery-cover';
import { filterEntries, validateCatalog } from './gallery-format';

const project=validateProject(JSON.parse(readFileSync(new URL('../public/gallery/sansi/v1/project.json',import.meta.url),'utf8')));
type Data={phase:string;hp:Record<Side,number>;hands:Record<Side,{id:string;face:number;used:boolean}[]>;pending?:{card:number;kind:string;selected?:string[];chain?:unknown};offer?:string[];serial:number};
const hooks=new Function(project.rules.code+'\nreturn {onMove,getLegalMoves,getGameView,evaluate,inside:ssInside,deck:ssDeck,protection:ssProtection};')() as {
  onMove:(s:GameState,m:Move,p:Project)=>RuleResult;getLegalMoves:(s:GameState)=>Move[];getGameView:(s:GameState)=>Record<string,unknown>;
  evaluate:(s:GameState,side:Side)=>number;inside:(c:{row:number;col:number})=>boolean;
  deck:{id:string;blue:boolean;faces:string[]}[];protection:(s:GameState)=>Set<string>;
};
const data=(s:GameState)=>s.data as unknown as Data;
const p=(n:number,side:Side,row:number,col:number):Piece=>({id:`${side}-${n}-${row}-${col}`,type:n?'sansi-'+n:'sansi-god',side,row,col});
const button=(action:string):Move=>({action,to:{row:4,col:4}});
const place=(action:string,row:number,col:number):Move=>({action,to:{row,col}});
const move=(from:number[],to:number[],action='control'):Move=>({action,from:{row:from[0],col:from[1]},to:{row:to[0],col:to[1]}});
function game(kind?:string,pieces:Piece[]=project.pieces):GameState {
  return {...initialState(project),pieces:structuredClone(pieces),data:{phase:'play',hp:{white:5,black:5},serial:0,hands:{
    white:['create-fuse','control-create','wild-control'].map(id=>({id,face:0,used:false})),
    black:['fuse-control','control-fuse','wild-create'].map(id=>({id,face:0,used:false})),
  },...(kind?{pending:{card:0,kind}}:{})}};
}
function play(s:GameState,m:Move):GameState {
  const original=structuredClone(s),r=hooks.onMove(s,m,project);
  expect(s).toEqual(original);expect(r.valid,r.message).toBe(true);
  validateProject({...project,pieces:r.pieces});
  const next={...s,pieces:r.pieces!,turn:r.turn!,winner:r.winner??null,data:r.data!,history:[...s.history,{...m,side:s.turn,text:r.message!}]};
  expect(next.pieces.every(hooks.inside)).toBe(true);
  return next;
}
const invalid=(s:GameState,m:Move)=>expect(hooks.onMove(s,m,project).valid).toBe(false);
const scenario=(kind:string,extras:Piece[])=>game(kind,[...project.pieces,...extras]);
function view(s:GameState) { return validateCustomView({...hooks.getGameView(s),moves:hooks.getLegalMoves(s)},project); }

describe('三思棋发布、选牌与回合',()=>{
  it('publishes a self-contained attributed project with an 82-cell board and generated cover',()=>{
    const entries=validateCatalog(JSON.parse(readFileSync(new URL('../public/gallery/index.json',import.meta.url),'utf8'))).entries;
    const entry=entries.find(e=>e.id==='sansi')!;
    expect(filterEntries(entries,'三思棋','')).toContainEqual(entry);expect(entry.author).toContain('大卷');
    expect(entry.sources?.[0].url).toContain('154700');
    expect(project.rules.code).toBe(readFileSync(new URL('../scripts/rules/sansi.js',import.meta.url),'utf8'));
    expect(readFileSync(new URL('../public/gallery/sansi/v1/cover.svg',import.meta.url),'utf8')).toBe(galleryCover(project));
    expect(project.regions[0].cells).toHaveLength(18);
    expect(Array.from({length:100},(_,i)=>({row:Math.floor(i/10),col:i%10})).filter(hooks.inside)).toHaveLength(82);
    expect(project.regions[0].cells.every(c=>!hooks.inside(c))).toBe(true);
    expect(project.pieces).toHaveLength(2);expect(project.pieces.every(hooks.inside)).toBe(true);
    expect(project.pieceTypes).toHaveLength(7);
    expect(hooks.deck).toHaveLength(12);expect(hooks.deck.filter(c=>c.blue)).toHaveLength(6);
  });
  it('draws nine, alternates six picks with color quotas, and lets each side choose a common face',()=>{
    for (const random of [0,0.4,0.999]) {
      const mock=vi.spyOn(Math,'random').mockReturnValue(random);
      let s:GameState;try{s=play(initialState(project),button('deal'));}finally{mock.mockRestore();}
      expect(new Set(data(s).offer).size).toBe(9);expect(view(s).zones).toHaveLength(3);
      for(let i=0;i<6;i++) {expect(s.turn).toBe(i%2?'black':'white');const moves=hooks.getLegalMoves(s);expect(moves.length).toBeGreaterThan(0);s=play(s,moves[0]);}
      expect(data(s).phase).toBe('faces');
      for(const side of ['white','black'] as const) expect(data(s).hands[side].filter(c=>hooks.deck.find(d=>d.id===c.id)?.blue)).toHaveLength(side==='white'?1:2);
      s=play(s,button('face-1'));expect(s.turn).toBe('black');s=play(s,button('face-0'));
      expect(s.turn).toBe('white');expect(data(s).phase).toBe('play');
      expect(data(s).hands.white.every(c=>c.face===1)).toBe(true);expect(data(s).hands.black.every(c=>c.face===0)).toBe(true);
      invalid(s,button('deal'));expect(view(s).zones?.flatMap(z=>z.items)).toHaveLength(6);
    }
  });
  it('rejects over-quota picks, invalid starts, void cells, and malformed state',()=>{
    let s=play(initialState(project),button('deal'));
    const blue=hooks.getLegalMoves(s).find(m=>hooks.deck.find(c=>c.id===m.action?.slice(6))?.blue)!;
    s=play(s,blue);s=play(s,hooks.getLegalMoves(s)[0]);
    const secondBlue=data(s).offer!.find(id=>hooks.deck.find(c=>c.id===id)?.blue)!;
    invalid(s,button('draft-'+secondBlue));invalid(initialState(project),place('deal',0,0));
    invalid({...initialState(project),pieces:[]},button('deal'));
    expect(hooks.onMove(initialState(project),button('deal'),{...project,board:{...project.board,rows:9}}).valid).toBe(false);
    const malformed=game();data(malformed).hands.white[0].id='bogus';expect(hooks.getLegalMoves(malformed)).toEqual([]);invalid(malformed,button('use-0'));
  });
  it('flips used cards once, switches only after three cards, and opens the opponent hand',()=>{
    let s=game();
    for(const i of [1,0,2]) {
      s=play(s,button('use-'+i));expect(s.turn).toBe('white');
      s=play(s,button('burn'));expect(data(s).hands.white[i]).toMatchObject({face:1,used:true});
      if(i!==2) {expect(s.turn).toBe('white');invalid(s,button('use-'+i));invalid(s,button('rest-keep'));}
    }
    expect(s.turn).toBe('black');expect(data(s).hands.black.every(c=>!c.used)).toBe(true);
    s=play(s,button('rest-keep'));expect(s.turn).toBe('white');expect(data(s).hands.white.every(c=>!c.used&&c.face===1)).toBe(true);
  });
  it('caps rest healing, supports either global flip choice, and cancels before effects without consuming cards',()=>{
    for(const action of ['rest-keep','rest-flip']) {
      const s=game();data(s).hp.white=4;const next=play(s,button(action));
      expect(data(next).hp.white).toBe(5);expect(data(next).hands.white.every(c=>c.face===(action==='rest-flip'?1:0))).toBe(true);
    }
    expect(data(play(game(),button('rest-keep'))).hp.white).toBe(5);
    let s=play(game(),button('use-2'));expect(data(s).pending?.kind).toBe('wild');
    s=play(s,button('choose-create'));expect(data(s).pending?.kind).toBe('create');s=play(s,button('cancel'));
    expect(data(s).pending).toBeUndefined();expect(data(s).hands.white[2]).toMatchObject({face:0,used:false});
  });
});

describe('三思棋创造、同环融合与移动',()=>{
  it('creates in both rings but never at the god, occupied spaces, void, far away, or beyond eight dice',()=>{
    const s=game('create');
    expect(play(s,place('create',7,2)).pieces).toContainEqual(expect.objectContaining({type:'sansi-1',side:'white',row:7,col:2}));
    expect(play(s,place('create',6,3)).pieces).toContainEqual(expect.objectContaining({type:'sansi-1',row:6,col:3}));
    for(const [r,c] of [[8,1],[5,4],[9,0],[1,8]]) invalid(s,place('create',r,c));
    const full=scenario('create',Array.from({length:8},(_,i)=>p(1,'white',5,i)));invalid(full,place('create',7,2));
  });
  it('fuses two or more same-ring dice, retains any source square, recycles dice and flips the card',()=>{
    let s=scenario('fuse',[p(1,'white',7,1),p(1,'white',7,2),p(2,'white',8,2)]);
    s=play(s,place('pick-fuse',7,1));s=play(s,place('pick-fuse',7,2));s=play(s,place('pick-fuse',8,2));
    expect(view(s).actions.filter(a=>a.move.action==='finish-fuse')).toHaveLength(3);
    const next=play(s,place('finish-fuse',7,2));expect(next.pieces.filter(p=>p.type!=='sansi-god')).toHaveLength(1);
    expect(next.pieces).toContainEqual(expect.objectContaining({type:'sansi-4',row:7,col:2}));expect(data(next).hands.white[0].face).toBe(1);
    expect(data(next).pending).toBeUndefined();
  });
  it('prevents mixed rings, excessive sums and singleton fusions; supports deselection and cancellation',()=>{
    let s=scenario('fuse',[p(3,'white',7,1),p(3,'white',7,2),p(1,'white',6,2)]);
    s=play(s,place('pick-fuse',7,1));invalid(s,place('finish-fuse',7,1));invalid(s,place('pick-fuse',6,2));
    s=play(s,place('pick-fuse',7,2));invalid(s,place('finish-fuse',7,3));
    s=play(s,place('pick-fuse',7,2));expect(data(s).pending?.selected).toHaveLength(1);
    s=play(s,button('cancel'));expect(s.pieces).toHaveLength(5);
    const tooLarge=scenario('fuse',[p(4,'white',7,1),p(3,'white',7,2)]);expect(hooks.getLegalMoves(tooLarge).map(m=>m.action)).toEqual(['burn']);
  });
  it('uses guard immobility, shield/god jumps, blocked rook rays and the 田 knight pattern',()=>{
    invalid(scenario('control',[p(1,'white',4,4)]),move([4,4],[4,5]));
    const shield=scenario('control',[p(2,'white',4,4),p(1,'black',4,5)]);
    expect(play(shield,move([4,4],[4,6])).pieces).toContainEqual(expect.objectContaining({type:'sansi-2',row:4,col:6}));
    invalid(shield,move([4,4],[4,5]));invalid(shield,move([4,4],[4,7]));
    expect(play(game('control'),move([8,1],[6,3])).pieces.find(p=>p.id==='white-god')).toMatchObject({row:6,col:3});
    const rook=scenario('control',[p(3,'white',4,4),p(1,'black',4,6)]);invalid(rook,move([4,4],[4,7]));invalid(rook,move([4,4],[3,3]));
    expect(play(rook,move([4,4],[4,5])).turn).toBe('white');
    const knight=scenario('control',[p(4,'white',4,4),p(1,'black',3,3)]);
    expect(hooks.getLegalMoves(knight).filter(m=>m.from?.row===4&&m.from.col===4).map(m=>m.to)).toEqual(expect.arrayContaining([{row:2,col:2},{row:2,col:6},{row:6,col:2},{row:6,col:6}]));
    expect(play(knight,move([4,4],[2,2])).pieces.some(p=>p.row===3&&p.col===3)).toBe(false);
    invalid(knight,move([4,4],[2,3]));
  });
});

describe('三思棋战骰技能与胜负',()=>{
  it('triggers guard lines on creation, ignores enemy blockers, and does not persist after that action',()=>{
    const s=game('create',[p(0,'white',5,3),p(0,'black',3,5),p(1,'white',3,7),p(4,'black',3,4)]);
    const next=play(s,place('create',3,3));expect(data(next).hp.black).toBe(4);
    expect(next.pieces.some(p=>p.type==='sansi-4')).toBe(false);
    const still=game('control',next.pieces);data(still).hp.black=4;
    expect(data(play(still,move([5,3],[6,3]))).hp.black).toBe(4);
  });
  it('cancels a line that would injure a friendly unit while leaving placement valid',()=>{
    const s=game('create',[p(0,'white',5,3),p(0,'black',3,5),p(1,'white',3,7),p(5,'white',3,4)]);
    const next=play(s,place('create',3,3));expect(data(next).hp.black).toBe(5);expect(next.pieces).toHaveLength(5);
  });
  it('protects up to two eligible neighbors, excludes shields/masters, and overloads at three',()=>{
    const shield=p(2,'black',4,5),one=p(1,'black',3,5),two=p(5,'black',4,6),third=p(3,'black',5,6),otherShield=p(2,'black',5,5),master=p(6,'black',3,6);
    const s=scenario('control',[shield,one,two,otherShield,master]);
    expect([...hooks.protection(s)]).toEqual(expect.arrayContaining([one.id,two.id]));
    expect(hooks.protection(s).has(shield.id)).toBe(false);expect(hooks.protection(s).has(master.id)).toBe(false);
    s.pieces=s.pieces.filter(p=>p.id!==otherShield.id&&p.id!==master.id);s.pieces.push(third);expect(hooks.protection(s).size).toBe(0);
  });
  it('resolves shield coverage before simultaneous casualties and leaves protected pieces alive',()=>{
    const s=game('control',[p(0,'white',8,1),p(0,'black',3,4),p(4,'white',5,3),p(2,'black',4,5)]);
    const next=play(s,move([5,3],[3,5]));expect(data(next).hp.black).toBe(5);
    expect(next.pieces.some(p=>p.type==='sansi-2')).toBe(false);
  });
  it('extends chariot–chariot attacks to both board edges, including diagonals; guard links stay bounded',()=>{
    const s=game('control',[p(0,'white',8,1),p(0,'black',3,8),p(3,'white',4,6),p(3,'white',3,3),p(1,'black',3,1)]);
    const next=play(s,move([4,6],[3,6]));expect(data(next).hp.black).toBe(4);expect(next.pieces.some(p=>p.row===3&&p.col===1)).toBe(false);
    const diagonal=game('control',[p(0,'white',8,1),p(0,'black',2,2),p(3,'white',4,5),p(3,'white',6,6)]);
    expect(data(play(diagonal,move([4,5],[4,4]))).hp.black).toBe(4);
    const bounded=game('control',[p(0,'white',8,1),p(0,'black',3,8),p(3,'white',4,6),p(1,'white',3,3)]);
    expect(data(play(bounded,move([4,6],[3,6]))).hp.black).toBe(5);
  });
  it('deals two from knight movement and fusion, cancels friendly splash, and wins immediately at zero HP',()=>{
    const s=game('control',[p(0,'white',8,1),p(0,'black',3,4),p(4,'white',5,3)]);
    expect(data(play(s,move([5,3],[3,5]))).hp.black).toBe(3);
    const friendly=structuredClone(s);friendly.pieces.push(p(1,'white',2,5));expect(data(play(friendly,move([5,3],[3,5]))).hp.black).toBe(5);
    data(s).hp.black=2;const won=play(s,move([5,3],[3,5]));expect(won.winner).toBe('white');expect(hooks.getLegalMoves(won)).toEqual([]);invalid(won,button('use-1'));
    let fusion=game('fuse',[p(0,'white',5,3),p(0,'black',2,3),p(2,'white',3,3),p(2,'white',3,4)]);
    fusion=play(fusion,place('pick-fuse',3,3));fusion=play(fusion,place('pick-fuse',3,4));fusion=play(fusion,place('finish-fuse',3,3));expect(data(fusion).hp.black).toBe(3);
  });
  it('supports sword rays and adjacent jumps, turning chains and early stop, without reversing or long-distance jumps',()=>{
    const s=scenario('control',[p(5,'white',5,3),p(1,'black',4,3),p(1,'black',3,4),p(2,'black',6,3)]);
    invalid(s,move([5,3],[2,3]));
    const first=play(s,move([5,3],[3,3]));expect(data(first).pending?.chain).toBeTruthy();expect(data(first).hands.white[0].used).toBe(false);
    invalid(first,move([3,3],[5,3],'jump'));invalid(first,button('cancel'));
    const second=play(first,move([3,3],[3,5],'jump'));expect(second.pieces.filter(p=>p.type==='sansi-1')).toHaveLength(0);expect(data(second).pending).toBeUndefined();
    expect(data(play(first,button('end-jump'))).hands.white[0].used).toBe(true);
    const distant=scenario('control',[p(5,'white',5,3),p(1,'black',3,3)]);invalid(distant,move([5,3],[2,3]));
  });
  it('keeps shielded jumped pieces alive, permits friendly jumps without damage and protects no master',()=>{
    const s=scenario('control',[p(5,'white',5,3),p(1,'black',4,3),p(2,'black',4,4)]);
    const next=play(s,move([5,3],[3,3]));expect(next.pieces.some(p=>p.type==='sansi-1')).toBe(true);
    const friendly=scenario('control',[p(5,'white',5,3),p(1,'white',4,3)]);expect(play(friendly,move([5,3],[3,3])).pieces).toHaveLength(4);
  });
  it('requires master mode declaration and applies only that mode during movement',()=>{
    const s=game('control',[p(0,'white',8,1),p(0,'black',3,4),p(6,'white',5,3)]);
    invalid(s,move([5,3],[3,5]));expect(view(s).choices).toHaveLength(5);
    for(const mode of [2,3,4,5]) expect(hooks.getLegalMoves(s).some(m=>m.action==='as-'+mode)).toBe(true);
    expect(data(play(s,move([5,3],[3,5],'as-2'))).hp.black).toBe(5);
    expect(data(play(s,move([5,3],[3,5],'as-4'))).hp.black).toBe(3);
    expect(play(s,move([5,3],[3,5],'as-4')).pieces.some(p=>p.type==='sansi-6')).toBe(true);
    const passive=game('create',[p(0,'white',5,3),p(0,'black',3,5),p(6,'white',3,7)]);
    expect(data(play(passive,place('create',3,3))).hp.black).toBe(4);
  });
});

describe('三思棋界面与电脑完整流程',()=>{
  it('validates all views and generated moves through draft, setup, multiple turns and fusion selection',()=>{
    let s=initialState(project);let seed=124;
    for(let i=0;i<100&&!s.winner;i++) {
      const original=structuredClone(s);const v=view(s),moves=hooks.getLegalMoves(s);expect(moves.length).toBeGreaterThan(0);expect(s).toEqual(original);
      for(const m of moves) expect(hooks.onMove(s,m,project).valid,JSON.stringify(m)).toBe(true);
      expect(v.actions.length).toBeLessThanOrEqual(16);expect(Number.isFinite(hooks.evaluate(s,'white'))).toBe(true);
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;s=play(s,moves[seed%moves.length]);
    }
    expect(data(s).phase).toBe('play');
    let fusion=scenario('fuse',[p(1,'white',7,1),p(2,'white',7,2),p(3,'white',8,2)]);
    for(let i=0;i<3;i++) {view(fusion);const moves=hooks.getLegalMoves(fusion);for(const m of moves)expect(hooks.onMove(fusion,m,project).valid).toBe(true);fusion=play(fusion,moves[0]);}
  });
  it('lets the AI complete every setup stage and identify an immediate god kill',async()=>{
    const adapter=customAdapter(project);let s=initialState(project);
    for(let i=0;i<9;i++) {const result=await searchGame(adapter,s,{timeMs:120,maxDepth:1,maxNodes:300});expect(result.move).toBeTruthy();s=play(s,result.move!);}
    expect(data(s).phase).toBe('play');
    const win=game('control',[p(0,'white',8,1),p(0,'black',3,4),p(4,'white',5,3)]);data(win).hp.black=2;
    const result=await searchGame(adapter,win,{timeMs:1000,maxDepth:2,maxNodes:5000});expect(play(win,result.move!).winner).toBe('white');
  });
});
