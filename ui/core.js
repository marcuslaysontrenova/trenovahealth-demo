/* TrenovaHealth shared front-end core (ADR-0004 D1, TH-D8-L1). Loaded by every app entry before the app's own script.
   Classic script, not an ES module: its top-level names are shared with the entry's script exactly as when they were one
   inline <script> in app/index.html (moved here verbatim). Nothing here runs on load except declarations.
   What an app entry must define, because the session lifecycle below calls it:
     showWho()            draws who is signed in and which screens show
     clearWorkspace(text) empties every screen of the previous identity (directive #11: nothing outlives a sign-in change)
     refresh(done)        loads the signed-in person's screens
     accountForms()       (via showWho) the sign-in forms of that app
   and the sign-in markup ids used below (#persona, #msg, #passcode, #acct-*, #reg-*, #pw-*, #delete-*, #theme, #emergency).
   It holds no role logic: the server decides every route by the session's role (contract §2.6). */
const $=id=>document.getElementById(id);
const el=(tag,t)=>{let x=document.createElement(tag);x.textContent=t;return x};
const data=x=>{x.setAttribute('data-no-translate','');return x};   // §21: API data (names, places, bios) is never translated
const dataOptions=s=>{for(const o of Array.from(s.children))data(o);return s};   // §21: a list of names; the select's own label still translates
let generation=0;
let actionsInFlight=0;   // buttons whose request is still out; the queue's live refresh waits for them
const pendingKeys=new Map();   // unanswered number requests: action|clinic|day -> idempotency key (Codex #106)
// Door from the address. An explicit index.html is optional on both doors (Codex, #95): /x/, /x/index.html,
// /x/portal, /x/portal/ and /x/portal/index.html are all recognised, and links are built from the site root.
const PORTAL_RE=/\/portal(\/(index\.html)?)?$/;
function surfaceOf(path){return PORTAL_RE.test(path||'')?'portal':'patient'}
function siteRoot(path){let p=(path||'/').replace(/\/index\.html$/,'/').replace(PORTAL_RE,'/');return p.endsWith('/')?p:p+'/'}
function urlFor(path,s){const r=siteRoot(path);return s==='portal'?r+'portal/':r}
const loc=typeof location!=='undefined'?location:null;
let homeOpen=false;
let pendingSignIn=null;   // {seq, role} while a sign-in is in flight (Codex, #95: a door change must cancel it)    // the front page shows while signed out, or when "About TrenovaHealth" is chosen
let session=null;      // {persona, role, tenant, expires, mode} from POST/GET /session (through asSession), or null
// ADR-0004 D4a (TH-D8-L3a): the server has one appointments role, `secretary`, with a scope. Until the appointments app
// (TH-D8-L3b) replaces these screens, a hospital-wide one gets the former desk screens under the screen-only name 'desk';
// what it may see is still decided by the server on every route.
const asSession=v=>v&&v.role==='secretary'&&v.scope==='hospital'?{...v,role:'desk'}:v;
let authMode='local';  // from GET /health; hosted mode asks for the demo passcode
let demoPersonas=true, registrationOpen=true;   // from GET /health (§2.8, DA-152)
let signinSeq=0, signinChain=Promise.resolve();
// DA-211: every demo persona has its name here (the hospital personas' names are in desk.js, DA-274), so no one reads "Signed in as your account".
const PERSONA_NAMES={'patient-a':'Patient A','patient-b':'Patient B'};
const current=ctx=>ctx.generation===generation&&session!==null&&ctx.persona===session.persona;
// ADR-0004 D7 (TH-D8-L5, DA-312): each app has its own session. The page names its app on <html data-app> and every API
// call says so (X-TH-App), so the server reads only that app's cookie and admits only that app's roles. A patient and a
// hospital account in one browser no longer sign each other out. No name (a test without a page): no header.
const TH_APP=(typeof document!=='undefined'&&document.documentElement&&document.documentElement.getAttribute&&document.documentElement.getAttribute('data-app'))||null;
async function call(path,method='GET',body,expect){
  // same-origin fetch sends the HttpOnly cookie, which is the identity. X-Session-Persona is only this
  // tab's *expectation*: if another tab signed in as someone else, the server refuses (§2.4) instead of
  // acting as the other persona. The passcode only ever travels in the POST /session body.
  const headers={'Content-Type':'application/json',...(TH_APP?{'X-TH-App':TH_APP}:{}),...(expect?{'X-Session-Persona':expect}:{})};
  const r=await fetch(path,{method,credentials:'same-origin',headers,...(body?{body:JSON.stringify(body)}:{})});
  let v={};try{v=await r.json()}catch(e){}
  return {status:r.status,ok:r.ok,v};
}
class SignedOut extends Error{}
async function req(ctx,path,method='GET',body){
  const {status,ok,v}=await call(path,method,body,ctx.persona);
  if(status===401){if(current(ctx))signedOut(signedOutText(v.detail));throw new SignedOut('Signed out — sign in again.')}
  // The status tells a server refusal (the request was answered) from a lost response (fetch threw: no status).
  if(!ok)throw Object.assign(Error(refusalText(v.detail)),{status});
  return v;
}
// QA-11 (#151): the server's reason once; when it already says to sign in again, the page adds nothing.
function signedOutText(detail){
  if(typeof detail!=='string'||!detail.trim())return 'Signed out — sign in again.';
  const d=detail.trim().replace(/[.]$/,'');
  return /sign in again/i.test(d)?d+'.':d+'. Signed out — sign in again.';
}
// QA-1 (#151): a refusal in the server's words. A 422 from request validation is a list of {loc, msg}: each problem is
// named by its field ("confirm window hours: Input should be …"). Nothing on the page is marked, so it never says
// "highlighted".
function refusalText(detail){
  if(typeof detail==='string'&&detail.trim())return detail;
  if(Array.isArray(detail)){
    const seen=new Set(),parts=[];
    for(const d of detail){
      if(!d||typeof d.msg!=='string')continue;
      const loc=Array.isArray(d.loc)?d.loc.filter(x=>typeof x==='string'&&x!=='body'&&x!=='query'&&x!=='path'):[];
      const field=loc.length?String(loc[loc.length-1]).replace(/_/g,' '):'';
      const line=(field?field+': ':'')+d.msg;
      if(!seen.has(line)){seen.add(line);parts.push(line)}
    }
    if(parts.length)return 'Not saved. Check '+parts.join('; ')+'.';
  }
  return 'The server refused these values. Check them and try again.';
}
// QA-8 (#151): who is signed in, by name. A demo persona the page has no name for shows its id, never "your account",
// which is kept for a real account (acct:…) that has no name.
function whoName(s){
  if(s.name)return s.name;
  if(PERSONA_NAMES[s.persona])return PERSONA_NAMES[s.persona];
  return String(s.persona||'').startsWith('acct:')||!s.persona?'your account':s.persona;
}
function clearPasswords(){for(const id of ['passcode','acct-password','reg-password','pw-current','pw-new','delete-password','delete-confirm']){const n=$(id);if(n)n.value=''}}   // the portal has no registration or delete form (DA-311)
function signedOut(text){
  ++generation;session=null;showWho();clearWorkspace('Sign in to see this.');message(text,true);
}
function signIn(persona){
  const passcode=authMode==='hosted'?$('passcode').value:undefined;
  return startSignIn('/session',passcode===undefined?{persona}:{persona,passcode},persona.split('-')[0],'');
}
// §2.8: one ordered lifecycle for every way in (persona, account, new account). Sign-ins run one at a time and only
// the latest one asked for is sent, so the cookie always belongs to the last choice (a slow earlier one never wins).
// `role` is known in advance only for a persona; an account's role is learnt from the reply.
function startSignIn(path,body,role,done){
  const seq=++signinSeq;homeOpen=false;pendingSignIn={seq,role};
  ++generation;session=null;showWho();clearWorkspace('Signing in…');message('Signing in…');
  signinChain=signinChain.then(async()=>{
    if(seq!==signinSeq)return;
    const {ok,v}=await call(path,'POST',body);
    if(pendingSignIn&&pendingSignIn.seq===seq)pendingSignIn=null;
    if(seq!==signinSeq)return;
    clearPasswords();   // never left in the page
    if(!ok){signedOut(typeof v.detail==='string'?v.detail:'Sign-in failed.');return}
    if(path==='/accounts')$('reg-name').value=$('reg-phone').value='';
    adopt(v,done);
  }).catch(()=>{if(seq===signinSeq)signedOut('Sign-in failed. Check the connection and try again.')});
  return signinChain;
}
function adopt(v,done=''){
  session=asSession(v);if(PERSONA_NAMES[v.persona])$('persona').value=v.persona;
  if(v.account){$('acct-login').value='';$('acct-panel').open=false}
  showWho();
  refresh(done);   // not awaited: a slow load for one sign-in must never hold up the next
}
function signInPrompt(){return demoPersonas?'Enter the demo passcode and choose Sign in, or sign in with your account.':'Sign in with your account.'}
function signOut(){
  // Same ordered lifecycle as sign-in: the old workspace is gone at once, and a later sign-in waits
  // for this DELETE, so a slow sign-out can never undo it.
  const seq=++signinSeq;pendingSignIn=null;   // a sign-in still in flight is cancelled by this one
  signedOut('Signing out…');$('msg').className='';
  signinChain=signinChain.then(async()=>{
    const {ok}=await call('/session','DELETE');
    if(seq!==signinSeq)return;
    message(ok?'Signed out.':'Sign-out could not be confirmed by the server; sign in again to continue.',!ok);
  }).catch(()=>{if(seq===signinSeq)message('Sign-out could not be confirmed by the server; sign in again to continue.',true)});
  return signinChain;
}
// msgSeq counts messages written; the DOM translation (G4) rewrites the text without counting, so a check by text would fail in Filipino.
let msgSeq=0;
function message(t,err=false){msgSeq++;$('msg').textContent=t;$('msg').className=err?'err':''}
function action(ctx,text,fn,disabled=false,label){
  let b=el('button',text);b.disabled=disabled;if(label)b.setAttribute('aria-label',label);
  b.onclick=async()=>{
    if(!current(ctx)||b.disabled)return;
    b.disabled=true;actionsInFlight++;
    try{
      const done=await fn();
      if(current(ctx)){
        await refresh(typeof done==='string'?done:'Updated.');
        // #32: the refresh replaced the button that had focus; keep keyboard users on the result, not the page top.
        // refresh() starts a new generation, so check that the same person is still signed in.
        if(session&&session.persona===ctx.persona&&!b.isConnected&&(!document.activeElement||document.activeElement===document.body))$('msg').focus();
      }
    }catch(e){
      if(current(ctx)){message(e.message,true);b.disabled=false}
    }finally{actionsInFlight--}
  };
  return b;
}
function field(labelText,input){let l=el('label',labelText);l.append(input);return l}
function input(type,value='',attrs={}){let i=el('input','');i.type=type;i.value=value;for(let k in attrs)i.setAttribute(k,attrs[k]);return i}
function select(options,value){let s=el('select','');for(let [v,t] of options){let o=el('option',t);o.value=v;s.append(o)}s.value=value??(options[0]?options[0][0]:'');return s}
const NV='Not verified';
const fee=(a,b)=>a==null?'Fee: '+NV:(a===b?'Fee: ₱'+a:'Fee: ₱'+a+'–₱'+b);
const plural=(n,one,many)=>n+' '+(n===1?one:many);
// One date style everywhere (DA-55), matching the server's §9.5 labels ("Sat 26 Dec 09:00"). Built by hand from
// Manila time (UTC+8, no daylight saving), because browsers' locale data differs (e.g. "Sept" against "Sep").
const WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const manila=epoch=>{const t=new Date((epoch+8*3600)*1000),p=n=>String(n).padStart(2,'0');
  return {wd:WD[t.getUTCDay()],d:p(t.getUTCDate()),mo:MO[t.getUTCMonth()],y:t.getUTCFullYear(),hm:p(t.getUTCHours())+':'+p(t.getUTCMinutes())}};
