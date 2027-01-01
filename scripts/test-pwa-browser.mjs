// Run after a production build. Simulate two releases on a temporary loopback
// origin without changing the build, the live site or a user profile.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { preview } from 'vite';
import { buildWorker } from './pwa.mjs';

const dir = process.argv[2] || 'dist';
const read = name => readFileSync(join(dir, name));
const manifestPath = read('index.html').toString().match(/rel="manifest" href="([^"]+)"/)[1];
const base = manifestPath.slice(0, manifestPath.lastIndexOf('/') + 1);
const index = 'gallery/index.json';
const catalog = JSON.parse(read(index));
const assets = readdirSync(join(dir,'assets')).map(name => 'assets/' + name);
assert.equal(buildWorker(assets, read), read('sw.js').toString());
const updated = JSON.stringify({...catalog, entries: catalog.entries.slice().reverse()});
const nextWorker = buildWorker(assets, file => file === index ? updated : read(file));
assert.notEqual(nextWorker, read('sw.js').toString());

let release = 'original';
const server = await preview({
  configFile:false, base, build:{outDir:dir}, preview:{host:'127.0.0.1', port:0},
  plugins:[{name:'test-releases', configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      res.setHeader('Cache-Control','no-store');
      if (release === 'offline') return res.writeHead(503).end();
      // A stale catalog with the new worker simulates a partial CDN rollout.
      if (req.url === base + 'sw.js' && release !== 'original')
        return res.writeHead(200, {'Content-Type':'text/javascript'}).end(nextWorker);
      if (req.url === base + index && release === 'updated')
        return res.writeHead(200, {'Content-Type':'application/json'}).end(updated);
      next();
    });
  }}],
});
const url = 'http://127.0.0.1:' + server.httpServer.address().port + base;
const context = await chromium.launchPersistentContext('', {
  headless:true, viewport:{width:825,height:1100},
  ...(!existsSync(chromium.executablePath()) ? {channel:'msedge'} : {}),
});
const page = context.pages()[0];
page.setDefaultTimeout(10000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const button = name => page.getByRole('button', {name, exact:true});
const count = page.locator('.gallery-step-count strong');
const grid = page.getByRole('grid');
const back = page.getByRole('link', {name:'返回广场'});
const snapshot = name => page.screenshot({path:'artifacts/pwa-' + name + '.png',animations:'disabled'});
const readCatalog = () => page.evaluate(async () => (await fetch('gallery/index.json')).text());
async function checkRelease(version) {
  release = version;
  // Exercise the app's reconnect handler without a reload or a manual update.
  return page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Update timed out')), 15000);
      reg.addEventListener('updatefound', () => {
        const next = reg.installing;
        next.addEventListener('statechange', () => {
          if (['installed','redundant'].includes(next.state)) {
            clearTimeout(timeout);
            resolve(next.state);
          }
        });
      }, {once:true});
      window.dispatchEvent(new Event('online'));
    });
  });
}

try {
  mkdirSync('artifacts', {recursive:true});
  const session = await context.newCDPSession(page);
  await page.goto(url);
  await expect(button('作品广场')).toBeVisible();
  await page.evaluate(() => caches.open('chess-studio:' + location.origin + '/another-site/:keep').then(() => true));
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(url + 'sw.js');
  const manifest = await session.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors, []);
  assert.equal(manifest.url, url + 'manifest.webmanifest');
  const launch = new URL(JSON.parse(manifest.data).start_url, manifest.url).href;
  assert.equal(launch, url + '#/gallery');
  assert.equal(JSON.parse(manifest.data).display, 'standalone');
  assert.deepEqual((await session.send('Page.getInstallabilityErrors')).installabilityErrors, []);
  const cached = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const name = (await caches.keys()).find(key => key.startsWith('chess-studio:' + reg.scope + ':'));
    return (await (await caches.open(name)).keys()).map(request => request.url);
  });
  for (const asset of assets) assert.ok(cached.includes(url + asset), asset);
  for (const game of catalog.entries) {
    for (const file of ['project.json','cover.svg']) assert.ok(cached.includes(url + `gallery/${game.id}/v${game.revision}/${file}`));
  }
  assert.equal(cached.filter(key => key.endsWith('/project.json')).length, catalog.entries.length);
  await button('作品广场').click();
  await page.locator('.gallery-card').first().waitFor();
  await button('安装与离线').click();
  await expect(page.getByRole('dialog')).toContainText('可离线游玩');
  await snapshot('install');
  await page.keyboard.press('Escape');
  await page.getByLabel('外观主题').selectOption('ink');
  await button('安装与离线').click();
  await snapshot('ink');
  console.log('PASS installability, scoped launch, published games and assets', url, cached.length);

  await page.goto('about:blank');
  release = 'offline';
  await context.setOffline(true);
  assert.ok((await page.goto(launch)).fromServiceWorker());
  await expect(page.locator('.ink-cover').first()).toBeVisible();
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content','#ffffff');
  await page.getByLabel('外观主题').selectOption('light');
  for (const game of catalog.entries) {
    await page.goto(url + `#/gallery/${game.id}/v${game.revision}`);
    await expect(grid).toBeVisible();
    await expect(grid).not.toHaveAttribute('aria-busy','true');
    await back.click();
  }
  await page.goto(launch + '/shock-chess/v1');
  await button('开始人机对弈').click();
  await page.getByLabel('电脑难度').selectOption('easy');
  await button('开始新的人机对局').click();
  await expect(page.locator('.bot-status')).toBeVisible();
  await grid.locator('[data-row="4"][data-col="4"]').click();
  await expect(count).toHaveText('2');
  assert.ok((await page.reload()).fromServiceWorker());
  await expect(count).toHaveText('2');
  console.log('PASS cold offline launch, all published games, AI move, reload and resume');

  release = 'original';
  await context.setOffline(false);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
  assert.equal(await checkRelease('partial'), 'redundant');
  assert.equal(await readCatalog(), read(index).toString());
  await expect(count).toHaveText('2');
  assert.equal(await checkRelease('updated'), 'installed');
  await expect(count).toHaveText('2');
  assert.equal(await readCatalog(), read(index).toString());
  await back.click();
  await expect(button('新版已就绪')).toBeVisible();
  await page.goto('about:blank');
  release = 'offline';
  await context.setOffline(true);
  await page.goto(launch);
  await expect(page.locator('.gallery-grid')).toBeVisible();
  assert.equal(await readCatalog(), updated);
  await page.goto(launch + '/shock-chess/v1');
  await expect(count).toHaveText('2');
  const keys = await page.evaluate(() => caches.keys());
  assert.equal(keys.length, 2);
  assert.ok(keys.some(key => key.endsWith('/another-site/:keep')));
  assert.deepEqual(errors, []);
  console.log('PASS incomplete update rejected, automatic switch after exit, isolated cache cleanup and saved game');
} finally {
  await context.close();
  await server.close();
}
