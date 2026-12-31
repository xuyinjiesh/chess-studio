import {BoardTable} from './BoardTable';
import type {Stock} from './piece-box';
import {type FreePosition,type FreeAction} from './free-play';
import {useEffect,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {Eraser, Hand, Paintbrush, Redo2, RotateCcw, Undo2} from 'lucide-react';
import {Board,PieceIcon} from './Board';
import {Modal} from './components';
import {LocalImage} from './LocalImage';
import {blankDrawing,type Drawing} from './design';
import {boardMetrics} from './board-geometry';
import {pieceSymbol,sameCell,sideLabel,type Cell,type Project,type Side} from './model';

export function useSteps<T>(initial:T){
  const [history,set]=useState({past:[] as T[],value:initial,future:[] as T[]});
  const {past,value,future}=history;
  function commit(next:T){
    if(next!==value)set({past:[...past.slice(-59),value],value:next,future:[]});
  }
  function undo(redo=false){
    if(redo&&future.length)set({past:[...past,value],value:future[0],future:future.slice(1)});
    if(!redo&&past.length)set({past:past.slice(0,-1),value:past.at(-1)!,future:[value,...future]});
  }
  function reset(next:T){set({value:next,past:[],future:[]});}
  return {value,commit,undo,reset,canUndo:!!past.length,canRedo:!!future.length};
}

function Desk({title,subtitle,project,steps,close,children,tools,apply,label}:{
  title:string;subtitle:string;project:Project;steps:{canUndo:boolean;canRedo:boolean;undo:(redo?:boolean)=>void};
  close:()=>void;children:(flip:boolean)=>ReactNode;tools:ReactNode;apply?:()=>void;label?:string;
}){
  const [flip,setFlip]=useState(false);
  const {width,height}=boardMetrics(project.board);
  return createPortal(<Modal wide title={title} subtitle={subtitle} onClose={close}>
    <div className="design-desk" onKeyDown={e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!(e.target instanceof HTMLInputElement)){
        e.preventDefault();steps.undo(e.shiftKey);
      }
    }}>
      <div className="design-stage">
        <div style={{width:'min(100%, '+Math.min(230,58*width/height)+'dvh)'}}>{children(flip)}</div>
        <div className="design-row">
          <button disabled={!steps.canUndo} onClick={()=>steps.undo()}><Undo2 size={14}/>撤销</button>
          <button disabled={!steps.canRedo} onClick={()=>steps.undo(true)}><Redo2 size={14}/>重做</button>
          <button aria-pressed={flip} onClick={()=>setFlip(!flip)}><RotateCcw size={14}/>翻转</button>
        </div>
      </div>
      <div className="design-tools">{tools}
        <div className="design-row design-footer">
          <button onClick={close}>{apply?'取消':'退出自由模式'}</button>
          {apply&&<button className="button primary" onClick={apply}>{label}</button>}
        </div>
      </div>
    </div>
  </Modal>,document.querySelector('.studio')||document.body);
}

