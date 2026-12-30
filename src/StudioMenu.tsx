import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, Undo2, Redo2, Copy, ClipboardPaste, Eraser, Plus, FlipVertical, MousePointer2, Grid2X2, Save, Layers, Play, Square, Home, Link, TextSelect, Scissors, Check, Sparkles, type LucideIcon } from 'lucide-react';
import {coord,otherSide,sameCell,sideLabel,type Cell,type Project,type Piece,type Side} from './model';
import {isVisual} from './visual';
import {CUSTOM_CODE} from './templates';
import {toggleHole} from './BoardInspector';
import {pieceBoxSides} from './piece-box';

export type Brush={type:string;side:Side};
interface Props {
  project:Project; playing:boolean; gallery:boolean; locked:boolean; brush:Brush;
  store:(piece:Piece)=>void; update:(p:Project)=>void; select:(c:Cell)=>void; place:(c:Cell,b:Brush)=>void;
  flip:()=>void; start:()=>void; undo:(redo?:boolean)=>void; save:()=>void;
  toast:(msg:string)=>void; editor:()=>void; assistant:(type:string)=>void;
}
type Target={x:number;y:number;cell?:Cell;field?:HTMLInputElement|HTMLTextAreaElement;dialog:boolean};
export function StudioMenu({project,playing,gallery,locked,brush,store,update,select,place,flip,start,undo,save,toast,editor,assistant}:Props){
  const [target,setTarget]=useState<Target>();
  const [buffer,setBuffer]=useState<Brush>();
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    function open(e:MouseEvent){
      e.preventDefault();
      const el=e.target as HTMLElement;
      const field=el.closest<HTMLInputElement|HTMLTextAreaElement>('input:not([type=color]):not([type=checkbox]),textarea')||undefined;
      const node=el.closest<HTMLElement>('.canvas .board [data-row]');
      const cell=node?{row:Number(node.dataset.row),col:Number(node.dataset.col)}:undefined;
      setTarget({x:e.clientX,y:e.clientY,field,cell,dialog:!!el.closest('.modal-backdrop')});
    }
    function close(){setTarget(undefined);}
    function outside(e:Event){if(!ref.current?.contains(e.target as Node))close();}
    function key(e:KeyboardEvent){
      if(!ref.current)return;
      if(e.key==='Escape'){close();e.preventDefault();e.stopPropagation();}
      else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();
        const buttons=Array.from(ref.current.querySelectorAll<HTMLButtonElement>('button:enabled'));
        const i=buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(i+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length]?.focus();
      }else if(e.key==='Tab')close();
    }
    document.addEventListener('contextmenu',open);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',key,true);
    document.addEventListener('scroll',outside,true);
    window.addEventListener('resize',close);
    window.addEventListener('blur',close);
    window.addEventListener('hashchange',close);
    return ()=>{
      document.removeEventListener('contextmenu',open);
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('keydown',key,true);
      document.removeEventListener('scroll',outside,true);
      window.removeEventListener('resize',close);
      window.removeEventListener('blur',close);
      window.removeEventListener('hashchange',close);
    };
  },[]);
  useLayoutEffect(()=>{
    const menu=ref.current;if(!target||!menu)return;
    menu.style.left=Math.max(6,Math.min(target.x,innerWidth-menu.offsetWidth-8))+'px';
    menu.style.top=Math.max(6,Math.min(target.y,innerHeight-menu.offsetHeight-8))+'px';
    if(!target.field)menu.querySelector<HTMLButtonElement>('button:enabled')?.focus({preventScroll:true});
  },[target]);
  if(!target)return null;
  const {cell,field}=target;
  const piece=cell&&project.pieces.find(p=>sameCell(p,cell));
  const hole=cell&&project.board.holes?.some(h=>sameCell(h,cell));
  const name=(type:string)=>project.pieceTypes.find(t=>t.id===type)?.name;
  function item(Icon:LucideIcon,label:string,action:()=>void,disabled=false,hint=''){
    return <button type="button" role="menuitem" disabled={disabled} onClick={()=>{setTarget(undefined);action();}}><Icon size={15}/>{label}{hint&&<kbd>{hint}</kbd>}</button>;
  }
  async function clipboard(action:'cut'|'paste'|'copy'){
    if(!field)return;
    const a=field.selectionStart??0,b=field.selectionEnd??field.value.length;
    try{
      if(action!=='paste')await navigator.clipboard.writeText(field.value.slice(a,b));
      if(action==='copy')return;
      const text=action==='paste'?await navigator.clipboard.readText():'';
      field.focus();
      field.setSelectionRange(a,b);
      if(!document.execCommand(text?'insertText':'delete',false,text))toast('请使用键盘快捷键。');
    }catch{toast('剪贴板不可用，请使用键盘快捷键。');}
  }
  const link=()=>void navigator.clipboard?.writeText(location.href).then(()=>toast('链接已复制。')).catch(()=>toast('无法复制链接。'));
  return <div className="studio-menu" role="menu" ref={ref} onPointerDown={e=>e.preventDefault()}>
    {field?<>
      {item(TextSelect,'全选',()=>field.select())}
      {item(Copy,'复制',()=>void clipboard('copy'),field.type==='password'||field.selectionStart===field.selectionEnd)}
      {item(Scissors,'剪切',()=>void clipboard('cut'),field.type==='password'||field.readOnly||field.selectionStart===field.selectionEnd)}
      {item(ClipboardPaste,'粘贴',()=>void clipboard('paste'),field.readOnly)}
    </>:target.dialog?<>{item(Check,'继续编辑',()=>{})}</>:gallery?<>{item(Link,'复制当前链接',link)}{item(Home,'返回编辑器',editor)}</>:<>
      {cell&&!playing&&<>
        <strong>{coord(cell,project.board.rows)} <ChevronRight size={12}/> {hole?'镂空':piece?sideLabel(project,piece.side)+' · '+name(piece.type):'空格'}</strong>
        {piece?<>{item(MousePointer2,'编辑棋子规则',()=>select(cell))}
          {item(Sparkles,'让 AI 修改规则',()=>{select(cell);assistant(piece.type);})}
          {item(Copy,'复制棋子',()=>{setBuffer({type:piece.type,side:piece.side});toast('已复制，可在目标格右键粘贴。');})}
          {item(FlipVertical,'切换阵营',()=>update({...project,pieces:project.pieces.map(p=>p.id===piece.id?{...p,side:otherSide(p.side)}:p)}))}
          {item(Eraser,'移除棋子',()=>update({...project,pieces:project.pieces.filter(p=>p.id!==piece.id)}),false,'Del')}
        </>:!hole&&item(Plus,'放置'+sideLabel(project,brush.side)+' · '+name(brush.type),()=>place(cell,brush))}
        {!hole&&buffer&&name(buffer.type)&&item(ClipboardPaste,'粘贴'+sideLabel(project,buffer.side)+' · '+name(buffer.type),()=>place(cell,buffer))}
        {piece&&item(Layers,pieceBoxSides(project).includes(piece.side)?'移至手牌区':'添加棋盒并移入',()=>store(piece))}
        {item(Grid2X2,hole?'恢复棋格':'挖空此格',()=>{
          if(!isVisual(project)&&(project.rules.engine!=='custom'||project.rules.code===CUSTOM_CODE)&&!confirm('挖空将切换为可视化规则并清除该格内容，继续吗？'))return;
          update(toggleHole(project,cell));
        })}
        <hr/>
      </>}
      {item(Undo2,'撤销',()=>undo(),locked,'Ctrl Z')}
      {item(Redo2,'重做',()=>undo(true),locked,'Ctrl ⇧ Z')}
      {item(FlipVertical,'翻转棋盘',flip,false,'F')}
      {!playing&&item(Save,'保存作品',save,false,'Ctrl S')}
      {item(playing?Square:Play,playing?'返回编辑':'开始试玩',start,locked,'Space')}
    </>}
  </div>;
}
