import visualGame from './visual-runtime.js';
import { createBoardTopology } from './board-geometry';
import type { Side } from './model';
import { hints, initialState } from './engine';
import { sameCell, type Cell, type Piece, type Project } from './model';
import { isVisual, visualTargets } from './visual';

export type DropPreview={side:Side;type:string};

export function dropHints(project:Project,stock:DropPreview,blocked?:Map<number,string>):Cell[] {
  const game=visualGame(project,{turn:stock.side,pieces:project.pieces,winner:null,history:[],data:{}},createBoardTopology(project.board));
  const index=project.pieceTypes.findIndex(t=>t.id===stock.type);
  const targets=new Map<number,Cell>();
  for (const {to} of game.drops(index,blocked)) targets.set(to.row*project.board.cols+to.col,to);
  return [...targets.values()];
}

export function dropImpact(project:Project,pieces:Piece[],stock:DropPreview,cell:Cell) {
  return visualGame(project,{turn:stock.side,pieces,winner:null,history:[],data:{}},
    createBoardTopology(project.board)).placement(cell,stock.type);
}

export type PreviewMode = 'legal' | 'move' | 'capture';
export type PreviewCell = Cell & { preview: 'move' | 'capture' };

export function editorPreview(project: Project, piece: Piece, blocked?: Map<number,string>): PreviewCell[] {
  if (!isVisual(project)) {
    // Use the selected side's legal moves, including pins and checks. A
    // position still being set up may not have both kings yet.
    try {
      const state = initialState({...project, rules:{...project.rules, firstTurn:piece.side}});
      const moves = hints(project, state, piece);
      if (blocked && project.rules.engine==='xiangqi')
        visualTargets(project,piece,'legal',blocked);
      // Promotion choices can share a destination.
      const unique = new Map(moves.map(to => [to.row * project.board.cols + to.col, to]));
      return Array.from(unique.values(), to => ({
        ...to, preview:project.pieces.some(p => sameCell(p,to)) ? 'capture' : 'move',
      }));
    } catch {
      // Use the corresponding piece geometry on incomplete classic boards.
    }
  }
  // A jump capture lands on an empty square. Use the actual victim rather
  // than classifying these by the occupant of the destination.
  return Array.from(visualTargets(project,piece,'legal',blocked).values(), ({to,victim}) => ({
    ...to, preview:victim ? 'capture' : 'move',
  }));
}
