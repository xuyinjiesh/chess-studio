import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BookOpen, Crown, Pencil, Zap } from 'lucide-react';
import { PieceIcon } from './Board';
import type { GalleryEntry } from './gallery-format';
import { coord, pieceSymbol, sameCell, sideLabel, type Cell, type GameState, type PieceType, type Project, type Side } from './model';
import type { PieceRule, RangeRule } from './visual-schema';
import { actionFor, areaName } from './visual';
import { rangePoint, rayAt, splitRange } from './range-map';
import { editableRange, groupAt, midpointPreset } from './range-conditions';
import { pieceBoxSides, returnsToHand } from './piece-box';
import { SavePieceTemplate } from './piece-templates-ui';
import { scriptNote } from './gallery-rules-guide';
import './gallery-rules.css';

type Props = {
  project:Project; entry:GalleryEntry; state?:GameState; selected?:Cell;
  panel?:'rules'|'pieces';
  onSelect?:(cell?:Cell)=>void;
  onCopy?:(project:Project,type?:string)=>void;
};

const checkLabels = {notEnemy:'不能有敌子',notFriend:'不能有己子',empty:'须为空',occupied:'须有子',friend:'须有己子',enemy:'须有敌子',type:'须有',notType:'不能有'};
const eventLabels = {start:'己方回合开始',move:'移动后',capture:'吃子时',death:'被吃时',enter:'进入区域',edge:'到达对方底线',deploy:'从手牌放置'};
const effectLabels = {again:'再次行动',promote:'升变为',hand:'返回手牌',win:'己方获胜',lose:'己方落败'};
const modeLabels = {pierce:'贯穿吃子',same:'吃子沿用移动范围与条件',none:'不能吃子',separate:'吃子后移到敌子所在格',ranged:'远程攻击，棋子留在原地',jump:'跳过相邻敌子并吃掉它，落在其后空格'};
const typeName = (p:Project,id?:string) => p.pieceTypes.find(t=>t.id===id)?.name||'';

function relative(c:Cell,hex:boolean) {
  const {dir,distance}=rayAt(c,hex);
  const dirs=hex?['右','右上','左上','左','左下','右下']:['右','右上','上','左上','左','左下','下','右下'];
  if(dir>=0)return dirs[dir]+distance+'格';
  if(hex)return 'q '+c.col+'、r '+c.row;
  return (c.col<0?'左':'右')+Math.abs(c.col)+(c.row<0?'上':'下')+Math.abs(c.row);
}

function pathNote(project:Project,range:RangeRule,jump:boolean){
  const {path,dirs,distance,unlimited}=splitRange(range);
  const labels:string[]=[];
  if(!jump && (dirs.length || unlimited.length)){
    if(path) labels.push('沿途'+({eq:'恰好',min:'至少',max:'至多'})[path.op]+'隔 '+path.count+' 枚'+
      (path.side==='friend'?'己方':path.side==='enemy'?'敌方':'')+(typeName(project,path.type)||'棋子'));
    else if(unlimited.length||distance>1)labels.push(range.jump?'沿线可越子':'沿线不可越子');
  }
  if(project.board.pattern!=='hex'){
    if(midpointPreset(range,'horse').checked)labels.push('马腿须为空');
    if(midpointPreset(range,'eye').checked)labels.push('象眼须为空');
  }
  if(range.homeHalf)labels.push('落点限己方半场');
  return labels.join(' · ');
}

