import {pieceLetterLayout} from './appearance';
import {boardMetrics,cellCenter,cellVertices} from './board-geometry';
import type {Costume} from './design';
import type {Project,Side} from './model';
import {facePaths,fonts} from './design';
import './design.css';

export function CustomFace({design,side,symbol}:{design:Costume;side:Side;symbol:string}){
  const {fill,edge,ink,image}=design[side];
  const {chars,columns,size}=pieceLetterLayout(symbol);
  const rows=Math.ceil(chars.length/columns), step=size*.92;
  const plain=design.cut==='plain';
  return <svg className="custom-face" data-face={side} viewBox="0 0 100 100" aria-hidden="true" style={{width:design.scale+'%',height:design.scale+'%'}}>
    {!plain&&<path d={facePaths[design.cut]} transform={design.cut==='shogi'&&side==='black'?'rotate(180 50 50)':undefined} strokeLinejoin="round" strokeWidth="4" stroke={edge} fill={fill}/>}
    {image?<image href={image} x={plain?0:16} y={plain?0:16} height={plain?100:68} width={plain?100:68}/>:<g fill={ink} textAnchor="middle" dominantBaseline="central" fontFamily={fonts[design.font]} fontSize={step} fontWeight="bold">
      {chars.map((ch,i)=>{
        const row=Math.floor(i/columns),count=Math.min(columns,chars.length-row*columns);
        return <text key={i} x={50+(i%columns-(count-1)/2)*step} y={50+(row-(rows-1)/2)*step}>{ch}</text>;
      })}
    </g>}
  </svg>;
}

export function DrawingLayer({board,flipped}:{board:Project['board'];flipped:boolean}){
  const d=board.drawing!;
  const {width,height}=boardMetrics(board);
  const tiles=board.pattern==='hex'||board.pattern==='checker';
  return <svg className="board-decoration" aria-hidden="true" viewBox={'0 0 '+width+' '+height} preserveAspectRatio="none">
    {tiles&&Array.from({length:board.rows*board.cols},(_,i)=>{
      const row=Math.floor(i/board.cols),col=i%board.cols;
      return <path key={i} d={'M'+cellVertices(board,{row,col},flipped).map(p=>p.x+','+p.y).join('L')+'Z'} fill={(row+col)%2?board.dark:board.light}/>;
    })}
    {d.background&&<image href={d.background} width={width} height={height} preserveAspectRatio="xMidYMid slice" opacity={d.opacity/100} transform={flipped?'rotate(180 '+width/2+' '+height/2+')':undefined}/>}
    {d.fills.map(({at,color,opacity},i)=><polygon key={i} points={cellVertices(board,at,flipped).map(p=>p.x+','+p.y).join(' ')} fill={color} opacity={opacity/100}/>)}
    {d.lines.map(({a,b,color,width,dashed},i)=>{
      const start=cellCenter(board,a,flipped),end=cellCenter(board,b,flipped);
      return <line key={i} x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dashed?'14 12':undefined}/>;
    })}
    {d.labels.map(({at,text,color,size},i)=><text key={i} {...cellCenter(board,at,flipped)} fill={color} fontSize={size} textAnchor="middle" dominantBaseline="central" fontFamily={fonts.kai} fontWeight="bold">{text}</text>)}
  </svg>;
}
