import type { BoardTopology } from './board-geometry';
import type { SearchAdapter } from './bot-search';
import type { Cell, Project, Side } from './model';

// The model may only choose bounded, declarative bonuses. Legal moves, turn
// order, terminal scores and the game's own evaluator remain authoritative.
export const featureNames = {
  value: '棋子价值', center: '靠近中心', edge: '占据边线', advance: '向前推进',
  support: '相邻友军', line: '连续排列', region: '占领区域', reserve: '手牌储备', tempo: '行动权',
};
type Feature = keyof typeof featureNames;
type Term = { feature: Feature; weight: number; type?: string; region?: string };
export type BotStrategy = { name: string; summary: string; terms: Term[] };

export function validateStrategy(input: unknown): BotStrategy {
  const obj = input as Partial<BotStrategy> | null;
  if (!obj || typeof obj.name !== 'string' || !obj.name.trim() || obj.name.length > 32 ||
      typeof obj.summary !== 'string' || !obj.summary.trim() || obj.summary.length > 360 ||
      !Array.isArray(obj.terms) || obj.terms.length < 1 || obj.terms.length > 24)
    throw new Error('策略需要名称、战略说明和 1–24 项评分参数。');
  const seen = new Set<string>();
  const terms = obj.terms.map((item, i) => {
    const fail = () => new Error('第 ' + (i + 1) + ' 项策略参数无效，请检查指标、权重和适用范围。');
    if (!item || typeof item !== 'object') throw fail();
    const { feature, weight, type, region } = item;
    if (typeof feature !== 'string' || !Object.hasOwn(featureNames, feature) ||
        !Number.isInteger(weight) || !weight || Math.abs(weight) > 2000 ||
        (type !== undefined && (typeof type !== 'string' || !type || type.length > 30 || feature === 'tempo')) ||
        (feature === 'region' ? typeof region !== 'string' || region.length > 120 : region !== undefined))
      throw fail();
    const key = JSON.stringify([feature, type, region]);
    if (seen.has(key)) throw new Error('策略中有重复的评分参数。');
    seen.add(key);
    return { feature, weight, ...(type ? { type } : {}), ...(region !== undefined ? { region } : {}) };
  });
  return { name: obj.name.trim(), summary: obj.summary.trim(), terms };
}

// Removing a referenced piece or region must not prevent loading or editing a draft.
export function compatibleStrategy(project: Project, strategy: BotStrategy) {
  return strategy.terms.every(t =>
    (!t.type || project.pieceTypes.some(p => p.id === t.type && !p.neutral)) &&
    (t.region === undefined || project.regions.some(r => r.id === t.region)) &&
    (t.feature !== 'reserve' || !!project.rules.visual && project.ui.handSides?.length !== 0));
}

export function activeStrategy(project: Project) {
  return project.botStrategy && compatibleStrategy(project, project.botStrategy) ? project.botStrategy : undefined;
}

// Also serialized into the opaque rule worker. Keep runtime dependencies local.
export function withStrategy(base: SearchAdapter, project: Project, topology: BoardTopology, strategy?: BotStrategy): SearchAdapter {
  if (!strategy) return base;
  const { rows, cols } = project.board;
  const key = (c: Cell) => c.row * cols + c.col;
  const regions = new Map(project.regions.map(r => [r.id, new Set(r.cells.map(key))]));
  const types = project.pieceTypes.filter(t => !t.neutral);
  const byType = new Map(types.map(t => [t.id, strategy.terms.filter(w => !w.type || w.type === t.id)]));
  const center = { row: (rows - 1) / 2, col: (cols - 1) / 2 };
  const neighbors = strategy.terms.some(t => t.feature === 'support' || t.feature === 'line');
  const tempo = strategy.terms.find(t => t.feature === 'tempo')?.weight ?? 0;
  const reserve = strategy.terms.filter(t => t.feature === 'reserve');
  return {
    ...base,
    async evaluate(state, side) {
      let score = await base.evaluate(state, side);
      score += state.turn === side ? tempo : -tempo;
      const board = neighbors ? new Map(state.pieces.filter(p => byType.has(p.type)).map(p => [key(p), p.side])) : undefined;
      for (const p of state.pieces) {
        const terms = byType.get(p.type);
        if (!terms) continue;
        const sign = p.side === side ? 1 : -1;
        for (const t of terms) {
          let count = 0;
          switch (t.feature) {
            case 'value': count = 1; break;
            case 'center': count = 1 - topology.distance(p, center) / Math.max(rows, cols); break;
            case 'edge': count = Number(!p.row || !p.col || p.row === rows - 1 || p.col === cols - 1); break;
            case 'advance': count = (p.side === 'white' ? rows - 1 - p.row : p.row) / (rows - 1); break;
            case 'region': count = Number(regions.get(t.region!)?.has(key(p))); break;
            case 'support': count = topology.neighbors(p).filter(c => board!.get(key(c)) === p.side).length; break;
            case 'line':
              for (let d = 0; d < topology.axisCount; d++) {
                let n = 0;
                for (let c = topology.step(p, d); topology.contains(c) && board!.get(key(c)) === p.side; c = topology.step(c, d)) n++;
                count += n * n;
              }
              break;
          }
          score += sign * t.weight * count;
        }
      }
      if (reserve.length) {
        const visual = state.data.visual as { hands?: Record<Side, Record<string, number>> } | undefined;
        const hands = visual?.hands ?? project.rules.visual?.hands;
        for (const owner of ['white', 'black'] as const) {
          if (project.ui.handSides && !project.ui.handSides.includes(owner)) continue;
          for (const t of reserve) for (const piece of types) {
            if (t.type && piece.id !== t.type || project.rules.visual?.infinite?.[owner]?.includes(piece.id)) continue;
            const n = hands?.[owner]?.[piece.id];
            if (typeof n === 'number' && Number.isFinite(n)) score += (owner === side ? 1 : -1) * t.weight * n;
          }
        }
      }
      return score;
    },
  };
}