function RangeView({project,caption,source,icon,jump=false,first=false}:{
  project:Project;caption:string;source:RangeRule;icon:ReactNode;jump?:boolean;first?:boolean;
}) {
  const hex=project.board.pattern==='hex';
  const range=editableRange(source,hex);
  const min=range.path && range.path.op!=='max'?range.path.count:0;
  const extra=[...(range.conditions||[]).flatMap(g=>[g.to,...g.cells])];
  if(!jump)extra.push(...range.offsets,...(range.skip||[]));
  const fullRadius=Math.max(jump?2:3,!jump&&range.dirs.length&&range.distance<24?range.distance:0,jump?0:min+1,...extra.map(c=>rayAt(c,hex).distance));
  const [expanded,setExpanded]=useState(false);
  const scroll=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const area=scroll.current;
    if(!area)return;
    area.scrollTop=(area.scrollHeight-area.clientHeight)/2;
    area.scrollLeft=(area.scrollWidth-area.clientWidth)/2;
  },[expanded]);
  const radius=expanded?fullRadius:Math.min(fullRadius,3);
  const n=2*radius+1;
  const [target,setTarget]=useState<Cell>();
  const group=target&&groupAt(range,target);
  const path=pathNote(project,range,jump);
  const cells=Array.from({length:n*n},(_,i)=>({row:Math.floor(i/n)-radius,col:i%n-radius})).filter(c=>!hex||Math.abs(c.row+c.col)<=radius);
  return <div className="gr-range">
    <header><strong>{caption}</strong>{fullRadius>3&&<button aria-expanded={expanded} onClick={()=>{setExpanded(!expanded);setTarget(undefined);}}>{expanded?'收起':'查看全图'}</button>}</header>
    <div ref={scroll} className="gr-scroll"><div className={'gr-map'+(hex?' hex':'')+(expanded?' is-expanded':'')} role="group" aria-label={caption+'落点图'}
      style={{'--n':n,'--map-width':Math.max(n*23,196)+'px'} as CSSProperties}>
      {cells.map(c=>{
        const {row,col}=c,key=row+','+col;
        const style=hex?{left:(col+row/2+radius)*100/n+'%',top:(row+radius)*100/n+'%'}:undefined;
        if(!col&&!row)return <span className="bank-icon" key={key} style={style}>{icon}</span>;
        const {active,distance,limit}=rangePoint(range,c,hex,jump);
        const firstOnly=first&&!active&&row===-2&&!col;
        const edge=distance===radius&&limit>radius;
        const tooClose=!jump&&distance<=limit&&distance<=min;
        const field=group?.cells.find(t=>sameCell(t,c));
        const conditional=(active||firstOnly)&&groupAt(range,c);
        const label=relative(c,hex)+(edge?(limit===24?'，无限格':'，最远 '+limit+' 格'):'')+
          (conditional?'，有落点条件':'')+(firstOnly?'，仅首步':'')+(tooClose?'，间隔不足':'');
        const content=field?<b>{({notEnemy:'非敌',notFriend:'非己',empty:'空',occupied:'有',friend:'己',enemy:'敌',type:'是',notType:'非'})[field.kind]}</b>:
          edge?<b>{limit===24?'∞':limit}</b>:tooClose?'−':firstOnly?'○':active?<i/>:null;
        const className=[(col+row)%2?'odd':'',conditional?'conditional':'',field?'field':''].join(' ');
        return active||firstOnly?<button key={key} style={style} aria-label={label} title={label} className={className}
          aria-pressed={!!target&&sameCell(c,target)} onClick={()=>setTarget(target&&sameCell(c,target)?undefined:c)}>{content}</button>:
          <span key={key} style={style} className={className}>{content}</span>;
      })}
    </div></div>
    {path&&<p>{path}</p>}
    {first&&<p>从己方第二排首次移动可直进两格，沿途须为空。</p>}
    {group?<p className="gr-check">{relative(group.to,hex)} · {group.cells.map(c=>relative(c,hex)+checkLabels[c.kind]+typeName(project,c.type)).join(group.any?' 或 ':'，')}</p>:
      target?<p className="gr-check">{relative(target,hex)}{!jump&&rayAt(target,hex).distance<=Math.min(min,rangePoint(range,target,hex).limit)?' · 间隔不足':''}</p>:
      !!range.conditions?.length&&<p>点带黄标的落点查看条件格。</p>}
  </div>;
}

function iconFor(piece:PieceType,side:Side){
  return <PieceIcon costume={piece.costume} type={piece.id} shape={piece.shape} symbol={pieceSymbol(piece,side)} side={piece.neutral?'neutral':side}/>;
}

