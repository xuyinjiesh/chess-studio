import { useState, type CSSProperties } from 'react';
import {
  ArrowUp, ChevronRight, CornerDownRight, Library,
  Pencil, Plus, Sparkles, Swords, Trash2, Zap,
} from 'lucide-react';
import { PieceIcon } from './Board';
import { RangeEditor } from './RangeEditor';
import { Modal } from './components';
import { pieceBoxSides, returnsToHand } from './piece-box';
import { CostumeEditor } from './CostumeEditor';
import { coord, pieceSymbol, sideLabel, type PieceType, type Project, type Side } from './model';
import { ENGINE_NAMES } from './templates';
import { Count, PlaceRules } from './PlaceRules';
import { actionFor, asVisual, defaultRule, movementTemplate, type MovementTemplateId, type PieceRule, type VisualEvent } from './visual';
import { AreaRules } from './AreaRules';
import { SpecialMoves } from './SpecialMoves';
import { TemplateShelf } from './piece-templates-ui';
import './piece-inspector.css';

type Props = {
  project: Project;
  type: string;
  side: Side;
  update: (project: Project) => void;
  dropCount?:number;
  blocked?:ReadonlyMap<number,string>;
  onAI: () => void;
  onPlace: () => void;
  onHandSettings: () => void;
  onMatch: () => void;
  onPreview: (mode:'move'|'capture'|'legal') => void;
};

const modes = {
  pierce:'贯穿吃子', same: '与移动相同', separate: '独立吃子范围', ranged: '远程攻击', jump: '跳吃', none: '不能吃子',
} as const;
const conditions = {
  start: '己方回合开始时', move: '移动后', capture: '吃子时', death: '被吃时', enter: '进入区域时', edge: '到达对方底线时', deploy: '从手牌放置时',
} as const;
const effects = {
  again: '再次行动', promote: '升变', hand: '返回手牌', win: '己方获胜', lose: '己方落败',
} as const;
function options(items: Record<string,string>) {
  return Object.entries(items).map(([id,name]) => <option key={id} value={id}>{name}</option>);
}

