import { ChevronRight, Crown, GitBranch, Scale } from 'lucide-react';
import type { Project } from './model';
import {actions,measures,operators,describeLimit} from './action-limits';
import type { ActionLimit, MatchRules, Pursuit, Forbidden, Line, Score } from './visual-schema';
import { asVisual, placementRule, placementMatch, areaName, visualSetupIssue } from './visual';
import { TEMPLATES } from './templates';
import './visual-rules.css';

import { Count } from './PlaceRules';

function LineSettings({line,save}:{line?:Line;save:(line?:Line)=>void}) {
  const ban=line?.forbidden;
  function update(patch:Partial<Forbidden>) {
    const next:Forbidden={side:'black',...ban,...patch};
    save({...line!,forbidden:next.overline||next.doubleThree||next.doubleFour?next:undefined});
  }
  return <>
    <div className="vr-row">
      <label><input type="checkbox" checked={!!line} onChange={e=>save(e.target.checked?{length:5}:undefined)}/>连珠获胜</label>
      {line&&<><Count label="连珠数量" min={3} max={24} value={line.length}
        onChange={length=>save({...line,length,forbidden:length===5?ban:ban?.overline?{side:ban.side,overline:true}:undefined})}/>枚</>}
    </div>
    {line&&<div className="vr-options">
      <label>长连<select value={line.exact?'exact':'atLeast'} onChange={e=>save({...line,exact:e.target.value==='exact'})}>
        <option value="atLeast">也算获胜</option><option value="exact">须恰好 {line.length} 连</option>
      </select></label>
      <details>
        <summary>落子禁手<small>{ban?[ban.overline&&'长连',ban.doubleThree&&'三三',ban.doubleFour&&'四四'].filter(Boolean).join(' · '):'无'}</small><ChevronRight size={14}/></summary>
        {ban&&<label>限制阵营<select value={ban.side} onChange={e=>update({side:e.target.value as Forbidden['side']})}>
          <option value="black">黑方</option><option value="white">白方</option><option value="both">双方</option>
        </select></label>}
        <label><input type="checkbox" checked={!!ban?.overline} onChange={e=>update({overline:e.target.checked})}/>禁止长连</label>
        {line.length===5&&<>
          <label><input type="checkbox" checked={!!ban?.doubleThree} onChange={e=>update({doubleThree:e.target.checked})}/>禁止三三（两个活三）</label>
          <label><input type="checkbox" checked={!!ban?.doubleFour} onChange={e=>update({doubleFour:e.target.checked})}/>禁止四四（两个四）</label>
        </>}
        <p>禁手不能落子。恰好成 {line.length} 连优先获胜。{line.length===5?'改为其他连珠数量会关闭三三和四四。':'三三、四四仅适用于五连。'}</p>
      </details>
    </div>}
  </>;
}

function Scoring({project,score,patch,pass}:{project:Project;score?:Score;patch:(p:Partial<MatchRules>)=>void;pass:boolean}) {
  return <>
    <label>{pass?'双方均无行动':'终局计分'}<select value={score?.order||'draw'} onChange={e=>{
      const order=e.target.value;
      if (order==='draw') patch({score:undefined});
      else patch({score:{types:[],regions:[],...score,order:order as Score['order']}});
    }}>
      {pass&&<option value="draw">和棋</option>}
      <option value="more">高分胜</option><option value="less">低分胜</option>
    </select></label>
    {score&&<details className="pl-weights">
      <summary>计分规则<small>{score.types.length||score.regions.length?'自定义分值':'每子 1 分'}</small><ChevronRight size={14}/></summary>
      <p>只统计盘上棋子，各区域加分可叠加。分值相同则和棋。</p>
      {project.pieceTypes.filter(t=>!t.neutral).map(t=><label key={t.id}>{t.name}
        <Count label={t.name+'分值'} value={score.types.find(v=>v.type===t.id)?.value??1} min={-99} max={99}
          onChange={value=>patch({score:{...score,types:[...score.types.filter(v=>v.type!==t.id),...value===1?[]:[{type:t.id,value}]]}})}/>
      </label>)}
      {!project.regions.length&&<p>在「区域与手牌」画出区域后，可为其中的每枚棋子加分。</p>}
      {project.regions.map(r=><label key={r.id}>{r.name} · 每子加分
        <Count label={r.name+'加分'} value={score.regions.find(v=>v.region===r.id)?.value??0} min={-99} max={99}
          onChange={value=>patch({score:{...score,regions:[...score.regions.filter(v=>v.region!==r.id),...value?[{region:r.id,value}]:[]]}})}/>
      </label>)}
    </details>}
  </>;
}

