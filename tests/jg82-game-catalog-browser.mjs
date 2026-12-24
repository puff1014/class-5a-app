// Optional isolation test with a local Playwright Chromium installation.
// Example from repo root:
// JG82_QA_NODE_MODULES=/absolute/path/to/node_modules node tests/jg82-game-catalog-browser.mjs
import {createRequire} from 'node:module';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {GAME_VARIANTS,GAME_ANIMATIONS} from '../lib/jg82-game.js';
const modules=process.env.JG82_QA_NODE_MODULES;
const require=createRequire(modules?path.join(modules,'../test-runner.cjs'):import.meta.url);
const {chromium}=require('playwright-core');
const packaged=await import(pathToFileURL(require.resolve('@sparticuz/chromium')).href);
const serverChromium=packaged.default??packaged;
const browser=await chromium.launch({executablePath:await serverChromium.executablePath(),headless:true,args:serverChromium.args});
const directory=new URL('../src/jg82-reward-games/',import.meta.url);
let page;
const errors=[],network=[];
try {
  page=await browser.newPage({viewport:{width:1366,height:768}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(/^https?:/.test(request.url()))network.push(request.url())});
  await page.setContent('<iframe title="isolated game" sandbox="allow-scripts" width="1300" height="700"></iframe><script>window.messages=[];window.addEventListener("message",e=>{if(e.source===document.querySelector("iframe").contentWindow)window.messages.push({data:e.data,origin:e.origin})});</script>');
  const fr=()=>page.frames().find(f=>f.parentFrame()===page.mainFrame());
  const waitMessage=type=>page.waitForFunction(type=>window.messages.some(v=>v.data?.type===type),type,{timeout:7000});
  const records=()=>page.evaluate(()=>window.messages);
  const send=data=>page.evaluate(data=>document.querySelector('iframe').contentWindow.postMessage(data,'*'),data);
  for(const [id,kind] of Object.entries(GAME_VARIANTS)){
    const doc=readFileSync(new URL(id+'.html',directory),'utf8');
    for(const passed of [true,false]){
      await page.evaluate(doc=>{window.messages=[];document.querySelector('iframe').srcdoc=doc},doc);
      await waitMessage('jg82-reward:ready');
      const frame=fr();
      await frame.locator('#start').click();
      assert.equal(await frame.locator('#timer').isVisible(),false,id+' waits for parent');
      assert.equal((await records()).filter(v=>v.data.type==='jg82-reward:started').length,0);
      await send({type:'jg82-reward:configure',playable:true,prizeLabel:'2 金幣、30 銅幣',preview:true});
      await waitMessage('jg82-reward:started');
      await frame.locator('#timer').waitFor({state:'visible'});
      assert.match(await frame.locator('#prize').textContent(),/2 金幣、30 銅幣/);
      assert.equal(await frame.locator('#mode,#modeA,#modeB,#restart').count(),0);
      if(passed){
        await page.keyboard.down('ArrowRight');
        await frame.waitForFunction(()=>x>80,null,{timeout:2500});
        await page.keyboard.up('ArrowRight');
        await page.keyboard.press('Space');
        await frame.waitForFunction(()=>y<ground-8,null,{timeout:2500});
      }

      // Synthetic collision outcomes strictly confined to the opaque test
      // frame. They test result messaging/settlement presentation, not skill.
      await frame.evaluate(({kind,passed})=>{
        if(kind==='brick'){hit=passed;finish(passed?2:0,!passed);}
        else{if(passed)for(let i=0;i<6;i++)collected.add(i);finish();}
      },{kind,passed});
      await waitMessage('jg82-reward:finish');
      const expected=kind==='brick'?{hit:passed,flagBonus:passed?2:0,timedOut:!passed}:{coinsCollected:passed?6:0};
      assert.deepEqual((await records()).filter(v=>v.data.type==='jg82-reward:finish'),[{data:{type:'jg82-reward:finish',outcome:expected},origin:'null'}]);
      await send({type:'jg82-reward:saved',passed,prizeLabel:passed?'2 金幣、30 銅幣':'',preview:true});
      await frame.getByText('教師試玩不發放獎勵。',{exact:true}).waitFor();
      assert.equal(await frame.locator('#result').textContent(),passed?'試玩通關！＋2 金幣、30 銅幣':'試玩未過關');
      await frame.evaluate(()=>{requestStart();finish();});
      assert.equal((await records()).filter(v=>v.data.type==='jg82-reward:finish').length,1);
      assert.equal((await records()).filter(v=>v.data.type==='jg82-reward:started').length,1);
    }
    console.log('PASS',id,'grant gate, keyboard movement/jump, pass/fail, no replay');
  }
  for(const id of GAME_ANIMATIONS){
    await page.goto(new URL(id+'.webm',directory).href);
    await page.evaluate(()=>{const v=document.querySelector('video');v.muted=true;return v.play()});
    await page.waitForFunction(()=>{const v=document.querySelector('video');return v?.videoWidth>0&&v.currentTime>0.05},null,{timeout:5000});
    console.log('PASS',id,'video decodes');
  }
  assert.deepEqual(network,[]);
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
