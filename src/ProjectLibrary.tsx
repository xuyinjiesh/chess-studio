import { useState } from 'react';
import { Copy, Download, FolderOpen, Search, Trash2 } from 'lucide-react';
import { Board } from './Board';
import { Modal } from './components';
import { uid, type Project } from './model';

type Props = {
  projects: Project[];
  current: string;
  onOpen: (project: Project) => void;
  onExport: (project: Project) => void;
  onChange: (projects: Project[]) => boolean;
  onClose: () => void;
};

export function ProjectLibrary({projects,current,onOpen,onExport,onChange,onClose}: Props) {
  const [query,setQuery] = useState('');
  const [action,setAction] = useState<{id:string; kind:'delete'|'copy'}>();
  const [name,setName] = useState('');
  const matches = projects.filter(p=>p.name.toLowerCase().includes(query.trim().toLowerCase()));

  function finish(next: Project[]) {
    if (!onChange(next)) {setAction(undefined);return;}
    if (action?.kind==='copy' || matches.length===1) setQuery('');
    setAction(undefined);
  }

  return <Modal title="我的作品" subtitle={`共 ${projects.length} 个作品 · 仅保存在此浏览器`} onClose={onClose}>
    <div className="work-library">
      {projects.length>0 && <label className="work-search">
        <Search size={16}/>
        <input type="search" aria-label="搜索作品" placeholder="搜索作品名称" value={query}
          onChange={e=>{setQuery(e.target.value);setAction(undefined);}}/>
      </label>}
      {!matches.length && <div className="work-empty">
        <FolderOpen size={30}/>
        {projects.length ? <>没有找到匹配的作品<button onClick={()=>setQuery('')}>清空搜索</button></>
          : <>还没有保存的作品<small>在「项目」菜单中选择「保存作品」即可添加。</small></>}
      </div>}
      {matches.map(p=>{
        const active = current===p.id;
        const mode = action?.id===p.id ? action.kind : undefined;
        return <article key={p.id} className="work-card">
          <div className="work-row">
            <button className="work-open" title={`打开「${p.name}」`} aria-label={`打开「${p.name}」`} onClick={()=>onOpen(p)}>
              <span className="work-cover" style={{width:Math.min(64,64*p.board.cols/p.board.rows)}}>
                <Board mini project={p} pieces={p.pieces}/>
              </span>
              <span className="work-info">
                <span><strong>{p.name}</strong>{active && <small>当前</small>}</span>
                <span>{p.board.cols} × {p.board.rows} · {p.pieces.length} 枚棋子</span>
              </span>
            </button>
            <div className="work-actions">
              <button title="创建副本" aria-label="创建副本" onClick={()=>{
                setName(p.name.slice(0,55)+' · 副本');setAction({id:p.id,kind:'copy'});
              }}><Copy size={16}/></button>
              <button title="导出 JSON" aria-label="导出 JSON" onClick={()=>onExport(p)}><Download size={17}/></button>
              <button className="work-trash" title="删除作品" aria-label="删除作品" onClick={()=>setAction({id:p.id,kind:'delete'})}><Trash2 size={16}/></button>
            </div>
          </div>
          {mode==='delete' && <div className="work-confirm">
            <span>删除「{p.name}」的本地存档？{active?'当前草稿会保留。':'删除后无法恢复。'}</span>
            <button autoFocus onClick={()=>setAction(undefined)}>取消</button>
            <button className="work-danger" onClick={()=>finish(projects.filter(x=>x.id!==p.id))}>确认删除</button>
          </div>}
          {mode==='copy' && <form className="work-confirm" onSubmit={e=>{
            e.preventDefault();
            if(name.trim()) finish([{...p,id:uid(),name:name.trim()},...projects]);
          }}>
            <input autoFocus aria-label="副本名称" maxLength={60} value={name} onChange={e=>setName(e.target.value)}/>
            <button type="button" onClick={()=>setAction(undefined)}>取消</button>
            <button disabled={!name.trim()}>保存副本</button>
          </form>}
        </article>;
      })}
    </div>
  </Modal>;
}
