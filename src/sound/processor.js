// Loaded as an AudioWorklet module via ?url. No imports, fetch or heap growth
// in process(). Capture buffers are created by the UI and transferred once.
// The mix is balanced at -31 LUFS; this brings it to the loudness the page had (5 dB, peaks stay under -9 dBTP).
const LOUD=1.8;
class ValleyProcessor extends AudioWorkletProcessor {
  constructor({processorOptions: {bytes, seed, count}}) {
    super();
    // WebKit can clone bytes even when the compiled module cannot cross this boundary.
    const module=new WebAssembly.Module(bytes);
    const api=this.api=new WebAssembly.Instance(module).exports;
    const handle=this.handle=api.init(sampleRate,seed);
    if(!handle)throw Error('Unsupported sample rate');
    const buffer=api.memory.buffer;
    this.input=new Float32Array(buffer,api.input(handle),256);
    this.output=new Float32Array(buffer,api.output(handle),256);
    this.params=new Float32Array(buffer,api.controls(handle),count);
    this.master=0;
    this.target=LOUD;
    this.fade=LOUD/(sampleRate*0.028);
    this.capture=null;
    this.written=0;
    this.port.onmessage=({data})=>{
      switch(data.op){
        case 'state': this.params.set(data.values); break;
        case 'cue': api.cue(handle,data.id,data.bearing,data.distance,data.level);break;
        case 'mute': this.target=data.muted?0:LOUD;break;
        case 'capture':
          this.capture=data;
          this.written=0;
          break;
        case 'cancel':this.capture=null;break;
        case 'end':
          if(this.handle)api.release(this.handle);
          this.handle=0;
          break;
      }
    };
    this.port.postMessage({op:'ready'});
  }
  process(inputs,outputs){
    if(!this.handle)return false;
    const dst=outputs[0], src=inputs[0];
    if(!dst?.[0] || !dst[1])return true;
    const l=src?.[0],r=src?.[1]??l;
    for(let start=0;start<dst[0].length;start+=128){
      const n=Math.min(128,dst[0].length-start);
      if(l){
        for(let i=0;i<n;i++){
          this.input[i*2]=l[start+i];this.input[i*2+1]=r[start+i];
        }
      }else this.input.fill(0);
      this.api.render(this.handle,n);
      for(let i=0;i<n;i++){
        this.master+=Math.min(this.fade,Math.max(-this.fade,this.target-this.master));
        const a=dst[0][start+i]=this.output[i*2]*this.master;
        const b=dst[1][start+i]=this.output[i*2+1]*this.master;
        if(this.capture){
          const job=this.capture;
          job.samples[this.written++]=a;
          job.samples[this.written++]=b;
          if(this.written===job.samples.length){
            this.capture=null;
            this.port.postMessage(job,job.transfer);
          }
        }
      }
    }
    return true;
  }
}
registerProcessor('valley',ValleyProcessor);
