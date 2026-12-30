import type { Cell, Side } from './model.ts';

export type PathRule = {
  op: 'eq' | 'min' | 'max';
  count: number;
  side?: 'friend' | 'enemy';
  type?: string;
};
export type ConditionCell = Cell & {
  kind: 'empty' | 'occupied' | 'friend' | 'enemy' | 'type' | 'notType';
  type?: string;
};
export type LandingCondition = {
  to: Cell;
  any?: boolean;
  cells: ConditionCell[];
};
export type RangeRule = {
  dirs: number[];
  distance: number;
  jump: boolean;
  // A path counts all intervening pieces on a ray and supersedes jump.
  path?: PathRule;
  // Both the landing and its test cells are relative to the moving piece.
  conditions?: LandingCondition[];
  homeHalf?: boolean;
  blockHorseLeg?: boolean;
  offsets: Cell[];
  // Additional rays coexist with finite directions, e.g. a rook + one diagonal step.
  unlimited?: number[];
  // Omit individual destinations without changing path blocking.
  skip?: Cell[];
};
export type VisualEvent = {
  when: 'start' | 'move' | 'capture' | 'death' | 'enter' | 'edge' | 'deploy';
  effect: 'again' | 'promote' | 'hand' | 'win' | 'lose';
  region?: string;
  type?: string;
};
export type PieceRule = {
  move: RangeRule;
  capture: RangeRule;
  mode: 'same' | 'separate' | 'none' | 'ranged' | 'jump';
  doubleStep?: boolean;
  events: VisualEvent[];
};
export type VisualSpec = {
  pieces: Record<string, PieceRule>;
  hands: Record<Side, Record<string, number>>;
  recall?: boolean;
  captureToHand?: boolean;
  // Keep the finite inventory when toggling an unlimited supply on and off.
  infinite?: Record<Side, string[]>;
};

// Also used by Node's gallery publisher. Only this data schema crosses into
// model.ts so gallery validation never loads the browser's rule runtime.
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const integer = (x: unknown, min: number, max: number): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
const oneOf = <T extends string>(value: unknown, ...choices: T[]): value is T =>
  typeof value === 'string' && choices.includes(value as T);

function readPath(raw: unknown, types: Set<string>): PathRule {
  if (!object(raw) || !oneOf(raw.op,'eq','min','max') || !integer(raw.count,0,22) ||
      raw.side !== undefined && !oneOf(raw.side,'friend','enemy') ||
      raw.type !== undefined && (typeof raw.type !== 'string' || !types.has(raw.type)))
    throw new Error('沿途棋子数量、阵营或棋种无效。');
  const path: PathRule = {op:raw.op,count:raw.count};
  if (raw.side !== undefined) path.side = raw.side;
  if (raw.type !== undefined) path.type = raw.type;
  return path;
}

function readConditions(raw: unknown, types: Set<string>): LandingCondition[] {
  if (!Array.isArray(raw) || raw.length > 248) throw new Error('落点条件最多设置 248 组。');
  function offset(c: unknown, used: Set<string>): Cell {
    if (!object(c) || !integer(c.row,-23,23) || !integer(c.col,-23,23) || !c.row && !c.col)
      throw new Error('落点条件的相对坐标无效。');
    const key = c.row+','+c.col;
    if (used.has(key)) throw new Error('落点或条件格不能重复。');
    used.add(key);
    return {row:c.row,col:c.col};
  }
  let total = 0;
  const targets = new Set<string>();
  return raw.map((group: unknown) => {
    if (!object(group) || group.any !== undefined && typeof group.any !== 'boolean' ||
        !Array.isArray(group.cells) || !group.cells.length || group.cells.length > 64)
      throw new Error('每组落点条件需要 1–64 个条件格。');
    total += group.cells.length;
    if (total > 512) throw new Error('每个范围最多设置 512 个条件格。');
    const to = offset(group.to,targets);
    const used = new Set([to.row+','+to.col]);
    const cells = group.cells.map((c: unknown): ConditionCell => {
      if (!object(c) || !oneOf(c.kind,'empty','occupied','friend','enemy','type','notType'))
        throw new Error('未知的落点条件。');
      const cell: ConditionCell = {...offset(c,used),kind:c.kind};
      if (c.kind === 'type' || c.kind === 'notType') {
        if (typeof c.type !== 'string' || !types.has(c.type)) throw new Error('条件格需要指定已有棋种。');
        cell.type = c.type;
      }
      return cell;
    });
    return {to,cells,...(group.any !== undefined ? {any:group.any} : {})};
  });
}

