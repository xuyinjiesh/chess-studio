import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { unzipSync, strFromU8 } from 'fflate';
import { chromium, expect } from '@playwright/test';
import { createServer, preview } from 'vite';

// Private preview, mocked provider, actual browser Workers and extracted task CLI.
const base = process.env.STRATEGY_BASE || '/';
const options = { port: 0, host: '127.0.0.1', strictPort: true, open: false };
const dev = process.env.STRATEGY_DEV === '1';
const server = dev ? await createServer({ base, server: { ...options, watch: { ignored: ['**/artifacts/**'] } }, cacheDir: 'artifacts/strategy-vite' }) :
  await preview({ base, build: { outDir: process.env.STRATEGY_OUT_DIR || 'dist' }, preview: options });
if (dev) await server.listen();
const taskDirs = [];
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(!existsSync(chromium.executablePath()) ? { channel: 'msedge' } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(12000);
  const errors = [], calls = [];
  const button = name => page.getByRole('button', { name, exact: true });
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('qijing-project-v1')));
  const panel = page.locator('.strategy-panel');
  const saveDownload = async name => {
    const found = page.waitForEvent('download');
    await button(name).click();
    return readFileSync(await (await found).path());
  };
  async function unpack() {
    const zip = unzipSync(await saveDownload('导出 AI 任务包'));
    const dir = mkdtempSync(resolve('artifacts', 'strategy-task-'));
    taskDirs.push(dir);
    for (const [name, bytes] of Object.entries(zip)) {
      if (name === 'results/') continue;
      assert.match(name, /^[a-zA-Z-]+\.(md|mjs|html|json)$/);
      assert.doesNotMatch(strFromU8(bytes), /private-test-secret|model\.invalid/);
      writeFileSync(join(dir, name), bytes);
    }
    const read = name => JSON.parse(readFileSync(join(dir, name), 'utf8'));
    const run = name => execFileSync(process.execPath, [name + '.mjs'], { cwd: dir, timeout: 35000, encoding: 'utf8' });
    return { dir, run, read };
  }
  const waitForResult = async () => {
    await expect(panel.locator('.strategy-result, [role=alert]')).toBeVisible({ timeout: 30000 });
    const error = await panel.locator('[role=alert]').textContent({ timeout: 100 }).catch(() => null);
    if (error) throw new Error(error);
    await expect(button('停止迭代')).toHaveCount(0, { timeout: 30000 });
    await expect(panel.locator('[role=alert]')).toHaveCount(0);
  };
  mkdirSync('artifacts', { recursive: true });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://model.invalid/v1/chat/completions', async route => {
    const request = route.request().postDataJSON();
    const context = JSON.parse(request.messages[1].content);
    calls.push(context);
    if (context.goal === '停止测试') await new Promise(resolve => setTimeout(resolve, 800));
    const strategy = {
      name: '中路控制 ' + calls.length, summary: '以中心作为支点，鼓励建立稳定连线。',
      terms: [{ feature: 'center', weight: 25 + calls.length }, { feature: 'line', weight: 8 }],
      rules: { code: 'untrusted' },
    };
    await route.fulfill({ json: { choices: [{ message: { content: JSON.stringify(strategy) } }] } }).catch(() => {});
  });
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + base);
  await button('人机对弈').click();
  await button('设计电脑策略').click();
  const mechanism = page.getByLabel('策略机制', { exact: true });
  await expect(mechanism).toHaveValue('iterate');
  await expect(mechanism.locator('option:disabled')).toHaveCount(2);
  await expect(button('API 模式')).toHaveAttribute('aria-pressed', 'true');
  await button('AI 任务包').click();
  await expect(button('配置模型后生成')).toHaveCount(0);
  await page.getByLabel('战略偏好').fill('本地测试');
  const visual = await unpack();
  assert.equal(visual.read('task.json').goal, '本地测试');
  assert.equal(visual.read('task.json').rounds, 2);
  assert.equal(visual.read('project.json').rules.code, '');
  assert.ok(visual.read('project.json').rules.visual);
  await page.locator('.ai-panel').screenshot({ path: 'artifacts/strategy-zip.png' });
  visual.run('simulate');
  visual.run('evaluate');
  assert.equal(visual.read('results/summary.json').completed, 1);
  assert.equal(visual.read('results/round-001.json').games.length, 2);
  assert.equal(calls.length, 0);
  console.log('PASS standalone visual strategy task without model configuration');
  await button('API 模式').click();
  await panel.getByRole('button', { name: '配置模型', exact: true }).click();
  await page.getByLabel('API 地址').fill('https://model.invalid/v1');
  await page.getByLabel('模型名称').fill('local-test');
  await page.getByLabel('API Key').fill('private-test-secret');
  await button('保存配置').click();
  await expect.poll(async () => !!await draft()).toBe(true);
  const before = await draft();
  await page.getByLabel('战略偏好').fill('避免被牵制');
  const rounds = page.getByRole('spinbutton', { name: '自动迭代轮数' });
  await expect(rounds).toHaveValue('2');
  for (const invalid of ['', '0', '1.5', '100']) {
    await rounds.fill(invalid);
    await expect(button('生成电脑策略')).toBeDisabled();
  }
  await rounds.fill('12');
  await expect(panel).toContainText('预计调用模型 12 次');
  await expect(button('生成电脑策略')).toBeEnabled();
  await rounds.fill('1');
  await button('生成电脑策略').click();
  await waitForResult();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].goal, '避免被牵制');
  assert.equal(calls[0].rules.code, undefined);
  assert.ok(calls[0].rules.visual);
  assert.deepEqual(await draft(), before);
  await button('应用第 1 轮策略').click();
  await expect.poll(async () => (await draft()).botStrategy?.name).toBe('中路控制 1');
  const saved = await draft();
  assert.deepEqual(saved.rules, before.rules);
  assert.equal(saved.botStrategy.rules, undefined);
  assert.ok(!await page.evaluate(() => JSON.stringify(localStorage).includes('private-test-secret')));
  await page.reload();
  await button('人机对弈').click();
  await expect(page.locator('.bot-strategy-summary')).toContainText('中路控制 1');
  await page.getByLabel('我执哪方').selectOption('black');
  await page.getByLabel('电脑难度').selectOption('easy');
  await button('开始新的人机对局').click();
  await expect(page.locator('.game-metrics strong').first()).toHaveText('1');
  assert.equal(calls.length, 1);
  await button('返回编辑').click();
  await button('AI 助手').click(); await button('电脑策略').click();
  await button('恢复默认').click();
  await expect.poll(async () => (await draft()).botStrategy).toBeUndefined();
  await button('撤销').click();
  await expect.poll(async () => (await draft()).botStrategy?.name).toBe('中路控制 1');
  console.log('PASS visual sandbox, explicit apply, persistence, offline opponent and undo');

  await button('项目').click(); await button('模板库').click();
  await page.getByRole('dialog', { name: '模板库' }).getByRole('button', { name: /井字棋/ }).click();
  await button('AI 助手').click(); await button('电脑策略').click();
  await button('生成电脑策略').click();
  await waitForResult();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].previous.strategy.name, '中路控制 2');
  assert.deepEqual(calls[2].previous.games.map(g => g.side), ['white','black']);
  assert.ok(calls[2].previous.games.every(g => g.moves.length > 0));
  await page.getByLabel('查看策略轮次').selectOption('1');
  await expect(panel).toContainText('中路控制 2');
  await page.locator('.ai-panel').screenshot({ path: 'artifacts/strategy-desktop.png' });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.locator('.right-panel').scrollIntoViewIfNeeded();
  await page.locator('.ai-panel').screenshot({ path: 'artifacts/strategy-phone.png' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByLabel('战略偏好').fill('停止测试');
  await button('继续迭代').click();
  await expect.poll(() => calls.length).toBe(4);
  await button('停止迭代').click();
  await expect(panel).toContainText('已停止迭代');
  await page.waitForTimeout(950);
  await expect(page.getByLabel('查看策略轮次').locator('option')).toHaveCount(2);
  assert.equal(calls.length, 4);
  await button('应用第 1 轮策略').click();
  await expect.poll(async () => (await draft()).botStrategy?.name).toBe('中路控制 2');
  console.log('PASS built-in paired trials, model feedback, cancellation, version selection and mobile');

  const original = await draft();
  const candidate = { name: '局部封锁', summary: '控制交叉点', terms: [{ feature: 'center', weight: 50 }] };
  const editor = page.getByLabel('候选策略 JSON');
  const file = panel.locator('input[type=file]');
  const chooser = page.getByLabel('查看策略轮次');
  await button('Agent 工作区').click();
  await page.getByLabel('战略偏好').fill('尝试封锁');
  await panel.locator('summary').filter({ hasText: '读取完整规则' }).click();
  const prompt = page.getByLabel('规则与任务', { exact: true });
  assert.match(await prompt.inputValue(), /尝试封锁/);
  assert.doesNotMatch(await prompt.inputValue(), /private-test-secret|model\.invalid/);
  // Keep the test from touching the user's system clipboard.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copiedTask = text; } },
  }));
  await button('复制任务').click();
  await expect(panel).toContainText('任务已复制');
  assert.equal(await page.evaluate(() => window.copiedTask), await prompt.inputValue());
  await panel.locator('summary').filter({ hasText: '读取完整规则' }).click();
  await expect(button('执行模拟对局')).toBeDisabled();
  await editor.fill('{"name":');
  await button('执行模拟对局').click();
  await expect(panel.getByRole('alert')).toContainText('有效的策略 JSON');
  await editor.fill(JSON.stringify({ ...candidate, rules: { code: 'bad' } }));
  await button('执行模拟对局').click();
  await waitForResult();
  await expect(chooser).toHaveValue('1');
  assert.match(await prompt.inputValue(), /"previous"/);
  await expect(panel).toContainText(candidate.name);
  assert.deepEqual(await draft(), original);
  const report = JSON.parse(await saveDownload('导出对局报告'));
  assert.deepEqual(report.strategy, candidate);
  assert.equal(report.games.length, 2);
  assert.ok(report.games.every(g => g.moves.length));
  const transferred = await saveDownload('导出策略');
  await editor.fill('');
  await file.setInputFiles({ name: 'candidate.json', mimeType: 'application/json', buffer: transferred });
  await expect(editor).toHaveValue(JSON.stringify(candidate, null, 2));
  await expect(page.locator('.toast')).toHaveCount(0);
  await panel.locator('.strategy-modes').evaluate(el => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 66));
  await page.screenshot({ path: 'artifacts/strategy-agent-phone.png' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button('AI 任务包').click();
  await file.setInputFiles(join(visual.dir, 'results', 'best-strategy.json'));
  await expect(panel.getByRole('alert')).toContainText('已变化');
  await expect(chooser.locator('option')).toHaveCount(1);
  assert.deepEqual(await draft(), original);
  const tic = await unpack();
  assert.deepEqual(tic.read('task.json').previous.strategy, candidate);
  assert.deepEqual(tic.read('task.json').baseline, original.botStrategy);
  tic.run('simulate');
  const second = { ...candidate, name: '再试边线', terms: [{ feature: 'edge', weight: 40 }] };
  writeFileSync(join(tic.dir, 'strategy.json'), JSON.stringify(second));
  tic.run('simulate');
  tic.run('evaluate');
  const summary = tic.read('results/summary.json');
  assert.equal(summary.completed, 2);
  const best = tic.read('results/best-strategy.json');
  assert.deepEqual(best.strategy, summary.bestRound === 1 ? candidate : second);
  await file.setInputFiles(join(tic.dir, 'results', 'best-strategy.json'));
  await expect(chooser).toHaveValue('2');
  await expect(panel.getByRole('alert')).toHaveCount(0);
  assert.deepEqual(await draft(), original);
  await button('应用第 2 轮策略').click();
  await expect.poll(async () => (await draft()).botStrategy).toEqual(best.strategy);
  assert.deepEqual((await draft()).rules, original.rules);
  assert.equal(calls.length, 4);
  console.log('PASS Agent workspace, report, multi-round task, mismatched import, local recheck and explicit apply');
  // A script-only game must run inside the offline browser sandbox, never Node.
  const scripted = { ...original, name: '脚本隔离', id: 'scripted-task', rules: { ...original.rules, engine: 'custom', code: `
    function getLegalMoves() { return [{to:{row:1,col:1}}]; }
    function onMove(state) {
      if (typeof process !== 'undefined' || typeof document !== 'undefined' || typeof importScripts !== 'function')
        throw new Error('脚本没有在隔离 Worker 内运行');
      return { valid:true, pieces:state.pieces, turn:state.turn === 'white' ? 'black':'white', winner:state.turn };
    }` } };
  await page.evaluate(data => localStorage.setItem('qijing-project-v1', JSON.stringify(data)), scripted);
  await page.reload();
  await button('AI 助手').click();
  await button('电脑策略').click();
  await button('AI 任务包').click();
  await expect(panel).toContainText('playwright-core');
  const script = await unpack();
  script.run('simulate');
  assert.deepEqual(script.read('results/round-001.json').outcomes, ['胜', '负']);
  await file.setInputFiles(join(script.dir, 'results', 'best-strategy.json'));
  await waitForResult();
  const replay = JSON.parse(await saveDownload('导出对局报告'));
  assert.deepEqual(replay.games, script.read('results/round-001.json').games);
  assert.equal(calls.length, 4);
  console.log('PASS script task and workspace share the browser sandbox and trial results');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
  for (const dir of taskDirs) {
    assert.equal(dirname(dir), resolve('artifacts'));
    rmSync(dir, { recursive: true, force: true });
  }
}
