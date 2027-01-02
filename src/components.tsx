import { MatchEditor } from './MatchEditor';
import { asVisual, isVisual } from './visual';
import { useEffect, useRef, type ReactNode } from 'react';
import { X, Sparkles, Settings2, Code2, ShieldCheck } from 'lucide-react';
import { sideLabel, type Engine, type Project, type Side } from './model';
import { ENGINE_NAMES, CUSTOM_CODE } from './templates';
export function Modal({title,subtitle,children,onClose,wide=false}:{title:string;subtitle?:string;children:ReactNode;onClose:()=>void;wide?:boolean}){
  const ref=useRef<HTMLDivElement>(null);
  const closeRef=useRef(onClose);closeRef.current=onClose;
  useEffect(()=>{const prev=document.activeElement as HTMLElement;ref.current?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape')closeRef.current();if(e.key==='Tab'){const els=ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea,select,a[href]');if(!els?.length)return;const first=els[0],last=els[els.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===ref.current)){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);prev?.focus();};},[]);
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><div className={`modal ${wide?'wide':''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}><div className="modal-heading"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div><button className="icon-button" aria-label="关闭弹窗" onClick={onClose}><X size={20}/></button></div>{children}</div></div>;
}
export function Toggle({label,checked,onChange,description}:{label:string;checked:boolean;onChange:(value:boolean)=>void;description?:string}){
  return <label className="toggle-row"><span>{label}{description&&<small>{description}</small>}</span><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/><span className="switch"/></label>;
}
export type Tab = 'board'|'pieces'|'regions'|'rules'|'ui';
export function Inspector({tab,project,update,openCode,toast,editPiece}:{editPiece:(id:string)=>void;tab:'rules'|'ui';project:Project;update:(p:Project)=>void;openCode:()=>void;toast:(s:string)=>void}){
  const {rules,board}=project;
  function chooseEngine(value:string){
    if (value==='visual') {
      if (rules.engine==='custom'&&rules.code!==CUSTOM_CODE&&!confirm('将用可视化走法替换脚本。切换前建议导出项目备份，继续吗？')) return;
      update(asVisual(project));
      return;
    }
    const engine=value as Engine;
    if(board.holes?.length&&engine!=='custom')return toast('内置规则需要完整棋盘，请先在棋盘设计中恢复所有格子。');
    if(board.pattern==='hex'&&['chess','xiangqi'].includes(engine))return toast('六边形棋盘不适用该规则。');
    if(engine==='xiangqi'&&(board.cols!==9||board.rows!==10))return toast('请先将棋盘设为 9 列 × 10 行。');
    if(engine==='chess'&&(board.cols!==8||board.rows!==8))return toast('请先将棋盘设为 8 × 8。');
    if(isVisual(project)&&!confirm('切换后将移除可视化走法、触发器和手牌配置。可用撤销恢复，继续吗？'))return;
    update({...project,ui:{...project.ui,handSides:undefined},rules:{...rules,engine,visual:undefined,code:isVisual(project)?CUSTOM_CODE:rules.code}});
  }
  return <div className="inspector-content">
    {tab==='rules'&&<>
      <div className="section-caption">对局规则</div>
      <label className="field-label">规则引擎<select value={isVisual(project)?'visual':rules.engine} onChange={e=>chooseEngine(e.target.value)}>
        <option value="visual">可视化规则</option>
        {Object.entries(ENGINE_NAMES).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select></label>
      <label className="field-label">先手阵营<select value={rules.firstTurn} onChange={e=>update({...project,rules:{...rules,firstTurn:e.target.value as Side}})}>{(['white','black'] as const).map(side=><option key={side} value={side}>{sideLabel(project,side)}先手</option>)}</select></label>
      {rules.engine==='gomoku'&&<label className="field-label">连线获胜数量<select value={rules.winLength} onChange={e=>update({...project,rules:{...rules,winLength:Number(e.target.value)}})}>{Array.from({length:22},(_,i)=><option key={i}>{i+3}</option>)}</select></label>}
      {isVisual(project)&&<MatchEditor project={project} update={update} editPiece={editPiece}/>}
      <div className="info-note"><ShieldCheck size={16}/><p>{isVisual(project)?'选中棋子可编辑走法、升变和联动效果。棋盒设置在「区域与手牌」。':rules.engine==='chess'?'启用可视化规则后，可分别修改王车易位、吃过路兵、升变和胜负判定。':rules.engine==='xiangqi'?'启用可视化规则后，可编辑九宫、过河走法、将帅照面和长将长捉判罚。':rules.engine==='custom'?'脚本在隔离沙箱中运行。编辑棋子走法后将切换到可视化规则。':'当前使用内置规则。编辑棋子走法会切换至可视化规则，内置的特殊判定不再生效。'}</p></div>
      {!isVisual(project)&&<button className="button full" onClick={()=>chooseEngine('visual')}><Settings2 size={16}/>启用可视化规则</button>}
      <div className="inspector-divider"/>
      <div className="section-caption">高级设置</div>
      <button className="button full" onClick={openCode}><Code2 size={16}/>打开规则代码编辑器</button>
      {!isVisual(project)&&<button className="text-button" onClick={()=>{if(rules.code!==CUSTOM_CODE&&!confirm('覆盖当前规则脚本？'))return;update({...project,rules:{...rules,engine:'custom',code:CUSTOM_CODE}});toast('已载入相邻移动示例规则。');}}>载入示例规则</button>}
    </>}
    {tab==='ui'&&<><div className="section-caption">项目信息</div><label className="field-label">游戏名称<input value={project.name} maxLength={60} onChange={e=>update({...project,name:e.target.value})}/></label><label className="field-label">游戏简介<textarea value={project.description} maxLength={2000} rows={3} onChange={e=>update({...project,description:e.target.value})}/></label><div className="inspector-divider"/><div className="section-caption">界面设置</div><label className="field-label">主题强调色<input type="color" value={project.ui.accent} onChange={e=>update({...project,ui:{...project.ui,accent:e.target.value}})}/></label><Toggle label="显示合法走子提示" checked={project.ui.showHints} onChange={showHints=>update({...project,ui:{...project.ui,showHints}})}/><Toggle label="显示对局记录" checked={project.ui.showHistory} onChange={showHistory=>update({...project,ui:{...project.ui,showHistory}})}/><div className="info-note"><Sparkles size={16}/><p>这些设置也可由 AI 生成，并随项目一起导入、导出。</p></div></>}
  </div>;
}
