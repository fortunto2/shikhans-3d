// Where the seconds of a start go: cold and warm visits of a local build with ?trace=1 (src/nanite-lib/startup-audit.ts). RUNS=1 for a quick look.
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [address, dir, mode] = process.argv.slice(2)
if (!address || !dir || (mode && mode !== '--off')) {
  throw Error('node tools/start-trace.mjs URL NEW_DIRECTORY [--off]')
}
const base = new URL(address)
if (!['localhost','127.0.0.1','[::1]'].includes(base.hostname)) throw Error('Use a local server')
for (const k of ['trace','traceDelay','tracefast']) base.searchParams.delete(k)
const tracing = !mode
if (tracing) base.searchParams.set('trace','1')
await mkdir(dir)
const save = (key, data) => writeFile(join(dir,key+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const timeout = 240000
const samples = {cold:[],warm:[]}

function validate(r, delay) {
  if (!(r.total > 0 && r.remainder >= -0.01) || !r.activity.some(a => a.kind === 'compile')
    || !r.path.some(a => a.name === 'fence the first frame')) throw Error('Missing frame or GPU instrumentation')
  for (const parent of [undefined,...r.path]) {
    let cursor = parent?.start ?? 0
    const end = parent?.end ?? r.total
    let rest = end - cursor
    for (const child of r.path.filter(p => p.parent === parent?.id)) {
      if (!(child.start >= cursor && child.end >= child.start && child.end <= end)) throw Error('Bad nesting '+child.name)
      cursor = child.end
      rest -= child.end-child.start
    }
    if (!(Math.abs(rest - (parent?.selfMs ?? r.remainder)) < 0.01)) throw Error('Time lost')
  }
  const planted = r.path.filter(p => p.name === 'planted timer')
  if (planted.length !== Number(delay) || (delay && !(planted[0].selfMs >= 2950 && planted[0].selfMs <= 3500)))
    throw Error('Unexpected delay '+JSON.stringify(planted))
}

async function visit(page, key, delay=false) {
  const url = new URL(base)
  if (delay) url.searchParams.set('traceDelay','1')
  const errors = []
  const failed = e => errors.push(String(e))
  page.on('pageerror',failed)
  const response = await page.goto(url.href,{waitUntil:'commit',timeout})
  if (!response?.ok()) throw Error('Navigation '+response?.status())
  await page.waitForFunction(on => window.__demo?.error || document.querySelector('.has-error') ||
    (document.body?.classList.contains('is-ready') && (!on || window.__startup)),tracing,{timeout,polling:250})
  const info = await page.evaluate(() => {
    const log = window.__demo?.loadLog ?? []
    return {
      trace:window.__startup, revealed:window.__revealedAt,
      frameLog:log.find(e => e.msg.startsWith('First frame ready'))?.t,
      adapter:log.find(e => e.msg.startsWith('WebGPU adapter'))?.msg,
      error:window.__demo?.error || log.find(e => e.msg.startsWith('FAILED'))?.msg,
      viewport:[innerWidth,innerHeight,devicePixelRatio], threads:navigator.hardwareConcurrency,
      visible:document.visibilityState, browser:navigator.userAgent, origin:performance.timeOrigin,
      navigations:performance.getEntriesByType('navigation').map(n => n.type)
    }
  })
  page.off('pageerror',failed)
  await save(key,{...info,errors})
  if (info.error || !info.frameLog || errors.length || info.visible !== 'visible' ||
    info.navigations.join() !== 'navigate') throw Error(key+' invalid, inspect saved JSON')
  if (tracing) validate(info.trace,delay)
  else if (info.trace) throw Error('Unexpected trace')
  const r = info.trace
  const metrics = {frameLog:info.frameLog}
  if (r) {
    Object.assign(metrics,{total:r.total,UNEXPLAINED:r.remainder,blocked:r.blocked})
    for (const p of r.path) {
      const name = 'self '+p.name
      metrics[name] = (metrics[name] ?? 0) + p.selfMs
      if (r.path.some(c => c.parent === p.id)) metrics['inclusive '+p.name] = p.end-p.start
    }
    for (const [k,v] of Object.entries(r.byKind)) metrics['union '+k] = v
    const heaps = r.memory.map(m => m.heapBytes).filter(Number.isFinite)
    if (heaps.length) metrics.peakHeapMiB = Math.max(...heaps)/1048576
    if (r.warnings.length) console.warn(key,r.warnings)
  }
  console.log(key,metrics.total ?? metrics.frameLog,'ms',info.adapter,delay ? metrics['self planted timer'] : '')
  return metrics
}

const RUNS=Number(process.env.RUNS??5)
for (let i=1;i<=RUNS;i++) {
  // Empty userDataDir asks Playwright for a new disposable profile.
  const context = await chromium.launchPersistentContext('',{
    channel:'chrome',headless:true,viewport:{width:1440,height:900},deviceScaleFactor:1,
    args:['--enable-precise-memory-info','--use-angle=metal','--enable-unsafe-webgpu','--enable-gpu','--ignore-gpu-blocklist','--mute-audio']
  })
  try {
    const page = context.pages()[0] ?? await context.newPage()
    samples.cold.push(await visit(page,'cold-'+i))
    await page.waitForTimeout(5000)
    await page.goto('about:blank')
    samples.warm.push(await visit(page,'warm-'+i))
    if (i === RUNS && tracing) {
      await page.goto('about:blank')
      await visit(page,'delay-check',true)
    }
  } finally { await context.close() }
}
function stats(values) {
  const v = values.filter(Number.isFinite).sort((a,b) => a-b)
  const n = v.length, lo = v[0], hi = v[n-1]
  return n ? {n,median:(v[Math.floor((n-1)/2)]+v[Math.floor(n/2)])/2,min:lo,max:hi,range:hi-lo} : {n}
}
const summary = [...new Set([...samples.cold,...samples.warm].flatMap(Object.keys))].map(metric => ({
  metric,cold:stats(samples.cold.map(s => s[metric])),warm:stats(samples.warm.map(s => s[metric]))
})).sort((a,b) => (b.cold.median ?? 0)-(a.cold.median ?? 0))
await save('summary',summary)
const fmt = s => s.n ? s.median.toFixed(1)+' ['+s.min.toFixed(1)+', '+s.max.toFixed(1)+'] n='+s.n : 'absent'
console.table(summary.map(s => ({metric:s.metric,cold:fmt(s.cold),warm:fmt(s.warm)})))
