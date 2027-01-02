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
  await expect(host.getByRole('button', { name: '联机房间', exact: true })).toBeEnabled();
  assert.ok(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  mkdirSync('artifacts', { recursive: true });
  await host.screenshot({ path: 'artifacts/gallery-online-mobile.png', fullPage: true });
  await host.getByRole('button', { name: '联机房间', exact: true }).click();
  await expect(host.getByRole('dialog')).toContainText('震棋');
  await host.keyboard.press('Escape');
  await expect(host.getByRole('dialog')).toHaveCount(0);
  assert.equal(new URL(host.url()).hash,'#/gallery/shock-chess/v1');
  assert.deepEqual(await draft(host),edited);
  assert.equal(await library(host),hostLibrary);
  await cell(host,4,4).click();
  await expect(cell(host,4,4)).toHaveAttribute('aria-label',/黑方棋石/);
  const collapse = host.getByRole('button',{name:'收起面板'});
  if (await collapse.isVisible()) await collapse.click();
  await host.getByRole('button', { name: '联机房间', exact:true }).click();
  await expect(host.getByRole('button',{name:'当前局面'})).toHaveAttribute('aria-pressed','true');
  await expect(host.getByRole('dialog')).toContainText('已走 1 步');
  await host.getByRole('button', { name: '指定服务器', exact: true }).click();
  await host.getByLabel('WebSocket 服务器地址').fill(server);
  await host.getByRole('button', { name: '创建房间' }).click();
  await expect(host.locator('.room-code strong')).toBeVisible();
  const code = await host.locator('.room-code strong').textContent();
  await expect(host.locator('.project-breadcrumb strong')).toHaveText('震棋');
  await host.getByText('扫码加入房间').click();
  await expect(host.locator('details svg').filter({hasText:'房间邀请二维码'})).toBeVisible();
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
  await expect(cell(guest,4,4)).toHaveAttribute('aria-label',/黑方棋石/);
  for (const page of [host, guest]) await expect(count(page)).toHaveText('1');
  await cell(host, 4, 5).click();
  for (const page of [host, guest]) { await expect(count(page)).toHaveText('2'); await expect(cell(page, 4, 3)).toHaveAttribute('aria-label', 'd4 黑方棋石'); }
  const button=(page,name)=>page.getByRole('button',{name,exact:true});
  await button(host,'自由模式').click();
  await expect(guest.locator('.free-table')).toBeVisible();
  await expect(button(guest,'退出自由模式')).toHaveCount(0);
  await cell(guest,4,3).click();await cell(guest,0,0).click();
  await expect(cell(host,0,0)).toHaveAttribute('aria-label',/黑方棋石/);
  await cell(guest,0,0).click();await cell(guest,2,3).click();
  await expect(cell(host,2,3)).toHaveAttribute('aria-label',/黑方棋石/);
  await button(host,'移除').click();await cell(host,2,3).click();
  await expect(cell(guest,2,3)).toHaveAttribute('aria-label',/空格/);
  await button(host,'撤销').click();
  await expect(cell(guest,2,3)).toHaveAttribute('aria-label',/黑方棋石/);
  const watcher=await browser.newPage();
  await watcher.goto(invite.toString());await button(watcher,'加入').click();
  await expect(watcher.locator('.project-breadcrumb strong')).toHaveText('震棋');
  await button(watcher,'关闭弹窗').click();
  await expect(watcher.locator('.free-title')).toContainText('观战');
  await expect(cell(watcher,2,3)).toHaveAttribute('aria-label',/黑方棋石/);
  await expect(watcher.locator('.free-supply')).toHaveCount(0);
  await watcher.close();
  await button(host,'退出自由模式').click();
  for(const page of [host,guest]){
    await expect(count(page)).toHaveText('2');
    await expect(cell(page,4,3)).toHaveAttribute('aria-label',/黑方棋石/);
  }
  console.log('PASS free room switching, repeated guest moves, removal, undo, late spectator and restoration');
  await host.getByRole('button', { name: '作品广场', exact: true }).click();
  await host.getByLabel('搜索作品').fill('迷你永恒棋');
  await host.getByRole('link', { name: '查看迷你永恒棋' }).click();
  await host.getByRole('button', { name: '联机房间', exact: true }).click();
  await expect(host.locator('.room-code strong')).toHaveText(code);
  await button(host,'关闭弹窗').click();
  await guest.keyboard.press('Control+s');
  await cell(guest,1,2).click();
  for (const page of [host,guest]) await expect(count(page)).toHaveText('3');
  await host.getByRole('button',{name:'联机房间',exact:true}).click();
  await host.getByRole('button',{name:'离开房间',exact:true}).click();
  for(const page of [host,guest]){
    await expect(page.getByRole('button',{name:'联机房间',exact:true})).toBeEnabled();
    assert.equal(new URL(page.url()).hash,'#/gallery/shock-chess/v1');
  }
  assert.deepEqual(await draft(host),edited);
  assert.deepEqual(await draft(guest),guestDraft);
  assert.equal(await guest.evaluate(() => window.draftWrites),0);
  assert.equal(await library(host),hostLibrary);
  assert.equal(await library(guest),guestLibrary);
  await button(host,'自由模式').click();
  await cell(host,4,4).click();await cell(host,1,1).click();
  await button(host,'联机房间').click();
  await expect(host.getByRole('dialog')).toContainText('保留当前摆法');
  await button(host,'创建房间').click();
  await button(host,'关闭弹窗').click();
  await expect(cell(host,1,1)).toHaveAttribute('aria-label',/黑方棋石/);
  await button(host,'联机房间').click();await button(host,'离开房间').click();
  await button(host,'联机房间').click();
  await button(host,'初始布局').click();
  await button(host,'创建房间').click();
  await button(host,'关闭弹窗').click();
  await expect(count(host)).toHaveText('0');
  await button(host,'联机房间').click();await button(host,'离开房间').click();
  await host.getByRole('link',{name:'返回广场'}).click();
  await host.getByRole('button',{name:'编辑器',exact:true}).click();
  await host.keyboard.press('Control+z');
  await expect.poll(() => draft(host)).toEqual(original);
  await host.evaluate(p=>{
    p.ui.handSides=['white','black'];p.ui.handLayout='sides';p.rules.visual.hands.white={n:1};
    localStorage.setItem('qijing-project-v1',JSON.stringify(p));
  },original);
  await host.reload();
  await host.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.testInvite=text;}}}));
  await button(host,'联机房间').click();
  await button(host,'指定服务器').click();
  await host.getByLabel('WebSocket 服务器地址').fill(server);
  await host.getByLabel(/自由模式 · 双方可任意摆棋/).check();
  await button(host,'用当前项目创建房间').click();
  await expect(host.locator('.room-code strong')).toBeVisible();
  await button(host,'复制邀请链接').click();
  const partner=await browser.newPage();
  await partner.goto(await host.evaluate(()=>window.testInvite));await button(partner,'加入').click();
  await expect(host.locator('.players-list > div')).toHaveCount(2);
  await button(partner,'关闭弹窗').click();
  await button(host,'关闭弹窗').click();
  await expect(host.locator('.free-table')).toBeVisible();
  const box=(p,s)=>p.locator('[data-piece-box="'+s+'"]');
  const stack=(p,s)=>box(p,s).locator('.box-stack');
  await host.waitForTimeout(300);
  await host.screenshot({path:'artifacts/design-hands-phone.png'});
  await stack(partner,'white').dragTo(cell(partner,3,4));
  await expect(cell(host,3,4)).toHaveAttribute('aria-label',/白方马/);
  await expect(stack(host,'white')).toHaveCount(0);
  await cell(host,3,4).dragTo(box(host,'black'));
  await expect(stack(partner,'black')).toContainText('1');
  await button(host,'撤销').click();
  await expect(cell(partner,3,4)).toHaveAttribute('aria-label',/白方马/);
  await button(host,'撤销').click();await expect(stack(partner,'white')).toContainText('1');
  await partner.close();
  console.log('PASS synchronized free hands, guest deal, mobile host store and shared undo');
  await cell(host,0,0).click();await cell(host,3,5).click();
  await expect(cell(host,3,5)).toHaveAttribute('aria-label',/黑方车/);
  await button(host,'切换到规则模式').click();
  await expect(cell(host,0,0)).toHaveAttribute('aria-label',/黑方车/);
  await button(host,'联机房间').click();await button(host,'离开房间').click();
  // The prototype has no kings. Standard chess refuses this position.
  await host.evaluate(p=>{
    p.rules.engine='chess';delete p.rules.visual;
    p.pieces=p.pieces.filter(piece=>piece.type!=='k');
    localStorage.setItem('qijing-project-v1',JSON.stringify(p));
  },original);
  await host.reload();
  await button(host,'开始试玩').click();
  await expect(host.locator('.toast')).toContainText('无法开始');
  await button(host,'自由模式').click();
  await cell(host,0,0).click();await cell(host,4,6).click();
  await button(host,'联机房间').click();
  await button(host,'指定服务器').click();
  await host.getByLabel('WebSocket 服务器地址').fill(server);
  await button(host,'用当前项目创建房间').click();
  await expect(host.locator('.room-code strong')).toBeVisible();
  await button(host,'关闭弹窗').click();
  await expect(cell(host,4,6)).toHaveAttribute('aria-label',/黑方车/);
  await button(host,'切换到规则模式').click();
  await expect(host.locator('.toast')).toContainText('暂时无法使用规则模式');
  await expect(cell(host,4,6)).toHaveAttribute('aria-label',/黑方车/);
  await button(host,'联机房间').click();await button(host,'离开房间').click();
  await expect(cell(host,4,6)).toHaveAttribute('aria-label',/黑方车/);
  console.log('PASS prototype without kings: starts free, keeps setup on failed switch and room exit');
  assert.deepEqual(errors, []);
  console.log('PASS gallery online entry, mobile layout, selected rules, saved draft, invite joining, two-way moves and active-room guard, cancellation, return, untouched libraries and undo history');
} finally {
  await browser?.close();
  relay.kill();
}
