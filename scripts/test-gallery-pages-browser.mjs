import { chromium,expect } from '@playwright/test';
import { existsSync,readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const url=process.env.GALLERY_TEST_URL||'http://127.0.0.1:4173/';
const browser=await chromium.launch({headless:true,...(!existsSync(chromium.executablePath())?{channel:'msedge'}:{})});
const page=await browser.newPage();
page.setDefaultTimeout(4500);
const button=name=>page.getByRole('button',{name,exact:true});
const cards=page.locator('.gallery-card-link');
const games=JSON.parse(readFileSync('public/gallery/index.json','utf8')).entries;
const total=new Set(games.map(e=>e.id)).size;
const tick=()=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
const titles=()=>cards.evaluateAll(links=>links.map(link=>link.href));
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
  await page.goto(url+'#/gallery');
  await cards.first().waitFor();
  for(const [width,height] of [[1920,1080],[1280,650],[1280,680],[375,667],[360,740],[1366,768],[1440,970],[1024,600],[768,1024],[390,844],[320,568],[844,390],[568,320]]){
    await page.setViewportSize({width,height});
    await button('全部作品').click();await tick();
    const ids=[];
    if(process.env.FIT_SHOTS)await page.screenshot({path:'artifacts/pages-'+width+'.png'});
    const capacity=await cards.count();
    for(let n=0;n<total;n++){
      const issues=await page.evaluate(()=>{
        const issues=[];
        if(document.scrollingElement.scrollHeight>innerHeight||document.scrollingElement.scrollWidth>innerWidth)issues.push('scroll');
        for(const el of document.querySelectorAll('.gallery-card,.gallery-card-cover img,.card-start,.gallery-card-meta,.gallery-pager button,.gallery-bar nav button,.gallery-more,.gallery-random')){
          const b=el.getBoundingClientRect(), p=el.closest('.gallery-card,.gallery-bar nav,.gallery-catalog').getBoundingClientRect();
          if(b.top<0||b.bottom>innerHeight+1||b.right>innerWidth+1||b.left<0||b.width<2||b.height<2||b.bottom>p.bottom+1||b.right>p.right+1||b.left<p.left-1)
            issues.push(el.className+' '+[b.x,b.y,b.width,b.height].map(Math.round));
        }
        return issues;
      });
      if(issues.length)errors.push(width+': '+issues.slice(0,3));
      ids.push(...await titles());
      if(!await button('下一页').count()||await button('下一页').isDisabled())break;
      await button('下一页').click();await tick();
    }
    console.log(width,capacity,ids.length);
    assert.equal(ids.length,total);assert.equal(new Set(ids).size,total);
  }
  await page.setViewportSize({width:1366,height:768});
  await button('全部作品').click();await tick();
  assert.equal(await cards.count(),Math.min(total,6));
  await page.keyboard.press('ArrowRight');await tick();
  const second=await titles();
  await cards.last().click();await page.locator('.gallery-player').waitFor();
  await page.getByRole('link',{name:'返回广场'}).click();await cards.first().waitFor();
  await tick();assert.deepEqual(await titles(),second);
  const search=page.getByLabel('搜索作品');
  await search.focus();await page.keyboard.press('ArrowLeft');assert.deepEqual(await titles(),second);
  await search.fill('震棋');await expect(cards).toHaveCount(1);
  await search.fill('');await expect(button('上一页')).toBeDisabled();
  await page.setViewportSize({width:390,height:844});await tick();
  const start=await titles();
  await page.locator('.gallery-window').evaluate(el=>{
    const fire=(type,x)=>{const touch=new Touch({identifier:0,target:el,clientX:x,clientY:300});
      el.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==='touchstart'?[touch]:[],changedTouches:[touch]}));};
    fire('touchstart',300);fire('touchend',60);
  });
  await tick();assert.notDeepEqual(await titles(),start);
  await button('上一页').click();assert.deepEqual(await titles(),start);
  await button('筛选').click();await page.getByLabel('棋盘类型').selectOption('六边形');
  await expect(cards).toHaveCount(1);await page.keyboard.press('Escape');
  await expect(page.locator('.gallery-refine')).toHaveCount(0);
  await expect(page.locator('.gallery-grid')).toContainText('六贯棋 · Hex');
  await button('全部作品').click();
  await page.setViewportSize({width:320,height:568});await tick();
  await page.locator('.gallery-card .gallery-bookmark').first().click();
  await page.locator('.gallery-card .gallery-bookmark').last().click();
  await button('下一页').click();
  await page.locator('.gallery-card .gallery-bookmark').first().click();
  await button('我的收藏').click();await button('下一页').click();
  await expect(cards).toHaveCount(1);
  await page.locator('.gallery-card .gallery-bookmark').first().click();
  await expect(cards).toHaveCount(2);
  await expect(button('下一页')).toHaveCount(0);
  assert.deepEqual(errors,[]);
  console.log('PASS paging, resizing, keyboard, swipe, search, filters and return position');
}finally{await browser.close()}
