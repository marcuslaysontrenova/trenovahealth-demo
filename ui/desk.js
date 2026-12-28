/* TrenovaHealth hospital desk cards (TH-D8-L2, DA-274): the booking cards and visit buttons of scheduling staff, a
   doctor's secretary and a doctor, and the hospital personas' names. Loaded only by the temporary hospital page
   (app/index.html, served at /portal/) after core.js and booking.js; the patient app (app/patient.html) never loads it,
   and tests/test_patient_bundle.py fails if it does. Moves to the appointments app in TH-D8-L3b. Uses the page's
   refresh(), visitTimer/visitDue and DOCTOR_STATE at call time. The server's allow-lists decide what each role is sent
   (directive #11); this only draws it. */
// DA-211: every hospital demo persona has its name here, so no one reads "Signed in as your account".
Object.assign(PERSONA_NAMES,{'desk-north':'North appointments desk','desk-central':'Central appointments desk','admin-north':'North hospital admin','admin-central':'Central hospital admin','secretary-north':'North doctor\'s secretary','doctor-north':'North doctor (Dr. Demo A)'});
const STAFF_STATE={held:'Patient is still booking (2-minute hold)',requested:'Request — confirm or decline before the deadline'};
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
function deskBookingRow(ctx,item){
  // §14: a doctor's secretary works the same desk actions as staff, for their assigned doctors only (the server decides).
  const staff=ctx.role==='desk'||ctx.role==='secretary', secretary=ctx.role==='secretary', doctor=ctx.role==='doctor';
  const {row,left}=bookingCard(item,(staff&&STAFF_STATE[item.state])||(doctor&&DOCTOR_STATE[item.state]));
  // Owner amendment (27 Dec, check-in; §2.7): the desk sees who a confirmed visit is for. The server sends the name
  // for confirmed bookings only, and logs each list that shows names.
  if(staff&&item.patient_name){let n=el('p','Patient: '+item.patient_name);n.className='patient-name';left.append(n)}
  // §14: the secretary also gets the number, to call the patient about this appointment. Each view is logged.
  if(secretary&&item.patient_name)left.append(el('p','Mobile: '+(item.patient_contact||'No number on file')));
  // §19: the treating doctor sees who their own requested and confirmed bookings are for. Each view is logged.
  if(doctor&&item.patient_name){let n=el('p','Patient: '+item.patient_name);n.className='patient-name';left.append(n,el('p','Mobile: '+(item.patient_contact||'No number on file')))}
  const cd=countdown(ctx,item);if(cd)left.append(cd);
  if(item.attendance){let v=el('p',VISIT[item.attendance]||item.attendance);v.className=item.attendance==='no_show'?'state-ended':'state-confirmed';left.append(v)}
  if(item.state==='requested'&&typeof item.expires==='number')left.append(el('p',(staff?'Answer by ':doctor?'Your desk answers by ':'The hospital will answer by ')+when(item.expires)+'.'));
  left.append(bookingRef(item));   // the slot id matches the staff schedule
  row.append(left);
  let ops=el('div','');ops.className='ops';
  if(staff&&item.state==='requested')ops.append(action(ctx,'Confirm',async()=>{await req(ctx,'/bookings/'+item.id+'/confirm','POST');return 'Booking confirmed. The patient now sees it as confirmed.'},false,'Confirm booking '+item.id.slice(0,8)),
    action(ctx,'Decline',async()=>{await req(ctx,'/bookings/'+item.id+'/cancel','POST');return 'Request declined. The time is open again.'},false,'Decline booking '+item.id.slice(0,8)));
  if((staff||doctor)&&item.state==='confirmed')ops.append(...visitActions(ctx,item));   // §19: a doctor records visits, never confirms or cancels
  if(!doctor&&LIVE.includes(item.state)&&!item.attendance&&!(staff&&item.state==='requested'))ops.append(action(ctx,'Cancel',async()=>{await req(ctx,'/bookings/'+item.id+'/cancel','POST');return 'Booking cancelled. The time is open again.'},false,'Cancel booking '+item.id.slice(0,8)));
  row.append(ops);return row;
}
// Staff keep one list, newest first (§4 order); a doctor's patients come soonest first (§19).
function renderDeskBookings(ctx,bookings){
  $('bookings').replaceChildren();
  if(!bookings.length)$('bookings').append(el('p',ctx.role==='secretary'?'No bookings for your doctors.':ctx.role==='doctor'?'No bookings with you yet.':'No bookings for this persona.'));
  for(const item of ctx.role==='doctor'?[...bookings].sort(bySoonest):bookings)$('bookings').append(deskBookingRow(ctx,item));
}
