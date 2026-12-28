import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.location = { search:'', hostname:'localhost', host:'localhost', protocol:'http:' };
Object.defineProperty(globalThis, 'navigator', { value:{ languages:['ru'], userAgent:'' }, configurable:true });
globalThis.fetch = () => new Promise(() => {}); // (the land is not needed here)
globalThis.document = globalThis.window = { addEventListener(){}, hidden:false };
const { address, today } = await import('./wire.ts');
const { seal } = await import('./seal.ts');
const { Talk, tidy } = await import('./talk.ts');

/** People of one valley and a server that only carries: what it saw is in `carried`. */
function valley() {
  const nets = new Map(), carried = [];
  return { carried, async enter(id, x, year = today) {
    const net = { id, reach:60, own:[1,x,0,1.7,0,0,0,0,0,year], peers:new Map(), post(m) {
      if (m[0]==='me') net.card = { title:m[1], key:m[3] };
      else for (const [to, letter] of m[1]) { carried.push(letter); nets.get(to).onSaid(id, letter); }
      return true;
    } };
    const talk = new Talk(net, (p) => p.title);
    while (!talk.ready) await new Promise((r) => setTimeout(r, 1));
    talk.rename({ name:'N'+id, flag:true });
    for (const [other, n] of nets) {
      n.peers.set(id, { id:id, row:net.own, ...net.card });
      net.peers.set(other, { id:other, row:n.own, ...n.card });
    }
    nets.set(id, net);
    return talk;
  } };
}
/** Until it is so, on a busy machine too; then a moment more for what must not come. */
async function settle(so = () => true) {
  for (const end = Date.now()+5000; !so() && Date.now()<end;) await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 30));
}

test('a group near hears, the far one and the one in another year do not, and the server sees no words', async () => {
  const v = valley();
  const a = await v.enter(1, 0), b = await v.enter(2, 40), c = await v.enter(3, -50), far = await v.enter(4, 90), old = await v.enter(5, 5, 11);
  assert.equal(await a.say('  Идём к костру?  '), true);
  await settle(() => b.lines.length && c.lines.length);
  for (const t of [b, c]) {
    assert.deepEqual(t.lines.map((l) => [l.from, l.who, l.text]), [[1, 'N1', 'Идём к костру?']]);
    const { at } = t.lines[0];
    t.forget(at+3600000);
    assert.equal(t.lines.length, 1, 'an unread one waits');
    if (t===b) t.see(at+5000);
    t.forget(t===b ? at+65000 : at+3600000);
    assert.equal(t.lines.length, 1);
    t.forget(t===b ? at+65001 : at+3600001);
    assert.equal(t.lines.length, 0, 'a minute after it was read, an hour at most');
  }
  assert.equal(far.lines.length + old.lines.length, 0);
  assert.equal(v.carried.length, 2);
  for (const l of v.carried) assert.ok(!Buffer.from(l, 'base64').toString().includes('костру'));
});

test('a muted one is not heard and does not hear', async () => {
  const v = valley(), a = await v.enter(1, 0), b = await v.enter(2, 5);
  await a.say('раз'); await settle(() => b.lines.length);
  assert.equal(b.lines.length, 1);
  b.mute(1);
  assert.equal(b.lines.length, 0);
  await a.say('два'); await settle();
  assert.equal(b.lines.length, 0);
  assert.equal(await b.say('ответ'), false);
});

test('those who part lose the talk after a goodbye, a line not read yet waits; two groups do not mix', async () => {
  const v = valley(), a = await v.enter(1, 0), b = await v.enter(2, 40), c = await v.enter(3, 500), d = await v.enter(4, 520);
  await a.say('пока'); await c.say('другой угол');
  await settle(() => b.lines.length && d.lines.length);
  assert.deepEqual([b.lines.map((l) => l.text), d.lines.map((l) => l.text)], [['пока'], ['другой угол']]);
  const now = b.lines[0].at, net = b['net'];
  a.see(now); b.see(now);
  net.own[1] = 70; // (past the hearing by a few steps: still together)
  b.forget(now+20000); a.forget(now+20000);
  assert.deepEqual([a.lines.length, b.lines.length], [1, 1]);
  net.own[1] = 80;
  b.forget(now+9000);
  assert.equal(b.lines.length, 1, 'time to read a goodbye');
  b.forget(now+20000); a.forget(now+20000);
  assert.deepEqual([a.lines.length, b.lines.length], [0, 0]);
  d['net'].peers.clear();
  d.forget(now+20000);
  assert.equal(d.lines.length, 1, 'not read yet');
  d.see(now+20000); d.forget(now+30001);
  assert.equal(d.lines.length, 0);
});