function SpecialGuide({project,rule}:{project:Project;rule:PieceRule}) {
  const describe=(c:Cell)=>{
    if (project.board.pattern==='hex') return 'q '+c.col+' r '+c.row;
    const col=c.col?(c.col>0?'右':'左')+Math.abs(c.col):'';
    const row=c.row?(c.row<0?'前':'后')+Math.abs(c.row):'';
    return col+row||'原点';
  };
  return rule.specials?.map((s,i)=>{
    const conditions=[
      s.rank&&'己方第 '+s.rank+' 排',s.file&&'从左第 '+s.file+' 列',
      s.first&&'自身未移动',s.partnerFirst&&'关联棋子未移动',
      s.last&&'关联棋子上一步从'+describe(s.last)+'移来',
      s.clear&&'沿途无阻挡',s.safe&&'起点、经过格和终点均安全',s.mirror&&'左右均可'
    ].filter(Boolean);
    return <p key={i}><strong>{s.name}</strong> · 移至{describe(s.to)}空格
      {s.at&&'，'+(s.kind==='link'?'联动':'吃掉')+describe(s.at)+'的'+(s.kind==='link'?'己方':'敌方')+(typeName(project,s.type)||'棋子')}
      {s.bring&&'至'+describe(s.bring)}。{conditions.join('、')}</p>;
  });
}

import {describeLimit} from './action-limits';

function OutcomeGuide({project}:{project:Project}) {
  const m=project.rules.visual?.match;
  if (!m) return null;
  const ban=m.line?.forbidden;
  const reset=m.reset?.map(id=>typeName(project,id)).join('、');
  return <details>
    <summary>胜负与和棋{m.limits?.length?' · 行动限制':''}</summary>
    {m.limits?.map((l,i)=><p key={i}>{describeLimit(project,l)}。</p>)}
    {m.royal&&<p>核心棋子为{typeName(project,m.royal)}。{m.protect!==false&&'禁止送将或直接吃掉核心棋子。'}{m.mate!==false&&'被将死判负。'}</p>}
    {m.line&&<p>同色{m.line.exact?'恰好':'至少'}连成 {m.line.length} 枚获胜。</p>}
    {ban&&<p>{ban.side==='both'?'双方':sideLabel(project,ban.side)}禁手 · {[ban.overline&&'长连',ban.doubleThree&&'三三',ban.doubleFour&&'四四'].filter(Boolean).join('、')}。恰好成线优先。</p>}
    <p>{m.royal&&m.mate!==false?'其他':''}无合法行动时，{m.stuck==='pass'?'自动跳过，双方均不能行动时'+(m.score?'计分':'和棋'):m.stuck==='score'?'立即计分':m.stuck==='lose'?'当前方负':m.stuck==='win'?'当前方胜':m.stuck==='manual'?'不自动判定':'和棋'}。</p>
    {m.score&&<p>盘上每子 1 分，{m.score.order==='more'?'高':'低'}分胜，同分和棋。
      {m.score.types.map(t=>typeName(project,t.type)+'计 '+t.value+' 分。')}
      {m.score.regions.map(t=>project.regions.find(r=>r.id===t.region)?.name+'每子加 '+t.value+' 分。')}</p>}
    {m.repeat&&<p>局面重复 {m.repeat} 次{m.pursuit?.warn?'时提醒，再循环一次裁决':'时裁决'}。
      {m.pursuit?.check&&'单方长将判负。'}{m.pursuit?.chase&&'单方长捉判负。'}
      {m.pursuit?.check&&m.pursuit.chase&&'优先判长将。'}其他情况和棋。</p>}
    {m.quiet&&<p>连续 {m.quiet} 回合未吃子{reset?'且未移动'+reset:''}时自动和棋。{m.checkLimit!==undefined&&'每方最多计入 '+m.checkLimit+' 次将军。'}</p>}
    {m.material&&m.royal&&<p>子力不足时自动和棋。</p>}
  </details>;
}

