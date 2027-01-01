import { chromium, expect } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const url=process.env.GALLERY_TEST_URL || 'http://127.0.0.1:4173/';
const browser=await chromium.launch({headless:true,...(!existsSync(chromium.executablePath())?{channel:'msedge'}:{})});
const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:1000}});
page.setDefaultTimeout(15000);
const errors=[];page.on('pageerror',error=>errors.push(error.message));
const project=JSON.parse(readFileSync('public/gallery/sansi/v1/project.json','utf8'));
// Keep the archived game available only to this browser test.
import { sansiGame } from './sansi-game.mjs';
const {entry}=await sansiGame(process.cwd());
await page.route('**/gallery/index.json*',route=>route.fulfill({json:{format:'qijing-gallery',version:1,entries:[entry]}}));
const cell=(row,col)=>page.locator(`[role="grid"] [data-row="${row}"][data-col="${col}"]`);
const count=page.locator('.gallery-step-count strong');
const hand=side=>page.locator(`[data-zone-id="hand-${side}"]`);
const use=label=>hand('white').getByRole('button',{name:`使用：${label}`,exact:false});
const draft=()=>page.evaluate(()=>localStorage.getItem('qijing-project-v1'));
const ready=()=>expect(page.locator('.custom-rule-panel')).toHaveAttribute('aria-busy','false');
const p=(n,side,row,col)=>({id:`${side}-${n}-${row}-${col}`,type:n?'sansi-'+n:'sansi-god',side,row,col});
const data=()=>({phase:'play',hp:{white:5,black:5},serial:0,hands:{white:['create-fuse','control-create','wild-control'].map(id=>({id,face:0,used:false})),black:['fuse-control','wild-create','control-wild'].map(id=>({id,face:0,used:false}))}});
async function fits(){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');}
const panel=name=>page.locator('.match-tabs').getByRole('button',{name,exact:true}).click();
async function open(){
  await page.evaluate(()=>localStorage.removeItem('chess-studio:gallery-play:1:sansi/v1'));
  await page.goto(url+'#/gallery/sansi/v1');await page.reload();await ready();
}
async function start(){await page.getByRole('button',{name:'抽取行动卡 · 开始选牌'}).click();await ready();}
async function snapshot(name){await page.locator('.gallery-page').evaluate(el=>{el.scrollTop=0;});await page.screenshot({path:`artifacts/sansi-${name}.png`,fullPage:true,animations:'disabled'});}
async function fixture(pieces=project.pieces,d=data()) {
  const code=project.rules.code+`\nconst originalOnMove=onMove;onMove=function(state,move,project){if(!state.data.phase&&move.action==='deal')return {valid:true,pieces:${JSON.stringify(pieces)},turn:'white',winner:null,data:${JSON.stringify(d)},message:'测试布阵'};return originalOnMove(state,move,project);};`;
  await page.unroute('**/gallery/sansi/v1/project.json');
  await page.route('**/gallery/sansi/v1/project.json',route=>route.fulfill({json:{...project,pieces,rules:{...project.rules,code}}}));
  await open();await start();
}
try {
  mkdirSync('artifacts',{recursive:true});
  await page.goto(url);await expect.poll(draft).toBeTruthy();const original=await draft();
  await page.getByRole('button',{name:'作品广场',exact:true}).click();await page.getByLabel('搜索作品').fill('三思棋');
  await expect(page.locator('.gallery-card')).toHaveCount(1);
  assert.equal(page.workers().length,0);await expect(page.locator('iframe')).toHaveCount(0);
  await page.getByRole('link',{name:'查看三思棋',exact:true}).click();await panel('更多');
  await expect(page.getByRole('link',{name:'三思棋 · 官方众筹与规则'})).toHaveAttribute('href','https://zhongchou.modian.com/item/154700.html');
  await snapshot('detail');await panel('对局');
  await start();await expect(page.locator('[data-zone-id="offer"] .zone-item')).toHaveCount(9);await snapshot('draft');
  for(let i=0;i<6;i++) {
    await page.locator('[data-zone-id="offer"] button:not([disabled])').first().click();
    await expect(count).toHaveText(String(i+2));await ready();
  }
  await page.getByRole('button',{name:'全部正面朝上'}).click();await expect(count).toHaveText('8');await ready();
  await page.getByRole('button',{name:'全部背面朝上'}).click();await expect(count).toHaveText('9');await ready();
  await expect(page.locator('.gallery-turn')).toHaveText('白方回合');await expect(hand('white').locator('.zone-item')).toHaveCount(3);
  await expect(page.locator('[role="grid"] button:disabled')).toHaveCount(18);await expect(cell(0,0)).toHaveAttribute('aria-label','a10 棋盘外');
  assert.equal(await draft(),original);await fits();console.log('PASS gallery search, sources, nine-card draft, face choices and 82-cell board');

  await fixture();await use('创造').click();await expect(count).toHaveText('2');await ready();
  await expect(cell(6,3).locator('.move-hint')).toBeVisible();await cell(7,2).click();await expect(count).toHaveText('3');await ready();
  await expect(cell(7,2)).toHaveAttribute('aria-label','c3 白方守卫 1');await expect(hand('white')).toContainText('储备战骰 7/8');
  await expect(hand('white')).toContainText('本回合已用');await use('操控').click();await ready();
  await cell(8,1).click();await expect(cell(6,3).locator('.move-hint')).toBeVisible();await cell(6,3).click();await expect(count).toHaveText('5');await ready();
  await use('万能').click();await ready();await page.getByRole('button',{name:'万能 → 创造',exact:true}).click();await ready();
  await cell(5,3).click();await expect(count).toHaveText('8');await ready();await expect(page.locator('.gallery-turn')).toHaveText('黑方回合');
  await page.getByRole('button',{name:'悔棋',exact:true}).click();await expect(count).toHaveText('7');await ready();await expect(page.locator('.gallery-turn')).toHaveText('白方回合');
  await page.getByRole('button',{name:'重做',exact:true}).click();await expect(count).toHaveText('8');await ready();await snapshot('desktop');
  await page.getByRole('button',{name:'休整回血 · 全部翻面'}).click();await ready();await expect(page.locator('.gallery-turn')).toHaveText('白方回合');
  await use('融合').click();await ready();await cell(7,2).click();await ready();await cell(5,3).click();await ready();
  await expect(page.getByRole('button',{name:'在 c3 融合为盾士'})).toBeEnabled();await page.getByRole('button',{name:'在 c3 融合为盾士'}).click();await ready();
  await expect(cell(7,2)).toHaveAttribute('aria-label','c3 白方盾士 2');await expect(cell(5,3)).toHaveAttribute('aria-label','d5 空格');
  await expect(hand('white')).toContainText('储备战骰 7/8');
  await page.getByRole('button',{name:'悔棋',exact:true}).click();await ready();await expect(page.getByRole('button',{name:'在 c3 融合为盾士'})).toBeEnabled();
  await page.getByRole('button',{name:'重做',exact:true}).click();await ready();
  console.log('PASS creation, movement, wild card, three-card turn, rest, fusion and undo/redo');

  await fixture([...project.pieces,p(5,'white',5,3),p(1,'black',4,3),p(1,'black',3,4)]);
  await use('操控').click();await ready();await cell(5,3).click();await cell(3,3).click();await ready();
  await expect(page.getByRole('button',{name:'结束连跳',exact:true})).toBeVisible();
  await cell(3,3).click();await expect(cell(3,5).locator('.move-hint')).toBeVisible();await cell(3,5).click();await ready();
  await expect(cell(3,5)).toHaveAttribute('aria-label','f7 白方剑客 5');await expect(cell(3,4)).toHaveAttribute('aria-label','e7 空格');
  const winData=data();winData.hp.black=2;
  await fixture([p(0,'white',8,1),p(0,'black',3,4),p(6,'white',5,3)],winData);
  await use('操控').click();await ready();await page.getByRole('button',{name:'宗师作铁骑',exact:true}).click();
  await cell(5,3).click();await cell(3,5).click();await ready();await expect(page.locator('.gallery-turn')).toHaveText('白方获胜');await expect(hand('black')).toContainText('神 0/5');
  await page.getByRole('button',{name:'悔棋',exact:true}).click();await ready();await expect(page.locator('.gallery-turn')).toHaveText('白方回合');
  console.log('PASS sword chains, declared master form, god damage, terminal result and undo');

  await fixture();await page.getByRole('button',{name:'开始人机对弈'}).click();
  await page.getByLabel('电脑难度').selectOption('easy');await page.getByRole('button',{name:'开始新的人机对局'}).click();
  await page.getByRole('button',{name:'抽取行动卡 · 开始选牌'}).click();await ready();
  await page.getByRole('button',{name:'休整回血 · 保留牌面'}).click();
  await expect.poll(async()=>Number(await count.textContent()),{timeout:30000}).toBeGreaterThan(2);
  await expect(page.locator('.gallery-turn')).toHaveText('白方回合',{timeout:30000});await ready();
  assert.ok(Number(await count.textContent())>2);await expect(page.getByRole('alert')).toHaveCount(0);
  console.log('PASS computer completes all three cards and returns control');

  await page.unroute('**/gallery/sansi/v1/project.json');await open();await panel('更多');
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'下载作品'}).click();await (await download).saveAs('artifacts/sansi-design.json');
  assert.deepEqual(JSON.parse(readFileSync('artifacts/sansi-design.json','utf8')),project);assert.equal(await draft(),original);
  await page.getByRole('button',{name:'复制到编辑器'}).click();await expect(page.locator('.project-breadcrumb strong')).toHaveText('三思棋 · 副本');
  await page.getByRole('button',{name:'开始试玩',exact:true}).click();await page.getByRole('button',{name:'抽取行动卡 · 开始选牌'}).click();await ready();
  await expect(page.locator('[data-zone-id="offer"] .zone-item')).toHaveCount(9);await expect(cell(0,0)).toBeDisabled();
  await page.keyboard.press('f');await expect(cell(0,0)).toBeDisabled();await page.keyboard.press('f');
  console.log('PASS download, preserved workshop draft, copied gameplay and flipped holes');

  await fixture([...project.pieces,p(3,'white',7,2),p(4,'black',2,7)]);await snapshot('desktop-pieces');
  await page.getByRole('button',{name:'收起面板',exact:true}).click();await expect(page.locator('.gallery-player')).toHaveClass(/panel-closed/);await fits();await snapshot('collapsed');
  await page.getByRole('button',{name:'展开面板',exact:true}).click();
  await page.setViewportSize({width:390,height:844});await fits();await snapshot('mobile');
  await page.getByLabel('外观主题').selectOption('dark');await fits();await snapshot('mobile-dark');
  await page.setViewportSize({width:1440,height:1000});await fits();await snapshot('desktop-dark');
  assert.deepEqual(errors,[]);console.log('PASS mobile and dark layouts with no browser errors');
} catch(error) {await snapshot('failure');throw error;} finally {await browser.close();}
