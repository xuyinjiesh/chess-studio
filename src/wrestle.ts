import type {Project} from './model';
import type {RangeRule,PieceRule} from './visual-schema';

export function visualWrestleCopy(base:Project):Project {
  const orth=[0,2,4,6], diagonal=[1,3,5,7];
  const ray=(dirs:number[],distance=1):RangeRule=>({dirs:[...dirs],distance,jump:false,offsets:[]});
  const horse=ray(orth);
  horse.offsets=[-2,-1,1,2].flatMap(row=>[-1,1].map(sign=>({row,col:sign*(3-Math.abs(row))})));
  horse.conditions=horse.offsets.map(to=>({to,cells:[{
    row:Math.abs(to.row)===2?to.row/2:0,col:Math.abs(to.col)===2?to.col/2:0,kind:'notEnemy'
  }]}));
  const elephant=ray(orth);
  elephant.offsets=[-2,2].flatMap(row=>[-2,2].map(col=>({row,col})));
  const both=(move:RangeRule,capture?:RangeRule):PieceRule=>({
    action:'both',drop:{supply:'hand'},move,capture:capture??structuredClone(move),
    mode:capture?'separate':'same',events:[]
  });
  const stock={rook:2,horse:2,cannon:2,elephant:2,advisor:2,king:1,pawn:5};
  return {...base,
    regions:[{id:'center',name:'中心',tag:'center',color:'#ba873c',cells:[{row:1,col:1}]}],
    ui:{...base.ui,handSides:['black','white']},
    rules:{...base.rules,code:'',visual:{
      hands:{white:{...stock},black:{...stock}},
      match:{stuck:'manual',limits:[
        {measure:'own',op:'gte',value:3,action:'place'},
        {measure:'ply',op:'lt',value:1,action:'place',region:'center'}
      ]},
      pieces:{
        rook:both(ray(orth,24)),
        horse:both(horse,{...structuredClone(horse),dirs:[]}),
        cannon:both(ray(orth,24),{...ray([...orth,...diagonal],24),path:{op:'eq',count:1}}),
        elephant:{...both(elephant,{...structuredClone(elephant),dirs:[],jump:true}),mode:'pierce'},
        advisor:both(ray([...orth,...diagonal]),ray(diagonal)),
        king:{...both(ray(orth)),events:[{when:'death',effect:'lose'}]},
        pawn:both(ray(orth))
      }
    }}
  };
}
