/* TrenovaHealth hospital admin app (ADR-0004 D3, TH-D8-L4b). Loaded by app/admin/index.html after app/ui/core.js, whose
   helpers it uses read-only ($, el, data, call, req, action, field, input, select, message, the sign-in lifecycle).
   Classic script: its top-level names share one scope with core.js, so none of them repeats a core.js name.

   Hospital admins only (ADMIN_ONLY below). A patient, desk, secretary or doctor session gets a plain "This is the hospital
   admin app" note with a link to its own app, and this app sends none of its /admin/* requests for it.
   Directive #11: this app calls the admin API and nothing else (tests/test_admin_app.py lists what it may call). The admin
   API sends no patient, booking, visit or queue number; reports are counts, with small counts suppressed by the server
   and shown exactly as sent ("<5", "Hidden"), never estimated. */

// TH-D8-L2 (DA-274): core.js names the patient personas only; each hospital app names its own demo personas.
Object.assign(PERSONA_NAMES,{'admin-north':'North hospital admin','admin-central':'Central hospital admin'});

/* ---- Where things are. The page is at <site>/admin/; the site root holds the patient app and the shared files. ---- */
const ADMIN_ROOT=(p=>{p=String(p||'/admin/').replace(/admin\/(index\.html)?$/,'');return p.endsWith('/')?p:p+'/'})(loc&&loc.pathname);
// Where a signed-in non-admin belongs. The appointments app (/appointments/, ADR-0004 D4) serves both appointments scopes
// (TH-D8-L3b) and doctors (TH-D8-L3c); any other staff role goes to the hospital portal. 'desk' is the
// screen-only name core.js asSession() gives a secretary with scope 'hospital' (Codex P2 on #146, DA-303). Only a patient
// goes to the patient app: any other role, including one this app does not know yet, goes to the hospital portal.
const OWN_APP={patient:['','Go to the patient app','Patients book in the patient app.'],
  staff:['portal/','Go to the hospital portal','Hospital staff use the hospital portal.'],
  // TH-D8-L3b: the appointments app now exists; both appointments scopes go there and doctors (TH-D8-L3c).
  desk:['appointments/','Go to the appointments app','Appointments desks and doctors\' secretaries use the appointments app.'],
  secretary:['appointments/','Go to the appointments app','Appointments desks and doctors\' secretaries use the appointments app.'],
  doctor:['appointments/','Go to the appointments app','Doctors see their own patients and times in the appointments app.']};   // TH-D8-L3c (DA-307)
const ownApp=role=>OWN_APP[role]||(role==='patient'?OWN_APP.patient:OWN_APP.staff);

/* ---- THE admin-only rule of this app (mutation-checked in tests/test_admin_app.mjs) ---- */
const ADMIN_ONLY=s=>!!s&&s.role==='admin';

let adminScreen='setup';     // the screen on show
let wrongRole=null;          // the role of a non-admin session this app refused, until the next sign-in
let signedInHere=false;      // the current session was started by a sign-in on this page (not restored from another app)
let adminReportSeq=0;

// The admin page has no patient sign-up or account-deletion forms, so it clears only its own password fields. Replaces
// core.js's clearPasswords (same contract: typed passwords never outlive the identity they were typed for).
function clearPasswords(){for(const id of ['passcode','acct-password','pw-current','pw-new'])$(id).value=''}

/* ---- Session lifecycle hooks that core.js calls ---- */
const SCREEN_IDS=['setup','hospital','services','doctors','clinics','settings','accounts','reports'];
function clearWorkspace(text){
  clearPasswords();adminReportSeq++;
  for(const id of ['setup-list','hospital-form','service-add','services','doctor-add','doctors','clinics','clinic-add','booking-settings',
                   'staff-add','staff-accounts','report-form','report-out','audit-out'])$(id).replaceChildren();
  $('setup-status').hidden=true;$('setup-status').textContent='';
  for(const s of SCREEN_IDS)$(s+'-screen').hidden=true;
  $('workspace').hidden=true;
  if(text)message(text);
}
function showWho(){
  const admin=ADMIN_ONLY(session)&&!session.must_change_password;
  $('workspace').hidden=!admin;
  $('wrong-app').hidden=!wrongRole;
  adminAccountForms();
  if(!session){$('who').textContent='Not signed in.';$('signout').disabled=true;return}
  $('who').textContent='Signed in as '+(session.name||PERSONA_NAMES[session.persona]||'your account')+' ('+session.role+(session.tenant?', '+session.tenant:'')+'). Session ends at '+manila(session.expires).hm+' Manila time.';
  $('signout').disabled=false;
}
function adminAccountForms(){
  const acct=!!(session&&session.account)&&ADMIN_ONLY(session),forced=acct&&!!session.must_change_password;
  $('acct-panel').hidden=!!session&&!!session.account;
  $('pw-form').hidden=!acct;
  $('pw-h').textContent=forced?'Set your own password to continue':'Change your password';
  $('pw-note').textContent=forced?'Your temporary password must be replaced before you continue; only you should know your password.':'Other devices signed in to this account are signed out.';
  $('persona').disabled=!demoPersonas;$('signin').hidden=!demoPersonas;$('persona-l').hidden=!demoPersonas;$('persona').hidden=!demoPersonas;
}
function adminPrompt(){return demoPersonas?(authMode==='hosted'?'Enter the demo passcode, choose your hospital and Sign in, or sign in with your account.':'Choose your hospital and Sign in, or sign in with your admin account.'):'Sign in with your admin account.'}
// A session that is not a hospital admin's: nothing of this app is loaded for it. A sign-in made on this page is ended at
// once (the account belongs elsewhere); a session that arrived from another app is left alone, with its own link.
function notAdmin(){
  ++generation;wrongRole=session.role;
  const here=signedInHere;signedInHere=false;
  clearWorkspace('');
  const [path,go,where]=ownApp(wrongRole);
  $('wrong-app-text').replaceChildren(el('span','This app is for hospital admins only.'),' ',
    el('span',here?'That account is not a hospital admin account, so it was signed out here.':'You are signed in with an account that is not a hospital admin. Sign out here to use a hospital admin account.'),
    ' ',el('span',where));
  $('wrong-app-link').textContent=go;$('wrong-app-link').href=ADMIN_ROOT+path;
  showWho();
  if($('wrong-app-h').focus)$('wrong-app-h').focus();
  if(here)return signOut().then(()=>{if(!session)message('Signed out. '+adminPrompt())});
  message('');
}
async function refresh(done=''){
  if(!session){clearWorkspace('');return}
  if(!ADMIN_ONLY(session))return notAdmin();
  wrongRole=null;
  if(session.must_change_password){++generation;clearWorkspace('');showWho();message('Set your own password to continue.');return}
  const ctx={generation:++generation,persona:session.persona,tenant:session.tenant};
  showWho();showScreen(adminScreen);
  message(done||'Loading…');const mine=msgSeq;
  try{
    await LOADERS[adminScreen](ctx);
    if(current(ctx)&&msgSeq===mine)message(done);
  }catch(e){
    if(!current(ctx)||e instanceof SignedOut)return;
    $(adminScreen+'-screen').append(el('p','This screen could not be loaded.'));
    message(e.message||'This screen could not be loaded.',true);
  }
}
function showScreen(name){
  for(const s of SCREEN_IDS){$(s+'-screen').hidden=s!==name;$('go-'+s).setAttribute('aria-current',s===name?'page':'false')}
}
function openScreen(name){
  if(!SCREEN_IDS.includes(name))return;
  adminScreen=name;
  // A new screen starts empty: nothing typed for another screen, and no list of another screen, is kept.
  clearWorkspace('');
  return refresh().then(()=>{const h=$(name+'-h');if(h&&h.focus)h.focus()});
}
for(const s of SCREEN_IDS)$('go-'+s).onclick=()=>openScreen(s);