const day=epoch=>{const m=manila(epoch);return m.d+' '+m.mo+' '+m.y};
const initials=name=>name.replace(/^Dr\.\s*/,'').split(/\s+/).filter(Boolean).slice(-2).map(w=>w[0]).join('').toUpperCase();
const HOSP_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V7l7-4 7 4v14"/><path d="M10 10h4M12 8v4M9 21v-4h6v4"/></svg>';
const chip=(t,cls)=>{let x=el('span',t);x.className='chip'+(cls?' '+cls:'');return x};
const wrap=(cls,...xs)=>{let d=el('div','');d.className=cls;d.append(...xs.filter(Boolean));return d};
// One card style for hospitals and doctors: who, where, the facts that matter, then actions (DA-81).
function card(title,subtitle,lines,button,label,kind){
  let c=el('article','');c.className='card';
  let a=el('span','');a.className='avatar'+(kind==='hospital'?' hosp':'');a.setAttribute('aria-hidden','true');
  if(kind==='hospital')a.innerHTML=HOSP_ICON;else a.setAttribute('data-i',initials(title));
  let who=data(el('div',''));who.append(el('h4',title),el('p',subtitle));
  c.append(wrap('head',a,who));
  for(let l of lines)if(l)c.append(typeof l==='string'?el('p',l):l);
  let b=el('button',button);b.setAttribute('aria-label',label);c.append(wrap('acts',b));return [c,b];
}
function verified(text){let p=el('p',text);p.className='unverified';return p}
function meta(...xs){let p=el('p',xs.filter(Boolean).join(' · '));p.className='meta';return p}
const when=epoch=>{const m=manila(epoch);return m.wd+' '+m.d+' '+m.mo+' '+m.hm};
const manilaDay=(plus=0)=>new Date(Date.now()+8*3600e3+plus*86400e3).toISOString().slice(0,10);
const dayLabel=d=>{const t=new Date(d+'T00:00:00Z');return (d===manilaDay()?'Today, ':d===manilaDay(1)?'Tomorrow, ':'')+t.toLocaleDateString('en-PH',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'})};
// Codex #106: a retry after a lost response must reuse the same key, so the server returns the number it already issued.
// A key lives until its request is answered (success or a server refusal), per action, clinic and day.
async function issueOnce(kind,clinicId,date,send){
  const k=kind+'|'+clinicId+'|'+date;if(!pendingKeys.has(k))pendingKeys.set(k,crypto.randomUUID());
  try{const r=await send(pendingKeys.get(k));pendingKeys.delete(k);return r}
  catch(e){if(e&&e.status)pendingKeys.delete(k);throw e}   // a server answer settles it; a network failure keeps the key
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* ---- N16 dark mode, §21 language hook, emergency panel: wired by the entry at the same point as before ---- */
// N16 dark mode: follows the device until the person chooses; the choice is kept on this device only.
const root=typeof document!=='undefined'&&document.documentElement;
const store=(()=>{try{return typeof localStorage!=='undefined'?localStorage:null}catch(e){return null}})();
function setTheme(t){
  if(!root||!root.setAttribute)return;
  root.setAttribute('data-theme',t);
  $('theme').setAttribute('aria-pressed',String(t==='dark'));$('theme').setAttribute('aria-label',t==='dark'?'Switch to light mode':'Switch to dark mode');
}
function initTheme(){
(()=>{let t=null;try{t=store&&store.getItem('th-theme')}catch(e){}
  if(!t)t=typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';setTheme(t)})();
$('theme').onclick=()=>{const t=root&&root.getAttribute&&root.getAttribute('data-theme')==='dark'?'light':'dark';setTheme(t);try{store&&store.setItem('th-theme',t)}catch(e){}};
}
function loadLanguage(...more){
// §21 Language (G4): the Filipino table loads beside the app from the site root (both doors). English needs nothing
// from it; if it fails to load, the language control stays hidden and the page stays in English. `more`: an app's own
// rows (paths from the site root), added to the table after it, in order (DA-310: the hospital rows are the hospital
// pages' own file, so the patient app loads no hospital wording).
if(loc&&typeof document!=='undefined'&&document.head&&document.createElement){
  for(const f of ['i18n_fil.js',...more]){const s=document.createElement('script');s.src=siteRoot(loc.pathname)+f;s.async=false;document.head.append(s)}
}
}
function initEmergency(){
// Emergency panel: Escape closes it and returns focus to its button. It sends nothing (SERVICE_PROTOCOLS.md §3.1).
$('emergency').onkeydown=e=>{if(e.key==='Escape'&&$('emergency').open){$('emergency').open=false;$('emergency-open').focus&&$('emergency-open').focus()}};
}