function TriggerEditor({events,type,project,onChange,action}:{
  action:PieceRule['action'];
  events:VisualEvent[];type:string;project:Project;onChange:(next:VisualEvent[])=>void;
}) {
  const promotionTargets = project.pieceTypes.filter(t=>t.id!==type);
  return <section>
    <div className="pi-line">
      <h3><Zap size={15}/>触发与效果</h3>
      <button className="pi-link" disabled={events.length>=16} onClick={()=>onChange([...events,{when:action==='fixed'?'death':action==='place'?'deploy':'capture',effect:'again'}])}>
        <Plus size={14}/>添加触发器
      </button>
    </div>
    {!events.length&&<p className="pi-note">{action==='place'?'例如，落子后额外行动一次。':action==='fixed'?'例如，被吃时己方落败。':'例如，吃子后再次行动，或到达底线时升变。'}</p>}
    {events.length>1&&<p className="pi-note">同时触发时，按从上到下的顺序执行。</p>}
    {events.map((event,i)=>{
      const selected = event.type ? [event.type,...(event.alternatives||[])] : [];
      const automatic = event.when==='start'||event.when==='death';
      const change = (patch:Partial<VisualEvent>) => {
        const e = {...event,...patch};
        if(e.when!=='enter') delete e.ownership;
        if(e.when==='enter'&&!e.ownership) e.region ??= project.regions[0]?.id;
        else delete e.region;
        if(e.effect==='promote') e.type ??= promotionTargets[0]?.id;
        else delete e.type;
        if(e.effect!=='promote'||e.when==='start'||e.when==='death'||!e.alternatives?.length) delete e.alternatives;
        if(e.when!=='move'||e.effect!=='promote') delete e.camp;
        onChange(events.map((old,j)=>j===i?e:old));
      };
      return <div key={i} className="pi-event">
        <div className="pi-line">
          <label>当<select aria-label="触发条件" value={event.when} onChange={e=>change({when:e.target.value as VisualEvent['when']})}>
            {Object.entries(conditions).filter(([k])=>event.when===k||(action==='fixed'?['start','death'].includes(k):
              action==='place'?!['move','capture'].includes(k):action!=='move'||k!=='deploy')).map(([id,name])=><option key={id} value={id} disabled={id==='enter'&&!project.regions.length&&!event.ownership}>
              {id==='deploy'?'落子后':name}{id==='enter'&&!project.regions.length?'（请先创建区域）':''}
            </option>)}
          </select></label>
          {i>0&&<button title="上移触发器" aria-label="上移触发器" onClick={()=>{
            const next = events.slice();
            next.splice(i-1,2,event,next[i-1]);
            onChange(next);
          }}><ArrowUp size={14}/></button>}
          <button title="删除触发器" aria-label="删除触发器" onClick={()=>onChange(events.filter((_,j)=>i!==j))}><Trash2 size={14}/></button>
        </div>
        {event.when==='enter'&&<label>在<select aria-label="触发区域" value={event.ownership||'id:'+event.region} onChange={e=>{
          const v=e.target.value;
          change(v.startsWith('id:')?{region:v.slice(3),ownership:undefined}:{ownership:v as VisualEvent['ownership']});
        }}>
          <option value="enemy">敌方区域</option><option value="own">己方区域</option><option value="neutral">中立区域</option>
          <optgroup label="指定区域">{project.regions.map(r=><option key={r.id} value={'id:'+r.id}>{r.name}</option>)}</optgroup>
        </select></label>}
        {event.ownership&&!project.regions.some(r=>event.ownership==='neutral'?!r.owner:r.owner)&&
          <p className="pi-note">还没有匹配的区域，请在「区域与手牌」中设置区域归属。</p>}
        <label><CornerDownRight size={14}/><select aria-label="触发效果" value={event.effect} onChange={e=>change({effect:e.target.value as VisualEvent['effect']})}>
          {Object.entries(effects).map(([id,name])=><option key={id} value={id} disabled={id==='promote'&&!promotionTargets.length}>
            {name}{id==='promote'&&!promotionTargets.length?'（请先添加其他棋子）':''}
          </option>)}
        </select></label>
        {event.effect==='promote'&&<>
          {event.when==='move'&&<>
            <label className="pi-check"><input type="checkbox" checked={!!event.camp} onChange={e=>change({camp:e.target.checked?{depth:3,force:0,optional:true}:undefined})}/>起点或终点在敌阵时升变</label>
            {event.camp&&<div className="vr-options">
              <label>敌阵从对方底线起 <Count label="敌阵行数" min={1} max={project.board.rows} value={event.camp.depth}
                onChange={depth=>change({camp:{...event.camp!,depth,force:Math.min(depth,event.camp!.force)}})}/> 行</label>
              <label><input type="checkbox" checked={event.camp.optional} onChange={e=>change({camp:{...event.camp!,optional:e.target.checked}})}/>允许不升变</label>
              {event.camp.optional&&<label>最后 <Count label="强制升变行数" min={0} max={event.camp.depth} value={event.camp.force}
                onChange={force=>change({camp:{...event.camp!,force}})}/> 行必须升变</label>}
            </div>}
          </>}
          <p className="pi-note">升变目标 · {event.camp?.optional?'玩家可选择不升变，强制行除外':automatic?'此触发时机仅支持自动升变':selected.length>1?'玩家从 '+selected.length+' 种中选一':'单选自动升变，多选由玩家决定'}</p>
          <div className="promotion-grid" role="group" aria-label="升变目标">
            {project.pieceTypes.filter(t=>t.id!==type||selected.includes(t.id)).map(t=>{
              const active=selected.includes(t.id);
              return <button key={t.id} aria-label={t.name} aria-pressed={active} disabled={active&&selected.length===1} onClick={()=>{
                const [first,...rest]=automatic?[t.id]:active?selected.filter(id=>id!==t.id):[...selected,t.id];
                change({type:first,alternatives:rest});
              }}>
                <PieceIcon type={t.id} shape={t.shape} costume={t.costume} symbol={pieceSymbol(t,'white')} side={t.neutral?'neutral':'white'}/>
                <span>{t.name}</span>{active&&<b aria-hidden="true">✓</b>}
              </button>;
            })}
          </div>
        </>}
        {event.effect==='again'&&<p className="pi-note">增加一次己方行动，额外行动不能连续触发。</p>}
        {returnsToHand(event)&&<p className="pi-note">{
          !pieceBoxSides(project).length?'此效果已暂停，请在「区域与手牌」添加棋盒。'
          : event.effect==='promote'?'被吃后以新类型返回己方手牌。'
          : '此棋子回到原主的棋盒。'
        }</p>}
      </div>;
    })}
  </section>;
}

