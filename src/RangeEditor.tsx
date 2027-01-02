import {useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode} from 'react';
import {Check, Copy, Expand, Move, Minus, Plus, RotateCcw, SlidersHorizontal, X} from 'lucide-react';
import {sameCell, type Cell, type PieceType, type Project} from './model';
import type {ConditionCell, PathRule, RangeRule} from './visual-schema';
import {adjacentPreset, horsePreset, rangePoint, rayAt, setStepLimit, splitRange, togglePoint, toggleUnlimited} from './range-map';
import {copySymmetric, editableRange, groupAt, midpointPreset, pathConflict, setGroup, toggleCondition, tooManyConditions, type Symmetry} from './range-conditions';

type RangeProps={
  range:RangeRule;hex:boolean;icon:ReactNode;caption:string;types:PieceType[];board:Project['board'];
  onChange:(next:RangeRule)=>void;jumpOnly?:boolean;
  clearFirstStep?:()=>void;
  copyMove?:()=>void;
};

const brushes={
  empty:['空','必须为空'],occupied:['有','必须有子'],friend:['己','己方棋子'],enemy:['敌','敌方棋子'],
  notFriend:['非己','不能为己方'],notEnemy:['非敌','不能为敌方'],
  type:['是','指定棋种'],notType:['非','排除棋种']
} as const;
type Brush=keyof typeof brushes;

function describe(c:Cell,hex:boolean){
  const {dir,distance}=rayAt(c,hex);
  if(dir>=0){
    const names=hex?['右','右上','左上','左','左下','右下']:['右','右上','上','左上','左','左下','下','右下'];
    return names[dir]+distance+' 格';
  }
  return (hex?'q ':'列 ')+c.col+'，'+(hex?'r ':'行 ')+c.row;
}

type MapProps=RangeProps & {
  radius:number;editing:boolean;target?:Cell;
  select:(c?:Cell)=>void;paint:(c:Cell)=>void;
};

function minimumScreens(range:RangeRule){
  return range.path&&range.path.op!=='max'?range.path.count:0;
}

function RangeMap({hex,range,radius,icon,onChange,caption,jumpOnly,clearFirstStep,editing,target,select,paint,types}:MapProps){
  const n=2*radius+1;
  const cells=Array.from({length:n*n},(_,i)=>({row:Math.floor(i/n)-radius,col:i%n-radius}))
    .filter(c=>!hex||Math.abs(c.row+c.col)<=radius);
  const group=target&&groupAt(range,target);
  const ray=target&&rayAt(target,hex);
  return <div className={'pi-map'+(hex?' pi-map-hex':'')+(editing?' is-editing':'')} style={{'--map-size':n} as CSSProperties}
    role="group" aria-label={caption+'落点图'}>
    {cells.map(c=>{
      const {row,col}=c;
      const key=row+','+col;
      const style=hex?{left:(col+row/2+radius)*100/n+'%',top:(row+radius)*100/n+'%'}:undefined;
      if(!row&&!col)return <span key={key} style={style} className="pi-center">{icon}</span>;
      const {dir,distance,active,limit}=rangePoint(range,c,hex,jumpOnly);
      const firstOnly=!!clearFirstStep&&row===-2&&col===0&&!active;
      const edge=!editing&&distance===radius&&limit>radius;
      const landing=active||firstOnly;
      const tooClose=!jumpOnly&&active&&distance<=limit&&distance<=minimumScreens(range);
      const marked=landing&&groupAt(range,c);
      const selected=target&&sameCell(c,target);
      const field=group?.cells.find(p=>sameCell(p,c));
      const detail=field?brushes[field.kind][1]+(types.find(t=>t.id===field.type)?.name??''):
        selected?'当前落点':firstOnly?'仅首步':edge?(limit===24?'无限格':'最远 '+limit+' 格'):'';
      const label=describe(c,hex)+(detail?' · '+detail:'');
      const disabled=editing?!target&&!landing:firstOnly?false:jumpOnly?(dir<0||distance!==2):!active&&range.offsets.length>=64&&distance>1&&distance>limit;
      const along=ray&&dir>=0&&dir===ray.dir&&distance<ray.distance;
      return <button key={key} aria-pressed={landing} aria-label={label} aria-current={selected?'true':undefined}
        title={label+(tooClose?' · 间隔不足':'')+(marked?' · 有条件':'')+(landing?' · 右键编辑条件':'')} style={style} disabled={disabled}
        data-too-close={tooClose||undefined} data-field={field?.kind} data-conditioned={marked?'true':undefined}
        className={[Math.abs(col+row)%2?'pi-odd':'',edge?'pi-edge':firstOnly?'pi-first':'',along?'pi-along':''].join(' ')}
        onContextMenu={e=>{
          if(!landing)return;
          e.preventDefault();e.stopPropagation();select(c);
        }}
        onClick={()=>{
          if(editing)return !target?select(c):selected?select():paint(c);
          if(firstOnly)return clearFirstStep?.();
          onChange(edge&&limit===24?toggleUnlimited(range,[dir],hex):togglePoint(range,c,hex,jumpOnly));
        }}>
        {field?<strong>{brushes[field.kind][0]}</strong>:selected?<Check size={16}/>:edge?<b>{limit===24?'∞':limit}</b>:<i/>}
      </button>;
    })}
  </div>;
}

