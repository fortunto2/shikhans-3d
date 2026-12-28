import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { put } from './hold/saves.ts';
const code = stripTypeScriptTypes(readFileSync(new URL('./rescue.ts', import.meta.url), 'utf8'))
  .replace(/^import .*$/gm, '').replaceAll('export ', '');
const page = Function('sessionStorage','say','ended','recoveryPrefix','fell','setTimeout','location',
  code + ';return { rescue, onRescue }');
for (const mode of ['blocked','ignored','private','unreadable','ok']) {
  let value, ends=0, reloads=0, stops=0, saves=0, marks=0;
  const storage = { getItem() { if (mode === 'unreadable') throw Error(); return value; }, setItem(_, v) {
    if (mode === 'blocked' || mode === 'private') throw Error();
    if (mode === 'ok') value=v;
  }};
  globalThis.localStorage = mode === 'private' ? storage : {setItem(){ saves++; }};
  for (let i=0;i<3;i++) {
    const { rescue, onRescue } = page(storage,()=>{},()=>ends++,'test',()=>marks++,fn=>fn(),{reload(){reloads++}});
    onRescue(()=>put('story','progress'));
    rescue('device',()=>stops++);
    rescue('encoder',()=>stops++);
  }
  delete globalThis.localStorage;
  assert.deepEqual([reloads,marks,stops],mode==='ok'?[2,2,1]:[0,0,3]);
  assert.equal(ends,3,'a reload of ours is nobody leaving');
  assert.equal(saves,mode==='private'?0:3);
}
