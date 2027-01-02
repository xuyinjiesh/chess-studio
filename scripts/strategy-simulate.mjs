// Exported as simulate.mjs. No model, API key, or local HTTP server.
import { parseCandidate, roundReport, sandboxBootstrap, simulate } from './engine.mjs';
import { evaluate, loadTask, read, save } from './evaluate.mjs';

async function launch() {
  const { chromium } = await import('playwright-core').catch(() => {
    throw new Error('脚本规则需安装 playwright-core 和 Chrome 或 Edge，也可在网页 Agent 工作区直接模拟。');
  });
  for (const channel of ['msedge', 'chrome', undefined]) {
    const browser = await chromium.launch({ channel, headless: true, chromiumSandbox: true }).catch(() => null);
    if (browser) return browser;
  }
  throw new Error('无法启动浏览器沙箱，请使用网页 Agent 工作区。');
}

const task = await loadTask();
const { project, key, rounds, target } = task;
if (rounds.length >= target) throw new Error('已完成指定轮数，请运行 node evaluate.mjs 查看结果。');
const candidate = await parseCandidate(project, read('strategy.json'));
let browser, page;
try {
  const round = await simulate(project, candidate, rounds.length + 1, async job => {
    if (!page) {
      browser = await launch();
      page = await browser.newPage({ offline: true, serviceWorkers: 'block' });
      await page.goto(new URL('./sandbox.html', import.meta.url).href);
      await page.addScriptTag({ content: sandboxBootstrap() });
    }
    return page.evaluate(data => globalThis.runTrial(data), job);
  });
  const name = 'round-' + String(round.number).padStart(3, '0') + '.json';
  const report = roundReport(key, project, round);
  save(name, report, 'wx');
  console.log(JSON.stringify(report, null, 2));
  rounds.push(round);
  evaluate(task);
} finally {
  await browser?.close();
}
