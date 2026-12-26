// Optional block measurement separates CPU updates from the renderer.
// Keep a peak too so a slow cell crossing isn't hidden by the mean.
export function sample(){
  let count=0, ms=0, peak=0;
  const samples:number[]=[];
  return (start:number)=>{
    if(count>=176)return;
    const elapsed=performance.now()-start;
    ms+=elapsed;
    peak=Math.max(peak,elapsed);
    samples.push(elapsed);
    if(++count===176){
      const p95=samples.sort((a,b)=>a-b)[167];
      console.warn('Animal update over 176 frames, mean '+(ms/count).toFixed(3)+' ms, p95 '+p95.toFixed(3)+' ms, max '+peak.toFixed(3)+' ms');
    }
    if(count===176)samples.length=0;
  };
}