/* ---- Small helpers (admin only) ---- */
const textArea=(value,max,label)=>{const t=el('textarea','');t.value=value||'';t.setAttribute('maxlength',String(max));if(label)t.setAttribute('aria-label',label);return t};
const labelled=(x,label)=>{x.setAttribute('aria-label',label);return x};
const item=(cls,...xs)=>{const a=el('article','');a.className='item '+cls;a.append(...xs.filter(Boolean));return a};
const ops=(...xs)=>{const d=el('div','');d.className='ops';d.append(...xs.filter(Boolean));return d};
const dataLine=(tag,text)=>data(el(tag,text));
// A refusal in plain words. 409 is the server saying "not now, because …": its reason is shown as the server gave it.
const PLAIN_409={'Doctor has active bookings':'This doctor has active bookings. They must end, or be cancelled by the appointments desk, first.'};
function plainly(e){
  if(!e||!e.status)return e;
  const words=e.status===409?'Not done: '+(PLAIN_409[e.message]||e.message.replace(/\.?$/,'.')):e.message;
  return Object.assign(Error(words),{status:e.status});
}
const tried=fn=>async()=>{try{return await fn()}catch(e){throw plainly(e)}};
// Remove asks first, in words, and says what the server will do. The server decides: delete when nothing refers to the
// row, otherwise archive (contract §22.4); its answer is repeated as it gave it.
function removeControl(ctx,what,path,after){
  const box=el('div','');box.className='confirm-remove';
  const ask=el('button','Remove');ask.className='secondary';ask.setAttribute('aria-label','Remove '+what);ask.setAttribute('aria-expanded','false');
  const panel=el('div','');panel.className='confirm';panel.hidden=true;
  const keep=el('button','Keep it');keep.className='secondary';
  const go=action(ctx,'Yes, remove',tried(async()=>{
    const a=await req(ctx,path,'DELETE');
    return (a.result==='deleted'?'Deleted ':'Kept, with its history: ')+what+'. '+a.message+(after?' '+after(a):'');
  }),false,'Yes, remove '+what);
  go.className='danger';
  panel.append(el('p','Remove '+what+'? If nothing refers to it, it is deleted. If it has history here, it is kept with its history, hidden from patients, and can be reactivated.'),ops(go,keep));
  ask.onclick=()=>{panel.hidden=false;ask.setAttribute('aria-expanded','true');if(go.focus)go.focus()};
  keep.onclick=()=>{panel.hidden=true;ask.setAttribute('aria-expanded','false');if(ask.focus)ask.focus()};
  box.append(ask,panel);return box;
}

/* ---- Set-up checklist (§20.2), with the optional listing steps of §22 ---- */
const SETUP_SCREEN={'roster-section':'doctors','booking-settings':'settings','accounts-section':'accounts','clinics-section':'clinics'};
const GO_TO={hospital:'Go to Hospital',services:'Go to Services',doctors:'Go to Doctors',clinics:'Go to OPD clinics',settings:'Go to Booking settings',accounts:'Go to Staff accounts'};
async function loadSetup(ctx){
  const [v,h,services]=await Promise.all([req(ctx,'/admin/setup'),req(ctx,'/admin/hospital'),req(ctx,'/admin/services')]);
  if(!current(ctx))return;
  const status=$('setup-status');status.hidden=false;
  const doctor=v.items.find(i=>i.key==='doctor');
  status.textContent=v.ready?'Ready: every required step is done. Patients can find your hospital and be served.'
    :doctor&&doctor.done?'Listed now; not ready yet. Patients can already find your hospital. Finish the required steps below so that patients who find you can be served.'
    :'Not listed yet. Patients see your hospital once one doctor is active.';
  const list=$('setup-list');list.replaceChildren();
  const step=(done,label,isData,required,how,staff,screen)=>{
    const li=el('li','');li.className=done?'done':'todo';
    const h=el('h3','');h.append(el('span',done?'Done:':'To do:'),' ',isData?dataLine('span',label):el('span',label));li.append(h);
    if(!done){
      li.append(el('p',required?'Required.':'Optional.'));if(how)li.append(isData?dataLine('p',how):el('p',how));
      if(staff)li.append(el('p','Your scheduling staff do this step. If you have none yet, create a staff account first.'));
      if(screen){const b=el('button',GO_TO[screen]);b.className='secondary';b.onclick=()=>openScreen(screen);li.append(b)}
    }
    list.append(li);
  };
  for(const i of v.items)step(i.done,i.label,true,i.required,i.fix.how,i.fix.who==='staff',i.fix.who==='admin'?SETUP_SCREEN[i.fix.screen]:null);
  const profiled=['description','address','contact_phone','visiting_hours'].some(k=>(h[k]||'').trim());
  step(profiled,'Hospital profile written (optional: shown on your hospital page)',false,false,'Write a short description, the address or directions, a public contact number and visiting hours.',false,'hospital');
  step(services.length>0,'Services listed (optional: shown on your hospital page)',false,false,'List what your hospital offers, such as a laboratory or X-ray, in your own words.',false,'services');
}

