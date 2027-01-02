import { cropDrawing } from './design';
import { DrawingButton } from './DesignDesk';
import { useState, type CSSProperties } from 'react';
import { Check, Eraser, Infinity as InfinityIcon, Minus, Paintbrush, Plus, Trash2 } from 'lucide-react';
import { BOARD_THEMES, boardAppearance } from './appearance';
import { PieceIcon } from './Board';
import { hexBoundaryCells } from './board-geometry';
import { pieceSymbol, sideLabel, uid, type Cell, type Project, type Region, type Side } from './model';
import { CUSTOM_CODE } from './templates';
import { asVisual, isVisual, type VisualSpec } from './visual';
import { pieceBoxSides, returnsToHand, setPieceBoxSides, usesStoneSupply } from './piece-box';
import './board-inspector.css';

type Props = {
  project: Project;
  update: (next: Project) => void;
  mode: 'board' | 'regions';
  tool: string;
  setTool: (tool: 'mask' | 'region' | 'select') => void;
  region: string;
  setRegion: (id: string) => void;
};

const cellKey = ({row,col}: Cell) => row * 24 + col;
const layouts = [
  ['checker','方格棋盘'], ['cells','格内网格'], ['grid','交叉网格'],
  ['hex','六边形'], ['xiangqi','象棋棋盘'],
] as const;
const shapes = ['矩形','切角','椭圆','菱形','十字'] as const;
type Shape = typeof shapes[number];

function inside(shape: Shape, {row,col}: Cell, rows: number, cols: number) {
  const x = Math.abs((col*2+1-cols)/cols), y = Math.abs((row*2+1-rows)/rows);
  switch (shape) {
    case '矩形': return true;
    case '切角': return x < .62 || y < .62;
    case '椭圆': return x*x+y*y <= .99;
    case '菱形': return x+y <= 1.00001;
    case '十字': return x <= .34 || y <= .34;
  }
}

function shapeHoles(shape: Shape, rows: number, cols: number) {
  const holes: Cell[] = [];
  for(let row = 0; row < rows; row++) for(let col = 0; col < cols; col++) {
    if(!inside(shape,{row,col},rows,cols)) holes.push({row,col});
  }
  return holes;
}

function allowVisual(project: Project) {
  return isVisual(project) || project.rules.engine !== 'custom' || project.rules.code === CUSTOM_CODE
    || confirm('这项编辑会用可视化规则替换当前 JavaScript 脚本。建议先导出项目备份，继续吗？');
}

// Keep the initial setup, terrain and board mask in the same coordinate system.
function reshape(project: Project, patch: Partial<Project['board']>): Project {
  const board = {...project.board, ...patch};
  if (patch.pattern === 'xiangqi') { board.rows = 10; board.cols = 9; }
  const {rows,cols} = board;
  if (board.pattern === 'xiangqi' && (rows !== 10 || cols !== 9)) board.pattern = 'grid';
  const inBounds = (c: Cell) => c.row >= 0 && c.row < rows && c.col >= 0 && c.col < cols;
  const holes = board.holes?.filter(inBounds) ?? [];
  if (holes.length >= rows * cols) return project;
  if (holes.length) board.holes = holes;
  else delete board.holes;
  const missing = new Set(holes.map(cellKey));
  const active = (c: Cell) => inBounds(c) && !missing.has(cellKey(c));
  if(board.drawing) board.drawing=cropDrawing(board.drawing,active);
  const next = {...project, board, pieces:project.pieces.filter(active), regions:project.regions.map(region=>{
    const edge = board.pattern === 'hex' && /^hex-edge-(top|bottom|left|right)$/.test(region.tag);
    const cells = edge ? hexBoundaryCells(board,region.tag.slice(9)) : region.cells;
    return {...region, cells:cells.filter(active)};
  })};
  const {engine} = project.rules;
  const incompatible = engine === 'chess' && (rows !== 8 || cols !== 8 || board.pattern === 'hex')
    || engine === 'xiangqi' && (rows !== 10 || cols !== 9 || board.pattern === 'hex');
  if (isVisual(project) || incompatible || (holes.length && patch.holes)) {
    return allowVisual(project) ? asVisual(next,project.board.pattern) : project;
  }
  return next;
}