function PathSettings({range,onChange,types,caption}:RangeProps){
  const {path,jump}=range;
  const [expanded,setExpanded]=useState(false);
  const custom=path&&(expanded||path.op!=='eq'||path.count!==1||path.side||path.type);
  const value=custom?'custom':path?'one':jump?'jump':'clear';
  const change=(next:PathRule)=>onChange({...range,jump:false,path:next});
  return <>
    <label className="pi-path">沿途
      <select aria-label={caption+'沿途阻塞'} value={value} onChange={e=>{
        const choice=e.target.value;
        setExpanded(choice==='custom');
        if(choice==='custom')change(path??{op:'eq',count:2});
        else onChange({...range,jump:choice==='jump',path:choice==='one'?{op:'eq',count:1}:undefined});
      }}>
        <option value="clear">不可越子</option>
        <option value="jump">任意越子</option>
        <option value="one">恰隔一子</option>
        <option value="custom">自定义数量</option>
      </select>
    </label>
    {path&&custom&&<div className="pi-path-custom">
      <select aria-label="数量关系" value={path.op} onChange={e=>change({...path,op:e.target.value as PathRule['op']})}>
        <option value="eq">恰好</option><option value="min">至少</option><option value="max">至多</option>
      </select>
      <select aria-label="沿途棋子数量" value={path.count} onChange={e=>change({...path,count:Number(e.target.value)})}>
        {Array.from({length:23},(_,i)=><option key={i} value={i}>{i} 枚</option>)}
      </select>
      <select aria-label="沿途棋子阵营" value={path.side??''} onChange={e=>change({...path,side:e.target.value as PathRule['side']||undefined})}>
        <option value="">任意阵营</option><option value="friend">仅己方</option><option value="enemy">仅敌方</option>
      </select>
      <select aria-label="沿途棋子类型" value={path.type??''} onChange={e=>change({...path,type:e.target.value||undefined})}>
        <option value="">任意棋种</option>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <small>只统计起点和落点之间的棋子，每枚都须符合筛选。</small>
    </div>}
  </>;
}

