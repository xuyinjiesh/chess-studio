import { hints, initialState } from './engine';
import { sameCell, type Cell, type Piece, type Project } from './model';
import { isVisual, visualTargets } from './visual';

export type PreviewMode = 'legal' | 'move' | 'capture';
export type PreviewCell = Cell & { preview: 'move' | 'capture' };

export function editorPreview(project: Project, piece: Piece, blocked?: Map<number,string>): PreviewCell[] {
  if (!isVisual(project)) {
    // Use the selected side's legal moves, including pins and checks. A
    // position still being set up may not have both kings yet.
    try {
      const state = initialState({...project, rules:{...project.rules, firstTurn:piece.side}});
      const moves = hints(project, state, piece);
      if (blocked && project.rules.engine==='xiangqi' && ['n','c','b','r'].includes(piece.type))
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
