import type { GameState, Project, Side } from './model';
import { activeStrategy, withStrategy, type BotStrategy } from './bot-strategy';
import { runBotTask, validateTrial, type BotTask } from './bot-task';
import { BOT_LIMITS, searchGame, type BotDifficulty, type SearchResult } from './bot-search';
import { createBoardTopology } from './board-geometry';
import { customAdapter } from './bot-custom';
import { runSandbox } from './sandbox';

export function validateSearchResult(value: unknown, project: Project): SearchResult {
  if (!value || typeof value !== 'object') throw new Error('AI 引擎返回了无效结果。');
  const result = value as SearchResult;
  const cell = (c: { row: number; col: number }) => c && Number.isInteger(c.row) && Number.isInteger(c.col) && c.row >= 0 && c.row < project.board.rows && c.col >= 0 && c.col < project.board.cols;
  if (![result.depth, result.nodes, result.elapsedMs].every(n => Number.isSafeInteger(n) && n >= 0) ||
    (result.move !== null && (!result.move || !cell(result.move.to) || (result.move.from !== undefined && !cell(result.move.from)) || (result.move.promotion !== undefined && !['q', 'r', 'b', 'n'].includes(result.move.promotion))))) throw new Error('AI 引擎返回了无效走法或搜索统计。');
  return result;
}

export async function chooseBotMove(project: Project, state: GameState, difficulty: BotDifficulty, signal: AbortSignal): Promise<SearchResult> {
  const result = await execute({ project, state, baseline: activeStrategy(project), limits: BOT_LIMITS[difficulty] }, signal);
  return validateSearchResult(result, project);
}

export async function trialGame(project: Project, state: GameState, candidate: BotStrategy, side: Side, signal: AbortSignal) {
  const trial = { candidate, side, maxPlies: 48 };
  const limits = { timeMs: 100, maxDepth: 2, maxNodes: 160 };
  const result = await execute({ project, state, baseline: activeStrategy(project), limits, trial }, signal);
  return validateTrial(result, trial);
}

function execute(job: BotTask, signal: AbortSignal): Promise<unknown> {
  const { project, limits, trial } = job;
  const timeout = limits.timeMs * (trial?.maxPlies ?? 1) + 2000;
  if (project.rules.engine === 'custom') {
    const workerCode = `onmessage = async event => { try {
      const {project} = event.data;
      const topology = (${createBoardTopology.toString()})(project.board);
      const base = (${customAdapter.toString()})(project, topology);
      const result = await (${runBotTask.toString()})(base, topology, event.data, ${withStrategy.toString()}, ${searchGame.toString()});
      postMessage({result});
    } catch(error) { postMessage({error: String(error.message || error)}); } };`;
    return runSandbox<unknown>(workerCode, job, timeout, signal);
  }
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('已取消', 'AbortError')); return; }
    const worker = new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' });
    const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); worker.terminate(); };
    const abort = () => { cleanup(); reject(new DOMException('已取消', 'AbortError')); };
    const timer = setTimeout(() => { cleanup(); reject(new Error('电脑思考超时，已停止。可以重试或降低难度。')); }, timeout);
    worker.onmessage = event => { cleanup(); try { if (event.data.error) throw new Error(event.data.error); resolve(event.data.result); } catch(error) { reject(error); } };
    worker.onerror = event => { cleanup(); reject(new Error(event.message || '无法启动本地 AI 引擎。')); };
    signal.addEventListener('abort', abort, { once: true });
    worker.postMessage(job);
  });
}
