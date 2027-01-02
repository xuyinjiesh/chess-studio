import { useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, ChevronRight, Copy, GitBranch, Plus, Trash2 } from 'lucide-react';
import { Modal } from './components';
import { sameCell, type Cell, type Project } from './model';
import { castle, enPassant } from './visual';
import { readSpecial, type SpecialMove } from './visual-schema';

const kinds={move:'额外移动',link:'双棋联动',take:'异位吃子'};
const origin={row:0,col:0};
function describe(c:Cell,hex:boolean) {
  if (hex) return 'q '+c.col+'  r '+c.row;
  return [(c.col<0?'左':'右')+Math.abs(c.col),(c.row<0?'前':'后')+Math.abs(c.row)]
    .filter((_,i)=>i?c.row:c.col).join(' ')||'原点';
}

type Props={
  project:Project; type:string; icon:ReactNode;
  moves:SpecialMove[]; save:(moves:SpecialMove[])=>void;
};

export function SpecialMoves({project,type,icon,moves,save}:Props) {
  const [editing,setEditing]=useState<number>();
  const hex=project.board.pattern==='hex';
  return <section className="vr-specials">
    <div className="pi-line">
      <h3><GitBranch size={15}/>特殊走法</h3>
      <button className="pi-link" disabled={moves.length>=16} onClick={()=>setEditing(moves.length)}><Plus size={14}/>添加走法</button>
    </div>
    {moves.map((move,i)=><div key={i} className="vr-item">
      <button className="vr-edit" aria-label={'编辑'+move.name} onClick={()=>setEditing(i)}>
        <span><b>{move.name}</b><small>{kinds[move.kind]} · {describe(move.to,hex)}{move.mirror?' · 镜像':''}</small></span><ChevronRight size={14}/>
      </button>
      {i>0&&<button title="上移" aria-label={'上移'+move.name} onClick={()=>{
        const next=moves.slice();
        next.splice(i-1,2,move,moves[i-1]);
        save(next);
      }}><ArrowUp size={14}/></button>}
      <button title="复制" aria-label={'复制'+move.name} disabled={moves.length>=16} onClick={()=>{
        save([...moves,{...move,name:move.name.slice(0,27)+' · 副本'}]);
      }}><Copy size={14}/></button>
      <button title="删除" aria-label={'删除'+move.name} onClick={()=>save(moves.filter((_,j)=>j!==i))}><Trash2 size={14}/></button>
    </div>)}
    <p className="pi-note">{moves.length?'同一落点优先采用第一条满足条件的特殊走法。':'可添加王车易位、吃过路兵或自定义联动。'}</p>
    {editing!==undefined&&createPortal(<SpecialEditor project={project} type={type} icon={icon} initial={moves[editing]}
      close={()=>setEditing(undefined)} apply={move=>{
        const next=moves.slice();next[editing]=move;
        setEditing(undefined);save(next);
      }}/>,document.querySelector('.studio')!)}
  </section>;
}