function VisualGuide({project,piece,rule,side}:{project:Project;piece:PieceType;rule:PieceRule;side:Side}){
  const first=project.board.pattern!=='hex'&&rule.doubleStep&&rule.move.dirs.includes(2)&&!rule.move.skip?.some(c=>c.row===-2&&!c.col);
  const hand=pieceBoxSides(project).includes(side);
  const action=actionFor(project,piece.id,rule);
  const moving=action==='move'||action==='both';
  const b=rule.drop?.bracket;
  return <div className="gr-visual">
    {action==='fixed'&&<p>固定棋子，不能主动行动。</p>}
    {(action==='place'||action==='both')&&<div className="gr-notes">
      <strong>{rule.drop?.supply==='free'?'直接落子':'从棋盒取用'} · {b&&!b.optional?'必须形成夹击':'空格落子'}</strong>
      {!!rule.drop?.excludeRanks&&<p>对方底线起 {rule.drop.excludeRanks} 行禁止落子。</p>}
      {rule.drop?.uniqueFile&&<p>同列不能有己方同种棋子。</p>}
      {rule.drop?.noMate&&<p>禁止落子直接将死。</p>}
      {rule.drop?.area&&<p>落子限{areaName(project,rule.drop.area)}。</p>}
      {b&&<p>{b.dirs.map(d=>(project.board.pattern==='hex'?'→↗↖←↙↘':'→↗↑↖←↙↓↘')[d]).join(' ')} ·
        每线夹住 {b.min} – {b.max??'∞'} 枚敌方{typeName(project,b.target)||'棋子'}，由己方{typeName(project,b.anchor)||'棋子'}封住。
        {{flip:'翻转为己方',convert:'转为己方'+typeName(project,b.convert),hand:'收入己方棋盒',remove:'移出棋盘'}[b.effect]}{b.chain?'，继续连锁夹击':''}。</p>}
    </div>}
    {rule.capturedAs&&project.rules.visual?.captureToHand&&<p>被吃后以{typeName(project,rule.capturedAs)}进入对方棋盒。</p>}
    {rule.immune&&<p>不受夹击影响。</p>}
    {moving&&<>
    <RangeView project={project} source={rule.move} icon={iconFor(piece,side)} caption="移动范围" first={first}/>
    {rule.mode!=='same'&&rule.mode!=='none'&&<RangeView project={project} source={rule.capture} icon={iconFor(piece,side)} caption="吃子范围" jump={rule.mode==='jump'}/>}
    {rule.conditional?.map((c,i)=><details key={'condition'+i}>
      <summary>起点在{areaName(project,c.when)} · {{both:'移动和吃子',move:'仅移动',capture:'仅吃子'}[c.use]}</summary>
      <RangeView project={project} source={c.range} icon={iconFor(piece,side)} caption="附加范围" jump={rule.mode==='jump'&&c.use==='capture'}/>
    </details>)}
    {rule.threats?.map((t,i)=><details key={'threat'+i}>
      <summary>特殊威胁 · 敌方{typeName(project,t.type)}</summary>
      <p>对方走完后，指定棋种不能留在威胁范围内。</p>
      <RangeView project={project} source={t.range} icon={iconFor(piece,side)} caption="威胁范围"/>
    </details>)}
    </>}
    <div className="gr-notes">
      {moving&&<>
      {rule.zone&&<p>活动区域 · {areaName(project,rule.zone)}</p>}
      <strong>{modeLabels[rule.mode]}</strong>
      {rule.targets&&<p>{rule.targets.mode==='only'?'仅可吃':'不可吃'}：{rule.targets.types.map(id=>typeName(project,id)).join('、')||'无'}</p>}
      {rule.mode==='pierce'&&<p>{[rule.pierce?.path!==false&&'吃沿途敌子',rule.pierce?.end!==false&&'吃落点敌子',rule.pierce?.empty!==false&&'可落空格',rule.pierce?.friend!==false&&'可越过己子'].filter(Boolean).join(' · ')}</p>}
      <p>图中向上代表己方前进方向，∞ 表示不限距离。</p>
      {project.rules.visual?.captureToHand&&hand&&rule.mode!=='none'&&<p>吃子后可转为己方手牌。</p>}
      <SpecialGuide project={project} rule={rule}/>
      </>}
      {rule.events.map((event,i)=><p className="gr-trigger" key={i}><Zap size={14}/><span>
        {eventLabels[event.when]}{event.camp&&('（起点或终点在敌阵 '+event.camp.depth+' 行内'+(event.camp.optional?'，可不升变'+(event.camp.force?'，最后 '+event.camp.force+' 行强制':''):'')+'）')}{event.ownership?{own:'己方区域',enemy:'敌方区域',neutral:'中立区域'}[event.ownership]:event.when==='enter'?'「'+project.regions.find(r=>r.id===event.region)?.name+'」':''} → {effectLabels[event.effect]}{typeName(project,event.type)}{event.alternatives?.map(id=>' / '+typeName(project,id)).join('')}{event.alternatives?'（任选其一）':''}
        {event.when==='death'&&event.effect==='promote'?'并返回手牌':''}
        {returnsToHand(event)&&!hand?'（未开启棋盒）':''}
      </span></p>)}
    </div>
  </div>;
}