type FreeControls={
  value:FreePosition;initial:FreePosition;send:(action:FreeAction)=>void;replace:(position:FreePosition)=>void;
};
export function useFreeTable({project,controls,apply,role='local',roomStart=false,flip=false}:{
  project:Project;apply?:(position:FreePosition)=>void;
  controls?:FreeControls;role?:'local'|'host'|'guest'|'spectator';roomStart?:boolean;flip?:boolean;
}){
  const [selected,select]=useState<Cell>(),[side,setSide]=useState<Side>('white');
  const [brush,setBrush]=useState<string>(),[erase,setErase]=useState(false);
  const [held,hold]=useState<Stock>(),[error,warn]=useState('');
  const spectator=role==='spectator',owner=role==='host'||role==='local';
  useEffect(()=>{select(undefined);hold(undefined);warn('');},[controls?.value]);
  useEffect(()=>{setBrush(undefined);setErase(false);setSide('white');},[!!controls,project.id,role]);
  if(!controls)return null;
  const steps=controls;
  const {pieces,hands}=steps.value;
  const boxes=!!(hands.white||hands.black);
  function tool(type?:string,remove=false){select(undefined);hold(undefined);setBrush(type);setErase(remove);}
  function move(from:Cell,to:Cell){
    if(!spectator&&!sameCell(from,to))steps.send({kind:'move',from,to});
  }
  function deal(stock:Stock,to:Cell){
    if(spectator)return;
    tool();steps.send({kind:'deal',side:stock.side,type:stock.type,to});
  }
  function click(to:Cell){
    if(spectator)return;
    if(held)return deal(held,to);
    if(erase)return steps.send({kind:'remove',to});
    if(brush)return steps.send({kind:'place',to,type:brush,side});
    if(selected){
      if(sameCell(to,selected))select(undefined);
      else move(selected,to);
    }else select(pieces.some(p=>sameCell(p,to))?to:undefined);
  }
  const reset=()=>{tool();steps.replace(steps.initial);};
  const table=<BoardTable turn="white" disabled={spectator} onSelect={()=>{}} onMove={()=>{}}
            board={{project,pieces,selected,flipped:flip,onCell:click,onDrop:spectator?undefined:move,
              tool:erase?'erase':brush||held?'place':'select'}}
            editor={{hands,held,choose:item=>{tool();hold(item?{side:item.side,type:item.type}:undefined);},deal,
              store:(piece,side)=>{if(!spectator){tool();steps.send({kind:'store',from:{row:piece.row,col:piece.col},side});}}
            }}/>;
  const tools=<div className="design-tools free-tools">
      {!spectator&&<>
        <div className="design-row">
          <button aria-pressed={!brush&&!erase} onClick={()=>tool()}><Hand size={15}/>移动</button>
          <button aria-pressed={erase} onClick={()=>tool(undefined,true)}><Eraser size={15}/>移除</button>
        </div>
        <p>{held?'点击目标格放入手牌，或再次点击棋盒中的棋子取消。':erase?'点击要移除的棋子。':brush?'连续点击棋盘放置，选「移动」结束。':'可移动双方棋子。拖动或依次点选起点和终点，目标格上的棋子会被替换。'}</p>
        <div className="design-row">{(['white','black'] as const).map(s=><button key={s} aria-pressed={s===side} onClick={()=>{setSide(s);select(undefined);}}>{sideLabel(project,s)}</button>)}</div>
        {boxes&&<p>可在棋盒与棋盘之间拖动。收入对方棋盒会变更阵营。</p>}
        <div className="free-supply">{project.pieceTypes.map(t=>
          <button key={t.id} title={t.name} aria-pressed={brush===t.id} onClick={()=>tool(brush===t.id?undefined:t.id)}>
            <span><PieceIcon type={t.id} shape={t.shape} costume={t.costume} side={t.neutral?'neutral':side} symbol={pieceSymbol(t,side)}/></span>
            <small>{t.name}</small>
          </button>)}</div>
      </>}
      {owner?<><div className="design-row">
        <button disabled={!pieces.length} onClick={()=>{tool();steps.replace({...steps.value,pieces:[]});}}>清空棋盘</button>
        <button onClick={reset}>恢复原局</button>
      </div>
      <p>{roomStart?'切换到规则模式将按作品初始布局开局。':apply?'可保存初始布局，或直接用当前摆法创建联机房间。':'退出自由模式后将恢复进入前的对局。'}</p>
      {error&&<p role="alert">{error}</p>}
      {apply&&<button className="button primary" onClick={()=>{try{apply(steps.value);}catch(e){warn((e as Error).message);}}}>设为初始布局</button>}
      </>:<p>{spectator?'正在观看双方自由试棋。':'所有操作实时同步，房主可以撤销或切换模式。'}</p>}
    </div>;
  return {table,tools,reset,owner,label:spectator?'观战中':role==='local'?'不限回合':'双方可操作'};
}

export function DrawingButton({project,update}:{project:Project;update:(next:Project)=>void}){
  const [open,setOpen]=useState(false);
  return <>
    <button className="bi-action open-drawing" onClick={()=>setOpen(true)}><Paintbrush size={15}/>绘制棋盘</button>
    {open&&<Draw project={project} close={()=>setOpen(false)} apply={drawing=>{
      update({...project,board:{...project.board,drawing}});setOpen(false);
    }}/>}
  </>;
}

