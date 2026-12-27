// One clock per realm. Only the page owns the serial startup path.
type Span = { kind: string; name: string; start: number; end?: number; lane: string;
  status?: string; bytes?: number; id?: number; parent?: number; selfMs?: number }
const page = typeof document !== 'undefined'
const prefix = 'valley-trace/'
const lane = page ? 'page' : (globalThis as any).name as string | undefined
const enabled = page ? typeof location !== 'undefined' && new URLSearchParams(location.search).get('trace') === '1'
  : lane?.startsWith(prefix)
const now = () => performance.now()
export const audit = enabled ? install(lane!) : undefined

function install(lane: string) {
  const installedAt = now()
  const events: Span[] = [], path: Span[] = [], stack: Span[] = []
  const restore: (() => void)[] = []
  let stopped = false
  function begin(kind: string, name: string, start = now()) {
    const row: Span = { kind, name, start, lane }
    if (!stopped) events.push(row)
    return (status = 'ok') => { row.end = now(); row.status = status }
  }
  // Enter only on the serial continuation, never from parallel callbacks.
  function enter(name: string, start = now()) {
    const row: Span = { kind: 'path', name, lane, start, id: path.length, parent: stack.at(-1)?.id }
    stack.push(row)
    path.push(row)
    return () => {
      row.end = now()
      if (stack.pop() !== row) throw Error('Trace nesting: ' + name)
    }
  }
  function hook(target: any, key: string, kind: string, label = (_args: any[]) => key) {
    if (!target || typeof target[key] !== 'function') return
    const original = target[key]
    function wrapped(this: unknown, ...args: any[]) {
      const end = begin(kind, label(args))
      try {
        const result = original.apply(this, args)
        if (result instanceof Promise) result.then(() => end(), () => end('rejected'))
        else end()
        return result
      } catch (e) { end('threw'); throw e }
    }
    target[key] = wrapped
    restore.push(() => { if (target[key] === wrapped) target[key] = original })
  }
  const warnings: string[] = []
  performance.setResourceTimingBufferSize(10000)
  function overflow() { warnings.push('resource buffer full ' + lane) }
  performance.addEventListener('resourcetimingbufferfull', overflow)
  function resources() {
    for (const e of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
      events.push({ kind: 'network', lane, name: new URL(e.name, location.href).pathname.slice(-140),
        start: e.startTime, end: e.responseEnd, bytes: e.transferSize })
    }
  }
  hook(JSON, 'parse', 'parse')
  hook(TextDecoder.prototype, 'decode', 'decode')
  hook(globalThis, 'createImageBitmap', 'decode')
  hook(Response.prototype, 'arrayBuffer', 'body', () => 'read body')
  hook(Response.prototype, 'blob', 'body')
  const memory: { at: number; lane: string; heapBytes: number | null }[] = []
  function sample() {
    memory.push({ at: now(), lane, heapBytes: (performance as any).memory?.usedJSHeapSize ?? null })
  }
  function cleanup() {
    stopped = true
    performance.removeEventListener('resourcetimingbufferfull', overflow)
    for (const undo of restore.reverse()) undo()
  }
  const workers = new Map<Worker,string>()
  const blocks: Span[] = []
  const collect = (entries: PerformanceEntry[]) => {
    for (const e of entries) if (e.duration > 50)
      blocks.push({ kind: 'longtask', lane, name: e.name, start: e.startTime, end: e.startTime + e.duration })
  }
  let observer: PerformanceObserver | undefined
  let timer = 0
  if (page) {
    sample()
    timer = window.setInterval(sample, 250)
    if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
      observer = new PerformanceObserver(list => collect(list.getEntries()))
      observer.observe({ type: 'longtask', buffered: true })
    } else warnings.push('longtask unavailable')
    const Native = Worker
    let serial = 0
    window.Worker = class extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        const name = prefix + ++serial + '/' + new URL(url, location.href).pathname.split('/').pop()
        super(url, { ...options, name })

        this.addEventListener('message', e => {
          if (e.data?.startupLane !== name) return
          e.stopImmediatePropagation()
          if (stopped) { this.postMessage({ traceStop: name }); return }
          workers.set(this,name)
          const shift = e.data.origin - performance.timeOrigin
          for (const r of e.data.events as Span[]) {
            r.start += shift
            if (r.end != null) r.end += shift
            events.push(r)
          }
          warnings.push(...e.data.warnings)
        })
      }
    }
    restore.push(() => { window.Worker = Native })
    const api = globalThis as any
    hook(api.GPU?.prototype, 'requestAdapter', 'adapter')
    hook(api.GPUAdapter?.prototype, 'requestDevice', 'device')
    const ids = new WeakMap<object, string>()
    let serialGPU = 0
    const device = api.GPUDevice?.prototype
    if (!device) warnings.push('GPUDevice unavailable')
    for (const key of ['createShaderModule','createComputePipeline','createRenderPipeline','createComputePipelineAsync','createRenderPipelineAsync']) {
      hook(device, key, 'compile', ([d]) => {
        const stages = [d.compute,d.vertex,d.fragment].filter(Boolean)
          .map(s => (ids.get(s.module) || s.module.label || '?') + '.' + (s.entryPoint || 'default'))
        return key + '#' + ++serialGPU + ' ' + (d.label || stages.join('+') || 'WGSL') +
          (d.label && stages.length ? ' ' + stages.join('+') : '')
      })
    }
    if (device) {
      const create = device.createShaderModule
      device.createShaderModule = function(d: GPUShaderModuleDescriptor) {
        const m = create.call(this,d)
        ids.set(m, (d.label || 'WGSL') + '#' + serialGPU)
        return m
      }
      restore.push(() => { device.createShaderModule = create })
    }
    hook(api.GPUShaderModule?.prototype,'getCompilationInfo','compile')
    const q = api.GPUQueue?.prototype
    for (const key of ['writeTexture','copyExternalImageToTexture','writeBuffer','submit'])
      hook(q, key, key === 'submit' ? 'submit' : key === 'writeBuffer' ? 'buffer' : 'upload', a => key + ' ' + (a[0]?.texture?.label || a[1]?.texture?.label || a[0]?.label || ''))
    for (const key of ['copyBufferToTexture','copyTextureToTexture','copyTextureToBuffer'])
      hook(api.GPUCommandEncoder?.prototype,key,'copy')
    hook(q,'onSubmittedWorkDone','gpuWait')
    hook(api.GPUBuffer?.prototype,'mapAsync','gpuWait')
  } else {
    // Send completed intervals before each result, even if the receiver terminates immediately.
    const scope = self as unknown as Worker
    const post = scope.postMessage.bind(scope)
    post({ startupLane: lane, origin: performance.timeOrigin, events: [], warnings: [] })
    scope.postMessage = function(...args: any[]) {
      resources()
      performance.clearResourceTimings()
      const done = events.filter(e => e.end != null)
      if (done.length || warnings.length) post({ startupLane: lane, origin: performance.timeOrigin, events: done, warnings: warnings.splice(0) })
      const pending = events.filter(e => e.end == null)
      events.length = 0
      events.push(...pending)
      Reflect.apply(post, scope, args)
    }
    scope.addEventListener('message', e => {
      if (e.data?.traceStop !== lane) return
      e.stopImmediatePropagation()
      scope.postMessage = post
      cleanup()
    })
  }

  function finish(shelf: { made: number; kept: number }) {
    const total = path.find(r => r.name === 'warmup')?.end ?? now()
    sample()
    clearInterval(timer)
    resources()
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
    if (nav) events.push({ kind: 'network', name: 'document', start: nav.fetchStart, end: nav.responseEnd, lane, bytes: nav.transferSize })
    cleanup()
    for (const [worker,name] of workers) worker.postMessage({ traceStop: name })
    workers.clear()
    if (stack.length) throw Error('Trace path left open')
    // Allow the task containing the last fence callback to be reported.
    setTimeout(() => {
      if (observer) { collect(observer.takeRecords()); observer.disconnect() }
      const clip = (r: Span) => {
        if (r.end == null || r.end > total) r.status = 'clipped'
        r.start = Math.max(0,r.start)
        r.end = Math.min(total,r.end ?? total)
        return r.end >= r.start
      }
      const activity = events.map(e => ({ ...e })).filter(clip)
      const tasks = blocks.filter(clip)
      const ms = (r: Span) => r.end! - r.start
      // Children are disjoint by construction. Leave gaps visible at every level.
      let remainder = total
      for (const r of path) {
        r.selfMs = ms(r)
        if (r.parent == null) remainder -= ms(r)
        else path[r.parent].selfMs! -= ms(r)
      }
      const union = (rows: Span[]) => {
        let end = 0, sum = 0
        for (const r of [...rows].sort((a,b) => a.start-b.start)) {
          sum += Math.max(0,r.end! - Math.max(end,r.start))
          end = Math.max(end,r.end!)
        }
        return sum
      }
      const byKind = Object.fromEntries([...new Set(activity.map(r => r.kind))].map(k =>
        [k,union(activity.filter(r => r.kind === k))]))
      const gaps: { start: number; end: number }[] = []
      let cursor = 0
      for (const r of path) if (r.parent == null) {
        if (cursor < r.start) gaps.push({ start: cursor, end: r.start })
        cursor = r.end!
      }
      if (cursor < total) gaps.push({ start: cursor, end: total })
      const report = { total, shelf, gaps, remainder, path, activity, byKind, memory, tasks, blocked: union(tasks), warnings }
      const rows = [...path,...activity,...tasks,{kind:'path',name:'UNEXPLAINED',lane,start:0,end:remainder,selfMs:remainder},
        {kind:'total',name:'Navigation to first complete frame',lane,start:0,end:total,selfMs:remainder}]
        .map(r => ({kind:r.kind,name:r.name,lane:r.lane,ms:ms(r),selfMs:r.selfMs}))
        .sort((a,b) => b.ms-a.ms)
      Object.assign(window,{ __startup: report })
      console.log(JSON.stringify(report))
      console.table(rows)
    },100)
  }
  const modulesDone = () => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
    if (nav && nav.responseEnd <= installedAt) {
      path.push({ kind:'path', id:0, name:'document', lane, start:0, end:nav.responseEnd },
        { kind:'path', id:1, name:'module loading', lane, start:nav.responseEnd, end:installedAt })
    }
    enter('module evaluation', installedAt)()
  }
  return { begin, enter, finish, modulesDone }
}
