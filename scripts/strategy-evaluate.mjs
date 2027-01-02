// Exported as evaluate.mjs. Paths are always relative to this task folder.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bestRound, checkedRound, MAX_ROUNDS, outcome, projectKey, strategyFile, taskProject } from './engine.mjs';

const here = name => new URL(name, import.meta.url);
export const read = name => readFileSync(here(name), 'utf8').replace(/^\uFEFF/, '');
export const save = (name, data, flag = 'w') =>
  writeFileSync(here('results/' + name), JSON.stringify(data, null, 2) + '\n', { flag });

export async function loadTask() {
  const project = taskProject(JSON.parse(read('project.json')));
  const task = JSON.parse(read('task.json'));
  const key = await projectKey(project);
  if (key !== task.projectKey) throw new Error('任务与项目不匹配，请重新导出。');
  if (!Number.isInteger(task.rounds) || task.rounds < 1 || task.rounds > MAX_ROUNDS)
    throw new Error('任务轮数无效。');
  mkdirSync(here('results/'), { recursive: true });
  const rounds = readdirSync(here('results/')).filter(name => /^round-\d{3}\.json$/.test(name)).sort()
    .map((name, i) => {
      const data = JSON.parse(read('results/' + name));
      if (data.format !== 'chess-studio-trial' || data.version !== 1 || data.projectKey !== key ||
          data.number !== i + 1 || Number(name.slice(6, 9)) !== data.number)
        throw new Error('试验记录不属于此任务或缺失轮次。');
      return checkedRound(project, data);
    });
  return { project, key, rounds, target: task.rounds };
}

export function evaluate({ key, rounds, target }) {
  const best = bestRound(rounds);
  if (!best) throw new Error('还没有试验记录，请先运行 node simulate.mjs。');
  const summary = {
    target, completed: rounds.length, bestRound: best.number,
    results: rounds.map(r => ({ number: r.number, name: r.strategy.name, outcomes: r.games.map(outcome),
      plies: r.games.map(g => g.moves.length) })),
  };
  save('summary.json', summary);
  save('best-strategy.json', strategyFile(key, best.strategy));
  console.log(JSON.stringify(summary, null, 2));
  console.log('推荐策略已保存至 results/best-strategy.json。两局试验仅供参考。');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) evaluate(await loadTask());
