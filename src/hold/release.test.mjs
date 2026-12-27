import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { friends } from './council.ts';
import { cast } from './story.ts';
import { UI } from './ui.ts';
import { read, put, rejected } from './saves.ts';

test('the camp council labels every helper in both languages', () => {
  for (const id of friends) for (const lang of ['ru','en'])
    assert.ok(cast[id]?.name[lang]?.trim(), id+' '+lang);
});

test('pausing a cut shows the menu, then restores the frozen cut', () => {
  const nodes = {screen:{}, gameHud:{}, cut:{className:'on'}};
  const ui = {el:id=>nodes[id], reset(){}};
  UI.prototype.show.call(ui,'pause','Rest');
  assert.equal(nodes.screen.hidden,false);
  assert.equal(nodes.cut.hidden,true);
  UI.prototype.show.call(ui,'');
  assert.equal(nodes.cut.hidden,false);
  assert.equal(nodes.cut.className,'on');
});

test('a rejected save survives a restart, even when backup storage is full', () => {
  const data = new Map();
  globalThis.localStorage = {
    getItem:k=>data.get(k)??null, removeItem:k=>data.delete(k),
    setItem(k,v){if(k==='full.bak')throw Error('quota'); data.set(k,v);}
  };
  for (const slot of ['camp','camp.free','story','full']) {
    put(slot,'old');
    rejected(slot,read(slot));
    put(slot,'new');
    if(slot==='full'){
      put(slot,null);
      assert.equal(read(slot),'old');
    } else {
      assert.equal(read(slot+'.bak'),'old');
      assert.equal(read(slot),'new');
    }
  }
});

test('walk and chapter have independent grass and recovery state', async () => {
  const keys = ['toratau-5 forest 844x390@3 30','toratau-hold-5 hold 844x390@3 30','toratau-4 hold 844x390@3 30'];
  const dataset = {};
  Object.assign(globalThis, {
    document:{documentElement:{dataset}}, screen:{width:844,height:390}, devicePixelRatio:3,
    matchMedia:()=>({matches:false}), location:{search:''},
    localStorage:{length:3,key:i=>keys[i],getItem:k=>JSON.stringify({tier:[1,2,3][keys.indexOf(k)]})}
  });
  for(const [id,tier,prefix] of [['walk',1,'toratau.'],['hold',2,'toratau.hold.']]){
    dataset.chapter=id;
    const quality=await import('../auto-remember.ts?'+id);
    assert.equal(quality.rememberedTier(new URLSearchParams(),false),tier);
    assert.ok(keys[tier-1].startsWith(quality.REMEMBER_PREFIX));
    assert.equal((await import('../phone-guard.ts?'+id)).recoveryPrefix,prefix);
  }
});

test('an English visitor without WebGPU gets an English tab and fallback', async () => {
  const nodes = {};
  const el = id => nodes[id] ??= {classList:{add(){}}};
  Object.assign(globalThis, {
    document:{documentElement:{},getElementById:el,querySelector:el,links:[]},
    location:{href:'https://example.org/next/hold.html?lang=en&nogpu=1'},
    history:{replaceState(){}}
  });
  await import('./entry.ts');
  assert.equal(document.title,'Song of the Shihans');
  assert.equal(el('plain').textContent,'Play without 3D');
  assert.equal(el('[data-loading-error]').hidden,false);
});

test('the walk\'s frame panel has no place on the chapter\'s page', () => {
  // (unstyled there, it stood in the corner as a white block and pushed the picture down: seen on 26 Dec 2026)
  const page = readFileSync(new URL('../../hold.html', import.meta.url), 'utf8');
  assert.match(page, /\.perf,[^{]*\{display:none\}/);
  assert.doesNotMatch(page, /^\s*main\{/m); // (the loading screen's column cut the menu's buttons off at 430 px)
});
