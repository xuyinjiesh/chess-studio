import type { BoardTopology } from './board-geometry';
import type { Cell, GameState, Move, Piece, Project, RuleResult, Side } from './model';

// Only the fixed, build-time module is used outside the sandbox.
export default function visualGame(project:Project, state:GameState, topology:BoardTopology): {
  drops(index:number,blocked?:Map<number,string>):Iterable<Move>;
  placement(to:Cell,type:string):{error?:string;hits?:Piece[];ends?:Piece[]};
  play(move: Move): RuleResult;
  moves(): Move[];
  promotionOptions(move:Move): string[];
  evaluate(side: Side): number;
  setupIssue():string|undefined;
  initial(): Required<Pick<RuleResult,'pieces'|'data'|'winner'|'turn'>>;
  targets(piece:Piece, preview?:'move'|'capture', blocked?:Map<number,string>): Map<number,{to:Cell;victim?:Piece}>;
};