/* ---- Hospital profile (§22.1) ---- */
const KIND_WORDS={private:'Private hospital',government:'Government hospital'};
const LISTING_RULES='Shown to patients as "Listed by the hospital, not verified". Do not state prices, fees or HMO coverage, promise availability or bookings, or claim rankings or verification: the server refuses them.';
async function loadHospital(ctx){
  const h=await req(ctx,'/admin/hospital');
  if(!current(ctx))return;
  const f=$('hospital-form');f.replaceChildren();
  const desc=textArea(h.description,600),addr=input('text',h.address||'',{maxlength:'300'}),
    phone=input('tel',h.contact_phone||'',{maxlength:'40',inputmode:'tel',autocomplete:'off'}),hours=input('text',h.visiting_hours||'',{maxlength:'200'});
  const fixed=el('p','Name, city and kind are set by the TrenovaHealth operator: ');
  fixed.append(dataLine('strong',h.name+' · '+h.city),' · ',el('span',KIND_WORDS[h.kind]||h.kind));
  f.append(el('h3','Your hospital page'),fixed,el('p',LISTING_RULES),
    field('Short description (up to 600 characters)',desc),field('Address or directions (up to 300 characters)',addr),
    field('Public contact number (digits, spaces and + ( ) - . /)',phone),field('Visiting hours (up to 200 characters)',hours),
    el('p',h.profile_updated_epoch?'Last saved '+day(h.profile_updated_epoch)+'.':'Not written yet.'),
    action(ctx,'Save hospital profile',tried(async()=>{
      await req(ctx,'/admin/hospital','PATCH',{description:desc.value,address:addr.value,contact_phone:phone.value,visiting_hours:hours.value});
      return 'Saved. Patients see this on your hospital page now.'})));
}

/* ---- Services (§22.3) ---- */
async function loadServices(ctx){
  const rows=await req(ctx,'/admin/services');
  if(!current(ctx))return;
  const f=$('service-add');f.replaceChildren();
  const name=input('text','',{maxlength:'80'}),desc=textArea('',400),where=input('text','',{maxlength:'200'}),how=textArea('',400);
  f.append(el('h3','Add a service'),el('p',LISTING_RULES),field('Name (for example, Laboratory)',name),field('Short description',desc),
    field('Where and hours (for example, Ground floor, Mon to Sat 07:00 to 15:00)',where),field('How to avail (optional)',how),
    action(ctx,'Add service',tried(async()=>{
      if(!name.value.trim())throw Error('Enter the service name.');
      const s=await req(ctx,'/admin/services','POST',{name:name.value,description:desc.value,where_and_hours:where.value,how_to_avail:how.value});
      return 'Added '+s.name+'. Patients see it on your hospital page now.'})));
  const list=$('services');list.replaceChildren(el('h3','Your services'));
  if(!rows.length)list.append(el('p','No services listed yet.'));
  for(const s of rows){
    const n=input('text',s.name,{maxlength:'80'}),d=textArea(s.description,400),w=input('text',s.where_and_hours||'',{maxlength:'200'}),h=textArea(s.how_to_avail,400);
    const left=el('div','');left.append(dataLine('h4',s.name),el('p','Not bookable · listed by your hospital, not verified · updated '+day(s.updated_epoch)));
    const edit=el('div','');edit.className='edit';
    edit.append(field('Name',labelled(n,'Name of '+s.name)),field('Short description',labelled(d,'Description of '+s.name)),
      field('Where and hours',labelled(w,'Where and hours of '+s.name)),field('How to avail',labelled(h,'How to avail '+s.name)),
      ops(action(ctx,'Save',tried(async()=>{
        await req(ctx,'/admin/services/'+encodeURIComponent(s.id),'PATCH',{name:n.value,description:d.value,where_and_hours:w.value,how_to_avail:h.value});
        return 'Saved. Patients see the change now.'}),false,'Save changes to '+s.name),
      removeControl(ctx,s.name,'/admin/services/'+encodeURIComponent(s.id))));
    list.append(item('service',left,edit));
  }
}