type Point='to'|'at'|'bring'|'last';
type Flag='first'|'partnerFirst'|'safe'|'clear'|'mirror';
function SpecialEditor({project,type,icon,initial,close,apply}:Pick<Props,'project'|'type'|'icon'>&{
  initial?:SpecialMove; close:()=>void; apply:(move:SpecialMove)=>void;
}) {
  const hex=project.board.pattern==='hex';
  const rook=project.pieceTypes.find(t=>t.id==='r'&&!t.neutral)?.id;
  const [move,setMove]=useState<SpecialMove>(initial||{name:'额外移动',kind:'move',to:{row:-2,col:0},clear:true});
  const [point,setPoint]=useState<Point>('to');
  const [error,setError]=useState('');
  const linked=move.kind==='link', take=move.kind==='take';
  const points:Point[]=['to'];
  if (linked||take) points.push('at');
  if (linked) points.push('bring');
  if (move.last) points.push('last');
  const labels={to:'自身落点',at:take?'被吃棋子':'联动棋子',bring:'联动落点',last:'上步起点'};
  const marks={to:'终',at:take?'敌':'友',bring:'至',last:'前'};
  const active=move[point]||move.to;
  const radius=Math.min(5,Math.max(3,...points.map(k=>{
    const c=move[k]!;
    return Math.max(Math.abs(c.row),Math.abs(c.col),hex?Math.abs(c.row+c.col):0);
  })));
  const n=2*radius+1;
  const cells=Array.from({length:n*n},(_,i)=>({row:Math.floor(i/n)-radius,col:i%n-radius}))
    .filter(c=>!hex||Math.abs(c.row+c.col)<=radius);
  function change(patch:Partial<SpecialMove>) {
    setMove({...move,...patch});setError('');
  }
  function setKind(kind:SpecialMove['kind']) {
    if (kind===move.kind) return;
    const name=move.name===kinds[move.kind]?kinds[kind]:move.name;
    setPoint('to');
    change({kind,name,at:kind==='move'?undefined:move.at||{row:0,col:1},
      bring:kind==='link'?(move.bring||origin):undefined,last:undefined,partnerFirst:false,
      type:kind==='move'?undefined:move.type});
  }
  function flag(k:Flag,label:string) {
    return <label><input type="checkbox" checked={!!move[k]} onChange={e=>change({[k]:e.target.checked})}/>{label}</label>;
  }
  function coordinate(axis:'row'|'col') {
    const vertical=axis==='row';
    const label=hex?(vertical?'r':'q'):(vertical?'前后':'左右');
    return <label>{label}
      <select aria-label={labels[point]+label} value={active[axis]}
        onChange={e=>change({[point]:{...active,[axis]:Number(e.target.value)}})}>
        {Array.from({length:47},(_,i)=>i-23).map(v=><option key={v} value={v}>{!v||hex?v:describe({...origin,[axis]:v},false)}</option>)}
      </select>
    </label>;
  }
  function limit(k:'rank'|'file',label:string,max:number) {
    return <label>{label}<select value={move[k]||0} onChange={e=>change({[k]:Number(e.target.value)||undefined})}>
      <option value={0}>不限</option>
      {Array.from({length:Math.max(max,move[k]||0)},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
    </select></label>;
  }
  const mirrored=(c:Cell)=>({row:c.row,col:hex?-c.col-c.row:-c.col});
  function commit(){
    try {
      apply(readSpecial(move,new Set(project.pieceTypes.map(t=>t.id))));
    } catch(e) { setError((e as Error).message); }
  }
  return <Modal title={initial?'编辑特殊走法':'添加特殊走法'} onClose={close}>
    <div className="vr-dialog">
      <div className="vr-presets">
        <span>套用模板</span>
        {['短易位','长易位','吃过路兵'].map((label,i)=><button className="button" key={label} onClick={()=>{
          setMove(i===2?enPassant(type):castle(i===0,rook));
          setPoint('to');setError('');
        }}>{label}</button>)}
      </div>
      <div className="vr-columns">
        <div>
          <div className={'vr-grid'+(hex?' hex':'')} role="group" aria-label="特殊走法落点图" style={{'--size':n} as CSSProperties}>
            {cells.map(c=>{
              const center=sameCell(c,origin);
              const mark=points.find(k=>sameCell(c,move[k]!));
              const ghost=move.mirror&&points.find(k=>sameCell(c,mirrored(move[k]!)));
              return <button key={c.row+','+c.col}
                style={hex?{left:(c.col+c.row/2+radius)*100/n+'%',top:(c.row+radius)*100/n+'%'}:undefined}
                aria-label={describe(c,hex)} aria-pressed={sameCell(c,active)} disabled={center&&point!=='bring'}
                className={center?'vr-origin':''} title={describe(c,hex)}
                onClick={()=>change({[point]:c})}>
                {center&&icon}
                {mark?<b data-role={mark}>{marks[mark]}</b>:ghost?<small>{marks[ghost]}</small>:null}
              </button>;
            })}
          </div>
          <div className="vr-points">
            {points.map(k=><button key={k} aria-pressed={point===k} onClick={()=>setPoint(k)}>
              <b data-role={k}>{marks[k]}</b>{labels[k]}<small>{describe(move[k]!,hex)}</small>
            </button>)}
          </div>
          <div className="vr-pair">{coordinate('col')}{coordinate('row')}</div>
          <p>{hex?'按己方轴坐标设置，黑方旋转 180°。':'向上为前，左右按棋盘固定列。'}选中标记后点图修改位置，远处格可用坐标设置。</p>
        </div>
        <div className="vr-fields">
          <label>名称<input maxLength={32} value={move.name} onChange={e=>change({name:e.target.value})}/></label>
          <label>效果<select value={move.kind} onChange={e=>setKind(e.target.value as SpecialMove['kind'])}>
            {Object.entries(kinds).map(([id,name])=><option key={id} value={id}>{name}</option>)}
          </select></label>
          {(linked||take)&&<label>{take?'敌方棋种':'己方棋种'}<select value={move.type||''} onChange={e=>change({type:e.target.value||undefined})}>
            <option value="">任意</option>
            {project.pieceTypes.filter(t=>!t.neutral).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>}
          <p>{linked?'自身落到空格，同时将友子移到指定位置。':take?'自身落到空格，吃掉另一格上的敌子。':'增加一个独立的空格落点。'}</p>
          <h3>起点与条件</h3>
          <div className="vr-pair">{limit('rank','己方第几排',project.board.rows)}{limit('file','从左第几列',project.board.cols)}</div>
          {flag('first','自身从未移动')}
          {linked&&flag('partnerFirst','联动棋子从未移动')}
          {(linked||take)&&<label><input type="checkbox" checked={!!move.last} onChange={e=>{
            change({last:e.target.checked?{row:-2,col:move.at!.col}:undefined});
            setPoint(e.target.checked?'last':'to');
          }}/>{take?'敌子':'友子'}上一步从指定格移来</label>}
          {flag('clear',linked?'双方路径及两子之间无阻挡':'沿直线经过的格子须为空')}
          {flag('safe','起点、经过格和终点均安全')}
          {flag('mirror','同时允许左右镜像走法')}
        </div>
      </div>
      {error&&<div className="vr-error" role="alert">{error}</div>}
      <div className="vr-footer">
        <button className="button" onClick={close}>取消</button>
        <button className="button primary" onClick={commit}>保存走法</button>
      </div>
    </div>
  </Modal>;
}
