// Three visitors in one room: names, countries, a talk of those near. Beside the site's own server with this build in it:
// node tools/talk-check.mjs http://localhost:PORT/
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = process.argv[2], out = 'tools/out/talk';
assert(base, 'Usage: node tools/talk-check.mjs URL');
await mkdir(out, { recursive:true });
const start = Date.now(), log = (...a) => console.log(((Date.now()-start)/1000).toFixed(1)+'s', ...a);
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--ignore-gpu-blocklist','--enable-unsafe-webgpu','--mute-audio'] });
const errors = [], frames = [];
async function until(what, probe, ms = 20000) {
  for (const end = Date.now()+ms; !(await probe()); await new Promise((r) => setTimeout(r, 150))) if (Date.now()>end) throw Error('Timed out: '+what);
}
async function visitor(name, x, options, known) {
  const context = await browser.newContext(options);
  if (known) await context.addInitScript((name) => localStorage.setItem('me', JSON.stringify({ name, flag:true })), name);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(name+': '+e.message));
  page.on('websocket', (ws) => ws.on('framesent', (f) => frames.push(String(f.payload))));
  await page.goto(base+'?hill=toratau&lang=ru&tier=2');
  await until(name+' is ready', () => page.evaluate(() => !!window.__demo?.ready), 120000);
  await page.evaluate((x) => window.__demo.setView({ x, z:900, agl:1.7, yaw:0, pitch:0 }), x);
  await page.click('#b_room');
  const field = page.getByLabel('Как вас называть');
  await field.fill(name);
  await field.blur();
  log(name, 'is in the valley');
  return page;
}
const said = (page) => page.locator('.said > div').allInnerTexts();
try {
  const phone = { viewport:{ width:390, height:844 }, hasTouch:true, isMobile:true };
  const desk = { viewport:{ width:1100, height:760 } };
  const [a, b] = await Promise.all([visitor('Айгуль', 0, desk), visitor('Ильдар', 6, phone)]);
  const [c] = await Promise.all([visitor('Далёкий', 300, { viewport:{ width:600, height:400 } }, true),
    until('a newcomer is told of', async () => /Далёкий\s*теперь в долине/.test(await a.locator('.notes').innerText()), 90000)
      .then(() => a.click('#b_room')).then(() => a.waitForTimeout(400)).then(() => a.screenshot({ path:out+'/desk-folded.png' })).then(() => a.click('#b_room'))]);
  await until('they see each other', async () => /Ильдар/.test(await a.locator('#p_room').innerText()) && /Айгуль/.test(await b.locator('#p_room').innerText()));
  await until('one near is counted', async () => /рядом 1/.test(await a.locator('.talk > button').innerText()));
  await b.click('#b_room');
  await a.click('#b_room');
  await b.screenshot({ path:out+'/phone-folded.png' });
  await a.locator('.talk > button').click();
  await b.locator('.talk > button').click();
  const at = () => a.evaluate(() => ({ ...window.__demo.controls.camera.position }));
  const before = await at();
  const words = a.getByRole('textbox', { name:'Сказать' });
  await words.pressSequentially('Сәләм! wasd cgb идём к костру?', { delay:15 });
  await words.press('Enter');
  await until('the near one hears', async () => (await said(b)).some((s) => s.includes('костру')));
  const after = await at();
  assert.ok(Math.hypot(before.x-after.x, before.z-after.z)<.01, 'typing walks nobody');
  await b.getByRole('textbox', { name:'Сказать' }).fill('Иду!');
  await b.getByRole('button', { name:'Отправить' }).click();
  await until('the answer', async () => (await said(a)).some((s) => s.includes('Иду!')));
  assert.equal((await said(c)).length, 0, 'the far one hears nothing');
  assert.ok(frames.some((f) => f.startsWith('["say"')) && !frames.some((f) => /костру|Иду/.test(f)), 'no words on the wire');
  await a.screenshot({ path:out+'/desk-panel.png' });
  await b.screenshot({ path:out+'/phone-panel.png' });
  await a.getByRole('button', { name:'Свернуть чат' }).click();
  await a.click('#b_room');
  await a.getByRole('button', { name:/Ильдар ·/ }).click(); // face to face, the panel closes
  await b.getByRole('textbox', { name:'Сказать' }).fill('Я здесь, у тропы');
  await b.getByRole('button', { name:'Отправить' }).click();
  await until('unread on the button', async () => /новых 1/.test(await a.locator('.talk > button').innerText()));
  const over = a.locator('div[data-mark]', { hasText:'Я здесь, у тропы' });
  await until('the words over his head', () => over.isVisible());
  await a.waitForTimeout(400);
  await a.screenshot({ path:out+'/desk-bubble.png' });
  // the map: Kushtau is pressed, the page goes there
  const box = await a.locator('#side canvas').boundingBox(), R = box.width/2;
  await a.mouse.click(box.x+R+R*(-929.9-1100)/13400, box.y+R+R*(-15329.7+10400)/13400);
  await until('at Kushtau', async () => (await a.locator('#b_places').innerText())==='Куштау');
  await a.waitForTimeout(1500);
  await a.screenshot({ path:out+'/desk-kushtau.png' });
  await b.setViewportSize({ width:844, height:390 });
  await b.getByRole('button', { name:'Свернуть чат' }).click();
  await b.waitForTimeout(700);
  await b.screenshot({ path:out+'/phone-lying.png' });
  await a.reload();
  await until('back', () => a.evaluate(() => !!window.__demo?.ready), 120000);
  await a.click('#b_room');
  assert.equal(await a.getByLabel('Как вас называть').inputValue(), 'Айгуль', 'the name is remembered');
  assert.equal((await said(a)).length, 0, 'the talk is not');
  assert.deepEqual(errors, []);
  log('GOOD');
} finally { await browser.close(); }
