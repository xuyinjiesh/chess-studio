import { useEffect, useRef, useState } from 'react';
import {ArrowUpRight,ArrowUp,Check,Monitor,LoaderCircle,Settings2,ShieldCheck,Sparkles,Square} from 'lucide-react';
import {generatePieceRule,generateProject,type AISettings} from './ai';
import {Board} from './Board';
import {StrategyPanel} from './StrategyPanel';
import type {Project} from './model';
import {areaName,asVisual,isVisual} from './visual';
import type {PieceRule} from './visual-schema';

const modes={same:'移动吃子',none:'不能吃子',separate:'独立吃子',pierce:'贯穿吃子',jump:'跳吃',ranged:'远程吃子'};
const events={start:'回合开始',move:'移动',capture:'吃子',death:'被吃',enter:'进入区域',edge:'抵达底线',deploy:'上场'};
const effects={again:'再动',promote:'升变',hand:'回手',win:'获胜',lose:'判负'};
function describe(rule:PieceRule,p:Project){
  const arrows=(dirs:number[])=>dirs.map(d=>(p.board.pattern==='hex'?'→↗↖←↙↘':'→↗↑↖←↙↓↘')[d]).join('');
  const range=(r:PieceRule['move'])=>[
    r.dirs.length&&arrows(r.dirs)+' '+(r.distance===24?'∞':r.distance+' 格')+(r.jump?' 可越子':''),
    r.unlimited?.length&&arrows(r.unlimited)+' ∞',
    r.offsets.length&&r.offsets.length+' 个额外落点',
    r.skip?.length&&'排除 '+r.skip.length+' 个落点',
  ].filter(Boolean).join('、')||'无';
  const b=rule.drop?.bracket;
  const drop=rule.action==='place'||rule.action==='both'?[rule.drop?.supply==='free'?'直接落子':'从棋盒落子',
    rule.drop?.area&&areaName(p,rule.drop.area),
    b&&[arrows(b.dirs),b.optional?'可夹':'必夹',b.min+'–'+(b.max??'∞'),{flip:'翻转',remove:'移除',convert:'换种',hand:'收入手牌'}[b.effect],b.chain&&'连锁'].filter(Boolean).join(' ')]:[];
  return [...drop,rule.immune&&'免疫夹击',...(rule.action==='place'||rule.action==='fixed'?[rule.action==='fixed'&&'固定']:[range(rule.move),rule.doubleStep&&'首步可走两格',modes[rule.mode],rule.targets&&((rule.targets.mode==='only'?'仅吃':'排除')+(rule.targets.types.map(id=>p.pieceTypes.find(t=>t.id===id)?.name).join('、')||'无')),!['none','same'].includes(rule.mode)&&range(rule.capture),
    rule.zone&&'活动区域 '+areaName(p,rule.zone),
    ...(rule.conditional||[]).map(c=>areaName(p,c.when)+'附加'+({both:'走吃',move:'移动',capture:'吃子'})[c.use]+' '+range(c.range)),
    ...(rule.threats||[]).map(t=>'威胁'+p.pieceTypes.find(x=>x.id===t.type)?.name+' '+range(t.range)),
    ...(rule.specials||[]).map(s=>s.name)]),
    ...rule.events.map(e=>events[e.when]+(e.ownership?{own:'己方区域',enemy:'敌方区域',neutral:'中立区域'}[e.ownership]:p.regions.find(r=>r.id===e.region)?.name||'')+' → '+effects[e.effect]+[e.type,...(e.alternatives||[])].map(id=>p.pieceTypes.find(t=>t.id===id)?.name).filter(Boolean).join(' / '))].filter(Boolean).join(' · ');
}

