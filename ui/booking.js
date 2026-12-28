/* TrenovaHealth shared booking cards (ADR-0004 D1, TH-D8-L1): the booking states, countdown and the booking card with
   its actions, for every role that lists bookings. Moved verbatim from app/index.html; loaded after core.js and before
   the entry's script. Uses the entry's refresh(), timers, heldFor, expiryRefreshed/expiryCheck and CANCEL_WORDS at call
   time. What each role may see is decided by the server's allow-lists (directive #11); this only draws what it is sent. */
/* ---- Bookings: states, countdown, reschedule, cancel (A06, A09, A10, A14, A15) ---- */
// §6a (G1b, DA-126): a hold is only the 2-minute checkout. Submitting it either confirms at once (hospitals that confirm
// automatically) or sends a request the hospital answers within its stated window. Nothing waits on a 2-minute staff race.
const STATE={held:'Not booked yet — finish booking to keep this time',requested:'Requested — waiting for the hospital to answer',
  confirmed:'Confirmed',canceled:'Cancelled — the time was released',expired:'Not booked — the 2-minute hold ran out and the time was released',
  unanswered:'Not answered — the hospital did not reply in time, so the time was released. Please book another time.',
  rescheduled:'Moved to another time (see the new booking)'};
// §4a (G1b-2): what happened at the visit. Staff record it; the server is the authority on what is allowed when.
const VISIT={arrived:'Arrived — checked in at the desk',seen:'Seen by the doctor',no_show:'Did not attend'};
const VISIT_PATIENT={...VISIT,no_show:'Recorded as not attended. If this is wrong, tell the hospital desk.'};
const VISIT_NEXT={'':['arrived','seen','no_show'],arrived:['seen'],no_show:['arrived','seen'],seen:[]};
const VISIT_BUTTON={arrived:'Arrived',seen:'Seen',no_show:'No-show'};
function visitActions(ctx,item){
  const start=item.starts_at==null?null:Date.parse(item.starts_at)/1000, now=Date.now()/1000;
  // A screen left open must offer a button when its window opens: refresh at the next boundary (at most 6 h ahead,
  // then re-checked), so a desk never waits for a manual reload to record No-show (Codex #109).
  const next=start==null?null:[start-2*3600,start].find(t=>t>now);
  if(next!=null&&typeof setTimeout==='function'){
    const ms=Math.min((next-now)*1000+500,6*3600e3);
    if(!visitTimer||Date.now()+ms<visitDue){
      if(visitTimer&&typeof clearTimeout==='function')clearTimeout(visitTimer);
      visitDue=Date.now()+ms;visitTimer=setTimeout(()=>{visitTimer=null;if(current(ctx))refresh()},ms);
    }
  }
  if(start==null||now<start-2*3600)return [];   // the window opens 2 hours before the appointment
  return VISIT_NEXT[item.attendance||''].filter(a=>a!=='no_show'||now>=start).map(a=>action(ctx,VISIT_BUTTON[a],async()=>{
    await req(ctx,'/bookings/'+item.id+'/attendance','POST',{status:a});return 'Recorded: '+VISIT[a].toLowerCase()+'.'},false,'Record booking '+item.id.slice(0,8)+' as '+VISIT_BUTTON[a].toLowerCase()));
}
const SECRETARY_NOTICE='If the doctor has a secretary, they will see your name and number to manage this appointment.';
const STAFF_STATE={held:'Patient is still booking (2-minute hold)',requested:'Request — confirm or decline before the deadline'};
function modeText(h){return h.booking_mode==='request'
  ?'Bookings are requests: the hospital answers within '+plural(h.confirm_window_hours,'hour','hours')+' (or before the appointment)'
  :'Open times are confirmed as soon as you book'}
function submittedText(b){return b.state==='confirmed'?'Booked. Your appointment is confirmed.'
  :'Request sent. The hospital will answer by '+when(b.expires)+'. Do not travel until it is confirmed. If the hospital does not answer, the time is released and you can book another.'}