/* ---- Doctors (§10, §10.11, §22.4) ---- */
async function loadDoctors(ctx){
  const [rows,specialties]=await Promise.all([req(ctx,'/admin/physicians'),req(ctx,'/specialties')]);
  if(!current(ctx))return;
  const specs=specialties.map(s=>[s,s]);
  const f=$('doctor-add');f.replaceChildren();
  const name=input('text','',{maxlength:'80'}),spec=dataOptions(select(specs));
  f.append(el('h3','Add a doctor'),field('Name',name),field('Specialty',spec),
    action(ctx,'Add doctor',tried(async()=>{
      if(!name.value.trim())throw Error('Enter the doctor\'s name.');
      await req(ctx,'/admin/physicians','POST',{name:name.value,specialty:spec.value});
      return 'Added. Patients can see this doctor now; scheduling staff can publish times.'})));
  const list=$('doctors');list.replaceChildren();
  const listed=rows.filter(d=>d.active),paused=rows.filter(d=>!d.active&&!d.archived),removed=rows.filter(d=>d.archived);
  list.append(el('h3','Listed doctors'));
  if(!listed.length)list.append(el('p','No doctors listed yet.'));
  for(const d of listed)list.append(doctorItem(ctx,d,specs));
  if(paused.length){list.append(el('h3','Not taking bookings'));for(const d of paused)list.append(doctorItem(ctx,d,specs))}
  const fold=el('details','');fold.className='removed';
  fold.append(el('summary','Removed (history kept): '+removed.length));
  if(!removed.length)fold.append(el('p','No removed doctors.'));
  for(const d of removed)fold.append(doctorItem(ctx,d,specs));
  list.append(fold);
}
function doctorItem(ctx,d,specs){
  const left=el('div','');
  left.append(dataLine('h4',d.name+' — '+d.specialty),
    el('p',d.active?'Listed · taking bookings':d.archived?'Removed · history kept, hidden from patients':'Not taking bookings · hidden from patients'),
    el('p',plural(d.slots_total,'published time','published times')+' · updated '+day(d.updated_epoch)));
  const reactivate=()=>action(ctx,'Reactivate',tried(async()=>{await req(ctx,'/admin/physicians/'+encodeURIComponent(d.id)+'/reactivate','POST');
    return d.name+' is listed again. Staff must verify each published time before patients can hold it.'}),false,'Reactivate '+d.name);
  if(!d.active)return item('doctor inactive',left,ops(reactivate(),d.archived?null:removeControl(ctx,d.name,'/admin/physicians/'+encodeURIComponent(d.id))));
  if(d.upcoming_bookings)left.append(el('p','Has active bookings: name, specialty and Remove are blocked until they end. The profile can still be edited.'));
  const name=labelled(input('text',d.name,{maxlength:'80'}),'Name for '+d.name),spec=labelled(dataOptions(select(specs,d.specialty)),'Specialty for '+d.name);
  const edit=el('div','');edit.className='edit';
  edit.append(field('Name',name),field('Specialty',spec),
    ops(action(ctx,'Save',tried(async()=>{await req(ctx,'/admin/physicians/'+encodeURIComponent(d.id),'PATCH',{name:name.value,specialty:spec.value});
      return 'Saved. The change shows everywhere now.'}),false,'Save changes to '+d.name),
    removeControl(ctx,d.name,'/admin/physicians/'+encodeURIComponent(d.id))));
  // §10.11: the hospital's own profile text, shown to patients as written by the hospital, never as verified.
  const bio=textArea(d.bio,600,'Profile for '+d.name),langs=labelled(input('text',(d.languages||[]).join(', '),{maxlength:'200'}),'Languages for '+d.name),
    hours=labelled(input('text',d.clinic_hours||'',{maxlength:'120'}),'Clinic hours for '+d.name);
  const pf=el('details','');pf.className='roster-profile';
  pf.append(el('summary','Profile shown to patients'),
    field('Profile (as written by your hospital; do not claim verification, licences or rankings)',bio),
    field('Languages (comma-separated)',langs),field('Clinic hours',hours),
    action(ctx,'Save profile',tried(async()=>{
      await req(ctx,'/admin/physicians/'+encodeURIComponent(d.id),'PATCH',{bio:bio.value,languages:langs.value.split(',').map(x=>x.trim()).filter(Boolean),clinic_hours:hours.value});
      return 'Profile saved. Patients see it on '+d.name+'\'s profile now.'}),false,'Save profile of '+d.name));
  edit.append(pf);
  return item('doctor',left,edit);
}

/* ---- OPD clinics (§20.5, §22.4) ---- */
const WEEKDAY_NAMES=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
async function loadClinics(ctx){
  const rows=await req(ctx,'/admin/clinics');
  if(!current(ctx))return;
  const box=$('clinics');box.replaceChildren(el('h3','Your OPD clinics'));
  const listed=rows.filter(c=>!c.archived),removed=rows.filter(c=>c.archived);
  if(!listed.length)box.append(el('p','Your hospital has no OPD clinics listed.'));
  const facts=c=>el('p',c.weekdays.map(n=>WEEKDAY_NAMES[n-1]).join(', ')+' · '+plural(c.capacity,'number','numbers')+' a day, '+c.walk_in_reserve+' kept for walk-ins · numbers open at '+c.opens_at+' the day before');
  for(const c of listed){
    const left=el('div','');left.append(dataLine('h4',c.name),facts(c));
    box.append(item('clinic',left,ops(removeControl(ctx,c.name,'/admin/clinics/'+encodeURIComponent(c.id)))));
  }
  const fold=el('details','');fold.className='removed';fold.append(el('summary','Removed (history kept): '+removed.length));
  if(!removed.length)fold.append(el('p','No removed clinics.'));
  for(const c of removed){
    const left=el('div','');left.append(dataLine('h4',c.name),el('p','Removed · history kept, hidden from patients'),facts(c));
    fold.append(item('clinic inactive',left,ops(action(ctx,'Reactivate',tried(async()=>{
      await req(ctx,'/admin/clinics/'+encodeURIComponent(c.id)+'/reactivate','POST');return c.name+' is listed again.'}),false,'Reactivate '+c.name))));
  }
  box.append(fold);
  $('clinic-add').replaceChildren(addClinic(ctx));
}
function addClinic(ctx){
  const f=el('div','');f.className='clinic-settings';
  const name=input('text','',{maxlength:'80'});
  const days=WEEKDAY_NAMES.map((n,i)=>{const b=input('checkbox','',{'aria-label':'Clinic runs on '+n});b.checked=i<5;return [b,n]});
  const dayBox=el('fieldset','');dayBox.append(el('legend','Days the clinic runs'));
  for(const [b,n] of days){const l=el('label','');l.append(b,el('span',n));dayBox.append(l)}
  const cap=input('number','20',{min:'1',max:'500'}),res=input('number','5',{min:'0',max:'500'}),opens=input('time','18:00'),reqs=textArea('',600);
  f.append(el('h3','Add an OPD clinic'),field('Clinic name (for example, Cardiology OPD)',name),dayBox,
    field('Numbers per day',cap),field('Numbers kept for walk-ins (not given out in the app)',res),
    field('Numbers open at (Manila time, the day before)',opens),
    field('What patients must bring (shown to patients with today\'s date)',reqs),
    action(ctx,'Add clinic',tried(async()=>{
      if(!name.value.trim())throw Error('Enter the clinic name.');
      const c=await req(ctx,'/admin/clinics','POST',{name:name.value,weekdays:days.map(([b],i)=>b.checked?i+1:0).filter(Boolean),
        capacity:Number(cap.value),walk_in_reserve:Number(res.value),opens_at:opens.value,requirements:reqs.value});
      return 'Added '+c.name+'. Your scheduling staff run its numbers on their OPD desk screen.'})));
  return f;
}

