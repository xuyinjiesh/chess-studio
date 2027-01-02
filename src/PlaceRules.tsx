import { ChevronRight, Crosshair, Settings2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { AreaSelect } from './AreaRules';
import { pieceBoxSides } from './piece-box';
import type { Project } from './model';
import { allDirections, standardBracket } from './visual';
import type { Bracket, Drop, PieceRule } from './visual-schema';

export const impactNames={flip:'翻转为己方',convert:'转为己方并换棋种',remove:'移出棋盘',hand:'收入己方棋盒'};

function Directions({hex,dirs,icon,change}:{hex:boolean;dirs:number[];icon:ReactNode;change:(dirs:number[])=>void}) {
  const all=allDirections(hex);
  const labels=hex?['右','右上','左上','左','左下','右下']:['右','右上','上','左上','左','左下','下','右下'];
  const presets:[string,number[]][]=hex?[['全部',all],['水平',[0,3]],['斜向',[1,2,4,5]]]:
    [['全部',all],['横竖',[0,2,4,6]],['斜向',[1,3,5,7]]];
  return <div className="pl-directions" role="group" aria-label="夹击方向">
    <div className="pl-compass">
      <span>{icon}</span>
      {all.map(i=>{
        const a=i*Math.PI*2/all.length, active=dirs.includes(i);
        const scale=hex?33:33/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));
        return <button key={i} aria-label={'向'+labels[i]+'夹击'} aria-pressed={active}
          disabled={active&&dirs.length===1} style={{left:(50+scale*Math.cos(a))+'%',top:(50-scale*Math.sin(a))+'%'}}
          onClick={()=>change(active?dirs.filter(d=>d!==i):[...dirs,i].sort())}>
          {(hex?'→↗↖←↙↘':'→↗↑↖←↙↓↘')[i]}</button>;
      })}
    </div>
    <div className="pl-presets">{presets.map(([name,set])=><button key={name}
      aria-pressed={dirs.length===set.length&&dirs.every(d=>set.includes(d))} onClick={()=>change(set)}>{name}</button>)}</div>
  </div>;
}

