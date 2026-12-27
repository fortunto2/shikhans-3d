// node tools/windstep.ts film flow ...   (ImageMagick, helper's 1200x888 time strips)
// Track a textured neighbourhood backwards and forwards from the SAME
// sample. Reject occlusions and repeated straw matches. A turning point
// sends both matches to the same side. Avoid counting subpixel TAA jitter.
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const W = 1200, samples = 48;
function quantile(values: number[], q: number) {
  return values.sort((a,b) => a-b)[Math.floor(q*values.length)] ?? 0;
}

function match(a: Buffer, b: Buffer, x: number, limit: number) {
  const r = 10, n = r*2+1;
  let sx = 0, xx = 0;
  for (let i=x-r;i<=x+r;i++) { sx += a[i]; xx += a[i]*a[i]; }
  const vx = xx-sx*sx/n;
  if (vx < 64*n) return NaN;
  let best = -1, shift = 0;
  const scores: number[] = [];
  for (let d=-limit;d<=limit;d++) {
    if (x+d-r<0 || x+d+r>=b.length) { scores.push(-1); continue; }
    let sy=0, yy=0, xy=0;
    for (let i=x-r;i<=x+r;i++) {
      const y = b[i+d];
      sy+=y; yy+=y*y; xy+=a[i]*y;
    }
    const score = (xy-sx*sy/n) / Math.sqrt(vx*Math.max(1,yy-sy*sy/n));
    scores.push(score);
    if (score>best) { best=score; shift=d; }
  }
  if (best<.78 || Math.abs(shift)===limit) return NaN;
  for (let i=0;i<scores.length;i++)
    if (Math.abs(i-limit-shift)>2 && scores[i]>best-.055) return NaN;
  return shift;
}

function readStrip(name: string, view: string) {
  const img = execFileSync('magick', ['_look/'+name+'_'+view+'_time.jpg','-colorspace','Gray','-depth','8','gray:-'], {maxBuffer: 2e6});
  if (img.length !== W*888) throw Error('Expected 3 x (48*6+8) rows');
  return img;
}

function measure(name: string, view: string) {
  const img = readStrip(name,view);
  let turns=0, moving=0, valid=0;
  const changes = Array(samples).fill(0), count = Array(samples).fill(0);
  const amplitudes = [2,1,0].map(row => {
    const line = (t:number) => {
      const offset = W*(row*296+t*6+3);
      return img.subarray(offset,offset+W);
    };
    const amp:number[] = [];
    for (let t=1;t<samples-1;t++) for(let x=40;x<W-40;x+=8) {
      const left=match(line(t),line(t-1),x,12), right=match(line(t),line(t+1),x,12);
      if (Number.isFinite(left+right)) {
        valid++; count[t]++;
        if (left*right!==0) moving++;
        if (left*right>0) { turns++; changes[t]++; }
      }
      if (t+4<samples) {
        const dist=match(line(t),line(t+4),x,28);
        if (Number.isFinite(dist) && Math.abs(dist+match(line(t+4),line(t),x+dist,28))<=1)
          amp.push(Math.abs(dist));
      }
    }
    return quantile(amp,.9);
  });
  const spikes=changes.slice(1,-1).map((x,i)=>x/Math.max(1,count[i+1]));
  const pct=(n:number)=>+(n*100).toFixed(2);
  if (!valid) throw Error('No texture matches in '+name+' '+view);
  return {
    flip:pct(turns/valid), activeFlip:moving ? pct(turns/moving) : null,
    peak:pct(Math.max(...spikes)), active:pct(moving/valid), amplitudes, valid, moving,
  };
}
// First argument is the reference. Inactive or missing traces cannot pass
// as smoother motion. The all-match percentage also counts stationary roots.
const names = process.argv.slice(2);
if (!names.length) throw Error('Usage: node tools/windstep.ts film flow ...');
for (const view of ['meadow','near','crown']) {
  let reference: number|null = null;
  for (const name of names) {
    if (!existsSync('_look/'+name+'_'+view+'_time.jpg')) continue;
    const stats=measure(name,view), rate=stats.activeFlip;
    const verdict = rate === null ? 'still' : stats.moving < 100 ? 'insufficient'
      : name === names[0] ? 'reference' : reference === null ? 'unrated'
      : rate <= reference ? 'pass' : 'fail';
    if (name === names[0] && stats.moving >= 100) reference = rate;
    console.log(name,view,verdict,JSON.stringify(stats));
  }
}