function RangePresets({range,hex,caption,onChange,jumpOnly}:RangeProps){
  const axes=hex
    ? [{label:'横向',group:[0,3]},{label:'右斜',group:[1,4]},{label:'左斜',group:[2,5]}]
    : [{label:'横竖',group:[0,2,4,6]},{label:'斜向',group:[1,3,5,7]}];
  const all=Array.from({length:hex?6:8},(_,i)=>i);
  const {unlimited}=splitRange(range);
  const adjacent=adjacentPreset(range,hex);
  const horse=horsePreset(range);
  const preset=(dirs:number[])=>onChange({dirs,distance:1,jump:false,offsets:[]});
  return <div className="pi-presets" role="group" aria-label={caption+'预设'}>
    {jumpOnly?<button aria-pressed={range.dirs.length===all.length}
      onClick={()=>preset(all)}><Move size={14}/>全向跳吃</button>:<>
      <label className="pi-infinite">
        <input type="checkbox" checked={adjacent.checked} disabled={adjacent.disabled}
          onChange={()=>onChange(adjacent.next)}/>全向一步
      </label>
      {!hex&&<label className="pi-infinite">
        <input type="checkbox" checked={horse.checked} disabled={horse.disabled}
          onChange={()=>onChange(horse.next)}/>马步
      </label>}
    </>}
    {axes.map(({label,group})=>jumpOnly
      ? <button key={label} onClick={()=>preset(group)}>{label}跳吃</button>
      : <label className="pi-infinite" key={label}>
        <input type="checkbox" checked={group.every(d=>unlimited.includes(d))}
          onChange={()=>onChange(toggleUnlimited(range,group,hex))}/>{label}无限格
      </label>)}
  </div>;
}