type Props={project:Project;rule:PieceRule;icon:ReactNode;save:(drop:Drop)=>void;boxes:()=>void;match:()=>void};
export function PlaceRules({project,rule,icon,save,boxes,match}:Props) {
  const hex=project.board.pattern==='hex';
  const drop:Drop=rule.drop||{supply:'hand',area:rule.zone};
  const b=drop.bracket;
  const change=(patch:Partial<Drop>)=>save({...drop,...patch});
  const edit=(patch:Partial<Bracket>)=>change({bracket:{...b!,...patch}});
  const types=project.pieceTypes.filter(t=>!t.neutral);
  const options=types.map(t=><option key={t.id} value={t.id}>{t.name}</option>);
  const line=project.rules.visual?.match?.line;
  const hand=drop.supply==='hand'||b?.effect==='hand';
  const flip=b?.effect==='flip'||b?.effect==='convert';
  return <section className="pl-panel">
    <div className="pi-line">
      <h3><Crosshair size={15}/>落子规则</h3>
      <button className="pi-link" aria-label="编辑对局规则" onClick={match}><Settings2 size={13}/>{line?(line.exact?'恰好 ':'至少 ')+line.length+' 连 · ':''}对局规则</button>
    </div>
    <label className="pi-line">棋子来源<select value={drop.supply} onChange={e=>change({supply:e.target.value as Drop['supply']})}>
      <option value="free">无限供应 · 直接落子</option><option value="hand">从棋盒取用</option>
    </select></label>
    {hand&&<div className="pi-line pi-note">
      <span>{pieceBoxSides(project).length?'在棋盒中调整库存':'尚未添加棋盒'}</span>
      <button className="pi-link" onClick={boxes}>手牌设置<ChevronRight size={14}/></button>
    </div>}
    <label className="pi-line">落子条件<select value={!b?'any':b.optional?'optional':'required'}
      onChange={e=>change({bracket:e.target.value==='any'?undefined:{...b||standardBracket(hex),optional:e.target.value==='optional'}})}>
      <option value="any">任意空格</option><option value="required">必须形成夹击</option>
      <option value="optional">任意空格 · 可夹击</option>
    </select></label>
    {b&&<>
      <Directions hex={hex} dirs={b.dirs} icon={icon} change={dirs=>edit({dirs})}/>
      <label className="pi-line">夹击效果<select value={b.effect} onChange={e=>{
        const effect=e.target.value as Bracket['effect'];
        edit({effect,convert:effect==='convert'?types[0].id:undefined,chain:effect==='flip'||effect==='convert'?b.chain:undefined});
      }}>{Object.entries(impactNames).map(([id,name])=><option key={id} value={id} disabled={id==='convert'&&!types.length}>{name}</option>)}</select></label>
      {b.effect==='convert'&&<label className="pi-line">转换为<select value={b.convert} onChange={e=>edit({convert:e.target.value})}>{options}</select></label>}
      <details className="vr-fold vr-placement">
        <summary>夹击条件<small>每线 {b.min} – {b.max??'∞'} 枚{b.chain?' · 连锁':''}</small><ChevronRight size={14}/></summary>
        <p className="pi-note">按棋盘原方向检测。沿线连续的敌子须由己方棋子封住，所有成立的方向同时结算。</p>
        <label className="pi-line">中间敌子<select value={b.target||''} onChange={e=>edit({target:e.target.value||undefined})}><option value="">任意敌子</option>{options}</select></label>
        <label className="pi-line">末端己子<select value={b.anchor||''} onChange={e=>edit({anchor:e.target.value||undefined})}><option value="">任意己子</option>{options}</select></label>
        <div className="pi-line pl-bounds">夹子数量
          <Count label="最少夹子数" min={1} max={b.max??22} value={b.min} onChange={min=>edit({min})}/>至
          {b.max&&<Count label="最多夹子数" min={b.min} max={22} value={b.max} onChange={max=>edit({max})}/>}
          <label className="pi-check"><input type="checkbox" checked={!b.max} onChange={e=>edit({max:e.target.checked?undefined:b.min})}/>不限</label>
        </div>
        {flip&&<label className="pi-check"><input type="checkbox" checked={!!b.chain} onChange={e=>edit({chain:e.target.checked})}/>翻转后继续连锁夹击</label>}
      </details>
    </>}
    <details className="vr-fold vr-placement">
      <summary>打入限制<small>{[drop.excludeRanks&&'禁落 '+drop.excludeRanks+' 行',drop.uniqueFile&&'同列',drop.noMate&&'禁将死'].filter(Boolean).join(' · ')||'不限'}</small><ChevronRight size={14}/></summary>
      <div className="vr-options">
        <label>对方底线起 <Count label="禁落行数" value={drop.excludeRanks||0} min={0} max={project.board.rows-1} onChange={n=>change({excludeRanks:n||undefined})}/> 行禁止落子</label>
        <label><input type="checkbox" checked={!!drop.uniqueFile} onChange={e=>change({uniqueFile:e.target.checked})}/>同列不能有己方同种棋子（二步）</label>
        <label><input type="checkbox" checked={!!drop.noMate} onChange={e=>change({noMate:e.target.checked})}/>禁止落子直接将死（打步诘）</label>
      </div>
    </details>
    <details className="vr-fold vr-placement">
      <summary>落子区域<small>{drop.area?'已限制':'不限'}</small><ChevronRight size={14}/></summary>
      <AreaSelect label="落点限制" project={project} optional value={drop.area} change={area=>change({area})}/>
    </details>
  </section>;
}

export function Count({label,value,min,max,onChange}:{
  label:string;value:number;min:number;max:number;onChange:(n:number)=>void;
}) {
  // Commit one undo step after typing, and never store a half-entered value.
  return <input key={value} type="number" aria-label={label} min={min} max={max} defaultValue={value}
    onKeyDown={e=>{if(e.key==='Enter') e.currentTarget.blur();}}
    onBlur={e=>{
      const n=e.currentTarget.valueAsNumber;
      if (Number.isInteger(n)&&n>=min&&n<=max&&n!==value) onChange(n);
      else e.currentTarget.value=String(value);
    }}/>;
}
