import {Crown, Grid2X2, Layers, SlidersHorizontal, Settings2, Plus, LayoutTemplate, CircleHelp} from 'lucide-react';
import type { Tab } from './components';
import {PieceIcon} from './Board';
import type { Brush } from './StudioMenu';
import {pieceSymbol,sideLabel,type Project} from './model';

export const categories=[
  {id:'pieces',name:'棋子规则',icon:Crown},
  {id:'board',name:'棋盘设计',icon:Grid2X2},
  {id:'regions',name:'区域与手牌',icon:Layers},
  {id:'rules',name:'对局规则',icon:SlidersHorizontal},
  {id:'ui',name:'界面设置',icon:Settings2}
] as const;

export function Toolbox({project,tab,onTab,brush,choose,add,help,templates}:{
  project:Project; tab:Tab; onTab:(id:Tab)=>void; brush:Brush;
  choose:(brush:Brush)=>void; add:()=>void; help:()=>void; templates:()=>void;
}){
  return <aside className="toolbox" aria-label="编辑工具">
    <nav aria-label="属性分类">
      {categories.map(({id,name,icon:Icon})=><button key={id} className={tab===id?'current':''} aria-pressed={tab===id} aria-label={id==='rules'?'规则':name} onClick={()=>onTab(id)}><Icon size={17}/>{name}</button>)}
    </nav>
    <section className="piece-bank">
      <header><h2>棋子库</h2><span>{project.pieceTypes.length}</span><button className="icon-button" aria-label="添加棋子类型" title="添加棋子类型" disabled={project.pieceTypes.length>=64} onClick={add}><Plus size={17}/></button></header>
      <div className="bank-sides">{(['white','black'] as const).map(side=><button key={side} aria-pressed={brush.side===side} onClick={()=>choose({...brush,side})}><i className={side}/>{sideLabel(project,side)}</button>)}</div>
      <div className="bank-grid">
        {project.pieceTypes.map(t=><button key={t.id} title={t.name+' · 点击编辑，选放置工具后落子'} aria-pressed={brush.type===t.id} onClick={()=>choose({...brush,type:t.id})}>
          <span className="bank-icon"><PieceIcon costume={t.costume} type={t.id} shape={t.shape} symbol={pieceSymbol(t,brush.side)} side={t.neutral?'neutral':brush.side}/></span>
          <span>{t.name||'未命名'}</span>
        </button>)}
      </div>
    </section>
    <footer>
      <button onClick={templates}><LayoutTemplate size={16}/>浏览模板</button>
      <button onClick={help}><CircleHelp size={16}/>使用指南<kbd>?</kbd></button>
    </footer>
  </aside>;
}