// The first cell chooses paint vs erase. Revisiting a cell never toggles it twice.
export function paintCells(project: Project, tool: string, region: string, cells: Cell[]): Project {
  if (!cells.length) return project;
  const selected = project.regions.find(r=>r.id===region);
  if (tool !== 'mask' && (tool !== 'region' || !selected)) return project;
  const holes = project.board.holes ?? [];
  const target = tool === 'mask' ? holes : selected!.cells;
  const result = new Map(target.map(c=>[cellKey(c),c]));
  const remove = result.has(cellKey(cells[0]));
  const missing = new Set(holes.map(cellKey));
  for(const {row,col} of cells) {
    const key = cellKey({row,col});
    if (tool !== 'mask' && missing.has(key)) continue;
    if (remove) result.delete(key);
    else result.set(key,{row,col});
  }
  const updated = [...result.values()];
  if (tool === 'mask') return reshape(project,{holes:updated});
  return {...project,regions:project.regions.map(r=>r===selected?{...r,cells:updated}:r)};
}

export function toggleHole(project: Project, cell: Cell) {
  return paintCells(project,'mask','',[cell]);
}

function Counter({name,value,min=0,max=99,change}:{
  name: string; value: number; min?: number; max?: number; change: (n:number)=>void;
}) {
  const [entry,setEntry] = useState<string>();
  function commit(){
    setEntry(undefined);
    if(entry === undefined || !entry.trim()) return;
    const n = Number(entry);
    if(Number.isInteger(n) && n >= min && n <= max && n !== value) change(n);
  }
  return <div className="bi-counter">
    <button aria-label={'减少'+name} disabled={value<=min} onClick={()=>change(value-1)}><Minus size={13}/></button>
    <input aria-label={name} type="number" inputMode="numeric" min={min} max={max} value={entry??value}
      onFocus={e=>e.currentTarget.select()} onChange={e=>setEntry(e.target.value)} onBlur={commit}
      onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape')setEntry(undefined);}}/>
    <button aria-label={'增加'+name} disabled={value>=max} onClick={()=>change(value+1)}><Plus size={13}/></button>
  </div>;
}

