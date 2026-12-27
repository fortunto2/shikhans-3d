import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';

test('switching theme halfway through fade-in holds its current gain', () => {
  const src = readFileSync(new URL('./program.ts',import.meta.url),'utf8');
  const Program = Function(stripTypeScriptTypes(src.replace(/^import .*$/m,'').replace('export ',''))+';return Program')();
  for (const modern of [true,false]) {
    const p = new Program();
    let start;
    const g = {
      value:.21,
      cancelScheduledValues(){this.value=0;},
      setValueAtTime(v){this.value=v;},
      setTargetAtTime(){start=this.value;},
      cancelAndHoldAtTime:modern ? () => {} : undefined,
    };
    p.gain={gain:g};
    p.playing=true;
    p.choose('theme',{currentTime:1.25});
    assert.equal(start,.21);
  }
});

test('theme opens at full level and waits 150 seconds after ending', () => {
  const src = readFileSync(new URL('./program.ts',import.meta.url),'utf8');
  const Audio = class { constructor(src){this.src=src;} async play(){} pause(){} };
  const Program = Function('Audio','versioned',stripTypeScriptTypes(src.replace(/^import .*$/m,'').replace('export ',''))+';return Program')(Audio,x=>x);
  const ramps = [], bus = {}, p = new Program();
  const gain = {cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(v,t){ramps.push([v,t]);}};
  const ctx = {currentTime:0,createGain:()=>({gain,connect(){},disconnect(){}}),createMediaElementSource:()=>({connect(){}})};
  p.choose('theme');
  p.bless(ctx);
  p.tick(ctx,bus);
  assert.deepEqual(ramps,[[.42,2.5]]);
  ctx.currentTime=97;
  p.el.onended();
  ctx.currentTime=246.99;
  p.tick(ctx,bus);
  assert.equal(ramps.length,1);
  ctx.currentTime=247;
  p.tick(ctx,bus);
  assert.deepEqual(ramps[1],[.42,249.5]);
});
