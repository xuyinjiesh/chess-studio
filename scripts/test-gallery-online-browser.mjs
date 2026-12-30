import { chromium, expect } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

// Run against a production preview: npm run build && npm run preview.
const url = process.env.GALLERY_TEST_URL || 'http://127.0.0.1:4173/';
const relay = spawn(process.execPath, ['server/relay.mjs'], { env: { ...process.env, PORT: '0' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let browser;
try {
  const server = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Relay startup timed out')), 10000);
    relay.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/ws:\/\/localhost:(\d+)/);
      if (match) { clearTimeout(timer); resolve(`ws://127.0.0.1:${match[1]}`); }
    });
    relay.once('error', error => { clearTimeout(timer); reject(error); });
    relay.once('exit', code => { clearTimeout(timer); reject(new Error(`Relay exited: ${code}`)); });
  });
  browser = await chromium.launch({ headless: true, ...(!existsSync(chromium.executablePath()) ? { channel: 'msedge' } : {}) });
  const host = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const guest = await browser.newPage();
  const errors = [];
  for (const page of [host, guest]) { page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message)); }
  const draft = page => page.evaluate(() => JSON.parse(localStorage.getItem('qijing-project-v1')));
  const library = page => page.evaluate(() => localStorage.getItem('qijing-library-v1'));
  const cell = (page, row, col) => page.locator(`[role="grid"] [data-row="${row}"][data-col="${col}"]`);
  for (const page of [host,guest]) {
    await page.goto(url);
    await expect.poll(() => draft(page)).toBeTruthy();
    await page.evaluate(() => {
      const source = JSON.parse(localStorage.getItem('qijing-project-v1'));
      localStorage.setItem('qijing-library-v1',JSON.stringify(Array.from({length:20},(_,i)=>({...source,id:'entry-'+i}))));
    });
    await page.reload();
  }
  // Inspect the invitation without touching the user's clipboard.
  await host.evaluate(() => Object.defineProperty(navigator,'clipboard',{value:{writeText:async text => {window.testInvite=text;}}}));
  const original = await draft(host), guestDraft = await draft(guest);
  const hostLibrary = await library(host), guestLibrary = await library(guest);
  await host.getByRole('button', {name:'擦除棋子工具'}).click();
  await cell(host,7,1).click();
  await expect.poll(async () => (await draft(host)).pieces.length).toBe(original.pieces.length-1);
  const edited = await draft(host);
  await host.goto(url + '#/gallery/shock-chess/v1');
  await expect(host.getByRole('button', { name: '联机游玩', exact: true })).toBeEnabled();
  assert.ok(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  mkdirSync('artifacts', { recursive: true });
  await host.screenshot({ path: 'artifacts/gallery-online-mobile.png', fullPage: true });
  await host.getByRole('button', { name: '联机游玩', exact: true }).click();
  await expect(host.getByRole('dialog')).toContainText('震棋');
  await host.keyboard.press('Escape');
  await expect(host.getByRole('dialog')).toHaveCount(0);
  assert.equal(new URL(host.url()).hash,'#/gallery/shock-chess/v1');
  assert.deepEqual(await draft(host),edited);
  assert.equal(await library(host),hostLibrary);
  await host.getByRole('button', { name: '联机游玩', exact:true }).click();
  await host.getByRole('button', { name: '指定服务器', exact: true }).click();
  await host.getByLabel('WebSocket 服务器地址').fill(server);
  await host.getByRole('button', { name: '创建房间' }).click();
  await expect(host.locator('.room-code strong')).toBeVisible();
  const code = await host.locator('.room-code strong').textContent();
  await expect(host.locator('.project-breadcrumb strong')).toHaveText('震棋');
  await host.getByRole('button',{name:'复制邀请链接'}).click();
  const invite = new URL(await host.evaluate(() => window.testInvite));
  assert.equal(invite.hash,'#/gallery/shock-chess/v1');
  assert.equal(invite.pathname,new URL(url).pathname);
  assert.equal(invite.searchParams.get('server'),server);
  assert.equal(invite.searchParams.get('room'),code);
  await guest.addInitScript(() => {
    window.draftWrites=0;
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value) {
      if(key==='qijing-project-v1')window.draftWrites++;
      return original.call(this,key,value);
    };
  });
  await guest.goto(invite.toString());
  await guest.getByRole('button', { name: '加入', exact: true }).click();
  await expect(guest.locator('.project-breadcrumb strong')).toHaveText('震棋');
  await expect(host.locator('.players-list > div')).toHaveCount(2);
  for (const page of [host, guest]) await page.getByRole('button', { name: '关闭弹窗' }).click();
  const count = page => page.locator('.game-metrics > div:first-child strong');
  await guest.getByLabel('当前操作').waitFor();
  await cell(guest, 4, 4).click();
  for (const page of [host, guest]) await expect(count(page)).toHaveText('1');
  await cell(host, 4, 5).click();
  for (const page of [host, guest]) { await expect(count(page)).toHaveText('2'); await expect(cell(page, 4, 3)).toHaveAttribute('aria-label', 'd4 黑方棋石'); }
  await host.getByRole('button', { name: '作品广场', exact: true }).click();
  await host.getByLabel('搜索作品').fill('迷你永恒棋');
  await host.getByRole('link', { name: '查看迷你永恒棋' }).click();
  await host.getByRole('button', { name: '联机游玩', exact: true }).click();
  await expect(host.locator('.toast')).toContainText('请先离开联机房间');
  await host.getByRole('button', { name:'返回联机', exact:true }).click();
  await guest.keyboard.press('Control+s');
  await cell(guest,1,2).click();
  for (const page of [host,guest]) await expect(count(page)).toHaveText('3');
  await host.getByRole('button',{name:'联机房间',exact:true}).click();
  await host.getByRole('button',{name:'离开房间',exact:true}).click();
  for(const page of [host,guest]){
    await expect(page.getByRole('button',{name:'联机游玩',exact:true})).toBeEnabled();
    assert.equal(new URL(page.url()).hash,'#/gallery/shock-chess/v1');
  }
  assert.deepEqual(await draft(host),edited);
  assert.deepEqual(await draft(guest),guestDraft);
  assert.equal(await guest.evaluate(() => window.draftWrites),0);
  assert.equal(await library(host),hostLibrary);
  assert.equal(await library(guest),guestLibrary);
  await host.getByRole('button',{name:'编辑器',exact:true}).click();
  await host.keyboard.press('Control+z');
  await expect.poll(() => draft(host)).toEqual(original);
  assert.deepEqual(errors, []);
  console.log('PASS gallery online entry, mobile layout, selected rules, saved draft, invite joining, two-way moves and active-room guard, cancellation, return, untouched libraries and undo history');
} finally {
  await browser?.close();
  relay.kill();
}
