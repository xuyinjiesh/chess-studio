import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

// Run after a production build. Use a private preview and a mocked provider;
// all simulations, including visual-rule Workers, run in the actual browser.
const base = process.env.STRATEGY_BASE || '/';
const server = await preview({
  base, build: { outDir: process.env.STRATEGY_OUT_DIR || 'dist' },
  preview: { port: 5397, host: '127.0.0.1', strictPort: true, open: false },
});
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(!existsSync(chromium.executablePath()) ? { channel: 'msedge' } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(12000);
  const errors = [], calls = [];
  const button = name => page.getByRole('button', { name, exact: true });
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('qijing-project-v1')));
  const panel = page.locator('.strategy-panel');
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
  await page.goto('http://127.0.0.1:5397' + base);
  await button('人机对弈').click();
  await button('设计电脑策略').click();
  const mechanism = page.getByLabel('策略机制', { exact: true });
  await expect(mechanism).toHaveValue('iterate');
  await expect(mechanism.locator('option:disabled')).toHaveCount(2);
  await panel.getByRole('button', { name: '配置模型', exact: true }).click();
  await page.getByLabel('API 地址').fill('https://model.invalid/v1');
  await page.getByLabel('模型名称').fill('local-test');
  await page.getByLabel('API Key').fill('private-test-secret');
  await button('保存配置').click();
  await expect.poll(async () => !!await draft()).toBe(true);
  const before = await draft();
  await page.getByLabel('战略偏好').fill('避免被牵制');
  await page.getByLabel('自动迭代轮数').selectOption('1');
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
  assert.deepEqual(errors, []);
  console.log('PASS built-in paired trials, model feedback, cancellation, version selection and mobile');
} finally {
  await browser?.close();
  await server.close();
}
