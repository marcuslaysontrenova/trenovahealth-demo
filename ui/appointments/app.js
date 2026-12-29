/* TrenovaHealth appointments app (ADR-0004 D4, D4a, D4b; TH-D8-L3b): the screens of a `secretary` account.
   - Scope `doctors` (a doctor's secretary): its assigned doctors and clinics only.
   - Scope `hospital` (the appointments desk): every doctor and clinic of its hospital.
   - A `doctor` account (§19; ADR-0004 D4, DA-307, TH-D8-L3c): their own patients and their own times only, read through
     the existing doctor routes (GET /bookings, GET /doctor/schedule); they record attendance and never confirm or cancel.
   The server decides every route by role and scope (contract §2.6, §14, §19); this page only draws what it is sent.
   Directive #11 (privacy), on top of the server's allow-lists:
   - a booking is drawn with the patient's name only when the server sends one, and the contact number ONLY for scope
     `doctors` (patientLines below is the one place either is drawn): a hospital-wide desk never shows a number, even if
     one were ever sent;
   - what a patient is seen for (the booking's specialty, or any reason or condition field) is drawn in ONE place,
     doctorCard(), which only the treating doctor's own view uses (isDoctor()): the treating doctor is allowed (§19).
     A desk or secretary card never draws it, and nothing clinical is drawn from a queue number. A roster doctor's
     specialty appears in doctorLabel() (GET /staff/scope), never next to a patient.
   Standalone on purpose: it copies the few helpers it needs instead of loading app/ui/, so the patient app (TH-D8-L2)
   can change its shared modules without moving these screens. No libraries. */
'use strict';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x};
const data=x=>{x.setAttribute('data-no-translate','');return x};   // §21: API data (names, places) is never translated
// One line of mixed text: a string is interface text (translated as its own piece, §21), D(x) is data (never translated).
const D=x=>data(el('span',String(x)));
function line(tag,cls,...parts){const x=el(tag,null,cls);for(const p of parts)x.append(typeof p==='string'?document.createTextNode(p):p);return x}
const plural=(n,one,many)=>n+' '+(n===1?one:many);
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const WEEKDAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];   // ISO weekday n is WEEKDAYS[n-1]
// Manila time (UTC+8, no daylight saving), built by hand so every browser prints the same thing (DA-55).
const manilaDay=(plus=0)=>new Date(Date.now()+8*3600e3+plus*86400e3).toISOString().slice(0,10);
const isoDay=iso=>new Date(Date.parse(iso)+8*3600e3).toISOString().slice(0,10);
const manilaInput=iso=>iso?new Date(Date.parse(iso)+8*3600e3).toISOString().slice(0,16):'';
function dayHeading(d){   // "Today" / "Tomorrow" are interface words; the date itself is data
  const t=new Date(d+'T00:00:00Z'),base=WD[t.getUTCDay()]+' '+t.getUTCDate()+' '+MO[t.getUTCMonth()];
  const rel=d===manilaDay()?'Today':d===manilaDay(1)?'Tomorrow':null;
  return rel?line('h3','day-h',rel,', ',D(base)):line('h3','day-h',D(base));
}
function dayLabel(d){const t=new Date(d+'T00:00:00Z');const base=WD[t.getUTCDay()]+' '+t.getUTCDate()+' '+MO[t.getUTCMonth()];
  return d===manilaDay()?'Today, '+base:d===manilaDay(1)?'Tomorrow, '+base:base}
function when(epoch){const t=new Date((epoch+8*3600)*1000),p=n=>String(n).padStart(2,'0');
  return WD[t.getUTCDay()]+' '+p(t.getUTCDate())+' '+MO[t.getUTCMonth()]+' '+p(t.getUTCHours())+':'+p(t.getUTCMinutes())}

/* ---- Session, identity and requests ---- */
const S={session:null,scope:null,gen:0,tab:'bookings',authMode:'local',personas:true,clinic:null,day:null,doctor:'',
  queueSeq:0,queueBusy:false,inFlight:0,edit:null};
const PERSONA_NAMES={'desk-north':'North appointments desk','desk-central':'Central appointments desk','secretary-north':"North doctor's secretary",'doctor-north':'North doctor (Dr. Demo A)'};
// The two kinds of account this app serves. THE doctor check: what a patient is seen for is drawn only when it is true.
const isDoctor=()=>!!S.session&&S.session.role==='doctor';
// THE contact rule: the number is drawn for the treating doctor and a doctor's secretary, never a hospital-wide desk.
const contactAllowed=()=>isDoctor()||!!S.scope&&S.scope.scope==='doctors';
const ctxNow=()=>({gen:S.gen,persona:S.session&&S.session.persona});
const current=ctx=>ctx.gen===S.gen&&!!S.session&&S.session.persona===ctx.persona;
class SignedOut extends Error{}
async function call(path,method='GET',body,expect){
  // The HttpOnly cookie is the identity. X-Session-Persona is this tab's expectation: if another tab signed in as
  // someone else, the server refuses (§2.4) instead of acting as them.
  // ADR-0004 D7 (TH-D8-L5): this app's own session (cookie th_session_appointments); the server admits secretaries only.
  const headers={'Content-Type':'application/json','X-TH-App':'appointments',...(expect?{'X-Session-Persona':expect}:{})};
  const r=await fetch(path,{method,credentials:'same-origin',headers,...(body?{body:JSON.stringify(body)}:{})});
  let v={};try{v=await r.json()}catch(e){}
  return {status:r.status,ok:r.ok,v};
}
async function req(ctx,path,method='GET',body){
  const {status,ok,v}=await call(path,method,body,ctx.persona);
  if(status===401){if(current(ctx))signedOut('Signed out — sign in again.');throw new SignedOut('Signed out — sign in again.')}
  if(!ok){const parts=refusal(v.detail);throw Object.assign(Error(parts.map(p=>typeof p==='string'?p:p.textContent).join('')),{status,parts})}
  return v;
}
// QA-1 (contract §6, §9.6): a 422 from request validation arrives as a list. Each entry is shown with the screen's own
// name for the field and the server's reason (data, never translated). Nothing on the page is marked, so the words never
// say "highlighted".
const FIELD={slot_id:'Time id',physician_id:'Doctor',starts_at:'Starts (Manila)',fee_php:'Fee (₱, optional)',weekdays:'Clinic days',
  start:'Starts (Manila)',end:'Ends (same day)',slot_minutes:'Minutes per patient',capacity:'Numbers per day',walk_in_reserve:'Kept for walk-ins',
  opens_at:'Numbers open the day before at',requirements:'What to bring (shown to patients)',date:'Date (Manila)',reason_code:'Reason (the patient sees it)',
  from:'Next N days (today included, up to 28)',to:'Next N days (today included, up to 28)',current:'Temporary password',new:'New password'};
