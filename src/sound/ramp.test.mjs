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
