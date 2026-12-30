import {describe,expect,it} from 'vitest';
import {validateProject} from './model';
import {boxCount, dealPiece, hasPieceBoxes, pieceBoxSides, setPieceBoxSides, storePiece} from './piece-box';
import {TEMPLATES} from './templates';
import {asVisual} from './visual';

describe('editable piece boxes',()=>{
  const empty={row:3,col:4};
  it('does not allocate empty hands to chess, its visual variants or the blank template',()=>{
    for(const template of TEMPLATES.filter(t=>['chess','xiangqi','blank'].includes(t.id))){
      expect(hasPieceBoxes(template)).toBe(false);
      expect(hasPieceBoxes(asVisual(template))).toBe(false);
    }
    const classic=setPieceBoxSides(TEMPLATES[0],['black']);
    expect(classic.rules.engine).toBe('chess');
    expect(pieceBoxSides(validateProject(classic))).toEqual(['black']);
    expect(hasPieceBoxes(setPieceBoxSides(classic,[]))).toBe(false);
  });
  it('shows legacy hands when the game has supplies, returns or hand rules',()=>{
    const p=asVisual(TEMPLATES[0]), spec=p.rules.visual!;
    spec.hands.white.n=1;
    expect(pieceBoxSides(p)).toEqual(['white','black']);
    const dealt=dealPiece(p,{type:'n',side:'white'},empty);
    expect(pieceBoxSides(validateProject(dealt))).toEqual(['white','black']);
    spec.hands.white.n=0;
    expect(pieceBoxSides(p)).toEqual([]);
    spec.recall=true;
    expect(hasPieceBoxes(p)).toBe(true);
    spec.recall=false;
    spec.pieces.n.events.push({when:'death',effect:'hand'});
    expect(hasPieceBoxes(p)).toBe(true);
    const removed=setPieceBoxSides(p,[]);
    expect(hasPieceBoxes(asVisual(validateProject(removed)))).toBe(false);
    expect(removed.rules.visual!.pieces.n.events).toEqual(spec.pieces.n.events);
  });
  it('removes only the selected stock, preserving the board, undo snapshot and remaining rules',()=>{
    const p=asVisual(TEMPLATES[0]), spec=p.rules.visual!;
    spec.hands.white.n=3;
    spec.hands.black.r=1;
    spec.infinite={black:['n'],white:['r']};
    spec.captureToHand=true;
    spec.recall=true;
    const single=setPieceBoxSides(p,['white']);
    expect(asVisual(validateProject(single))).toEqual(single);
    expect(single.rules.visual).toMatchObject({hands:{white:{n:3},black:{}},infinite:{white:['r'],black:[]},captureToHand:true,recall:true});
    expect(boxCount(single,{type:'n',side:'black'})).toBe(0);
    expect(boxCount(p,{type:'n',side:'black'})).toBe(Infinity);
    expect(p.rules.visual!.hands.black.r).toBe(1);
    const removed=setPieceBoxSides(single,[]);
    expect(pieceBoxSides(validateProject(removed))).toEqual([]);
    expect(removed.rules.visual?.captureToHand).toBeFalsy();
    expect(removed.rules.visual?.recall).toBeFalsy();
    expect(removed.pieces).toEqual(p.pieces);
    const restored=setPieceBoxSides(removed,['white','black']);
    expect(restored.rules.visual!.hands).toEqual({white:{},black:{}});
    expect(restored.rules.visual!.infinite).toEqual({white:[],black:[]});
  });
  it('adds a missing box and transfers the selected piece together',()=>{
    const p=setPieceBoxSides(asVisual(TEMPLATES[0]),[]);
    const stored=storePiece(p,p.pieces[0],'black');
    expect(pieceBoxSides(stored)).toEqual(['black']);
    expect(boxCount(stored,p.pieces[0])).toBe(1);
    expect(pieceBoxSides(p)).toEqual([]);
  });
  it('lets placement games remove and restore bowls without changing engines',()=>{
    const p=setPieceBoxSides(TEMPLATES[1],['white']);
    const black={type:'stone',side:'black'} as const;
    expect(boxCount(p,black)).toBe(0);
    expect(boxCount(asVisual(p),black)).toBe(0);
    expect(boxCount(setPieceBoxSides(p,['white','black']),black)).toBe(Infinity);
    expect(setPieceBoxSides(p,[]).rules).toEqual(TEMPLATES[1].rules);
  });
  it('rejects invalid owners and non-boolean capture options',()=>{
    const p=asVisual(TEMPLATES[0]);
    for(const handSides of [null,'white',['red'],['black','black'],[0]]){
      expect(()=>validateProject({...p,ui:{...p.ui,handSides}})).toThrow(/棋盒/);
    }
    expect(()=>validateProject({...p,rules:{...p.rules,visual:{...p.rules.visual,captureToHand:1}}})).toThrow(/吃子/);
  });
  it('moves a finite piece both ways as immutable editing steps',()=>{
    const p=asVisual(TEMPLATES[0]),piece=p.pieces[0];
    const stored=storePiece(p,piece,piece.side);
    expect(boxCount(p,piece)).toBe(0);
    expect(stored.pieces).toHaveLength(p.pieces.length-1);
    const taken=dealPiece(stored,piece,empty);
    expect(taken.pieces.at(-1)).toMatchObject({...empty,side:piece.side,type:piece.type});
    expect(boxCount(stored,piece)).toBe(1);
    expect(boxCount(taken,piece)).toBe(0);
    expect(()=>dealPiece(taken,piece,{row:2,col:2})).toThrow(/没有/);
    expect(validateProject(taken)).toEqual(taken);
  });
  it('protects occupied cells, holes, wrong owners and full stacks',()=>{
    const p=asVisual(TEMPLATES[0]),piece=p.pieces[0];
    p.board.holes=[empty];
    p.rules.visual!.hands[piece.side][piece.type]=99;
    expect(()=>storePiece(p,piece,'white')).toThrow(/同阵营/);
    expect(()=>storePiece(p,piece,'black')).toThrow(/99/);
    expect(()=>dealPiece(p,piece,piece)).toThrow(/空格/);
    expect(()=>dealPiece(p,piece,empty)).toThrow(/棋盘/);
    expect(p.pieces).toHaveLength(32);
  });
  it('keeps built-in stone games on their own engine and visual infinite stock undiminished',()=>{
    const item={type:'stone',side:'black'} as const;
    for(const game of [TEMPLATES[1],TEMPLATES[2],asVisual(TEMPLATES[1])]){
      const p=dealPiece(game,item,{row:0,col:0});
      expect(boxCount(p,item)).toBe(Infinity);
      const next=storePiece(p,p.pieces.at(-1)!,'black');
      expect(next).toEqual(game);
      expect(validateProject(next).rules.engine).toBe(game.rules.engine);
    }
  });
  it('retains the chosen position on export without changing the v1 format',()=>{
    const p=asVisual(TEMPLATES[0]);
    expect(validateProject(p).ui.handLayout).toBeUndefined();
    for(const handLayout of ['left','right','sides','rows']){
      expect(validateProject({...p,ui:{...p.ui,handLayout}}).ui.handLayout).toBe(handLayout);
    }
    expect(()=>validateProject({...p,ui:{...p.ui,handLayout:'overlay'}})).toThrow(/位置/);
  });
});