function BoardSettings({project,update,tool,setTool}: Props) {
  const {board} = project;
  const {rows,cols,pattern,holes=[]} = board;
  const missing = new Set(holes.map(cellKey));
  const activeShape = shapes.find(shape=>{
    const preset = shapeHoles(shape,rows,cols);
    return preset.length===holes.length && preset.every(cell=>missing.has(cellKey(cell)));
  });
  const appearance = boardAppearance(board);
  const style = (patch: Partial<Project['board']>)=>update({...project,board:{...board,...patch}});
  const [error,setError] = useState('');
  function resize(patch: Partial<Project['board']>) {
    if(activeShape && activeShape!=='矩形' && isVisual(project) && (patch.rows || patch.cols || patch.pattern==='xiangqi')){
      const h = patch.pattern==='xiangqi'?10:patch.rows??rows;
      const w = patch.pattern==='xiangqi'?9:patch.cols??cols;
      patch={...patch,holes:shapeHoles(activeShape,h,w)};
    }
    const next = reshape(project,patch);
    setError(next === project ? '请先恢复一些格子，棋盘至少要保留一个可用格。' : '');
    if(next!==project)update(next);
  }
  return <>
    <section>
      <DrawingButton project={project} update={update}/>
      <h3>棋盘尺寸<small>3 – 24 格</small></h3>
      <div className="bi-dimensions">
        <div>列<Counter name="棋盘列数" value={cols} min={3} max={24} change={cols=>resize({cols})}/></div>
        <span>×</span>
        <div>行<Counter name="棋盘行数" value={rows} min={3} max={24} change={rows=>resize({rows})}/></div>
      </div>
      {error&&<p role="alert">{error}</p>}
      <label className="bi-field">布局类型
        <select value={pattern} onChange={e=>resize({pattern:e.target.value as typeof pattern})}>
          {layouts.map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {pattern==='hex'&&<label className="bi-field">六边形布局
        <select value={board.hexLayout||'offset'} onChange={e=>resize({hexLayout:e.target.value as 'offset'|'rhombus'})}>
          <option value="offset">交错矩形</option><option value="rhombus">菱形（六贯棋）</option>
        </select>
      </label>}
    </section>
    <section>
      <h3>棋盘形状<small>{rows*cols-holes.length} 个可用格</small></h3>
      <div className="bi-shapes">
        {shapes.map(shape=><button key={shape} aria-pressed={activeShape===shape}
          onClick={()=>{
            setError('');
            const next=reshape(project,{holes:shapeHoles(shape,rows,cols)});
            if(next!==project)update(next);
          }}>
          <svg width="25" height="25" viewBox="0 0 35 35" aria-hidden="true" fill="currentColor">
            {Array.from({length:49},(_,i)=>{
              const row=Math.floor(i/7),col=i%7;
              return inside(shape,{row,col},7,7)&&<rect key={i} x={col*5} y={row*5} width="4" height="4" rx=".8"/>;
            })}
          </svg>{shape}
        </button>)}
      </div>
      <button className="bi-action" aria-pressed={tool==='mask'} onClick={()=>setTool(tool==='mask'?'select':'mask')}>
        {tool==='mask'?<Check size={15}/>:<Eraser size={15}/>}{tool==='mask'?'完成形状编辑':'自由挖空 / 恢复'}
      </button>
      <p>{tool==='mask'?'点击或拖动来挖空，从空洞开始拖动可恢复。':'裁去的格子会同时移除棋子和区域标记。'}{!isVisual(project)&&(project.rules.engine==='chess'||project.rules.engine==='xiangqi'?'改动标准尺寸或形状会启用可视化规则。':'异形棋盘会启用可视化规则。')}</p>
    </section>
    <section>
      <h3>棋盘外观<small>{appearance.name}</small></h3>
      <div className="bi-swatches">
        {BOARD_THEMES.map(t=><button key={t.id} aria-pressed={appearance.id===t.id}
          aria-label={'棋盘风格：'+t.name} title={t.name} onClick={()=>style({theme:t.id,light:t.light,dark:t.dark})}>
          <i style={{background:`conic-gradient(${t.light} 25%,${t.dark} 0 50%,${t.light} 0 75%,${t.dark} 0)`,borderColor:t.frameB}}/>
        </button>)}
      </div>
      <div className="bi-colors">
        {(['light','dark'] as const).map((key,i)=><label key={key}><input type="color" aria-label={i?'深色格颜色':'浅色格颜色'} value={board[key]} onChange={e=>style({[key]:e.target.value,theme:'custom'})}/>{i?'深格':'浅格'}<span>{board[key]}</span></label>)}
      </div>
      <label className="bi-coords">显示坐标<input type="checkbox" checked={board.coordinates} onChange={e=>style({coordinates:e.target.checked})}/></label>
    </section>
  </>;
}

const sides: Side[] = ['white','black'];
const regionColors = ['#19836b','#d39632','#5979d5','#c54e65','#965fc3'];
const handLayouts = [
  ['right','棋盘右侧'], ['left','棋盘左侧'], ['sides','左右分置'], ['rows','上下分置'],
] as const;

function HandSettings({project,update,setTool}: Pick<Props,'project'|'update'|'setTool'>) {
  const layout = project.ui.handLayout ?? 'right';
  const next = asVisual(project);
  const config = next.rules.visual!;
  const {hands,infinite={white:[],black:[]}} = config;
  const active = pieceBoxSides(project);
  const stones = usesStoneSupply(project);
  const hasBoxes = active.length>0;
  const hasReturns = Object.values(config.pieces).some(r=>r.events.some(returnsToHand));
  function manage(selected:Side[]){
    if(!allowVisual(project))return;
    const stocked = active.filter(s=>!selected.includes(s) &&
      (infinite[s].length || Object.values(hands[s]).some(n=>n>0)));
    if(!stones && stocked.length && !confirm('删除棋盒将清空其中的初始手牌和无限取用设置。可用撤销恢复，继续吗？'))return;
    update(setPieceBoxSides(project,selected));
    setTool('select');
  }
  function change(patch: Partial<Pick<VisualSpec,'recall'|'captureToHand'|'hands'|'infinite'>>) {
    if(project.rules.engine==='custom' ? !allowVisual(project)
      : !confirm('修改手牌规则会切换为可视化规则。继续吗？继续吗？'))return;
    update({...next,ui:{...next.ui,handSides:hasBoxes?active:sides},rules:{...next.rules,visual:{...config,...patch}}});
    setTool('select');
  }
  function stock(id:string,name:string,side:Side) {
    const rule=config.pieces[id];
    if (rule.drop?.supply==='free'&&(rule.action==='place'||rule.action==='both'))
      return <span key={side} title="在棋子规则中切换为从棋盒取用">∞ 直接落子</span>;
    if (rule.action==='fixed'||rule.action==='move') return <span key={side} title="该棋种不能落子">—</span>;
    const unlimited = infinite[side].includes(id);
    const n = Object.hasOwn(hands[side],id) ? hands[side][id] : 0;
    const label = sideLabel(project,side)+name;
    return <div key={side} className="bi-stock">
      {!unlimited&&<Counter name={label+'手牌数量'} value={n}
        change={value=>change({hands:{...hands,[side]:{...hands[side],[id]:value}}})}/>}
      <button aria-pressed={unlimited} aria-label={label+'无限取用'}
        title={unlimited?'恢复初始数量（'+n+' 枚）':label+'无限取用'}
        onClick={()=>change({infinite:{...infinite,[side]:unlimited
          ? infinite[side].filter(item=>item!==id)
          : [...infinite[side],id]}})}>
        <InfinityIcon size={16}/>{unlimited&&'无限'}
      </button>
    </div>;
  }
  return <section className="bi-boxes" style={{'--piece-white':project.ui.sideColors?.white,'--piece-black':project.ui.sideColors?.black} as CSSProperties}>
    <h3>手牌区
      {active.length===2
        ? <button className="bi-link bi-remove" onClick={()=>manage([])}><Trash2 size={13}/>删除全部棋盒</button>
        : <button className="bi-link" onClick={()=>manage(sides)}><Plus size={14}/>{hasBoxes?'补齐双方棋盒':'添加双方棋盒'}</button>}
    </h3>
    <div className="bi-box-list">
      {sides.map(s=>{
        const exists=active.includes(s);
        const label=sideLabel(project,s)+'棋盒';
        const title=(exists?'删除':'添加')+label;
        return <button key={s} className={exists?'bi-remove':'bi-add'} title={title} aria-label={title}
          onClick={()=>manage(exists ? active.filter(side=>side!==s) : sides.filter(side=>side===s || active.includes(side)))}>
          {exists?<i className={'box-dot '+s}/>:<Plus size={14}/>}
          <span>{label}</span>{exists&&<Trash2 size={13}/>}
        </button>;
      })}
    </div>
    {!hasBoxes&&<p>{hasReturns?'棋子返回手牌的触发器已暂停，添加棋盒后生效。':'棋盘上没有手牌区。开启下方规则会自动添加双方棋盒。'}</p>}
    {active.length===1&&<p>只有{sideLabel(project,active[0])}可以使用手牌。</p>}
    <label className="bi-coords">吃子转为己方手牌
      <input type="checkbox" checked={hasBoxes&&!!config.captureToHand} onChange={e=>change({captureToHand:e.target.checked})}/>
    </label>
    {hasBoxes&&config.captureToHand&&<p>被吃的棋子换成己方颜色，下次行动可放到空格。{hasReturns&&'被吃时返回原主手牌的效果优先。'}</p>}
    <label className="bi-coords">试玩时允许收回棋子
      <input type="checkbox" checked={hasBoxes&&!!config.recall} onChange={e=>change({recall:e.target.checked})}/>
    </label>
    {hasBoxes&&config.recall&&<p>将己方棋子收回棋盒消耗一步，中立棋子除外。</p>}
    {!isVisual(project)&&<p>{stones&&'增删棋盒不影响直接落子。'}{project.rules.engine==='custom'?'添加棋盒将用可视化规则替换脚本。':'修改手牌规则或数量会切换为可视化规则。'}</p>}
    {hasBoxes&&<>
    <div className="bi-docks" role="group" aria-label="棋盒位置">
      {handLayouts.map(([id,label])=><button key={id} aria-pressed={layout===id}
        onClick={()=>{update({...project,ui:{...project.ui,handLayout:id}});setTool('select');}}>
        <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">
          <rect x="8" y="8" width="16" height="16" rx="2" opacity=".18"/>
          <path d="M13 8v16m6-16v16M8 13h16M8 19h16" stroke="currentColor" opacity=".4"/>
          <g transform={id==='rows'?'rotate(90 16 16)':undefined}>
            <rect x={id==='right'?26:2} y={id==='left'||id==='right'?8:12} width="4" height="7" rx="1.5"/>
            <rect x={id==='left'?2:26} y={id==='left'||id==='right'?17:12} width="4" height="7" rx="1.5"/>
          </g>
        </svg>{label}
      </button>)}
    </div>
    <div className={'bi-hands'+(active.length===1?' bi-one-hand':'')}>
      <div className="bi-hand-row"><span>初始数量</span>{active.map(s=><span key={s}>{sideLabel(project,s)}</span>)}</div>
      {project.pieceTypes.map(t=><div className="bi-hand-row" key={t.id}>
        <div title={t.name}><span className="bi-piece"><PieceIcon costume={t.costume} type={t.id} side={t.neutral?'neutral':active[0]} symbol={pieceSymbol(t,active[0])} shape={t.shape}/></span><span>{t.name}</span></div>
        {active.map(side=>stock(t.id,t.name,side))}
      </div>)}
    </div>
    <p>编辑时可在棋盘和旁边的棋盒之间拖动棋子。点 ∞ 可无限取用，再点恢复原数量。</p>
    </>}
  </section>;
}

function RegionSettings({project,update,tool,setTool,region,setRegion}: Props) {
  const {regions} = project;
  const current = regions.find(r=>r.id===region);
  function addRegion(preset=''){
    const id=uid();
    const {rows,cols,holes=[]}=project.board;
    const cells:Cell[]=[];
    const left=Math.floor((cols-3)/2);
    const top=preset.startsWith('上方');
    if(preset) for(let row=0;row<rows;row++) for(let col=0;col<cols;col++){
      const rank=top?row:rows-1-row;
      const inZone=preset==='河界'?Math.abs(row-(rows-1)/2)<=.5:
        preset.endsWith('九宫')?rank<3&&col>=left&&col<left+3:rank<rows/2;
      if(inZone&&!holes.some(h=>h.row===row&&h.col===col)) cells.push({row,col});
    }
    const item={id,name:preset||'区域 '+(regions.length+1),tag:preset==='河界'?'river':'special',cells,color:regionColors[regions.length%regionColors.length]};
    update({...project,regions:[...regions,item]});
    setRegion(id);
    setTool('region');
  }
  function editRegion(patch:Partial<Region>){
    update({...project,regions:regions.map(r=>r===current?{...r,...patch}:r)});
  }
  function removeRegion(){
    const next={...project,regions:regions.filter(r=>r!==current)};
    update(isVisual(project)?asVisual(next):next);
    setRegion('');
    setTool('select');
  }
  return <>
    <section>
      <h3>棋盘区域<button className="bi-link" disabled={regions.length>=32} onClick={()=>addRegion()}><Plus size={14}/>添加区域</button></h3>
      <label className="bi-field">区域预设<select aria-label="区域预设" disabled={regions.length>=32}
        value="" onChange={e=>addRegion(e.target.value)}>
        <option value="" disabled>选择并添加</option>
        {['下方九宫','上方九宫','下方半场','上方半场','河界'].map(name=><option key={name}>{name}</option>)}
      </select></label>
      {regions.length>0&&<div className="bi-regions">
        {regions.map(r=><button key={r.id} aria-pressed={r===current} onClick={()=>{setRegion(r.id);setTool('region');}}>
          <i style={{background:r.color}}/><span>{r.name||'未命名'}</span><small>{r.cells.length} 格</small>
        </button>)}
      </div>}
      {current?<div className="bi-details">
        <label className="bi-field">区域名称
          <input type="text" value={current.name} maxLength={40} onChange={e=>editRegion({name:e.target.value})}/>
        </label>
        <label className="bi-field">区域归属
          <select value={current.owner||''} onChange={e=>editRegion({owner:e.target.value as Side||undefined})}>
            <option value="">中立</option>
            {(['white','black'] as const).map(s=><option key={s} value={s}>{sideLabel(project,s)}</option>)}
          </select>
        </label>
        <label className="bi-field">规则标签
          <input type="text" value={current.tag} maxLength={40} onChange={e=>editRegion({tag:e.target.value})}/>
        </label>
        <div className="bi-region-tools">
          <input type="color" aria-label="标记颜色" value={current.color} onChange={e=>editRegion({color:e.target.value})}/>
          <button aria-pressed={tool==='region'} onClick={()=>setTool(tool==='region'?'select':'region')}><Paintbrush size={14}/>{tool==='region'?'完成绘制':'绘制区域'}</button>
          <button aria-label="删除区域" title="删除区域" onClick={removeRegion}><Trash2 size={14}/></button>
        </div>
        {tool==='region'&&<p>在棋盘上点击或拖动标记格子，从已标记处开始可擦除。</p>}
      </div>:<p>绘制区域后，可用它限制棋子落点、添加条件走法或设置进入时的效果。</p>}
    </section>
    <HandSettings project={project} update={update} setTool={setTool}/>
  </>;
}

export function BoardInspector(props: Props) {
  return <div className="board-inspector">
    {props.mode==='board'?<BoardSettings {...props}/>:<RegionSettings {...props}/>}
  </div>;
}
