import { PieceIcon } from './Board';
import { Modal } from './components';
import { createBoardTopology } from './board-geometry';
import { pieceSymbol, sameCell, type GameState, type Move, type Project } from './model';
import visualGame from './visual-runtime.js';

const chessTargets = ['q','r','b','n'] as const;
export function promotionTargets(project:Project,state:GameState,move:Move) {
  if (move.visualPromotion || move.promotion) return [];
  if (project.rules.visual)
    return visualGame(project,state,createBoardTopology(project.board)).promotionOptions(move);
  if (project.rules.engine==='chess' && move.from && [0,7].includes(move.to.row) &&
      state.pieces.some(p=>p.type==='p' && sameCell(p,move.from!))) return [...chessTargets];
  return [];
}

export function Promotion({project,state,move,onClose,onSelect}:{
  project:Project;state:GameState;move:Move;onClose:()=>void;onSelect:(move:Move)=>void;
}) {
  return <Modal title="选择升变棋子" onClose={onClose}>
    <div className="promotion-grid choose-piece">
      {promotionTargets(project,state,move).map(id=>{
        const t=project.pieceTypes.find(t=>t.id===id);
        return <button key={id} onClick={()=>{
          onClose();
          onSelect(project.rules.visual ? {...move,visualPromotion:id} : {...move,promotion:chessTargets.find(p=>p===id)});
        }}>
          <PieceIcon type={id} side={t?.neutral?'neutral':state.turn} shape={t?.shape} costume={t?.costume} symbol={t&&pieceSymbol(t,state.turn)}/>
          <span>{move.from && state.pieces.some(p=>sameCell(p,move.from!)&&p.type===id)?'不升变':t?.name||id}</span>
        </button>;
      })}
    </div>
  </Modal>;
}
