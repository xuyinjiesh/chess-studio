import { chromium, expect } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

// Run against a production preview: npm run build && npm run preview.
const url = process.env.GALLERY_TEST_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ headless: true, ...(!existsSync(chromium.executablePath()) ? { channel: 'msedge' } : {}) });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(10000);
const errors = []; page.on('pageerror', error => errors.push(error.message));
const count = page.locator('.gallery-step-count strong');
const button=name=>page.getByRole('button',{name,exact:true});
const panel=page.locator('#match-panel'), grid=page.getByRole('grid');
const toggle=page.locator('.panel-toggle');
const cell = (row, col) => page.locator(`[role="grid"] [data-row="${row}"][data-col="${col}"]`);
async function open(id) {
  await page.goto(url + `#/gallery/${id}/v1`);
  await expect(page.locator('.gallery-player')).toBeVisible();
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('grid')).not.toHaveAttribute('aria-busy', 'true');
}
async function fits() {
  await expect.poll(() => page.evaluate(() => {
    const player = document.querySelector('.gallery-player'), board = player?.querySelector('[role="grid"]');
    if (!player || !board) return false;
    const rect = player.getBoundingClientRect(), b = board.getBoundingClientRect();
    return Math.abs(rect.width - innerWidth) < 2 && Math.abs(rect.height - innerHeight) < 2 && b.width > 150 && b.left >= 0 && b.right <= innerWidth + 1 && player.scrollWidth <= innerWidth;
  })).toBe(true);
  await expect(toggle).toBeInViewport();
  await expect(button('全屏试玩')).toHaveCount(0);
  await expect(page.locator('.gallery-player-top')).toBeInViewport();
  expect(await page.evaluate(()=>!document.fullscreenElement)).toBe(true);
}
try {
  mkdirSync('artifacts', { recursive: true });
  await page.goto(url);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('qijing-project-v1'))).toBeTruthy();
  const draft = await page.evaluate(() => localStorage.getItem('qijing-project-v1'));
  await open('shock-chess');
  await cell(4, 4).click(); await expect(count).toHaveText('1');
  await fits();
  expect((await grid.boundingBox()).height).toBeGreaterThan(850);
  await page.setViewportSize({width:1024,height:820});
  await expect.poll(async()=>(await grid.boundingBox()).width).toBeLessThan(700);
  const normal=(await grid.boundingBox()).width;
  const splitter=page.getByRole('separator',{name:'调整面板大小'});
  const rect=await splitter.boundingBox();
  await page.mouse.move(rect.x+rect.width/2,rect.y+60);
  await page.mouse.down();await page.mouse.move(rect.x-120,rect.y+60,{steps:5});await page.mouse.up();
  await expect.poll(async()=>(await grid.boundingBox()).width).toBeLessThan(normal-60);
  await splitter.press('Enter');
  await expect.poll(async()=>(await grid.boundingBox()).width).toBeCloseTo(normal,0);
  await button('收起面板').click();await expect(panel).toBeHidden();await fits();
  await expect.poll(async()=>(await grid.boundingBox()).width).toBeGreaterThan(normal+12);
  await cell(4,5).click();await expect(count).toHaveText('2');
  await button('展开面板').click();
  await expect(cell(4,3)).toHaveAttribute('aria-label','d4 黑方棋石');
  await page.setViewportSize({width:390,height:844});
  await button('悔棋').click();await expect(count).toHaveText('1');await fits();
  await expect(splitter).toHaveAttribute('aria-orientation','horizontal');
  await button('收起面板').click();await page.setViewportSize({width:844,height:390});await fits();
  await expect(button('悔棋')).toBeInViewport();
  await button('展开面板').click();
  console.log('PASS single-page play, panel resizing, collapse, undo and rotation');

  await page.setViewportSize({width:1600,height:900});
  await open('wrestle-chess');
  await expect(page.locator('.box-stack')).toHaveCount(14);
  await expect.poll(async()=>(await grid.boundingBox()).width).toBeGreaterThan(750);
  const rook=page.locator('.box-bottom .box-stack').first();
  await rook.dragTo(cell(2,1));
  await expect(count).toHaveText('1');
  await expect(page.locator('.box-top .piece-box')).toHaveClass(/on-turn/);
  await page.screenshot({path:'artifacts/gallery-match-desktop.png',animations:'disabled'});
  await button('悔棋').click();await expect(count).toHaveText('0');
  await page.setViewportSize({width:825,height:1100});
  await page.getByLabel('外观主题').selectOption('dark');
  await expect(button('墨水屏模式')).toHaveCount(0);
  await page.getByLabel('外观主题').selectOption('ink');
  await page.reload();
  await expect(page.getByLabel('外观主题')).toHaveValue('ink');
  await expect(page.locator('.box-stack')).toHaveCount(14);
  await fits();
  await button('重新开始').click();
  await expect(page.locator('.box-stack')).toHaveCount(14);
  await page.locator('.box-bottom .box-stack').first().click();
  await cell(2,1).click();await expect(count).toHaveText('1');
  const fill=side=>page.locator('.box-art .letter-piece.'+side).first().evaluate(el=>getComputedStyle(el).backgroundColor);
  assert.notEqual(await fill('black'),await fill('white'));
  await expect(page.locator('.piece-sprite').first()).toHaveCSS('transition-duration','0s');
  await expect(page.locator('.box-top .piece-box')).toHaveClass(/on-turn/);
  await page.screenshot({path:'artifacts/gallery-ink-portrait.png'});
  await button('收起面板').click();await page.setViewportSize({width:1100,height:825});await fits();
  await cell(2,1).click({button:'right'});
  await expect(panel).toHaveAttribute('data-panel','pieces');await expect(panel).toBeVisible();
  await button('收起面板').click();await cell(0,1).click();await expect(count).toHaveText('2');
  await button('展开面板').click();
  await expect(page.locator('.box-bottom .piece-box')).toHaveClass(/on-turn/);
  await page.screenshot({path:'artifacts/gallery-ink-landscape.png'});
  await page.getByRole('link',{name:'返回广场'}).click();
  await expect(page.locator('.ink-cover').first()).toBeVisible();
  await expect.poll(async()=>await page.locator('.ink-cover').count()).toEqual(await page.locator('.gallery-card').count());
  await page.screenshot({path:'artifacts/gallery-ink-catalog.png'});
  await button('编辑器').click();await expect(page.locator('[data-gallery-ink]')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.getByLabel('外观主题').locator('option[value="ink"]')).toHaveCount(0);
  await button('作品广场').click();
  await expect(page.getByLabel('外观主题')).toHaveValue('ink');
  await page.getByLabel('外观主题').selectOption('light');
  await expect(page.locator('[data-gallery-ink]')).toHaveCount(0);
  console.log('PASS high-contrast tablet, saved preference, inspection and editor isolation');

  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const id of ['onitama', 'incident-chess', 'wrestle-chess', 'football', 'hex', 'mini-eternal', 'intransitive']) {
    await open(id); await button('收起面板').click(); await fits();
    if (id === 'mini-eternal') {
      for (const width of [1440,825,390]) {
        await page.getByLabel('外观主题').selectOption(width===825?'ink':'light');
        await page.setViewportSize({width,height:width===390?844:width===825?1100:1000});
        const confirm=button('确认布阵');
        await expect(confirm).toBeInViewport();
        await fits();
        const before=await grid.boundingBox(), action=await confirm.boundingBox();
        await cell(2,2).click();
        await expect(page.locator('.gallery-play-board [role=alert]')).toContainText('布阵时');
        await fits();
        assert.deepEqual(await grid.boundingBox(),before);
        assert.deepEqual(await confirm.boundingBox(),action);
        await button('关闭提示').click();
        await expect(page.locator('.gallery-play-board [role=alert]')).toHaveCount(0);
        assert.deepEqual(await grid.boundingBox(),before);
      }
      await page.setViewportSize({width:1440,height:1000});
    }
    if (id === 'onitama') {
      await expect(page.locator('.game-table')).toBeVisible();
      await page.getByRole('button', { name: '抽取招式 · 开始对局' }).click();
      await expect(page.locator('.game-table .rule-card-grid')).toHaveCount(5);
      await fits();
      await page.screenshot({ path: 'artifacts/gallery-fit-cards.png', fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 }); await fits();
      await page.screenshot({ path: 'artifacts/gallery-fit-mobile-cards.png', fullPage: true });
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
    await button('展开面板').click();
    await page.getByRole('link', { name: '返回广场', exact: true }).click();
    await expect(page.locator('.gallery-grid')).toBeVisible();
    await expect.poll(() => page.evaluate(() => !document.fullscreenElement)).toBe(true);
  }
  await open('shock-chess');
  await page.getByRole('button', { name: '开始人机对弈', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeInViewport();
  await page.getByLabel('电脑难度').selectOption('easy');
  await page.getByRole('button', { name: '开始新的人机对局' }).click();
  await expect(panel.locator('.bot-status,.session-send')).toHaveCount(0);
  await button('人机对弈管理').click();
  await expect(page.locator('.bot-status')).toBeVisible();
  await button('暂停电脑').click();
  await button('人机对弈管理').click();
  await button('继续 / 重试').click();
  await fits();
  await cell(4, 4).click(); await expect(count).toHaveText('2');
  await button('收起面板').click(); await expect(count).toHaveText('2');
  assert.equal(await page.evaluate(() => localStorage.getItem('qijing-project-v1')), draft);
  assert.deepEqual(errors, []);
  console.log('PASS all gallery board shapes/zones, cleanup on return, AI dialog/reply and editor draft retained');
} finally { await browser.close(); }