function Appearance({project,piece,onChange,side}:{side:Side;project:Project;piece:PieceType;onChange:(patch:Partial<PieceType>)=>void}) {
  return <div className="pi-fields">
    <label>棋子名称<input autoFocus maxLength={30} value={piece.name} onChange={e=>onChange({name:e.target.value})}/></label>
    <label>外观<select value={piece.costume?'custom':piece.shape} onChange={e=>onChange({costume:undefined,shape:e.target.value as PieceType['shape']})}>
      {piece.costume&&<option value="custom">自定义</option>}
      {options({chess:'国际象棋',xiangqi:'中国象棋',token:'文字 / 符号',stone:'立体棋石'})}
    </select></label>
    {(piece.shape!=='stone'||piece.costume)&&<>
      <label>{sideLabel(project,'white')}符号<input value={piece.symbol} maxLength={8} onChange={e=>onChange({symbol:e.target.value})}/></label>
      <label>{sideLabel(project,'black')}符号<input maxLength={8} placeholder={piece.symbol} value={piece.blackSymbol||''}
        onChange={e=>onChange({blackSymbol:e.target.value||undefined})}/></label>
    </>}
    <CostumeEditor current={side} piece={piece} project={project} change={onChange}/>
  </div>;
}

export function PieceInspector(props:Props) {
  return <PieceEditor key={props.project.id+'-'+props.type} {...props}/>;
}

const templates: [MovementTemplateId,string,string][]=[
  ['cannon','中国象棋炮','横竖直走，隔一子吃'],
  ['horse','中国象棋马','走日，受马腿阻挡'],
  ['elephant','中国象棋象','走田，塞象眼，不过河'],
  ['knight','国际象棋马','走日，跳过沿途棋子'],
  ['rook','国际象棋车','横竖直走，不可越子'],
];

function BlockedList({project,blocked}:Pick<Props,'project'|'blocked'>) {
  if (!blocked?.size) return null;
  const {rows,cols}=project.board;
  const groups=new Map<string,string[]>();
  for (const [key,reason] of blocked) {
    const label=coord({row:Math.floor(key/cols),col:key%cols},rows);
    const cells=groups.get(reason)||[];
    cells.push(label);
    groups.set(reason,cells);
  }
  return <details className="vr-fold vr-blocked">
    <summary><span aria-hidden="true">×</span>{blocked.size} 个受限落点<small>查看原因</small><ChevronRight size={14}/></summary>
    {[...groups].map(([reason,cells])=><p key={reason}><b>{cells.join('、')}</b>　{reason}</p>)}
  </details>;
}

