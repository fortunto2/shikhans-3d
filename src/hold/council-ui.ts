import {friends,orders,type Brief,type Friend,type Job,type Order,type Suggestion} from './council.ts';
import {counsel,situation,consult} from './advice.ts';
import {button,escapeLabel,type UI} from './ui.ts';
import type {Camp} from './camp.ts';
import type {Companions} from './companions.ts';

const labels:Record<Order,[string,string]>={
  rest:['Отдыхать','Rest'],auto:['Решай сам','Use judgment'],watch:['В дозор','Stand watch'],
  food:['За ягодами','Forage'],wood:['За хворостом','Get sticks'],fire:['К очагу','Tend fire']
};
const done:Record<Job,[string,string]>={
  food:['Ягоды в сумке','Berries stored'],wood:['Хворост в сумке','Kindling stored'],
  fire:['Огонь разгорается','Fire fed'],watch:['Дух задержан · ударь!','Spirit stunned · strike!'],rest:['Отдых','Rest']
};
const questions:Record<Brief['question'],[string,string]>={
  plan:['Чем поможешь?','Your plan?'],danger:['Чего опасаться?','Any danger?'],lesson:['Научи меня','Teach me']
};

export class CouncilUI{
  who:Friend='ashak';
  question:Brief['question']='plan';
  private answer?:Suggestion;
  private pending?:AbortController;
  private unavailable=false;
  private u:UI;
  private c:Camp;
  private crew:Companions;
  constructor(ui:UI,c:Camp,crew:Companions){this.u=ui;this.c=c;this.crew=crew}
  report(k:Friend,job:Job){return this.u.actor(k)+' · '+this.u.tr(...done[job])}
  close(){
    this.pending?.abort();this.pending=undefined;this.answer=undefined;this.unavailable=false;
  }
  private get brief(){return situation(this.c,this.who,this.u.lang,this.question)}
  async ask(){
    if(this.pending)return;
    const request=this.pending=new AbortController();
    const timer=setTimeout(()=>request.abort(),8500);
    this.answer=undefined;this.unavailable=false;this.draw();
    try{
      const answer=await consult(this.brief,request.signal);
      if(this.pending===request)this.answer=answer;
    }catch{if(this.pending===request)this.unavailable=true}
    finally{
      clearTimeout(timer);
      if(this.pending===request){
        this.pending=undefined;
        if(this.u.panel==='council')this.draw();
      }
    }
  }
  action(id:string){
    if(id==='council'){this.close();this.draw();return true}
    if(this.u.panel!=='council')return false;
    if(id==='consult'){void this.ask();return true}
    this.close();
    for(const k of friends)if(id==='friend-'+k){
      this.who=k;this.question='plan';this.draw();return true;
    }
    for(const q of Object.keys(questions) as Brief['question'][])if(id==='question-'+q){
      this.question=q;this.draw();return true;
    }
    for(const order of orders)if(id==='assign-'+order){
      this.crew.assign(this.who,order);this.draw();return true;
    }
    return false;
  }
  draw(){
    const u=this.u,c=this.c,f=u.tr,member=c.crew[this.who];
    const selected=(active:boolean)=>active?'primary':'';
    const part=(order:Order)=>order==='auto'&&this.who==='aysylu'?f('Решай сама','Use judgment'):f(...labels[order]);
    const local=counsel(this.brief),opinion=this.answer??local;
    const jobs=orders.map(j=>button('assign-'+j,part(j)+(opinion.job===j?' ✦':''),selected(j===member.order),
      'aria-pressed="'+(j===member.order)+'"')).join('');
    const advice=this.pending?f('Думает…','Thinking…'):this.answer?'OpenAI':this.unavailable?
      f('OpenAI недоступен · местный совет','OpenAI unavailable · local advice'):f('Местный совет','Local advice');
    u.sheet('council',f('У костра','Camp council'),
      '<section class="kin">'+friends.map(k=>button('friend-'+k,'<b>'+escapeLabel(u.actor(k))+'</b><span>'+
        (c.crew[k].order==='auto'?f('По обстановке','As needed'):f(...labels[c.crew[k].order]))+
        ' · '+c.crew[k].energy+'/5</span>',selected(k===this.who),'aria-pressed="'+(k===this.who)+'"')).join('')+'</section>'+
      '<div class="asks">'+(Object.keys(questions) as Brief['question'][]).map(q=>button('question-'+q,f(...questions[q]),selected(q===this.question))).join('')+'</div>'+
      '<blockquote>'+escapeLabel(opinion.line)+'<small>'+advice+'</small></blockquote>'+
      '<div class="tip">'+f('Поручение · ✦ совет','Orders · ✦ suggested')+' · '+f('Выполнено','Completed')+' '+member.completed+'</div>'+
      '<div class="duties">'+jobs+'</div>'+
      '<p class="tip">'+f('Каждое дело стоит одну силу. На рассвете все пять возвращаются. Дозор задерживает духа. Следующий удар за тобой.','One task costs one point. All five return at dawn. A guard stuns the spirit. You must strike next.')+'</p>'+
      button('close',f('За дело','Return'),'primary')+
      button('consult',f('Спросить через OpenAI','Ask via OpenAI'),'',this.pending?'disabled':'')+
      '<p class="tip">'+f('По этой кнопке в OpenAI уйдут только роль, вопрос из списка, язык и состояние стоянки. Имена и сохранения останутся здесь.','Only this button shares the role, chosen question, language and camp conditions with OpenAI. Names and saves stay here.')+'</p>');
  }
}
