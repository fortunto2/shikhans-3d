import index from './generated/voices.json' with {type:'json'};
import type {Person} from './people/pose.ts';
import type {Lang} from './story.ts';

const clips:Record<string,string>=index;
const hasClips=Object.keys(clips).length>0;
const setting='toratau.voice';
function localVoices(lang:Lang){
  try{return window.speechSynthesis.getVoices().filter(v=>v.localService&&v.lang.split(/[-_]/)[0]===lang)}
  catch{return []}
}
export class Dialogue {
  on=true;
  private audio?:HTMLAudioElement;
  private line?:SpeechSynthesisUtterance;
  private active=false;
  private mouth?:Person;
  private words='';
  private elapsed=0;
  // Approximate jaw articulation from the caption. Recorded lines use the clip's
  // actual time base. There are no vendor-specific phoneme timestamps here.
  tick(dt:number){
    this.elapsed+=dt;
    if(!this.mouth)return;
    let p=this.elapsed*12;
    if(this.active&&this.audio&&!this.line&&Number.isFinite(this.audio.duration)&&this.audio.duration>0)
      p=this.audio.currentTime/this.audio.duration*this.words.length;
    const aperture=(i:number)=>{
      const c=this.words[i];
      return !c||/[\s.,!?бпмmpb]/iu.test(c)?0:/[аоэяёаao]/iu.test(c)?.94:/[иыуеюэйueiy]/iu.test(c)?.62:.23;
    };
    const i=Math.floor(p),k=p-i;
    this.mouth.jaw+=(aperture(i)*(1-k)+aperture(i+1)*k-this.mouth.jaw)*Math.min(1,dt*21);
    if(p>this.words.length+.25){this.mouth.jaw=0;this.mouth=undefined}
  }
  constructor(){
    // The teller panel stays open when the valley sleeps: a recorded voice waits with the tab.
    // A device voice is left alone, it cannot go on from the same place.
    let held=false;
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){
        held=this.active && !!this.audio && !this.audio.paused;
        if(held)this.audio!.pause();
      }else if(held){
        held=false;
        const a=this.audio, fail=a?.onerror;
        if(this.active && !this.line && a && fail)void a.play().catch(()=>{
          if(!document.hidden && a.onerror===fail && a.paused)fail.call(a,new Event('error'));
        });
      }
    });
    try{const stored=localStorage.getItem(setting);if(stored!==null)this.on=stored==='1'}catch{/* private browser */}
    localVoices('ru'); // prompts the browser to discover installed voices, if any
  }
  flip(){
    this.stop();this.on=!this.on;
    try{localStorage.setItem(setting,this.on?'1':'0')}catch{/* ephemeral */}
  }
  label(lang:Lang,sound:boolean){
    const ru=lang==='ru';
    if(!this.on)return ru?'Реплики выкл.':'Voices off';
    if(!sound)return ru?'Реплики · включи звук':'Voices · enable sound';
    if(ru&&hasClips)return 'Реплики · ElevenLabs';
    return localVoices(lang).length?(ru?'Реплики · голос устройства':'Voices · on device'):(ru?'Нет местного голоса · титры':'No device voice · captions');
  }
  stop(){
    if(this.mouth)this.mouth.jaw=0;this.mouth=undefined;
    if(this.audio){this.audio.onended=this.audio.onerror=null;this.audio.pause()}
    if(this.line)window.speechSynthesis.cancel();
    this.line=undefined;this.active=false;
  }
  get playing(){return this.active}
  // Give a slow clip time to finish, but a stalled network must not stop play.
  get finishing(){
    const a=this.audio;
    return !!a&&this.active&&!this.line&&!a.ended&&this.elapsed<(Number.isFinite(a.duration)?a.duration:0)+3;
  }
  speak(who:string,words:string,lang:Lang,sound:boolean,person?:Person){
    this.stop();
    this.mouth=person;this.words=words;this.elapsed=0;
    if(!this.on||!sound||who==='ui'||!words||document.hidden)return;
    const file=lang==='ru'&&clips[who+'|'+words];
    if(file&&typeof Audio!=='undefined'){
      const a=this.audio??=new Audio();
      // Vite keeps these assets in the chapter chunk, outside the walk's public file list.
      a.src=new URL(`./generated/voice/${file}`,import.meta.url).href;this.active=true;
      const done=()=>{this.active=false;a.onended=a.onerror=null};
      const fallback=()=>{
        if(a.onended!==done || (document.hidden && a.paused))return; // paused or a subsequent line has already started
        done();
        if(this.on&&!document.hidden)this.device(who,words,lang);
      };
      a.onended=done;a.onerror=fallback;
      void a.play().catch(fallback);
      return;
    }
    this.device(who,words,lang);
  }
  private device(who:string,words:string,lang:Lang){
    const installed=localVoices(lang);
    if(!installed.length||typeof SpeechSynthesisUtterance==='undefined')return;
    const part=new SpeechSynthesisUtterance(words);
    const deep=['ashak','arslan','elder','timer','buran','herder'].includes(who);
    // Web Speech exposes names, but no gender. Prefer a known local voice if present.
    const male=deep&&installed.find(v=>/^(?:Microsoft )?(?:Yuri|Dmitry|Pavel|Maxim|Юрий|Дмитрий|Павел|Максим)(?: |$)/i.test(v.name));
    part.voice=male||installed[deep&&installed.length>1?1:0];
    part.lang=part.voice.lang;part.pitch=deep?.85:1;part.rate=who==='elder'?.88:1;
    part.onend=part.onerror=()=>{if(part===this.line){this.active=false;this.line=undefined}};
    this.line=part;this.active=true;
    try{window.speechSynthesis.speak(part)}catch{this.line=undefined;this.active=false}
  }
}
