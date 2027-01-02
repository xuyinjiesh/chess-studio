import { useState, type ReactNode } from 'react';
import { ChevronRight, Copy, Crosshair, MapPin, Plus, Route, Trash2 } from 'lucide-react';
import type { Project } from './model';
import type { Area, ConditionalRange, PieceRule, Threat } from './visual-schema';
import { areaName, crossedRiver, facingLine } from './visual';
import { RangeEditor } from './RangeEditor';

type Props={
  project:Project; type:string; rule:PieceRule; icon:ReactNode;
  change:(patch:Partial<PieceRule>)=>void;
};
const uses={both:'移动和吃子',move:'仅移动',capture:'仅吃子'};

export function AreaSelect({project,value,label,change,optional}:{
  project:Project;value?:Area;label:string;change:(area:Area|undefined)=>void;optional?:boolean;
}) {
  const custom=value && 'region' in value ? value:undefined;
  const regions=project.regions;
  return <>
    <label className="pi-line">{label}
      <select aria-label={label} value={value?.kind||''} onChange={e=>{
        const kind=e.target.value as Area['kind']|'';
        if (!kind) return change(undefined);
        if (kind==='inside'||kind==='outside')
          change({kind,region:custom?.region||regions[0].id,mirror:custom?.mirror??true});
        else change({kind});
      }}>
        {optional&&<option value="">不限</option>}
        <option value="palace">己方九宫</option>
        <option value="home">己方半场</option><option value="away">对方半场</option>
        <option value="inside" disabled={!regions.length}>指定区域内</option>
        <option value="outside" disabled={!regions.length}>指定区域外</option>
      </select>
    </label>
    {custom&&<>
      <label className="pi-line">区域<select value={custom.region} onChange={e=>change({...custom,region:e.target.value})}>
        {regions.map(r=><option key={r.id} value={r.id}>{r.name} · {r.cells.length} 格</option>)}
      </select></label>
      <label className="pi-check"><input type="checkbox" checked={!!custom.mirror}
        onChange={e=>change({...custom,mirror:e.target.checked})}/>另一方使用上下镜像区域</label>
    </>}
    {!regions.length&&<p className="pi-note">可在「区域与手牌」绘制自定义区域。</p>}
  </>;
}