// One click books: hold (the key is kept until the server answers, so a lost reply is retried safely), then submit.
// The held booking's id is kept until submit gets a server answer, so clicking again after a lost submit reply
// finishes the same booking (submit is idempotent) instead of trying to hold the time a second time (Codex #108).
async function book(ctx,slotId){
  let bid=heldFor.get(slotId);
  if(!bid){
    bid=(await issueOnce('hold',slotId,'',key=>req(ctx,'/bookings/hold','POST',{slot_id:slotId,idempotency_key:key}))).id;
    if(!current(ctx))return;   // the person changed while the hold was in flight: never submit on their behalf
    heldFor.set(slotId,bid);
  }
  try{const b=await req(ctx,'/bookings/'+bid+'/submit','POST');heldFor.delete(slotId);return submittedText(b)}
  catch(e){
    if(e&&e.status){heldFor.delete(slotId);throw e}   // the server answered: nothing to finish
    throw Error('The connection dropped before your booking was finished. The time is held for you for 2 minutes: press the button again to finish booking.');
  }
}
const clock=sec=>Math.floor(sec/60)+':'+String(Math.floor(sec%60)).padStart(2,'0');
function countdown(ctx,item){
  if(item.state!=='held'||typeof item.expires!=='number')return null;
  let p=el('p','');p.className='state-held';
  const t={ctx,node:p,expires:item.expires,id:item.id};
  paint(t);timers.push(t);return p;
}
function paint(t){
  const left=t.expires-Date.now()/1000;
  if(left>0){t.node.textContent='This time is held for you for '+clock(left)+'.';return}
  t.node.textContent='The hold ran out — checking…';
  if(!expiryRefreshed.has(t.id)){expiryRefreshed.add(t.id);expiryCheck.add(t.id);if(current(t.ctx))refresh()}
}
if(typeof setInterval==='function')setInterval(()=>{for(const t of timers)if(current(t.ctx))paint(t)},1000);
const LIVE=['held','requested','confirmed'];
function bookingRow(ctx,item,slots){
  // §14: a doctor's secretary works the same desk actions as staff, for their assigned doctors only (the server decides).
  const patient=ctx.role==='patient', staff=ctx.role==='staff'||ctx.role==='secretary', secretary=ctx.role==='secretary', doctor=ctx.role==='doctor';
  let row=el('article','');row.className='item booking '+item.state;
  let left=el('div','');
  // §9.8 (G9): a day the hospital cancelled says so, with the reason in words.
  let st=el('p',item.state==='canceled'&&item.hospital_cancel_reason?'Cancelled by the hospital — '+(CANCEL_WORDS[item.hospital_cancel_reason]||'a hospital scheduling change')+'. Please book another time.'
    :(staff&&STAFF_STATE[item.state])||(doctor&&DOCTOR_STATE[item.state])||STATE[item.state]||item.state);
  st.className=item.state==='held'||item.state==='requested'?'state-held':item.state==='confirmed'?'state-confirmed':'state-ended';
  // §4: the booking carries its own appointment, so it reads correctly whatever is being searched for.
  // DA-212: the heading is the appointment only; the state is said once, in words, by the line below (STATE, STAFF_STATE...).
  // DA-216: a booking the desk or a secretary sees with a name comes without its specialty; the card says "Appointment".
  left.append(el('h3',item.specialty||'Appointment'),el('p',(item.physician||'Doctor not listed')+' · '+(item.hospital||item.hospital_id)+' · '+(item.time_label||'Time not published')),st);
  // Owner amendment (27 Dec, check-in; §2.7): the desk sees who a confirmed visit is for. The server sends the name
  // for confirmed bookings only, and logs each list that shows names.
  if(staff&&item.patient_name){let n=el('p','Patient: '+item.patient_name);n.className='patient-name';left.append(n)}
  // §14: the secretary also gets the number, to call the patient about this appointment. Each view is logged.
  if(secretary&&item.patient_name)left.append(el('p','Mobile: '+(item.patient_contact||'No number on file')));
  // §19: the treating doctor sees who their own requested and confirmed bookings are for. Each view is logged.
  if(doctor&&item.patient_name){let n=el('p','Patient: '+item.patient_name);n.className='patient-name';left.append(n,el('p','Mobile: '+(item.patient_contact||'No number on file')))}
  const cd=countdown(ctx,item);if(cd)left.append(cd);
  if(item.attendance){let v=el('p',(patient?VISIT_PATIENT:VISIT)[item.attendance]||item.attendance);v.className=item.attendance==='no_show'?'state-ended':'state-confirmed';left.append(v)}
  if(item.state==='requested'&&typeof item.expires==='number')left.append(el('p',(staff?'Answer by ':doctor?'Your desk answers by ':'The hospital will answer by ')+when(item.expires)+'.'+(patient?' Do not travel until it is confirmed.':'')));
  let ref=el('p','Reference '+item.id.slice(0,8)+' · '+item.slot_id);ref.className='ref';left.append(ref);   // slot id matches the staff schedule
  row.append(left);
  let ops=el('div','');ops.className='ops';
  if(patient&&LIVE.includes(item.state)&&!item.attendance){let t=el('p',SECRETARY_NOTICE);t.className='ref';left.append(t)}   // §14 transparency
  if(patient&&item.state==='held')ops.append(action(ctx,'Finish booking',async()=>submittedText(await req(ctx,'/bookings/'+item.id+'/submit','POST')),false,'Finish booking '+item.id.slice(0,8)));
  if(staff&&item.state==='requested')ops.append(action(ctx,'Confirm',async()=>{await req(ctx,'/bookings/'+item.id+'/confirm','POST');return 'Booking confirmed. The patient now sees it as confirmed.'},false,'Confirm booking '+item.id.slice(0,8)),
    action(ctx,'Decline',async()=>{await req(ctx,'/bookings/'+item.id+'/cancel','POST');return 'Request declined. The time is open again.'},false,'Decline booking '+item.id.slice(0,8)));
  if((staff||doctor)&&item.state==='confirmed')ops.append(...visitActions(ctx,item));   // §19: a doctor records visits, never confirms or cancels
  if(!doctor&&LIVE.includes(item.state)&&!item.attendance&&!(staff&&item.state==='requested'))ops.append(action(ctx,'Cancel',async()=>{await req(ctx,'/bookings/'+item.id+'/cancel','POST');return 'Booking cancelled. The time is open again.'},false,'Cancel booking '+item.id.slice(0,8)));
  const past=item.starts_at!=null&&Date.parse(item.starts_at)<=Date.now();   // a visit that has happened cannot be moved (#84)
  if(patient&&LIVE.includes(item.state)&&past&&!item.attendance)ops.append(el('p','This appointment time has passed.'));
  if(patient&&LIVE.includes(item.state)&&!past&&!item.attendance){
    const targets=slots.filter(x=>x.availability==='available'&&x.id!==item.slot_id);
    if(targets.length){
      const pick=dataOptions(select(targets.map(x=>[x.id,x.physician+' · '+x.time_label+' · '+x.hospital])));
      pick.setAttribute('aria-label','New time for booking '+item.id.slice(0,8));
      ops.append(field('Change to',pick),action(ctx,'Move booking',async()=>{
        // DA-260 (Codex #132): the key is kept for this booking and new time until the server answers, so a retry
        // after a lost reply replays the move that already happened instead of being refused for the moved booking.
        const to=pick.value;let r;
        try{r=await issueOnce('move',item.id,to,key=>req(ctx,'/bookings/'+item.id+'/reschedule','POST',{slot_id:to,idempotency_key:key}))}
        catch(e){
          // A refusal means this card may be out of date (the booking was already moved, the time was taken):
          // reload the list from the server, then show the server's reason.
          if(!(e&&e.status)||!current(ctx))throw e;
          await refresh();if(session&&session.persona===ctx.persona)message(e.message,true);return;
        }
        return r.booking.state==='held'?'Moved. Finish booking to keep the new time; your old time was released.':'Moved; your old time was released. '+submittedText(r.booking)},false,'Move booking '+item.id.slice(0,8)+' to the selected time'));
    }else ops.append(el('p','No other open times to move to.'));
  }
  row.append(ops);return row;
}
// Soonest appointment first; a booking with no published time goes last (never guessed).
const bySoonest=(a,b)=>(a.starts_at==null)-(b.starts_at==null)||String(a.starts_at).localeCompare(String(b.starts_at))||a.id.localeCompare(b.id);
function renderBookings(ctx,bookings,slots){
  $('bookings').replaceChildren();
  if(ctx.role!=='patient'){   // staff keep one list, newest first (§4 order); a doctor's patients come soonest first (§19)
    if(!bookings.length)$('bookings').append(el('p',ctx.role==='secretary'?'No bookings for your doctors.':ctx.role==='doctor'?'No bookings with you yet.':'No bookings for this persona.'));
    for(const item of ctx.role==='doctor'?[...bookings].sort(bySoonest):bookings)$('bookings').append(bookingRow(ctx,item,slots));
    return;
  }
  // #58: patients see what is coming first; ended bookings are kept but out of the way.
  // DA-212: a visit with attendance recorded (arrived, seen, no-show) has happened, so it is past, not upcoming.
  const ahead=b=>LIVE.includes(b.state)&&!b.attendance;
  const upcoming=bookings.filter(ahead).sort(bySoonest);
  const past=bookings.filter(b=>!ahead(b));   // API order: newest first
  const up=el('section','');up.setAttribute('aria-labelledby','upcoming-h');
  const uh=el('h3','Upcoming');uh.setAttribute('id','upcoming-h');up.append(uh);
  if(!upcoming.length)up.append(el('p','No upcoming bookings.'));
  for(const item of upcoming)up.append(bookingRow(ctx,item,slots));
  $('bookings').append(up);
  if(past.length){
    const d=el('details','');d.setAttribute('id','past-bookings');
    // DA-212: a visit recorded in the last 24 hours opens the group, so the patient sees what was recorded without a search.
    if(past.some(b=>b.attendance&&typeof b.attendance_at==='number'&&Date.now()/1000-b.attendance_at<86400))d.open=true;
    d.append(el('summary','Past bookings ('+past.length+')'));
    for(const item of past)d.append(bookingRow(ctx,item,slots));
    $('bookings').append(d);
  }
}
