import { activeStrategy, compatibleStrategy, validateStrategy, type BotStrategy } from './bot-strategy';
import { validateTrial, type BotTask, type TrialResult } from './bot-task';
import { initialState } from './engine';
import { otherSide, type Project } from './model';

export type StrategyRound = { number: number; strategy: BotStrategy; games: TrialResult[] };
export function outcome(game: TrialResult) {
  return !game.winner ? '未决' : game.winner === 'draw' ? '和' : game.winner === game.side ? '胜' : '负';
}

// Same opponent and opening in every pair. Unfinished games are not draws.
// Use net wins only to choose a preview, never to automatically overwrite a project.
export function bestRound(rounds: StrategyRound[]) {
  const score = (round: StrategyRound) => round.games.reduce((s, g) =>
    s + (outcome(g) === '胜' ? 1 : outcome(g) === '负' ? -1 : 0), 0);
  return rounds.reduce<StrategyRound | undefined>((best, r) => !best || score(r) >= score(best) ? r : best, undefined);
}

export const MAX_ROUNDS = 99;
const maxPlies = 48;
const limits = { timeMs: 100, maxDepth: 2, maxNodes: 160 };
export const trialTimeout = limits.timeMs * maxPlies + 2000;

export function checkedStrategy(project: Project, input: unknown) {
  const strategy = validateStrategy(input);
  if (!compatibleStrategy(project, strategy)) throw new Error('策略引用了不可用的棋种、区域或手牌，请检查适用范围。');
  return strategy;
}

export function trialStart(project: Project) {
  const initial = initialState(project);
  if (initial.winner) throw new Error('初始局面已结束，请先调整布局。');
  return initial;
}

// The browser and exported simulator differ only in where each job runs.
export async function trialPair(project: Project, strategy: BotStrategy, number: number,
  execute: (job: BotTask, signal: AbortSignal) => Promise<unknown>, signal: AbortSignal,
  progress?: (text: string) => void, state = trialStart(project)): Promise<StrategyRound> {
  const games: TrialResult[] = [];
  for (const side of [state.turn, otherSide(state.turn)]) {
    signal.throwIfAborted();
    progress?.('第 ' + number + ' 轮 · ' + (games.length ? '后手试对弈…' : '先手试对弈…'));
    const trial = { candidate: strategy, side, maxPlies };
    const result = await execute({ project, state, limits, baseline: activeStrategy(project), trial }, signal);
    games.push(validateTrial(result, trial));
  }
  signal.throwIfAborted();
  return { number, strategy, games };
}

export function checkedRound(project: Project, input: StrategyRound) {
  const strategy = checkedStrategy(project, input.strategy);
  const { number, games } = input;
  if (!Number.isSafeInteger(number) || number < 1 || !Array.isArray(games) || games.length !== 2)
    throw new Error('需要完整的先后手对局报告。');
  const { turn } = trialStart(project);
  return { number, strategy, games: [turn, otherSide(turn)].map((side, i) =>
    validateTrial(games[i], { candidate: strategy, side, maxPlies })) };
}