type Entry=ConditionalRange|Threat;
function RangeList<T extends Entry>({items,condition,project,icon,make,save,mode}:{
  items:T[];condition?:boolean;mode?:PieceRule['mode'];project:Project;icon:ReactNode;make:(preset:boolean)=>T;save:(items:T[])=>void;
}) {
  const [active,setActive]=useState<number>();
  const hex=project.board.pattern==='hex';
  const caption=condition?'条件走法':'特殊威胁';
  function title(row:Entry) {
    return 'when' in row?areaName(project,row.when)+' · '+uses[row.use]:
      '威胁敌方'+(project.pieceTypes.find(t=>t.id===row.type)?.name||row.type);
  }
  function add(row:T) {
    setActive(items.length);
    save([...items,row]);
  }
  return <details className="vr-fold">
    <summary>{condition?<Route size={15}/>:<Crosshair size={15}/>}{caption}
      <small>{items.length===1?title(items[0]):items.length?items.length+' 条':'无'}</small><ChevronRight size={14}/>
    </summary>
    <p className="pi-note">{condition?'按走子前的位置判断。满足条件时，额外开放下图中的落点。':'只标记威胁，不增加走法。对方走完后，指定棋种不能处在威胁范围内。'}</p>
    {items.map((row,i)=>{
      const edit=(patch:Partial<Entry>)=>save(items.map((x,j)=>j===i?{...x,...patch}:x));
      const open=active===i;
      return <div key={i} className="vr-entry">
        <div className="vr-item">
          <button className="vr-edit" aria-expanded={open} aria-label={'编辑'+caption+(i+1)}
            onClick={()=>setActive(open?undefined:i)}><span><b>{title(row)}</b></span><ChevronRight size={14}/></button>
          <button aria-label={'复制'+caption+(i+1)} title="复制" disabled={items.length>=16}
            onClick={()=>add(structuredClone(row))}><Copy size={14}/></button>
          <button aria-label={'删除'+caption+(i+1)} title="删除" onClick={()=>{
            setActive(undefined);save(items.filter((_,j)=>j!==i));
          }}><Trash2 size={14}/></button>
        </div>
        {open&&<div className="vr-condition">
          {'when' in row?<>
            <AreaSelect project={project} label="起点位于" value={row.when} change={when=>edit({when})}/>
            <label className="pi-line">生效方式<select value={row.use}
              onChange={e=>edit({use:e.target.value as ConditionalRange['use']})}>
              {Object.entries(uses).map(([k,v])=><option key={k} value={k}>{v}</option>)}
            </select></label>
          </>:<label className="pi-line">威胁目标<select value={row.type} onChange={e=>edit({type:e.target.value})}>
            {project.pieceTypes.filter(t=>!t.neutral).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>}
          <RangeEditor types={project.pieceTypes} board={project.board} hex={hex} icon={icon}
            jumpOnly={mode==='jump'&&'when' in row&&row.use==='capture'}
            caption={condition?'附加范围':'威胁范围'} range={row.range} onChange={range=>edit({range})}/>
        </div>}
      </div>;
    })}
    <div className="vr-add">
      <button className="pi-link" disabled={items.length>=16} onClick={()=>add(make(false))}><Plus size={14}/>添加{caption}</button>
      {!hex&&<button disabled={items.length>=16} onClick={()=>add(make(true))}>{condition?'过河横走':'将帅照面'}</button>}
    </div>
  </details>;
}

function PlacementEditor({project,rule,change}:Pick<Props,'project'|'rule'|'change'>) {
  const {rows,cols}=project.board;
  const {limit,homeFile,cells}=rule.placement||{};
  const enabled=project.rules.engine==='xiangqi'||project.rules.visual?.match?.setup;
  const summary=[limit&&'每方最多 '+limit+' 枚',cells&&cells.length+' 格',homeFile&&'分列'].filter(Boolean).join(' · ');
  const all=Array.from({length:rows*cols},(_,i)=>({row:rows-1-Math.floor(i/cols),col:i%cols}));
  function patch(values:Partial<NonNullable<PieceRule['placement']>>) {
    const next={...rule.placement,...values};
    change({placement:next.limit||next.homeFile||next.cells?next:undefined});
  }
  return <details className="vr-fold vr-placement">
    <summary>摆棋限制<small>{summary||'不限'}</small><ChevronRight size={14}/></summary>
    <p className="pi-note">{enabled?'只在开局时检查。':'在「对局规则」开启「检查初始布局」后生效。'}</p>
    <label className="pi-line">每方数量上限
      <select aria-label="每方数量上限" value={limit||0} onChange={e=>patch({limit:Number(e.target.value)||undefined})}>
        <option value="0">不限</option>
        {Array.from({length:Math.max(limit||0,rows*cols)},(_,i)=><option key={i} value={i+1}>{i+1} 枚</option>)}
      </select>
    </label>
    <label className="pi-check"><input type="checkbox" checked={!!homeFile}
      onChange={e=>patch({homeFile:e.target.checked||undefined})}/>己方半场每列最多一枚</label>
    <label className="pi-check"><input type="checkbox" checked={!!cells}
      onChange={e=>patch({cells:e.target.checked?all:undefined})}/>指定初始位置</label>
    {cells&&<>
      <div className="vr-mask-scroll">
        <div className="vr-mask" role="group" aria-label="初始位置图"
          style={{gridTemplateColumns:'repeat('+cols+',1fr)',minWidth:cols*25,maxWidth:cols*32}}>
          {all.map(c=>{
            const active=cells.some(v=>v.row===c.row&&v.col===c.col);
            return <button key={c.row+'-'+c.col} aria-pressed={active} aria-label={'己方第'+(c.row+1)+'排第'+(c.col+1)+'列'}
              onClick={()=>patch({cells:active?cells.filter(v=>v.row!==c.row||v.col!==c.col):[...cells,c]})}/>;
          })}
        </div>
      </div>
      <div className="pi-line">
        <span>下方为己方底线，双方上下镜像</span>
        <button className="pi-link" onClick={()=>patch({cells:cells.length?[]:all})}>{cells.length?'清空':'全选'}</button>
      </div>
      <p className="pi-note">点格子切换允许摆放的位置。棋盘空洞和活动区域限制仍然生效。</p>
    </>}
  </details>;
}

export function AreaRules({project,type,rule,icon,change}:Props) {
  // Older elephant presets put the half-board restriction on the base
  // range. Let the region selector replace it without leaving a hidden filter.
  const sharedHome=rule.mode==='same' && rule.move.homeHalf;
  const zone=rule.zone??(sharedHome?{kind:'home'} as const:undefined);
  function setZone(zone?:Area) {
    change(sharedHome?{zone,move:{...rule.move,homeHalf:undefined},capture:{...rule.capture,homeHalf:undefined}}:{zone});
  }
  return <>
    <details className="vr-fold">
      <summary><MapPin size={15}/>活动区域<small>{areaName(project,zone)}</small><ChevronRight size={14}/></summary>
      <div className="vr-condition">
        <AreaSelect project={project} label="允许落点" optional value={zone} change={setZone}/>
        <p className="pi-note">同时限制移动、吃子和从棋盒上场。{rule.zone?.kind==='palace'?'九宫在己方底线中央，占 3 × 3 格。':''}</p>
        <PlacementEditor project={project} rule={rule} change={change}/>
      </div>
    </details>
    <RangeList<ConditionalRange> items={rule.conditional||[]} condition mode={rule.mode} project={project} icon={icon}
      make={preset=>preset?crossedRiver():{when:{kind:'away'},use:'both',range:{dirs:[],distance:1,jump:false,offsets:[]}}}
      save={conditional=>change({conditional})}/>
    <RangeList<Threat> items={rule.threats||[]} project={project} icon={icon}
      make={preset=>preset?facingLine(type):{type:project.rules.visual?.match?.royal||type,
        range:{dirs:[],distance:1,jump:false,offsets:[]}}}
      save={threats=>change({threats})}/>
  </>;
}
