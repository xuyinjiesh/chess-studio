import { chromium, expect } from '@playwright/test';
import { existsSync,readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const url=process.env.GALLERY_TEST_URL||'http://127.0.0.1:4173/';
const browser=await chromium.launch({headless:true,...(!existsSync(chromium.executablePath())?{channel:'msedge'}:{})});
const page=await browser.newPage();
page.setDefaultTimeout(6000);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
const entries=JSON.parse(readFileSync('public/gallery/index.json','utf8')).entries;
const ink=!!process.env.INK_TEST;
const views=ink?[[1404,1872],[1872,1404],[825,1100],[1100,825],[768,1024],[1024,768]]:[[1920,1080],[1366,768],[1280,720],[768,1024],[360,640],[1024,600],[390,844],[320,568],[844,390],[568,320]];
async function check(name) {
  const sizes=[];
  for(const [width,height] of views){
    await page.setViewportSize({width,height});
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))))});
    const result=await page.evaluate(()=>{
      const fail=[],grid=document.querySelector('.gallery-fit [role=grid],.gallery-match .board-stage [role=grid]');
      const board=grid.getBoundingClientRect();
      const controls='.match-tabs button,.gallery-back,.gallery-play-info .rule-actions .button,.gallery-play-info .rule-choices .button,.gallery-player-top button,.gallery-player-top .theme-picker,.gallery-primary-actions button,.gallery-play-toolbar button,.gallery-turn,.gallery-stock,.gallery-match .floating-toolbar button';
      for(const el of [grid,...document.querySelectorAll(controls+',.game-table,.game-zone,.zone-item,.box-stack,.piece-box,.gallery-fit .board-frame')]){
        if(!el.getClientRects().length)continue;
        const b=el.getBoundingClientRect();
        let left=0,top=0,right=innerWidth,bottom=innerHeight;
        for(let parent=el.parentElement;parent;parent=parent.parentElement){
          const rect=parent.getBoundingClientRect();
          if(getComputedStyle(parent).overflow!=='visible'||parent.matches('.gallery-fit,.board-viewport')){
            left=Math.max(left,rect.left);top=Math.max(top,rect.top);right=Math.min(right,rect.right);bottom=Math.min(bottom,rect.bottom);
          }
        }
        if(b.top<top-2||b.left<left-2||b.right>right+2||b.bottom>bottom+2)
          fail.push(el.className+' '+[b.left-left,b.top-top,right-b.right,bottom-b.bottom].map(Math.round));
      }
      if(document.documentElement.scrollHeight>innerHeight+1||document.documentElement.scrollWidth>innerWidth+1||window.scrollY)fail.push('page scroll');
      return {fail,size:Math.round(board.width),zones:document.querySelectorAll('.game-zone').length};
    });
    sizes.push(result.size);
    if(result.fail.length)errors.push(name+' '+width+' '+result.fail.slice(0,3).join('/'));
    if(process.env.FIT_SHOTS && ['onitama','sansi','incident-chess','mini-eternal','shock-chess'].includes(name.split('-hands')[0].split('-dealt')[0].split('-offer')[0])&&[390,1366,568].includes(width))
      await page.screenshot({path:'artifacts/screen-fit-'+name+'-'+width+'.png'});
  }
  console.log(name,sizes.join(' '));
}
try{
  if(ink){
    await page.goto(url+'#/gallery');
    await page.getByLabel('外观主题').selectOption('ink');
  }
  for(const {id,revision} of entries){
    await page.goto(url+'#/gallery/'+id+'/v'+revision);
    await expect(page.locator('.gallery-player')).toBeVisible();
    if(ink)await expect(page.locator('.app')).toHaveAttribute('data-gallery-ink','true');
    await expect(page.getByText('开始试玩',{exact:true})).toHaveCount(0);
    await page.locator('.gallery-player [role=grid]').waitFor();
    await expect(page.locator('.gallery-player [role=grid]')).not.toHaveAttribute('aria-busy','true');
    await check(id);
    if(id==='onitama'||id==='sansi'){
      for(const name of ['规则','图鉴','更多','对局']){
        await page.locator('.match-tabs').getByRole('button',{name,exact:true}).click();
        if(name!=='对局')await check(id+' '+name);
      }
    }
    if(id==='shock-chess'){
      await page.locator('[role=grid] [data-row="4"][data-col="4"]').click();
      await page.getByRole('button',{name:'上一步',exact:true}).click();
      await check('replay');
      await page.getByRole('button',{name:'退出回放'}).click();
    }
    if(['sansi','incident-chess','onitama'].includes(id)){
      await page.locator('.custom-rule-panel .rule-actions button').first().click();
      await expect(page.locator('.gallery-step-count strong')).toHaveText('1');
      await expect(page.locator('.custom-rule-panel')).toHaveAttribute('aria-busy','false');
      await check(id+'-dealt');
      if(id==='sansi'){
        for(let i=0;i<6;i++){
          await page.locator('[data-zone-id="offer"] button:not([disabled])').first().click();
          await expect(page.locator('.gallery-step-count strong')).toHaveText(String(i+2));
        }
        for(const name of ['全部正面朝上','全部背面朝上'])await page.getByRole('button',{name}).click();
        await expect(page.locator('[data-zone-id="hand-white"] .zone-item')).toHaveCount(3);
        await check('sansi-hands');
      }
      if(id==='incident-chess'){
        for(const row of [6,5])await page.locator('[role=grid] [data-row="'+row+'"][data-col="0"]').click();
        await expect(page.locator('[data-zone-kind=offer] .zone-item')).toHaveCount(3);
        await check(id+'-offer');
      }
    }
  }
  assert.equal(errors.length,0,errors.join('\n'));
}finally{await browser.close()}