export function RangeEditor(props:RangeProps){
  const {hex,caption,jumpOnly,types,clearFirstStep}=props;
  const range=editableRange(props.range,hex);
  const [large,setLarge]=useState(false);
  const [editing,setEditing]=useState(false);
  const [selection,setSelection]=useState<Cell>();
  const [brush,setBrush]=useState<Brush>('empty');
  const [pieceType,setPieceType]=useState('');
  const [symmetry,setSymmetry]=useState<Symmetry>('all');
  const [feedback,setFeedback]=useState('');
  const scroll=useRef<HTMLDivElement>(null);
  const farView=large&&editing;
  const maxDistance=Math.max(4,props.board.rows-1,props.board.cols-1,
    ...range.offsets.map(c=>rayAt(c,hex).distance),
    ...(range.conditions??[]).flatMap(g=>[g.to,...g.cells].map(c=>rayAt(c,hex).distance)));
  const radius=farView?Math.min(maxDistance,23):large?4:jumpOnly?2:3;
  useLayoutEffect(()=>{
    const viewport=scroll.current;
    if(!viewport||!farView)return;
    viewport.scrollLeft=(viewport.scrollWidth-viewport.clientWidth)/2;
    viewport.scrollTop=(viewport.scrollHeight-viewport.clientHeight)/2;
  },[farView,radius]);
  const r=splitRange(range);
  const beyond=range.offsets.filter(c=>rayAt(c,hex).distance>radius).length;
  const finite=r.dirs.some(d=>!r.unlimited.includes(d));
  const path=!jumpOnly&&(r.unlimited.length>0||finite&&(r.distance>1||!!r.path));
  const minimum=path?minimumScreens(range):0;
  const hasLanding=(to:Cell)=>rangePoint(range,to,hex,jumpOnly).active
    ||!!clearFirstStep&&to.row===-2&&!to.col;
  const target=editing&&selection&&hasLanding(selection)&&rayAt(selection,hex).distance<=radius?selection:undefined;
  const targetPoint=target&&rangePoint(range,target,hex,jumpOnly);
  const tooClose=targetPoint&&targetPoint.distance<=targetPoint.limit&&targetPoint.distance<=minimum;
  const group=target&&groupAt(range,target);
  const typed=brush==='type'||brush==='notType';
  const type=types.find(t=>t.id===pieceType)?.id??types[0]?.id;
  const mirror=group&&copySymmetric(range,group,symmetry,hex,jumpOnly);
  const total=range.conditions?.filter(g=>hasLanding(g.to)).length??0;
  const note=total?total+' 个落点有条件':minimum?'沿线至少相距 '+(minimum+1)+' 格':r.unlimited.length?'点击 ∞ 取消该方向的无限格':'点击格子增删落点';

  function select(to?:Cell){
    setSelection(to);setEditing(true);setFeedback('');
  }
  function onChange(next:RangeRule,message=''){
    if(tooManyConditions(next)){
      setFeedback('条件格已达上限，每个落点最多 64 格，合计最多 512 格。');
      return;
    }
    setFeedback(message);
    props.onChange(next);
  }
  function paint(c:Cell){
    if(!target)return;
    const field:ConditionCell={...c,kind:brush,...(typed?{type}:{})};
    onChange(toggleCondition(range,target,field));
  }
  const editor={...props,range,onChange};
  return <div className="pi-range">
    <div className="pi-line">
      <h3><Move size={15}/>{caption}</h3>
      <div className="pi-range-actions">
        {editing?<button className="pi-link" onClick={()=>{setEditing(false);setFeedback('');}}><Check size={14}/>完成</button>:<>
          {props.copyMove&&<button className="pi-link" aria-label="复制移动范围" title="复制移动范围和条件，之后可独立修改" onClick={props.copyMove}><Copy size={13}/>同移动</button>}
          <button className="pi-link" onClick={()=>select()}><SlidersHorizontal size={13}/>编辑条件</button>
          <button className="pi-link" aria-label={'清空'+caption} title={'清空'+caption} onClick={()=>onChange({dirs:[],distance:1,jump:false,offsets:[]})}><RotateCcw size={13}/>清空</button>
        </>}
      </div>
    </div>
    {editing&&<div className="pi-instructions">
      {target?<><strong>{describe(target,hex)}</strong>点格子添加条件，再点移除<button className="pi-link" onClick={()=>select()}>换落点</button></>:
        !range.dirs.length&&!range.unlimited?.length&&(!range.offsets.length||jumpOnly)?'请先点完成，添加落点后再设置条件。':
        '选择一个绿色落点，再标出需要检查的格子。'}
    </div>}
    <div className={'pi-drawing'+(large?' pi-large':'')}>
      <div ref={scroll} className={farView?'pi-scroll-map':'pi-inline-map'}>
        <RangeMap {...editor} radius={radius} editing={editing} target={target} select={select} paint={paint}/>
      </div>
      {editing?<div className="pi-presets pi-tools" role="group" aria-label={caption+'条件笔'}>
        {(['empty','occupied','friend','enemy','notFriend','notEnemy'] as const).map(kind=>
          <button key={kind} aria-pressed={brush===kind} onClick={()=>setBrush(kind)}>
            <strong aria-hidden="true" data-field={kind}>{brushes[kind][0]}</strong>{brushes[kind][1]}
          </button>)}
        <select aria-label="棋种条件" value={typed?brush:''} onChange={e=>setBrush(e.target.value as Brush)}>
          <option value="" disabled>棋种条件</option><option value="type">指定棋种</option><option value="notType">排除棋种</option>
        </select>
        {typed&&<select aria-label="条件棋种" value={type} onChange={e=>setPieceType(e.target.value)}>
          {types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
        </select>}
      </div>:<RangePresets {...editor}/>}
    </div>
    <div className="pi-line pi-note">
      <span>{farView?'滚动查看更远的格子':editing?(target?'右键其他落点可直接切换':'有角标的落点已设置条件'):note}</span>
      <button className="pi-link" aria-expanded={large} onClick={()=>setLarge(!large)}>
        <Expand size={12}/>{large?'收起':beyond?'图外 '+beyond+' 格':'展开'}
      </button>
    </div>
    {editing&&group&&<>
      <div className="pi-chips pi-condition-chips">
        {group.cells.map(c=><button key={c.row+','+c.col} title="移除此条件" onClick={()=>onChange(toggleCondition(range,group.to,c))}>
          {describe(c,hex)} · {brushes[c.kind][1]}{types.find(t=>t.id===c.type)?.name}<X size={11}/>
        </button>)}
      </div>
      <div className="pi-combine">
        {group.cells.length>1&&<select aria-label="条件关系" value={group.any?'any':'all'}
          onChange={e=>onChange(setGroup(range,{...group,any:e.target.value==='any'}))}>
          <option value="all">全部满足</option><option value="any">任一满足</option>
        </select>}
        <select aria-label="对称方式" value={symmetry} onChange={e=>setSymmetry(e.target.value as Symmetry)}>
          <option value="all">{hex?'十二向对称':'八向对称'}</option><option value="rotate">{hex?'六向旋转':'四向旋转'}</option>
          <option value="horizontal">左右镜像</option><option value="vertical">上下镜像</option>
        </select>
        {mirror&&<button disabled={!mirror.count} title="替换对称落点的条件，可撤销"
          onClick={()=>onChange(mirror.next,'已复制到 '+mirror.count+' 个对称落点')}>应用到 {mirror.count} 格</button>}
      </div>
    </>}
    {feedback&&<p className="pi-note" role="status">{feedback}</p>}
    {!jumpOnly&&!hex&&!editing&&<div className="pi-shortcuts">
      {(['horse','eye'] as const).map(id=>{
        const preset=midpointPreset(range,id);
        return preset.visible&&<label key={id} className="pi-check">
          <input type="checkbox" checked={preset.checked} onChange={()=>onChange(preset.next)}/>{id==='horse'?'蹩马腿':'塞象眼'}
        </label>;
      })}
    </div>}
    {!jumpOnly&&<div className="pi-limits">
      {finite&&!editing&&<div className="pi-distance">
        <span>最远</span>
        <div className="pi-stepper">
          <button aria-label="减少步数" disabled={r.distance===1} onClick={()=>onChange(setStepLimit(range,r.distance-1,hex))}><Minus size={13}/></button>
          <output aria-label="最大步数">{r.distance} 格</output>
          <button aria-label="增加步数" disabled={r.distance===23} onClick={()=>onChange(setStepLimit(range,r.distance+1,hex))}><Plus size={13}/></button>
        </div>
      </div>}
      {path&&<PathSettings {...editor}/>}
    </div>}
    {tooClose?<p className="pi-warning">沿途放不下 {minimum} 枚棋子，请选更远的落点或调整沿途数量。</p>:
      path&&group&&pathConflict(range,group,hex)&&
      <p className="pi-warning">条件格与沿途数量冲突，该落点将无法到达。</p>}
    {(editing||range.homeHalf)&&<label className="pi-check pi-double">
      <input type="checkbox" checked={!!range.homeHalf} onChange={e=>onChange({...range,homeHalf:e.target.checked})}/>落点限己方半场
    </label>}
    {large&&!editing&&!jumpOnly&&<ExtraOffsets hex={hex} range={range} onChange={onChange}/>}
  </div>;
}


function ExtraOffsets({hex,range,onChange}:{hex:boolean;range:RangeRule;onChange:(r:RangeRule)=>void}) {
  const [col,setCol] = useState('0'), [row,setRow] = useState('-4');
  const cell = {col:Number(col),row:Number(row)};
  const invalid = !col || !row || !Number.isInteger(cell.col) || !Number.isInteger(cell.row) || (!cell.col&&!cell.row) || range.offsets.length>=64 || rangePoint(range,cell,hex).active;
  return <div className="pi-extra">
    <p className="pi-note">{hex?'使用轴坐标 q / r':'向右和向下为正数'}，范围 −23 至 23。</p>
    <form onSubmit={e=>{e.preventDefault();if(!invalid)onChange(togglePoint(range,cell,hex));}}>
      <label>{hex?'q':'列'}<input required type="number" min={-23} max={23} value={col} onChange={e=>setCol(e.target.value)}/></label>
      <label>{hex?'r':'行'}<input required type="number" min={-23} max={23} value={row} onChange={e=>setRow(e.target.value)}/></label>
      <button disabled={!!invalid}>添加</button>
    </form>
    <div className="pi-chips">{range.offsets.map(c=><button key={c.col+','+c.row} title="删除额外落点"
      onClick={()=>onChange({...range,offsets:range.offsets.filter(p=>!sameCell(p,c))})}>{c.col}, {c.row}<X size={11}/></button>)}</div>
  </div>;
}
