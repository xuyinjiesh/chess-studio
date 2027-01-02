import { sideLabel, usesRedSide, uid, validateProject, type Project, type PieceType } from './model';
import { asVisual, type PieceRule } from './visual';

export type TemplateKind = 'piece' | 'movement';
type Reference = {id:string; name:string};
export type PieceTemplate = {
  id:string; kind:TemplateKind; name:string; source:string;
  piece:PieceType; hex:boolean; rule:PieceRule;
  types:Reference[]; regions:Reference[];
};
const storageKey = 'chess-studio-piece-templates-v1';

function ranges(rule:PieceRule) {
  return [rule.move,rule.capture,...(rule.conditional||[]).map(c=>c.range),...(rule.threats||[]).map(t=>t.range)];
}

function areas(rule:PieceRule) {
  return [rule.zone,rule.drop?.area,...(rule.conditional||[]).map(c=>c.when)];
}

// Templates carry data only. Never copy code, a game state or the source board.
export function makeTemplate(source:Project, type:string, kind:TemplateKind):PieceTemplate {
  const project = validateProject(source);
  const piece = project.pieceTypes.find(t=>t.id===type);
  const rule = project.rules.visual?.pieces[type];
  if(!piece || !rule) throw new Error('仅可收藏可视化规则的棋子。');
  if(kind==='movement') {rule.events=[];delete rule.placement;}
  const typeIds = new Set(rule.events.flatMap(e=>[e.type,...(e.alternatives||[])]));
  rule.targets?.types.forEach(t=>typeIds.add(t));
  typeIds.add(rule.capturedAs);
  for(const k of ['anchor','target','convert'] as const) typeIds.add(rule.drop?.bracket?.[k]);
  for(const move of rule.specials||[]) typeIds.add(move.type);
  for(const t of rule.threats||[]) typeIds.add(t.type);
  for(const range of ranges(rule)) {
    typeIds.add(range.path?.type);
    for(const group of range.conditions||[]) for(const c of group.cells) typeIds.add(c.type);
  }
  const regionIds = new Set(rule.events.map(e=>e.region));
  for(const a of areas(rule)) if(a&&'region' in a) regionIds.add(a.region);
  return {
    id:uid(), kind, name:piece.name || '未命名棋子', source:project.name, piece, rule,
    hex:project.board.pattern==='hex',
    types:project.pieceTypes.filter(t=>typeIds.has(t.id)).map(({id,name})=>({id,name})),
    regions:project.regions.filter(r=>regionIds.has(r.id)).map(({id,name})=>({id,name})),
  };
}

function resolve(id:string, references:Reference[], candidates:Reference[], label:string) {
  const ref = references.find(r=>r.id===id);
  if(!ref) throw new Error('模板引用已损坏。');
  const same = candidates.filter(r=>r.name===ref.name);
  const exact = same.find(r=>r.id===ref.id);
  if(exact) return exact.id;
  if(same.length===1) return same[0].id;
  throw new Error(same.length ? '存在多个同名'+label+'「'+ref.name+'」，请先区分名称。' :
    '请先创建模板需要的'+label+'「'+ref.name+'」。');
}

// A target applies just the movement to an existing piece. No target adds a
// new piece type and its triggers, leaving all existing types untouched.
export function applyTemplate(project:Project, template:PieceTemplate, target?:string):Project {
  if(template.hex!==(project.board.pattern==='hex')) throw new Error('方格与六边形的走法不同，请换用相同类型的棋盘。');
  const adding = target===undefined;
  if(adding && template.kind!=='piece') throw new Error('走法模板只能应用到已有棋子。');
  if(adding && project.pieceTypes.length>=64) throw new Error('棋子库已满，最多 64 种棋子。');
  if(!adding && !project.pieceTypes.some(p=>p.id===target)) throw new Error('请选择要应用的棋子。');
  const {piece} = template;
  const id = target ?? (project.pieceTypes.some(p=>p.id===piece.id) ? 'piece-'+uid().slice(0,16) : piece.id);
  const next = asVisual(adding ? {...project,pieceTypes:[...project.pieceTypes,{...piece,id}]} : project);
  // Importing a single Chinese-chess piece should not rename the whole side.
  if(adding && !project.ui.sideLabels && usesRedSide(next)!==usesRedSide(project)) {
    next.ui={...next.ui,sideLabels:{white:sideLabel(project,'white'),black:sideLabel(project,'black')}};
  }
  const spec = next.rules.visual!;
  const rule = structuredClone(template.rule);
  const remap = (ref:string) => ref===piece.id ? id : resolve(ref,template.types,project.pieceTypes,'棋子');
  const b=rule.drop?.bracket;
  if(rule.targets) rule.targets.types=rule.targets.types.map(remap);
  if(rule.capturedAs) rule.capturedAs=remap(rule.capturedAs);
  if(b) for(const k of ['anchor','target','convert'] as const) if(b[k]) b[k]=remap(b[k]);
  for(const t of rule.threats||[]) t.type=remap(t.type);
  for(const a of areas(rule)) if(a&&'region' in a) a.region=resolve(a.region,template.regions,project.regions,'区域');
  for(const range of ranges(rule)) {
    if(range.path?.type) range.path.type = remap(range.path.type);
    for(const group of range.conditions||[]) for(const c of group.cells) if(c.type) c.type=remap(c.type);
  }
  for(const move of rule.specials||[]) if(move.type) move.type=remap(move.type);
  if(adding) {
    for(const event of rule.events) {
      if(event.type) event.type=remap(event.type);
      if(event.alternatives) event.alternatives=event.alternatives.map(remap);
      if(event.region!==undefined) event.region=resolve(event.region,template.regions,project.regions,'区域');
    }
  } else {
    rule.events=spec.pieces[id].events;
    rule.placement=spec.pieces[id].placement;
  }
  spec.pieces[id]=rule;
  return validateProject(next);
}

export function readTemplates():PieceTemplate[] {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if(Array.isArray(items))return items.filter(t=>t && typeof t.id==='string' && typeof t.name==='string'
      && typeof t.source==='string' && ['piece','movement'].includes(t.kind) && typeof t.hex==='boolean'
      && typeof t.piece?.id==='string' && t.rule?.move && t.rule?.capture && Array.isArray(t.rule.events)
      && Array.isArray(t.types) && Array.isArray(t.regions));
  } catch { /* Private browsing can disable local storage. */ }
  return [];
}

export function writeTemplates(items:PieceTemplate[]) {
  try { localStorage.setItem(storageKey,JSON.stringify(items)); }
  catch { throw new Error('无法保存模板，请检查浏览器存储权限与可用空间。'); }
}

export function saveTemplate(template:PieceTemplate) {
  const items=readTemplates();
  const signature=({id:_id,name:_name,...data}:PieceTemplate)=>JSON.stringify(data);
  const key=signature(template);
  if(items.some(t=>signature(t)===key))return false;
  writeTemplates([template,...items]);
  return true;
}