function Limits({project,limits=[],save}:{project:Project;limits?:ActionLimit[];save:(v:ActionLimit[])=>void}){
  const options=(labels:Record<string,string>)=>Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>);
  const types=project.pieceTypes.map(t=><option key={t.id} value={t.id}>{t.name}</option>);
  const areas=project.regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>);
  return <details className="vr-limits">
    <summary>行动限制<small>{limits.length?limits.length+' 条':'手数、数量与区域'}</small><ChevronRight size={14}/></summary>
    {limits.map((l,i)=>{
      const set=(patch:Partial<ActionLimit>)=>save(limits.map((v,j)=>i===j?{...v,...patch}:v));
      return <details key={i}>
        <summary>{describeLimit(project,l)}<ChevronRight size={14}/></summary>
        <div className="vr-limit-row">
          <select aria-label="统计条件" value={l.measure} onChange={e=>set({measure:e.target.value as ActionLimit['measure'],countType:undefined,countRegion:undefined})}>{options(measures)}</select>
          <select aria-label="比较关系" value={l.op} onChange={e=>set({op:e.target.value as ActionLimit['op']})}>{options(operators)}</select>
          <input type="number" aria-label="限制数值" min={0} max={9999} value={l.value} onChange={e=>set({value:Math.max(0,Math.min(9999,Math.trunc(+e.target.value)))})}/>
        </div>
        {l.measure!=='ply'&&<div className="vr-limit-row">统计
          <select aria-label="统计棋种" value={l.countType||''} onChange={e=>set({countType:e.target.value||undefined})}><option value="">全部棋种</option>{types}</select>
          <select aria-label="统计区域" value={l.countRegion||''} onChange={e=>set({countRegion:e.target.value||undefined})}><option value="">全盘</option>{areas}</select>
        </div>}
        <label>禁止<select aria-label="禁止行动" value={l.action} onChange={e=>set({action:e.target.value as ActionLimit['action']})}>{options(actions)}</select></label>
        <div className="vr-limit-row">针对
          <select aria-label="限制棋种" value={l.type||''} onChange={e=>set({type:e.target.value||undefined})}><option value="">全部棋种</option>{types}</select>
          <select aria-label="限制落点" value={l.region||''} onChange={e=>set({region:e.target.value||undefined})}><option value="">全部落点</option>{areas}</select>
        </div>
        <button className="pi-link" onClick={()=>save(limits.filter((_,j)=>j!==i))}>删除限制</button>
      </details>;
    })}
    <div className="vr-limit-row">
      <button className="pi-link" disabled={limits.length>=32} onClick={()=>save([...limits,{measure:'own',op:'gte',value:3,action:'place'}])}>＋ 数量上限</button>
      <button className="pi-link" disabled={limits.length>=32} onClick={()=>save([...limits,{measure:'ply',op:'lt',value:1,action:'place',region:project.regions[0]?.id}])}>＋ 开局限制</button>
    </div>
    <p>每方行动一次算一手。按行动前的局面判断，任一限制满足即禁止。可在「区域与手牌」中绘制区域。</p>
  </details>;
}

