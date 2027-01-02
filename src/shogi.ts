import type {Project} from './model';
import type {PieceRule,RangeRule,VisualSpec} from './visual-schema';

// Template data only. The editor compiles this with the same runtime as any visual project.
export function shogiTemplate(base:Project):Project {
  const spec:VisualSpec={pieces:{},hands:{white:{},black:{}},captureToHand:true,
    match:{royal:'k',protect:true,mate:true,stuck:'lose',repeat:4,
      pursuit:{check:true,chase:false,warn:false,exempt:[],homeSafe:[],attackers:[],priority:[]}}};
  const p:Project={...base,board:{...base.board,rows:9,cols:9,pattern:'cells',light:'#edcd94',dark:'#edcd94'},
    ui:{...base.ui,handSides:['white','black'],handLayout:'rows',sideLabels:{white:'先手',black:'后手'}},
    rules:{...base.rules,code:'',visual:spec}};
  const orth=[0,2,4,6],diag=[1,3,5,7],gold=[0,1,2,3,4,6];
  function add(id:string,name:string,symbol:string,dirs:number[],rays:number[]=[],baseType?:string){
    const ink=baseType?'#a52619':'#251b13';
    p.pieceTypes.push({id,name,symbol,...(id==='k'?{blackSymbol:'王'}:{}),shape:'token',
      costume:{cut:'shogi',scale:92,font:'kai',white:{fill:'#ffdf9e',ink,edge:'#865327'},
        black:{fill:'#ecc17e',ink,edge:'#664120'}}});
    const move:RangeRule={dirs,distance:1,jump:false,offsets:id==='n'?[{row:-2,col:-1},{row:-2,col:1}]:[],
      ...(rays.length?{unlimited:rays}:{})};
    const rule:PieceRule={move,capture:structuredClone(move),mode:'same',events:[],action:'move'};
    if(baseType){
      rule.capturedAs=baseType;
      const force=spec.pieces[baseType].drop?.excludeRanks||0;
      spec.pieces[baseType].events.push({when:'move',effect:'promote',type:id,camp:{depth:3,optional:true,force}});
    }else if(id!=='k'){
      rule.action='both';
      rule.drop={supply:'hand',...(id==='p'?{uniqueFile:true,noMate:true,excludeRanks:1}:
        id==='l'?{excludeRanks:1}:id==='n'?{excludeRanks:2}:{})};
    }
    spec.pieces[id]=rule;
  }
  add('k','玉将 / 王将','玉',[...orth,...diag]);
  add('r','飞车','飛',[],orth);
  add('b','角行','角',[],diag);
  add('g','金将','金',gold);
  add('s','银将','銀',[2,...diag]);
  add('n','桂马','桂',[]);
  add('l','香车','香',[],[2]);
  add('p','步兵','歩',[2]);
  add('dragon','龙王','龍',diag,orth,'r');
  add('horse','龙马','馬',orth,diag,'b');
  add('ps','成银','全',gold,[],'s');
  add('pn','成桂','圭',gold,[],'n');
  add('pl','成香','杏',gold,[],'l');
  add('tokin','成步','と',gold,[],'p');
  for(const side of ['white','black'] as const){
    const row=(n:number)=>side==='white'?8-n:n;
    ['lnsgkgsnl',' b     r ','ppppppppp'].forEach((line,i)=>[...line].forEach((type,j)=>{
      const col=side==='white'?j:8-j;
      if(type!==' ')p.pieces.push({id:side+'-'+i+'-'+col,side,type,row:row(i),col});
    }));
  }
  return p;
}
