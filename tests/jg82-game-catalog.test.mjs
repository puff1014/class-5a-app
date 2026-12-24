import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Script} from 'node:vm';
import {GAME_VARIANTS,GAME_ANIMATIONS} from '../lib/jg82-game.js';

const directory=new URL('../src/jg82-reward-games/',import.meta.url);
const read=(filename)=>readFileSync(new URL(filename,directory),'utf8');
const catalogue=readFileSync(new URL('../src/jg82GameCatalog.js',import.meta.url),'utf8');

test('only approved catalogue assets and legacy games are present',()=>{
  assert.deepEqual(readdirSync(directory).sort(),[
    'brick.html','coin.html',
    ...Object.keys(GAME_VARIANTS).flatMap(id=>[id+'.html',id+'.webp']),
    ...GAME_ANIMATIONS.flatMap(id=>[id+'.webm',id+'.webp']),
  ].sort());
  for(const [id,kind] of Object.entries(GAME_VARIANTS)){
    assert.match(catalogue,new RegExp("id:'"+id+"',kind:'"+kind+"'"));
  }
  for(const id of GAME_ANIMATIONS){
    assert.match(catalogue,new RegExp("id:'"+id+"',kind:'animation'"));
  }
});

for(const [id,kind] of Object.entries(GAME_VARIANTS)){
  test(id+' is isolated and uses the JG82 one-round protocol',()=>{
    const html=read(id+'.html');
    assert.match(html,/Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"/);
    assert.doesNotMatch(html,/https?:\/\/|fetch\(|XMLHttpRequest|Firebase|jg83-rescue:|basePoints|baseScore|總分 ＋|這局獲得|再玩一次|id="mode[A-B]?"|id="restart"/);
    for(const type of ['ready','started','finish']){
      assert.equal(html.split("type:'jg82-reward:"+type+"'").length,2);
    }
    assert.match(html,/event\.source!==window\.parent/);
    assert.match(html,/if\(played\|\|startRequested\)return;/);
    assert.match(html,/if\(!run\|\|!played\)return;/);
    assert.match(html,kind==='brick'?/outcome:\{hit,flagBonus:bonus,timedOut\}/:/outcome:\{coinsCollected:count\}/);
    const source=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    assert.ok(source);
    assert.doesNotThrow(()=>new Script(source),id+' JS parses');
  });
}

test('variant modes are literal and cannot be changed from a UI control',()=>{
  const modes={flag3:'A',flag4:'A',flag5:'B',flag6:'flagA',flag7:'flagB',coin3:'coinA',coin4:'coinB'};
  for(const [id,mode] of Object.entries(modes)) {
    assert.match(read(id+'.html'),new RegExp("const mode='"+mode+"'"));
  }
});

test('default mappings are unchanged from the legacy physical challenges',()=>{
  const normalize=(html)=>html.slice(html.indexOf('function tick(')).trim().replace("'抵達旗杆！'","'碰到旗杆！'");
  assert.equal(normalize(read('brick.html')),normalize(read('flag1.html')));
  assert.equal(normalize(read('coin.html')),normalize(read('coin2.html')));
});