function refusal(detail){
  if(typeof detail==='string')return [detail];
  const list=Array.isArray(detail)?detail.filter(d=>d&&typeof d.msg==='string'):[];
  if(!list.length)return ['The server refused this request. Nothing was changed.'];
  const parts=['Refused.'];
  for(const d of list.slice(0,3)){
    const k=(Array.isArray(d.loc)?d.loc:[]).filter(x=>typeof x==='string'&&Object.prototype.hasOwnProperty.call(FIELD,x)).pop();
    parts.push(' ',k?FIELD[k]:'A value',': ',D(d.msg),'.');
  }
  return parts;
}
let msgSeq=0;
function message(t,err=false){msgSeq++;if(Array.isArray(t))$('msg').replaceChildren(...t);else $('msg').textContent=t;$('msg').className=err?'err':''}
function action(ctx,text,fn,disabled=false,label){
  const b=el('button',text);b.type='button';b.disabled=disabled;if(label)b.setAttribute('aria-label',label);
  b.onclick=async()=>{
    if(!current(ctx)||b.disabled)return;
    b.disabled=true;S.inFlight++;
    try{const done=await fn();if(current(ctx)){await show(S.tab);message(typeof done==='string'?done:'Updated.');if(!b.isConnected)$('msg').focus()}}
    catch(e){if(current(ctx)&&!(e instanceof SignedOut)){message(e.parts||e.message,true);b.disabled=false}}
    finally{S.inFlight--}
  };
  return b;
}
function field(text,input){const l=el('label',text);l.append(input);return l}
function input(type,value='',attrs={}){const i=el('input');i.type=type;i.value=value;for(const k in attrs)i.setAttribute(k,attrs[k]);return i}
function select(options,value){const s=el('select');for(const [v,t] of options){const o=el('option',t);o.value=v;s.append(o)}
  s.value=value??(options[0]?options[0][0]:'');return s}
const dataSelect=s=>{for(const o of Array.from(s.children))data(o);return s};

function screen(name){   // exactly one of: signin, password, workspace
  $('signin').hidden=name!=='signin';$('password').hidden=name!=='password';
  $('who-bar').hidden=name==='signin';$('tabs').hidden=name!=='workspace';
  for(const t of ['bookings','schedule','queue'])$(t+'-section').hidden=name!=='workspace'||S.tab!==t;
}
function clearWorkspace(){   // directive #11: nothing of the previous identity outlives a sign-in change
  for(const id of ['bookings','bookings-filter','bookings-sub','schedule-form','schedule','verify-week','templates','generate','cancel-day','reminders','queue-desk','queue-numbers','queue-updated'])$(id).replaceChildren();
  S.scope=null;S.clinic=null;S.day=null;S.doctor='';S.edit=null;
}
function signedOut(text){++S.gen;S.session=null;clearWorkspace();showSignIn();message(text,true)}
function showSignIn(){
  screen('signin');$('persona-form').hidden=!S.personas;$('passcode-wrap').hidden=S.authMode!=='hosted';
}
function whoLine(v){
  // QA-8: a demo persona is a shared demo sign-in, never "your account"; a hospital-made account shows its own name.
  const name=v.name||PERSONA_NAMES[v.persona],demo=!v.account;
  const kind=v.scope==='hospital'?'Appointments desk, whole hospital':v.scope==='doctors'?"Doctor's secretary":v.role==='doctor'?'Doctor':cap(v.role);
  const who=name?D(name):demo?'a demo sign-in account':'a hospital account';
  return ['Signed in as',' ',who,'. ',kind,v.tenant?' · ':'',v.tenant?D(v.tenant):'',...(name&&demo?[' · ','Demo sign-in account']:[])];
}
async function adopt(v){
  // D7 (TH-D8-L5, per-app sessions): the server signs in only `secretary` and `doctor` here (403 otherwise) and gives another
  // role's session nothing (401), so no other role reaches this line. Fail closed anyway: nothing of this app loads for it.
  if(v.role!=='secretary'&&v.role!=='doctor'){signedOut('Sign-in failed.');return}
  ++S.gen;S.session=v;clearWorkspace();S.tab='bookings';   // every sign-in starts on the bookings list
  $('who').replaceChildren(...whoLine(v));
  if(v.must_change_password){screen('password');$('pw-current').focus();return}
  screen('workspace');await show(S.tab);
}
// Codex P2 on #158: session changes run one at a time and only the latest one asked for is sent, exactly as the shared
// core's startSignIn()/signOut() do (app/ui/core.js; this app is standalone, so it keeps its own copy of that lifecycle).
// A late answer to an earlier choice is dropped, and because the earlier request finished before the later one was sent,
// its Set-Cookie can never replace the later session: a generation check alone could not prevent that.
let signinSeq=0,signinChain=Promise.resolve();
function signIn(body){
  const seq=++signinSeq;
  ++S.gen;S.session=null;clearWorkspace();message('Signing in…');
  for(const id of ['passcode','acct-password'])$(id).value='';
  signinChain=signinChain.then(async()=>{
    if(seq!==signinSeq)return;   // replaced by a later choice before it was sent: never sent
    const {ok,v}=await call('/session','POST',body);
    if(seq!==signinSeq)return;   // superseded while in flight: the later choice is sent next and its cookie wins
    if(!ok){signedOut(typeof v.detail==='string'?v.detail:'Sign-in failed.');return}
    $('acct-login').value='';message('');
    adopt(v);   // not awaited: a slow load for one sign-in must never hold up the next
  }).catch(()=>{if(seq===signinSeq)signedOut('Sign-in failed. Check the connection and try again.')});
  return signinChain;
}
function signOut(){
  // Same ordered lifecycle: the workspace is gone at once, and a later sign-in waits for this DELETE, so a slow
  // sign-out can never clear the session chosen after it.
  const seq=++signinSeq;
  ++S.gen;S.session=null;clearWorkspace();showSignIn();message('Signing out…');
  signinChain=signinChain.then(async()=>{
    const {ok}=await call('/session','DELETE').catch(()=>({ok:false}));
    if(seq!==signinSeq)return;
    message(ok?'Signed out.':'Sign-out could not be confirmed by the server; sign in again to continue.',!ok);
  });
  return signinChain;
}

