import type {Project} from './model';
import type {PieceRule,RangeRule} from './visual-schema';

export function visualIntransitiveCopy(base:Project):Project {
  const step=():RangeRule=>({dirs:[0,1,2,3,4,5,6,7],distance:1,jump:false,offsets:[]});
  const beats=(target:string):PieceRule=>({
    action:'move',move:step(),mode:'same',capture:step(),
    targets:{mode:'only',types:[target]},events:[{when:'enter',ownership:'enemy',effect:'win'}]
  });
  return {...base,
    regions:base.regions.map(r=>({...r,owner:r.id==='blue-base'?'white':r.id==='red-base'?'black':undefined})),
    rules:{...base.rules,code:'',visual:{
      hands:{white:{},black:{}},match:{stuck:'lose',quiet:100,showCounts:true},
      pieces:{rock:beats('scissors'),scissors:beats('paper'),paper:beats('rock')}
    }}
  };
}
