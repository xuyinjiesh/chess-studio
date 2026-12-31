import {useState} from 'react';
import {basicCostume,type Costume,type Face} from './design';
import {CustomFace} from './DesignArt';
import {LocalImage} from './LocalImage';
import {pieceSymbol,sideLabel,type Side,type Project,type PieceType} from './model';

export function CostumeEditor({piece,project,change,current}:{current:Side;piece:PieceType;project:Project;change:(p:Partial<PieceType>)=>void}){
  const [side,setSide]=useState<Side>(piece.neutral?'white':current);
  const design=piece.costume;
  if(!design)return <button className="pi-action design-start" onClick={()=>change({costume:basicCostume})}>自定义造型与配色</button>;
  const patch=(p:Partial<Costume>)=>change({costume:{...design,...p}});
  const face=(p:Partial<Face>,target=side)=>patch({[target]:{...design[target],...p}});
  return <div className="costume-editor">
    <div className="design-row">{(['white','black'] as const).filter(s=>!piece.neutral||s==='white').map(s=>
      <button key={s} aria-pressed={s===side} onClick={()=>setSide(s)}>
        <span className="face-sample"><CustomFace design={design} side={s} symbol={pieceSymbol(piece,s)}/></span>
        {piece.neutral?'中立':sideLabel(project,s)}
      </button>)}
      <button onClick={()=>change({costume:undefined})}>恢复默认</button>
    </div>
    <div className="design-row">
      <select aria-label="棋子轮廓" value={design.cut} onChange={e=>patch({cut:e.target.value as Costume['cut']})}>
        <option value="round">圆形</option><option value="square">圆角方形</option><option value="shogi">将棋形</option><option value="hex">六边形</option><option value="plain">无底板</option>
      </select>
      <select aria-label="棋子字体" value={design.font} onChange={e=>patch({font:e.target.value as Costume['font']})}>
        <option value="kai">楷体</option><option value="serif">宋体</option><option value="sans">黑体</option>
      </select>
    </div>
    <label className="design-row">大小<input aria-label="棋子大小" type="range" min="55" max="100" value={design.scale} onChange={e=>patch({scale:+e.target.value})}/>{design.scale}%</label>
    <div className="design-row">{(['fill','ink','edge'] as const).map((key,i)=>
      <label key={key}>{['底色','文字','边框'][i]}<input type="color" value={design[side][key]} onChange={e=>face({[key]:e.target.value})}/></label>)}</div>
    {(['white','black'] as const).map(s=><div key={s} hidden={s!==side}><LocalImage value={design[s].image} change={image=>face({image},s)}/></div>)}
  </div>;
}