/* ---- Tabs ---- */
const LOADERS={bookings:loadBookings,schedule:loadSchedule,queue:loadQueue};
async function show(tab){
  S.tab=tab;
  for(const t of Object.keys(LOADERS)){const b=$('tab-'+t);if(t===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
  if(isDoctor()&&tab==='queue')tab=S.tab='bookings';   // a doctor has no OPD desk
  screen('workspace');
  $('tab-queue').hidden=isDoctor();
  $('tab-bookings').textContent=isDoctor()?'My patients':'Bookings';$('tab-schedule').textContent=isDoctor()?'My times':'Schedule';
  const ctx=ctxNow();
  try{
    // Which doctors and clinics a secretary works on. A doctor has no scope: the server limits them to themselves.
    if(!S.scope&&!isDoctor())S.scope=await req(ctx,'/staff/scope');
    if(current(ctx))await LOADERS[tab](ctx);
  }catch(e){if(current(ctx)&&!(e instanceof SignedOut))message(e.message,true)}
}
const doctorsInScope=(activeOnly=true)=>(S.scope?S.scope.doctors:[]).filter(d=>!activeOnly||d.active);
const doctorLabel=d=>d.name+' — '+d.specialty;   // roster data only; never drawn next to a patient
const doctorOptions=(activeOnly=true)=>doctorsInScope(activeOnly).map(d=>[d.id,doctorLabel(d)]);

/* ---- Bookings (§4, §6a, §4a, §14) ---- */
const LIVE=['held','requested','confirmed'];
const DESK_STATE={held:'Patient is still booking (2-minute hold)',requested:'Request — confirm or decline before the deadline',
  confirmed:'Confirmed',canceled:'Cancelled — the time was released',expired:'Not booked — the hold ran out',
  unanswered:'Not answered in time — the time was released',rescheduled:'Moved to another time by the patient'};
const VISIT={arrived:'Arrived — checked in at the desk',seen:'Seen by the doctor',no_show:'Did not attend'};
const VISIT_NEXT={'':['arrived','seen','no_show'],arrived:['seen'],no_show:['arrived','seen'],seen:[]};
const VISIT_BUTTON={arrived:'Arrived',seen:'Seen',no_show:'No-show'};
const VISIT_ENDED=['seen','no_show'];   // a visit with one of these is history; `arrived` is not
const CANCEL_WORDS={doctor_unavailable:'the doctor is not available',clinic_closed:'the clinic is closed',hospital_emergency:'a hospital emergency',holiday:'a holiday',other:'a hospital scheduling change'};
// THE place a patient is drawn. Name: whenever the server sent one (it decides which states). Number: scope `doctors` only.
function patientLines(b){
  if(!b.patient_name)return [];
  const out=[line('p','patient','Patient:',' ',D(b.patient_name))];
  if(contactAllowed())out.push(line('p',null,'Mobile:',' ',b.patient_contact?D(b.patient_contact):'No number on file'));
  return out;
}
function visitActions(ctx,b){
  const start=b.starts_at==null?null:Date.parse(b.starts_at)/1000,now=Date.now()/1000;
  if(start==null||now<start-2*3600)return [];   // the window opens 2 hours before the appointment (§4a)
  return VISIT_NEXT[b.attendance||''].filter(a=>a!=='no_show'||now>=start).map(a=>action(ctx,VISIT_BUTTON[a],async()=>{
    await req(ctx,'/bookings/'+b.id+'/attendance','POST',{status:a});return 'Recorded: '+VISIT[a].toLowerCase()+'.'},false,'Record booking '+b.id.slice(0,8)+' as '+VISIT_BUTTON[a].toLowerCase()));
}
function bookingCard(ctx,b){
  const row=el('article',null,'item booking '+b.state),left=el('div');
  left.append(b.physician?data(el('h3',b.physician)):el('h3','Doctor not listed'),b.time_label?data(el('p',b.time_label)):el('p','Time not published'));
  const cls=b.state==='held'||b.state==='requested'?'state-held':b.state==='confirmed'?'state-confirmed':'state-ended';
  const st=b.state==='canceled'&&b.hospital_cancel_reason?line('p',cls,'Cancelled by the hospital:',' ',cap(CANCEL_WORDS[b.hospital_cancel_reason]||CANCEL_WORDS.other))
    :el('p',DESK_STATE[b.state]||b.state,cls);
  left.append(st,...patientLines(b));
  if(b.attendance)left.append(el('p',VISIT[b.attendance]||b.attendance,b.attendance==='no_show'?'state-ended':'state-confirmed'));
  if(b.state==='requested'&&typeof b.expires==='number')left.append(line('p',null,'Answer by:',' ',D(when(b.expires))));
  left.append(line('p','ref','Reference',' ',D(b.id.slice(0,8)),' · ','Time id',' ',D(b.slot_id)));
  const ops=el('div',null,'ops'),ref=b.id.slice(0,8);
  if(b.state==='requested')ops.append(action(ctx,'Confirm',async()=>{await req(ctx,'/bookings/'+b.id+'/confirm','POST');return 'Booking confirmed. The patient now sees it as confirmed.'},false,'Confirm booking '+ref),
    action(ctx,'Decline',async()=>{await req(ctx,'/bookings/'+b.id+'/cancel','POST');return 'Request declined. The time is open again.'},false,'Decline booking '+ref));
  if(b.state==='confirmed'){
    ops.append(...visitActions(ctx,b));
    if(!b.attendance)ops.append(action(ctx,'Cancel',async()=>{await req(ctx,'/bookings/'+b.id+'/cancel','POST');return 'Booking cancelled. The time is open again.'},false,'Cancel booking '+ref));
  }
  row.append(left,ops);return row;
}
// §19 (TH-D8-L3c): the treating doctor's card, used only by the doctor's own view. The one place what a patient is seen for
// is drawn: the booking's specialty (the clinical category the server sends the treating doctor only). The doctor records
// attendance; the desk confirms and cancels (the server refuses those to a doctor).
const DOCTOR_STATE={held:'Patient is still booking (2-minute hold)',requested:'Requested — your desk confirms or declines it'};
function doctorCard(ctx,b){
  const row=el('article',null,'item booking '+b.state),left=el('div');
  left.append(b.time_label?data(el('h3',b.time_label)):el('h3','Time not published'));
  const cls=b.state==='held'||b.state==='requested'?'state-held':b.state==='confirmed'?'state-confirmed':'state-ended';
  left.append(el('p',DOCTOR_STATE[b.state]||DESK_STATE[b.state]||b.state,cls),...patientLines(b));
  if(b.patient_name&&b.specialty)left.append(line('p',null,'Seen for:',' ',D(b.specialty)));
  if(b.attendance)left.append(el('p',VISIT[b.attendance]||b.attendance,b.attendance==='no_show'?'state-ended':'state-confirmed'));
  left.append(line('p','ref','Reference',' ',D(b.id.slice(0,8)),' · ','Time id',' ',D(b.slot_id)));
  const ops=el('div',null,'ops');
  if(b.state==='confirmed')ops.append(...visitActions(ctx,b));
  row.append(left,ops);return row;
}
const bySoonest=(a,b)=>(a.starts_at==null)-(b.starts_at==null)||String(a.starts_at).localeCompare(String(b.starts_at))||a.id.localeCompare(b.id);
function renderBookings(ctx,rows){
  const box=$('bookings');box.replaceChildren();
  const card=isDoctor()?doctorCard:bookingCard;   // THE only place doctorCard is chosen
  const names=[...new Set(rows.map(b=>b.physician).filter(Boolean))].sort();
  const pick=dataSelect(select([['','All doctors'],...names.map(n=>[n,n])],names.includes(S.doctor)?S.doctor:''));
  pick.onchange=()=>{S.doctor=pick.value;renderBookings(ctx,rows)};
  $('bookings-filter').replaceChildren(...(isDoctor()?[]:[field('Doctor',pick)]));
  const mine=rows.filter(b=>!S.doctor||b.physician===S.doctor);
  // QA-3 (§4a): an Arrived patient is in the waiting room, still the desk's work until Seen or No-show ends the visit.
  const live=mine.filter(b=>LIVE.includes(b.state)&&!VISIT_ENDED.includes(b.attendance)).sort(bySoonest),done=mine.filter(b=>!live.includes(b));
  if(!live.length)box.append(el('p',isDoctor()?'No upcoming bookings with you.':S.scope.scope==='doctors'?'No upcoming bookings for your doctors.':'No upcoming bookings.'));
  let lastDay=null;   // the day list: upcoming bookings under one heading per Manila day
  for(const b of live){
    const d=b.starts_at?isoDay(b.starts_at):'';
    if(d!==lastDay){lastDay=d;box.append(d?dayHeading(d):el('h3','Time not published','day-h'))}
    box.append(card(ctx,b));
  }
  if(done.length){const det=el('details');det.append(line('summary',null,'Earlier and ended bookings',' (',D(done.length),')'),...done.map(b=>card(ctx,b)));box.append(det)}
}
async function loadBookings(ctx){
  $('bookings-sub').textContent=isDoctor()
    ?'Your own patients. You see each patient\'s name, mobile number and what they booked to see you for, on requests and confirmed visits. Each view is logged.'
    :S.scope.scope==='doctors'
    ?'Your doctors\' bookings. You see the patient\'s name and mobile number on requests and confirmed visits, to call and confirm. Each view is logged.'
    :'All of this hospital\'s bookings. You see the patient\'s name on confirmed visits only, to check them in; never their number. Each view is logged.';
  $('bookings').replaceChildren(el('p','Loading bookings…'));
  try{const rows=await req(ctx,'/bookings');if(current(ctx))renderBookings(ctx,rows)}
  catch(e){if(current(ctx)&&!(e instanceof SignedOut))$('bookings').replaceChildren(el('p','The bookings could not be loaded.'))}
}

/* ---- Schedule (§9): times, templates, generate, verify the week, cancel a doctor's day, reminders (§12.9) ---- */
const SKIP_WORDS={existing:'already published',overlap:'overlap a published time',past:'already started',cancelled_day:'on a cancelled day',inactive_doctor:'doctor inactive'};
const SLOT_STATUS={available:'open',unconfirmed:'needs verification',held:'patient is booking',requested:'requested',confirmed:'booked'};
function skippedText(r){const s=Object.entries(r.skipped||{}).filter(([,n])=>n).map(([k,n])=>n+' '+SKIP_WORDS[k]);return s.length?'Skipped: '+s.join(', ')+'.':''}
// A preview and its confirm step: confirm acts on exactly the inputs that were previewed, never on the current controls.
function preview(ctx,text,label,body,send,goText,goLabel,goFn){
  const out=el('p');out.setAttribute('role','status');
  const st={rev:0,body:null};
  const go=action(ctx,goText,async()=>{if(!st.body)throw Error('Check again before confirming.');return goFn(st.body)},true,goLabel);
  const reset=()=>{st.rev++;st.body=null;go.disabled=true;out.textContent=''};
  const b=el('button',text,'secondary');b.type='button';b.setAttribute('aria-label',label);
  b.onclick=async()=>{
    if(!current(ctx))return;reset();const mine=st.rev;
    let input;try{input=body()}catch(e){out.textContent=e.message;return}
    try{const r=await send(input);if(current(ctx)&&mine===st.rev){out.textContent=r.text;st.body=r.ok?input:null;go.disabled=!r.ok}}
    catch(e){if(current(ctx)&&mine===st.rev)out.replaceChildren(...(e.parts||[e.message]))}
  };
  return {nodes:[b,go,out],reset};
}
// QA-2: the time id's pattern. Chromium compiles `pattern` with the `v` flag, where a bare '-' at the end of a class is an
// error that silently turns the check off; the escaped hyphen is valid with and without `v`. The same string is the
// screen's own check before sending (§9.6), so the two never disagree.
const TIME_ID='[a-z0-9\\-]+';
function scheduleForm(ctx){
  const f=$('schedule-form');f.replaceChildren();
  const docs=doctorOptions(),slot=S.edit;
  if(!docs.length){f.append(el('p',S.scope.scope==='doctors'?'No active doctors are assigned to you. Ask your hospital admin.':'No active doctors on your hospital roster. Ask your hospital admin to add one.'));return}
  const id=input('text',slot?slot.id:'',{maxlength:'80',pattern:TIME_ID});id.disabled=!!slot;
  const doc=dataSelect(select(docs,slot?slot.physician_id:undefined));
  const start=input('datetime-local',slot?manilaInput(slot.starts_at):'');
  const price=input('number',slot&&slot.fee_php!=null?String(slot.fee_php):'',{min:'0',max:'1000000'});
  f.append(slot?line('h3',null,'Edit time',' ',D(slot.id)):el('h3','Publish a new time'),el('p','Time id: lower-case letters, digits and hyphens. Times are Manila time. Leave the fee blank if it is not known.'),
    field('Time id',id),field('Doctor',doc),field('Starts (Manila)',start),field('Fee (₱, optional)',price),
    action(ctx,slot?'Save changes':'Publish',async()=>{
      if(!id.value)throw Error('Enter a time id.');
      if(!new RegExp('^(?:'+TIME_ID+')$').test(id.value))throw Error('Time id: use lower-case letters, digits and hyphens only.');if(!start.value)throw Error('Choose a start time.');
      await req(ctx,'/staff/slots/'+encodeURIComponent(id.value),'PUT',{physician_id:doc.value,starts_at:start.value+':00+08:00',fee_php:price.value===''?null:Number(price.value)});
      S.edit=null;return slot?'Saved. Patients see the change now.':'Published. Patients can book this time now.'}));
  if(slot){const c=el('button','Cancel edit','secondary');c.type='button';c.onclick=()=>{if(current(ctx)){S.edit=null;scheduleForm(ctx)}};f.append(c)}
}
function renderSchedule(ctx,rows){
  const box=$('schedule');box.replaceChildren(el('h3','Published times'));
  if(!rows.length)box.append(el('p','No times published yet.'));
  for(const s of rows){
    const row=el('article',null,'item'),left=el('div');
    left.append(data(el('h3',s.physician)),line('p',null,s.time_label?D(s.time_label):'Time not published',' · ',s.fee_php==null?'Fee unknown':D('₱'+s.fee_php)),
      line('p',null,'Status:',' ',SLOT_STATUS[s.status]||s.status,...(s.fresh?[]:[' · ','Last verified:',' ',D(when(s.updated_epoch))])),line('p','ref','Time id',' ',D(s.id)));
    const ops=el('div',null,'ops'),locked=LIVE.includes(s.status);
    ops.append(action(ctx,'Verify',async()=>{await req(ctx,'/staff/slots/'+encodeURIComponent(s.id)+'/verify','POST');return 'Verified. This time is confirmed as current.'},false,'Verify time '+s.id));
    if(locked)ops.append(el('p','Has an active booking; it cannot be changed.'));
    else{
      const e=el('button','Edit','secondary');e.type='button';e.setAttribute('aria-label','Edit time '+s.id);
      e.onclick=()=>{if(current(ctx)){S.edit=s;scheduleForm(ctx);$('schedule-form').scrollIntoView&&$('schedule-form').scrollIntoView()}};
      ops.append(e,action(ctx,'Withdraw',async()=>{await req(ctx,'/staff/slots/'+encodeURIComponent(s.id),'DELETE');return 'Withdrawn. Patients no longer see this time.'},false,'Withdraw time '+s.id));
    }
    row.append(left,ops);box.append(row);
  }
}
function templateForm(ctx,templates){
  const f=$('templates');f.replaceChildren();
  const docs=doctorOptions();if(!docs.length)return;
  f.append(el('h3','Weekly templates'));
  if(!templates.length)f.append(el('p','No templates yet. Set one per doctor, then generate the times below.'));
  for(const t of templates){
    f.append(line('p',null,D(t.physician),': ',...WEEKDAYS.filter((_,i)=>t.weekdays.includes(i+1)).flatMap((n,i)=>i?[', ',n]:[n]),' · ',D(t.start+'–'+t.end),' · ',
      'Minutes per patient:',' ',D(t.slot_minutes),...(t.active?[]:[' · ','Doctor inactive: no times are generated'])));
  }
  const byDoc=new Map(templates.map(t=>[t.physician_id,t]));
  const doc=dataSelect(select(docs)),box=WEEKDAYS.map((n,i)=>[i+1,input('checkbox','',{'aria-label':n})]);
  const start=input('time','09:00'),end=input('time','12:00'),mins=input('number','15',{min:'5',max:'240'}),price=input('number','',{min:'0',max:'1000000'});
  const fill=()=>{const t=byDoc.get(doc.value);for(const [n,b] of box)b.checked=t?t.weekdays.includes(n):n<=5;
    start.value=t?t.start:'09:00';end.value=t?t.end:'12:00';mins.value=String(t?t.slot_minutes:15);price.value=t&&t.fee_php!=null?String(t.fee_php):''};
  doc.onchange=fill;fill();
  const days=el('fieldset');days.append(el('legend','Clinic days'),...box.map(([n,b])=>{const l=el('label');l.append(b,el('span',WEEKDAYS[n-1]));return l}));
  f.append(field('Doctor',doc),days,field('Starts (Manila)',start),field('Ends (same day)',end),field('Minutes per patient',mins),field('Fee (₱, optional)',price),
    action(ctx,'Save template',async()=>{
      const weekdays=box.filter(([,b])=>b.checked).map(([n])=>n);
      if(!weekdays.length)throw Error('Choose at least one clinic day.');
      if(!start.value||!end.value||end.value<=start.value)throw Error('The end must be after the start on the same day.');
      await req(ctx,'/staff/templates/'+encodeURIComponent(doc.value),'PUT',{weekdays,start:start.value,end:end.value,slot_minutes:Number(mins.value),fee_php:price.value===''?null:Number(price.value)});
      return 'Template saved. Generate times to publish them.'}));
  generateForm(ctx,templates);
}
function generateForm(ctx,templates){
  const f=$('generate');f.replaceChildren();if(!templates.length)return;
  const who=dataSelect(select([['','All doctors with a template'],...templates.map(t=>[t.physician_id,t.physician])]));
  who.firstChild.removeAttribute('data-no-translate');
  const n=input('number','7',{min:'1',max:'28'});
  const body=()=>{const d=Number(n.value);if(!Number.isInteger(d)||d<1||d>28)throw Error('Choose 1 to 28 days.');
    return {from:manilaDay(0),to:manilaDay(d-1),...(who.value?{physician_id:who.value}:{})}};
  const p=preview(ctx,'Preview','Preview how many times will be generated',body,async b=>{
      const r=await req(ctx,'/staff/templates/generate','POST',{...b,dry_run:true});
      return {ok:r.created>0,text:'Preview: '+plural(r.created,'new time','new times')+' from '+r.from+' to '+r.to+'. '+skippedText(r)}},
    'Generate times','Generate times (after the preview)',async b=>{const r=await req(ctx,'/staff/templates/generate','POST',b);
      return plural(r.created,'time','times')+' published and verified. '+skippedText(r)});
  who.onchange=n.oninput=n.onchange=p.reset;
  f.append(el('h3','Generate times'),field('Doctor',who),field('Next N days (today included, up to 28)',n),...p.nodes);
}
function verifyWeekForm(ctx){
  const f=$('verify-week');f.replaceChildren();
  const docs=doctorsInScope();if(!docs.length)return;
  const who=dataSelect(select([['','All my doctors'],...docs.map(d=>[d.id,d.name])]));who.firstChild.removeAttribute('data-no-translate');
  const p=preview(ctx,'Count times','Count times to verify',()=>who.value?{physician_id:who.value}:{},async b=>{
      const r=await req(ctx,'/staff/schedule/verify-week','POST',{...b,dry_run:true});
      return {ok:r.verified>0,text:plural(r.verified,'time','times')+' in the next 7 days will be marked verified.'}},
    "Verify this week's times","Verify this week's times (after the count)",async b=>{const r=await req(ctx,'/staff/schedule/verify-week','POST',b);
      return plural(r.verified,'time','times')+' verified as correct now.'});
  who.onchange=p.reset;
  f.append(el('h3',"Verify this week's times"),el('p','Times need verifying every 24 hours. This confirms every open time in the next 7 days that has no booking.'),field('Doctor',who),...p.nodes);
}
function cancelDayForm(ctx){
  const f=$('cancel-day');f.replaceChildren();
  const docs=doctorOptions();if(!docs.length)return;
  const doc=dataSelect(select(docs)),date=input('date',manilaDay(1),{min:manilaDay(0)});
  const reason=select(Object.entries(CANCEL_WORDS).map(([k,v])=>[k,cap(v)]));
  const send=(b,extra={})=>req(ctx,'/staff/doctors/'+encodeURIComponent(b.physician_id)+'/cancel-day','POST',{date:b.date,reason_code:b.reason_code,...extra});
  const p=preview(ctx,'Check who is affected','Check who is affected: how many patients will be told',
    ()=>{if(!date.value)throw Error('Choose a date.');return {physician_id:doc.value,date:date.value,reason_code:reason.value}},
    async b=>{const r=await send(b,{dry_run:true});
      return {ok:true,text:(r.already_cancelled?'This day is already cancelled. ':'')+'This cancels '+plural(r.bookings_cancelled,'booking','bookings')+': '+
        plural(r.patients_told,'patient','patients')+' will be told. '+plural(r.times_withdrawn,'open time','open times')+' will be withdrawn.'}},
    "Cancel this doctor's day","Confirm: cancel this doctor's day",async b=>{const r=await send(b);
      return 'Day cancelled. '+plural(r.patients_told,'patient was','patients were')+' told in the app; '+plural(r.times_withdrawn,'time was','times were')+' withdrawn.'});
  doc.onchange=date.oninput=date.onchange=reason.onchange=p.reset;
  f.append(el('h3',"Cancel a doctor's day"),el('p','Every booking with this doctor that day is cancelled by the hospital. Each patient gets a message in the app (simulated: no SMS or e-mail). The remaining times are withdrawn.'),
    field('Doctor',doc),field('Date (Manila)',date),field('Reason (the patient sees it)',reason),...p.nodes);
}
function remindersForm(ctx){
  $('reminders').replaceChildren(el('h3','Reminders'),
    el('p',S.scope.scope==='doctors'?'Create a simulated reminder for each confirmed booking with your doctors in the next 24 hours. Nothing is sent by SMS or e-mail.'
      :'Create a simulated reminder for each confirmed booking at your hospital in the next 24 hours. Nothing is sent by SMS or e-mail.'),
    action(ctx,'Create 24-hour reminders',async()=>{const r=await req(ctx,'/reminders/simulate','POST');
      return 'Reminders created: '+r.created+'; already created before: '+r.skipped_duplicates+'. Simulated only: nothing was sent.'}));
}
// §19: the doctor's own published times, read-only. The desk or a secretary publishes and changes them.
const DOCTOR_SLOT={available:'open',unconfirmed:'needs verification',held:'patient is booking',requested:'requested',confirmed:'booked',withdrawn:'withdrawn'};
async function loadDoctorTimes(ctx){
  for(const id of ['schedule-form','verify-week','templates','generate','cancel-day','reminders'])$(id).replaceChildren();
  const box=$('schedule');box.replaceChildren(el('p','Loading schedule…'));
  try{
    const rows=await req(ctx,'/doctor/schedule');if(!current(ctx))return;
    box.replaceChildren(el('h3','Your published times'),el('p','Read-only. Your appointments desk or secretary publishes and changes your times.','sub'));
    if(!rows.length)box.append(el('p','No times published yet.'));
    for(const s of rows)box.append(line('p','item',s.time_label?D(s.time_label):'Time not published',' · ','Status:',' ',DOCTOR_SLOT[s.status]||s.status,' · ',s.fee_php==null?'Fee unknown':D('₱'+s.fee_php)));
  }catch(e){if(current(ctx)&&!(e instanceof SignedOut))box.replaceChildren(el('p','The schedule could not be loaded.'))}
}
const SCHEDULE_SUB='Publish and verify appointment times for your doctors. Patients see a time only while it is verified.';
async function loadSchedule(ctx){
  $('schedule-sub').textContent=isDoctor()?'Your own published times, today and later.':SCHEDULE_SUB;
  if(isDoctor())return loadDoctorTimes(ctx);
  $('schedule').replaceChildren(el('p','Loading schedule…'));
  try{
    const [rows,templates]=await Promise.all([req(ctx,'/staff/schedule'),req(ctx,'/staff/templates')]);
    if(!current(ctx))return;
    scheduleForm(ctx);renderSchedule(ctx,rows);verifyWeekForm(ctx);templateForm(ctx,templates);cancelDayForm(ctx);remindersForm(ctx);
  }catch(e){if(current(ctx)&&!(e instanceof SignedOut))$('schedule').replaceChildren(el('p','The schedule could not be loaded.'))}
}

/* ---- OPD desk (§15): numbers and references only, never who holds a number ---- */
const TICKET_STATE={waiting:'waiting',called:'called',done:'seen',no_show:'absent',cancelled:'cancelled'};
const TICKET_ACT={waiting:[['call','Call'],['cancel','Cancel']],called:[['done','Seen'],['no_show','Absent']]};
const TICKET_DONE={call:'called',cancel:'cancelled',done:'seen',no_show:'marked absent'};   // QA-5: what happened, not the button
const pendingKeys=new Map();
async function issueOnce(kind,clinic,date,send){   // a retry after a lost reply reuses the key, so no second number is issued
  const k=kind+'|'+clinic+'|'+date;if(!pendingKeys.has(k))pendingKeys.set(k,crypto.randomUUID());
  try{const r=await send(pendingKeys.get(k));pendingKeys.delete(k);return r}catch(e){if(e&&e.status)pendingKeys.delete(k);throw e}
}
function clinicSettings(ctx,c){
  const f=el('details');f.append(el('summary','Clinic settings and what to bring'));
  const days=WEEKDAYS.map((n,i)=>{const b=input('checkbox','',{'aria-label':'Runs on '+n});b.checked=c.weekdays.includes(i+1);return [b,n]});
  const box=el('fieldset');box.append(el('legend','Days the clinic runs'),...days.map(([b,n])=>{const l=el('label');l.append(b,el('span',n));return l}));
  const capn=input('number',String(c.capacity),{min:'1',max:'500'}),res=input('number',String(c.walk_in_reserve),{min:'0',max:'500'}),opens=input('time',c.opens_at);
  const reqs=el('textarea');reqs.value=c.requirements||'';reqs.setAttribute('maxlength','600');
  const form=el('div',null,'form');
  form.append(box,field('Numbers per day',capn),field('Kept for walk-ins',res),field('Numbers open the day before at',opens),field('What to bring (shown to patients)',reqs),
    action(ctx,'Save clinic settings',async()=>{
      await req(ctx,'/staff/queue/clinics/'+encodeURIComponent(c.id),'PUT',{name:c.name,weekdays:days.map(([b],i)=>b.checked?i+1:0).filter(Boolean),
        capacity:Number(capn.value),walk_in_reserve:Number(res.value),opens_at:opens.value,requirements:reqs.value});
      return 'Saved. Patients see the new settings now.'}));
  f.append(form);return f;
}
function cancelClinicDay(ctx,c){
  const f=el('details');f.append(el('summary','Cancel this clinic day'));
  if(c.cancelled){f.append(el('p','This clinic day is cancelled. Its numbers were cancelled and app holders were told in the app.'));return f}
  const reason=select(Object.entries(CANCEL_WORDS).map(([k,v])=>[k,cap(v)]));
  const send=(b,extra={})=>req(ctx,'/staff/queue/clinics/'+encodeURIComponent(c.id)+'/cancel-day','POST',{date:b.date,reason_code:b.reason_code,...extra});
  const walkIns=r=>r.walk_ins_to_tell?' '+plural(r.walk_ins_to_tell,'walk-in number has','walk-in numbers have')+' no contact: tell them at the desk.':'';
  const p=preview(ctx,'Check who is affected','Check who is affected: how many numbers will be cancelled',()=>({date:c.date,reason_code:reason.value}),
    async b=>{const r=await send(b,{dry_run:true});return {ok:true,text:'This cancels '+plural(r.numbers_cancelled,'number','numbers')+': '+plural(r.patients_told,'patient','patients')+' will be told in the app.'+walkIns(r)}},
    'Cancel this clinic day','Confirm: cancel this clinic day',async b=>{const r=await send(b);
      return 'Clinic day cancelled. '+plural(r.numbers_cancelled,'number was','numbers were')+' cancelled; '+plural(r.patients_told,'patient was','patients were')+' told in the app.'+walkIns(r)});
  reason.onchange=p.reset;
  const form=el('div',null,'form');
  form.append(el('p','Every waiting or called number for this day is cancelled and no new numbers are given. Each app holder gets a message in the app (simulated: no SMS or e-mail).'),field('Reason (the patient sees it)',reason),...p.nodes);
  f.append(form);return f;
}
function renderQueue(ctx,q,quiet){
  // The 20-second refresh redraws the numbers only while a settings or cancel panel is open, so typing is never lost.
  const box=$('queue-desk');
  if(!(quiet&&box.querySelector('details[open]')))renderDesk(ctx,q);
  renderNumbers(ctx,q);
}
function renderDesk(ctx,q){
  const clinics=S.scope.clinics,box=$('queue-desk');box.replaceChildren();
  const pick=dataSelect(select(clinics.map(c=>[c.id,c.name]),S.clinic));
  pick.onchange=()=>{S.clinic=pick.value;loadQueue(ctx)};
  const day=select([manilaDay(),manilaDay(1)].map(d=>[d,dayLabel(d)]),S.day);
  day.onchange=()=>{S.day=day.value;loadQueue(ctx)};
  const c=q.clinic,ops=el('div',null,'ops');
  box.append(el('div',null,'form'));
  box.firstChild.append(field('Clinic',pick),field('Day',day));
  ops.append(action(ctx,'Give a walk-in number',async()=>{
      const t=await issueOnce('walk_in',c.id,c.date,key=>req(ctx,'/staff/queue/walk_in','POST',{clinic_id:c.id,date:c.date,idempotency_key:key}));
      return 'Walk-in number '+t.ticket_no+'. Write it down for the patient (reference '+t.reference+').'},!c.runs||c.closed||q.walk_in_room<=0),
    action(ctx,'Close numbers for this day',async()=>{await req(ctx,'/staff/queue/clinics/'+encodeURIComponent(c.id)+'/close?date='+c.date,'POST');return 'Numbers closed for this day. Patients now see: "Closed by the hospital for this day: no numbers, including walk-ins. Do not travel for this clinic." Numbers already given are still called.'},c.closed||!c.runs));
  box.append(ops,clinicSettings(ctx,c),cancelClinicDay(ctx,c));
}
function renderNumbers(ctx,q){
  const c=q.clinic,list=$('queue-numbers');
  list.replaceChildren(el('p','Now serving: '+(q.now_serving??'not started')+'. App numbers: '+q.app_issued+' (room '+q.app_room+'). Walk-ins: '+q.walk_in_issued+' (room '+q.walk_in_room+').'
    +(!c.runs?' No clinic on this day.':c.cancelled?' Clinic day cancelled by the hospital.':c.closed?' Closed for the day.':'')),el('h3','Numbers'));
  if(!q.tickets.length)list.append(el('p','No numbers yet for this day.'));
  for(const t of q.tickets){   // number, source, state and reference: never a name, phone or reason (§2.7)
    const row=el('article',null,'item'),acts=el('div',null,'ops');
    row.append(el('p','Number '+t.ticket_no+' · '+(t.source==='walk_in'?'walk-in':'app')+' · '+(TICKET_STATE[t.state]||t.state)+' · reference '+t.reference));
    for(const [a,label] of TICKET_ACT[t.state]||[])acts.append(action(ctx,label,async()=>{await req(ctx,'/staff/queue/tickets/'+encodeURIComponent(t.id)+'/'+a,'POST');return 'Number '+t.ticket_no+' '+TICKET_DONE[a]+'.'},false,label+' number '+t.ticket_no));
    row.append(acts);list.append(row);
  }
}
async function loadQueue(ctx,quiet=false){
  const seq=++S.queueSeq,latest=()=>seq===S.queueSeq&&current(ctx);
  const clinics=S.scope.clinics;
  if(!clinics.length){
    $('queue-desk').replaceChildren(el('p',S.scope.scope==='doctors'?'No OPD clinics are assigned to you. Ask your hospital admin to assign one.':'No OPD clinics are set up for your hospital yet. Ask your hospital admin to add one.'));
    $('queue-numbers').replaceChildren();$('queue-updated').textContent='';return;
  }
  if(!clinics.some(c=>c.id===S.clinic))S.clinic=clinics[0].id;
  if(![manilaDay(),manilaDay(1)].includes(S.day))S.day=manilaDay();
  if(!quiet)$('queue-numbers').replaceChildren(el('p','Loading…'));
  S.queueBusy=true;
  try{
    const q=await req(ctx,'/staff/queue?clinic_id='+encodeURIComponent(S.clinic)+'&date='+S.day);
    if(latest()){renderQueue(ctx,q,quiet);$('queue-updated').replaceChildren(line('span',null,'Updated:',' ',D(when(Date.now()/1000)),'. ','This updates by itself every 20 seconds while the page is open.'))}
  }catch(e){
    if(!latest()||e instanceof SignedOut)return;
    if(quiet)$('queue-updated').textContent='Could not update just now; will try again.';
    else $('queue-numbers').replaceChildren(el('p','The queue could not be loaded.'));
  }finally{if(seq===S.queueSeq)S.queueBusy=false}
}

/* ---- Start ---- */
function wire(){
  $('persona-form').onsubmit=e=>{e.preventDefault();const p=$('persona').value;signIn(S.authMode==='hosted'?{persona:p,passcode:$('passcode').value}:{persona:p})};
  $('account-form').onsubmit=e=>{e.preventDefault();signIn({login:$('acct-login').value,password:$('acct-password').value})};
  $('pw-form').onsubmit=async e=>{
    e.preventDefault();const ctx=ctxNow();
    try{await req(ctx,'/account/password','POST',{current:$('pw-current').value,new:$('pw-new').value});
      $('pw-current').value=$('pw-new').value='';
      if(current(ctx)){S.session={...S.session,must_change_password:false};message('Password changed.');screen('workspace');await show(S.tab)}}
    catch(e){$('pw-current').value=$('pw-new').value='';if(current(ctx)&&!(e instanceof SignedOut))message(e.message,true)}
  };
  $('signout').onclick=signOut;
  for(const t of Object.keys(LOADERS))$('tab-'+t).onclick=()=>{if(S.session)show(t)};
  // The OPD desk keeps up while it is open: quietly, only for the person signed in, never under a click being answered.
  setInterval(()=>{const ctx=ctxNow();if(S.session&&S.scope&&S.tab==='queue'&&!$('queue-section').hidden&&!document.hidden&&!S.inFlight&&!S.queueBusy)loadQueue(ctx,true)},20000);
  const setH=()=>{const h=document.querySelector('header');if(h)document.documentElement.style.setProperty('--header-h',h.offsetHeight+'px')};
  setH();addEventListener('resize',setH);
}
async function start(){
  wire();
  await resume();
}
async function resume(){   // the public demo build skips this: it opens on the sign-in screen without starting the runtime
  const seq=signinSeq;   // a sign-in chosen while this page was still loading wins over the session it found
  try{const {v}=await call('/health');S.authMode=v.auth_mode||'local';S.personas=v.demo_personas!==false}catch(e){}
  const {ok,v}=await call('/session').catch(()=>({ok:false,v:{}}));
  if(seq!==signinSeq)return;
  if(ok&&v&&v.role)await adopt(v);else showSignIn();
}
if(typeof window!=='undefined'){wire();showSignIn()}   // public demo: no runtime until the visitor acts
