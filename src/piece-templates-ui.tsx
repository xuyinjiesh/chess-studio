import { useState } from 'react';
import { Bookmark, Check, Pencil, Trash2 } from 'lucide-react';
import { type Project } from './model';
import { applyTemplate, makeTemplate, readTemplates, saveTemplate, writeTemplates, type PieceTemplate, type TemplateKind } from './piece-templates';
import './piece-templates.css';

type Props={project:Project;type:string};
export function SavePieceTemplate({project,type,onSaved}:Props & {onSaved?:()=>void}) {
  const [message,setMessage] = useState('');
  function save(kind:TemplateKind) {
    try {
      const added=saveTemplate(makeTemplate(project,type,kind));
      setMessage(added ? '已收藏，在编辑器的「走法模板」中使用。' : '已收藏相同模板。');
      onSaved?.();
    } catch(error) { setMessage((error as Error).message); }
  }
  return <div className="pt-save">
    <button onClick={()=>save('piece')} title="收藏外观、走法与触发器"><Bookmark size={14}/>收藏棋子</button>
    <button onClick={()=>save('movement')} title="仅收藏移动与吃子规则"><Bookmark size={14}/>收藏走法</button>
    {message&&<small role="status">{message}</small>}
  </div>;
}

export function TemplateShelf({project,type,onApply}:Props & {onApply:(next:Project)=>boolean}) {
  const [items,setItems]=useState(readTemplates);
  const [editing,setEditing]=useState<{id:string;name:string}>();
  const [message,setMessage]=useState('');
  function write(next:PieceTemplate[]) {
    try { writeTemplates(next); setItems(next); setEditing(undefined); setMessage(''); }
    catch(error){setMessage((error as Error).message);}
  }
  function apply(item:PieceTemplate,add:boolean) {
    try {
      const next=applyTemplate(project,item,add?undefined:type);
      const done=onApply(next);
      setMessage(!done?'':add?'已加入棋子库，可选择后放置。':'已应用移动与吃子规则，保留原有触发器。');
    } catch(error){ setMessage((error as Error).message); }
  }
  return <div className="pt-shelf" role="group" aria-label="我的模板">
    <div className="pi-line"><b>我的模板 · {items.length}</b></div>
    {project.rules.visual&&<SavePieceTemplate project={project} type={type} onSaved={()=>{setItems(readTemplates());setMessage('');}}/>}
    {!items.length&&<small>可从广场的棋子图鉴收藏可视化模板，保存在此浏览器。</small>}
    {message&&<small role="status">{message}</small>}
    <div className="pt-list">{items.map(item=><div className="pt-item" key={item.id}>
      {editing?.id===item.id?<form onSubmit={e=>{
        e.preventDefault();
        if(editing.name.trim())write(items.map(t=>t.id===item.id?{...t,name:editing.name.trim()}:t));
      }}>
        <input autoFocus aria-label="模板名称" maxLength={30} value={editing.name} onChange={e=>setEditing({id:item.id,name:e.target.value})}/>
        <button aria-label="保存名称" disabled={!editing.name.trim()}><Check size={14}/></button>
        <button type="button" onClick={()=>setEditing(undefined)}>取消</button>
      </form>:<>
        <div className="pi-line">
          <b>{item.name}</b>
          <button aria-label={'重命名模板 '+item.name} onClick={()=>setEditing({id:item.id,name:item.name})}><Pencil size={13}/></button>
          <button aria-label={'删除模板 '+item.name} onClick={()=>{if(confirm('删除「'+item.name+'」模板？已应用的棋子不受影响。'))write(items.filter(t=>t.id!==item.id));}}><Trash2 size={13}/></button>
        </div>
        <small>{item.kind==='piece'?'棋子':'走法'} · {item.hex?'六边形':'方格'} · {item.source}</small>
        <div className="pt-use">
          <button onClick={()=>apply(item,false)}>应用走法</button>
          {item.kind==='piece'&&<button title="作为新棋种加入棋子库，保留触发器" onClick={()=>apply(item,true)}>加入棋子库</button>}
        </div>
      </>}
    </div>)}</div>
  </div>;
}
