import type {ActionLimit} from './visual-schema';
import type {Project} from './model';

export const measures={ply:'已走手数',own:'己方数量',enemy:'敌方数量',all:'双方总数'};
export const operators={lt:'少于',eq:'等于',gte:'至少'};
export const actions={place:'落子',move:'移动（不吃子）',capture:'吃子',any:'移动、吃子和落子'};
export function describeLimit(project:Project,l:ActionLimit){
  const name=(id?:string)=>project.pieceTypes.find(t=>t.id===id)?.name||'';
  const area=(id?:string)=>id?'「'+project.regions.find(r=>r.id===id)?.name+'」':'';
  const when=l.measure==='ply'&&l.op==='lt'?'前 '+l.value+' 手':
    area(l.countRegion)+name(l.countType)+measures[l.measure]+operators[l.op]+l.value+' 时';
  return when+'，禁止'+name(l.type)+(l.region?'在'+area(l.region):'')+actions[l.action];
}