function Instructions({entry,project}:{entry:GalleryEntry;project:Project}){
  const [query,setQuery]=useState('');
  const [text,...extras]=entry.instructions.split('技能图鉴：');
  const skills=extras.join('技能图鉴：').trim().split(/\n+/).filter(Boolean);
  const matches=skills.filter(line=>line.includes(query.trim()));
  return <article className="gr-description">
    {text.trim().split(/\n+/).map((line,i)=><p key={i}>{line}</p>)}
    <OutcomeGuide project={project}/>
    {skills.length>0&&<details><summary>技能图鉴 · {skills.length}</summary>
      <input type="search" aria-label="搜索技能" placeholder="搜索技能名称或效果" value={query} onChange={e=>setQuery(e.target.value)}/>
      {matches.map((skill,i)=><p key={i}>{skill}</p>)}
      {!matches.length&&<p>没有匹配的技能。</p>}
    </details>}
  </article>;
}

export function GalleryRules({entry,project,state,selected,onSelect,onCopy,panel}:Props) {
  const pieces=state?.pieces||project.pieces;
  const current=selected&&pieces.find(p=>sameCell(p,selected));
  const [showPieces,setShowPieces]=useState(!!current);
  const [type,setType]=useState(current?.type??project.pieceTypes[0].id);
  const [query,setQuery]=useState('');
  useEffect(()=>{
    if(current){setType(current.type);setShowPieces(true);setQuery('');}
  },[current?.id,current?.type,selected?.row,selected?.col]);
  const piece=project.pieceTypes.find(p=>p.id===type)??project.pieceTypes[0];
  const matches=project.pieceTypes.filter(t=>t.name.includes(query.trim()));
  const instances=pieces.filter(p=>p.type===piece.id);
  const instance=current?.type===piece.id?current:instances.find(p=>p.side===(state?.turn||project.rules.firstTurn))||instances[0];
  const side=instance?.side??state?.turn??project.rules.firstTurn;
  const rule=project.rules.visual?.pieces[piece.id];
  function choose(t:PieceType){
    setType(t.id);
    onSelect?.(pieces.find(p=>p.type===t.id&&p.side===(state?.turn||project.rules.firstTurn))||pieces.find(p=>p.type===t.id));
  }
  return <section aria-label="作品规则" className="gallery-rules gr-guide" style={{'--piece-white':project.ui.sideColors?.white,'--piece-black':project.ui.sideColors?.black} as CSSProperties}>
    {!panel&&<nav aria-label="查看规则">
      <button aria-pressed={!showPieces} onClick={()=>{setShowPieces(false);onSelect?.();}}><BookOpen size={16}/>玩法介绍</button>
      <button aria-pressed={showPieces} onClick={()=>{if(!showPieces)choose(piece);setShowPieces(true);}}><Crown size={16}/>棋子图鉴</button>
    </nav>}
    {(panel?panel==='rules':!showPieces)?<Instructions entry={entry} project={project}/>:<article>
      {project.pieceTypes.length>12&&<input aria-label="搜索棋子" placeholder="搜索棋子" type="search" value={query} onChange={e=>setQuery(e.target.value)}/>}
      <div className="gr-pieces" role="group" aria-label="选择棋子">
        {matches.map(t=><button key={t.id} aria-pressed={t.id===piece.id} onClick={()=>choose(t)}>
          <span className="bank-icon">{iconFor(t,side)}</span>{t.name||'未命名'}
        </button>)}
        {!matches.length&&<p>没有匹配的棋子。</p>}
      </div>
      <div className="gr-current">
        <strong>{piece.name}</strong>
        <span>{instance?(piece.neutral?'中立':sideLabel(project,side))+' · '+coord(instance,project.board.rows):'当前未在棋盘上'}</span>
        {onCopy&&rule&&<button onClick={()=>onCopy(project,piece.id)}><Pencil size={13}/>改编这个棋子</button>}
      </div>
      {rule?(piece.neutral?<p>中立棋子占据所在格，不能主动移动。</p>:
        <VisualGuide key={piece.id} project={project} piece={piece} side={side} rule={rule}/>):
        <p className="gr-note">{scriptNote(entry,piece.id,piece.name)}</p>}
      {rule&&<SavePieceTemplate key={piece.id} project={project} type={piece.id}/>}
    </article>}
  </section>;
}
