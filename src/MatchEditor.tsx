import { ChevronRight, Crown, GitBranch, Scale } from 'lucide-react';
import type { Project } from './model';
import type { MatchRules } from './visual-schema';
import { asVisual } from './visual';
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
  const specials=types.filter(t=>spec.pieces[t.id].specials?.length);
  const standard=TEMPLATES[0];
  const canApply=project.board.pattern!=='hex' && standard.pieceTypes.every(t=>types.some(pc=>pc.id===t.id));
  function patch(change:Partial<MatchRules>) {
    const next=asVisual(project);
    next.rules.visual!.match={...m,...change};
    update(next);
  }
  function applyStandard() {
    if (!confirm('替换王、后、车、象、马、兵的走法、触发器和对局判定？保留棋盘、布局、棋盒及其他棋种，可撤销。')) return;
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
    </section>
    <details>
      <summary><Scale size={15}/>自动和棋<small>{summary||'未启用'}</small><ChevronRight size={14}/></summary>
      <div className="vr-row">
        <label><input type="checkbox" checked={!!m.repeat} onChange={e=>patch({repeat:e.target.checked?3:undefined})}/>相同局面出现</label>
        {m.repeat&&<><Count label="局面重复次数" value={m.repeat} min={2} max={99} onChange={repeat=>patch({repeat})}/>次</>}
      </div>
      {m.repeat&&<p>同时比较行动方、棋子位置、易位权和吃过路兵机会。</p>}
      <div className="vr-row">
        <label><input type="checkbox" checked={!!m.quiet} onChange={e=>patch({quiet:e.target.checked?50:undefined})}/>连续未吃子</label>
        {m.quiet&&<><Count label="无进展回合数" value={m.quiet} min={1} max={200} onChange={quiet=>patch({quiet})}/>回合</>}
      </div>
      {m.quiet&&<>
        <p>每两步算一回合。吃子或移动下列棋种都会归零。</p>
        {chips('走动后重新计数',m.reset||[],reset=>patch({reset}),true)}
      </>}
      {m.royal&&<label><input type="checkbox" checked={!!m.material} onChange={e=>patch({material:e.target.checked?{single:[],sameColor:[]}:undefined})}/>子力不足</label>}
      {m.royal&&m.material&&<>
        <p>双方各有一枚核心且没有手牌时，除核心外无子或符合下列任一条件则和棋。</p>
        {chips('仅剩一枚',m.material.single,single=>patch({material:{...m.material!,single}}))}
        {project.board.pattern!=='hex'&&chips('仅剩这些棋种且都在同色格',m.material.sameColor,sameColor=>patch({material:{...m.material!,sameColor}}))}
      </>}
    </details>
    {!!specials.length&&<section>
      <h3><GitBranch size={15}/>特殊走法</h3>
      {specials.map(t=><button key={t.id} className="vr-jump" onClick={()=>editPiece(t.id)}>
        <b>{t.name}</b><span>{spec.pieces[t.id].specials!.map(s=>s.name).join('、')}</span><ChevronRight size={14}/>
      </button>)}
    </section>}
    {canApply&&<button className="button full" onClick={applyStandard}>套用标准国际象棋规则</button>}
  </div>;
}