/* ---- Booking settings (§6a) ---- */
async function loadSettings(ctx){
  const cfg=await req(ctx,'/admin/booking-settings');
  if(!current(ctx))return;
  const f=$('booking-settings');f.replaceChildren();
  const mode=select([['auto','Automatic (recommended)'],['request','Requests: staff confirm']],cfg.mode);
  const hours=input('number',String(cfg.confirm_window_hours),{min:'1',max:'72'});
  f.append(el('h3','How bookings are confirmed'),
    el('p','Automatic: a patient who books a verified open time is confirmed at once. Requests: staff answer each one; an unanswered request is released after the window you set, or at the appointment time if sooner. A change applies to new bookings only.'),
    field('Mode',mode),field('Hours to answer a request (1–72)',hours),
    action(ctx,'Save booking settings',tried(async()=>{await req(ctx,'/admin/booking-settings','PUT',{mode:mode.value,confirm_window_hours:Number(hours.value)});
      return 'Saved. New bookings follow this setting.'})));
}

/* ---- Staff accounts (§2.8, §14, §19; scopes ADR-0004 D4a, D4b) ----
   An appointments account (role secretary) is either a whole-hospital desk (scope "hospital": every doctor and clinic,
   a patient's name on confirmed visits only, never a contact number) or a doctor's secretary (scope "doctors": the
   doctors and OPD clinics named here, with name and number for their bookings). Changing scope is explicit and audited. */
