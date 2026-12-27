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
  const come = (id, title) => { net.peers.set(id, { id, row:[] }); net.onJoined(id); net.peers.get(id).title = title; t.mock.timers.tick(1500); };
  come(3, 'Ильдар');
  assert.deepEqual(talk.news.map((l) => [l.who, l.came]), [['Ильдар', true]]);
  come(4, 'Ильдар');
  come(5, 'Айгуль');
  assert.equal(talk.news.length, 1);
  net.onJoined(9); // gone before he was named
  t.mock.timers.tick(1500);
  assert.equal(talk.news.length, 1);
});
