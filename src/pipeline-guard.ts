const guarded = new WeakSet<GPUDevice>(), counted = new Set<string>();
export function guardPipelines(d: GPUDevice, fail: () => void, simplify: () => void) {
  if (guarded.has(d)) return;
  guarded.add(d);
  d.addEventListener('uncapturederror', e => console.error(e.error));
  const push = d.pushErrorScope.bind(d), pop = d.popErrorScope.bind(d);
  const scopes: (Promise<GPUError | null>[] | null)[] = [];
  d.pushErrorScope = filter => { push(filter); scopes.push(filter === 'validation' ? [] : null); };
  d.popErrorScope = () => {
    const outer = pop(), inner = scopes.pop(); // Three needs validation failures to skip invalid pipelines.
    return inner?.length ? Promise.all([outer, ...inner]).then(errors => errors.find(Boolean) ?? null) : outer;
  };
  for (const kind of ['Render', 'Compute'] as const) for (const suffix of ['', 'Async'] as const) {
    const key = `create${kind}Pipeline${suffix}` as const, create = d[key];
    Object.assign(d, { [key](descriptor: GPUPipelineDescriptorBase) {
      const name = String(descriptor?.label || kind).replace(/^renderPipeline_(.*)_\d+$|^computePipeline_compute_?/, '$1') || kind;
      function report(error: unknown) {
        console.error(name, error);
        if (kind === 'Render' && name === 'floor') simplify();
        if (kind === 'Render' && /^(terrain|resolve|RenderPipeline)$/.test(name)) fail();
        const placement = name.replace(/[^\w-]/g, '_').slice(0, 32);
        if (counted.has(placement)) return; counted.add(placement);
        (window as Window & { sda?: (...args: unknown[]) => void }).sda?.('forest_pipeline_failed', { placement });
      }
      if (!suffix) push('validation');
      try { const p = Reflect.apply(create, d, [descriptor]); if (suffix) p.catch(report); return p; }
      catch (error) { report(error); throw error; }
      finally { if (!suffix) { const p = pop(); scopes.findLast(Boolean)?.push(p); p.then(e => e && report(e), console.error); } }
    } });
  }
}
