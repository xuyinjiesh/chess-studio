import { ChevronRight, Crown, GitBranch, Scale } from 'lucide-react';
import type { Project } from './model';
import type { MatchRules, Pursuit } from './visual-schema';
import { asVisual, areaName, visualSetupIssue } from './visual';
import { TEMPLATES } from './templates';
import './visual-rules.css';

function Count({label,value,min,max,onChange}:{
  label:string;value:number;min:number;max:number;onChange:(n:number)=>void;
}) {
  // Commit one undo step after typing, and never store a half-entered value.
  return <input key={value} type="number" aria-label={label} min={min} max={max} defaultValue={value}
    onKeyDown={e=>{if(e.key==='Enter') e.currentTarget.blur();}}
    onBlur={e=>{
      const n=e.currentTarget.valueAsNumber;
      if (Number.isInteger(n)&&n>=min&&n<=max&&n!==value) onChange(n);
      else e.currentTarget.value=String(value);
    }}/>;
}

export function MatchEditor({project,update,editPiece}:{project:Project;update:(project:Project)=>void;editPiece:(id:string)=>void}) {
  const spec=project.rules.visual!;
  const m=spec.match||{};
  const types=project.pieceTypes.filter(t=>!t.neutral);
  const extras=types.flatMap(t=>{
    const rule=spec.pieces[t.id];
    const summary=[rule.zone&&areaName(project,rule.zone),rule.conditional?.length&&'条件走法',
      rule.threats?.length&&'特殊威胁',...rule.specials?.map(s=>s.name)||[]].filter(Boolean).join('、');
    return summary?[{...t,summary}]:[];
  });
  const presets=TEMPLATES.filter(p=>['chess','xiangqi'].includes(p.rules.engine)&&project.board.pattern!=='hex' &&
    p.pieceTypes.every(t=>types.some(pc=>pc.id===t.id)));
  const issue=visualSetupIssue(project);
  const pursuit=m.pursuit;
  function changePursuit(change:Partial<Pursuit>) {
    const next={check:false,chase:false,exempt:[],homeSafe:[],attackers:[],priority:[],...pursuit,...change};
    patch({pursuit:next.check||next.chase||next.warn?next:undefined});
  }
  function patch(change:Partial<MatchRules>) {
    const next=asVisual(project);
    next.rules.visual!.match={...m,...change};
    update(next);
  }
  function applyStandard(standard:Project) {
    if (!confirm('套用标准'+standard.name+'规则？将替换对应棋种的走法、触发器和对局判定，保留棋盘、布局、棋盒及其他棋种，可撤销。')) return;
    const next=asVisual(project), preset=asVisual(standard).rules.visual!;
    Object.assign(next.rules.visual!.pieces,preset.pieces);
    next.rules.visual!.match=preset.match;
    update(next);
  }
  function chips(title:string,values:string[],save:(ids:string[])=>void,includeRoyal=false) {
    return <div className="vr-chips" role="group" aria-label={title}>
      <span>{title}</span>
      {types.filter(t=>includeRoyal||t.id!==m.royal).map(t=>
        <button key={t.id} aria-pressed={values.includes(t.id)} onClick={()=>save(values.includes(t.id)?values.filter(x=>x!==t.id):[...values,t.id])}>{t.name}</button>)}
    </div>;
  }
  const summary=[m.repeat&&m.repeat+' 次重复',m.quiet&&m.quiet+' 回合',m.royal&&m.material&&'子力'].filter(Boolean).join(' · ');
  return <div className="vr-match">
    <section>
      <h3><Crown size={15}/>胜负判定</h3>
      <label>核心棋子<select value={m.royal||''} onChange={e=>patch({royal:e.target.value||undefined})}>
        <option value="">不指定</option>
        {types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select></label>
      {m.royal&&<>
        <label><input type="checkbox" checked={m.protect!==false} onChange={e=>patch({protect:e.target.checked})}/>禁止送将和直接吃掉核心棋子</label>
        <label><input type="checkbox" checked={m.mate!==false} onChange={e=>patch({mate:e.target.checked})}/>被将军且无合法走法时判负</label>
      </>}
      <label>{m.royal&&m.mate!==false?'未被将军但无路可走':'无合法行动时'}<select value={m.stuck||'draw'} onChange={e=>patch({stuck:e.target.value as MatchRules['stuck']})}>
        <option value="draw">和棋</option><option value="lose">当前方负</option><option value="win">当前方胜</option>
      </select></label>
      <label><input type="checkbox" checked={!!m.setup} onChange={e=>patch({setup:e.target.checked})}/>检查初始布局</label>
      {m.setup&&<p role="status" className={issue?'vr-error':''}>{issue||'布局通过检查'}</p>}
    </section>
    <details>
      <summary><Scale size={15}/>重复与和棋<small>{summary||'未启用'}</small><ChevronRight size={14}/></summary>
      <div className="vr-row">
        <label><input type="checkbox" checked={!!m.repeat} onChange={e=>patch({repeat:e.target.checked?3:undefined})}/>相同局面出现</label>
        {m.repeat&&<><Count label="局面重复次数" value={m.repeat} min={2} max={99} onChange={repeat=>patch({repeat})}/>次</>}
      </div>
      {m.repeat&&<div className="vr-options">
        <p>比较棋子位置、行动方和可用权利。默认判和，单方违规时判负。</p>
        <label><input type="checkbox" checked={!!pursuit?.check} onChange={e=>changePursuit({check:e.target.checked})}/>长将判负</label>
        <label><input type="checkbox" checked={!!pursuit?.chase} onChange={e=>changePursuit({chase:e.target.checked})}/>长捉判负</label>
        <label><input type="checkbox" checked={!!pursuit?.warn} onChange={e=>changePursuit({warn:e.target.checked})}/>先提醒，再循环一次裁决</label>
        {pursuit?.chase&&<details>
          <summary>长捉例外<small>棋种与保护</small><ChevronRight size={14}/></summary>
          <p>循环中每次都新攻同一目标才算长捉。同种互吃、能被合法回吃的目标通常豁免。长将优先判负。</p>
          {chips('不计追捉的棋种',pursuit.exempt,exempt=>changePursuit({exempt}),true)}
          {chips('未过河时不计为目标',pursuit.homeSafe,homeSafe=>changePursuit({homeSafe}))}
          <p>以下棋种追捉指定目标时，即使对方有保护也计入。</p>
          {chips('追捉方',pursuit.attackers,attackers=>changePursuit({attackers}))}
          {chips('指定目标',pursuit.priority,priority=>changePursuit({priority}))}
        </details>}
      </div>}
      <div className="vr-row">
        <label><input type="checkbox" checked={!!m.quiet} onChange={e=>patch({quiet:e.target.checked?50:undefined})}/>连续未吃子</label>
        {m.quiet&&<><Count label="无进展回合数" value={m.quiet} min={1} max={200} onChange={quiet=>patch({quiet})}/>回合</>}
      </div>
      {m.quiet&&<>
        <p>每两步算一回合。吃子或移动下列棋种都会归零。</p>
        {chips('走动后重新计数',m.reset||[],reset=>patch({reset}),true)}
        {m.royal&&<div className="vr-row">
          <label><input type="checkbox" checked={m.checkLimit!==undefined} onChange={e=>patch({checkLimit:e.target.checked?10:undefined})}/>每方将军最多计入</label>
          {m.checkLimit!==undefined&&<><Count label="将军计数上限" value={m.checkLimit} min={0} max={200} onChange={checkLimit=>patch({checkLimit})}/>次</>}
        </div>}
      </>}
      {m.royal&&<label><input type="checkbox" checked={!!m.material} onChange={e=>patch({material:e.target.checked?{single:[],sameColor:[]}:undefined})}/>子力不足</label>}
      {m.royal&&m.material&&<>
        <p>双方各有一枚核心且没有手牌时，除核心外无子或符合下列任一条件则和棋。</p>
        {chips('仅剩这些棋种（不限数量）',m.material.passive||[],passive=>patch({material:{...m.material!,passive}}))}
        {chips('仅剩一枚',m.material.single,single=>patch({material:{...m.material!,single}}))}
        {project.board.pattern!=='hex'&&chips('仅剩这些棋种且都在同色格',m.material.sameColor,sameColor=>patch({material:{...m.material!,sameColor}}))}
      </>}
    </details>
    {!!extras.length&&<section>
      <h3><GitBranch size={15}/>棋子规则</h3>
      {extras.map(t=><button key={t.id} className="vr-jump" onClick={()=>editPiece(t.id)}>
        <b>{t.name}</b><span>{t.summary}</span><ChevronRight size={14}/>
      </button>)}
    </section>}
    {presets.map(p=><button key={p.id} className="button full" onClick={()=>applyStandard(p)}>套用标准{p.name}规则</button>)}
  </div>;
}