const TYPE_WORDS=(a)=>a.role==='doctor'?'Doctor':a.scope==='hospital'?'Appointments desk (all doctors and clinics)':'Doctor\'s secretary';
async function loadAccounts(ctx){
  const [rows,doctors,clinics]=await Promise.all([req(ctx,'/admin/accounts'),req(ctx,'/admin/physicians'),req(ctx,'/admin/clinics')]);
  if(!current(ctx))return;
  const roster=doctors.filter(d=>!d.archived),open=clinics.filter(c=>!c.archived);
  renderAddAccount(ctx,roster);
  const list=$('staff-accounts');list.replaceChildren(el('h3','Accounts'));
  if(!rows.length)list.append(el('p','No staff accounts yet.'));
  for(const a of rows)list.append(accountItem(ctx,a,roster,open));
}
function doctorChecks(legend,doctors,chosen=[]){
  const box=el('fieldset','');box.className='checks';box.append(el('legend',legend));
  const picks=[];
  if(!doctors.length)box.append(el('p','No doctors on your list yet.'));
  for(const d of doctors){const b=input('checkbox','');b.checked=chosen.includes(d.id);b.value=d.id;const l=el('label','');l.append(b,dataLine('span',d.name+' · '+d.specialty));box.append(l);picks.push(b)}
  box.chosen=()=>picks.filter(b=>b.checked).map(b=>b.value);
  return box;
}
function renderAddAccount(ctx,doctors){
  const f=$('staff-add');f.replaceChildren();
  const name=input('text','',{maxlength:'80',autocomplete:'off'}),login=input('text','',{maxlength:'40',autocomplete:'off',autocapitalize:'none',spellcheck:'false'}),
    pw=input('password','',{maxlength:'200',autocomplete:'new-password'});
  const kinds=[['desk','Appointments desk (all doctors and clinics)'],['secretary','Doctor\'s secretary (named doctors)'],['doctor','Doctor']];
  const kind=select(kinds);
  const doc=dataOptions(select(doctors.length?doctors.map(d=>[d.id,d.name+' · '+d.specialty]):[['','No doctors on your list yet']]));
  const docField=field('Which doctor (for a doctor account)',doc);
  const named=doctorChecks('Doctors this secretary works for',doctors);
  const explain=el('p','An appointments desk works for every doctor and clinic of your hospital, and sees a patient\'s name on confirmed visits only, never their number. A doctor\'s secretary works for the doctors you name, and sees the patient\'s name and number for their bookings only. A doctor sees only their own patients.');
  const show=()=>{docField.hidden=kind.value!=='doctor';named.hidden=kind.value!=='secretary'};
  kind.onchange=show;show();
  f.append(el('h3','Add a staff account'),
    el('p','Give the username and temporary password to the person yourself, not by message. They must choose their own password at first sign-in.'),
    field('Full name',name),field('Account type',kind),explain,field('Username (letters, digits, . _ -)',login),field('Temporary password (10 or more characters)',pw),
    docField,named,
    action(ctx,'Create account',tried(async()=>{
      if(!name.value.trim()||!login.value.trim())throw Error('Enter the full name and a username.');
      if(kind.value==='doctor'&&!doc.value)throw Error('Add the doctor to your list first.');
      const body={name:name.value,login:login.value,password:pw.value};
      if(kind.value==='doctor')Object.assign(body,{role:'doctor',physician_id:doc.value});
      else if(kind.value==='desk')Object.assign(body,{role:'secretary',scope:'hospital'});
      else{const ids=named.chosen();if(!ids.length)throw Error('Choose at least one doctor for this secretary.');Object.assign(body,{role:'secretary',scope:'doctors',doctor_ids:ids})}
      const a=await req(ctx,'/admin/accounts','POST',body);pw.value='';
      return 'Created '+a.name+' ('+a.login+'). They must set their own password at first sign-in.'})));
}
function accountItem(ctx,a,doctors,clinics){
  const left=el('div','');
  left.append(dataLine('h4',a.name),el('p',TYPE_WORDS(a)+' · Username: '+a.login),
    el('p',a.disabled?'Disabled · cannot sign in':a.must_change_password?'Active · has not set their own password yet':'Active'));
  if(a.role==='doctor')left.append(el('p','Doctor list entry: '+(a.physician?a.physician.name:'not linked: this account sees no patients')));
  const url=(kind,id)=>'/admin/secretaries/'+encodeURIComponent(a.id)+'/'+kind+'/'+encodeURIComponent(id);
  if(a.role==='secretary'&&a.scope==='doctors'){
    left.append(el('p',a.doctors&&a.doctors.length?'Works for: '+a.doctors.map(d=>d.name).join(', '):'Works for: no doctors yet. They see no bookings until you assign one.'));
    const own=ops();
    for(const d of a.doctors||[])own.append(action(ctx,'Remove '+d.name,tried(async()=>{await req(ctx,url('doctors',d.id),'DELETE');return a.name+' no longer works for '+d.name+'.'}),false,'Remove '+d.name+' from '+a.name));
    const free=doctors.filter(d=>!(a.doctors||[]).some(x=>x.id===d.id));
    if(free.length){const pick=labelled(dataOptions(select(free.map(d=>[d.id,d.name+(d.active?'':' (not taking bookings)')]))),'Doctor to assign to '+a.name);
      own.append(field('Assign doctor',pick),action(ctx,'Assign',tried(async()=>{await req(ctx,url('doctors',pick.value),'POST');return a.name+' now works for the selected doctor.'}),false,'Assign to '+a.name))}
    left.append(own);
    left.append(el('p',a.clinics&&a.clinics.length?'OPD clinics: '+a.clinics.map(c=>c.name).join(', '):'OPD clinics: none.'));
    const cl=ops();
    for(const c of a.clinics||[])cl.append(action(ctx,'Remove '+c.name,tried(async()=>{await req(ctx,url('clinics',c.id),'DELETE');return a.name+' no longer runs '+c.name+'.'}),false,'Remove '+c.name+' from '+a.name));
    const freeC=clinics.filter(c=>!(a.clinics||[]).some(x=>x.id===c.id));
    if(freeC.length){const pick=labelled(dataOptions(select(freeC.map(c=>[c.id,c.name]))),'Clinic to assign to '+a.name);
      cl.append(field('Assign OPD clinic',pick),action(ctx,'Assign clinic',tried(async()=>{await req(ctx,url('clinics',pick.value),'POST');return a.name+' now runs the selected clinic.'}),false,'Assign clinic to '+a.name))}
    left.append(cl);
  }
  if(a.role==='secretary')left.append(scopeChange(ctx,a,doctors));
  const temp=labelled(input('password','',{maxlength:'200',autocomplete:'new-password'}),'New temporary password for '+a.name);
  const right=ops(a.disabled
      ?action(ctx,'Enable',tried(async()=>{await req(ctx,'/admin/accounts/'+encodeURIComponent(a.id)+'/enable','POST');return a.name+' can sign in again.'}),false,'Enable '+a.name)
      :action(ctx,'Disable',tried(async()=>{await req(ctx,'/admin/accounts/'+encodeURIComponent(a.id)+'/disable','POST');return a.name+' is signed out everywhere and cannot sign in.'}),false,'Disable '+a.name),
    field('New temporary password',temp),
    action(ctx,'Reset password',tried(async()=>{await req(ctx,'/admin/accounts/'+encodeURIComponent(a.id)+'/password','POST',{password:temp.value});temp.value='';
      return a.name+' is signed out and must set a new password at next sign-in.'}),false,'Reset password for '+a.name));
  return item('staff-account'+(a.disabled?' inactive':''),left,right);
}
// ADR-0004 D4a: changing scope is explicit and audited by the server. Contact numbers come only from naming doctors.
function scopeChange(ctx,a,doctors){
  const box=el('details','');box.className='scope';
  const path='/admin/accounts/'+encodeURIComponent(a.id)+'/scope';
  if(a.scope==='hospital'){
    const named=doctorChecks('Doctors this secretary will work for',doctors);
    box.append(el('summary','Change to a doctor\'s secretary'),
      el('p','They will work for the doctors you name only, and see the name and number of those doctors\' patients for their bookings.'),named,
      action(ctx,'Change to a doctor\'s secretary',tried(async()=>{const ids=named.chosen();if(!ids.length)throw Error('Choose at least one doctor.');
        await req(ctx,path,'PUT',{scope:'doctors',doctor_ids:ids});return a.name+' is now a doctor\'s secretary for the doctors you chose.'}),false,'Change to a doctor\'s secretary: '+a.name));
  }else{
    box.append(el('summary','Change to an appointments desk'),
      el('p','They will work for every doctor and clinic of your hospital, see a patient\'s name on confirmed visits only, and never a contact number. Their named doctors and clinics are removed.'),
      action(ctx,'Change to an appointments desk',tried(async()=>{await req(ctx,path,'PUT',{scope:'hospital'});return a.name+' is now an appointments desk for the whole hospital.'}),false,'Change to an appointments desk: '+a.name));
  }
  return box;
}

/* ---- Reports and the staff audit (§18): counts only, exactly as the server sends them ---- */
const OUTCOME_ROWS=[['confirmed','Confirmed'],['pending','Waiting for checkout or an answer'],['cancelled_by_patient','Cancelled by the patient'],
  ['cancelled_by_hospital','Cancelled or declined by the hospital'],['expired','Checkout expired'],['unanswered','Request not answered in time'],['moved','Moved to another time']];