test('five lines in ten seconds, the sixth waits', async () => {
  const v = valley(), a = await v.enter(1, 0);
  await v.enter(2, 5);
  for (let i = 0; i < 5; i++) assert.equal(await a.say('x'+i, 1000), true);
  assert.equal(await a.say('x', 2000), false);
  assert.equal(await a.say('x', 11001), true);
});

test('a letter opens only for the one it was sealed for', async () => {
  const [a, b, c] = await Promise.all([seal(), seal(), seal()]);
  const letter = await a.close(b.key, 1, 2, 'тайна');
  assert.equal(await b.open(a.key, 1, 2, letter), 'тайна');
  await assert.rejects(c.open(a.key, 1, 2, letter));
  await assert.rejects(b.open(a.key, 3, 2, letter), 'passed off as from another');
  await assert.rejects(a.open(b.key, 2, 1, letter), 'sent back');
});

test('names and lines come out as one line that turns nothing around', () => {
  assert.equal(tidy(' А\u202eй\nгуль\u0000 ', 24), 'А й гуль');
  assert.equal(tidy('\u200b\u200d ', 24), '');
  assert.equal(tidy('Ҡуштау 👨‍👩‍👧', 24), 'Ҡуштау 👨‍👩‍👧');
  assert.equal(tidy('a'+'\u0336'.repeat(50), 24), 'a\u0336\u0336');
});

test('the mirror in Russia meets the main site in one room, a stranger site gets none', () => {
  const at = (hostname, protocol = 'https:') => address({ hostname, host:hostname, protocol });
  assert.equal(at('3dstr.ru'), 'wss://shihans3d.com/room');
  assert.equal(at('shihans3d.com'), 'wss://shihans3d.com/room');
  assert.equal(at('example.com'), null);
});

test('a newcomer is told of once, by his name; who was here before or came straight back is no news', async (t) => {
  t.mock.timers.enable({ apis:['setTimeout'] });
  const net = { id:1, reach:60, peers:new Map([[2, { id:2, title:'Айгуль', row:[] }]]), post:() => true };
  const talk = new Talk(net, (p) => p.title || 'Беркут');
  net.onHello();
  const come = (id, title) => { net.peers.set(id, { id, row:[] }); net.onJoined(id); Object.assign(net.peers.get(id), { title, key:'k' }); t.mock.timers.tick(1500); };
  come(3, 'Ильдар');
  assert.deepEqual(talk.news.map((l) => [l.who, l.came]), [['Ильдар', true]]);
  come(4, 'Ильдар');
  come(5, 'Айгуль');
  assert.equal(talk.news.length, 1);
  net.peers.set(6, { id:6, row:[] }); net.onJoined(6);
  t.mock.timers.tick(4000);
  assert.equal(talk.news.length, 1, 'his name is still on the way');
  Object.assign(net.peers.get(6), { title:'Далёкий', key:'k' });
  t.mock.timers.tick(1500);
  assert.equal(talk.news.at(-1).who, 'Далёкий');
  net.peers.set(7, { id:7, row:[] }); net.onJoined(7);
  for (let i = 0; i<6; i++) t.mock.timers.tick(1500);
  assert.equal(talk.news.at(-1).who, 'Беркут', 'who never says it is told of all the same');
  talk.news.length = 1;
  net.onJoined(9); // gone before he was named
  t.mock.timers.tick(1500);
  assert.equal(talk.news.length, 1);
});

test('the counter learns that a line was said and to how many, never the line or a name', async () => {
  const told = [];
  globalThis.window.sda = (...a) => told.push(a);
  try {
    const v = valley(), a = await v.enter(1, 0), b = await v.enter(2, 5);
    await v.enter(3, 10);
    assert.equal(await a.say('Идём к костру?'), true);
    await settle(() => b.lines.length);
    assert.equal(await b.say('Иду'), true);
    await settle(() => a.lines.length>1);
    assert.deepEqual(told.filter(([name]) => name==='chat_sent'),
      [['chat_sent', { placement:'opening' }, { listeners:2 }], ['chat_sent', { placement:'answer' }, { listeners:2 }]]);
    assert.equal(told.filter(([name]) => name==='chat_heard').length, 1, 'once a page');
    assert.doesNotMatch(JSON.stringify(told), /костру|Иду|N[123]/);
  } finally { delete globalThis.window.sda; }
});
