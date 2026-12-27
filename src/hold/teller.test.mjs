import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

test('teller follows visibility even when the panel stays open', () => {
  const src=readFileSync(new URL('./voice.ts',import.meta.url),'utf8');
  const code=stripTypeScriptTypes(src.replace(/^import .*$/gm,'')
    .replace('export ','').replace('import.meta.url',JSON.stringify(import.meta.url)));
  let change=()=>{};
  const doc={hidden:false,addEventListener(k,f){if(k==='visibilitychange')change=f;}};
  class Audio {
    async play(){this.paused=false;}
    pause(){this.paused=true;}
  }
  const Dialogue=Function('document','index','Audio',code+';return Dialogue')(doc,{'teller|test':'test.mp3'},Audio);
  const d=new Dialogue();
  d.speak('teller','test','ru',true);
  assert.equal(d.audio.paused,false);
  doc.hidden=true;change();
  assert.equal(d.audio.paused,true);
  doc.hidden=false;change();
  assert.equal(d.audio.paused,false);
  doc.hidden=true;change();d.stop();
  doc.hidden=false;change();
  assert.equal(d.audio.paused,true);
});
