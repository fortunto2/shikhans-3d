// Opt-in, device-local startup audit. A synchronous creation ends at API
// return. Only async intervals include the wait for the pipeline promise.
export function traceStartup(device: GPUDevice, note: (message: string) => void) {
  const sources = new Map<string, number>(), modules = new WeakMap<GPUShaderModule, number>();
  const descriptors = new Set<string>(), programs = new Set<string>();
  // WebGPU layout objects have no enumerable state. Compare their creation
  // descriptors, ignoring diagnostic labels, rather than treating them as {}.
  const ids = new WeakMap<object, string>();
  const signature = (descriptor: object) => JSON.stringify(descriptor, (name, value) =>
    name === 'label' ? undefined : ids.get(value) ?? value);
  const { createBindGroupLayout, createPipelineLayout } = device;
  device.createBindGroupLayout = (d) => {
    const layout = createBindGroupLayout.call(device, d);
    ids.set(layout, signature(d));
    return layout;
  };
  device.createPipelineLayout = (d) => {
    const layout = createPipelineLayout.call(device, d);
    ids.set(layout, signature(d));
    return layout;
  };
  const rows: string[] = [];
  let bytes = 0, total = 0, count = 0;
  const module = device.createShaderModule;
  device.createShaderModule = function (d) {
    const m = module.call(device, d);
    const n = new TextEncoder().encode(d.code).length;
    total += n;
    count++;
    if (!sources.has(d.code)) {
      sources.set(d.code, sources.size);
      bytes += n;
    }
    modules.set(m, n);
    ids.set(m, 'wgsl' + sources.get(d.code));
    return m;
  };
  // Fit the helper's 6 kB tail. C/R, bytes.start.end in base 36, ~ for sync.
  const now = () => Math.round(performance.now()).toString(36);
  function wrap<D extends GPUComputePipelineDescriptor | GPURenderPipelineDescriptor, T>(make: (d: D) => T) {
    return (d: D): T => {
      const sizes = 'compute' in d ? [d.compute] : [d.vertex, d.fragment];
      descriptors.add(signature(d));
      programs.add(signature(sizes.map(s => s && [s.module, s.entryPoint, s.constants])));
      const n = sizes.reduce((a, s) => a + (s && modules.get(s.module) || 0), 0);
      const start = now(), i = rows.length;
      const result = make.call(device, d);
      const key = ('compute' in d ? 'C' : 'R') + n.toString(36) + '.' + start + '.';
      rows.push(key + '?');
      if (result instanceof Promise) result.then(() => rows[i] = key + now(), () => rows[i] = key + '!');
      else rows[i] = key + now() + '~';
      return result;
    };
  }
  const { createComputePipeline, createRenderPipeline, createComputePipelineAsync, createRenderPipelineAsync } = device;
  device.createComputePipeline = wrap(createComputePipeline);
  device.createRenderPipeline = wrap(createRenderPipeline);
  device.createComputePipelineAsync = wrap(createComputePipelineAsync);
  device.createRenderPipelineAsync = wrap(createRenderPipelineAsync);
  return () => {
    Object.assign(device, { createBindGroupLayout, createPipelineLayout, createShaderModule: module, createComputePipeline, createRenderPipeline, createComputePipelineAsync, createRenderPipelineAsync });
    note(`Pipelines ${rows.length}, distinct descriptors ${descriptors.size}, programs ${programs.size}, modules ${count} (${total} bytes), distinct WGSL ${sources.size} (${bytes} bytes)`);
    for (let i = 0; i < rows.length; i += 11) note('P' + i + ' ' + rows.slice(i, i + 11).join(' '));
    sources.clear();
  };
}