function readRange(raw: unknown, hex: boolean, types: Set<string>): RangeRule {
  const maxDir = hex ? 5 : 7;
  if (!object(raw) || !Array.isArray(raw.dirs) || raw.dirs.length > maxDir + 1 ||
      !raw.dirs.every(d => integer(d, 0, maxDir)) || !integer(raw.distance, 1, 24) ||
      typeof raw.jump !== 'boolean' || !Array.isArray(raw.offsets) || raw.offsets.length > 64)
    throw new Error('可视化走法需要有效的方向、1–24 格距离和不超过 64 个偏移。');
  const offsets = raw.offsets.map((c: unknown) => {
    if (!object(c) || !integer(c.row,-23,23) || !integer(c.col,-23,23) || !c.row && !c.col)
      throw new Error('自定义跳跃的行列偏移无效。');
    return {row:c.row,col:c.col};
  });
  const result:RangeRule={dirs:[...new Set<number>(raw.dirs)],distance:raw.distance,jump:raw.jump,offsets};
  if (raw.path !== undefined) result.path = readPath(raw.path,types);
  if (raw.conditions !== undefined) result.conditions = readConditions(raw.conditions,types);
  if (raw.homeHalf !== undefined) {
    if (typeof raw.homeHalf !== 'boolean') throw new Error('己方半场限制无效。');
    result.homeHalf = raw.homeHalf;
  }
  if(raw.blockHorseLeg!==undefined){
    if(typeof raw.blockHorseLeg!=='boolean')throw new Error('蹩马腿设置无效。');
    result.blockHorseLeg=raw.blockHorseLeg;
  }
  if(raw.unlimited!==undefined){
    if(!Array.isArray(raw.unlimited)||raw.unlimited.length>maxDir+1||!raw.unlimited.every(d=>integer(d,0,maxDir)))
      throw new Error('无限格方向无效。');
    result.unlimited=[...new Set<number>(raw.unlimited)];
  }
  if(raw.skip!==undefined){
    if(!Array.isArray(raw.skip)||raw.skip.length>184)throw new Error('排除的落点过多。');
    result.skip=raw.skip.map((c:unknown)=>{
      if(!object(c)||!integer(c.row,-23,23)||!integer(c.col,-23,23)||!c.row&&!c.col)
        throw new Error('排除的落点无效。');
      return {row:c.row,col:c.col};
    });
  }
  return result;
}

export function validateVisual(raw: unknown, types: Set<string>, regions: Set<string>, hex: boolean): VisualSpec {
  if (!object(raw) || !object(raw.pieces) || !object(raw.hands) || Object.keys(raw.pieces).length !== types.size)
    throw new Error('请为每种棋子配置可视化规则和双方手牌。');
  const pieces = Object.fromEntries(Object.entries(raw.pieces).map(([id, rule]): [string, PieceRule] => {
    if (!types.has(id) || !object(rule) || !oneOf(rule.mode, 'same','separate','none','ranged','jump') ||
        !Array.isArray(rule.events) || rule.events.length > 16 ||
        rule.doubleStep !== undefined && typeof rule.doubleStep !== 'boolean')
      throw new Error('棋子规则无效，每种棋子最多设置 16 个触发效果。');
    const events = rule.events.map((e: unknown): VisualEvent => {
      if (!object(e) || !oneOf(e.when,'start','move','capture','death','enter','edge','deploy') ||
          !oneOf(e.effect,'again','promote','hand','win','lose'))
        throw new Error('未知的触发条件或效果。');
      const event: VisualEvent = {when:e.when,effect:e.effect};
      if (event.when === 'enter') {
        if (typeof e.region !== 'string' || !regions.has(e.region)) throw new Error('区域触发器需要指定已有区域。');
        event.region = e.region;
      }
      if (event.effect === 'promote') {
        if (typeof e.type !== 'string' || !types.has(e.type)) throw new Error('升变需要指定已有棋子类型。');
        event.type = e.type;
      }
      return event;
    });
    return [id, {
      move:readRange(rule.move,hex,types), capture:readRange(rule.capture,hex,types),
      mode:rule.mode, events, ...(rule.doubleStep !== undefined ? {doubleStep:rule.doubleStep} : {})
    }];
  }));
  function hand(input: unknown) {
    if (!object(input)) throw new Error('手牌区配置无效。');
    return Object.fromEntries(Object.entries(input).map(([id, count]): [string,number] => {
      if (!types.has(id) || !integer(count,0,99)) throw new Error('每种棋子的初始手牌数量应为 0–99。');
      return [id,count];
    }));
  }
  const spec:VisualSpec = {pieces,hands:{white:hand(raw.hands.white),black:hand(raw.hands.black)}};
  if (raw.recall !== undefined) {
    if (typeof raw.recall !== 'boolean') throw new Error('棋盒收回选项无效。');
    spec.recall = raw.recall;
  }
  if (raw.captureToHand !== undefined) {
    if (typeof raw.captureToHand !== 'boolean') throw new Error('吃子转为己方手牌选项无效。');
    spec.captureToHand = raw.captureToHand;
  }
  function unlimited(input: unknown): string[] {
    if (!Array.isArray(input) || input.length > types.size || new Set(input).size !== input.length ||
        !input.every(id => types.has(id))) throw new Error('无限取用的棋种无效或重复。');
    return [...input];
  }
  if (raw.infinite !== undefined) {
    if (!object(raw.infinite)) throw new Error('无限取用的棋种配置无效。');
    spec.infinite = {white:unlimited(raw.infinite.white),black:unlimited(raw.infinite.black)};
  }
  return spec;
}