export function MatchEditor({project,update,editPiece}:{project:Project;update:(project:Project)=>void;editPiece:(id:string)=>void}) {
  const spec=project.rules.visual!;
  const m=spec.match||{};
  const types=project.pieceTypes.filter(t=>!t.neutral);
  const extras=types.flatMap(t=>{
    const rule=spec.pieces[t.id];
    if (rule.action==='place'||rule.action==='fixed') return [{...t,summary:rule.action==='fixed'?'固定':rule.drop?.bracket?'落子 · 夹击':'落子'}];
    const summary=[rule.action==='both'&&'走子与落子',rule.zone&&areaName(project,rule.zone),rule.conditional?.length&&'条件走法',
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
  function applyPlacement(reversi:boolean) {
    const name=reversi?'黑白棋':'五子棋';
    if (!confirm('套用'+name+'规则？将替换该棋种与对局规则，设为黑方先手。保留棋盘、布局和手牌，可撤销。')) return;
    const next=asVisual(project);
    next.rules.firstTurn='black';
    next.rules.visual!.pieces[types[0].id]=placementRule(reversi,project.board.pattern==='hex');
    next.rules.visual!.match=reversi?placementMatch(true):{...placementMatch(false),line:{length:5,exact:true}};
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
  const placing=types.length>0&&types.every(t=>['place','fixed'].includes(spec.pieces[t.id].action||''));
  const attackers=types.filter(t=>{
    const r=spec.pieces[t.id];
    return !['place','fixed'].includes(r.action||'')&&(r.mode!=='none'||r.specials?.some(s=>s.kind==='take')||r.conditional?.some(c=>c.use!=='move'));
  });
  const core=<label>核心棋子<select value={m.royal||''} onChange={e=>patch({royal:e.target.value||undefined})}>
    <option value="">不指定</option>
    {types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
  </select></label>;
  const summary=[m.repeat&&m.repeat+' 次重复',m.quiet&&m.quiet+' 回合',m.royal&&m.material&&'子力'].filter(Boolean).join(' · ');
  return <div className="vr-match">
    {!!attackers.length&&<details>
      <summary><Scale size={15}/>吃子关系<small>横行为进攻方</small><ChevronRight size={14}/></summary>
      <p>点击切换可吃的敌方棋种。实际落点仍受走法和阻挡限制。</p>
      <div className="vr-matrix">
        <table aria-label="吃子关系"><thead><tr><th>目标 →</th>{types.map(t=><th scope="col" key={t.id}>{t.name}</th>)}</tr></thead>
          <tbody>{attackers.map(a=>{
            const filter=spec.pieces[a.id].targets;
            return <tr key={a.id}><th scope="row">{a.name}</th>{types.map(t=>{
              const ids=filter?.types||[],marked=ids.includes(t.id),mode=filter?.mode||'except';
              const allowed=marked===(mode==='only');
              return <td key={t.id}><button aria-label={a.name+'吃'+t.name} aria-pressed={allowed} onClick={()=>{
                const next=asVisual(project);
                const list=marked?ids.filter(id=>id!==t.id):[...ids,t.id];
                next.rules.visual!.pieces[a.id].targets=mode==='except'&&!list.length?undefined:{mode,types:list};
                update(next);
              }}>{allowed?'✓':'–'}</button></td>;
            })}</tr>;
          })}</tbody>
        </table>
      </div>
      <label><input type="checkbox" checked={!!m.showCounts} onChange={e=>patch({showCounts:e.target.checked})}/>对局中显示兵力和计数</label>
    </details>}
    <Limits project={project} limits={m.limits} save={limits=>patch({limits:limits.length?limits:undefined})}/>
    <section>
      <h3><Crown size={15}/>胜负判定</h3>
      <LineSettings line={m.line} save={line=>patch({line})}/>
      {(!placing||m.royal)&&core}
      {m.royal&&<>
        <label><input type="checkbox" checked={m.protect!==false} onChange={e=>patch({protect:e.target.checked})}/>禁止送将和直接吃掉核心棋子</label>
        <label><input type="checkbox" checked={m.mate!==false} onChange={e=>patch({mate:e.target.checked})}/>被将军且无合法走法时判负</label>
      </>}
      <label>{m.royal&&m.mate!==false?'未被将军但无路可走':'无合法行动时'}<select value={m.stuck||'draw'} onChange={e=>{
        const stuck=e.target.value as MatchRules['stuck'];
        patch({stuck,score:stuck==='score'?m.score||{order:'more',types:[],regions:[]}:stuck==='pass'?m.score:undefined});
      }}>
        <option value="draw">和棋</option><option value="lose">当前方负</option><option value="win">当前方胜</option>
        <option value="pass">自动跳过</option><option value="score">立即计分</option><option value="manual">不自动判定</option>
      </select></label>
      {m.stuck==='manual'&&<p>无路可走时保留局面，不判和、不跳过。可悔棋或重新开始。</p>}
      {(m.stuck==='pass'||m.stuck==='score')&&<Scoring project={project} score={m.score} pass={m.stuck==='pass'} patch={patch}/>}
      {(!placing||m.royal||m.setup)&&<label><input type="checkbox" checked={!!m.setup} onChange={e=>patch({setup:e.target.checked})}/>检查初始布局</label>}
      {m.setup&&<p role="status" className={issue?'vr-error':''}>{issue||'布局通过检查'}</p>}
    </section>
    <details>
      <summary><Scale size={15}/>{placing?'更多判定':'重复与和棋'}<small>{summary||'未启用'}</small><ChevronRight size={14}/></summary>
      {placing&&!m.royal&&core}
      {placing&&!m.royal&&!m.setup&&<label><input type="checkbox" checked={false} onChange={()=>patch({setup:true})}/>检查初始布局</label>}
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
    {types.length===1&&<details>
      <summary>套用落子规则<small>保留当前布局</small><ChevronRight size={14}/></summary>
      <button className="button full" onClick={()=>applyPlacement(false)}>套用五子棋规则</button>
      <button className="button full" onClick={()=>applyPlacement(true)}>套用黑白棋规则</button>
      <p>标准黑白棋需在中央摆放交叉的两黑两白。从模板库新建可直接使用标准布局。</p>
    </details>}
    {presets.map(p=><button key={p.id} className="button full" onClick={()=>applyStandard(p)}>套用标准{p.name}规则</button>)}
  </div>;
}