function PieceEditor({project,type,side,dropCount,blocked,update,onAI,onPlace,onPreview,onHandSettings,onMatch}:Props) {
  const piece = project.pieceTypes.find(t=>t.id===type);
  const [editing,setEditing] = useState(piece?.name==='新棋子');
  const [showTemplates,setShowTemplates]=useState(false);
  const [revision,setRevision]=useState(0);
  const [pending,setPending] = useState<Project>();
  if(!piece) return <div className="piece-inspector">选择一个棋子以编辑规则。</div>;
  const hex = project.board.pattern==='hex';
  const visual = project.rules.engine==='custom' ? project.rules.visual : undefined;
  const rule = visual?.pieces[type] ?? defaultRule(project,type);
  const action=actionFor(project,type,rule);
  const moving=action==='move'||action==='both', placing=action==='place'||action==='both';
  const captureSides = visual?.captureToHand ? pieceBoxSides(project) : [];
  const updateRule = (patch:Partial<PieceRule>) => {
    if(patch.action||patch.drop||'targets' in patch)onPreview('legal');
    else if(patch.mode==='same'||patch.mode==='none'||patch.move&&(patch.capture||rule.mode==='same'))onPreview('legal');
    else if(patch.mode||patch.capture)onPreview('capture');
    else if(patch.move||patch.doubleStep!==undefined)onPreview('move');
    const next = asVisual(project), spec = next.rules.visual!;
    next.rules.visual = {...spec,pieces:{...spec.pieces,[type]:{...rule,...patch}}};
    if(!visual&&project.rules.engine==='custom') setPending(next);
    else update(next);
  };
  const icon = <PieceIcon costume={piece.costume} type={type} side={piece.neutral?'neutral':side} shape={piece.shape} symbol={pieceSymbol(piece,side)}/>;
  const placement=placing&&<PlaceRules rule={rule} project={project} icon={icon} save={drop=>updateRule({action,drop})} boxes={onHandSettings} match={onMatch}/>;
  const firstStep=!hex&&rule.move.dirs.includes(2)&&rule.doubleStep&&!rule.move.skip?.some(c=>c.row===-2&&!c.col);
  const count = project.pieces.filter(p=>p.type===type).length;
  return <div className="piece-inspector" style={{'--piece-white':project.ui.sideColors?.white,'--piece-black':project.ui.sideColors?.black} as CSSProperties}>
    <div className="pi-head">
      <button className="pi-avatar" onClick={()=>setEditing(!editing)} aria-label="编辑棋子外观" title="编辑棋子外观">{icon}</button>
      <div className="pi-title">
        <button onClick={()=>setEditing(!editing)} aria-expanded={editing} title="编辑名称和外观">
          <strong>{piece.name||'未命名棋子'}</strong><Pencil size={13}/>
        </button>
        <p title={'棋盘上同类共 '+count+' 枚'}>{sideLabel(project,side)} · {dropCount===undefined?count+' 枚':dropCount+' 个落点'}</p>
      </div>
      <button className="pi-action" title="收藏棋子、复用走法与吃子条件" aria-expanded={showTemplates}
        onClick={()=>setShowTemplates(!showTemplates)}><Library size={14}/>走法模板</button>
      <button className="pi-action" title="在棋盘放置同类棋子" onClick={onPlace}>放置</button>
      <button className="pi-action pi-ai" title="让 AI 协助修改这个棋子" onClick={onAI}><Sparkles size={14}/>AI</button>
    </div>
    <label className="pi-line pl-action">行动方式<select value={action} onChange={e=>{
      const next=e.target.value as PieceRule['action'];
      updateRule({action:next,...((next==='place'||next==='both')&&!rule.drop?{drop:{supply:placing?'hand':'free',area:rule.zone}}:{})});
    }}><option value="move">走子</option><option value="place">落子</option><option value="both">走子与落子</option><option value="fixed">固定</option></select></label>
    {(moving||placing)&&<BlockedList project={project} blocked={blocked}/>}
    {action==='both'&&rule.drop?.supply==='hand'?<details className="vr-fold" key={type}>
      <summary>棋盒打入<small>{[rule.drop.excludeRanks&&'禁落 '+rule.drop.excludeRanks+' 行',rule.drop.uniqueFile&&'同列',rule.drop.noMate&&'禁将死'].filter(Boolean).join(' · ')||'落子规则'}</small><ChevronRight size={14}/></summary>
      {placement}
    </details>:placement}
    {dropCount===0&&<p className="pi-notice">当前阵营没有合法落点，请检查布局、落子条件和棋子来源。</p>}
    {action==='fixed'&&<p className="pi-notice">仅参与布局和被动触发，不能主动走子或落子。</p>}
    {(rule.immune||project.pieceTypes.length>1&&Object.values(visual?.pieces||{}).some(r=>r.drop?.bracket))&&
      <label className="pi-check pl-immune"><input type="checkbox" checked={!!rule.immune} onChange={e=>updateRule({immune:e.target.checked})}/>抵抗夹击，阻断夹击路线</label>}
    {showTemplates&&moving&&!hex&&<div className="pi-templates" role="group" aria-label="经典走法">
      <p>点击复制移动和吃子规则，保留外观与触发器。</p>
      {templates.map(([id,name,note])=><button key={id} onClick={()=>{
        updateRule(movementTemplate(id));
        setRevision(n=>n+1);
        setShowTemplates(false);
      }}><b>{name}</b><span>{note}</span><ChevronRight size={13}/></button>)}
    </div>}
    {showTemplates&&<TemplateShelf project={project} type={type} onApply={next=>{
      if(!visual&&project.rules.engine==='custom'){setPending(next);return false;}
      onPreview('legal');
      setRevision(n=>n+1);
      update(next);
      return true;
    }}/>}
    {editing&&<Appearance side={side} project={project} piece={piece} onChange={patch=>update({...project,pieceTypes:project.pieceTypes.map(t=>t.id===type?{...t,...patch}:t)})}/>}
    {!visual&&project.rules.engine==='xiangqi'&&<p className="pi-notice">编辑走法后将启用可视化规则，保留九宫、过河走法和将帅照面。</p>}
    {!visual&&project.rules.engine==='chess'&&<p className="pi-notice">编辑走法后将启用可视化规则，保留易位、吃过路兵和胜负判定。</p>}
    {!visual&&project.rules.engine==='custom'&&<p className="pi-notice">更改走法或触发器后，整局将从{ENGINE_NAMES[project.rules.engine]}切换为可视化规则，特殊规则需重新配置。</p>}
    {moving&&<>{side==='black'&&<p className="pi-notice">以下走法图向上代表{sideLabel(project,side)}的前进方向。</p>}
    <section>
      <RangeEditor key={revision} types={project.pieceTypes} board={project.board} caption="移动范围" clearFirstStep={firstStep?()=>updateRule({doubleStep:false}):undefined} hex={hex} icon={icon} range={rule.move} onChange={move=>updateRule({move})}/>
      {!hex&&rule.move.dirs.includes(2)&&<label className="pi-check pi-double"><input type="checkbox" checked={!!firstStep}
        onChange={e=>updateRule({doubleStep:e.target.checked,move:{...rule.move,skip:rule.move.skip?.filter(c=>c.row!==-2||c.col!==0)}})}/>从己方第二排首次移动可前进两格</label>}
    </section>
    <section>
      <div className="pi-line">
        <h3><Swords size={15}/>吃子方式</h3>
        <select aria-label="吃子方式" value={rule.mode} onChange={e=>{
          const mode=e.target.value as PieceRule['mode'];
          updateRule({mode,...(mode==='pierce'&&!rule.capture.path?{capture:{...rule.capture,jump:true}}:{})});
        }}>
          {options(modes)}
        </select>
      </div>
      {rule.mode==='same'&&<div className="pi-line pi-note">
        <span>跟随移动范围及条件</span>
        <button className="pi-link" onClick={()=>updateRule({mode:'separate',capture:structuredClone(rule.move)})}>复制并独立编辑<ChevronRight size={13}/></button>
      </div>}
      {(rule.mode!=='none'||rule.specials?.some(s=>s.kind==='take')||rule.conditional?.some(c=>c.use!=='move'))&&<>
        <div className="pi-line">
          <h3>吃子对象</h3>
          <select aria-label="吃子对象" value={rule.targets?.mode||'any'} onChange={e=>{
            const mode=e.target.value;
            updateRule({targets:mode==='any'?undefined:{mode:mode as 'only'|'except',types:rule.targets?.types||[]}});
          }}>
            <option value="any">任意敌方棋子</option><option value="only">仅指定棋种</option><option value="except">排除指定棋种</option>
          </select>
        </div>
        {rule.targets&&<div className="vr-chips vr-targets" role="group" aria-label="选择吃子对象">
          {project.pieceTypes.filter(t=>!t.neutral).map(t=>{
            const filter=rule.targets!,active=filter.types.includes(t.id);
            return <button key={t.id} aria-pressed={active} onClick={()=>updateRule({targets:{...filter,
              types:active?filter.types.filter(id=>id!==t.id):[...filter.types,t.id]}})}>{t.name}</button>;
          })}
          {rule.targets.mode==='only'&&!rule.targets.types.length&&<span>未选棋种，当前不能吃子。</span>}
        </div>}
      </>}
      {rule.mode==='pierce'&&<div className="vr-pierce">
        {([['path','吃沿途敌子'],['end','吃落点敌子'],['empty','可落在空格'],['friend','可越过己子']] as const).map(([key,label])=>
          <label key={key} className="pi-check"><input type="checkbox" checked={rule.pierce?.[key]??true}
            onChange={e=>updateRule({pierce:{path:true,end:true,empty:true,friend:true,...rule.pierce,[key]:e.target.checked}})}/>{label}</label>)}
        <p className="pi-note">沿直线结算。没有吃子时，按移动范围判断。</p>
      </div>}
      {rule.mode==='jump'&&<p className="pi-note">越过相邻的敌子，落到其后方空格并吃掉它。</p>}
      {rule.mode==='ranged'&&<p className="pi-note">攻击范围内的敌子，自身停留在原地。</p>}
      {rule.mode!=='same'&&rule.mode!=='none'&&<RangeEditor key={revision+rule.mode} types={project.pieceTypes} board={project.board} hex={hex} icon={icon} caption="吃子范围" jumpOnly={rule.mode==='jump'}
        copyMove={rule.mode==='jump'?undefined:()=>updateRule({capture:structuredClone(rule.move)})}
        range={rule.capture} onChange={capture=>updateRule({capture})}/>}
      {rule.mode!=='none'&&<div className="pi-line pi-note">
        <span>吃子转为手牌 · {captureSides.length===2?'双方开启':captureSides.length?'仅'+sideLabel(project,captureSides[0]):'未开启'}</span>
        <button className="pi-link" onClick={onHandSettings}>手牌设置<ChevronRight size={13}/></button>
      </div>}
    </section>
    <AreaRules project={project} type={type} rule={rule} icon={icon}
      change={patch=>{onPreview('legal');updateRule(patch);}}/>
    <SpecialMoves project={project} type={type} icon={icon} moves={rule.specials||[]}
      save={specials=>{onPreview('legal');updateRule({specials});}}/>
    </>}
    {visual?.captureToHand&&<label className="pi-line">被吃后入盒<select value={rule.capturedAs||''} onChange={e=>updateRule({capturedAs:e.target.value||undefined})}>
      <option value="">保留原棋种</option>
      {project.pieceTypes.filter(t=>t.id!==type&&!t.neutral).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
    </select></label>}
    <TriggerEditor action={action} events={rule.events} type={type} project={project} onChange={events=>updateRule({events})}/>
    {pending&&<Modal title="切换到可视化规则？" onClose={()=>setPending(undefined)}>
      <div className="modal-body">
        <p>这次编辑将替换整个项目的 JavaScript 脚本。原脚本中的走法和技能不会自动转换。建议先导出原项目。</p>
        <div className="modal-actions">
          <button className="button" onClick={()=>setPending(undefined)}>取消</button>
          <button className="button primary" onClick={()=>{setPending(undefined);setRevision(n=>n+1);update(pending);}}>切换并应用</button>
        </div>
      </div>
    </Modal>}
  </div>;
}
