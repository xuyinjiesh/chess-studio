import { activeStrategy, type BotStrategy } from './bot-strategy';
import { validateProject, type Project } from './model';
import { checkedStrategy, outcome, type StrategyRound } from './strategy-trial';

export const MAX_STRATEGY_BYTES = 64 * 1024;
export const exampleStrategy: BotStrategy = {
  name: '中心支援', summary: '靠近中心，保持相邻棋子互相支援。',
  terms: [{ feature: 'center', weight: 25 }, { feature: 'support', weight: 8 }],
};

// Keep the fixed visual engine in the runner. Only actual script projects need source.
export function taskProject(project: Project): Project {
  const { board, pieceTypes, rules } = project;
  return validateProject({
    ...project, board: { ...board, drawing: undefined },
    pieceTypes: pieceTypes.map(t => ({ ...t, costume: undefined })),
    rules: { ...rules, code: rules.engine === 'custom' && !rules.visual ? rules.code : '' },
    botStrategy: activeStrategy(project),
  });
}

// Match a result to its opening, rules and opponent, even after a reload.
// This identifies stale reports. It does not authenticate untrusted files.
export async function projectKey(project: Project) {
  const { id, board, pieceTypes, pieces, regions, rules, ui, botStrategy } = taskProject(project);
  const { rows, cols, pattern, hexLayout, holes } = board;
  const data = JSON.stringify({ id, rows, cols, pattern, hexLayout, holes, pieceTypes, pieces, regions,
    rules, handSides: ui.handSides, botStrategy });
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

export function strategyFile(key: string, strategy: BotStrategy) {
  return { format: 'chess-studio-strategy', version: 1, projectKey: key, strategy };
}
export function roundReport(key: string, project: Project, round: StrategyRound) {
  return { ...strategyFile(key, round.strategy), format: 'chess-studio-trial',
    baseline: activeStrategy(project) ?? null, number: round.number,
    outcomes: round.games.map(outcome), games: round.games };
}

// Only import scoring weights. Even a well-formed report must be replayed locally.
export async function parseCandidate(project: Project, text: string) {
  if (new TextEncoder().encode(text).length > MAX_STRATEGY_BYTES) throw new Error('策略文件不能超过 64 KB。');
  let input;
  try { input = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }
  catch { throw new Error('请提供有效的策略 JSON。'); }
  if (input?.format !== undefined || input?.projectKey !== undefined || input?.strategy !== undefined) {
    if (!['chess-studio-strategy', 'chess-studio-trial'].includes(input.format) || input.version !== 1)
      throw new Error('无法识别策略文件，请导入 best-strategy.json 或单个候选策略。');
    if (input.projectKey !== await projectKey(project))
      throw new Error('项目、规则、布局或基准策略已变化，请使用对应项目或重新导出任务包。');
    input = input.strategy;
  }
  return checkedStrategy(project, input);
}