function Draw({project,close,apply}:{project:Project;close:()=>void;apply:(d:Drawing)=>void}){
  const steps=useSteps(project.board.drawing??blankDrawing),d=steps.value;
  const patch=(p:Partial<Drawing>)=>steps.commit({...d,...p});
  const [mode,setMode]=useState('连线'),[first,start]=useState<Cell>();
  const [color,tint]=useState('#166653'),[text,write]=useState('楚河'),[size,font]=useState(48);
  const [width,weight]=useState(4),[dashed,dash]=useState(false),[alpha,fade]=useState(42);
  const [show,preview]=useState(false),[error,warn]=useState('');
  function paint(cells:Cell[]){
    const hit=(c:Cell)=>cells.some(p=>sameCell(c,p));
    if(mode==='擦除'){
      patch({fills:d.fills.filter(f=>!hit(f.at)),labels:d.labels.filter(l=>!hit(l.at)),lines:d.lines.filter(l=>!hit(l.a)&&!hit(l.b))});
    }else if(mode==='填色'){
      patch({fills:[...d.fills.filter(f=>!hit(f.at)),...cells.map(at=>({at,color,opacity:alpha}))]});
    }
  }
  function click(at:Cell){
    warn('');
    if(mode==='连线'){
      if(!first){start(at);return;}
      start(undefined);
      if(sameCell(first,at))return;
      const lines=d.lines.filter(l=>!(sameCell(l.a,first)&&sameCell(l.b,at)||sameCell(l.b,first)&&sameCell(l.a,at)));
      if(lines.length<d.lines.length)patch({lines});
      else if(lines.length>=576)warn('最多绘制 576 条线。');
      else patch({lines:[...lines,{a:first,b:at,color,width,dashed}]});
    }else if(mode==='文字'){
      if(!text.trim()){warn('请先输入文字。');return;}
      patch({labels:[...d.labels.filter(l=>!sameCell(l.at,at)),{at,text:text.trim(),color,size}]});
    }else paint([at]);
  }
  const board={...project.board,drawing:d};
  return <Desk title="绘制棋盘" subtitle="绘制内容只改变外观，不影响走法和区域规则。" project={project}
    steps={{...steps,undo:r=>{steps.undo(r);start(undefined);}}} close={close} apply={()=>apply(d)} label="应用绘制"
    tools={<>
      <div className="design-row">{['连线','文字','填色','擦除','背景'].map(m=>
        <button key={m} aria-pressed={mode===m} onClick={()=>{setMode(m);start(undefined);warn('');}}>{m}</button>)}</div>
      {['连线','文字','填色'].includes(mode)&&<label>颜色<input type="color" value={color} onChange={e=>tint(e.target.value)}/></label>}
      {mode==='连线'&&<>
        <label>线宽<input type="range" min="1" max="12" value={width} onChange={e=>weight(+e.target.value)}/>{width}</label>
        <label>虚线<input type="checkbox" checked={dashed} onChange={e=>dash(e.target.checked)}/></label>
        <p>{first?'请选择终点，重复点击起点可取消。':'依次点击两格连线，重复连线可删除。'}</p>
      </>}
      {mode==='文字'&&<>
        <input aria-label="棋盘文字" maxLength={16} value={text} onChange={e=>write(e.target.value)}/>
        <label>字号<input type="range" min="16" max="90" value={size} onChange={e=>font(+e.target.value)}/>{size}</label>
        <p>点击格子放置或替换文字，以格心对齐。</p>
      </>}
      {mode==='填色'&&<>
        <label>不透明度<input type="range" min="5" max="100" value={alpha} onChange={e=>fade(+e.target.value)}/>{alpha}%</label>
        <p>点击或拖动涂色，也可直接填充已有区域。</p>
        <div className="design-row">{project.regions.filter(r=>r.cells.length&&r.tag!=='board-void').map(r=>
          <button key={r.id} onClick={()=>paint(r.cells)}>填充{r.name}</button>)}</div>
      </>}
      {mode==='擦除'&&<p>点击或拖动，擦除格上的文字、颜色和以此为端点的连线。</p>}
      {mode==='背景'&&<>
        <LocalImage background value={d.background} change={background=>patch({background})}/>
        <label>不透明度<input type="range" min="5" max="100" value={d.opacity} onChange={e=>patch({opacity:+e.target.value})}/>{d.opacity}%</label>
        <p>图片居中裁切，压缩后随作品一起保存。</p>
      </>}
      {error&&<p role="alert">{error}</p>}
      <label>预览棋子<input type="checkbox" checked={show} onChange={e=>preview(e.target.checked)}/></label>
      <div className="design-row"><button onClick={()=>{start(undefined);steps.commit(blankDrawing);}}>清空绘制</button></div>
    </>}>
    {flip=><Board project={{...project,board}} pieces={show?project.pieces:[]} flipped={flip} selected={first}
      tool={mode==='填色'||mode==='擦除'?'region':'draw'} onCell={click} onPaint={paint}/>}
  </Desk>;
}
