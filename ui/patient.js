/* TrenovaHealth patient app (ADR-0004 D2, D3; TH-D8-L2): find a doctor (specialty, city, profile, open times, the
   hospital page), hold and book, my appointments, waitlist and messages, saved doctors, the OPD queue as a secondary
   view, and the account with "my data". Loaded by app/patient.html (served at /) after core.js and booking.js, and
   before the page's start(). Patients only: no staff, secretary, doctor or admin code, route or persona is loaded by
   this app (tests/test_patient_bundle.py scans every file it loads). The server enforces every role either way. */
let focus=null; // {hospital_id, physician?, specialty?, label}: client-side view of /slots (contract §7.5)
let timers=[];  // live hold countdowns for the current view
let queueCtx=null,queueSeen='',queueSeq=0,queueBusy=false;   // queueSeq: only the latest load may render (Codex #106)   // the queue's live-refresh context and the last data it rendered
const heldFor=new Map();       // slot -> this patient's held booking whose submit has no server answer yet (Codex #108)
let saved=new Map();          // 'hospital|doctor' -> saved entry, for the signed-in patient only (contract §13)
let saveButtons=[];
let savedSeq=0;               // only the latest saved-list request may draw it (Codex P2 on #88)
let profileSeq=0;             // only the latest profile request may draw the panel (Codex P2 on #88)           // save toggles on screen, relabelled when the list arrives
const expiryRefreshed=new Set(); // one refresh per expired hold, even if the client clock runs ahead of the server
let expiryCheck=new Set();         // holds whose countdown ended: the next render reports what the server says happened
// §2.8: the role and hospital come from the session, never from the persona string (an account's key is acct:<id>).
/* ---- Identity (contract §2, #59; A13): the session cookie is the only identity the page sends ---- */
function clearWorkspace(text){
  clearPasswords();   // Codex #113: typed passwords never outlive the identity they were typed for (sign-out, switch, sign-in)
  timers=[];
  $('slots').replaceChildren(el('p',text));$('bookings').replaceChildren(el('p',text));
  $('hospitals').replaceChildren();$('physicians').replaceChildren();
  $('waitlist').replaceChildren();$('messages').replaceChildren();$('waitlist-section').hidden=true;$('queue-mine').replaceChildren();$('queue-clinics').replaceChildren();queueCtx=null;queueSeen='';queueSeq++;queueBusy=false;pendingKeys.clear();heldFor.clear();
  saved=new Map();saveButtons=[];$('saved').replaceChildren();$('saved-section').hidden=true;$('profile').replaceChildren();$('profile-section').hidden=true;
  closeHospital();
  $('appointments-section').hidden=false;$('bookings-section').hidden=false;   // no view survives a sign-in change
}
// TH-D8-L2 (ADR-0004 D2): this app signs in patients only. A hospital account (an account sign-in, or a session this
// browser already had) is signed out at once and pointed to "For hospitals"; nothing of it is drawn or loaded here.
const HOSPITAL_SIGNIN='This is the patient app. Hospital accounts sign in through "For hospitals" at the foot of this page.';
function refuseHospital(){
  const seq=signinSeq+1;
  signOut().then(()=>{if(signinSeq===seq)message(HOSPITAL_SIGNIN,true)});
}
function showWho(){
  if(session&&session.role!=='patient'){refuseHospital();return}
  const front=!session||homeOpen;
  $('home').hidden=!front;$('workspace').hidden=!session;$('home-open').hidden=!session||homeOpen;
  $('nav-find').hidden=$('nav-bookings').hidden=!session;$('tabbar').className='tabbar'+(session?' on':'');
  accountForms();
  if(!session){$('who').textContent='Not signed in.';$('signout').disabled=true;return}
  const ends=manila(session.expires).hm;
  $('who').textContent='Signed in as '+(session.name||PERSONA_NAMES[session.persona]||'your account')+' ('+session.role+(session.tenant?', '+session.tenant:'')+'). Session ends at '+ends+' Manila time.';
  $('signout').disabled=false;
}
// The account forms: sign in, create a patient account (when open) and change a password.
function accountForms(){
  const acct=!!(session&&session.account), forced=!!(acct&&session.must_change_password);
  $('register-form').hidden=!registrationOpen;
  // DA-153: on the demo (local mode, including the public demo site) nothing is real, so nobody should type real details.
  $('register-note').textContent=authMode==='local'
    ?'Demo only: use a made-up name and number. Everything stays in this demo; nothing is sent to the number.'
    :'For booking only. Do not enter health details. Your number is used to sign in; nothing is sent to it.';
  $('acct-panel').hidden=!!session&&acct;   // signed in with an account: the panel is for someone else, so out of the way
  $('acct-summary').textContent=registrationOpen?'Sign in or create an account':'Sign in with your account';
  $('pw-form').hidden=!acct;
  $('pw-h').textContent=forced?'Set your own password to continue':'Change your password';
  $('pw-note').textContent=forced?'Your hospital gave you a temporary password. Choose your own before you continue; only you should know it.':'Other devices signed in to this account are signed out.';
  dataPanel();
  const personas=demoPersonas;   // DA-152: a hosted site without the demo passcode has no personas at all
  $('persona').disabled=!personas;$('signin').hidden=!personas;$('persona-l').hidden=!personas;$('persona').hidden=!personas;
}
$('acct-form').onsubmit=e=>{
  if(e&&e.preventDefault)e.preventDefault();
  const login=$('acct-login').value.trim(),password=$('acct-password').value;
  if(!login||!password){message('Enter your mobile number or username, and your password.',true);return}
  focus=null;return startSignIn('/session',{login,password},null,'');
};
$('register-form').onsubmit=e=>{
  if(e&&e.preventDefault)e.preventDefault();
  const name=$('reg-name').value.trim(),phone=$('reg-phone').value.trim(),password=$('reg-password').value;
  if(!name||!phone){message('Enter your full name and mobile number.',true);return}
  if(password.length<10){message('Choose a password of 10 or more characters.',true);return}
  focus=null;return startSignIn('/accounts',{name,phone,password},'patient','Account created. You are signed in.');
};
$('pw-form').onsubmit=async e=>{
  if(e&&e.preventDefault)e.preventDefault();
  if(!session||!session.account)return;
  const seq=signinSeq,who=session.persona,current_=$('pw-current').value,next=$('pw-new').value;
  if(next.length<10){message('Choose a new password of 10 or more characters.',true);return}
  $('pw-current').value=$('pw-new').value='';   // taken; cleared now, so no outcome (late, failed or stale) leaves them
  $('pw-submit').disabled=true;
  try{
    const {status,ok,v}=await call('/account/password','POST',{current:current_,new:next},who);
    if(seq!==signinSeq||!session||session.persona!==who)return;   // signed out or switched meanwhile
    if(status===401){signedOut('Signed out — sign in again.');return}
    if(!ok){message(typeof v.detail==='string'?v.detail:'The password was not changed.',true);return}
    const s=await call('/session');
    if(seq!==signinSeq)return;
    // Another tab may have signed this browser in as someone else meanwhile: never adopt that here (Codex #113).
    if(!s.ok||s.v.persona!==who){signedOut('Password changed. This browser is now signed in differently — sign in again.');return}
    adopt(s.v,'Password changed. Other devices signed in to this account were signed out.');
  }catch(err){if(seq===signinSeq)message('The password was not changed. Check the connection and try again.',true)}
  finally{$('pw-submit').disabled=false}
};
/* ---- §16 Data rights (G7): download my data, and delete my account (patients) ---- */
const DELETE_WORD='DELETE';
function dataPanel(){
  const patient=!!(session&&session.role==='patient'&&!session.must_change_password),acct=patient&&!!session.account;
  $('data-panel').hidden=!patient;if(!patient)$('data-panel').open=false;
  $('delete-form').hidden=!acct;$('delete-persona').hidden=!patient||acct;   // a demo persona has no password to confirm with
}
// A Blob download: the file is made in this browser and nothing is stored on the server.
function saveFile(name,text){
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=name;
  if(document.body)document.body.append(a);a.click();if(a.remove)a.remove();
  if(typeof setTimeout==='function')setTimeout(()=>URL.revokeObjectURL(url),1000);else URL.revokeObjectURL(url);
}
$('data-download').onclick=async()=>{
  if(!session||session.role!=='patient')return;
  const seq=signinSeq,who=session.persona,b=$('data-download');b.disabled=true;
  try{
    const {status,ok,v}=await call('/account/data','GET',undefined,who);
    if(seq!==signinSeq||!session||session.persona!==who)return;   // signed out or switched meanwhile: never save it
    if(status===401){signedOut('Signed out — sign in again.');return}
    if(!ok){message(typeof v.detail==='string'?v.detail:'Your data could not be downloaded.',true);return}
    saveFile('trenovahealth-my-data-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(v,null,2));
    message('Your data was saved as a file on this device.');
  }catch(err){if(seq===signinSeq)message('Your data could not be downloaded. Check the connection and try again.',true)}
  finally{b.disabled=false}
};
$('delete-form').onsubmit=async e=>{
  if(e&&e.preventDefault)e.preventDefault();
  if(!session||!session.account||session.role!=='patient')return;
  const seq=signinSeq,who=session.persona,password=$('delete-password').value;
  if($('delete-confirm').value.trim()!==DELETE_WORD){message('Type DELETE in capital letters to confirm.',true);return}
  if(!password){message('Enter your password to confirm.',true);return}
  $('delete-password').value='';$('delete-submit').disabled=true;   // taken; cleared now, whatever the outcome
  // Codex P2 on #116: on the same ordered chain as sign-in and sign-out, so a sign-in made meanwhile waits for this reply.
  const run=signinChain.then(async()=>{
    if(seq!==signinSeq)return;   // the visitor moved on before it was sent: nothing is sent
    try{
      const {status,ok,v}=await call('/account/delete','POST',{password},who);
      if(seq!==signinSeq||!session||session.persona!==who)return;
      if(status===401){signedOut('Signed out — sign in again.');return}
      if(!ok){message(typeof v.detail==='string'?v.detail:'Your account was not deleted.',true);return}
      ++signinSeq;
      signedOut('Your account was deleted. Your name, number, waitlist, saved doctors and messages are erased; past bookings are kept without your name.');
      $('msg').className='';
    }catch(err){if(seq===signinSeq)message('Your account was not deleted. Check the connection and try again.',true)}
    finally{$('delete-submit').disabled=false}
  });
  signinChain=run;
  return run;
};
function unconfirmed(n){return n?el('p',plural(n,'schedule needs','schedules need')+' provider confirmation'):null}
function show(f){focus=f;refresh()}

/* ---- Saved doctors (contract §13, N15): private to the patient (directive #11) ---- */
const favKey=(h,p)=>h+'|'+p;
function paintSave(b){const on=saved.has(b.key);b.textContent=on?'Saved':'Save';b.setAttribute('aria-pressed',String(on));
  b.setAttribute('aria-label',(on?'Saved':'Save')+' '+b.who+' (only you can see your saved doctors)')}
function saveButton(ctx,hospital_id,pid,who){
  let b=el('button','');b.className='secondary save';b.key=favKey(hospital_id,pid);b.who=who;paintSave(b);saveButtons.push(b);
  b.onclick=async()=>{
    if(!current(ctx)||b.disabled)return;b.disabled=true;
    const on=saved.has(b.key);
    try{
      await req(ctx,'/favourites/'+encodeURIComponent(hospital_id)+'/'+encodeURIComponent(pid),on?'DELETE':'PUT');
      if(!current(ctx))return;
      await loadSaved(ctx);
      if(current(ctx))message(on?'Removed '+who+' from your saved doctors.':'Saved '+who+'. Only you can see your saved doctors.');
    }catch(e){if(current(ctx))message(e.message,true)}
    finally{b.disabled=false}
  };
  return b;
}
function renderSaved(ctx,rows){
  saved=new Map(rows.map(r=>[favKey(r.hospital_id,r.physician_id),r]));
  saveButtons=saveButtons.filter(b=>b.isConnected!==false);
  $('saved').replaceChildren();$('saved-section').hidden=!rows.length;
  for(const r of rows){
    const status=r.taking_bookings?(r.open_slots?plural(r.open_slots,'open appointment','open appointments'):'No open appointments listed'):'No longer taking bookings at '+r.hospital;
    let [c,b]=card(r.physician,r.specialty,[data(el('p',r.hospital+' · '+r.city)),wrap('chips',chip(status,r.taking_bookings&&r.open_slots?'brand':''))],
      'View profile','View profile of '+r.physician+' at '+r.hospital,'doctor');
    b.disabled=!r.taking_bookings;b.onclick=()=>{if(current(ctx))openProfile(ctx,r.hospital_id,r.physician_id)};
    const sv=saveButton(ctx,r.hospital_id,r.physician_id,r.physician+' at '+r.hospital);b.parentNode?b.parentNode.append(sv):c.append(sv);
    $('saved').append(c);
  }
  for(const b of saveButtons)paintSave(b);
}
async function loadSaved(ctx){
  // loadSaved is the one list that reloads within a screen (after Save or Remove), so an older reply must lose.
  const mine=++savedSeq;
  try{const rows=await req(ctx,'/favourites');if(current(ctx)&&mine===savedSeq)renderSaved(ctx,rows)}
  catch(e){if(current(ctx)&&mine===savedSeq&&!(e instanceof SignedOut))$('saved').replaceChildren(el('p','Saved doctors could not be loaded.'))}
}

/* ---- Doctor profile (contract §10.11, N13): as the hospital lists it, never "verified" ---- */
async function openProfile(ctx,hospital_id,pid,quiet=false){
  // Remembered so a refresh rebuilds it with the new context (Codex on #88): old buttons would capture a dead generation.
  $('profile').open={hospital_id,pid};const mine=++profileSeq;
  $('profile-section').hidden=false;if(!quiet)$('profile').replaceChildren(el('p','Loading profile…'));
  let p;
  try{p=await req(ctx,'/hospitals/'+encodeURIComponent(hospital_id)+'/physicians/'+encodeURIComponent(pid))}
  catch(e){if(current(ctx)&&mine===profileSeq)$('profile').replaceChildren(el('p',e.message||'This profile could not be loaded.'));return}
  if(!current(ctx)||mine!==profileSeq)return;
  let a=el('span','');a.className='avatar';a.setAttribute('aria-hidden','true');a.setAttribute('data-i',initials(p.name));
  let who=data(el('div',''));who.append(el('h3',p.name),el('p',p.specialty+' · '+p.hospital+' · '+p.city));
  const dl=el('dl','');
  const row=(k,v,raw)=>{const d=el('dd',v);if(raw)data(d);dl.append(el('dt',k),d)};   // raw: the hospital's own words
  row('Languages',p.languages&&p.languages.length?p.languages.join(', '):'Not listed',!!(p.languages&&p.languages.length));
  row('Clinic hours',p.clinic_hours||'Not listed',!!p.clinic_hours);
  row('Fee',p.fee_php_min==null?NV:(p.fee_php_min===p.fee_php_max?'₱'+p.fee_php_min:'₱'+p.fee_php_min+'–₱'+p.fee_php_max));
  row('HMO coverage',NV);
  const about=el('p',p.bio||'The hospital has not written a profile for this doctor yet.');about.className='about';if(p.bio)data(about);
  const times=el('div','');times.className='times';
  if(!p.open_times.length)times.append(el('p','No open appointments listed.'));
  for(const t of p.open_times){
    const label=t.time_label+(t.fee_php==null?'':' · ₱'+t.fee_php);
    times.append(ctx.role==='patient'
      ?action(ctx,label,()=>book(ctx,t.slot_id),false,label+', book with '+p.name)
      :el('span',label));
  }
  const acts=el('div','');acts.className='acts';
  if(ctx.role==='patient')acts.append(saveButton(ctx,p.hospital_id,p.id,p.name+' at '+p.hospital));
  let close=el('button','Close profile');close.className='secondary';close.onclick=()=>{++profileSeq;$('profile-section').hidden=true;$('profile').replaceChildren();$('profile').open=null};
  acts.append(close);
  $('profile').replaceChildren(wrap('head',a,who),about,dl,el('h4','Open times'),times,
    meta('Listed by '+p.listed_by+(p.listing_updated_epoch?', updated '+day(p.listing_updated_epoch):'')+'. The hospital wrote this profile; TrenovaHealth does not verify credentials.'),acts);
  if(quiet)return;
  const s=$('profile-section');if(s.scrollIntoView)s.scrollIntoView({block:'start'});
  const h=$('profile-h');if(h.focus)h.focus();
}

/* ---- The hospital page (contract §22.5, ADR-0004 D2): the hospital's own profile and services, never "verified" ---- */
let hospitalSeq=0;   // only the latest hospital-page request may draw it
function closeHospital(){++hospitalSeq;$('hospital-section').hidden=true;$('hospital-page').replaceChildren();$('hospital-page').open=null}
async function openHospital(ctx,hospital_id,quiet=false){
  $('hospital-page').open=hospital_id;const mine=++hospitalSeq;
  $('hospital-section').hidden=false;if(!quiet)$('hospital-page').replaceChildren(el('p','Loading the hospital page…'));
  let h;
  try{h=await req(ctx,'/hospitals/'+encodeURIComponent(hospital_id)+'/profile')}
  catch(e){if(current(ctx)&&mine===hospitalSeq&&!(e instanceof SignedOut))$('hospital-page').replaceChildren(el('p',e.message||'This hospital page could not be loaded.'));return}
  if(!current(ctx)||mine!==hospitalSeq)return;
  let who=data(el('div',''));who.append(el('h3',h.name),el('p',h.city));
  const dl=el('dl','');
  const row=(k,v)=>{const d=el('dd',v||'Not listed');if(v)data(d);dl.append(el('dt',k),d)};   // the hospital's own words
  row('Address or directions',h.address);row('Contact number',h.contact_phone);row('Visiting hours',h.visiting_hours);
  const about=el('p',h.description||'The hospital has not written a description yet.');about.className='about';if(h.description)data(about);
  const list=el('div','');list.className='services';
  if(!h.services.length)list.append(el('p','The hospital has not listed any services yet.'));
  for(const v of h.services){
    const c=el('article','');c.className='item service';const left=el('div','');
    left.append(data(el('h4',v.name)));
    if(v.description)left.append(data(el('p',v.description)));
    if(v.where_and_hours)left.append(data(el('p','Where and when: '+v.where_and_hours)));
    if(v.how_to_avail)left.append(data(el('p','How to avail: '+v.how_to_avail)));
    // §22.3: a service is information, never something to book here.
    left.append(el('p','Ask the hospital about this service. It cannot be booked in this app.'));
    c.append(left);list.append(c);
  }
  const acts=el('div','');acts.className='acts';
  const doctors=el('button','Show doctors and appointments');doctors.onclick=()=>{if(current(ctx))show({hospital_id:h.hospital_id,label:h.name})};
  const close=el('button','Close hospital page');close.className='secondary';close.onclick=closeHospital;
  acts.append(doctors,close);
  $('hospital-page').replaceChildren(who,el('p',h.listing_note),about,dl,el('h4','Services'),list,
    meta(h.profile_updated_epoch?'Updated by the hospital '+day(h.profile_updated_epoch)+'.':'The hospital has not updated this page yet.'),acts);
  if(quiet)return;
  const s=$('hospital-section');if(s.scrollIntoView)s.scrollIntoView({block:'start'});
  const t=$('hospital-h');if(t.focus)t.focus();
}

/* ---- Directory (contract §7.5, §10.8, §10.9) ---- */
function renderDirectory(ctx,hospitals,physicians){
  $('hospitals').replaceChildren();$('physicians').replaceChildren();
  if(focus&&!focus.physician)physicians=physicians.filter(p=>p.hospital_id===focus.hospital_id);
  if(!hospitals.length)$('hospitals').append(el('p','No hospitals match this specialty or city.'));
  for(let h of hospitals){
    const st=el('div','');st.className='stats';
    for(const [n,t] of [[h.physician_count,h.physician_count===1?'doctor':'doctors'],[h.slots_available,h.slots_available===1?'open appointment':'open appointments']]){let d=el('div','');d.append(el('b',String(n)),el('span',t));st.append(d)}
    let [c,b]=card(h.name,h.city,[h.specialties.length?wrap('chips',...h.specialties.map(x=>data(chip(x,'brand')))):el('p','No listed specialties'),
      st,unconfirmed(h.slots_unconfirmed),meta(modeText(h)),meta('HMO coverage: '+NV)],'Show doctors and appointments','Show doctors and appointments at '+h.name,'hospital');
    b.onclick=()=>{if(current(ctx))show({hospital_id:h.id,label:h.name})};
    let pg=el('button','Hospital page');pg.className='secondary';pg.setAttribute('aria-label','Hospital page of '+h.name+': its services and contact details');
    pg.onclick=()=>{if(current(ctx))openHospital(ctx,h.id)};b.parentNode?b.parentNode.append(pg):c.append(pg);
    $('hospitals').append(c);
  }
  if(!physicians.length)$('physicians').append(el('p',focus?'No doctors listed at '+focus.label+' for this search.':'No doctors match this specialty or city.'));
  for(let p of physicians){
    const open=p.slots_available?plural(p.slots_available,'open appointment','open appointments'):'No open appointments listed';
    const listed=p.listed_by?'Listed by '+p.listed_by+(p.listing_updated_epoch?', updated '+day(p.listing_updated_epoch):''):null;
    let [c,b]=card(p.name,p.specialty,[data(el('p',p.hospital+' · '+p.city)),
      wrap('chips',chip(p.fee_php_min==null?fee(null):fee(p.fee_php_min,p.fee_php_max),p.fee_php_min==null?'':'brand'),chip(open)),
      unconfirmed(p.slots_unconfirmed),meta(listed,'HMO coverage: '+NV)],'Show appointments','Show appointments with '+p.name+' at '+p.hospital,'doctor');
    b.onclick=()=>{if(current(ctx))show({hospital_id:p.hospital_id,physician:p.name,specialty:p.specialty,label:p.name+' at '+p.hospital})};
    let v=el('button','View profile');v.className='secondary';v.setAttribute('aria-label','View profile of '+p.name+' at '+p.hospital);
    v.onclick=()=>{if(current(ctx))openProfile(ctx,p.hospital_id,p.id)};
    b.parentNode?b.parentNode.append(v):c.append(v);
    {
      const sv=saveButton(ctx,p.hospital_id,p.id,p.name+' at '+p.hospital);b.parentNode?b.parentNode.append(sv):c.append(sv);   // §12.3: a waitlist is per doctor at a hospital, never a reservation
      let w=action(ctx,'Notify me when a time opens',async()=>{
        const e=await req(ctx,'/waitlist','POST',{hospital_id:p.hospital_id,physician_id:p.id,idempotency_key:crypto.randomUUID()});
        return 'You are on the waitlist for '+p.name+' at '+p.hospital+'. When a time opens you get a message in this app. It is not a booking.'+
          (e.open_slots?' '+plural(e.open_slots,'time is','times are')+' open now.':'');
      },false,'Notify me when a time opens with '+p.name+' at '+p.hospital);
      w.className='secondary';b.parentNode?b.parentNode.append(w):c.append(w);
    }
    $('physicians').append(c);
  }
}
async function loadDirectory(ctx){
  // Independent of slots/bookings: a slow directory never delays or overwrites the booking view.
  $('hospitals').replaceChildren(el('p','Loading hospitals…'));$('physicians').replaceChildren(el('p','Loading doctors…'));
  const q='?specialty='+encodeURIComponent(ctx.specialty)+'&city='+encodeURIComponent(ctx.city);
  try{
    const [hospitals,physicians]=await Promise.all([req(ctx,'/hospitals'+q),req(ctx,'/physicians'+q)]);
    if(current(ctx))renderDirectory(ctx,hospitals,physicians);
  }catch(e){
    if(!current(ctx))return;
    $('hospitals').replaceChildren(el('p','Hospitals could not be loaded.'));$('physicians').replaceChildren(el('p','Doctors could not be loaded.'));
  }
}

/* ---- Appointments ---- */
function focused(slots){
  $('focus').hidden=!focus;
  if(!focus)return slots;
  $('focus-text').textContent='Showing appointments for '+focus.label+' only.';
  // Name + specialty identify one active listing at a hospital (§10.4 forbids active duplicates).
  return slots.filter(s=>s.hospital_id===focus.hospital_id&&(!focus.physician||(s.physician===focus.physician&&(!focus.specialty||s.specialty===focus.specialty))));
}
const AVAIL={available:'Open for booking',unavailable:'Unavailable — already booked or being booked',unconfirmed:'Schedule unconfirmed — needs provider confirmation, cannot be held yet'};
let dayPick=null;   // N14: the day chosen in the date strip; null shows every day
const epochOf=iso=>iso?Date.parse(iso)/1000:null;
const dayKey=s=>{const e=epochOf(s.starts_at);if(e==null)return 'tbc';const m=manila(e);return m.y+'-'+m.mo+'-'+m.d};
const partOf=s=>{const e=epochOf(s.starts_at);if(e==null)return 'Time to be confirmed';const h=Number(manila(e).hm.slice(0,2));return h<12?'Morning':h<17?'Afternoon':'Evening'};
function renderDays(slots){
  const days=[];for(const s of slots){const k=dayKey(s);let d=days.find(x=>x.k===k);if(!d){d={k,first:s,n:0};days.push(d)}if(s.availability==='available')d.n++}
  if(dayPick&&!days.some(d=>d.k===dayPick))dayPick=null;
  $('days').replaceChildren();$('days').hidden=days.length<2;
  const pick=(k)=>()=>{dayPick=k;renderSlotList(lastSlots.ctx,lastSlots.slots)};
  const all=el('button','');all.className='day';all.k='all';if(all.dataset)all.dataset.k='all';all.setAttribute('aria-pressed',String(dayPick===null));
  all.append(el('small','All days '),el('b','· '),el('span',plural(slots.filter(s=>s.availability==='available').length,'open','open')));all.onclick=pick(null);$('days').append(all);
  for(const d of days){
    const b=el('button','');b.className='day';b.k=d.k;if(b.dataset)b.dataset.k=d.k;b.setAttribute('aria-pressed',String(dayPick===d.k));
    const e=epochOf(d.first.starts_at);
    if(e==null)b.append(el('small','Date '),el('b','TBC '),el('span',d.n+' open'));
    else{const m=manila(e);b.append(el('small',m.wd+' '),el('b',m.d+' '),el('span',m.mo+' · '+d.n+' open'))}
    b.onclick=pick(d.k);$('days').append(b);
  }
}
let lastSlots={ctx:null,slots:[]};
function renderSlots(ctx,slots){
  // Chronological, so each day and part of the day is one group; a time not yet published goes last.
  slots=focused(slots).slice().sort((a,b)=>(a.starts_at==null)-(b.starts_at==null)||String(a.starts_at).localeCompare(String(b.starts_at)));lastSlots={ctx,slots};
  renderDays(slots);renderSlotList(ctx,slots);
}
function renderSlotList(ctx,slots){
  if(!ctx||!current(ctx))return;
  for(const b of $('days').children)if(b.setAttribute)b.setAttribute('aria-pressed',String((b.dataset?b.dataset.k:b.k)===(dayPick===null?'all':dayPick)));
  $('slots').replaceChildren();
  if(!slots.length)$('slots').append(el('p',focus?'No open appointments for '+focus.label+'. Show all appointments or try another search.':'No matching appointments. Try another specialty or city.'));
  let lastDay=null,lastPart=null;
  for(let s of slots.filter(x=>dayPick===null||dayKey(x)===dayPick)){
    const k=dayKey(s),e=epochOf(s.starts_at);
    if(k!==lastDay){let h=el('h3',e==null?'Date to be confirmed':when(e).slice(0,-6));h.className='dayhead';$('slots').append(h);lastDay=k;lastPart=null}
    const part=partOf(s);if(part!==lastPart&&e!=null){let h=el('p',part);h.className='part';$('slots').append(h);lastPart=part}
    let row=el('article','');row.className='item slot';row.setAttribute('data-availability',s.availability);
    let t=el('div','');t.className='t';t.append(el('span',e==null?'—':manila(e).hm));
    let left=el('div','');
    let st=el('span',AVAIL[s.availability]||s.availability);st.className='avail '+s.availability;
    left.append(data(el('h3',s.physician+' — '+s.specialty)),data(el('p',s.hospital+' · '+s.city)),el('p',s.time_label+' · '+(s.fee_php==null?'Fee unknown':'₱'+s.fee_php)+' · HMO unknown'),st);
    row.append(t,left);
    if(ctx.role==='patient')row.append(wrap('ops',action(ctx,'Book this time',()=>book(ctx,s.id),s.availability!=='available','Book this time with '+s.physician+', '+s.time_label)));
    $('slots').append(row);
  }
}


const CANCEL_WORDS={doctor_unavailable:'the doctor is not available',clinic_closed:'the clinic is closed',hospital_emergency:'a hospital emergency',holiday:'a holiday',other:'a hospital scheduling change'};
/* ---- Waitlist, simulated messages and reminders (contract §12; A17, A18) ---- */
const WAIT={waiting:'Waiting for a time',booked:'Ended: you held a time with this doctor',left:'You left this waitlist',closed:'Closed: the doctor is no longer taking bookings here'};
const KIND={waitlist_offer:'A time opened',waitlist_closed:'Waitlist closed',reminder_24h:'Appointment reminder',hospital_cancel:'Cancelled by the hospital',queue_day_cancel:'Cancelled by the hospital'};
function renderWaitlist(ctx,entries,msgs){
  $('waitlist').replaceChildren();$('messages').replaceChildren();
  // An empty section only pushes search further down a phone screen; it appears once there is something in it.
  $('waitlist-section').hidden=!entries.length&&!msgs.length;
  if(!entries.length)$('waitlist').append(el('p','You are not on any waitlist. Use "Notify me when a time opens" on a doctor.'));
  for(const w of entries){
    let row=el('article','');row.className='item';let left=el('div','');
    left.append(data(el('h4',w.physician+' at '+w.hospital)),el('p',WAIT[w.state]||w.state));
    if(w.state==='waiting'&&w.open_slots)left.append(el('p',plural(w.open_slots,'time is','times are')+' open now: see Available appointments.'));
    row.append(left);
    if(w.state==='waiting'){
      let ops=el('div','');ops.className='ops';
      ops.append(action(ctx,'Leave waitlist',async()=>{await req(ctx,'/waitlist/'+w.id+'/leave','POST');return 'You left the waitlist for '+w.physician+' at '+w.hospital+'.'},
        false,'Leave waitlist for '+w.physician+' at '+w.hospital));
      row.append(ops);
    }
    $('waitlist').append(row);
  }
  if(!msgs.length)$('messages').append(el('p','No messages yet.'));
  for(const m of msgs){
    let row=el('article','');row.className='item';let left=el('div','');
    left.append(el('h4',KIND[m.kind]||m.kind),data(el('p',m.body)),el('p','Simulated message, not sent by SMS or e-mail · '+when(m.created)));
    row.append(left);$('messages').append(row);
  }
}
async function loadWaitlist(ctx){
  $('waitlist').replaceChildren(el('p','Loading waitlist…'));$('messages').replaceChildren(el('p','Loading messages…'));
  try{
    const [entries,msgs]=await Promise.all([req(ctx,'/waitlist'),req(ctx,'/messages')]);
    if(current(ctx))renderWaitlist(ctx,entries,msgs);
  }catch(e){
    if(!current(ctx))return;
    $('waitlist').replaceChildren(el('p','The waitlist could not be loaded.'));$('messages').replaceChildren(el('p','Messages could not be loaded.'));
  }
}
/* ---- §15 Virtual OPD queue (government hospitals): patient numbers and the hospital desk ---- */
function queueNotice(text){$('queue-notice').replaceChildren(el('span',text))}
async function loadQueue(ctx,quiet=false){
  queueCtx=ctx;
  // Every load takes a number; a reply that is not from the latest load is stale and is dropped (Codex #106).
  const seq=++queueSeq,latest=()=>seq===queueSeq&&current(ctx);
  queueBusy=true;
  if(!quiet){queueSeen='';$('queue-mine').replaceChildren(el('p','Loading…'));$('queue-clinics').replaceChildren()}
  try{
    {
      $('queue-sub').textContent='Take a number for a hospital outpatient clinic instead of lining up early.';
      queueNotice('A number is not an appointment time. Watch "Now serving" and go when your number is near. Some numbers are kept for people who come without a phone. Bring what the clinic asks for.');
      const [mine,hosps]=await Promise.all([req(ctx,'/queue/tickets'),req(ctx,'/hospitals')]);
      const days=[manilaDay(),manilaDay(1)];
      const lists=await Promise.all(hosps.flatMap(h=>days.map(d=>req(ctx,'/hospitals/'+encodeURIComponent(h.id)+'/clinics?date='+d).then(cs=>cs.map(c=>({...c,hospital:h.name}))))));
      if(latest()&&changed([mine,lists]))renderQueuePatient(ctx,mine,lists.flat());
    }
    if(latest())queueStamp();
  }catch(e){
    if(!latest()||e instanceof SignedOut)return;
    if(quiet){queueStamp('Could not update just now; will try again.');return}   // keep the last good view
    $('queue-mine').replaceChildren(el('p','The queue could not be loaded.'));
  }finally{if(seq===queueSeq)queueBusy=false}
}
// Re-render only when the data changed, so a refresh never moves keyboard focus or the page for nothing.
function changed(data){const j=JSON.stringify(data);if(j===queueSeen)return false;queueSeen=j;return true}
function queueStamp(note){
  $('queue-updated').textContent=note||('Updated '+new Date().toLocaleTimeString('en-PH',{hour:'numeric',minute:'2-digit',second:'2-digit',timeZone:'Asia/Manila'})+'. This updates by itself every 20 seconds while the page is open.');
}
// Codex #106: "watch Now serving" only works if an open screen keeps up. Poll the queue alone, quietly, for the
// signed-in person; skip while the tab is hidden, while an action is in flight, or when the screen belongs to someone else.
if(typeof setInterval==='function')setInterval(()=>{
  const c=queueCtx;
  if(!c||!current(c)||$('queue-section').hidden||document.hidden)return;
  if(actionsInFlight||queueBusy)return;   // never rebuild under a click being answered, and never overlap a load still out
  loadQueue(c,true);
},20000);
// The one Manila-day rule on this screen, as the server's travel answer `past` (§15.1): a day before today has passed.
// Codex on #132 (5074500382): a number left `called` overnight must never tell its holder to go to yesterday's clinic.
const dayPassed=date=>date<manilaDay();
function ticketStatus(t){
  if(t.state==='cancelled'&&t.hospital_cancel_reason)   // §15.2: the hospital cancelled the clinic day
    return 'Cancelled by the hospital — '+(CANCEL_WORDS[t.hospital_cancel_reason]||'a hospital scheduling change')+'. Do not travel for this number.';
  const live=t.state==='waiting'||t.state==='called';
  if(live&&dayPassed(t.date))return 'This day has passed. Do not travel for this number.';
  const status={waiting:'Waiting',called:'Called — go to the clinic now',done:'Seen',no_show:'Marked absent',cancelled:'Cancelled'}[t.state]||t.state;
  return status+(t.state==='waiting'?'. Now serving: '+(t.now_serving??'not started yet')+'. Ahead of you: '+t.ahead+'.':'.');
}
function ticketLine(t){
  const lines=[el('strong','Number '+t.ticket_no),el('span',' · '+t.clinic.name+' · '+(t.clinic.hospital||'')+' · '+dayLabel(t.date))];
  const p=el('p','');p.append(...lines);
  const st=el('p',ticketStatus(t));
  return [p,st,el('p','Reference '+t.reference+' (show this at the desk)')];
}
// §15.1 (G2, PGH P1) before you travel. The server decides each day's answer (`travel`); these are its words.
const dateOnly=epoch=>{const m=manila(epoch);return m.d+' '+m.mo+' '+new Date(epoch*1000).toLocaleDateString('en-PH',{year:'numeric',timeZone:'Asia/Manila'})};
const TRAVEL={
  past:'This day has passed.',
  no_clinic:'No clinic on this day. Do not travel for this clinic.',
  closed:'Closed by the hospital for this day: no numbers, including walk-ins. Do not travel for this clinic.',
  full:'Full for app numbers. A few numbers are kept for walk-ins at the hospital, first come, first served; they may also run out.',
  not_open:null,   // needs the opening time: see travelText
  open:'Numbers are available. Get a number before you travel.'};
function travelText(c,d){return d.travel==='not_open'?'Do not travel yet. Numbers for this day open at '+c.opens_at+' the day before.':(TRAVEL[d.travel]||'Check with the hospital before you travel.')}
function requirementsLines(c){
  if(!c.requirements)return [el('p','The hospital has not listed what to bring. Ask the hospital before you travel.')];
  const out=[el('p','Bring: '+c.requirements)];
  const dated=typeof c.requirements_updated==='number';
  out.push(el('p',!dated?'The hospital has not dated this list. Check with the hospital before you travel.'
    :c.requirements_stale?'Last updated by the hospital on '+dateOnly(c.requirements_updated)+', more than 90 days ago. It may have changed: check with the hospital before you travel.'
    :'Last updated by the hospital on '+dateOnly(c.requirements_updated)+'.'));
  return out;
}
function renderQueuePatient(ctx,mine,clinics){
  const box=$('queue-mine');box.replaceChildren(el('h3','My numbers'));
  const live=mine.filter(t=>t.state==='waiting'||t.state==='called');
  if(!mine.length)box.append(el('p','You have no numbers. Choose a clinic below.'));
  for(const t of mine){
    const item=el('div','');item.className='card';item.append(...ticketLine(t));
    if(t.state==='waiting'&&!dayPassed(t.date))item.append(action(ctx,'Give up this number',async()=>{await req(ctx,'/queue/tickets/'+encodeURIComponent(t.id)+'/cancel','POST');return 'You gave up number '+t.ticket_no+'.'},false,'Give up this number: number '+t.ticket_no+', '+t.clinic.name));
    box.append(item);
  }
  const list=$('queue-clinics');list.replaceChildren(el('h3','Clinics'));
  const byId=new Map();for(const c of clinics){if(!byId.has(c.id))byId.set(c.id,{c,days:[]});byId.get(c.id).days.push(c)}
  if(!byId.size)list.append(el('p','No clinics take numbers yet.'));
  for(const {c,days} of byId.values()){
    const item=el('div','');item.className='card';
    item.append(data(el('h4',c.name+' · '+c.hospital)));
    item.append(el('h5','Before you travel'),...requirementsLines(c));
    for(const d of days){
      const have=live.some(t=>t.clinic.id===c.id&&t.date===d.date);
      // Codex on #132: the server's "no clinic" (or "past") outranks a held number; never tell a holder to travel to a
      // clinic that is not running. A day closed for new numbers still serves the numbers already issued.
      const note=have&&d.travel!=='no_clinic'&&d.travel!=='past'&&!dayPassed(d.date)?'You have a number for this day. Bring the items above and your reference.':travelText(c,d);
      const row=el('p',dayLabel(d.date)+': ');
      row.append(el('span',note));
      if(!have&&d.travel==='open')row.append(action(ctx,'Get a number',async()=>{
        const t=await issueOnce('app',c.id,d.date,key=>req(ctx,'/queue/tickets','POST',{clinic_id:c.id,date:d.date,idempotency_key:key}));
        return 'Your number is '+t.ticket_no+' for '+c.name+', '+dayLabel(t.date)+'. Reference '+t.reference+'.'},false,'Get a number for '+c.name+', '+dayLabel(d.date)));
      item.append(row);
    }
    list.append(item);
  }
}
let sideLoads=[];
async function refresh(successMessage=''){
  if(!session){clearWorkspace('Sign in to see this.');return}
  if(session.role!=='patient')return;   // refused in showWho; never load anything for it
  if(session.must_change_password){   // §2.8: nothing else works until the temporary password is replaced
    ++generation;clearWorkspace('Set your own password first.');$('appointments-section').hidden=$('bookings-section').hidden=true;
    message('Set your own password to continue.',false);return}
  const ctx={generation:++generation,persona:session.persona,role:session.role,tenant:session.tenant,specialty:$('specialty').value,city:$('city').value};
  timers=[];
  // Remove old identities, query results and controls before making network requests.
  $('slots').replaceChildren(el('p','Loading appointments…'));
  $('bookings').replaceChildren(el('p','Loading bookings…'));
  $('waitlist').replaceChildren();$('messages').replaceChildren();$('queue-mine').replaceChildren();$('queue-clinics').replaceChildren();
  // Saved doctors and an open profile belong to the person who opened them: cleared on every refresh and identity change.
  saveButtons=[];$('saved').replaceChildren();$('saved-section').hidden=true;
  if($('profile').persona!==ctx.persona){++profileSeq;$('profile-section').hidden=true;$('profile').replaceChildren();$('profile').open=null;closeHospital()}
  $('profile').persona=ctx.persona;
  $('appointments-section').hidden=$('bookings-section').hidden=false;
  showView();
  const shown=successMessage||'Loading…';message(shown);
  // Replace only our own placeholder: a message written meanwhile (a download saved, an action's result) stays (DA-174).
  // Compared by count, not text, so a translated placeholder still clears (DA-179).
  const mine=msgSeq;const settle=t=>{if(msgSeq===mine)message(t)};
  // Not awaited here (a slow list never delays the booking view), but kept so a scroll can wait for the layout to settle.
  sideLoads=[loadDirectory(ctx),loadWaitlist(ctx),loadSaved(ctx),loadQueue(ctx)];
  // Same person: rebuild the open profile and hospital page in this context, so their actions work and stay current.
  const op=$('profile').open;if(op&&!$('profile-section').hidden)sideLoads.push(openProfile(ctx,op.hospital_id,op.pid,true));
  const oh=$('hospital-page').open;if(oh&&!$('hospital-section').hidden)sideLoads.push(openHospital(ctx,oh,true));
  try{
    const slots=await req(ctx,'/slots?specialty='+encodeURIComponent(ctx.specialty)+'&city='+encodeURIComponent(ctx.city));
    if(!current(ctx))return;
    const bookings=await req(ctx,'/bookings');
    if(!current(ctx))return;
    // Render only after both responses belong to the same active context.
    renderSlots(ctx,slots);renderBookings(ctx,bookings,slots);
    if(!current(ctx))return;   // an ended countdown may already have started a newer refresh
    // A countdown only prompts a check; the message reports the server's state (a hold may have been confirmed meanwhile).
    const checked=bookings.filter(b=>expiryCheck.has(b.id)&&b.state!=='held');for(const b of checked)expiryCheck.delete(b.id);
    const note=checked.map(b=>b.state==='expired'?'Booking was not finished in time, so the time was released.':b.state==='confirmed'?'Your booking is confirmed.':b.state==='requested'?'Your request was sent to the hospital.':'')
      .find(Boolean);
    if(note)message(note);else settle(successMessage);
  }catch(e){
    if(!current(ctx)||e instanceof SignedOut)return;
    $('slots').replaceChildren(el('p','Appointments could not be loaded.'));
    $('bookings').replaceChildren(el('p','Bookings could not be loaded.'));
    message(e.message,true);
  }
}
// A search brings the results into view, once the sections around them have loaded, so they do not jump after the scroll.
$('search').onclick=()=>{focus=null;setView('care');refresh().then(()=>Promise.all(sideLoads)).then(()=>{const d=$('directory-section');if(d&&d.scrollIntoView&&!d.hidden)d.scrollIntoView({block:'start'})})};
$('focus-clear').onclick=()=>{focus=null;refresh()};
// Choosing a persona signs in as that persona. Locally that happens at once; hosted mode waits for
// the passcode and the Sign in button.
$('persona').onchange=()=>{focus=null;if(authMode==='local')signIn($('persona').value);else{++signinSeq;signedOut(signInPrompt());$('msg').className=''}};
$('signin').onclick=()=>{focus=null;signIn($('persona').value)};
$('signout').onclick=()=>{focus=null;signOut()};
// Front page (DA-72): each button signs in as a demo persona and goes to the part of the app it names.
// DA-214: the sticky header is taller on a phone (two rows), so a jump to a section used to stop with its title under it.
// Keep --header-h equal to the header's real height; the sections' scroll-margin-top reads it.
(function headerHeight(){
  const h=typeof document.querySelector==='function'?document.querySelector('header'):null;
  if(!h||!document.documentElement||!document.documentElement.style)return;
  const set=()=>document.documentElement.style.setProperty('--header-h',h.offsetHeight+'px');
  set();if(typeof ResizeObserver==='function')new ResizeObserver(set).observe(h);
})();
const toApp=id=>{const n=$(id);if(n&&n.scrollIntoView)n.scrollIntoView({block:'start'})};
function tryAs(persona,specialty,target){
  focus=null;$('persona').value=persona;if(specialty!==undefined){$('specialty').value=specialty;$('city').value=''}
  // Hosted: like choosing in the dropdown, this cancels any sign-in in flight so the latest choice wins (Codex, #79).
  if(authMode==='hosted'){++signinSeq;homeOpen=false;signedOut(signInPrompt());$('msg').className='';
    if($('passcode').focus)$('passcode').focus();toApp('passcode-wrap');return}
  if(session&&session.persona===persona){homeOpen=false;showWho();refresh().then(()=>toApp(target));return}
  signIn(persona);signinChain.then(()=>toApp(target));
}
$('try-patient').onclick=$('try-patient-2').onclick=()=>tryAs('patient-a',undefined,'workspace');
$('try-how').onclick=()=>toApp('how-h');
$('spec-cardiology').onclick=()=>tryAs('patient-a','Cardiology','directory-section');
$('spec-pediatrics').onclick=()=>tryAs('patient-a','Pediatrics','directory-section');
$('spec-internal-medicine').onclick=()=>tryAs('patient-a','Internal Medicine','directory-section');
$('spec-all').onclick=()=>tryAs('patient-a','','directory-section');
$('home-open').onclick=$('tab-home').onclick=()=>{homeOpen=true;showWho();toApp('home')};
const leaveHome=()=>{if(homeOpen){homeOpen=false;showWho()}};
$('nav-find').onclick=$('tab-find').onclick=()=>{leaveHome();setView('care');toApp('directory-section')};
$('nav-bookings').onclick=$('tab-bookings').onclick=()=>{leaveHome();setView('care');toApp('bookings-section')};
$('tab-account').onclick=()=>{leaveHome();if(demoPersonas){toApp('account');if($('persona').focus)$('persona').focus()}else{$('acct-panel').open=true;toApp('acct-panel');if($('acct-login').focus)$('acct-login').focus()}};
/* ---- Views (ADR-0004 D2): doctors and appointments first; the OPD queue is a secondary view ---- */
let view='care';
function showView(){
  const q=view==='queue';
  $('care').hidden=q;$('queue-section').hidden=!q;
  $('view-care').setAttribute('aria-pressed',String(!q));$('view-queue').setAttribute('aria-pressed',String(q));
  $('view-care').className=q?'secondary':'';$('view-queue').className=q?'':'secondary';
}
function setView(v){view=v;showView();if(v==='queue'&&queueCtx&&current(queueCtx))loadQueue(queueCtx,true)}
$('view-care').onclick=()=>setView('care');
$('view-queue').onclick=()=>{setView('queue');toApp('views')};
// "For hospitals" (ADR-0004 D2) is the one way from this app to the hospital apps. A patient signed in here is signed
// out first, so no patient session ever reaches the hospital door.
$('for-hospitals').onclick=e=>{
  if(!session&&!pendingSignIn)return;   // signed out: the link simply opens
  if(e&&e.preventDefault)e.preventDefault();
  const to=$('for-hospitals').href;signOut().then(()=>{if(loc&&loc.assign)loc.assign(to)});
};
initTheme();loadLanguage();initEmergency();   // N16 theme, §21 Filipino table, emergency panel (app/ui/core.js)