type Plan={base:Project;next:Project;type?:string};
export function Assistant({project,type,pieceOnly,setPieceOnly,settings,configure,apply,disabled,strategy,setStrategy,visible}:{strategy:boolean;setStrategy:(on:boolean)=>void;visible:boolean;project:Project;type?:string;pieceOnly:boolean;setPieceOnly:(v:boolean)=>void;settings:AISettings;configure:()=>void;apply:(p:Project)=>void;disabled:boolean}){
  const [prompt,setPrompt]=useState('');
  const [plan,setPlan]=useState<Plan>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const abort=useRef<AbortController|null>(null);
  useEffect(()=>()=>abort.current?.abort(),[]);
  const piece=type&&pieceOnly?project.pieceTypes.find(t=>t.id===type):undefined;
  const examples=piece&&project.rules.visual?.pieces[piece.id]?.action==='place'?['只允许横竖夹击','夹住敌子后连续翻转','允许直接落在任意空格']:piece?['允许斜向移动两格并越过棋子','吃子后可以再次行动','被吃时回到自己的手牌区']:['设计一个 7×7 的夺旗棋，进入敌方营地获胜','为双方添加两枚可以从手牌区上场的守卫','保留当前布局，添加中央升变区'];
  async function send(){
    if(!settings.endpoint||!settings.model)return configure();
    const ctrl=new AbortController();abort.current=ctrl;
    setBusy(true);setPlan(undefined);setError('');
    const timer=setTimeout(()=>ctrl.abort(),120000);
    try{
      const next=piece?await generatePieceRule(prompt,project,piece.id,settings,ctrl.signal):await generateProject(prompt,project,settings,ctrl.signal);
      if(!ctrl.signal.aborted)setPlan({base:project,next,type:piece?.id});
    }catch(e){setError(ctrl.signal.aborted?'已取消或超时，请重试。':(e as Error).message);}
    finally{clearTimeout(timer);setBusy(false);}
  }
  return <div className="ai-panel">
    <div className="assistant-modes" role="group" aria-label="AI 助手功能">
      <button aria-pressed={!strategy} onClick={()=>setStrategy(false)}><Sparkles size={15}/>规则设计</button>
      <button aria-pressed={strategy} disabled={busy} onClick={()=>setStrategy(true)}><Monitor size={15}/>电脑策略</button>
    </div>
    <div hidden={!strategy}>
      <StrategyPanel project={project} settings={settings} configure={configure} disabled={disabled}
        apply={apply} visible={visible && strategy}/>
    </div>
    <div hidden={strategy}>
    <label className="field-label">协作范围<select disabled={busy} value={piece?'piece':'all'} onChange={e=>{setPieceOnly(e.target.value==='piece');setPlan(undefined);}}>
      {type&&<option value="piece">只改「{project.pieceTypes.find(t=>t.id===type)?.name}」的规则</option>}
      <option value="all">整个项目</option>
    </select></label>
    <div className="ai-composer">
      <textarea aria-label="描述你的棋类设计" placeholder="描述你想要的走法或玩法…" rows={4} value={prompt} onChange={e=>setPrompt(e.target.value)} disabled={busy}/>
      <div><button className="text-button" onClick={configure}><Settings2 size={14}/>{settings.model||'配置模型'}</button>
        <button className="send-button" aria-label={busy?'取消生成':'生成设计'} disabled={!busy&&!prompt.trim()} onClick={()=>busy?abort.current?.abort():void send()}>{busy?<Square size={14}/>:<ArrowUp size={18}/>}</button></div>
    </div>
    <p className="ai-privacy"><ShieldCheck size={14}/>密钥仅在本页使用，确认后才应用设计</p>
    {busy&&<p role="status"><LoaderCircle className="spin" size={15}/> 正在生成方案…</p>}
    {error&&<p className="error-box">{error}</p>}
    {plan&&plan.type===piece?.id?<section className="proposal">
      <h4>{plan.type?plan.base.pieceTypes.find(t=>t.id===plan.type)?.name+' · 规则预览':plan.next.name}</h4>
      {plan.type?<><strong>修改前</strong><p>{describe(asVisual(plan.base).rules.visual!.pieces[plan.type],plan.base)}</p><strong>修改后</strong><p>{describe(plan.next.rules.visual!.pieces[plan.type],plan.next)}</p>
      {!isVisual(plan.base)&&<p>应用后将用可视化规则替换当前引擎，原引擎的特殊判定不再生效。</p>}</>:<><p>{plan.next.description}</p><Board mini project={plan.next} pieces={plan.next.pieces}/></>}
      <details><summary>查看规则代码与配置</summary><pre>{JSON.stringify(plan.type?plan.next.rules.visual!.pieces[plan.type]:plan.next,null,2)}</pre></details>
      {project!==plan.base&&<p>项目已变化，请重新生成以保留编辑。</p>}
      <button className="button primary full" disabled={disabled||project!==plan.base} onClick={()=>{apply(plan.next);setPlan(undefined);setPrompt('');}}><Check size={15}/>应用这个设计</button>
      <button className="button full" onClick={()=>setPlan(undefined)}>放弃方案</button>
    </section>:!busy&&<><div className="suggestion-label">试试这样描述</div>
      {examples.map(s=><button className="ai-suggestion" key={s} onClick={()=>setPrompt(s)}>{s}<ArrowUpRight size={15}/></button>)}</>}
    </div>
  </div>;
}