const ATTENDANCE_ROWS=[['seen','Seen'],['arrived','Arrived'],['no_show','No-show'],['not_recorded','Not recorded'],['upcoming','Visit still to come']];
const OPD_ROWS=[['issued','Numbers issued'],['issued_app','Numbers taken in the app'],['issued_walk_in','Walk-in numbers from the desk'],['served','Served'],['no_show','No-show'],
  ['cancelled','Cancelled'],['still_open','Still waiting or called'],['closed_days','Days closed by staff'],['full_days','Days full for the app']];
const countText=v=>v===null||v===undefined?'—':v==='hidden'?'Hidden':String(v);
const pctText=v=>v===null||v===undefined?'Not shown (would reveal a small count)':v+'%';
const manilaAt=iso=>{const m=manila(Date.parse(iso)/1000);return m.d+' '+m.mo+' '+m.y+' '+m.hm};
function countTable(caption,head,rows,dataCols=[]){
  const box=el('div','');box.className='report-table';box.setAttribute('role','region');box.setAttribute('aria-label',caption);box.setAttribute('tabindex','0');
  const t=el('table',''),thead=el('thead',''),tr=el('tr',''),tbody=el('tbody','');
  for(const h of head){const th=el('th',h);th.setAttribute('scope','col');tr.append(th)}
  thead.append(tr);
  for(const r of rows){const row=el('tr','');r.forEach((c,i)=>{const cell=el(i?'td':'th',c);if(!i)cell.setAttribute('scope','row');if(dataCols.includes(i))data(cell);row.append(cell)});tbody.append(row)}
  t.append(el('caption',caption),thead,tbody);box.append(t);return box;
}
function csvRows(r){
  const out=[['Section','Item','Measure','Value'],['Range','','From',r.from],['Range','','To',r.to],['Bookings','','Times published',r.bookings.published_times],
    ['Bookings','','Utilisation (%)',r.bookings.utilisation_pct]];
  for(const [k,l] of OUTCOME_ROWS)out.push(['Bookings','',l,r.bookings.outcomes[k]]);
  out.push(['Requests','','Median minutes to answer',r.bookings.median_minutes_to_answer]);
  for(const [k,l] of ATTENDANCE_ROWS)out.push(['Attendance','',l,r.bookings.attendance[k]]);
  out.push(['Attendance','','No-show rate (%)',r.bookings.no_show_rate_pct]);
  for(const [k,l] of OPD_ROWS)out.push(['OPD queue','',l,r.opd[k]]);
  out.push(['OPD queue','','Walk-in share (%)',r.opd.walk_in_share_pct]);
  for(const d of r.by_doctor)out.push(['Doctor',d.doctor,'Confirmed',d.confirmed]);
  for(const c of r.by_clinic)for(const [k,l] of OPD_ROWS)out.push(['OPD clinic',c.clinic,l,c[k]]);
  return out;
}
// A cell a spreadsheet would read as a formula is prefixed with ' (CSV injection).
const csvField=v=>{let s=v===null||v===undefined?'':String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
function renderCounts(r){
  const out=$('report-out');out.replaceChildren();
  const b=r.bookings;
  out.append(el('h3','Report for '+r.from+' to '+r.to+' ('+plural(r.days,'day','days')+', Manila time)'),
    countTable('Booked times',['Measure','Value'],[['Times published',countText(b.published_times)],['Utilisation (confirmed of published)',pctText(b.utilisation_pct)],
      ['Median time to answer a request',b.median_minutes_to_answer==null?'Not shown (fewer than 5 answers)':plural(b.median_minutes_to_answer,'minute','minutes')]]),
    countTable('Bookings by outcome',['Outcome','Bookings'],OUTCOME_ROWS.map(([k,l])=>[l,countText(b.outcomes[k])])),
    countTable('Attendance of confirmed bookings',['Attendance','Bookings'],[...ATTENDANCE_ROWS.map(([k,l])=>[l,countText(b.attendance[k])]),['No-show rate',pctText(b.no_show_rate_pct)]]),
    countTable('OPD queue numbers',['Measure','Count'],[...OPD_ROWS.map(([k,l])=>[l,countText(r.opd[k])]),['Walk-in share of numbers',pctText(r.opd.walk_in_share_pct)]]),
    countTable('By doctor (counts only)',['Doctor','Confirmed'],r.by_doctor.map(d=>[d.doctor+' — '+d.specialty,countText(d.confirmed)]),[0]),
    countTable('By OPD clinic (counts only)',['Clinic','Issued','App','Walk-in','Served','No-show','Cancelled','Still open','Closed days','Full days'],
      r.by_clinic.map(c=>[c.clinic,...OPD_ROWS.map(([k])=>countText(c[k]))]),[0]));
  const a=el('a','Download this table (CSV)');a.className='button-link';
  a.setAttribute('href','data:text/csv;charset=utf-8,'+encodeURIComponent(csvRows(r).map(row=>row.map(csvField).join(',')).join('\r\n')+'\r\n'));
  a.setAttribute('download','report-'+r.hospital_id+'-'+r.from+'-to-'+r.to+'.csv');
  const notes=el('ul','');for(const n of r.notes)notes.append(dataLine('li',n));
  out.append(a,notes);
}
function renderStaffAudit(a){
  const out=$('audit-out');out.replaceChildren();
  out.append(el('h3','Who looked at patients\' names'),
    el('p','Your own staff, secretaries, doctors and admins only. It shows how many times each person opened a list with names, never which patient.'),
    a.name_views.length?countTable('Name views',['Staff member','Role','What they opened','Times','Last time (Manila)'],a.name_views.map(v=>[v.staff_name,v.role,v.what,String(v.views),manilaAt(v.last_at)]),[0])
      :el('p','Nobody opened a list with patient names in this range.'),
    el('h3','Account activity'),
    a.account_actions.length?countTable('Account activity',['When (Manila)','Staff member','What','Account'],a.account_actions.map(x=>[manilaAt(x.at),x.staff_name,x.what,x.target||'—']),[1,3])
      :el('p','No account activity in this range.'));
  if(a.truncated)out.append(el('p','Only the newest 500 entries are shown. Choose a shorter range to see the rest.'));
}
async function loadReports(ctx){
  const f=$('report-form');f.replaceChildren();
  const from=input('date',manilaDay(-29)),to=input('date',manilaDay());   // today's Manila day, from the clock (DA-299)
  const go=el('button','Show report');
  go.onclick=async()=>{
    if(!current(ctx)||go.disabled)return;
    const seq=++adminReportSeq,q='?from='+encodeURIComponent(from.value)+'&to='+encodeURIComponent(to.value);
    go.disabled=true;$('report-out').replaceChildren(el('p','Loading report…'));$('audit-out').replaceChildren();
    try{
      const [r,a]=await Promise.all([req(ctx,'/admin/reports'+q),req(ctx,'/admin/audit'+q).catch(e=>e)]);
      if(!current(ctx)||seq!==adminReportSeq)return;
      renderCounts(r);
      if(a instanceof Error){if(!(a instanceof SignedOut))$('audit-out').replaceChildren(el('p',a.status===403?a.message+'.':'The staff audit could not be loaded.'))}
      else renderStaffAudit(a);
    }catch(e){if(current(ctx)&&seq===adminReportSeq&&!(e instanceof SignedOut))$('report-out').replaceChildren(el('p',e.message||'The report could not be loaded.'))}
    finally{if(current(ctx))go.disabled=false}
  };
  f.append(el('h3','Choose the days'),el('p','Up to 92 days, in Manila time. Counts only: no patient is named. If any count in a block is from 1 to 4, the whole block shows as "Hidden".'),
    field('From',from),field('To',to),go);
}
const LOADERS={setup:loadSetup,hospital:loadHospital,services:loadServices,doctors:loadDoctors,clinics:loadClinics,settings:loadSettings,accounts:loadAccounts,reports:loadReports};

/* ---- Sign-in, password change and sign-out ---- */
const freshSignIn=()=>{wrongRole=null;signedInHere=true;adminScreen='setup';$('wrong-app').hidden=true};
$('signin').onclick=()=>{freshSignIn();return signIn($('persona').value)};
$('signout').onclick=()=>{wrongRole=null;signedInHere=false;$('wrong-app').hidden=true;return signOut()};
$('acct-form').onsubmit=e=>{
  if(e&&e.preventDefault)e.preventDefault();
  const login=$('acct-login').value.trim(),password=$('acct-password').value;
  if(!login||!password){message('Enter your username and password.',true);return}
  freshSignIn();return startSignIn('/session',{login,password},null,'');
};
$('pw-form').onsubmit=async e=>{
  if(e&&e.preventDefault)e.preventDefault();
  if(!session||!session.account||!ADMIN_ONLY(session))return;
  const seq=signinSeq,who=session.persona,old=$('pw-current').value,next=$('pw-new').value;
  if(next.length<10){message('Choose a new password of 10 or more characters.',true);return}
  $('pw-current').value=$('pw-new').value='';$('pw-submit').disabled=true;
  try{
    const {status,ok,v}=await call('/account/password','POST',{current:old,new:next},who);
    if(seq!==signinSeq||!session||session.persona!==who)return;
    if(status===401){signedOut('Signed out — sign in again.');return}
    if(!ok){message(typeof v.detail==='string'?v.detail:'The password was not changed.',true);return}
    const s=await call('/session');
    if(seq!==signinSeq)return;
    if(!s.ok||s.v.persona!==who){signedOut('Password changed. This browser is now signed in differently — sign in again.');return}
    adopt(s.v,'Password changed. Other devices signed in to this account were signed out.');
  }catch(err){if(seq===signinSeq)message('The password was not changed. Check the connection and try again.',true)}
  finally{$('pw-submit').disabled=false}
};

/* ---- Language (§21): the shared Filipino table from the site root, then this app's own rows ---- */
function adminLanguage(){
  if(typeof document==='undefined'||!document.head||!document.createElement)return;
  const add=(src,done)=>{const s=document.createElement('script');s.src=src;if(done)s.onload=done;document.head.append(s)};
  add(ADMIN_ROOT+'i18n_fil.js',()=>add(ADMIN_ROOT+'ui/admin/i18n_admin.js'));
}

/* ---- Start: the admin app opens on its sign-in screen, never signed in by itself (ADR-0004 D8) ---- */
for(const a of document.querySelectorAll?document.querySelectorAll('a[data-app]'):[]){const t=a.getAttribute('data-app');a.href=ADMIN_ROOT+(t==='patient'?'':t+'/')}   // QA #151 (L5): the appointments app, not the old portal
initTheme();adminLanguage();
async function adminStart(){
  const seq=signinSeq;
  showWho();clearWorkspace('');
  try{const h=await call('/health');if(h.ok&&h.v.auth_mode){authMode=h.v.auth_mode;demoPersonas=h.v.demo_personas!==false}}catch(e){}
  $('passcode-wrap').hidden=authMode!=='hosted'||!demoPersonas;
  if(!demoPersonas)$('acct-panel').open=true;
  adminAccountForms();
  if(seq!==signinSeq)return;
  const s=await call('/session').catch(()=>({ok:false,v:{}}));
  if(seq!==signinSeq)return;
  if(s.ok){signedInHere=false;session=asSession(s.v);showWho();return refresh()}
  message(adminPrompt());
}
// The public demo (demo/shim.js) starts its in-browser runtime on the visitor's first action only (DA-89): it opens on the
// sign-in screen without calling the app. Each demo page keeps its own sign-in, so there is no session to restore.
if(typeof window!=='undefined'&&window.TH_DEMO){showWho();message(adminPrompt())}
else adminStart();