// At the measured speed, how long does the longest bright crest last?
// Remove stationary colour and require at least two 8-bit luma levels
// above each column's mean, continuously. This is a visibility heuristic.
function crest(lines: number[][], px: number, speed: number) {
  const mean = lines[0].map((_,x)=>lines.reduce((total,l)=>total+l[x],0)/lines.length);
  const step = speed*px*.1;
  let longest=0, gain=0;
  for (let start=Math.min(0,-step*samples); start<mean.length+Math.max(0,-step*samples); start+=4) {
    let run=0, light=0;
    for(let t=0;t<samples;t++) {
      const x = Math.round(start+step*t);
      const delta=lines[t][x]-mean[x];
      if (delta>=2) { run++; light+=delta; }
      else { run=0; light=0; }
      if (run>longest) {longest=run; gain=light/run;}
    }
  }
  return {seconds:Math.max(0,longest-1)/10, luma:+gain.toFixed(1)};
}

// Overhead view open:-1441,624,10,157,-89 reduces terrain error.
// Side-on view cross:-1450,620,5,157,-12. Camera right nearly
// coincides with wind. Flat meadow at tip height .6 m, vertical FOV 70.
// Compare local luma *changes* to suppress stationary patches. Scan both
// directions; a weak or inconsistent peak means no reliable visible front.
function slope(name: string, view: string, height: number) {
  const over = view !== 'cross';
  const img = readStrip(name,view);
  for (let row=0;row<3;row++) {
    const focal=400/Math.tan(35*Math.PI/180), pitch=(over?89:12)*Math.PI/180;
    const px=(focal*Math.sin(pitch)+(40+120*row)*Math.cos(pitch))/(height-.6);
    const width=Math.round(px*.65);
    const lines = Array.from({length:samples},(_,t)=>{
      const j = W*(row*296+t*6+3), sum=[0];
      for(let x=0;x<W;x++) sum.push(sum[x]+img[j+x]);
      return Array.from({length:W-width},(_,x)=>(sum[x+width]-sum[x])/width);
    });
    const diff=lines.slice(6).map((a,i)=>a.map((v,x)=>v-lines[i][x]));
    for(const a of diff) {
      const mean=a.reduce((x,y)=>x+y)/a.length;
      for(let i=0;i<a.length;i++) a[i]-=mean;
    }
    const score=(speed:number)=>{
      let ab=0, aa=0, bb=0;
      for(const lag of [5,8,11,14]) {
        const shift=Math.round(px*speed*lag*.1);
        for(let t=0;t<diff.length-lag;t++) for(let x=Math.max(0,-shift);x<W-width-Math.max(0,shift);x+=6){
          const a=diff[t][x], b=diff[t+lag][x+shift];
          aa+=a*a; bb+=b*b; ab+=a*b;
        }
      }
      return ab/Math.sqrt(aa*bb);
    };
    const peaks=Array.from({length:161},(_,i)=>i/10-8).map(v=>({v:+v.toFixed(1),r:+score(v).toFixed(3)})).sort((a,b)=>b.r-a.r);
    console.log(name, view, row, 'px/m',px.toFixed(1),'best',peaks[0],crest(lines,px,peaks[0].v), 'reverse',peaks.find(p=>p.v<0));
  }
}

for (const name of process.argv.slice(2)) {
  for (const [view, height] of Object.entries({cross:5, open:10}))
    if (existsSync('_look/'+name+'_'+view+'_time.jpg')) slope(name,view,height);
}
