"""Local-only synthetic-data booking starter. Never expose this demo to the internet."""
import contextvars, hashlib, hmac, json, os, re, secrets, sqlite3, statistics, sys, time, uuid
from datetime import datetime, timedelta, timezone
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from fastapi import FastAPI, Depends, Header, HTTPException, Query, Request, Response
from fastapi import Path as PathParam
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from app import channels, hosted, jobs   # §17 hosted mode (G6)
# A01: one database per checkout, wherever the server is started from (was relative to the working directory).
REPO_ROOT=Path(__file__).resolve().parent.parent
DB=Path(os.environ.get("TRENOVAHEALTH_DEMO_DB") or REPO_ROOT/"demo.sqlite3")
DEMO = {
    "patient-a": ("patient","p-a",None),
    "patient-b": ("patient","p-b",None),
    # ADR-0004 D4a (TH-D8-L3a): the hospital-wide appointments desks are `secretary` accounts with scope `hospital`. The
    # actor ids stay s-north and s-central, so every existing row keeps its owner.
    "desk-north": ("secretary","s-north","north"),
    "desk-central": ("secretary","s-central","central"),
    "admin-north": ("admin","a-north","north"),        # contract §10.1: hospital roster admins
    "admin-central": ("admin","a-central","central"),
    "secretary-north": ("secretary","sec-north","north"),   # §14 (G3): Dr. Demo A's secretary; seeded assignment below
    "doctor-north": ("doctor","doc-north","north"),   # §19 (G10): Dr. Demo A's own account; seeded link below
}

SPECIALTIES=("Cardiology","Dermatology","Family Medicine","General Surgery","Internal Medicine","Neurology",
             "Obstetrics and Gynecology","Ophthalmology","Orthopedics","Otorhinolaryngology","Pediatrics","Psychiatry")
HOLD_TTL=120
MAX_ACTIVE_PER_PATIENT=2  # contract §3 (TH-D2-C3): held + confirmed per patient
HOLD_COOLDOWN=600         # contract §3.1 (#43): window for counting a patient's released holds on one slot
RETRIES_PER_SLOT=1        # contract §3.1: one immediate re-hold after a release is allowed (slow, genuine patient)
MAX_RELEASED_PER_HOUR=6   # contract §3.1 (#43): released (expired/cancelled, never confirmed) holds per hour
STALE_AFTER=86400
MANILA=timezone(timedelta(hours=8))   # Asia/Manila has no DST
MAX_AHEAD=90*86400                  # contract §9.1: starts_at at most 90 days ahead
# ---- Identity (contract §2, A13, #37). The server derives who you are from a session it issued.
SESSION_COOKIE="th_session"   # API clients and tests that name no app (no X-TH-App header): every role, as before ADR-0004 D7
# ADR-0004 D7 (TH-D8-L5, DA-312): each app has its own session, so a patient and a hospital account in one browser no longer
# sign each other out. The page names its app in the X-TH-App header; the server then reads and writes only that app's
# cookie, and admits only that app's roles. The cookie name is never trust: the token is looked up, its role is checked
# against the app here, and every route still checks the role itself (contract §2.6).
APP_HEADER="x-th-app"
APP_ROLES={"patient":frozenset({"patient"}),"appointments":frozenset({"secretary","doctor"}),"admin":frozenset({"admin"}),
           # The temporary hospital portal (app/index.html): every hospital role, until it is removed (TH-D8-L3c moved
           # doctors to the appointments app; the portal still admits them, DA-307).
           "portal":frozenset({"secretary","doctor","admin"})}
APP_COOKIES={a:"th_session_"+a for a in APP_ROLES}
SESSION_TTL=3600            # §2.2: absolute lifetime; no sliding renewal
SIGNIN_MAX_FAILS=5          # §2.3: failed passcodes per persona per window (hosted mode)
SIGNIN_WINDOW=900
API_DOCS=frozenset({"/docs","/redoc","/openapi.json","/docs/oauth2-redirect"})
BOOKING_ROLES=("patient","secretary")
# Confirm, cancel and record visits (§3, §4a), and every appointments route (§9, §12.9, §15): one role, `secretary`, told
# apart by its scope (ADR-0004 D4a): `hospital` covers all of its hospital's doctors and clinics; `doctors` only those
# assigned to it (§14). There is no `staff` role any more (TH-D8-L3a): its accounts became scope `hospital`.
DESK_ROLES=("secretary",)
SCOPES=("doctors","hospital")
# §2.7: the only booking fields a non-patient may receive. An allow-list, so a new column is private by default.
# A hospital-wide desk (scope `hospital`) gets exactly what scheduling staff got before ADR-0004: never a contact number.
DESK_BOOKING_FIELDS=("id","slot_id","state","expires","created","specialty","hospital_id","physician","hospital","starts_at","time_label","attendance","attendance_at","patient_name")   # allow-list: a new role gets no booking access until it is added here
# §14 (G3): a doctor's secretary (scope `doctors`) also gets the patient's contact number, for the assigned doctors' bookings only.
SECRETARY_BOOKING_FIELDS=DESK_BOOKING_FIELDS+("patient_contact",)
SECRETARY_IDENTITY_STATES=("requested","confirmed")   # submitted by the patient; a 120 s checkout or ended booking shows no one
# §19 (G10): the treating doctor sees their own patients' name and number (directive #11), on the same states, through an allow-list.
DOCTOR_BOOKING_FIELDS=DESK_BOOKING_FIELDS+("patient_contact",)
DOCTOR_IDENTITY_STATES=("requested","confirmed")
# ADR-0004 D4a: THE one place a non-patient's booking fields are chosen, keyed by (role, scope). Two appointments field
# sets that never mix: a hospital-wide desk can never be given the doctor's-secretary set by assigning it anything.
BOOKING_FIELDS={("secretary","hospital"):DESK_BOOKING_FIELDS,("secretary","doctors"):SECRETARY_BOOKING_FIELDS,
                ("doctor",None):DOCTOR_BOOKING_FIELDS}
# Which submitted states show who a booking is for, by the same key: the desk on confirmed visits only (check-in, owner
# amendment 27 Dec), a doctor's secretary and the treating doctor on requested and confirmed ones.
IDENTITY_STATES={("secretary","hospital"):("confirmed",),("secretary","doctors"):SECRETARY_IDENTITY_STATES,
                 ("doctor",None):DOCTOR_IDENTITY_STATES}
# DA-216 (lead decision, 28 Dec; directive #11): the desk and a secretary may see who a visit is for, the doctor and the
# time (§2.7 rule 2, §14), never its clinical category. A booking that carries a patient's name or number reaches them
# without these fields. Unnamed bookings keep the specialty (no identity is linked to it); the treating doctor keeps it.
NAMED_BOOKING_DROP=("specialty",)
NAMED_BOOKING_DROP_ROLES=("secretary",)
VISIT_ROLES=DESK_ROLES+("doctor",)   # record attendance (§4a); a doctor only on their own bookings, and never confirm or cancel
def auth_mode():
    """'local' only when explicitly configured or unset; any other value fails closed to 'hosted'."""
    m=os.environ.get("TRENOVAHEALTH_AUTH_MODE","local").strip().lower()
    return "local" if m=="local" else "hosted"
def token_hash(token): return hashlib.sha256(token.encode()).hexdigest()
def passcode_ok(passcode, stored):
    """stored = 'pbkdf2_sha256$<iterations>$<salt hex>$<hash hex>' (scripts/hash_demo_passcode.py)."""
    try:
        algo,iters,salt,want=stored.split("$")
        if algo!="pbkdf2_sha256" or int(iters)<100_000: return None
        got=hashlib.pbkdf2_hmac("sha256",passcode.encode(),bytes.fromhex(salt),int(iters)).hex()
    except (ValueError,TypeError): return None
    return hmac.compare_digest(got,want)
def connect():
    c=sqlite3.connect(DB,timeout=15,isolation_level=None,check_same_thread=False)
    c.row_factory=sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    c.execute("PRAGMA busy_timeout=15000")
    return c
@contextmanager
def tx():
    c=connect()
    try:
        c.execute("BEGIN IMMEDIATE"); yield c; c.execute("COMMIT")
    except Exception:
        c.execute("ROLLBACK"); raise
    finally: c.close()
def init():
    hosted.require_safe(sys.modules[__name__])   # §17.1: an unsafe hosted configuration serves nothing
    c=connect()
    try:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS hospitals(id TEXT PRIMARY KEY,name TEXT,city TEXT);
        CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY,hospital_id TEXT NOT NULL REFERENCES hospitals(id),physician TEXT,specialty TEXT,start_label TEXT,fee INTEGER,coverage TEXT,updated REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY,slot_id TEXT NOT NULL REFERENCES slots(id),patient_id TEXT NOT NULL,state TEXT NOT NULL,expires REAL NOT NULL,idem TEXT NOT NULL,created REAL NOT NULL, UNIQUE(patient_id,idem));
        CREATE UNIQUE INDEX IF NOT EXISTS one_active_slot ON bookings(slot_id) WHERE state IN ('held','requested','confirmed');
        CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS audit_entity ON audit(entity, action);
        CREATE TABLE IF NOT EXISTS physicians(id TEXT PRIMARY KEY, name TEXT NOT NULL, specialty TEXT);
        CREATE TABLE IF NOT EXISTS affiliations(hospital_id TEXT NOT NULL REFERENCES hospitals(id), physician_id TEXT NOT NULL REFERENCES physicians(id),
          specialty TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, updated REAL NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(hospital_id, physician_id));
        CREATE TABLE IF NOT EXISTS app_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
        INSERT OR IGNORE INTO app_meta VALUES('owner','trenovahealth-synthetic-demo');   -- reset only deletes files carrying this
        -- §12 (A17, A18): waitlist entries, and a simulated outbox that can never hold another channel.
        CREATE TABLE IF NOT EXISTS waitlist(id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, hospital_id TEXT NOT NULL REFERENCES hospitals(id),
          physician_id TEXT NOT NULL REFERENCES physicians(id), state TEXT NOT NULL CHECK(state IN ('waiting','booked','left','closed')),
          idem TEXT NOT NULL, created REAL NOT NULL, updated REAL NOT NULL, UNIQUE(patient_id,idem));
        CREATE UNIQUE INDEX IF NOT EXISTS one_waiting ON waitlist(patient_id,hospital_id,physician_id) WHERE state='waiting';
        CREATE INDEX IF NOT EXISTS waitlist_doctor ON waitlist(hospital_id,physician_id,state);
        CREATE TABLE IF NOT EXISTS outbox(id INTEGER PRIMARY KEY AUTOINCREMENT, recipient TEXT NOT NULL,
          kind TEXT NOT NULL CHECK(kind IN ('waitlist_offer','waitlist_closed','reminder_24h','hospital_cancel')),
          booking_id TEXT, waitlist_id TEXT, slot_id TEXT, body TEXT NOT NULL, dedupe_key TEXT NOT NULL UNIQUE,
          channel TEXT NOT NULL DEFAULT 'simulated' CHECK(channel='simulated'), created REAL NOT NULL);
        CREATE INDEX IF NOT EXISTS outbox_recipient ON outbox(recipient, created);
        -- N15: a patient's saved doctors. Private to that patient (directive #11): a saved oncologist reveals a condition.
        CREATE TABLE IF NOT EXISTS favourites(id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, hospital_id TEXT NOT NULL REFERENCES hospitals(id),
          physician_id TEXT NOT NULL REFERENCES physicians(id), created REAL NOT NULL, UNIQUE(patient_id,hospital_id,physician_id));
        -- §15 virtual OPD queue (government hospitals): clinics with a daily capacity, and numbered tickets.
        CREATE TABLE IF NOT EXISTS opd_clinics(id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospitals(id), name TEXT NOT NULL,
          weekdays TEXT NOT NULL, capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 500),
          walk_in_reserve INTEGER NOT NULL DEFAULT 0 CHECK(walk_in_reserve>=0 AND walk_in_reserve<=capacity),
          opens_at TEXT NOT NULL DEFAULT '18:00', requirements TEXT NOT NULL DEFAULT '', updated REAL NOT NULL, updated_by TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS queue_tickets(id TEXT PRIMARY KEY, clinic_id TEXT NOT NULL REFERENCES opd_clinics(id), day TEXT NOT NULL,
          ticket_no INTEGER NOT NULL, source TEXT NOT NULL CHECK(source IN ('app','walk_in')), patient_id TEXT,
          state TEXT NOT NULL CHECK(state IN ('waiting','called','done','no_show','cancelled')), reference TEXT NOT NULL UNIQUE,
          issued_by TEXT NOT NULL, idem TEXT NOT NULL, created REAL NOT NULL, updated REAL NOT NULL,
          UNIQUE(clinic_id,day,ticket_no), UNIQUE(issued_by,idem), CHECK((source='app')=(patient_id IS NOT NULL)));
        CREATE UNIQUE INDEX IF NOT EXISTS one_ticket_per_day ON queue_tickets(patient_id,clinic_id,day) WHERE state IN ('waiting','called');
        CREATE TABLE IF NOT EXISTS queue_closed(clinic_id TEXT NOT NULL REFERENCES opd_clinics(id), day TEXT NOT NULL, closed_by TEXT NOT NULL,
          closed REAL NOT NULL, PRIMARY KEY(clinic_id,day));
        CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, persona TEXT NOT NULL, created REAL NOT NULL, expires REAL NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, mode TEXT NOT NULL DEFAULT 'local');
        """)
        with tx() as s:
            if "mode" not in {r[1] for r in s.execute("PRAGMA table_info(sessions)")}:
                # Rows from before this column carry no proof of a passcode: they count as local (fail closed).
                s.execute("ALTER TABLE sessions ADD COLUMN mode TEXT NOT NULL DEFAULT 'local'")
            migrate_bookings(s)
            migrate_confirm_mode(s)
            migrate_attendance(s); migrate_clinic_requirements(s)
            migrate_slots(s)
            seeds=[('north','Demo North Medical Center','Quezon City'),('central','Demo Central Hospital','Manila'),('east','Demo East Health Center','Pasig')]
            # Hospitals are ensured on every start, not seeded once (DA-298): no route removes a hospital (§20.1), and the seed
            # accounts below point at all three, so an older database holding only some of them gets the rest.
            for row in seeds:
                if s.execute("INSERT OR IGNORE INTO hospitals(id,name,city) VALUES(?,?,?)",row).rowcount==1 and row[0]=='central':
                    s.execute("UPDATE hospitals SET booking_mode='request' WHERE id='central'")   # §6a demo: both modes visible
            migrate_accounts(s)   # §2.8: after the hospitals, which staff and admin accounts belong to
            migrate_hospital_onboarding(s)   # §20: after the seed hospitals, so they count as set up
            now=time.time()
            seeds=[('slot-1','north','Dr. Demo A','Cardiology','Tomorrow 09:00',950,'unknown',now),('slot-2','central','Dr. Demo B','Cardiology','Tomorrow 10:30',800,'unknown',now),('slot-3','east','Dr. Demo C','Internal Medicine','Tomorrow 11:00',700,'unknown',now),('slot-stale','north','Dr. Demo D','Pediatrics','Tomorrow 14:00',900,'unknown',now-STALE_AFTER-10)]
            # DA-298: the seed doctors' listings come only from these slots (migrate_physicians, migrate_affiliations), so a
            # seed doctor that Remove deleted (with its unbooked slots) stays deleted once the slots are seeded only once.
            for row in (seeds if seed_due(s,"slots","slots",[r[0] for r in seeds]) else []):
                cur=s.execute("INSERT OR IGNORE INTO slots(id,hospital_id,physician,specialty,start_label,fee,coverage,updated) VALUES(?,?,?,?,?,?,?,?)",row)
                if cur.rowcount==1: seed_start(s,row[0],row[4])   # #44: only when the seed row is created
            migrate_physicians(s)
            migrate_affiliations(s)
            migrate_secretaries(s)   # §14: after the roster, which assignments point at
            migrate_doctors(s)       # §19: after the roster, which a doctor account is linked to
            migrate_booking_appointments(s)
            migrate_profiles(s)
            migrate_schedules(s)   # §9.7–9.8 (G9): templates, withdrawn times, cancelled days
            migrate_slot_lengths(s)   # §9.2 (DA-248): after physician_id and the templates it back-fills from
            migrate_hosted(s)   # §17: job runs and the channel log
            migrate_queue_cancel(s)   # §15.2 (DA-242): cancelled clinic days, after the outbox gained 'hospital_cancel'
            migrate_listing(s)   # §22 (TH-D8-L4a): hospital profile, services, and archived doctors and clinics
            for row in (SEED_CLINICS if seed_due(s,"clinics","opd_clinics",[r[0] for r in SEED_CLINICS]) else []):   # §15: sample OPD clinics, once (DA-298)
                s.execute("INSERT OR IGNORE INTO opd_clinics(id,hospital_id,name,weekdays,capacity,walk_in_reserve,opens_at,requirements,updated,updated_by,"
                          "requirements_updated,requirements_updated_by) VALUES(?,?,?,?,?,?,?,?,?,'seed',?,'seed')",row+(now,now))
    finally: c.close()
def seed_due(c,name,table,ids):
    """DA-298 (Codex P2 on #142): True only the first time this seed meets this database, then never again, so a seed row
    that an admin removed (§22.4) is not put back by the next request's init(). The run is recorded in app_meta as
    `seed:<name>` = SEED_VERSION. A database made before the marker that already holds any of the seed's rows is marked
    without reseeding."""
    key="seed:"+name
    if c.execute("SELECT 1 FROM app_meta WHERE key=?",(key,)).fetchone(): return False
    c.execute("INSERT INTO app_meta(key,value) VALUES(?,?)",(key,SEED_VERSION))
    marks=",".join("?"*len(ids))
    return c.execute(f"SELECT 1 FROM {table} WHERE id IN ({marks})",ids).fetchone() is None
SEED_VERSION="1"
def physician_id(name):
    """Contract §7.4: 'phy-' + lower-case name, runs of non-alphanumerics -> '-'."""
    return "phy-"+re.sub(r"[^a-z0-9]+","-",(name or "").lower()).strip("-")
def migrate_physicians(c):
    """Contract §7.4, idempotent: add slots.physician_id and back-fill it from slots.physician.

    Runs inside init()'s transaction on every call, so slots inserted later are linked too.
    """
    cols={r["name"] for r in c.execute("PRAGMA table_info(slots)")}
    if "physician_id" not in cols:
        c.execute("ALTER TABLE slots ADD COLUMN physician_id TEXT REFERENCES physicians(id)")
    for r in c.execute("SELECT id,physician,specialty FROM slots WHERE physician_id IS NULL AND physician IS NOT NULL ORDER BY id").fetchall():
        pid=physician_id(r["physician"])
        c.execute("INSERT OR IGNORE INTO physicians(id,name,specialty) VALUES(?,?,?)",(pid,r["physician"],r["specialty"]))
        c.execute("UPDATE slots SET physician_id=? WHERE id=?",(pid,r["id"]))
PROFILE_COLS=("bio","languages","clinic_hours")
# N13: sample profile text for the seed doctors only, written once. Plainly sample text: no credentials, no claims.
SEED_PROFILES={
  "phy-dr-demo-a":("Sample profile entered by the hospital for this demo. Sees adults for heart and blood-vessel concerns in the clinic.",["English","Filipino"],"Mon, Wed, Fri 09:00–12:00"),
  "phy-dr-demo-b":("Sample profile entered by the hospital for this demo. Cardiology consultations and follow-ups.",["English","Filipino"],"Tue and Thu 10:00–15:00"),
  "phy-dr-demo-c":("Sample profile entered by the hospital for this demo. Adult check-ups and common illnesses.",["English","Filipino","Cebuano"],"Mon–Fri 08:00–12:00"),
  "phy-dr-demo-d":("Sample profile entered by the hospital for this demo. Consultations for babies, children and teens.",["English","Filipino"],"Sat 13:00–17:00"),
}
def migrate_profiles(c):
    """N13, idempotent: profile columns on the hospital's own listing (affiliations), and sample text for seed doctors, once."""
    cols={r["name"] for r in c.execute("PRAGMA table_info(affiliations)")}
    for col in PROFILE_COLS:
        if col not in cols: c.execute(f"ALTER TABLE affiliations ADD COLUMN {col} TEXT")
    if c.execute("SELECT 1 FROM app_meta WHERE key='profiles_seeded'").fetchone(): return
    for pid,(bio,langs,hours) in SEED_PROFILES.items():
        c.execute("UPDATE affiliations SET bio=?,languages=?,clinic_hours=? WHERE physician_id=? AND bio IS NULL AND languages IS NULL AND clinic_hours IS NULL",
                  (bio,json.dumps(langs),hours,pid))
    c.execute("INSERT INTO app_meta VALUES('profiles_seeded','1')")
def profile_of(r):
    """The hospital-entered profile, as listed (never verified). Missing fields are empty, not invented."""
    try: langs=json.loads(r["languages"]) if r["languages"] else []
    except ValueError: langs=[]
    return {"bio":r["bio"] or "","languages":langs,"clinic_hours":r["clinic_hours"] or ""}
def seed_start(c,slot_id,label):
    """#44: a seed slot's "Tomorrow HH:MM" becomes a real time, tomorrow (Asia/Manila) from when it was seeded.

    Runs once, when the seed row is created (never on later init() calls), and only fills a missing
    starts_at, so a staff edit is never overwritten. Seed slots then age honestly:
    once the time passes they show as unavailable, never as a "Tomorrow" that never comes.
    """
    m=re.fullmatch(r"Tomorrow (\d\d):(\d\d)",label or "")
    if not m: return
    day=datetime.now(MANILA).date()+timedelta(days=1)
    start=datetime(day.year,day.month,day.day,int(m[1]),int(m[2]),tzinfo=MANILA).timestamp()
    c.execute("UPDATE slots SET starts_at=? WHERE id=? AND starts_at IS NULL",(start,slot_id))
def migrate_affiliations(c):
    """Contract §10.2, idempotent: one active affiliation per (hospital, doctor) found on slots."""
    now=time.time()
    for r in c.execute("""SELECT s.hospital_id,s.physician_id,min(s.specialty) specialty FROM slots s
                          WHERE s.physician_id IS NOT NULL GROUP BY s.hospital_id,s.physician_id""").fetchall():
        c.execute("INSERT OR IGNORE INTO affiliations(hospital_id,physician_id,specialty,active,updated,updated_by) VALUES(?,?,?,1,?,?)",
                  (r["hospital_id"],r["physician_id"],r["specialty"],now,"migration"))
# Contract §10.5: names and specialties are resolved at read time through physician_id, never copied.
SLOT_VIEW="""SELECT s.*,h.name hospital_name,h.city,
      COALESCE(p.name,s.physician) dname, COALESCE(a.specialty,s.specialty) dspec, COALESCE(a.active,1) dactive
      FROM slots s JOIN hospitals h ON h.id=s.hospital_id
      LEFT JOIN physicians p ON p.id=s.physician_id
      LEFT JOIN affiliations a ON a.hospital_id=s.hospital_id AND a.physician_id=s.physician_id"""
def doctor_taking_bookings(c,slot):
    """§10.6: holds and reschedules onto an inactive doctor's slot are refused, right after the slot is found."""
    a=c.execute("SELECT active FROM affiliations WHERE hospital_id=? AND physician_id=?",(slot["hospital_id"],slot["physician_id"])).fetchone()
    if a is not None and not a["active"]: fail(409,"Doctor not taking bookings")
def audit(c, actor, action, entity):
    c.execute("INSERT INTO audit(ts, actor, action, entity) VALUES(?,?,?,?)",(time.time(),actor,action,entity))
def fail(status,detail): raise HTTPException(status,detail)
WAITLIST_MAX=5             # contract §12.2: waiting entries per patient
REMINDER_WINDOW=86400      # contract §12.9
def simulate_message(c,recipient,kind,key,body,booking=None,entry=None,slot=None):
    """§12, W3/W4: write one message to the simulated outbox, once per dedupe key. Nothing is sent anywhere."""
    # DA-250: only a repeated dedupe key is ignored. OR IGNORE also swallowed a CHECK failure (a kind the schema does not
    # know yet), so a patient's message was dropped silently and reported as a duplicate; that now raises instead.
    cur=c.execute("INSERT INTO outbox(recipient,kind,booking_id,waitlist_id,slot_id,body,dedupe_key,channel,created) VALUES(?,?,?,?,?,?,?,'simulated',?) "
                  "ON CONFLICT(dedupe_key) DO NOTHING",
                  (recipient,kind,booking,entry,slot,body,key,time.time()))
    return cur.rowcount==1
def holdable(c,slot,now=None):
    """A slot a patient could hold right now: published, in the future, fresh, active doctor, not taken."""
    now=now or time.time()
    if not time_open(slot,now) or not is_fresh(slot,now): return False
    a=c.execute("SELECT active FROM affiliations WHERE hospital_id=? AND physician_id=?",(slot["hospital_id"],slot["physician_id"])).fetchone()
    if a is not None and not a["active"]: return False
    return not slot_taken(c,slot["id"])
def time_opened(c,slot_id):
    """§12.6: a slot became holdable, so every waiting patient for that doctor here gets one offer per occurrence.

    Never books and never reserves (W2): the message only says a time opened; the first valid hold wins.
    """
    v=c.execute(SLOT_VIEW+" WHERE s.id=?",(slot_id,)).fetchone()
    if not v or v["physician_id"] is None or not holdable(c,v): return 0
    if offers_suppressed(v): return 0   # §9.8: a day being cancelled must not offer its times (Codex on #119)
    body=(f"A time opened with {v['dname']} at {v['hospital_name']}: {time_label(v)}. "
          "Another patient may book it first. This is not a booking.")
    n=0
    for w in c.execute("SELECT id,patient_id FROM waitlist WHERE hospital_id=? AND physician_id=? AND state='waiting' ORDER BY created,id",
                       (v["hospital_id"],v["physician_id"])).fetchall():
        if simulate_message(c,w["patient_id"],"waitlist_offer",f"offer:{w['id']}:{slot_id}:{iso_utc(v['starts_at'])}",body,entry=w["id"],slot=slot_id):
            audit(c,"system","waitlist_offer",w["id"]); n+=1
    return n
def waitlist_booked(c,patient,slot_id):
    """§12.7: a patient's hold on any slot of that doctor at that hospital ends their wait."""
    s=c.execute("SELECT hospital_id,physician_id FROM slots WHERE id=?",(slot_id,)).fetchone()
    if s: c.execute("UPDATE waitlist SET state='booked',updated=? WHERE patient_id=? AND hospital_id=? AND physician_id=? AND state='waiting'",
                    (time.time(),patient,s["hospital_id"],s["physician_id"]))
def released_holds(c, patient, since, slot=None):
    """Holds this patient let go without confirmation since `since`: expired, cancelled while still held,
    or moved to another time while still held (Codex, RC-1 review #81: moving back and forth renewed the
    hold for free).

    Contract §3.1 (#43). The release time is the audit timestamp of the expiry, cancel or move, so a hold
    reaped late (lazily) counts from when it was reaped, which only ever lengthens the cooldown. A move
    counts against the slot it left. A booking that was ever confirmed is never a released hold.
    """
    never_confirmed="NOT EXISTS(SELECT 1 FROM audit x WHERE x.entity=b.id AND x.action='confirm')"
    # Only the patient's own cancel counts: a hospital declining a hold or request is not the patient cycling (G1b).
    # A request the hospital left unanswered is not a release either (its audit action is 'request_unanswered').
    q=("SELECT count(DISTINCT b.id) FROM bookings b JOIN audit a ON a.entity=b.id AND "
       "(a.action='hold_expired' OR (a.action='cancel' AND a.actor=b.patient_id)) "
       "WHERE b.patient_id=? AND b.state IN ('expired','canceled') AND a.ts>? AND "+never_confirmed)
    m=("SELECT count(DISTINCT b.id) FROM bookings b JOIN bookings n ON n.rescheduled_from=b.id "
       "JOIN audit a ON a.entity=n.id AND a.action='reschedule' "
       "WHERE b.patient_id=? AND b.state='rescheduled' AND a.ts>? AND "+never_confirmed)
    args=[patient,since]
    if slot is not None: q+=" AND b.slot_id=?"; m+=" AND b.slot_id=?"; args.append(slot)
    return c.execute(q,args).fetchone()[0]+c.execute(m,args).fetchone()[0]
def check_hold_fairness(c, patient, slot):
    """Contract §3.1: stop one patient locking a slot by cycling holds (expire or cancel, then re-hold)."""
    now=time.time()
    # One genuine retry is allowed; a second release within the window means cycling.
    if released_holds(c,patient,now-HOLD_COOLDOWN,slot)>RETRIES_PER_SLOT: fail(409,"Recently held; try another slot or wait")
    if released_holds(c,patient,now-3600)>=MAX_RELEASED_PER_HOUR: fail(409,"Too many released holds; try again later")
BOOKING_MODES=("auto","request")   # contract §6a (G1b, DA-126)
DEFAULT_CONFIRM_WINDOW_H=24
def migrate_confirm_mode(c):
    """§6a, idempotent: each hospital chooses how bookings are confirmed, and a request occupies its slot like a hold.

    A database made before this change has the one-live-booking index without 'requested'; it is rebuilt so the
    database itself still allows exactly one live booking per slot (A07)."""
    cols={r["name"] for r in c.execute("PRAGMA table_info(hospitals)")}
    if "booking_mode" not in cols:
        c.execute("ALTER TABLE hospitals ADD COLUMN booking_mode TEXT NOT NULL DEFAULT 'auto' CHECK(booking_mode IN ('auto','request'))")
    if "confirm_window_h" not in cols:
        c.execute(f"ALTER TABLE hospitals ADD COLUMN confirm_window_h INTEGER NOT NULL DEFAULT {DEFAULT_CONFIRM_WINDOW_H} CHECK(confirm_window_h BETWEEN 1 AND 72)")
    idx=c.execute("SELECT sql FROM sqlite_master WHERE type='index' AND name='one_active_slot'").fetchone()
    if idx and "requested" not in idx[0]:
        c.execute("DROP INDEX one_active_slot")
        c.execute("CREATE UNIQUE INDEX one_active_slot ON bookings(slot_id) WHERE state IN ('held','requested','confirmed')")
def migrate_bookings(c):
    """Contract §4/§8, idempotent: bookings.rescheduled_from links a moved booking to its source."""
    if "rescheduled_from" not in {r["name"] for r in c.execute("PRAGMA table_info(bookings)")}:
        c.execute("ALTER TABLE bookings ADD COLUMN rescheduled_from TEXT REFERENCES bookings(id)")
APPT_COLS=("appt_physician_id","appt_starts_at","appt_start_label")
def migrate_booking_appointments(c):
    """Codex, RC-3 review (#85), idempotent: a booking keeps the appointment it was made for.

    Staff may retime or reassign a slot once its booking is released, so history must not be read through the
    slot's current values. The doctor's *id* and the time are copied when the booking is made; names and
    specialties are still resolved through that id (§10.5), so renaming the same doctor shows everywhere.
    Rows from before this column are back-filled from their slot, the best record that exists.
    """
    cols={r["name"] for r in c.execute("PRAGMA table_info(bookings)")}
    for col,kind in zip(APPT_COLS,("TEXT REFERENCES physicians(id)","REAL","TEXT")):
        if col not in cols: c.execute(f"ALTER TABLE bookings ADD COLUMN {col} {kind}")
    c.execute("""UPDATE bookings SET appt_physician_id=(SELECT physician_id FROM slots WHERE slots.id=bookings.slot_id),
                 appt_starts_at=(SELECT starts_at FROM slots WHERE slots.id=bookings.slot_id),
                 appt_start_label=(SELECT start_label FROM slots WHERE slots.id=bookings.slot_id)
                 WHERE appt_physician_id IS NULL AND appt_starts_at IS NULL AND appt_start_label IS NULL""")
def appointment(slot):
    """The occurrence a new booking records: (doctor id, start time, start label) from the slot row."""
    return (slot["physician_id"],slot["starts_at"],slot["start_label"])
def migrate_slots(c):
    """Contract §9, idempotent: slots.starts_at (UTC epoch seconds; NULL = time not published)."""
    if "starts_at" not in {r["name"] for r in c.execute("PRAGMA table_info(slots)")}:
        c.execute("ALTER TABLE slots ADD COLUMN starts_at REAL")
def migrate_slot_lengths(c):
    """§9.2 (DA-248), idempotent: slots.duration_minutes, each slot's own length in minutes. A slot without one (an older
    database, or a row written by older code or a seed) gets the doctor's current weekly-template slot_minutes at that
    hospital, else DEFAULT_SLOT_MINUTES. Runs on every init(); the partial index keeps the "anything left?" check cheap
    once every slot has a length. Needs slots.physician_id and schedule_templates (migrate_physicians, migrate_schedules)."""
    if "duration_minutes" not in {r["name"] for r in c.execute("PRAGMA table_info(slots)")}:
        c.execute("ALTER TABLE slots ADD COLUMN duration_minutes INTEGER")   # NULL until back-filled below
    c.execute("CREATE INDEX IF NOT EXISTS slots_without_length ON slots(id) WHERE duration_minutes IS NULL")
    c.execute("""UPDATE slots SET duration_minutes=COALESCE((SELECT t.slot_minutes FROM schedule_templates t
                 WHERE t.hospital_id=slots.hospital_id AND t.physician_id=slots.physician_id),?)
                 WHERE duration_minutes IS NULL""",(DEFAULT_SLOT_MINUTES,))
def iso_utc(epoch):
    return None if epoch is None else datetime.fromtimestamp(epoch,timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
def time_label(d):
    """Contract §9.5: a published slot's label is starts_at in Asia/Manila, e.g. 'Sun 28 Dec 09:00'."""
    if d["starts_at"] is None: return d["start_label"]
    return datetime.fromtimestamp(d["starts_at"],MANILA).strftime("%a %d %b %H:%M")
# One rule for "this booking still occupies someone" (Codex, RC-2 #83 and RC-5 #99): a hold, or a confirmed appointment
# whose time has not passed (or is not published). Used by the patient's booking cap and the roster guard alike.
# Needs `b` (bookings) and `s` (its slot) in the query, and one parameter: now.
def time_passed(epoch,now=None):
    """The one "has this time passed" rule: a time at or before now has passed (DA-120, Codex on #102)."""
    return epoch<=(now if now is not None else time.time())
def upcoming_sql(col):
    """The SQL mirror of `not time_passed`: one parameter, now. Kept next to it so the boundary cannot drift."""
    return f"({col}>?)"
STILL_ACTIVE_SQL=("(b.state IN ('held','requested') OR (b.state='confirmed' AND (COALESCE(b.appt_starts_at,s.starts_at) IS NULL "
                  "OR "+upcoming_sql("COALESCE(b.appt_starts_at,s.starts_at)")+")))")
def is_past(d,now=None): return d["starts_at"] is not None and time_passed(d["starts_at"],now)
def time_open(d,now=None):
    """The one availability rule for a slot's time (contract §9): published and still in the future. Every place that
    shows or counts availability uses this, so none can disagree with hold and reschedule (Codex, RC-4 #90 and #94)."""
    return d["starts_at"] is not None and not is_past(d,now) and d["withdrawn"] is None   # §9.8: a withdrawn time is never open
# The one hold-expiry rule: a hold whose expiry is at or before now has expired; the reaper uses the SQL mirror.
EXPIRED_HOLD_SQL="state IN ('held','requested') AND expires<=?"   # a hold's checkout or a request's answer deadline
def hold_expired(b,now=None): return b["expires"]<=(now if now is not None else time.time())
def is_fresh(d,now=None):
    """The one freshness rule (contract §9): staff verified this schedule within STALE_AFTER. A stale slot is shown as
    unconfirmed and cannot be held, moved into or confirmed (DA-118: one rule, one function)."""
    return (now or time.time())-d["updated"]<=STALE_AFTER
def slot_taken(c,slot_id):
    """The one occupancy rule: the slot's live booking (held, requested or confirmed), or None. Unlike STILL_ACTIVE_SQL, a past
    confirmed booking still occupies its slot, because an attended slot must not be edited, withdrawn or re-offered."""
    return c.execute("SELECT state FROM bookings WHERE slot_id=? AND state IN "+LIVE_STATES_SQL,(slot_id,)).fetchone()
def require_published(s):
    """Contract §9: NULL starts_at means the time is not published. Such a slot is never bookable: a database made
    before the starts_at migration keeps NULL until staff set a time (Codex, RC-4 review #90). Same rule as holdable()."""
    if s["starts_at"] is None: fail(409,"Slot time is not published")
    if s["withdrawn"] is not None: fail(409,"This time was withdrawn by the hospital")   # §9.8
LIVE_STATES=("held","requested","confirmed")
LIVE_STATES_SQL="('held','requested','confirmed')"
def expire(c):
    """Lazy expiry: a hold past its checkout becomes 'expired' (the patient let it go); a request past its answer
    deadline becomes 'unanswered' (the hospital did not reply, §6a), which never counts against the patient."""
    rows=c.execute("SELECT id,slot_id,state FROM bookings WHERE "+EXPIRED_HOLD_SQL,(time.time(),)).fetchall()
    for r in rows:
        new,action=("unanswered","request_unanswered") if r["state"]=="requested" else ("expired","hold_expired")
        c.execute("UPDATE bookings SET state=? WHERE id=?",(new,r['id'])); audit(c,"system",action,r['id'])
        time_opened(c,r["slot_id"])   # §12.6
@contextmanager
def booking_operation(patient=None):
    """Commit system expiry even on expected HTTP rejection; no partial user writes.

    `patient` (a patient's actor id) re-checks, inside this transaction, that the account still exists and is enabled
    (§16.2, Codex P1 on #116): a request that passed identity() before the account was deleted or disabled creates nothing.

    BEGIN IMMEDIATE serializes expiry and booking mutations. The savepoint starts
    after the system cleanup, so rollback of a rejected operation preserves only
    expiry and its audit. Unexpected failures still roll back the entire transaction.
    Reap again after rollback to cover a deadline crossed during the operation.
    """
    rejection = None
    with tx() as c:
        expire(c)
        c.execute("SAVEPOINT booking_mutation")
        try:
            if patient is not None: require_active_patient(c,patient)
            yield c
        except HTTPException as exc:
            c.execute("ROLLBACK TO SAVEPOINT booking_mutation")
            c.execute("RELEASE SAVEPOINT booking_mutation")
            expire(c)
            rejection = exc
        else:
            c.execute("RELEASE SAVEPOINT booking_mutation")
    if rejection is not None:
        raise rejection

def require_active_patient(c,actor):
    """§16.2: the account behind a patient write, read under the write's own lock. Deleted or disabled -> 401, as an
    expired session would be. A demo persona is a seeded account with no password; any other account needs one."""
    r=c.execute("SELECT disabled,password_hash FROM accounts WHERE id=?",(actor,)).fetchone()
    if r is None or r["disabled"] or (not r["password_hash"] and actor not in demo_actors()):
        fail(401,"Session expired or signed out; sign in again")
def live_session(token):
    """The persona behind an unexpired, unrevoked session token, else None. The token itself is never stored.
    A hosted server accepts only sessions issued in hosted mode (passcode checked); a passwordless local
    session does not survive a switch to hosted mode (§2.2). Read-only: no init(), so no writer lock."""
    c=connect()
    try:
        row=c.execute("SELECT persona,mode FROM sessions WHERE token_hash=? AND revoked=0 AND expires>?",(token_hash(token),time.time())).fetchone()
    except sqlite3.OperationalError: row=None      # no sessions table yet: nobody has signed in
    finally: c.close()
    if not row or principal(row["persona"]) is None: return None
    if auth_mode()!="local" and row["mode"]!="hosted": return None
    # DA-152: removing the demo passcode turns the personas off at once, including sessions already open.
    if row["persona"] in DEMO and not demo_personas_on(): return None
    return row["persona"]
def same_origin(request):
    """§2.4: a cookie is sent automatically, so a state change must come from this page, not another site."""
    if request.headers.get("sec-fetch-site","same-origin") not in ("same-origin","none"): return False
    origin=request.headers.get("origin")
    return origin is None or origin.rstrip("/")==str(request.base_url).rstrip("/")
def app_of(request):
    """ADR-0004 D7: the app a request comes from (X-TH-App), or None for an API client that names none. An unknown name
    is refused, never treated as 'none' (fail closed)."""
    a=request.headers.get(APP_HEADER)
    if a is None: return None
    if a not in APP_ROLES: fail(400,"Unknown app")
    return a
def cookie_name(app): return SESSION_COOKIE if app is None else APP_COOKIES[app]
def session_token(request): return request.cookies.get(cookie_name(app_of(request)))
def admits(app,persona):
    """Whether an app admits this session's role. An app given a session of a role it does not admit gets nothing."""
    who=principal(persona) if persona else None
    return who is not None and (app is None or who[0] in APP_ROLES[app])
def identity(request: Request, x_demo_persona: str|None=Header(None), x_session_persona: str|None=Header(None)):
    """Contract §2. Session cookie first. The demo header is accepted only in local mode, and never
    alongside a session for someone else. Unknown, expired or revoked sessions are 401, never downgraded."""
    app=app_of(request)
    token=request.cookies.get(cookie_name(app))
    if token:
        persona=live_session(token)
        if persona is None or not admits(app,persona): fail(401,"Session expired or signed out; sign in again")
        if x_demo_persona is not None and x_demo_persona!=persona: fail(401,"Session and demo persona disagree; sign in again")
        # §2.4: the page states which persona it believes it is. The cookie is shared by every tab, so a
        # tab left open as A must not act as B after B signs in elsewhere. It is never an identity by itself.
        if x_session_persona is not None and x_session_persona!=persona: fail(401,"Signed in as someone else in another tab; sign in again")
        if request.method not in ("GET","HEAD","OPTIONS") and not same_origin(request): fail(403,"Cross-site request refused")
        who=principal(persona)
        if who is None: fail(401,"Session expired or signed out; sign in again")
        # §2.8: a temporary password must be changed before the account can do anything else.
        if persona.startswith(ACCOUNT_PREFIX) and must_change(persona) and request.url.path not in PASSWORD_CHANGE_PATHS:
            fail(403,"Change your temporary password first")
        return who
    if auth_mode()!="local": fail(401,"Sign in required")      # A13: no header bypass outside local mode
    if x_demo_persona not in DEMO: fail(401,"Local demo persona required")
    return DEMO[x_demo_persona]
INTERNAL_BOOKING_COLS=APPT_COLS+("attendance_by",)   # the appointment snapshot and who recorded a visit stay internal
def rowdict(row): return {k:v for k,v in dict(row).items() if k not in INTERNAL_BOOKING_COLS} if row else None
@asynccontextmanager
async def lifespan(app):
    # A01: migrate and seed at startup, so a broken schema stops the server instead of failing a later click.
    hosted.configure(sys.modules[__name__])   # §17.1: refuse an unsafe hosted start; point DB at the hosted file
    init()
    yield
app=FastAPI(title="TrenovaHealth Local Demonstrator",description="Synthetic only. Not clinical or production ready.",lifespan=lifespan)
LOCAL_HOSTS={"127.0.0.1","localhost","::1","testserver"}
HOST_AUTHORITY=re.compile(r"(?:\[(?P<v6>[0-9a-f:.]+)\]|(?P<name>[a-z0-9.-]+))(?::(?P<port>[0-9]{1,5}))?")
def host_name(header):
    """The host of a Host header, or '' unless the WHOLE value is a well-formed authority (SEC-01, Codex on #76):
    'localhost:8000' -> 'localhost', '[::1]:8000' -> '::1'; '[::1].evil', 'localhost:x', '::1' (unbracketed) -> ''."""
    m=HOST_AUTHORITY.fullmatch((header or "").strip().lower())
    if not m or (m["port"] and not 0<int(m["port"])<65536): return ""
    return m["v6"] or m["name"]
@app.middleware("http")
async def local_only(request: Request, call_next):
    # SEC-01 (#75): a loopback connection is not enough. With DNS rebinding an attacker's page reaches this
    # server from the user's own browser, so the address is 127.0.0.1 but the Host is the attacker's name.
    # Only loopback names are accepted; same_origin() then compares Origin against a trusted base URL.
    if host_name(request.headers.get("host")) not in LOCAL_HOSTS:
        return JSONResponse(status_code=400,content={"detail":"Unknown host; open the demo at http://127.0.0.1 or http://localhost"})
    if request.client is None or request.client.host not in {"127.0.0.1","::1","testclient"}:
        return JSONResponse(status_code=403,content={"detail":"Local demo only"})
    if request.headers.get("x-forwarded-for") or request.headers.get("forwarded"):
        return JSONResponse(status_code=403,content={"detail":"Proxy access disabled"})
    if request.url.path in API_DOCS and auth_mode()!="local":
        # §2.6: the generated API map is a local developer aid; hosted mode does not publish it.
        return JSONResponse(status_code=404,content={"detail":"Not Found"})
    response=await call_next(request)
    # Directive #11: responses can carry who booked, saved or waits for which doctor. A shared phone or kiosk browser,
    # or a proxy, must never keep a copy, so nothing this server sends may be stored (contract §2.7).
    response.headers["Cache-Control"]="no-store"
    return response
# §3, ADR-0004 D2 (TH-D8-L2): the patient app. It loads patient code only (tests/test_patient_bundle.py).
@app.get("/",response_class=HTMLResponse)
def home(): return Path(__file__).with_name("patient.html").read_text()
# §3: the hospital door (DA-107): the temporary hospital page (app/index.html) until the hospital apps have their own
# entries (TH-D8-L3b, L4b; removed in L5). Neither page holds data; every API call either makes is checked by role on
# the server exactly as from the other.
@app.get("/portal/",response_class=HTMLResponse)   # "/portal" redirects here (redirect_slashes)
def portal(): return Path(__file__).with_name("index.html").read_text()
# ADR-0004 D7 (TH-D8-L5, DA-314): "For hospitals", a static page linking the hospital apps. Not /hospitals/: that is the
# public hospital list (§5).
@app.get("/for-hospitals/",response_class=HTMLResponse)   # "/for-hospitals" redirects here
def for_hospitals(): return Path(__file__).with_name("for_hospitals.html").read_text()
@app.get("/health")
def health():
    init()
    # §2.2: the page needs to know whether to ask for the passcode. The mode is not a secret.
    return {"status":"ok","mode":"LOCAL_SYNTHETIC_ONLY","auth_mode":auth_mode(),
            "demo_personas":demo_personas_on(),"registration_open":registration_open()}
@app.get("/slots")
def slots(specialty:str="",city:str="",id=Depends(identity)):
    init()
    with tx() as c:
        expire(c)
        # §10.6: an inactive doctor's slots are not patient-facing.
        rows=c.execute("SELECT * FROM ("+SLOT_VIEW+""") v, (SELECT 1) WHERE dactive=1 AND withdrawn IS NULL
          AND lower(dspec) LIKE ? AND lower(city) LIKE ? ORDER BY fee,id""",("%"+specialty.lower()+"%","%"+city.lower()+"%")).fetchall()
        result=[]
        for r in rows:
            d=dict(r); d["free"]=not slot_taken(c,d["id"])
            status="unconfirmed" if not is_fresh(d) else ("available" if d['free'] and time_open(d) else "unavailable")
            result.append({"id":d["id"],"hospital":d["hospital_name"],"hospital_id":d["hospital_id"],"city":d["city"],"physician":d["dname"],"specialty":d["dspec"],"time_label":time_label(d),"starts_at":iso_utc(d["starts_at"]),"fee_php":d["fee"],"coverage":"unknown","availability":status,"updated_epoch":d["updated"],"reason":"Matches selected specialty/location; order by synthetic fee"})
        return result
# ---- Directory (contract §7). Verified facts only: every value is derived from stored records.
def Filter():
    """Contract §7.1: optional text filter, at most 80 characters (longer -> 422). One Query per parameter."""
    return Query("",max_length=80)
def directory_slots(c):
    """All slots with hospital data and freshness/availability, after reaping expired holds."""
    now=time.time()
    rows=c.execute("SELECT * FROM ("+SLOT_VIEW+") v WHERE dactive=1 AND withdrawn IS NULL").fetchall()   # §10.7, §9.8: inactive doctors and withdrawn times count for nothing
    out=[]
    for r in rows:
        d=dict(r); d["physician"]=d["dname"]; d["specialty"]=d["dspec"]
        d["taken"]=bool(slot_taken(c,d["id"]))
        d["fresh"]=is_fresh(d,now); d["available"]=d["fresh"] and not d["taken"] and time_open(d,now)
        out.append(d)
    return out
def contains(value,needle): return needle.lower() in (value or "").lower()
@app.get("/hospitals")
def hospitals(city:str=Filter(),specialty:str=Filter(),id=Depends(identity)):
    init()
    with tx() as c:
        expire(c)
        slots_all=directory_slots(c)
        hosp=c.execute("SELECT id,name,city,booking_mode,confirm_window_h FROM hospitals ORDER BY name,id").fetchall()
        roster=c.execute("SELECT hospital_id,physician_id,specialty FROM affiliations WHERE active=1").fetchall()
    result=[]
    for h in hosp:
        mine=[s for s in slots_all if s["hospital_id"]==h["id"]]
        listed=[a for a in roster if a["hospital_id"]==h["id"]]
        if not listed: continue   # §20: a hospital with no active doctor is not listed (nothing to book; still being set up)
        if not contains(h["city"],city): continue
        # §10.7: the specialty filter matches the hospital's active roster, not its slots.
        if specialty and not any(contains(a["specialty"],specialty) for a in listed): continue
        result.append({"id":h["id"],"name":h["name"],"city":h["city"],
            "specialties":sorted({a["specialty"] for a in listed}),
            "physician_count":len(listed),
            "slots_available":sum(1 for s in mine if s["available"]),
            "slots_unconfirmed":sum(1 for s in mine if not s["fresh"]),
            "booking_mode":h["booking_mode"],"confirm_window_hours":h["confirm_window_h"],
            "coverage":"unknown"})
    return result
def roster_entries(c,hospital_id=""):
    """§7.3 + §10.7: every ACTIVE roster entry (including doctors with no slots), from verified records."""
    slots_all=directory_slots(c)
    q="""SELECT a.hospital_id,a.physician_id,a.specialty,a.updated,a.bio,a.languages,a.clinic_hours,p.name,h.name hospital_name,h.city
         FROM affiliations a JOIN physicians p ON p.id=a.physician_id JOIN hospitals h ON h.id=a.hospital_id WHERE a.active=1"""
    rows=c.execute(q+(" AND a.hospital_id=?" if hospital_id else ""),((hospital_id,) if hospital_id else ())).fetchall()
    out=[]
    for r in rows:
        mine=[s for s in slots_all if s["physician_id"]==r["physician_id"] and s["hospital_id"]==r["hospital_id"]]
        fresh=[s for s in mine if s["fresh"]]
        # §9.5: earliest published start first (unpublished last), then lowest fee, then id.
        avail=sorted((s for s in mine if s["available"]),key=lambda s:(s["starts_at"] is None,s["starts_at"] or 0,s["fee"] if s["fee"] is not None else 10**9,s["id"]))
        out.append({"id":r["physician_id"],"name":r["name"],"specialty":r["specialty"],"hospital_id":r["hospital_id"],
            "hospital":r["hospital_name"],"city":r["city"],
            "fee_php_min":min((s["fee"] for s in fresh if s["fee"] is not None),default=None),
            "fee_php_max":max((s["fee"] for s in fresh if s["fee"] is not None),default=None),
            "next_available_slot_id":avail[0]["id"] if avail else None,
            "slots_available":len(avail),
            "slots_unconfirmed":sum(1 for s in mine if not s["fresh"]),
            "coverage":"unknown",
            "listed_by":r["hospital_name"],"listing_updated_epoch":r["updated"],**profile_of(r)})
    out.sort(key=lambda p:(p["name"],p["hospital_id"],p["id"]))
    return out
@app.get("/physicians")
def physicians(specialty:str=Filter(),city:str=Filter(),hospital_id:str=Filter(),id=Depends(identity)):
    init()
    with tx() as c:
        expire(c)
        entries=roster_entries(c,hospital_id)
    return [p for p in entries if contains(p["specialty"],specialty) and contains(p["city"],city)]
@app.get("/hospitals/{hospital_id}/physicians")
def hospital_physicians(hospital_id:str=PathParam(max_length=80),id=Depends(identity)):
    init()
    with tx() as c:
        expire(c)
        if not c.execute("SELECT 1 FROM hospitals WHERE id=?",(hospital_id,)).fetchone(): fail(404,"Hospital not found")
        return roster_entries(c,hospital_id)
@app.get("/hospitals/{hospital_id}/physicians/{pid}")
def physician_profile(hospital_id:str=PathParam(max_length=80),pid:str=PathParam(min_length=1,max_length=80),id=Depends(identity)):
    """N13: one doctor as listed by one hospital, with their open times. Public directory data; no patient data."""
    init()
    with tx() as c:
        expire(c)
        entry=next((p for p in roster_entries(c,hospital_id) if p["id"]==pid),None)
        if entry is None: fail(404,"Doctor not found")   # unknown, not listed here, or inactive
        times=sorted((s for s in directory_slots(c) if s["physician_id"]==pid and s["hospital_id"]==hospital_id and s["available"]),
                     key=lambda s:(s["starts_at"] is None,s["starts_at"] or 0,s["id"]))
        entry["open_times"]=[{"slot_id":s["id"],"starts_at":iso_utc(s["starts_at"]) if s["starts_at"] is not None else None,
                              "time_label":time_label(s),"fee_php":s["fee"]} for s in times]
        return entry
@app.get("/specialties")
def specialties(id=Depends(identity)): return list(SPECIALTIES)
class Hold(BaseModel):
    slot_id:str=Field(min_length=1,max_length=80)
    idempotency_key:str=Field(min_length=1,max_length=100)
@app.post("/bookings/hold",status_code=201)
def hold(body:Hold,id=Depends(identity)):
    role,actor,tenant=id
    if role!="patient": fail(403,"Patient only")
    init()
    with booking_operation(actor) as c:
        prior=c.execute("SELECT * FROM bookings WHERE patient_id=? AND idem=?",(actor,body.idempotency_key)).fetchone()
        if prior:
            if prior["slot_id"]!=body.slot_id: fail(409,"Idempotency key used for different slot")
            # expire() already ran in this transaction, so a deadline crossed before this replay
            # shows here as 'expired'. A dead hold must not be returned as if it were a success.
            if prior["state"]=="expired": fail(409,"Hold expired; request a new hold")
            return rowdict(prior)
        s=c.execute("SELECT * FROM slots WHERE id=?",(body.slot_id,)).fetchone()
        if not s: fail(404,"Slot not found")
        doctor_taking_bookings(c,s)
        if not is_fresh(s): fail(409,"Schedule requires provider verification")
        require_published(s)
        if is_past(s): fail(409,"Slot time has passed")
        check_hold_fairness(c,actor,body.slot_id)
        # Counted under BEGIN IMMEDIATE after expire(), so concurrent holds by one patient serialize
        # here and expired holds do not count against the limit. A confirmed appointment whose time has
        # passed no longer counts (Codex, RC-2 review #83); it stays in history unchanged.
        active=c.execute("SELECT count(*) FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.patient_id=? AND "+STILL_ACTIVE_SQL,
                         (actor,time.time())).fetchone()[0]
        if active>=MAX_ACTIVE_PER_PATIENT: fail(409,"Active booking limit reached")
        bid=str(uuid.uuid4())
        try:
            c.execute("INSERT INTO bookings(id,slot_id,patient_id,state,expires,idem,created,appt_physician_id,appt_starts_at,appt_start_label) VALUES(?,?,?,?,?,?,?,?,?,?)",
                      (bid,body.slot_id,actor,"held",time.time()+HOLD_TTL,body.idempotency_key,time.time())+appointment(s))
        except sqlite3.IntegrityError: fail(409,"Slot already held or confirmed")
        audit(c,actor,"hold",bid)
        waitlist_booked(c,actor,body.slot_id)
        return rowdict(c.execute("SELECT * FROM bookings WHERE id=?",(bid,)).fetchone())
@app.get("/bookings")
def list_bookings(id=Depends(identity)):
    role,actor,tenant=id; init()
    if role not in BOOKING_ROLES+("doctor",): fail(403,"Hospital admin cannot manage bookings")
    with tx() as c:
        expire(c)
        # §4: each booking carries its own appointment: the doctor and time it was made for (RC-3 review #85), so
        # staff editing a released slot never rewrites history. Names and specialties are resolved at read time
        # through the doctor's id (§10.5), so a renamed doctor reads correctly everywhere.
        scope=desk_scope(c,actor) if role=="secretary" else None   # ADR-0004 D4a: read on every request
        if role=="patient": where,arg=("b.patient_id=?",(actor,))
        elif role=="doctor": where,arg=("s.hospital_id=? AND "+DOCTOR_OWN_SQL,(tenant,actor))   # §19: own bookings only
        elif scope=="hospital": where,arg=("s.hospital_id=?",(tenant,))   # the hospital-wide desk: every doctor here
        else: where,arg=("s.hospital_id=? AND "+ASSIGNED_SQL,(tenant,actor))   # §14: assigned doctors only, read per request
        rows=c.execute("SELECT b.*,COALESCE(a.specialty,p.specialty,s.specialty) specialty,s.hospital_id,"
                       "COALESCE(p.name,s.physician) physician,h.name hospital,h.booking_mode,h.confirm_window_h confirm_window_hours "
                       "FROM bookings b JOIN slots s ON s.id=b.slot_id JOIN hospitals h ON h.id=s.hospital_id "
                       "LEFT JOIN physicians p ON p.id=b.appt_physician_id "
                       "LEFT JOIN affiliations a ON a.hospital_id=s.hospital_id AND a.physician_id=b.appt_physician_id "
                       "WHERE "+where+" ORDER BY b.created DESC",arg).fetchall()
        out=[]
        for r in rows:
            d=dict(r); d.pop("appt_physician_id"); d.pop("attendance_by")   # §4a: who recorded a visit is audited, not shown
            slot={"starts_at":d.pop("appt_starts_at"),"start_label":d.pop("appt_start_label")}
            d["starts_at"]=iso_utc(slot["starts_at"]); d["time_label"]=time_label(slot)
            # §2.7 (owner directive #11): which doctor and specialty a patient sees reveals their condition, so every
            # non-patient gets the appointment through the allow-list for its role and scope (BOOKING_FIELDS, the one place).
            # Owner amendment (27 Dec, check-in): the hospital-wide desk sees the name of a CONFIRMED visit, to check the
            # right person in; nothing else (no id, contact or links). §14: a doctor's secretary sees name and number of
            # the assigned doctors' submitted bookings, to call and confirm; §19: the treating doctor, of their own.
            if role!="patient":
                fields=BOOKING_FIELDS[(role,scope)]
                shown=d["state"] in IDENTITY_STATES[(role,scope)]
                d["patient_name"]=patient_name(c,d["patient_id"]) if shown else None
                if "patient_contact" in fields: d["patient_contact"]=patient_contact(c,d["patient_id"]) if shown else None
                if shown and role=="doctor": audit(c,actor,"doctor_view",d["id"])        # each one is logged
                elif shown and scope=="doctors": audit(c,actor,"secretary_view",d["id"])
            row=d if role=="patient" else {k:d[k] for k in fields}
            if role in NAMED_BOOKING_DROP_ROLES and (row.get("patient_name") or row.get("patient_contact")):
                for k in NAMED_BOOKING_DROP: row.pop(k,None)   # DA-216: no clinical category next to a name
            out.append(row)
        if scope=="hospital" and any(x.get("patient_name") for x in out):
            audit(c,actor,"view_patient_names",tenant)   # every view of names is logged (same rule as §14)
        return out
@app.post("/bookings/{bid}/confirm")
def confirm(bid:str,id=Depends(identity)):
    role,actor,tenant=id
    if role=="doctor": fail(403,"The desk confirms and cancels bookings")   # §19
    if role not in DESK_ROLES: fail(403,"Provider confirmation required")
    init()
    with booking_operation() as c:
        b=c.execute("SELECT b.*,s.hospital_id,s.updated,COALESCE(b.appt_starts_at,s.starts_at) starts_at FROM bookings b JOIN slots s ON s.id=b.slot_id "
                    "WHERE b.id=? AND s.hospital_id=?",(bid,tenant)).fetchone()
        if not b or not desk_may(c,role,actor,bid): fail(404,"Booking not found")
        if b["state"]=="confirmed": return {"id":bid,"state":"confirmed"}
        if b["state"] not in ("held","requested") or hold_expired(b): fail(409,"Not a valid hold")
        if not is_fresh(b): fail(409,"Schedule requires provider verification")
        # Codex on #132: a hold made < 120 s before the start outlives the start. The desk refuses it the way the
        # patient's submit does (submit_booking), on the booking's own appointment time and the same clock (is_past).
        if is_past(b): fail(409,"Slot time has passed")
        c.execute("UPDATE bookings SET state='confirmed' WHERE id=?",(bid,)); audit(c,actor,"confirm",bid)
        return {"id":bid,"state":"confirmed"}
@app.post("/bookings/{bid}/cancel")
def cancel(bid:str,id=Depends(identity)):
    role,actor,tenant=id; init()
    if role=="doctor": fail(403,"The desk confirms and cancels bookings")   # §19
    if role not in BOOKING_ROLES: fail(403,"Hospital admin cannot manage bookings")
    with booking_operation(actor if role=="patient" else None) as c:
        b=c.execute("SELECT b.*,s.hospital_id FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.id=?",(bid,)).fetchone()
        if not b or (role=="patient" and b["patient_id"]!=actor) or (role in DESK_ROLES and (b["hospital_id"]!=tenant or not desk_may(c,role,actor,bid))): fail(404,"Booking not found")
        if b["state"]=="canceled": return {"id":bid,"state":"canceled"}
        if b["state"] not in LIVE_STATES: fail(409,"Booking not cancelable")
        if b["attendance"]: fail(409,"Visit already recorded")   # §4a: a recorded visit is history
        c.execute("UPDATE bookings SET state='canceled' WHERE id=?",(bid,)); audit(c,actor,"cancel",bid)
        time_opened(c,b["slot_id"])   # §12.6
        return {"id":bid,"state":"canceled"}
@app.post("/bookings/{bid}/reschedule",status_code=201)
def reschedule(bid:str,body:Hold,id=Depends(identity)):
    """Contract §8 (TH-D3-C1): atomically move a held/confirmed booking to another slot.

    Runs in booking_operation(): BEGIN IMMEDIATE serializes competing moves, and any rejection rolls
    back to the savepoint, so the source booking, the target slot and the audit trail are untouched
    (only system expiry observed by the request is committed). Order of checks per §8:
    expiry -> replay -> source -> target existence -> staleness -> availability.
    """
    role,actor,tenant=id
    if role!="patient": fail(403,"Patient only")
    init()
    with booking_operation(actor) as c:
        prior=c.execute("SELECT * FROM bookings WHERE patient_id=? AND idem=?",(actor,body.idempotency_key)).fetchone()
        if prior:
            if prior["rescheduled_from"]!=bid or prior["slot_id"]!=body.slot_id: fail(409,"Idempotency key used for different slot")
            if prior["state"]=="expired": fail(409,"Hold expired; request a new hold")
            return {"from":{"id":bid,"state":"rescheduled"},"booking":rowdict(prior)}
        src=c.execute("SELECT * FROM bookings WHERE id=? AND patient_id=?",(bid,actor)).fetchone()
        if not src: fail(404,"Booking not found")
        if src["state"] not in LIVE_STATES: fail(409,"Booking not reschedulable")
        if src["attendance"]: fail(409,"Visit already recorded")   # §4a
        # A past appointment no longer counts toward the cap, so moving it forward would create an extra active
        # booking (Codex, #84/#85). A visit whose time has passed cannot be moved.
        if is_past(c.execute("SELECT starts_at FROM slots WHERE id=?",(src["slot_id"],)).fetchone() or {"starts_at":None}): fail(409,"Appointment time has passed")
        if src["slot_id"]==body.slot_id: fail(409,"Booking already uses this slot")
        s=c.execute("SELECT * FROM slots WHERE id=?",(body.slot_id,)).fetchone()
        if not s: fail(404,"Slot not found")
        doctor_taking_bookings(c,s)
        if not is_fresh(s): fail(409,"Schedule requires provider verification")
        require_published(s)
        if is_past(s): fail(409,"Slot time has passed")
        check_hold_fairness(c,actor,body.slot_id)
        c.execute("UPDATE bookings SET state='rescheduled' WHERE id=?",(bid,))
        nid=str(uuid.uuid4()); now=time.time()
        try:
            c.execute("INSERT INTO bookings(id,slot_id,patient_id,state,expires,idem,created,rescheduled_from,appt_physician_id,appt_starts_at,appt_start_label) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                      (nid,body.slot_id,actor,"held",now+HOLD_TTL,body.idempotency_key,now,bid)+appointment(s))
        except sqlite3.IntegrityError: fail(409,"Slot already held or confirmed")
        audit(c,actor,"reschedule",nid)
        # §6a: a patient moving a booking they had already submitted chose the new time; it goes straight through the
        # target hospital's mode, so a move can never be lost to the 120 s checkout. A hold still in checkout stays held.
        if src["state"] in ("requested","confirmed"): submit_booking(c,nid,actor)
        waitlist_booked(c,actor,body.slot_id)
        time_opened(c,src["slot_id"])   # §12.6: the old time is released
        return {"from":{"id":bid,"state":"rescheduled"},"booking":rowdict(c.execute("SELECT * FROM bookings WHERE id=?",(nid,)).fetchone())}
# ---- §6a Booking confirmation (G1b, DA-126): the hold is checkout; the hospital's mode decides what submit does.
# ---- §4a Attendance after the visit (G1b-2, B5): a field on a confirmed booking, set by the hospital's staff.
ATTENDANCE_NEXT={None:{"arrived","seen","no_show"},"arrived":{"seen"},"no_show":{"arrived","seen"},"seen":set()}
CHECKIN_EARLY=2*3600   # a visit can be recorded from 2 hours before the appointment
def migrate_attendance(c):
    """§4a, idempotent: attendance, when it was recorded, and by whom (internal; the audit row is the record)."""
    cols={r["name"] for r in c.execute("PRAGMA table_info(bookings)")}
    if "attendance" not in cols:
        c.execute("ALTER TABLE bookings ADD COLUMN attendance TEXT CHECK(attendance IN ('arrived','seen','no_show'))")
    if "attendance_at" not in cols: c.execute("ALTER TABLE bookings ADD COLUMN attendance_at REAL")
    if "attendance_by" not in cols: c.execute("ALTER TABLE bookings ADD COLUMN attendance_by TEXT")
class AttendanceIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    status:str=Field(pattern=r"^(arrived|seen|no_show)$")
@app.post("/bookings/{bid}/attendance")
def record_attendance(bid:str,body:AttendanceIn,id=Depends(identity)):
    role,actor,tenant=id
    if role not in VISIT_ROLES: fail(403,"Staff only")
    init()
    with booking_operation() as c:
        b=c.execute("SELECT b.*,COALESCE(b.appt_starts_at,s.starts_at) appt_start FROM bookings b JOIN slots s ON s.id=b.slot_id "
                    "WHERE b.id=? AND s.hospital_id=?",(bid,tenant)).fetchone()
        if not b or not desk_may(c,role,actor,bid): fail(404,"Booking not found")
        view=lambda r:{"id":bid,"state":"confirmed","attendance":r["attendance"],"attendance_at":r["attendance_at"]}
        if b["state"]!="confirmed": fail(409,"Only a confirmed booking has a visit to record")
        if b["attendance"]==body.status: return view(b)
        start=b["appt_start"]
        if start is None: fail(409,"Appointment time is not published")
        if body.status not in ATTENDANCE_NEXT[b["attendance"]]: fail(409,f"Cannot change {b['attendance']} to {body.status}")
        if body.status=="no_show" and not time_passed(start): fail(409,"A no-show can only be recorded after the appointment time")
        if not time_passed(start-CHECKIN_EARLY): fail(409,"Too early: a visit can be recorded from 2 hours before the appointment")
        c.execute("UPDATE bookings SET attendance=?,attendance_at=?,attendance_by=? WHERE id=?",(body.status,time.time(),actor,bid))
        audit(c,actor,"attendance_"+body.status,bid)
        return view(c.execute("SELECT attendance,attendance_at FROM bookings WHERE id=?",(bid,)).fetchone())
def submit_booking(c,bid,actor):
    """Move a held booking on: 'auto' hospitals confirm a verified time at once; 'request' hospitals get until
    min(now + window, appointment start) to answer. Caller holds BEGIN IMMEDIATE. Returns the new state."""
    b=c.execute("SELECT b.*,s.updated,s.starts_at,h.booking_mode,h.confirm_window_h FROM bookings b JOIN slots s ON s.id=b.slot_id "
                "JOIN hospitals h ON h.id=s.hospital_id WHERE b.id=?",(bid,)).fetchone()
    if not is_fresh(b): fail(409,"Schedule requires provider verification")
    if is_past(b): fail(409,"Slot time has passed")
    if b["booking_mode"]=="auto":
        c.execute("UPDATE bookings SET state='confirmed' WHERE id=?",(bid,)); audit(c,"system:auto","confirm",bid)
        return "confirmed"
    deadline=time.time()+b["confirm_window_h"]*3600
    start=b["appt_starts_at"] if b["appt_starts_at"] is not None else b["starts_at"]
    if start is not None: deadline=min(deadline,start)
    c.execute("UPDATE bookings SET state='requested',expires=? WHERE id=?",(deadline,bid)); audit(c,actor,"request",bid)
    return "requested"
@app.post("/bookings/{bid}/submit")
def submit(bid:str,id=Depends(identity)):
    """§6a: the patient finishes checkout. Idempotent: a booking already requested or confirmed returns as it is."""
    role,actor,tenant=id
    if role!="patient": fail(403,"Patient only")
    init()
    with booking_operation(actor) as c:
        b=c.execute("SELECT * FROM bookings WHERE id=? AND patient_id=?",(bid,actor)).fetchone()
        if not b: fail(404,"Booking not found")
        if b["state"] in ("requested","confirmed"): return rowdict(b)
        if b["state"]!="held" or hold_expired(b): fail(409,"Hold expired; request a new hold")
        submit_booking(c,bid,actor)
        return rowdict(c.execute("SELECT * FROM bookings WHERE id=?",(bid,)).fetchone())
class BookingSettingsIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    mode:str=Field(pattern=r"^(auto|request)$")
    confirm_window_hours:int=Field(default=DEFAULT_CONFIRM_WINDOW_H,ge=1,le=72)
def booking_settings_view(h): return {"hospital_id":h["id"],"mode":h["booking_mode"],"confirm_window_hours":h["confirm_window_h"]}
@app.get("/admin/booking-settings")
def get_booking_settings(id=Depends(identity)):
    actor,tenant=admin_only(id); init()
    with tx() as c: return booking_settings_view(c.execute("SELECT * FROM hospitals WHERE id=?",(tenant,)).fetchone())
@app.put("/admin/booking-settings")
def put_booking_settings(body:BookingSettingsIn,id=Depends(identity)):
    """§6a: the hospital admin chooses the mode. It applies to bookings submitted from now on; a request already
    waiting keeps its deadline, and nothing already confirmed changes."""
    actor,tenant=admin_only(id); init()
    with booking_operation() as c:
        c.execute("UPDATE hospitals SET booking_mode=?,confirm_window_h=?,mode_confirmed=? WHERE id=?",(body.mode,body.confirm_window_hours,time.time(),tenant))   # §20
        audit(c,actor,"booking_settings",tenant)
        return booking_settings_view(c.execute("SELECT * FROM hospitals WHERE id=?",(tenant,)).fetchone())
# ---- Staff schedule (contract §9, TH-D4-C1). Own hospital only; every write audited and refreshes freshness.
SlotId=PathParam(pattern=r"^[a-z0-9-]{1,80}$")
class SlotIn(BaseModel):
    """§9.2 as changed by §10.7: the doctor comes from the hospital's own roster.

    Free-text `physician`/`specialty` are refused (422). Other unknown keys (e.g. `coverage`) stay
    ignored, as §9.2 has always said, so this change does not tighten anything else.
    """
    model_config=ConfigDict(extra="allow")
    physician_id:str=Field(min_length=1,max_length=80)
    starts_at:str=Field(min_length=1,max_length=40)
    fee_php:int|None=Field(ge=0,le=1_000_000)
def desk_only(id):
    """ADR-0004 D4: every appointments route (§9, §12.9, §15) is for the `secretary` role, of either scope. What it may
    touch is then filtered by scope on every request (desk_doctor, desk_clinic, desk_doctor_sql), 404 outside it."""
    role,actor,tenant=id
    if role!="secretary": fail(403,"Staff only")   # message unchanged (contract §9.1)
    return actor,tenant
def parse_start(text):
    """§9.1: ISO 8601 with a UTC offset, in the future and at most 90 days ahead -> UTC epoch."""
    try: t=datetime.fromisoformat(text)
    except ValueError: fail(422,"starts_at must be ISO 8601 with a UTC offset")
    if t.tzinfo is None: fail(422,"starts_at must be ISO 8601 with a UTC offset")
    epoch=t.timestamp(); now=time.time()
    if time_passed(epoch,now): fail(422,"starts_at must be in the future")
    if epoch>now+MAX_AHEAD: fail(422,"starts_at must be at most 90 days ahead")
    return epoch
def own_slot(c,slot_id,tenant,actor):
    """A slot at another hospital, or of a doctor outside the account's scope (ADR-0004 D4), is indistinguishable from
    a missing one (§9.1)."""
    row=c.execute("SELECT * FROM slots WHERE id=?",(slot_id,)).fetchone()
    return row if row and row["hospital_id"]==tenant and desk_doctor(c,actor,tenant,row["physician_id"]) else None
def staff_slot(c,slot_id):
    d=dict(c.execute(SLOT_VIEW+" WHERE s.id=?",(slot_id,)).fetchone()); d["physician"]=d["dname"]; d["specialty"]=d["dspec"]
    b=slot_taken(c,slot_id)
    fresh=is_fresh(d)
    status=b["state"] if b else ("withdrawn" if d["withdrawn"] is not None else "available" if fresh else "unconfirmed")
    return {"id":d["id"],"hospital_id":d["hospital_id"],"physician":d["physician"],"physician_id":d["physician_id"],
            "specialty":d["specialty"],"starts_at":iso_utc(d["starts_at"]),"time_label":time_label(d),"fee_php":d["fee"],
            "coverage":"unknown","fresh":fresh,"updated_epoch":d["updated"],"status":status}
def roster_doctor(c,tenant,pid):
    """§10.7: the doctor must be ACTIVE on the staff member's own hospital roster."""
    r=c.execute("""SELECT p.name,a.specialty FROM affiliations a JOIN physicians p ON p.id=a.physician_id
                   WHERE a.hospital_id=? AND a.physician_id=? AND a.active=1""",(tenant,pid)).fetchone()
    if not r: fail(422,"Doctor is not on this hospital's roster")
    return r
# Codex on #132 (P2, DA-230): one doctor, one hospital, one time. THE rule for "this start clashes with that doctor's other
# live starts", used by generate_times() and by manual publish, retime and restore alike (DA-118: reuse, don't duplicate).
# DA-248: every slot carries its own length, `slots.duration_minutes`, snapshotted when it is created or generated (the
# doctor's weekly-template `slot_minutes`, or DEFAULT_SLOT_MINUTES without a template; DA-235). A visit is the interval
# [start, start + its own length), and two visits clash when those intervals overlap, i.e. each pair is compared by the
# earlier slot's length. Editing a template therefore never changes the window of a time already published. Ends that
# touch (09:00 for 30 minutes and 09:30) do not clash.
SLOT_CLASH="This doctor already has a time that overlaps this one at this hospital"
DEFAULT_SLOT_MINUTES=15   # §9.2: hospital-wide minimum slot length for a doctor without a weekly template
def slot_clash(start,others,length):
    """`others` is [(start, length)] in seconds; True when [start, start+length) overlaps any of them."""
    return any(s<start+length and start<s+d for s,d in others)
def slot_minutes_now(c,tenant,pid):
    """The length a new slot of this doctor here gets (DA-248): the weekly template's slot_minutes, else the default."""
    t=c.execute("SELECT slot_minutes FROM schedule_templates WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchone()
    return t[0] if t else DEFAULT_SLOT_MINUTES
def live_times(c,tenant,pid,exclude=None):
    """[(start, length seconds)] of this doctor's live (not withdrawn) published slots here, each by its stored length."""
    return [(r[0],r[1]*60) for r in c.execute(
        "SELECT starts_at,COALESCE(duration_minutes,?) FROM slots WHERE hospital_id=? AND physician_id=? AND withdrawn IS NULL "
        "AND starts_at IS NOT NULL AND id IS NOT ?",(DEFAULT_SLOT_MINUTES,tenant,pid,exclude))]
def time_clash(c,tenant,pid,start,exclude,minutes):
    """True when a `minutes`-long visit at `start` overlaps another live (not withdrawn) slot of this doctor at this
    hospital, each of those by its own stored length (DA-248). Runs inside the caller's BEGIN IMMEDIATE transaction, so
    two concurrent publishes cannot both pass it."""
    return slot_clash(start,live_times(c,tenant,pid,exclude),minutes*60)
@app.put("/staff/slots/{slot_id}")
def publish_slot(body:SlotIn,response:Response,slot_id:str=SlotId,id=Depends(identity)):
    actor,tenant=desk_only(id)
    if {"physician","specialty"} & set(body.model_extra or {}): fail(422,"Choose the doctor from the hospital roster (physician_id)")
    starts=parse_start(body.starts_at)
    init()
    with booking_operation() as c:
        existing=c.execute("SELECT * FROM slots WHERE id=?",(slot_id,)).fetchone()
        now=time.time()
        if existing and existing["hospital_id"]!=tenant: fail(404,"Slot not found")
        # ADR-0004 D4: a time of a doctor outside this account's scope reads as missing, and so does that doctor.
        if existing and not desk_doctor(c,actor,tenant,existing["physician_id"]): fail(404,"Slot not found")
        label=datetime.fromtimestamp(starts,MANILA).strftime("%a %d %b %H:%M")
        doc=roster_doctor(c,tenant,body.physician_id); pid=body.physician_id
        if not desk_doctor(c,actor,tenant,pid): fail(404,"Doctor not found")
        if day_cancelled(c,tenant,pid,starts): fail(409,"This doctor's day is cancelled")   # §9.8
        # §9.2 (DA-230): a new time, a moved time or a restored time must not double-book the doctor here. A resend or a
        # fee change of a live slot keeps its own time, so it is not re-checked.
        moves=not existing or existing["withdrawn"] is not None or (existing["physician_id"],existing["starts_at"])!=(pid,starts)
        # DA-248: a slot keeps the length it was published with when it is moved or restored; a new slot, or one moved to
        # another doctor, takes that doctor's length now (template, else the default).
        keep=existing and existing["physician_id"]==pid and existing["duration_minutes"] is not None
        length=existing["duration_minutes"] if keep else slot_minutes_now(c,tenant,pid)
        if moves and time_clash(c,tenant,pid,starts,slot_id,length): fail(409,SLOT_CLASH)
        if not existing:
            # physician/specialty text columns are legacy (§10.5): kept filled for migration, never served.
            c.execute("INSERT INTO slots(id,hospital_id,physician,specialty,start_label,fee,coverage,updated,physician_id,starts_at,duration_minutes) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                      (slot_id,tenant,doc["name"],doc["specialty"],label,body.fee_php,"unknown",now,pid,starts,length))
            audit(c,actor,"slot_publish",slot_id); response.status_code=201
            time_opened(c,slot_id)
            return staff_slot(c,slot_id)
        if existing["withdrawn"] is not None:   # §9.8: re-publishing a withdrawn time restores it
            c.execute("UPDATE slots SET withdrawn=NULL WHERE id=?",(slot_id,)); audit(c,actor,"slot_restore",slot_id)
        same=(existing["physician_id"],existing["starts_at"],existing["fee"])==(pid,starts,body.fee_php)
        if same:
            c.execute("UPDATE slots SET updated=? WHERE id=?",(now,slot_id)); audit(c,actor,"slot_verify",slot_id)
            time_opened(c,slot_id)
            return staff_slot(c,slot_id)
        if slot_taken(c,slot_id):
            fail(409,"Slot has an active booking")
        c.execute("UPDATE slots SET physician=?,specialty=?,start_label=?,fee=?,updated=?,physician_id=?,starts_at=?,duration_minutes=? WHERE id=?",
                  (doc["name"],doc["specialty"],label,body.fee_php,now,pid,starts,length,slot_id))
        audit(c,actor,"slot_update",slot_id)
        time_opened(c,slot_id)
        return staff_slot(c,slot_id)
@app.post("/staff/slots/{slot_id}/verify")
def verify_slot(slot_id:str=SlotId,id=Depends(identity)):
    actor,tenant=desk_only(id)
    init()
    with booking_operation() as c:
        if not own_slot(c,slot_id,tenant,actor): fail(404,"Slot not found")
        c.execute("UPDATE slots SET updated=? WHERE id=?",(time.time(),slot_id)); audit(c,actor,"slot_verify",slot_id)
        time_opened(c,slot_id)
        return staff_slot(c,slot_id)
@app.get("/staff/scope")
def staff_scope(id=Depends(identity)):
    """TH-D8-L3b (ADR-0004 D4, D4b): what this appointments account works on, so its screens offer only doctors and clinics
    in scope. Ids and names of doctors (with specialty: roster data, never next to a patient) and clinics; no patient data.
    Read on every request like the scope itself, so a removed assignment is gone from the next answer."""
    actor,tenant=desk_only(id); init()
    with tx() as c:
        scope=desk_scope(c,actor)
        h=c.execute("SELECT name FROM hospitals WHERE id=?",(tenant,)).fetchone()
        only,args=desk_doctor_sql(c,actor,tenant,"a.physician_id")
        doctors=[{"id":r["id"],"name":r["name"],"specialty":r["specialty"],"active":bool(r["active"])} for r in c.execute(
            "SELECT a.physician_id id,p.name,a.specialty,a.active FROM affiliations a JOIN physicians p ON p.id=a.physician_id "
            "WHERE a.hospital_id=? AND a.archived IS NULL"+only+" ORDER BY p.name,a.physician_id",(tenant,)+args)]
        if scope=="hospital":
            cl=c.execute("SELECT id,name FROM opd_clinics WHERE hospital_id=? AND archived IS NULL ORDER BY name,id",(tenant,))
        else:
            cl=c.execute("SELECT o.id,o.name FROM secretary_clinics k JOIN opd_clinics o ON o.id=k.clinic_id AND o.hospital_id=k.hospital_id "
                         "WHERE k.secretary_id=? AND k.hospital_id=? AND o.archived IS NULL ORDER BY o.name,o.id",(actor,tenant))
        return {"scope":scope,"hospital_id":tenant,"hospital":h["name"] if h else tenant,"doctors":doctors,
                "clinics":[{"id":r["id"],"name":r["name"]} for r in cl]}
@app.get("/staff/schedule")
def staff_schedule(id=Depends(identity)):
    actor,tenant=desk_only(id)
    init()
    with tx() as c:
        expire(c)
        only,args=desk_doctor_sql(c,actor,tenant,"physician_id")   # ADR-0004 D4: the account's doctors only
        ids=[r["id"] for r in c.execute("SELECT id FROM slots WHERE hospital_id=? AND withdrawn IS NULL"+only+" ORDER BY starts_at IS NULL, starts_at, id",(tenant,)+args)]
        return [staff_slot(c,i) for i in ids]
# ---- Hospital roster (contract §10, A21). Each hospital admin maintains its own listing only.
def admin_only(id):
    role,actor,tenant=id
    if role!="admin": fail(403,"Hospital admin only")
    return actor,tenant
def norm_name(name):
    n=" ".join((name or "").split())
    if not n: fail(422,"Name is required")
    return n
def check_specialty(spec):
    if spec not in SPECIALTIES: fail(422,"Specialty must be one of GET /specialties")
    return spec
def roster_row(c,tenant,pid):
    r=c.execute("""SELECT a.physician_id id,p.name,a.specialty,a.active,a.archived,a.updated,a.bio,a.languages,a.clinic_hours FROM affiliations a
                   JOIN physicians p ON p.id=a.physician_id WHERE a.hospital_id=? AND a.physician_id=?""",(tenant,pid)).fetchone()
    if not r: return None
    slots_total=c.execute("SELECT count(*) FROM slots WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchone()[0]
    return {"id":r["id"],"name":r["name"],"specialty":r["specialty"],"active":bool(r["active"]),
            "archived":r["archived"] is not None,"updated_epoch":r["updated"],   # §22.4: removed, history kept
            "slots_total":slots_total,"upcoming_bookings":active_bookings(c,tenant,pid),**profile_of(r)}
def active_bookings(c,tenant,pid):
    """Holds and upcoming confirmed appointments for this doctor. An attended (past) appointment no longer blocks the
    roster (Codex, RC-5 #99); it stays in history unchanged."""
    return c.execute("SELECT count(*) FROM bookings b JOIN slots s ON s.id=b.slot_id "
                     "WHERE s.hospital_id=? AND s.physician_id=? AND "+STILL_ACTIVE_SQL,(tenant,pid,time.time())).fetchone()[0]
def duplicate(c,tenant,name,spec,exclude=None):
    for r in c.execute("""SELECT a.physician_id,p.name FROM affiliations a JOIN physicians p ON p.id=a.physician_id
                          WHERE a.hospital_id=? AND a.active=1 AND a.specialty=?""",(tenant,spec)):
        if r["physician_id"]!=exclude and " ".join(r["name"].split()).lower()==name.lower(): return True
    return False
def own_entry(c,tenant,pid):
    row=roster_row(c,tenant,pid)
    if not row: fail(404,"Doctor not found")
    return row
class DoctorIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    name:str=Field(min_length=1,max_length=80)
    specialty:str=Field(min_length=1,max_length=80)
class DoctorPatch(BaseModel):
    model_config=ConfigDict(extra="forbid")
    name:str|None=Field(None,min_length=1,max_length=80)
    specialty:str|None=Field(None,min_length=1,max_length=80)
    # N13: the hospital's own profile text for this listing. Shown as "listed by the hospital", never "verified".
    bio:str|None=Field(None,max_length=600)
    languages:list[str]|None=Field(None,max_length=6)
    clinic_hours:str|None=Field(None,max_length=120)
# Claims, not ordinary words: "Top floor" and "Certified diabetes educator on site" are honest directions and services.
CLAIM_WORDS=re.compile(r"\b(verified|licen[cs]ed|board[- ]certified|certified (?:doctor|physician|specialist|surgeon)|best|top[- ](?:rated|doctor|physician|specialist)|no\.? ?1|number one|guaranteed|cure[sd]?)\b|#1\b",re.I)
def clean_profile(body):
    """Collapse spaces; refuse words that claim what TrenovaHealth cannot check (§10.8)."""
    out={}
    if body.bio is not None: out["bio"]=" ".join(body.bio.split())
    if body.clinic_hours is not None: out["clinic_hours"]=" ".join(body.clinic_hours.split())
    if body.languages is not None:
        langs=[]
        for l in body.languages:
            l=" ".join(l.split())
            if not l or len(l)>30: fail(422,"Each language is 1 to 30 characters")
            if l.lower() not in {x.lower() for x in langs}: langs.append(l)
        out["languages"]=json.dumps(langs)
    for k in ("bio","clinic_hours"):
        if k in out and CLAIM_WORDS.search(out[k]): fail(422,"Profile text cannot claim verification, credentials or rankings")
    return out
DoctorId=PathParam(min_length=1,max_length=80)
@app.get("/admin/physicians")
def admin_roster(id=Depends(identity)):
    actor,tenant=admin_only(id); init()
    with tx() as c:
        expire(c)
        ids=[r["physician_id"] for r in c.execute("""SELECT a.physician_id FROM affiliations a JOIN physicians p ON p.id=a.physician_id
                                                      WHERE a.hospital_id=? ORDER BY p.name,a.physician_id""",(tenant,))]
        return [roster_row(c,tenant,i) for i in ids]
@app.post("/admin/physicians",status_code=201)
def admin_add(body:DoctorIn,id=Depends(identity)):
    actor,tenant=admin_only(id); name=norm_name(body.name); spec=check_specialty(body.specialty); init()
    with booking_operation() as c:
        if duplicate(c,tenant,name,spec): fail(409,"Doctor already listed")
        pid="phy-"+uuid.uuid4().hex[:12]   # §10.2: random, never derived from the name, so namesakes never merge
        now=time.time()
        c.execute("INSERT INTO physicians(id,name,specialty) VALUES(?,?,?)",(pid,name,spec))
        c.execute("INSERT INTO affiliations(hospital_id,physician_id,specialty,active,updated,updated_by) VALUES(?,?,?,1,?,?)",(tenant,pid,spec,now,actor))
        audit(c,actor,"physician_add",f"{tenant}:{pid}")
        return roster_row(c,tenant,pid)
@app.patch("/admin/physicians/{pid}")
def admin_update(body:DoctorPatch,pid:str=DoctorId,id=Depends(identity)):
    actor,tenant=admin_only(id); init()
    profile=clean_profile(body)
    if body.name is None and body.specialty is None and not profile: fail(422,"Nothing to change")
    with booking_operation() as c:
        row=own_entry(c,tenant,pid)
        if profile:
            # The hospital's own listing text: no booking changes what the patient booked, so no active-booking check.
            old={k:row[k] if k!="languages" else json.dumps(row[k]) for k in profile}
            if old!=profile:
                c.execute("UPDATE affiliations SET "+",".join(f"{k}=?" for k in profile)+",updated=?,updated_by=? WHERE hospital_id=? AND physician_id=?",
                          (*profile.values(),time.time(),actor,tenant,pid))
                audit(c,actor,"physician_profile_update",f"{tenant}:{pid}")
            row=roster_row(c,tenant,pid)
            if body.name is None and body.specialty is None: return row
        name=norm_name(body.name) if body.name is not None else row["name"]
        spec=check_specialty(body.specialty) if body.specialty is not None else row["specialty"]
        if (name,spec)==(row["name"],row["specialty"]): return row
        if name!=row["name"] and c.execute("SELECT 1 FROM affiliations WHERE physician_id=? AND hospital_id<>?",(pid,tenant)).fetchone():
            fail(409,"Doctor is listed by another hospital")
        if active_bookings(c,tenant,pid): fail(409,"Doctor has active bookings")
        if row["active"] and duplicate(c,tenant,name,spec,exclude=pid): fail(409,"Doctor already listed")
        # Resolved at read time (§10.5): slots pick this up at once; slot freshness is untouched.
        c.execute("UPDATE physicians SET name=? WHERE id=?",(name,pid))
        c.execute("UPDATE affiliations SET specialty=?,updated=?,updated_by=? WHERE hospital_id=? AND physician_id=?",(spec,time.time(),actor,tenant,pid))
        audit(c,actor,"physician_update",f"{tenant}:{pid}")
        return roster_row(c,tenant,pid)
@app.post("/admin/physicians/{pid}/deactivate")
def admin_deactivate(pid:str=DoctorId,id=Depends(identity)):
    actor,tenant=admin_only(id); init()
    with booking_operation() as c:
        row=own_entry(c,tenant,pid)
        if not row["active"]: return row
        if active_bookings(c,tenant,pid): fail(409,"Doctor has active bookings")
        stop_listing(c,actor,tenant,pid,row["name"])
        audit(c,actor,"physician_deactivate",f"{tenant}:{pid}")
        return roster_row(c,tenant,pid)
def stop_listing(c,actor,tenant,pid,name,archived=None):
    """§10.6 deactivate and §22.4 archive alike: the listing leaves every patient route, and every waiting entry for this
    doctor here is closed with one message each (§12.7). `archived` (an epoch) also marks it removed, history kept."""
    c.execute("UPDATE affiliations SET active=0,archived=COALESCE(?,archived),updated=?,updated_by=? WHERE hospital_id=? AND physician_id=?",
              (archived,time.time(),actor,tenant,pid))
    hosp=c.execute("SELECT name FROM hospitals WHERE id=?",(tenant,)).fetchone()["name"]
    for w in c.execute("SELECT id,patient_id FROM waitlist WHERE hospital_id=? AND physician_id=? AND state='waiting'",(tenant,pid)).fetchall():
        c.execute("UPDATE waitlist SET state='closed',updated=? WHERE id=?",(time.time(),w["id"]))
        simulate_message(c,w["patient_id"],"waitlist_closed",f"closed:{w['id']}",
                         f"{name} is no longer taking bookings at {hosp}; you were removed from the waitlist.",entry=w["id"])
        audit(c,"system","waitlist_closed",w["id"])
@app.post("/admin/physicians/{pid}/reactivate")
def admin_reactivate(pid:str=DoctorId,id=Depends(identity)):
    actor,tenant=admin_only(id); init()
    with booking_operation() as c:
        row=own_entry(c,tenant,pid)
        if row["active"]: return row
        if duplicate(c,tenant,row["name"],row["specialty"],exclude=pid): fail(409,"Doctor already listed")
        # §10.6: listing returns, slot freshness does not; staff must still verify each slot. §22.4: an archived (removed)
        # doctor comes back the same way, and is no longer archived.
        c.execute("UPDATE affiliations SET active=1,archived=NULL,updated=?,updated_by=? WHERE hospital_id=? AND physician_id=?",(time.time(),actor,tenant,pid))
        audit(c,actor,"physician_reactivate",f"{tenant}:{pid}")
        for r in c.execute("SELECT id FROM slots WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchall(): time_opened(c,r["id"])
        return roster_row(c,tenant,pid)
# ---- Waitlist, simulated messages and reminders (contract §12, A17, A18). Nothing leaves the database.
class WaitIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    hospital_id:str=Field(min_length=1,max_length=80)
    physician_id:str=Field(min_length=1,max_length=80)
    idempotency_key:str=Field(min_length=1,max_length=100)
def patient_only(id):
    role,actor,tenant=id
    if role!="patient": fail(403,"Patient only")
    return actor
def open_slots(c,hospital_id,pid):
    return sum(1 for s in c.execute("SELECT * FROM slots WHERE hospital_id=? AND physician_id=?",(hospital_id,pid)).fetchall() if holdable(c,s))
def waitlist_view(c,entry_id):
    r=c.execute("""SELECT w.*,p.name physician,h.name hospital FROM waitlist w JOIN physicians p ON p.id=w.physician_id
                   JOIN hospitals h ON h.id=w.hospital_id WHERE w.id=?""",(entry_id,)).fetchone()
    return {"id":r["id"],"hospital_id":r["hospital_id"],"physician_id":r["physician_id"],"physician":r["physician"],"hospital":r["hospital"],
            "state":r["state"],"open_slots":open_slots(c,r["hospital_id"],r["physician_id"]),"created":r["created"]}
@app.post("/waitlist",status_code=201)
def join_waitlist(body:WaitIn,response:Response,id=Depends(identity)):
    actor=patient_only(id); init()
    with booking_operation(actor) as c:
        prior=c.execute("SELECT * FROM waitlist WHERE patient_id=? AND idem=?",(actor,body.idempotency_key)).fetchone()
        if prior:
            if (prior["hospital_id"],prior["physician_id"])!=(body.hospital_id,body.physician_id): fail(409,"Idempotency key reused with different details")
            response.status_code=200
            return waitlist_view(c,prior["id"])
        a=c.execute("SELECT active FROM affiliations WHERE hospital_id=? AND physician_id=?",(body.hospital_id,body.physician_id)).fetchone()
        if not a: fail(404,"Doctor not found")
        if not a["active"]: fail(409,"Doctor not taking bookings")
        if c.execute("SELECT 1 FROM waitlist WHERE patient_id=? AND hospital_id=? AND physician_id=? AND state='waiting'",
                     (actor,body.hospital_id,body.physician_id)).fetchone(): fail(409,"Already on this waitlist")
        if c.execute("SELECT count(*) FROM waitlist WHERE patient_id=? AND state='waiting'",(actor,)).fetchone()[0]>=WAITLIST_MAX:
            fail(409,f"Waitlist limit reached ({WAITLIST_MAX})")
        wid=str(uuid.uuid4()); now=time.time()
        c.execute("INSERT INTO waitlist(id,patient_id,hospital_id,physician_id,state,idem,created,updated) VALUES(?,?,?,?,'waiting',?,?,?)",
                  (wid,actor,body.hospital_id,body.physician_id,body.idempotency_key,now,now))
        audit(c,actor,"waitlist_join",wid)
        return waitlist_view(c,wid)
@app.get("/waitlist")
def list_waitlist(id=Depends(identity)):
    actor=patient_only(id); init()
    with tx() as c:
        expire(c)
        return [waitlist_view(c,r["id"]) for r in c.execute("SELECT id FROM waitlist WHERE patient_id=? ORDER BY created DESC,id",(actor,)).fetchall()]
@app.post("/waitlist/{wid}/leave")
def leave_waitlist(wid:str=PathParam(min_length=1,max_length=80),id=Depends(identity)):
    actor=patient_only(id); init()
    with booking_operation(actor) as c:
        w=c.execute("SELECT * FROM waitlist WHERE id=? AND patient_id=?",(wid,actor)).fetchone()
        if not w: fail(404,"Waitlist entry not found")
        if w["state"]=="waiting":
            c.execute("UPDATE waitlist SET state='left',updated=? WHERE id=?",(time.time(),wid)); audit(c,actor,"waitlist_leave",wid)
        return waitlist_view(c,wid)
# ---- Favourite doctors (N15). Patient-only and private (directive #11): never counted, listed or audited by doctor.
FAVOURITES_MAX=20
FavHospital=PathParam(min_length=1,max_length=80)
def favourite_view(c,f):
    r=c.execute("""SELECT p.name,h.name hospital,h.city,a.specialty,a.active FROM affiliations a JOIN physicians p ON p.id=a.physician_id
                   JOIN hospitals h ON h.id=a.hospital_id WHERE a.hospital_id=? AND a.physician_id=?""",(f["hospital_id"],f["physician_id"])).fetchone()
    return {"hospital_id":f["hospital_id"],"physician_id":f["physician_id"],"physician":r["name"],"specialty":r["specialty"],
            "hospital":r["hospital"],"city":r["city"],"taking_bookings":bool(r["active"]),
            "open_slots":open_slots(c,f["hospital_id"],f["physician_id"]) if r["active"] else 0,"saved":f["created"]}
@app.get("/favourites")
def list_favourites(id=Depends(identity)):
    actor=patient_only(id); init()
    with tx() as c:
        expire(c)
        rows=c.execute("SELECT * FROM favourites WHERE patient_id=? ORDER BY created DESC,id",(actor,)).fetchall()
        return [favourite_view(c,f) for f in rows]
@app.put("/favourites/{hospital_id}/{pid}",status_code=201)
def save_favourite(response:Response,hospital_id:str=FavHospital,pid:str=DoctorId,id=Depends(identity)):
    actor=patient_only(id); init()
    with booking_operation(actor) as c:
        f=c.execute("SELECT * FROM favourites WHERE patient_id=? AND hospital_id=? AND physician_id=?",(actor,hospital_id,pid)).fetchone()
        if f:
            response.status_code=200
            return favourite_view(c,f)
        a=c.execute("SELECT active FROM affiliations WHERE hospital_id=? AND physician_id=?",(hospital_id,pid)).fetchone()
        if not a or not a["active"]: fail(404,"Doctor not found")
        if c.execute("SELECT count(*) FROM favourites WHERE patient_id=?",(actor,)).fetchone()[0]>=FAVOURITES_MAX:
            fail(409,f"Saved doctors limit reached ({FAVOURITES_MAX})")
        fid=str(uuid.uuid4())
        c.execute("INSERT INTO favourites(id,patient_id,hospital_id,physician_id,created) VALUES(?,?,?,?,?)",(fid,actor,hospital_id,pid,time.time()))
        audit(c,actor,"favourite_add",fid)   # opaque id: the audit trail never names the doctor a patient saved
        return favourite_view(c,c.execute("SELECT * FROM favourites WHERE id=?",(fid,)).fetchone())
@app.delete("/favourites/{hospital_id}/{pid}",status_code=204)
def remove_favourite(hospital_id:str=FavHospital,pid:str=DoctorId,id=Depends(identity)):
    actor=patient_only(id); init()
    with booking_operation(actor) as c:
        f=c.execute("SELECT id FROM favourites WHERE patient_id=? AND hospital_id=? AND physician_id=?",(actor,hospital_id,pid)).fetchone()
        if f:
            c.execute("DELETE FROM favourites WHERE id=?",(f["id"],)); audit(c,actor,"favourite_remove",f["id"])
    return Response(status_code=204)
@app.get("/messages")
def list_messages(id=Depends(identity)):
    role,actor,tenant=id; init()
    with tx() as c:
        expire(c)   # a lazily reaped hold may open a time; its offers belong in this answer
        rows=c.execute("SELECT id,kind,body,channel,created,booking_id,waitlist_id,slot_id FROM outbox WHERE recipient=? ORDER BY created DESC,id DESC",(actor,)).fetchall()
        return [dict(r) for r in rows]
def queue_reminders(c,tenant,now=None,only=("",())):
    """§12.9: queue a reminder for each confirmed appointment of this hospital in the next 24 h, once per booking.
    Shared by the desk's button and the periodic job (§17.3). `only` narrows the button to the account's doctors
    (desk_doctor_sql on the booking's own doctor, ADR-0004 D4); the job covers the hospital. Returns (created, skipped)."""
    now=now if now is not None else time.time(); created=skipped=0
    # §4: a booking keeps the appointment it was made for, so the window and the text use its own time (appt_starts_at),
    # falling back to the slot's start only for a booking without one (lead decision on #118).
    appt="COALESCE(b.appt_starts_at,v.starts_at)"
    rows=c.execute("SELECT b.id bid,b.patient_id,v.*,"+appt+" appt_at FROM bookings b JOIN ("+SLOT_VIEW+") v ON v.id=b.slot_id "
                   "WHERE b.state='confirmed' AND v.hospital_id=? AND "+upcoming_sql(appt)+" AND "+appt+"<=?"+only[0]+" ORDER BY appt_at,b.id",
                   (tenant,now,now+REMINDER_WINDOW)+only[1]).fetchall()
    for r in rows:
        when=time_label({"starts_at":r["appt_at"],"start_label":r["start_label"]})
        body=(f"Reminder: your appointment with {r['dname']} at {r['hospital_name']} is on {when}. "
              "To cancel, use the booking page.")
        if simulate_message(c,r["patient_id"],"reminder_24h",f"reminder24:{r['bid']}",body,booking=r["bid"],slot=r["id"]): created+=1
        else: skipped+=1
    return created,skipped
@app.post("/reminders/simulate")
def simulate_reminders(id=Depends(identity)):
    actor,tenant=desk_only(id); init()
    with booking_operation() as c:
        created,skipped=queue_reminders(c,tenant,only=desk_doctor_sql(c,actor,tenant,"COALESCE(b.appt_physician_id,v.physician_id)"))
        audit(c,actor,"reminder_simulated",f"{tenant}:created={created},skipped={skipped}")
        return {"created":created,"skipped_duplicates":skipped}
# ---- Sessions (contract §2.2–2.4, A13, #37)
class SignIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    persona:str|None=Field(default=None,min_length=1,max_length=40)
    passcode:str|None=Field(default=None,max_length=200)
    login:str|None=Field(default=None,min_length=1,max_length=60)      # §2.8 accounts: phone number or username
    password:str|None=Field(default=None,max_length=200)
def session_view(persona,expires):
    role,actor,tenant=principal(persona)
    v={"persona":persona,"role":role,"tenant":tenant,"expires":expires,"mode":auth_mode()}
    if role=="secretary":   # ADR-0004 D4a: which appointments account this is; the server still decides every route
        r=account_row(actor); v["scope"]=r["scope"] if r is not None else None
    if persona.startswith(ACCOUNT_PREFIX):
        r=account_row(persona[len(ACCOUNT_PREFIX):])
        v.update({"account":True,"name":r["name"],"must_change_password":bool(r["must_change"])})
    return v
def revoke(c,token):
    if token: c.execute("UPDATE sessions SET revoked=1 WHERE token_hash=? AND revoked=0",(token_hash(token),))
@app.post("/session",status_code=201)
def sign_in(body:SignIn,request:Request,response:Response):
    init()
    if body.login is not None or body.password is not None:
        if body.persona is not None or body.passcode is not None: fail(422,"Sign in with a persona or with an account, not both")
        if not same_origin(request): fail(403,"Cross-site request refused")
        return account_sign_in(body,request,response)
    if body.persona not in DEMO: fail(422,"Unknown demo persona")
    if not same_origin(request): fail(403,"Cross-site request refused")
    refuse_other_app(request,DEMO[body.persona][0])
    hosted=auth_mode()!="local"
    stored=os.environ.get("TRENOVAHEALTH_DEMO_PASSCODE_HASH","").strip()
    if hosted and not stored: fail(503,"Sign-in is disabled: no demo passcode is configured")
    rejection=None
    if hosted:
        # §2.3 order: lockout first (a cheap read, no write lock), then the slow PBKDF2 check, outside any transaction.
        c=connect()
        try: fails=c.execute("SELECT count(*) FROM audit WHERE action='signin_fail' AND entity=? AND ts>?",
                             ("persona:"+body.persona,time.time()-SIGNIN_WINDOW)).fetchone()[0]
        finally: c.close()
        if fails>=SIGNIN_MAX_FAILS: fail(429,"Too many failed sign-ins; try again later")
        ok=passcode_ok(body.passcode or "",stored)
        if ok is None: fail(503,"Sign-in is disabled: the demo passcode setting is malformed")
        if not ok:
            with tx() as c: audit(c,"anonymous","signin_fail","persona:"+body.persona)
            fail(401,"Wrong passcode")
    return issue_session(body.persona,DEMO[body.persona][1],request,response)
def refuse_other_app(request,role):
    """ADR-0004 D7: an app signs in only the roles it admits; the others are told where they sign in. Checked before any
    session is written, and again on every request (identity)."""
    app=app_of(request)
    if app is None or role in APP_ROLES[app]: return
    fail(403,"This app is for patients. Hospital accounts sign in through \"For hospitals\"" if app=="patient"
         else "This account does not sign in here. Patients use the patient app; hospital staff use their hospital app")
def issue_session(key,actor,request,response,verified_hash=None):
    """§2.2: a fresh 256-bit token for a persona or an account (`acct:<id>`); the caller's old token is revoked.
    For an account sign-in, `verified_hash` is the hash the password was checked against: if a change, reset or disable
    committed since, no session is issued (Codex #112)."""
    token=""
    hosted=auth_mode()!="local"
    with tx() as c:
        if verified_hash is not None:
            r=c.execute("SELECT password_hash,disabled FROM accounts WHERE id=?",(actor,)).fetchone()
            if r is None or r["disabled"] or r["password_hash"]!=verified_hash:
                audit(c,"anonymous","signin_fail","account:"+actor)   # committed; no session is written
                token=None
        if verified_hash is None or token is not None:
            now=time.time()
            revoke(c,session_token(request))                     # no fixation: always a fresh token (this app's own)
            c.execute("DELETE FROM sessions WHERE expires<?",(now-86400,))
            token=secrets.token_urlsafe(32); expires=now+SESSION_TTL
            c.execute("INSERT INTO sessions(token_hash,persona,created,expires,mode) VALUES(?,?,?,?,?)",
                      (token_hash(token),key,now,expires,"hosted" if hosted else "local"))
            audit(c,actor,"signin","session:"+token_hash(token)[:12])
    if token is None: fail(401,"Wrong phone number, username or password")
    response.set_cookie(cookie_name(app_of(request)),token,max_age=SESSION_TTL,httponly=True,samesite="strict",secure=hosted,path="/")
    return session_view(key,expires)
@app.get("/session")
def current_session(request:Request):
    app=app_of(request); token=request.cookies.get(cookie_name(app))
    persona=live_session(token) if token else None
    if persona is not None and not admits(app,persona): persona=None   # fail closed: another app's role gets nothing
    if persona is None: fail(401,"Sign in required" if not token else "Session expired or signed out; sign in again")
    c=connect()
    try: expires=c.execute("SELECT expires FROM sessions WHERE token_hash=?",(token_hash(token),)).fetchone()["expires"]
    finally: c.close()
    return session_view(persona,expires)
@app.delete("/session",status_code=204)
def sign_out(request:Request):
    if not same_origin(request): fail(403,"Cross-site request refused")
    init()
    name=cookie_name(app_of(request)); token=request.cookies.get(name)   # this app's session only (ADR-0004 D7)
    with tx() as c:
        if token and c.execute("SELECT 1 FROM sessions WHERE token_hash=? AND revoked=0",(token_hash(token),)).fetchone():
            revoke(c,token); audit(c,"session","signout","session:"+token_hash(token)[:12])
    r=Response(status_code=204); r.delete_cookie(name,path="/"); return r

# ---- §2.8 Accounts (G5): real sign-in for patients and hospital staff, replacing the shared demo passcode ----
ACCOUNT_PREFIX="acct:"
ACCOUNT_ITERS=600_000          # PBKDF2-SHA256 (OWASP 2023); each hash stores its own count, so this can rise later
PASSWORD_MIN=10
PASSWORD_MAX=200   # the API models' max_length; the operator script enforces it too (Codex #113)
PASSWORD_CHANGE_PATHS=frozenset({"/session","/account/password"})
# The demo personas are seeded accounts with the same actor ids, so every existing row keeps its owner. They have no
# password: they sign in only as personas (§2.2).
SEED_ACCOUNTS=[("p-a","patient",None,"Patient A",None),("p-b","patient",None,"Patient B",None),
               ("s-north","secretary","north","North appointments desk","hospital"),("s-central","secretary","central","Central appointments desk","hospital"),
               ("a-north","admin","north","North hospital admin",None),("a-central","admin","central","Central hospital admin",None),
               ("sec-north","secretary","north","Dr. Demo A's secretary (North)","doctors"),
               ("doc-north","doctor","north","Dr. Demo A (North)",None)]
# The names the two desk personas had before ADR-0004; a seeded row still carrying one is renamed when it is migrated.
OLD_SEED_NAMES={"s-north":"North scheduling staff","s-central":"Central scheduling staff"}
# ADR-0004 D4a: `scope` is set for a secretary and only for one: `doctors` (named doctors, with contact numbers) or
# `hospital` (every doctor and clinic, never a contact number). There is no `staff` role.
ACCOUNTS_DDL="""CREATE TABLE IF NOT EXISTS {name}(id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('patient','secretary','admin','doctor')),
        tenant TEXT REFERENCES hospitals(id), name TEXT NOT NULL, login TEXT UNIQUE, phone TEXT, password_hash TEXT,
        must_change INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0, created REAL NOT NULL, created_by TEXT NOT NULL,
        scope TEXT CHECK(scope IN ('doctors','hospital')),
        CHECK((role='patient')=(tenant IS NULL)), CHECK((role='secretary')=(scope IS NOT NULL)))"""
MIGRATION_ACTOR="system:migration"
def migrate_accounts(c):
    """§2.8, idempotent. `login` is unique and normalised (a phone as +639XXXXXXXXX, or a lower-case username)."""
    c.execute(ACCOUNTS_DDL.format(name="accounts"))
    # §14 (G3), §19 (G10): the role list gained 'secretary' and 'doctor'; ADR-0004 D4a (TH-D8-L3a): 'staff' is gone and a
    # secretary has a scope. SQLite cannot alter a CHECK, so an older table is rebuilt once, in this transaction, keeping
    # every row and id: each `staff` account becomes `secretary` with scope `hospital` (exactly the fields it saw before,
    # never a contact number), with one `secretary_scope_hospital` audit row each; an existing secretary keeps scope
    # `doctors`, which is what it was.
    ddl=c.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='accounts'").fetchone()[0]
    if "'secretary'" not in ddl or "'doctor'" not in ddl or "'staff'" in ddl or not re.search(r"\bscope\s+TEXT\b",ddl):
        # §19: tables that point at accounts (secretary_doctors, doctor_accounts) would block the DROP, even deferred, so
        # their rows are set aside and put back unchanged in the same transaction.
        children=[t for (t,) in c.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                  if any(f[2]=="accounts" for f in c.execute(f"PRAGMA foreign_key_list('{t}')").fetchall())]
        kept={t:[tuple(r) for r in c.execute(f"SELECT * FROM '{t}'")] for t in children}
        for t in children: c.execute(f"DELETE FROM '{t}'")
        migrated=[r[0] for r in c.execute("SELECT id FROM accounts WHERE role='staff' ORDER BY id")]
        unknown=[r[0] for r in c.execute("SELECT DISTINCT role FROM accounts WHERE role NOT IN ('patient','staff','secretary','admin','doctor')")]
        if unknown: raise RuntimeError(f"accounts hold unknown roles {unknown}; refusing to migrate")   # fail closed
        has_scope="scope" in {r[1] for r in c.execute("PRAGMA table_info(accounts)")}
        scope_of="scope" if has_scope else "NULL"
        c.execute(ACCOUNTS_DDL.format(name="accounts_new"))
        c.execute("INSERT INTO accounts_new(id,role,tenant,name,login,phone,password_hash,must_change,disabled,created,created_by,scope) "
                  "SELECT id,CASE role WHEN 'staff' THEN 'secretary' ELSE role END,tenant,name,login,phone,password_hash,must_change,disabled,created,created_by,"
                  f"CASE role WHEN 'staff' THEN 'hospital' WHEN 'secretary' THEN COALESCE({scope_of},'doctors') ELSE NULL END FROM accounts")
        c.execute("DROP TABLE accounts"); c.execute("ALTER TABLE accounts_new RENAME TO accounts")
        for t,rows in kept.items():
            if rows: c.executemany(f"INSERT INTO '{t}' VALUES({','.join('?'*len(rows[0]))})",rows)
        for aid in migrated:
            audit(c,MIGRATION_ACTOR,"secretary_scope_hospital","account:"+aid)
            if aid in OLD_SEED_NAMES:
                new_name=next(x[3] for x in SEED_ACCOUNTS if x[0]==aid)
                c.execute("UPDATE accounts SET name=? WHERE id=? AND created_by='seed' AND name=?",(new_name,aid,OLD_SEED_NAMES[aid]))
    now=time.time()
    for aid,role,tenant,name,scope in SEED_ACCOUNTS:
        c.execute("INSERT OR IGNORE INTO accounts(id,role,tenant,name,created,created_by,scope) VALUES(?,?,?,?,?,'seed',?)",(aid,role,tenant,name,now,scope))
def hash_password(pw,iters=None):
    iters=iters or ACCOUNT_ITERS; salt=secrets.token_bytes(16)
    return f"pbkdf2_sha256${iters}${salt.hex()}${hashlib.pbkdf2_hmac('sha256',pw.encode(),salt,iters).hex()}"
_DUMMY_HASH=None
def dummy_hash():
    """Hashed once, so an unknown login costs the same PBKDF2 work as a wrong password (no timing oracle)."""
    global _DUMMY_HASH
    if _DUMMY_HASH is None or int(_DUMMY_HASH.split("$")[1])!=ACCOUNT_ITERS: _DUMMY_HASH=hash_password(secrets.token_hex(8))
    return _DUMMY_HASH
PHONE_RE=re.compile(r"^(?:\+?63|0)(9\d{9})$")
USER_RE=re.compile(r"^[a-z0-9][a-z0-9._-]{2,39}$")
def norm_phone(text):
    m=PHONE_RE.match(re.sub(r"[\s().-]","",text or ""))
    return "+63"+m.group(1) if m else None
def norm_login(text):
    """A Philippine mobile number in any common form, or a username. None if it is neither."""
    return norm_phone(text) or (text.strip().lower() if USER_RE.match((text or "").strip().lower()) else None)
def account_row(aid):
    c=connect()
    try: return c.execute("SELECT * FROM accounts WHERE id=?",(aid,)).fetchone()
    except sqlite3.OperationalError: return None
    finally: c.close()
def principal(key):
    """(role, actor, tenant) for a session key: a demo persona, or `acct:<id>` of an enabled account with a password."""
    if key in DEMO: return DEMO[key]
    if not key or not key.startswith(ACCOUNT_PREFIX): return None
    r=account_row(key[len(ACCOUNT_PREFIX):])
    if r is None or r["disabled"] or not r["password_hash"]: return None
    return (r["role"],r["id"],r["tenant"])
def must_change(key):
    r=account_row(key[len(ACCOUNT_PREFIX):]); return bool(r and r["must_change"])
# ---- §14 Doctor's secretary (G3): one hospital, one or more of its doctors, basic information only ----
# The doctor of a booking is the one it was made for (§4 appointment snapshot), else the slot's.
ASSIGNED_SQL=("EXISTS(SELECT 1 FROM secretary_doctors d WHERE d.hospital_id=s.hospital_id AND d.secretary_id=? "
              "AND d.physician_id=COALESCE(b.appt_physician_id,s.physician_id))")
def migrate_secretaries(c):
    new=c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='secretary_doctors'").fetchone() is None
    c.execute("""CREATE TABLE IF NOT EXISTS secretary_doctors(secretary_id TEXT NOT NULL REFERENCES accounts(id), hospital_id TEXT NOT NULL REFERENCES hospitals(id),
        physician_id TEXT NOT NULL REFERENCES physicians(id), created REAL NOT NULL, created_by TEXT NOT NULL, PRIMARY KEY(secretary_id,physician_id))""")
    c.execute(SECRETARY_CLINICS_DDL)   # ADR-0004 D4b
    # Seeded once, when the table is created: init() runs on every request, so a later removal must stay removed.
    if new and c.execute("SELECT 1 FROM affiliations WHERE hospital_id='north' AND physician_id='phy-dr-demo-a'").fetchone():
        c.execute("INSERT OR IGNORE INTO secretary_doctors VALUES('sec-north','north','phy-dr-demo-a',?,'seed')",(time.time(),))
# ADR-0004 D4b: OPD clinics have no doctor (opd_clinics has no doctor column), so a doctor's secretary is assigned
# clinics directly, like doctors. A hospital-wide desk covers every clinic of its hospital without rows here.
SECRETARY_CLINICS_DDL="""CREATE TABLE IF NOT EXISTS secretary_clinics(secretary_id TEXT NOT NULL REFERENCES accounts(id),
    hospital_id TEXT NOT NULL REFERENCES hospitals(id), clinic_id TEXT NOT NULL REFERENCES opd_clinics(id), created REAL NOT NULL,
    created_by TEXT NOT NULL, PRIMARY KEY(secretary_id,clinic_id))"""
def desk_scope(c,actor):
    """ADR-0004 D4a: this appointments account's scope, `doctors` or `hospital`, read on every request like its
    assignments, so an audited scope change takes effect at once. Anything else fails closed."""
    r=c.execute("SELECT role,scope FROM accounts WHERE id=?",(actor,)).fetchone()
    if r is None or r["role"]!="secretary" or r["scope"] not in SCOPES: fail(403,"Staff only")
    return r["scope"]
def desk_doctor(c,actor,tenant,pid):
    """True when this doctor is in the account's scope right now: every doctor of its hospital for scope `hospital`,
    else only one assigned to it (§14). The caller has checked that the doctor belongs to this hospital."""
    if desk_scope(c,actor)=="hospital": return True
    return c.execute("SELECT 1 FROM secretary_doctors WHERE secretary_id=? AND hospital_id=? AND physician_id=?",
                     (actor,tenant,pid)).fetchone() is not None
def desk_doctor_sql(c,actor,tenant,col):
    """The same rule as desk_doctor() as an SQL filter on a doctor-id column, for lists: ('', ()) for scope `hospital`."""
    if desk_scope(c,actor)=="hospital": return "",()
    return f" AND {col} IN (SELECT physician_id FROM secretary_doctors WHERE secretary_id=? AND hospital_id=?)",(actor,tenant)
def desk_clinic_ok(c,actor,tenant,clinic_id):
    """DA-297 (fixed in TH-D8-L3a): a clinic the admin removed (archived, §22.4) is out of scope for every desk. The admin
    can archive only with no number still waiting or called today or later, so no live holder is stranded; reactivating
    it (admin) brings it back, assignments included."""
    if desk_scope(c,actor)=="hospital":
        return c.execute("SELECT 1 FROM opd_clinics WHERE id=? AND hospital_id=? AND archived IS NULL",(clinic_id,tenant)).fetchone() is not None
    return c.execute("SELECT 1 FROM secretary_clinics k JOIN opd_clinics o ON o.id=k.clinic_id AND o.hospital_id=k.hospital_id "
                     "WHERE k.secretary_id=? AND k.hospital_id=? AND k.clinic_id=? AND o.archived IS NULL",(actor,tenant,clinic_id)).fetchone() is not None
def desk_clinic(c,actor,tenant,clinic_id):
    """§15 (D4b): an OPD clinic of this hospital in the account's scope. Another hospital's clinic, or one outside the
    scope, reads as missing (A11)."""
    if not desk_clinic_ok(c,actor,tenant,clinic_id): fail(404,"Clinic not found")
    return c.execute("SELECT * FROM opd_clinics WHERE id=?",(clinic_id,)).fetchone()
def desk_may(c,role,actor,bid):
    """A hospital-wide desk acts on every booking at its hospital (the caller has checked the hospital); a doctor's
    secretary only on the bookings of a doctor assigned to them right now, so removing an assignment takes effect at
    once; a doctor (§19) only on their own. Any other role: never (fail closed)."""
    if role=="doctor": return doctor_owns(c,actor,bid)
    if role!="secretary": return False
    if desk_scope(c,actor)=="hospital": return True
    return c.execute("SELECT 1 FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.id=? AND "+ASSIGNED_SQL,(bid,actor)).fetchone() is not None
def patient_contact(c,patient_id):
    r=c.execute("SELECT phone FROM accounts WHERE id=?",(patient_id,)).fetchone()
    return r["phone"] if r and r["phone"] else None
def patient_name(c,patient_id):
    r=c.execute("SELECT name FROM accounts WHERE id=?",(patient_id,)).fetchone()
    return r["name"] if r else "Name not on file"
def check_password_rules(pw):
    if len(pw)<PASSWORD_MIN: fail(422,f"Password must be at least {PASSWORD_MIN} characters")
    if pw.strip()!=pw: fail(422,"Password must not start or end with a space")
def account_sign_in(body,request,response):
    """§2.8 order: lockout (a read) -> PBKDF2 outside any transaction -> session write. One message for every failure."""
    login=norm_login(body.login or ""); who="login:"+token_hash(login or (body.login or ""))[:16]   # never the raw phone
    c=connect()
    try:
        fails=c.execute("SELECT count(*) FROM audit WHERE action='signin_fail' AND entity=? AND ts>?",(who,time.time()-SIGNIN_WINDOW)).fetchone()[0]
        r=c.execute("SELECT * FROM accounts WHERE login=?",(login,)).fetchone() if login else None
    finally: c.close()
    if fails>=SIGNIN_MAX_FAILS: fail(429,"Too many failed sign-ins; try again later")
    stored=r["password_hash"] if r is not None and r["password_hash"] else dummy_hash()
    ok=passcode_ok(body.password or "",stored)
    if not ok or r is None or not r["password_hash"] or r["disabled"]:
        with tx() as c: audit(c,"anonymous","signin_fail",who)
        fail(401,"Wrong phone number, username or password")
    refuse_other_app(request,r["role"])   # after the password check, so it reveals nothing about an unknown login
    return issue_session(ACCOUNT_PREFIX+r["id"],r["id"],request,response,verified_hash=r["password_hash"])
def revoke_account_sessions(c,aid,keep=None):
    c.execute("UPDATE sessions SET revoked=1 WHERE persona=? AND revoked=0 AND token_hash IS NOT ?",(ACCOUNT_PREFIX+aid,keep))
def phone_shaped(text): return norm_phone(text) is not None
def demo_personas_on():
    """§2.2: local mode always; hosted mode only while the owner keeps a demo passcode configured."""
    return auth_mode()=="local" or bool(os.environ.get("TRENOVAHEALTH_DEMO_PASSCODE_HASH","").strip())
def registration_open():
    """§2.8: patients may create accounts in local mode (synthetic). In hosted mode only when the owner opens it, after
    the privacy notice is published (Data Privacy Act; owner-only). Any other value is closed (fail closed).
    DA-152: never while the shared demo passcode is configured, so real patients never share a site with personas that
    anyone holding one secret can act as."""
    if auth_mode()=="local": return True
    return os.environ.get("TRENOVAHEALTH_REGISTRATION","").strip()=="open" and not demo_personas_on()
def real_admin(id):
    """§2.8, DA-152: in hosted mode only an admin's own account (not the shared-passcode persona) manages staff accounts."""
    actor,tenant=admin_only(id)
    if auth_mode()!="local":
        r=account_row(actor)
        if r is None or not r["login"]: fail(403,"Sign in with your own admin account to manage staff accounts")
    return actor,tenant
class RegisterIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    name:str=Field(min_length=1,max_length=80)
    phone:str=Field(min_length=1,max_length=30)
    password:str=Field(min_length=1,max_length=200)
@app.post("/accounts",status_code=201)
def register(body:RegisterIn,request:Request,response:Response):
    if not same_origin(request): fail(403,"Cross-site request refused")
    if not registration_open(): fail(403,"Registration is closed")
    refuse_other_app(request,"patient")   # a new account is a patient's: only the patient app (or an API client) creates one
    init()
    name=" ".join(body.name.split()); phone=norm_phone(body.phone)
    if not name: fail(422,"Name is required")
    if not phone: fail(422,"Enter a Philippine mobile number, for example 0917 123 4567")
    check_password_rules(body.password)
    pw=hash_password(body.password)   # outside the transaction: PBKDF2 is slow
    aid="p-"+secrets.token_hex(8)
    with tx() as c:
        if c.execute("SELECT 1 FROM accounts WHERE login=?",(phone,)).fetchone(): fail(409,"This phone number already has an account. Sign in instead")
        c.execute("INSERT INTO accounts(id,role,tenant,name,login,phone,password_hash,created,created_by) VALUES(?,?,?,?,?,?,?,?,?)",
                  (aid,"patient",None,name,phone,phone,pw,time.time(),"self"))
        audit(c,aid,"account_created","account:"+aid)
    return issue_session(ACCOUNT_PREFIX+aid,aid,request,response)
class PasswordIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    current:str=Field(min_length=1,max_length=200)
    new:str=Field(min_length=1,max_length=200)
@app.post("/account/password")
def change_password(body:PasswordIn,request:Request,id=Depends(identity)):
    role,actor,tenant=id; init()
    r=account_row(actor)
    if r is None or not r["password_hash"]: fail(409,"This demo persona has no password to change")
    if not passcode_ok(body.current,r["password_hash"]): fail(403,"Current password is wrong")
    check_password_rules(body.new)
    if body.new==body.current: fail(422,"Choose a new password")
    pw=hash_password(body.new); token=session_token(request); th=token_hash(token) if token else None
    with tx() as c:
        # Codex #112: only if nothing changed since the check (no reset, disable or other change) and this session is still
        # live. Otherwise a change already under way could undo an admin's reset.
        live=th and c.execute("SELECT 1 FROM sessions WHERE token_hash=? AND persona=? AND revoked=0 AND expires>?",
                              (th,ACCOUNT_PREFIX+actor,time.time())).fetchone()
        cur=c.execute("UPDATE accounts SET password_hash=?,must_change=0 WHERE id=? AND password_hash=? AND disabled=0",
                      (pw,actor,r["password_hash"])) if live else None
        if cur is None or cur.rowcount!=1:
            ok=False
        else:
            ok=True
            revoke_account_sessions(c,actor,keep=th)   # other devices are signed out
            audit(c,actor,"password_changed","account:"+actor)
    if not ok: fail(409,"Your account changed while you were doing this. Sign in again")
    return {"ok":True}
# Hospital admins manage their own hospital's staff accounts (§2.8). Patients' accounts are never listed.
STAFF_ACCOUNT_FIELDS=("id","role","scope","name","login","disabled","must_change_password","created","doctors","clinics","physician")
HOSPITAL_ACCOUNT_ROLES=("secretary","doctor")   # what a hospital admin creates and manages (§2.8, §14, §19; ADR-0004 D4a)
def staff_account_view(r,c=None):
    doctors=clinics=None
    if r["role"]=="secretary" and c is not None:   # §14: the doctors and (D4b) clinics this secretary works for, by name
        doctors=[{"id":d["physician_id"],"name":d["name"]} for d in c.execute(
            "SELECT d.physician_id,p.name FROM secretary_doctors d JOIN physicians p ON p.id=d.physician_id "
            "WHERE d.secretary_id=? AND d.hospital_id=? ORDER BY p.name,d.physician_id",(r["id"],r["tenant"]))]
        clinics=[{"id":k["clinic_id"],"name":k["name"]} for k in c.execute(
            "SELECT k.clinic_id,o.name FROM secretary_clinics k JOIN opd_clinics o ON o.id=k.clinic_id "
            "WHERE k.secretary_id=? AND k.hospital_id=? ORDER BY o.name,k.clinic_id",(r["id"],r["tenant"]))]
    physician=None
    if r["role"]=="doctor" and c is not None:   # §19: the roster entry this doctor account is, by roster name
        d=c.execute("SELECT d.physician_id,p.name FROM doctor_accounts d JOIN physicians p ON p.id=d.physician_id "
                    "WHERE d.account_id=? AND d.hospital_id=?",(r["id"],r["tenant"])).fetchone()
        physician={"id":d["physician_id"],"name":d["name"]} if d else None
    return {"id":r["id"],"role":r["role"],"scope":r["scope"],"name":r["name"],"login":r["login"],"disabled":bool(r["disabled"]),
            "must_change_password":bool(r["must_change"]),"created":r["created"],"doctors":doctors,"clinics":clinics,"physician":physician}
def own_staff_account(c,tenant,aid,role=None):
    r=c.execute("SELECT * FROM accounts WHERE id=? AND role IN ('secretary','doctor') AND tenant=? AND login IS NOT NULL",(aid,tenant)).fetchone()
    if r is not None and role is not None and r["role"]!=role: r=None
    if r is None: fail(404,"Account not found")
    return r
class StaffAccountIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    name:str=Field(min_length=1,max_length=80)
    login:str=Field(min_length=3,max_length=40)
    password:str=Field(min_length=1,max_length=200)
    role:str=Field(pattern=r"^(secretary|doctor)$")   # ADR-0004 D4a: an appointments account (§14) or a doctor (§19)
    # ADR-0004 D4a: required for a secretary, refused otherwise. `hospital` covers every doctor and clinic and never sees a
    # contact number; `doctors` must name at least one doctor here (doctor_ids), and sees name and number for them only.
    scope:str|None=Field(default=None,pattern=r"^(doctors|hospital)$")
    doctor_ids:list[str]|None=Field(default=None,max_length=50)
    physician_id:str|None=Field(default=None,min_length=1,max_length=80)   # §19: required for a doctor, refused otherwise
class ScopeIn(BaseModel):
    """ADR-0004 D4a: an explicit, audited change between the two scopes. `doctors` names at least one doctor."""
    model_config=ConfigDict(extra="forbid")
    scope:str=Field(pattern=r"^(doctors|hospital)$")
    doctor_ids:list[str]|None=Field(default=None,max_length=50)
def check_scope(c,tenant,scope,doctor_ids):
    """ADR-0004 D4a: a `doctors` account names at least one doctor of this hospital's roster; a `hospital` desk names none
    (it already covers every doctor, and naming doctors must never be a way to give it contact numbers). Returns the
    distinct doctor ids, in the order given."""
    ids=list(dict.fromkeys(doctor_ids or []))
    if scope=="hospital":
        if ids: fail(422,"A hospital-wide desk names no doctors: it covers all of them, and never sees contact numbers")
        return []
    if not ids: fail(422,"A doctor's secretary must name at least one doctor (doctor_ids)")
    for pid in ids:
        if not c.execute("SELECT 1 FROM affiliations WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchone(): fail(404,"Doctor not found")
    return ids
def assign_doctors(c,actor,tenant,aid,ids):
    for pid in ids:
        if c.execute("INSERT OR IGNORE INTO secretary_doctors VALUES(?,?,?,?,?)",(aid,tenant,pid,time.time(),actor)).rowcount:
            audit(c,actor,"secretary_assigned",f"account:{aid}:{pid}")
class TempPasswordIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    password:str=Field(min_length=1,max_length=200)
AccountId=PathParam(min_length=1,max_length=60)
@app.get("/admin/accounts")
def list_staff_accounts(id=Depends(identity)):
    actor,tenant=real_admin(id); init()
    with tx() as c:
        return [staff_account_view(r,c) for r in c.execute("SELECT * FROM accounts WHERE role IN ('secretary','doctor') AND tenant=? AND login IS NOT NULL ORDER BY name,id",(tenant,)).fetchall()]
@app.post("/admin/accounts",status_code=201)
def create_staff_account(body:StaffAccountIn,id=Depends(identity)):
    actor,tenant=real_admin(id); init()
    name=" ".join(body.name.split()); login=body.login.strip().lower()
    if not name: fail(422,"Name is required")
    if not USER_RE.match(login): fail(422,"Username: 3 to 40 lower-case letters, digits, dots, dashes or underscores")
    if phone_shaped(login): fail(422,"A username cannot be a phone number")
    if (body.role=="doctor")!=(body.physician_id is not None): fail(422,"A doctor account needs physician_id; other accounts take none")
    if (body.role=="secretary")!=(body.scope is not None): fail(422,"An appointments account needs scope (doctors or hospital); a doctor account takes none")
    if body.role!="secretary" and body.doctor_ids is not None: fail(422,"Only a doctor's secretary names doctors (doctor_ids)")
    check_password_rules(body.password)
    pw=hash_password(body.password); aid=f"{ {'secretary':'sec','doctor':'doc'}[body.role]}-{tenant}-{secrets.token_hex(4)}"
    with tx() as c:
        if body.role=="doctor": check_doctor_link(c,tenant,body.physician_id)   # §19: own roster, one account per doctor
        ids=check_scope(c,tenant,body.scope,body.doctor_ids) if body.role=="secretary" else []
        if c.execute("SELECT 1 FROM accounts WHERE login=?",(login,)).fetchone(): fail(409,"This username is taken")
        c.execute("INSERT INTO accounts(id,role,tenant,name,login,password_hash,must_change,created,created_by,scope) VALUES(?,?,?,?,?,?,1,?,?,?)",
                  (aid,body.role,tenant,name,login,pw,time.time(),actor,body.scope))
        if body.role=="doctor":
            c.execute("INSERT INTO doctor_accounts(account_id,hospital_id,physician_id,created,created_by) VALUES(?,?,?,?,?)",
                      (aid,tenant,body.physician_id,time.time(),actor))
        audit(c,actor,{"secretary":"secretary_account_created","doctor":"doctor_account_created"}[body.role],"account:"+aid)
        if body.scope=="hospital": audit(c,actor,"secretary_scope_hospital","account:"+aid)   # the explicit hospital-wide choice
        assign_doctors(c,actor,tenant,aid,ids)
        return staff_account_view(own_staff_account(c,tenant,aid),c)
@app.put("/admin/accounts/{aid}/scope")
def set_secretary_scope(body:ScopeIn,aid:str=AccountId,id=Depends(identity)):
    """ADR-0004 D4a: change an appointments account between `doctors` and `hospital`, explicitly and audited. To
    `hospital`: its named doctors and clinics are removed (each removal audited), so it sees today's desk fields only.
    To `doctors`: the named doctors are assigned. The same scope again changes nothing."""
    actor,tenant=real_admin(id); init()
    with tx() as c:
        r=own_staff_account(c,tenant,aid,role="secretary")
        ids=check_scope(c,tenant,body.scope,body.doctor_ids)
        if r["scope"]!=body.scope:
            c.execute("UPDATE accounts SET scope=? WHERE id=?",(body.scope,aid))
            audit(c,actor,"secretary_scope_"+body.scope,"account:"+aid)
            if body.scope=="hospital":
                for (pid,) in c.execute("SELECT physician_id FROM secretary_doctors WHERE secretary_id=? AND hospital_id=? ORDER BY physician_id",(aid,tenant)).fetchall():
                    c.execute("DELETE FROM secretary_doctors WHERE secretary_id=? AND physician_id=?",(aid,pid)); audit(c,actor,"secretary_unassigned",f"account:{aid}:{pid}")
                for (cid,) in c.execute("SELECT clinic_id FROM secretary_clinics WHERE secretary_id=? AND hospital_id=? ORDER BY clinic_id",(aid,tenant)).fetchall():
                    c.execute("DELETE FROM secretary_clinics WHERE secretary_id=? AND clinic_id=?",(aid,cid)); audit(c,actor,"secretary_clinic_unassigned",f"account:{aid}:{cid}")
            assign_doctors(c,actor,tenant,aid,ids)
        return staff_account_view(own_staff_account(c,tenant,aid),c)
@app.post("/admin/accounts/{aid}/disable")
def disable_staff_account(aid:str=AccountId,id=Depends(identity)):
    actor,tenant=real_admin(id); init()
    with tx() as c:
        r=own_staff_account(c,tenant,aid)
        if not r["disabled"]:
            c.execute("UPDATE accounts SET disabled=1 WHERE id=?",(aid,)); revoke_account_sessions(c,aid)
            audit(c,actor,"staff_account_disabled","account:"+aid)
        return staff_account_view(own_staff_account(c,tenant,aid),c)
@app.post("/admin/accounts/{aid}/enable")
def enable_staff_account(aid:str=AccountId,id=Depends(identity)):
    actor,tenant=real_admin(id); init()
    with tx() as c:
        r=own_staff_account(c,tenant,aid)
        if r["disabled"]:
            c.execute("UPDATE accounts SET disabled=0 WHERE id=?",(aid,)); audit(c,actor,"staff_account_enabled","account:"+aid)
        return staff_account_view(own_staff_account(c,tenant,aid),c)
@app.post("/admin/accounts/{aid}/password")
def reset_staff_password(body:TempPasswordIn,aid:str=AccountId,id=Depends(identity)):
    actor,tenant=real_admin(id); init()
    check_password_rules(body.password); pw=hash_password(body.password)
    with tx() as c:
        own_staff_account(c,tenant,aid)
        c.execute("UPDATE accounts SET password_hash=?,must_change=1 WHERE id=?",(pw,aid)); revoke_account_sessions(c,aid)
        audit(c,actor,"staff_password_reset","account:"+aid)
        return staff_account_view(own_staff_account(c,tenant,aid),c)

# §14: the hospital admin assigns its own secretaries to its own roster's doctors. Both directions are audited.
# ADR-0004 D4a: only a `doctors` account takes doctors or clinics. A hospital-wide desk already covers all of them, and
# naming a doctor is how an account gets that doctor's patients' numbers, so it is refused there: an admin cannot make a
# hospital-scope desk contact-visible (409); changing the scope is its own audited action (PUT .../scope).
HOSPITAL_DESK_NAMES_NONE="A hospital-wide desk covers every doctor and clinic and never sees contact numbers; change its scope to doctors first"
@app.post("/admin/secretaries/{aid}/doctors/{pid}")
def assign_secretary(aid:str=AccountId,pid:str=DoctorId,id=Depends(identity)):
    actor,tenant=real_admin(id); init()
    with tx() as c:
        r=own_staff_account(c,tenant,aid,role="secretary")
        if not c.execute("SELECT 1 FROM affiliations WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchone(): fail(404,"Doctor not found")
        if r["scope"]!="doctors": fail(409,HOSPITAL_DESK_NAMES_NONE)
        assign_doctors(c,actor,tenant,aid,[pid])
        return staff_account_view(own_staff_account(c,tenant,aid),c)
@app.delete("/admin/secretaries/{aid}/doctors/{pid}")
def unassign_secretary(aid:str=AccountId,pid:str=DoctorId,id=Depends(identity)):
    actor,tenant=real_admin(id); init()
    with tx() as c:
        own_staff_account(c,tenant,aid,role="secretary")
        if c.execute("DELETE FROM secretary_doctors WHERE secretary_id=? AND hospital_id=? AND physician_id=?",(aid,tenant,pid)).rowcount:
            audit(c,actor,"secretary_unassigned",f"account:{aid}:{pid}")
        return staff_account_view(own_staff_account(c,tenant,aid),c)
# ADR-0004 D4b: a doctor's secretary runs the OPD desk only for the clinics the admin assigns to it, like its doctors.
@app.post("/admin/secretaries/{aid}/clinics/{cid}")
def assign_secretary_clinic(aid:str=AccountId,cid:str=PathParam(min_length=1,max_length=80),id=Depends(identity)):
    actor,tenant=real_admin(id); init()
    with tx() as c:
        r=own_staff_account(c,tenant,aid,role="secretary")
        if not c.execute("SELECT 1 FROM opd_clinics WHERE id=? AND hospital_id=? AND archived IS NULL",(cid,tenant)).fetchone():
            fail(404,"Clinic not found")   # another hospital's, or removed (§22.4, DA-297)
        if r["scope"]!="doctors": fail(409,HOSPITAL_DESK_NAMES_NONE)
        if c.execute("INSERT OR IGNORE INTO secretary_clinics VALUES(?,?,?,?,?)",(aid,tenant,cid,time.time(),actor)).rowcount:
            audit(c,actor,"secretary_clinic_assigned",f"account:{aid}:{cid}")
        return staff_account_view(own_staff_account(c,tenant,aid),c)
@app.delete("/admin/secretaries/{aid}/clinics/{cid}")
def unassign_secretary_clinic(aid:str=AccountId,cid:str=PathParam(min_length=1,max_length=80),id=Depends(identity)):
    actor,tenant=real_admin(id); init()
    with tx() as c:
        own_staff_account(c,tenant,aid,role="secretary")
        if c.execute("DELETE FROM secretary_clinics WHERE secretary_id=? AND hospital_id=? AND clinic_id=?",(aid,tenant,cid)).rowcount:
            audit(c,actor,"secretary_clinic_unassigned",f"account:{aid}:{cid}")
        return staff_account_view(own_staff_account(c,tenant,aid),c)

# ---- §18 Reports and the staff audit view (G11; B10, DA-124, DA-142) ----
# Aggregates for the hospital admin: counts only, never a patient id, name or anything that links one patient's
# records. Small counts are suppressed by whole groups, so no count from 1 to 4 can be worked out from a report (§18).
REPORT_MAX_DAYS=92
SMALL_CELL=5                 # a count from 1 to SMALL_CELL-1 is small
SUPPRESSED="<5"              # a small lone count (it adds up with nothing shown)
HIDDEN="hidden"              # every count of a block that holds a count from 1 to 4
def small(n): return isinstance(n,int) and 0<n<SMALL_CELL
ATTENDANCE=("seen","arrived","no_show","not_recorded","upcoming")
QUEUE_PARTS=("issued","issued_app","issued_walk_in","served","no_show","cancelled","still_open")   # issued = app + walk-in = the rest
LONE_OUTCOMES=("cancelled_by_patient","cancelled_by_hospital","expired","unanswered","moved")
OUTCOMES=("confirmed","pending")+LONE_OUTCOMES
# The bookings group: published times hold at most one live booking each (one_active_slot), so confirmed + pending <=
# published_times, and confirmed = the attendance parts. All of them stand or fall together.
BOOKINGS_GROUP=["published_times","confirmed","pending"]+["att."+k for k in ATTENDANCE]
def report_model(ndoctors,nclinics):
    """The §18 suppression model: (blocks, lone cells).
    - The bookings block: published times, confirmed, pending, the attendance parts and every doctor's confirmed count.
    - The OPD block: the hospital's OPD counts and every clinic's row.
    - A lone cell (a booking outcome other than confirmed or pending) adds up with nothing shown and is bounded by
      nothing shown."""
    return ([list(BOOKINGS_GROUP)+[f"d{i}.confirmed" for i in range(ndoctors)],
             ["opd."+k for k in QUEUE_PARTS]+[f"c{i}.{k}" for i in range(nclinics) for k in QUEUE_PARTS]],list(LONE_OUTCOMES))
def suppress_report(raw,ndoctors,nclinics):
    """§18: if any count in a block is from 1 to 4, every count in the block is "hidden"; otherwise all are shown. A lone
    count from 1 to 4 is "<5". Returns {cell: int|"<5"|"hidden"}. One rule, no special cases: a hidden block tells a
    reader only that some count in it is from 1 to 4."""
    blocks,lone=report_model(ndoctors,nclinics)
    out={k:(SUPPRESSED if small(raw[k]) else raw[k]) for k in lone}
    for b in blocks:
        hide=any(small(raw[k]) for k in b)
        out.update({k:(HIDDEN if hide else raw[k]) for k in b})
    return out
def safe_pct(part,whole):
    """A whole-number percentage, or None when it would reveal a small count: the part, the rest (whole - part) and the
    whole must each be 0 or at least SMALL_CELL (§18). The caller also checks that the counts are shown."""
    if whole<SMALL_CELL or small(part) or small(whole-part): return None
    return round(100*part/whole)
def report_range(start,end):
    """(first, last) Manila days of a report; the default is the 30 days ending today. At most REPORT_MAX_DAYS days."""
    last=parse_day(end) if end else manila_today()
    first=parse_day(start) if start else last-timedelta(days=29)
    if first>last: fail(422,"'from' must be on or before 'to'")
    if (last-first).days+1>REPORT_MAX_DAYS: fail(422,f"A report covers at most {REPORT_MAX_DAYS} days")
    return first,last
def ReportDay(alias): return Query(None,alias=alias,pattern=r"^\d{4}-\d{2}-\d{2}$")
def range_bounds(first,last):
    """[start, end) epoch seconds of Manila days first..last inclusive."""
    return (datetime(first.year,first.month,first.day,tzinfo=MANILA).timestamp(),
            datetime(last.year,last.month,last.day,tzinfo=MANILA).timestamp()+86400)
# A booking counts on the day of its appointment (the snapshot it was made for, else its slot's time).
APPT_AT="COALESCE(b.appt_starts_at,s.starts_at)"
REPORT_BOOKINGS=f"FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE s.hospital_id=? AND {APPT_AT}>=? AND {APPT_AT}<?"
# A cancel by the patient: by the booking's own patient, or by a patient since anonymised or deleted (§16: their audit
# rows then carry the actor 'erased', and the booking a tombstone id). So retention never moves a count between columns.
BY_PATIENT_CANCEL="EXISTS(SELECT 1 FROM audit x WHERE x.entity=b.id AND x.action='cancel' AND x.actor IN (b.patient_id,'erased'))"
def n0(x): return x or 0
def report_counts(c,tenant,first,last,now):
    """The raw counts of §18 for one hospital and range, plus the exact counts that are not about patients (closed and
    full days). Never leaves this module unsuppressed."""
    lo,hi=range_bounds(first,last); args=(tenant,lo,hi); v={}
    exact={}
    # §9.8: a withdrawn time counts for nothing. It never holds a live booking (withdrawing a booked time is refused), so
    # confirmed + pending <= published_times still holds.
    v["published_times"]=c.execute("SELECT count(*) FROM slots s WHERE s.hospital_id=? AND s.withdrawn IS NULL AND s.starts_at>=? AND s.starts_at<?",args).fetchone()[0]
    o=c.execute("SELECT SUM(b.state='confirmed'),SUM(b.state IN ('held','requested')),"
                f"SUM(b.state='canceled' AND {BY_PATIENT_CANCEL}),SUM(b.state='canceled' AND NOT {BY_PATIENT_CANCEL}),"
                "SUM(b.state='expired'),SUM(b.state='unanswered'),SUM(b.state='rescheduled') "+REPORT_BOOKINGS,args).fetchone()
    v.update({k:n0(x) for k,x in zip(OUTCOMES,o)})
    a=c.execute(f"SELECT SUM(b.attendance='seen'),SUM(b.attendance='arrived'),SUM(b.attendance='no_show'),"
                f"SUM(b.attendance IS NULL AND {APPT_AT}<=?),SUM(b.attendance IS NULL AND {APPT_AT}>?) "+REPORT_BOOKINGS+" AND b.state='confirmed'",
                (now,now)+args).fetchone()
    v.update({"att."+k:n0(x) for k,x in zip(ATTENDANCE,a)})
    # §6a request mode: from the patient's request to the hospital's answer: a confirm by a person, or a decline of the
    # still-pending request by anyone but the patient, one at a time ('cancel') or by cancelling the doctor's day
    # ('hospital_cancel', §9.8). The automatic confirm of an 'auto' hospital is not an answer, and a cancel after any
    # confirm cancels a booking, it does not answer a request. A withdrawn request has no answer.
    waits=[r[0] for r in c.execute(
        "SELECT (SELECT MIN(x.ts) FROM audit x WHERE x.entity=b.id AND x.ts>=q.t AND ((x.action='confirm' AND x.actor NOT LIKE 'system%') "
        "OR (x.action IN ('cancel','hospital_cancel') AND x.actor NOT IN (b.patient_id,'erased') AND NOT EXISTS("
        "SELECT 1 FROM audit y WHERE y.entity=b.id AND y.action='confirm' AND y.ts>=q.t AND y.ts<=x.ts))))-q.t "
        "FROM (SELECT entity,MIN(ts) t FROM audit WHERE action='request' GROUP BY entity) q "
        f"JOIN bookings b ON b.id=q.entity JOIN slots s ON s.id=b.slot_id WHERE s.hospital_id=? AND {APPT_AT}>=? AND {APPT_AT}<?",args) if r[0] is not None]
    doctors=c.execute("SELECT a.physician_id,p.name,a.specialty FROM affiliations a JOIN physicians p ON p.id=a.physician_id "
                      "WHERE a.hospital_id=? ORDER BY p.name,a.physician_id",(tenant,)).fetchall()
    for i,d in enumerate(doctors):
        v[f"d{i}.confirmed"]=n0(c.execute("SELECT SUM(b.state='confirmed') "+REPORT_BOOKINGS+" AND COALESCE(b.appt_physician_id,s.physician_id)=?",
                                         args+(d["physician_id"],)).fetchone()[0])
    clinics=c.execute("SELECT * FROM opd_clinics WHERE hospital_id=? ORDER BY name,id",(tenant,)).fetchall()
    dlo,dhi=first.isoformat(),last.isoformat()
    for i,cl in enumerate(clinics):
        t=c.execute("SELECT count(*),SUM(source='app'),SUM(source='walk_in'),SUM(state='done'),SUM(state='no_show'),SUM(state='cancelled'),"
                    "SUM(state IN ('waiting','called')) FROM queue_tickets WHERE clinic_id=? AND day BETWEEN ? AND ?",(cl["id"],dlo,dhi)).fetchone()
        v.update({f"c{i}.{k}":n0(x) for k,x in zip(QUEUE_PARTS,t)})
        exact[f"c{i}.closed_days"]=c.execute("SELECT count(*) FROM queue_closed WHERE clinic_id=? AND day BETWEEN ? AND ?",(cl["id"],dlo,dhi)).fetchone()[0]
        # Full for the app that day, by the same rule as POST /queue/tickets, with the clinic's settings as they are now.
        exact[f"c{i}.full_days"]=sum(1 for d in c.execute("SELECT SUM(source='app'),SUM(source='walk_in') FROM queue_tickets WHERE clinic_id=? "
                                                         "AND day BETWEEN ? AND ? GROUP BY day",(cl["id"],dlo,dhi)) if app_room(cl,n0(d[0]),n0(d[1]))<=0)
    for k in QUEUE_PARTS: v["opd."+k]=sum(v[f"c{i}.{k}"] for i in range(len(clinics)))
    for k in ("closed_days","full_days"): exact["opd."+k]=sum(exact[f"c{i}.{k}"] for i in range(len(clinics)))
    return v,exact,waits,doctors,clinics
def shown(out,*keys): return all(isinstance(out[k],int) for k in keys)
REPORT_NOTES=("A group of counts that add up (a total and its parts, or one doctor's or one clinic's row) is shown only when "
              "none of them is from 1 to 4; otherwise the whole group shows as \"hidden\". A count that adds up with nothing "
              "shown shows as \"<5\".",
              "A percentage or median is left out when any count it uses is hidden or it would reveal a count below 5.",
              "Times published belong to the bookings group: one live booking per time, so they bound the bookings. Closed and "
              "full days are not about patients and are shown exactly.",
              "Bookings count on the day of the appointment (Manila time). Times that were never published are not counted.",
              "Full days use each clinic's capacity and walk-in reserve as they are set now.",
              "Attendance is what the hospital's desk recorded. \"Not recorded\" means the visit time passed with no record.")
@app.get("/admin/reports")
def admin_report(start:str|None=ReportDay("from"),end:str|None=ReportDay("to"),id=Depends(identity)):
    """§18 (G11): the hospital's own aggregates for a date range. Counts only; small counts suppressed by group."""
    actor,tenant=admin_only(id); first,last=report_range(start,end); init()
    with tx() as c:
        expire(c)   # a lapsed hold or unanswered request is counted as what it now is
        raw,exact,waits,doctors,clinics=report_counts(c,tenant,first,last,time.time())
    out=suppress_report(raw,len(doctors),len(clinics))
    q=["opd."+k for k in QUEUE_PARTS]; booked=shown(out,*BOOKINGS_GROUP)
    return {"hospital_id":tenant,"from":first.isoformat(),"to":last.isoformat(),"days":(last-first).days+1,"timezone":"Asia/Manila",
            "small_count":SUPPRESSED,"hidden":HIDDEN,
            "bookings":{"published_times":out["published_times"],
                        "utilisation_pct":safe_pct(raw["confirmed"],raw["published_times"]) if booked else None,
                        "outcomes":{k:out[k] for k in OUTCOMES},
                        "median_minutes_to_answer":round(statistics.median(waits)/60) if booked and len(waits)>=SMALL_CELL else None,
                        "attendance":{k:out["att."+k] for k in ATTENDANCE},
                        "no_show_rate_pct":safe_pct(raw["att.no_show"],raw["att.seen"]+raw["att.arrived"]+raw["att.no_show"]) if booked else None},
            "opd":dict({k:out["opd."+k] for k in QUEUE_PARTS},closed_days=exact["opd.closed_days"],full_days=exact["opd.full_days"],
                       walk_in_share_pct=safe_pct(raw["opd.issued_walk_in"],raw["opd.issued"]) if shown(out,*q) else None),
            "by_doctor":[{"doctor":d["name"],"specialty":d["specialty"],"confirmed":out[f"d{i}.confirmed"]}
                         for i,d in enumerate(doctors)],
            "by_clinic":[{"clinic":cl["name"],**{k:out[f"c{i}.{k}"] for k in QUEUE_PARTS},
                          "closed_days":exact[f"c{i}.closed_days"],"full_days":exact[f"c{i}.full_days"]} for i,cl in enumerate(clinics)],
            "notes":list(REPORT_NOTES)}
# DA-142, DA-154, DA-160: who among the hospital's own staff, secretaries, doctors and admins looked at patients' names, and what was
# done to their accounts. Staff display names only: never a patient, a booking or a patient's account.
NAME_VIEW_ACTIONS={"view_patient_names":"Booking list with patient names (desk)","secretary_view":"Booking with name and number (secretary)",
                   "doctor_view":"Own patient's booking with name and number (doctor, §19)"}
ACCOUNT_ACTIONS={"signin":"Signed in","password_changed":"Changed own password","staff_account_created":"Staff account created",
                 "secretary_account_created":"Secretary account created","doctor_account_created":"Doctor account created","staff_account_disabled":"Account disabled",
                 "staff_account_enabled":"Account enabled","staff_password_reset":"Password reset by admin",
                 "secretary_assigned":"Secretary assigned to a doctor","secretary_unassigned":"Secretary removed from a doctor",
                 "secretary_clinic_assigned":"Secretary assigned to an OPD clinic","secretary_clinic_unassigned":"Secretary removed from an OPD clinic",
                 "secretary_scope_hospital":"Made a hospital-wide appointments desk (no contact numbers)",
                 "secretary_scope_doctors":"Made a doctor's secretary (named doctors only)"}
AUDIT_VIEW_MAX=500
@app.get("/admin/audit")
def admin_audit(start:str|None=ReportDay("from"),end:str|None=ReportDay("to"),id=Depends(identity)):
    actor,tenant=real_admin(id); first,last=report_range(start,end); init()
    lo,hi=range_bounds(first,last)
    with tx() as c:
        people={r["id"]:r for r in c.execute("SELECT id,role,name FROM accounts WHERE tenant=? AND role IN ('secretary','doctor','admin')",(tenant,))}
        ids=list(people); marks=",".join("?"*len(ids)) or "NULL"
        views=[{"staff_name":people[r["actor"]]["name"],"role":people[r["actor"]]["role"],"what":NAME_VIEW_ACTIONS[r["action"]],
                "views":r["n"],"last_at":iso_utc(r["last"])}
               for r in c.execute(f"SELECT actor,action,count(*) n,MAX(ts) last FROM audit WHERE action IN ({','.join('?'*len(NAME_VIEW_ACTIONS))}) "
                                  f"AND actor IN ({marks}) AND ts>=? AND ts<? GROUP BY actor,action ORDER BY n DESC,actor",(*NAME_VIEW_ACTIONS,*ids,lo,hi))]
        acts=c.execute(f"SELECT ts,actor,action,entity FROM audit WHERE action IN ({','.join('?'*len(ACCOUNT_ACTIONS))}) AND actor IN ({marks}) "
                       "AND ts>=? AND ts<? ORDER BY ts DESC,id DESC LIMIT ?",(*ACCOUNT_ACTIONS,*ids,lo,hi,AUDIT_VIEW_MAX+1)).fetchall()
        out=[]
        for r in acts[:AUDIT_VIEW_MAX]:
            target=None; parts=r["entity"].split(":")
            if parts[0]=="account" and len(parts)>=2 and parts[1] in people and r["action"]!="password_changed":
                target=people[parts[1]]["name"]   # a staff account of this hospital; a patient account never matches
                if len(parts)==3:
                    doc=c.execute("SELECT name FROM physicians WHERE id=? UNION ALL SELECT name FROM opd_clinics WHERE id=? AND hospital_id=?",
                                  (parts[2],parts[2],tenant)).fetchone()   # a doctor, or (D4b) an OPD clinic
                    if doc: target+=" → "+doc["name"]
            out.append({"at":iso_utc(r["ts"]),"staff_name":people[r["actor"]]["name"],"role":people[r["actor"]]["role"],
                        "what":ACCOUNT_ACTIONS[r["action"]],"target":target})
        return {"hospital_id":tenant,"from":first.isoformat(),"to":last.isoformat(),"name_views":views,"account_actions":out,
                "truncated":len(acts)>AUDIT_VIEW_MAX}

# ---- §9.7–9.8 Weekly templates, withdrawing a time, cancelling a doctor's day (G9; gaps B6, B6b) ----
# Staff only, own hospital only. Templates and generated times carry no patient data. Cancelling a day tells each
# affected patient in the simulated outbox (never SMS or e-mail); staff get counts only (directive #11).
GENERATE_MAX_DAYS=28        # §9.7: generate at most 28 days ahead (Manila)
CANCEL_MAX_DAYS=90          # §9.8: a day can be cancelled up to the §9.1 publishing horizon
MAX_SLOTS_PER_DAY=96
CANCEL_REASONS={"doctor_unavailable":"the doctor is not available","clinic_closed":"the clinic is closed",
                "hospital_emergency":"a hospital emergency","holiday":"a holiday","other":"a hospital scheduling change"}
TEMPLATES_DDL="""CREATE TABLE IF NOT EXISTS schedule_templates(hospital_id TEXT NOT NULL REFERENCES hospitals(id),
  physician_id TEXT NOT NULL REFERENCES physicians(id), weekdays TEXT NOT NULL, start_time TEXT NOT NULL, end_time TEXT NOT NULL,
  slot_minutes INTEGER NOT NULL CHECK(slot_minutes BETWEEN 5 AND 240), fee INTEGER CHECK(fee IS NULL OR fee BETWEEN 0 AND 1000000),
  updated REAL NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(hospital_id,physician_id), CHECK(start_time<end_time))"""
CANCELLED_DDL="""CREATE TABLE IF NOT EXISTS cancelled_days(hospital_id TEXT NOT NULL REFERENCES hospitals(id),
  physician_id TEXT NOT NULL REFERENCES physicians(id), day TEXT NOT NULL,
  reason_code TEXT NOT NULL CHECK(reason_code IN ('doctor_unavailable','clinic_closed','hospital_emergency','holiday','other')),
  cancelled REAL NOT NULL, cancelled_by TEXT NOT NULL, PRIMARY KEY(hospital_id,physician_id,day))"""
def migrate_schedules(c):
    """§9.7–9.8, idempotent: templates, cancelled days, slots.withdrawn, bookings.hospital_cancel_reason, and the
    outbox kind 'hospital_cancel'. SQLite cannot alter a CHECK, so an older outbox is rebuilt once with every row and id."""
    c.execute(TEMPLATES_DDL); c.execute(CANCELLED_DDL)
    if "withdrawn" not in {r["name"] for r in c.execute("PRAGMA table_info(slots)")}:
        c.execute("ALTER TABLE slots ADD COLUMN withdrawn REAL")   # NULL = offered; else when staff withdrew it
    if "hospital_cancel_reason" not in {r["name"] for r in c.execute("PRAGMA table_info(bookings)")}:
        c.execute("ALTER TABLE bookings ADD COLUMN hospital_cancel_reason TEXT")
    ddl=c.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='outbox'").fetchone()[0]
    if "'hospital_cancel'" not in ddl:
        old="'reminder_24h')"
        if ddl.count(old)!=1: raise RuntimeError("outbox schema not recognised; refusing to migrate")
        new_ddl=ddl.replace(old,"'reminder_24h','hospital_cancel')").replace("outbox(","outbox_new(",1)
        c.execute(new_ddl)
        c.execute("INSERT INTO outbox_new(id,recipient,kind,booking_id,waitlist_id,slot_id,body,dedupe_key,channel,created) "
                  "SELECT id,recipient,kind,booking_id,waitlist_id,slot_id,body,dedupe_key,channel,created FROM outbox")
        c.execute("DROP TABLE outbox"); c.execute("ALTER TABLE outbox_new RENAME TO outbox")
        c.execute("CREATE INDEX IF NOT EXISTS outbox_recipient ON outbox(recipient, created)")
HHMM=r"^([01]\d|2[0-3]):[0-5]\d$"
class TemplateIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    weekdays:list[int]=Field(min_length=1,max_length=7)
    start:str=Field(pattern=HHMM)
    end:str=Field(pattern=HHMM)
    slot_minutes:int=Field(ge=5,le=240)
    fee_php:int|None=Field(default=None,ge=0,le=1_000_000)
class GenerateIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    from_:str=Field(alias="from",min_length=10,max_length=10)
    to:str=Field(min_length=10,max_length=10)
    physician_id:str|None=Field(default=None,min_length=1,max_length=80)
    dry_run:bool=False
class CancelDayIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    date:str=Field(min_length=10,max_length=10)
    reason_code:str=Field(pattern="^("+"|".join(CANCEL_REASONS)+")$")
    dry_run:bool=False
def minutes(hhmm): h,m=hhmm.split(":"); return int(h)*60+int(m)
def slots_per_day(start,end,length): return max(0,(minutes(end)-minutes(start))//length)
def day_bounds(day):
    """A Manila day as [start, end) UTC epochs. Manila has no daylight saving, so every day is 24 hours."""
    start=datetime(day.year,day.month,day.day,tzinfo=MANILA).timestamp(); return start,start+86400
def day_cancelled(c,tenant,pid,epoch):
    day=datetime.fromtimestamp(epoch,MANILA).date().isoformat()
    return c.execute("SELECT 1 FROM cancelled_days WHERE hospital_id=? AND physician_id=? AND day=?",(tenant,pid,day)).fetchone() is not None
def template_view(r):
    return {"physician_id":r["physician_id"],"physician":r["name"],"specialty":r["specialty"],"active":bool(r["active"]),
            "weekdays":[int(x) for x in r["weekdays"].split(",")],"start":r["start_time"],"end":r["end_time"],
            "slot_minutes":r["slot_minutes"],"fee_php":r["fee"],"slots_per_day":slots_per_day(r["start_time"],r["end_time"],r["slot_minutes"]),
            "updated_epoch":r["updated"]}
TEMPLATE_VIEW="""SELECT t.*,p.name,a.specialty,a.active FROM schedule_templates t JOIN physicians p ON p.id=t.physician_id
   JOIN affiliations a ON a.hospital_id=t.hospital_id AND a.physician_id=t.physician_id WHERE t.hospital_id=?"""
@app.get("/staff/templates")
def list_templates(id=Depends(identity)):
    actor,tenant=desk_only(id); init()
    with tx() as c:
        only,args=desk_doctor_sql(c,actor,tenant,"t.physician_id")   # ADR-0004 D4: the account's doctors only
        return [template_view(r) for r in c.execute(TEMPLATE_VIEW+only+" ORDER BY p.name,t.physician_id",(tenant,)+args).fetchall()]
@app.put("/staff/templates/{physician_id}")
def put_template(body:TemplateIn,response:Response,physician_id:str=PathParam(min_length=1,max_length=80),id=Depends(identity)):
    actor,tenant=desk_only(id)
    if len(set(body.weekdays))!=len(body.weekdays) or not all(1<=d<=7 for d in body.weekdays): fail(422,"weekdays must be distinct numbers 1 (Monday) to 7 (Sunday)")
    if minutes(body.end)<=minutes(body.start): fail(422,"End must be after start on the same day; a clinic session cannot run past midnight")
    n=slots_per_day(body.start,body.end,body.slot_minutes)
    if n<1: fail(422,"The session is shorter than one appointment")
    if n>MAX_SLOTS_PER_DAY: fail(422,f"At most {MAX_SLOTS_PER_DAY} times a day")
    init()
    with booking_operation() as c:
        roster_doctor(c,tenant,physician_id)
        if not desk_doctor(c,actor,tenant,physician_id): fail(404,"Doctor not found")   # ADR-0004 D4
        new=c.execute("SELECT 1 FROM schedule_templates WHERE hospital_id=? AND physician_id=?",(tenant,physician_id)).fetchone() is None
        c.execute("INSERT OR REPLACE INTO schedule_templates(hospital_id,physician_id,weekdays,start_time,end_time,slot_minutes,fee,updated,updated_by) "
                  "VALUES(?,?,?,?,?,?,?,?,?)",(tenant,physician_id,",".join(map(str,sorted(body.weekdays))),body.start,body.end,
                  body.slot_minutes,body.fee_php,time.time(),actor))
        audit(c,actor,"template_set",f"{tenant}:{physician_id}")
        if new: response.status_code=201
        return template_view(c.execute(TEMPLATE_VIEW+" AND t.physician_id=?",(tenant,physician_id)).fetchone())
def generated_id(tenant,pid,start):
    t=datetime.fromtimestamp(start,MANILA)
    return f"g-{t.strftime('%Y%m%d-%H%M')}-{hashlib.sha256(f'{tenant}|{pid}'.encode()).hexdigest()[:10]}"
def generate_times(c,tenant,actor,frm,to,pid,dry):
    if pid and c.execute("SELECT 1 FROM affiliations WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchone() and not desk_doctor(c,actor,tenant,pid):
        fail(404,"Doctor not found")   # ADR-0004 D4: outside the account's scope
    only,args=desk_doctor_sql(c,actor,tenant,"t.physician_id")
    rows=c.execute(TEMPLATE_VIEW+(" AND t.physician_id=?" if pid else "")+only+" ORDER BY p.name,t.physician_id",((tenant,pid) if pid else (tenant,))+args).fetchall()
    if pid and not rows: fail(404,"No weekly template for this doctor")
    now=time.time(); skipped=dict.fromkeys(("existing","overlap","past","cancelled_day","inactive_doctor"),0)
    created=[]; doctors=[]
    for t in rows:
        length=t["slot_minutes"]*60; mine=[]
        cancelled={r["day"] for r in c.execute("SELECT day FROM cancelled_days WHERE hospital_id=? AND physician_id=?",(tenant,t["physician_id"]))}
        # Every start this doctor already has here, withdrawn ones included (exact start), and the live ones (overlap), each
        # live one by its own stored length (DA-248), not this template's.
        exact={r[0] for r in c.execute("SELECT starts_at FROM slots WHERE hospital_id=? AND physician_id=? AND starts_at IS NOT NULL",(tenant,t["physician_id"]))}
        live=live_times(c,tenant,t["physician_id"])
        weekdays={int(x) for x in t["weekdays"].split(",")}
        day=frm
        while day<=to:
            if day.isoweekday() in weekdays:
                base,_=day_bounds(day); n=slots_per_day(t["start_time"],t["end_time"],t["slot_minutes"])
                for k in range(n):
                    start=base+minutes(t["start_time"])*60+k*length
                    if not t["active"]: skipped["inactive_doctor"]+=1
                    elif day.isoformat() in cancelled: skipped["cancelled_day"]+=1
                    elif time_passed(start,now) or start>now+MAX_AHEAD: skipped["past"]+=1
                    elif start in exact: skipped["existing"]+=1
                    elif slot_clash(start,live,length): skipped["overlap"]+=1   # the one rule (DA-230)
                    else:
                        sid=generated_id(tenant,t["physician_id"],start)
                        if c.execute("SELECT 1 FROM slots WHERE id=?",(sid,)).fetchone(): skipped["existing"]+=1; continue   # moved by hand
                        mine.append((sid,start)); exact.add(start); live.append((start,length))
            day+=timedelta(days=1)
        if not dry:
            for sid,start in mine:
                label=datetime.fromtimestamp(start,MANILA).strftime("%a %d %b %H:%M")
                c.execute("INSERT INTO slots(id,hospital_id,physician,specialty,start_label,fee,coverage,updated,physician_id,starts_at,duration_minutes) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                          (sid,tenant,t["name"],t["specialty"],label,t["fee"],"unknown",now,t["physician_id"],start,t["slot_minutes"]))
                audit(c,actor,"slot_generate",sid)
            if mine: time_opened(c,min(mine,key=lambda x:x[1])[0])   # §12.6: one offer per waiting patient per call
        created+=[sid for sid,_ in mine]
        doctors.append({"physician_id":t["physician_id"],"physician":t["name"],"created":len(mine)})
    return {"from":frm.isoformat(),"to":to.isoformat(),"dry_run":dry,"created":len(created),"skipped":skipped,"doctors":doctors,"slot_ids":created}
@app.post("/staff/templates/generate")
def generate(body:GenerateIn,id=Depends(identity)):
    actor,tenant=desk_only(id)
    frm,to=parse_day(body.from_),parse_day(body.to); today=manila_today()
    if frm<today: fail(422,"from must be today or later (Manila)")
    if to<frm: fail(422,"to must not be before from")
    if to>today+timedelta(days=GENERATE_MAX_DAYS): fail(422,f"to must be at most {GENERATE_MAX_DAYS} days ahead")
    init()
    with (preview_operation() if body.dry_run else booking_operation()) as c:
        return generate_times(c,tenant,actor,frm,to,body.physician_id,body.dry_run)
# §9.8 (Codex on #119): booking_operation()'s expiry runs before a withdrawal or a day cancellation is written, so it may
# release a hold or request on the very time being taken away. That time must not be offered to the waitlist; the expiry
# itself still happens, and every other time is offered as usual. Scoped to one request, and to the caller's own hospital.
CANCELLING=contextvars.ContextVar("cancelling",default=None)   # ("day",hospital,doctor,lo,hi) | ("slot",hospital,slot_id)
def offers_suppressed(slot):
    s=CANCELLING.get()
    if s is None or slot["hospital_id"]!=s[1]: return False
    if s[0]=="slot": return slot["id"]==s[2]
    return slot["physician_id"]==s[2] and slot["starts_at"] is not None and s[3]<=slot["starts_at"]<s[4]
@contextmanager
def suppressing(scope):
    token=CANCELLING.set(scope)
    try: yield
    finally: CANCELLING.reset(token)
@contextmanager
def preview_operation():
    """§9.7–9.9 dry runs (Codex on #119) write nothing at all: expiry is applied inside the transaction so the counts treat an
    expired hold or request as expired, and then everything, including that expiry, is rolled back."""
    c=connect()
    try:
        c.execute("BEGIN IMMEDIATE"); expire(c); yield c
    finally:
        c.execute("ROLLBACK"); c.close()
@app.delete("/staff/slots/{slot_id}")
def withdraw_slot(slot_id:str=SlotId,id=Depends(identity)):
    actor,tenant=desk_only(id); init()
    with suppressing(("slot",tenant,slot_id)),booking_operation() as c:
        s=own_slot(c,slot_id,tenant,actor)
        if not s: fail(404,"Slot not found")
        if slot_taken(c,slot_id): fail(409,"This time has a booking; cancel the booking first")
        if s["withdrawn"] is None:
            c.execute("UPDATE slots SET withdrawn=? WHERE id=?",(time.time(),slot_id)); audit(c,actor,"slot_withdraw",slot_id)
        return staff_slot(c,slot_id)
def cancel_message(c,b,reason):
    h=c.execute("SELECT name FROM hospitals WHERE id=?",(b["hospital_id"],)).fetchone()
    label=time_label({"starts_at":b["appt_start"],"start_label":b["appt_start_label"] or b["start_label"]})
    # Directive #11: no doctor and no specialty, so the text reveals nothing clinical wherever it is later shown.
    return (f"Cancelled by the hospital: your appointment at {h['name']} on {label} will not take place "
            f"({CANCEL_REASONS[reason]}). Please book another time.")
@app.post("/staff/doctors/{physician_id}/cancel-day")
def cancel_day(body:CancelDayIn,physician_id:str=PathParam(min_length=1,max_length=80),id=Depends(identity)):
    actor,tenant=desk_only(id)
    day=parse_day(body.date); today=manila_today()
    if day<today: fail(422,"date must be today or later (Manila)")
    if day>today+timedelta(days=CANCEL_MAX_DAYS): fail(422,f"date must be at most {CANCEL_MAX_DAYS} days ahead")
    init()
    with suppressing(None if body.dry_run else ("day",tenant,physician_id)+day_bounds(day)):
        return cancel_day_tx(body,tenant,actor,physician_id,day)
def cancel_day_tx(body,tenant,actor,physician_id,day):
    with (preview_operation() if body.dry_run else booking_operation()) as c:
        if not c.execute("SELECT 1 FROM affiliations WHERE hospital_id=? AND physician_id=?",(tenant,physician_id)).fetchone(): fail(404,"Doctor not found")
        if not desk_doctor(c,actor,tenant,physician_id): fail(404,"Doctor not found")   # ADR-0004 D4: outside the scope
        prior=c.execute("SELECT reason_code FROM cancelled_days WHERE hospital_id=? AND physician_id=? AND day=?",(tenant,physician_id,day.isoformat())).fetchone()
        reason=prior["reason_code"] if prior else body.reason_code
        lo,hi=day_bounds(day)
        # The booking's own appointment (§4 snapshot) decides its doctor and day, never the slot's current values.
        bookings=c.execute("SELECT b.*,s.hospital_id,s.start_label,COALESCE(b.appt_starts_at,s.starts_at) appt_start FROM bookings b JOIN slots s ON s.id=b.slot_id "
                           "WHERE s.hospital_id=? AND COALESCE(b.appt_physician_id,s.physician_id)=? AND b.state IN (?,?,?)"
                           " AND COALESCE(b.appt_starts_at,s.starts_at)>=? AND COALESCE(b.appt_starts_at,s.starts_at)<?",(tenant,physician_id)+LIVE_STATES+(lo,hi)).fetchall()
        # A recorded visit is history (§4a), and an appointment whose time has passed is not "cancelled" after the fact.
        kept=[b for b in bookings if b["attendance"] or time_passed(b["appt_start"])]; gone=[b for b in bookings if b not in kept]
        slots=c.execute("SELECT id FROM slots WHERE hospital_id=? AND physician_id=? AND withdrawn IS NULL AND starts_at>=? AND starts_at<?",
                        (tenant,physician_id,lo,hi)).fetchall()
        kept_slots={b["slot_id"] for b in kept}
        to_withdraw=[s["id"] for s in slots if s["id"] not in kept_slots]
        if not body.dry_run:
            if not prior:
                c.execute("INSERT INTO cancelled_days VALUES(?,?,?,?,?,?)",(tenant,physician_id,day.isoformat(),reason,time.time(),actor))
                audit(c,actor,"doctor_day_cancel",f"{tenant}:{physician_id}:{day.isoformat()}")
            for b in gone:
                c.execute("UPDATE bookings SET state='canceled',hospital_cancel_reason=? WHERE id=?",(reason,b["id"]))
                audit(c,actor,"hospital_cancel",b["id"])
                simulate_message(c,b["patient_id"],"hospital_cancel",f"hospital_cancel:{b['id']}",cancel_message(c,b,reason),booking=b["id"],slot=b["slot_id"])
            for sid in to_withdraw:   # nothing is reopened, so no waitlist offer is made for this day (§12.6)
                if slot_taken(c,sid): continue
                c.execute("UPDATE slots SET withdrawn=? WHERE id=?",(time.time(),sid)); audit(c,actor,"slot_withdraw",sid)
        return {"physician_id":physician_id,"date":day.isoformat(),"reason_code":reason,"dry_run":body.dry_run,"already_cancelled":prior is not None,
                "bookings_cancelled":len(gone),"patients_told":len({b["patient_id"] for b in gone}),"times_withdrawn":len(to_withdraw),"visits_kept":len(kept)}
VERIFY_WEEK=7*86400         # §9.9: the bulk verify covers the next 7 days
class VerifyWeekIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    physician_id:str|None=Field(default=None,min_length=1,max_length=80)
    dry_run:bool=False
@app.post("/staff/schedule/verify-week")
def verify_week(body:VerifyWeekIn,id=Depends(identity)):
    """§9.9 (G9): one staff action confirms every unbooked, unwithdrawn time of their own hospital in the next 7 days
    (optionally one doctor) as correct now. Audited once, with the count; nothing about patients is read or returned."""
    actor,tenant=desk_only(id); init()
    with (preview_operation() if body.dry_run else booking_operation()) as c:
        now=time.time()
        if body.physician_id and not c.execute("SELECT 1 FROM affiliations WHERE hospital_id=? AND physician_id=?",(tenant,body.physician_id)).fetchone():
            fail(404,"Doctor not found")
        if body.physician_id and not desk_doctor(c,actor,tenant,body.physician_id): fail(404,"Doctor not found")   # ADR-0004 D4
        only,args=desk_doctor_sql(c,actor,tenant,"s.physician_id")
        q=("SELECT s.* FROM slots s WHERE s.hospital_id=? AND s.withdrawn IS NULL AND s.starts_at IS NOT NULL AND "+upcoming_sql("s.starts_at")+
           " AND s.starts_at<=?"+(" AND s.physician_id=?" if body.physician_id else "")+only+" ORDER BY s.starts_at,s.id")
        rows=[r for r in c.execute(q,(tenant,now,now+VERIFY_WEEK)+((body.physician_id,) if body.physician_id else ())+args).fetchall() if not slot_taken(c,r["id"])]
        if not body.dry_run and rows:
            stale_first={}
            for r in rows:
                if not is_fresh(r,now): stale_first.setdefault(r["physician_id"],r["id"])
                c.execute("UPDATE slots SET updated=? WHERE id=?",(now,r["id"]))
            audit(c,actor,"slots_verified_bulk",f"{tenant}:{body.physician_id or 'all'}:count={len(rows)}")
            for sid in stale_first.values(): time_opened(c,sid)   # §12.6: a stale time became holdable; one offer per doctor per call
        return {"dry_run":body.dry_run,"physician_id":body.physician_id,"verified":len(rows)}
# ---- §16 Data rights (G7; DA-101, DA-52): see, export and delete my data; retention built, periods set by the owner ----
# Every table that holds a patient's id, the column that holds it, the key it has in the export, and what deletion does.
# tests/test_data_rights.py fails when a table gains a `patient_id` column that is not listed here, so new personal data
# cannot be left out of the export or the erasure.
PATIENT_DATA={
    "accounts":("id","account","erase"),            # name, phone, login and password removed; the row stays, disabled
    "bookings":("patient_id","bookings","anonymise"),
    "queue_tickets":("patient_id","queue_tickets","anonymise"),
    "waitlist":("patient_id","waitlist","delete"),
    "favourites":("patient_id","saved_doctors","delete"),
    "outbox":("recipient","messages","delete"),
    "audit":("actor","audit","anonymise"),          # actor replaced; the trail and its counts stay
}
# Columns never exported: a secret, or another person's id (the staff member who recorded a visit).
EXPORT_HIDDEN={"accounts":{"password_hash"},"bookings":{"attendance_by"}}
ANON_PREFIX="anon-"         # a tombstone: a random id that belongs to nobody
ERASED_ACTOR="erased"       # the audit actor of every row a deleted or anonymised patient made
DELETED_NAME="Deleted account"
DELETE_MAX_FAILS=5          # wrong passwords per account per SIGNIN_WINDOW before deletion is refused for a while
RETENTION_ENV=("TRENOVAHEALTH_RETENTION_MESSAGES_DAYS","TRENOVAHEALTH_RETENTION_BOOKINGS_DAYS")
def tombstone(): return ANON_PREFIX+secrets.token_hex(8)
def demo_actors(): return {v[1] for v in DEMO.values()}
def export_rows(c,table,aid):
    col=PATIENT_DATA[table][0]; hidden=EXPORT_HIDDEN.get(table,set())
    return [{k:v for k,v in dict(r).items() if k not in hidden} for r in c.execute(f"SELECT * FROM {table} WHERE {col}=? ORDER BY rowid",(aid,))]
def export_data(c,aid):
    """§16.1: everything held about one patient. Every column of every PATIENT_DATA row (except EXPORT_HIDDEN), so a new
    column is exported by default, plus the names a person needs to read it. Times are UTC epoch seconds."""
    out={"format":"trenovahealth-my-data/1","generated_at":iso_utc(time.time()),"times":"UTC epoch seconds",
         "synthetic_demo":True,"not_included":["session records (security tokens, stored only as hashes)"]}
    for table,(col,key,_) in PATIENT_DATA.items():
        rows=export_rows(c,table,aid)
        if table=="accounts":
            out[key]=rows[0] if rows else None; continue
        for r in rows:   # readable names for ids; the ids stay
            if table=="bookings":
                v=c.execute("SELECT COALESCE(p.name,s.physician) doctor,COALESCE(a.specialty,p.specialty,s.specialty) specialty,h.name hospital "
                            "FROM bookings b JOIN slots s ON s.id=b.slot_id JOIN hospitals h ON h.id=s.hospital_id LEFT JOIN physicians p ON p.id=b.appt_physician_id "
                            "LEFT JOIN affiliations a ON a.hospital_id=s.hospital_id AND a.physician_id=b.appt_physician_id WHERE b.id=?",(r["id"],)).fetchone()
                r.update(dict(v)); r["appointment_time"]=time_label({"starts_at":r["appt_starts_at"],"start_label":r["appt_start_label"]})
            elif table in ("waitlist","favourites"):
                v=c.execute("SELECT p.name doctor,h.name hospital FROM physicians p, hospitals h WHERE p.id=? AND h.id=?",(r["physician_id"],r["hospital_id"])).fetchone()
                if v: r.update(dict(v))
            elif table=="queue_tickets":
                v=c.execute("SELECT k.name clinic,h.name hospital FROM opd_clinics k JOIN hospitals h ON h.id=k.hospital_id WHERE k.id=?",(r["clinic_id"],)).fetchone()
                if v: r.update(dict(v))
        out[key]=rows
    return out
@app.get("/account/data")
def my_data(id=Depends(identity)):
    """§16.1: the signed-in patient's own data, as one JSON document. Patients only; nobody can export someone else's."""
    actor=patient_only(id); init()
    with tx() as c:
        expire(c)
        doc=export_data(c,actor)
        audit(c,actor,"data_export","account:"+actor)   # logged after reading, so it shows in the next export
    return doc
def booking_message_ids(c,bid):
    """The outbox rows that name a booking (a reminder: booking_id and dedupe_key). They go when the booking is anonymised."""
    return {r[0] for r in c.execute("SELECT id FROM outbox WHERE booking_id=? OR instr(dedupe_key,?)>0",(bid,bid))}
def anonymise_bookings(c,ids):
    """Each booking gets its own tombstone, so anonymised rows cannot be grouped back into one person's history. The
    link between moves is cut both ways, and the audit rows the patient made about it lose their actor."""
    for bid in ids:
        old=c.execute("SELECT patient_id FROM bookings WHERE id=?",(bid,)).fetchone()["patient_id"]
        c.execute("UPDATE bookings SET rescheduled_from=NULL WHERE rescheduled_from=?",(bid,))
        # Codex P2 on #116: a message about this booking (a reminder) names it and its patient; it goes with the link.
        for mid in booking_message_ids(c,bid): c.execute("DELETE FROM outbox WHERE id=?",(mid,))
        c.execute("UPDATE bookings SET patient_id=?,idem=id,rescheduled_from=NULL WHERE id=?",(tombstone(),bid))
        c.execute("UPDATE audit SET actor=? WHERE entity=? AND actor=?",(ERASED_ACTOR,bid,old))
    return len(ids)
def ticket_message_ids(c,tid):
    """The outbox rows that name a queue ticket (§15.2 'queue_day_cancel:<ticket>', and any later kind keyed by the ticket).
    They go when the ticket is anonymised (Codex P2 on #139, DA-253), as a booking's messages do."""
    return {r[0] for r in c.execute("SELECT id FROM outbox WHERE instr(dedupe_key,?)>0",(tid,))}
def anonymise_tickets(c,ids):
    for tid in ids:
        old=c.execute("SELECT patient_id FROM queue_tickets WHERE id=?",(tid,)).fetchone()["patient_id"]
        # The message names the patient (recipient) and the ticket (key), so it would join the anonymous ticket back to them.
        for mid in ticket_message_ids(c,tid): c.execute("DELETE FROM outbox WHERE id=?",(mid,))
        t=tombstone()
        c.execute("UPDATE queue_tickets SET patient_id=?,issued_by=?,idem=id WHERE id=?",(t,t,tid))
        c.execute("UPDATE audit SET actor=? WHERE entity=? AND actor=?",(ERASED_ACTOR,tid,old))
    return len(ids)
def live_items(c,aid):
    """(live bookings, active queue numbers): what must be cancelled before an account can be deleted."""
    b=c.execute("SELECT count(*) FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.patient_id=? AND "+STILL_ACTIVE_SQL,(aid,time.time())).fetchone()[0]
    t=c.execute("SELECT count(*) FROM queue_tickets WHERE patient_id=? AND state IN ('waiting','called') AND day>=?",(aid,manila_today().isoformat())).fetchone()[0]
    return b,t
def erase_patient(c,aid):
    """§16.2: erase one patient's personal data. Caller holds BEGIN IMMEDIATE and has checked live_items()."""
    r=c.execute("SELECT phone,login FROM accounts WHERE id=?",(aid,)).fetchone()
    # Their own rows first, so every message addressed to them is counted here (anonymising a booking deletes its reminders too).
    removed={t:c.execute(f"DELETE FROM {t} WHERE {PATIENT_DATA[t][0]}=?",(aid,)).rowcount for t in ("waitlist","favourites","outbox")}
    kept_b=anonymise_bookings(c,[x["id"] for x in c.execute("SELECT id FROM bookings WHERE patient_id=?",(aid,)).fetchall()])
    kept_t=anonymise_tickets(c,[x["id"] for x in c.execute("SELECT id FROM queue_tickets WHERE patient_id=?",(aid,)).fetchall()])
    c.execute("UPDATE audit SET actor=? WHERE actor=?",(ERASED_ACTOR,aid))
    if r and r["login"]:   # failed sign-ins are logged under a hash of the number, which can be reversed by trying every number
        c.execute("UPDATE audit SET entity='login:erased' WHERE action='signin_fail' AND entity=?",("login:"+token_hash(r["login"])[:16],))
    c.execute("UPDATE accounts SET name=?,phone=NULL,login=NULL,password_hash=NULL,must_change=0,disabled=1 WHERE id=?",(DELETED_NAME,aid))
    revoke_account_sessions(c,aid)
    return {"bookings_kept_anonymous":kept_b,"queue_numbers_kept_anonymous":kept_t,"waitlist_removed":removed["waitlist"],
            "saved_doctors_removed":removed["favourites"],"messages_removed":removed["outbox"]}
class DeleteAccountIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    password:str=Field(min_length=1,max_length=200)
@app.post("/account/delete")
def delete_account(body:DeleteAccountIn,id=Depends(identity)):
    """§16.2 order: role -> demo persona -> lockout -> password (PBKDF2 outside any transaction) -> compare-and-set and
    live-item check under BEGIN IMMEDIATE -> erase, revoke every session, audit."""
    role,actor,tenant=id
    if role!="patient": fail(403,"Only a patient account can be deleted here")
    init()
    r=account_row(actor)
    if actor in demo_actors() or r is None or not r["password_hash"]: fail(409,"Demo personas cannot be deleted")
    c=connect()
    try: fails=c.execute("SELECT count(*) FROM audit WHERE action='account_delete_fail' AND actor=? AND ts>?",(actor,time.time()-SIGNIN_WINDOW)).fetchone()[0]
    finally: c.close()
    if fails>=DELETE_MAX_FAILS: fail(429,"Too many wrong passwords; try again later")
    if not passcode_ok(body.password,r["password_hash"]):
        with tx() as c: audit(c,actor,"account_delete_fail","account:"+actor)
        fail(403,"Password is wrong")
    with booking_operation(actor) as c:
        now=c.execute("SELECT password_hash,disabled FROM accounts WHERE id=?",(actor,)).fetchone()
        if now is None or now["disabled"] or now["password_hash"]!=r["password_hash"]: fail(409,"Your account changed while you were doing this. Sign in again")
        b,t=live_items(c,actor)
        if b or t:
            todo=[x for x in (f"{b} booking{'s' if b!=1 else ''}" if b else "",f"{t} queue number{'s' if t!=1 else ''}" if t else "") if x]
            fail(409,"Cancel your "+" and ".join(todo)+" first, then delete your account")
        result=erase_patient(c,actor)
        audit(c,actor,"account_deleted","account:"+actor)   # the id of a nameless, disabled row: no personal data
    # No Set-Cookie (Codex P2 on #116): every session of the account is revoked above, so the old cookie is already dead. A
    # cookie-clearing header in a late reply could otherwise wipe a newer sign-in made in this browser meanwhile.
    return {"deleted":True,**result}
def retention_days(name):
    """§16.3: a retention period in whole days from the environment. Unset or empty: None (do nothing; the period is the
    owner's decision). Anything else that is not a whole number of at least 1 is refused, never guessed."""
    raw=os.environ.get(name,"").strip()
    if not raw: return None
    if not re.fullmatch(r"[0-9]{1,5}",raw) or int(raw)<1: raise ValueError(f"{name} must be a whole number of days, at least 1 (got {raw!r})")
    return int(raw)
def apply_retention(c,messages_days,bookings_days,now=None,dry_run=False):
    """§16.3. Caller holds BEGIN IMMEDIATE. A None period does nothing. Returns the counts (a dry run changes nothing).
    - messages_days: delete simulated messages, and waitlist entries that have ended, older than that;
    - bookings_days: anonymise bookings that have ended and queue numbers from past days, older than that."""
    now=now if now is not None else time.time()
    out={"messages":0,"waitlist":0,"bookings":0,"queue_tickets":0}
    ids,tids,msgs=[],[],set()   # msgs: outbox ids, once each, whichever period selects them (Codex P2 on #116)
    if messages_days is not None:
        cut=now-messages_days*86400
        msgs|={r[0] for r in c.execute("SELECT id FROM outbox WHERE created<?",(cut,))}
        out["waitlist"]=c.execute("SELECT count(*) FROM waitlist WHERE state<>'waiting' AND updated<?",(cut,)).fetchone()[0]
    if bookings_days is not None:
        cut=now-bookings_days*86400
        ids=[r["id"] for r in c.execute("SELECT b.id FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.patient_id NOT LIKE ? AND NOT "+STILL_ACTIVE_SQL+
                                        " AND MAX(b.created,COALESCE(b.appt_starts_at,s.starts_at,b.created))<? ORDER BY b.id",(ANON_PREFIX+"%",now,cut))]
        day=datetime.fromtimestamp(cut,MANILA).date().isoformat()
        tids=[r["id"] for r in c.execute("SELECT id FROM queue_tickets WHERE source='app' AND patient_id NOT LIKE ? AND day<? AND day<? ORDER BY id",
                                         (ANON_PREFIX+"%",day,manila_today(now).isoformat()))]
        for bid in ids: msgs|=booking_message_ids(c,bid)   # anonymising a booking deletes the messages that name it
        for tid in tids: msgs|=ticket_message_ids(c,tid)    # and so does anonymising a queue ticket (DA-253)
        out["bookings"],out["queue_tickets"]=len(ids),len(tids)
    out["messages"]=len(msgs)
    if not dry_run:
        if messages_days is not None:
            cut=now-messages_days*86400
            c.execute("DELETE FROM outbox WHERE created<?",(cut,))
            c.execute("DELETE FROM waitlist WHERE state<>'waiting' AND updated<?",(cut,))
        anonymise_bookings(c,ids); anonymise_tickets(c,tids)
    if not dry_run and (messages_days is not None or bookings_days is not None):
        audit(c,"system:retention","retention_applied",",".join(f"{k}={v}" for k,v in out.items()))
    return out

# ---- §19 Doctor accounts (G10) ----
# The treating doctor sees their own patients, at one hospital, through an allow-list.
# A doctor account is one roster entry (hospital, physician_id). The doctor of a booking is the one it was made for (§4
# appointment snapshot), else the slot's: the same rule as the secretary's (§14).
DOCTOR_OWN_SQL=("EXISTS(SELECT 1 FROM doctor_accounts d WHERE d.account_id=? AND d.hospital_id=s.hospital_id "
                "AND d.physician_id=COALESCE(b.appt_physician_id,s.physician_id))")
def migrate_doctors(c):
    """§19, idempotent: the link from a doctor account to its roster entry. Seeded once, when the table is created."""
    new=c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='doctor_accounts'").fetchone() is None
    c.execute("""CREATE TABLE IF NOT EXISTS doctor_accounts(account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        hospital_id TEXT NOT NULL REFERENCES hospitals(id), physician_id TEXT NOT NULL REFERENCES physicians(id),
        created REAL NOT NULL, created_by TEXT NOT NULL, UNIQUE(hospital_id,physician_id))""")
    if new and c.execute("SELECT 1 FROM affiliations WHERE hospital_id='north' AND physician_id='phy-dr-demo-a'").fetchone():
        c.execute("INSERT OR IGNORE INTO doctor_accounts VALUES('doc-north','north','phy-dr-demo-a',?,'seed')",(time.time(),))
def check_doctor_link(c,tenant,pid):
    """§19: the doctor must be on the admin's own roster (else 404, as §14), and has at most one account there (409)."""
    if not c.execute("SELECT 1 FROM affiliations WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchone(): fail(404,"Doctor not found")
    if c.execute("SELECT 1 FROM doctor_accounts WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchone():
        fail(409,"This doctor already has an account")
def doctor_owns(c,actor,bid):
    """§19: this booking is the doctor's own, at their hospital. Read on every request, like the secretary's assignment."""
    return c.execute("SELECT 1 FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.id=? AND "+DOCTOR_OWN_SQL,(bid,actor)).fetchone() is not None
DOCTOR_SLOT_FIELDS=("id","starts_at","time_label","fee_php","fresh","status")   # allow-list: times only, never who booked them
@app.get("/doctor/schedule")
def doctor_schedule(id=Depends(identity)):
    """§19: the doctor's own published times at their hospital, today (Manila) and later, soonest first."""
    role,actor,tenant=id
    if role!="doctor": fail(403,"Doctor only")
    init()
    today=datetime.combine(manila_today(),datetime.min.time(),MANILA).timestamp()
    with tx() as c:
        expire(c)
        ids=[r["id"] for r in c.execute("SELECT s.id FROM slots s JOIN doctor_accounts d ON d.hospital_id=s.hospital_id AND d.physician_id=s.physician_id "
                                         "WHERE d.account_id=? AND s.hospital_id=? AND s.withdrawn IS NULL AND s.starts_at IS NOT NULL AND s.starts_at>=? ORDER BY s.starts_at,s.id",   # §9.8: withdrawn times are gone
                                         (actor,tenant,today))]
        return [{k:v for k,v in staff_slot(c,i).items() if k in DOCTOR_SLOT_FIELDS} for i in ids]

# ---- §17 Hosted mode (G6) ----
# Configuration in app/hosted.py, jobs in app/jobs.py, channels in app/channels.py; only the routes live here.
def migrate_hosted(c):
    jobs.migrate(c); channels.migrate(c)
def db_writable():
    """§17.5: a real write, rolled back. False on any database error (the text is never returned)."""
    try:
        c=connect()
    except sqlite3.Error: return False
    try:
        c.execute("BEGIN IMMEDIATE"); c.execute("INSERT OR REPLACE INTO app_meta(key,value) VALUES('healthz_probe','1')"); c.execute("ROLLBACK")
        return True
    except sqlite3.Error: return False
    finally: c.close()
@app.get("/healthz")
def healthz():
    """§17.5: public, no data: the mode, whether the database can be written, and when the jobs last ran."""
    try:
        m=hosted.mode(); init()
    except (hosted.HostedConfigError,sqlite3.Error):
        return JSONResponse(status_code=503,content={"status":"unavailable","mode":None,"db_writable":False,"last_job_run":None})
    c=connect()
    try: last=jobs.last_run(c)
    finally: c.close()
    ok=db_writable()
    body={"status":"ok" if ok else "unavailable","mode":m,"db_writable":ok,"last_job_run":last}
    return body if ok else JSONResponse(status_code=503,content=body)
@app.get("/admin/jobs/status")
def jobs_status(id=Depends(identity)):
    """§17.3: the admin's own hospital only; counts and switches, no patient data."""
    actor,tenant=admin_only(id); init()
    c=connect()
    try: return jobs.hospital_status(c,tenant)
    finally: c.close()
# ---- §21 Language (G4): the Filipino interface table. A static file with no data; the page loads it from the site root.
I18N_FIL=Path(__file__).with_name("i18n_fil.js")
@app.get("/i18n_fil.js")
def i18n_fil(): return Response(I18N_FIL.read_text(encoding="utf-8"),media_type="text/javascript; charset=utf-8")
# ---- ADR-0004 D1 (TH-D8-L1): the shared front-end modules every app entry loads (contract §3 `GET /ui/{name}`). Static
# code with no data. Only a file directly in app/ui/ with a plain .js or .css name is served: no path, no other folder.
UI_DIR=Path(__file__).with_name("ui")
UI_TYPES={"js":"text/javascript; charset=utf-8","css":"text/css; charset=utf-8"}
@app.get("/ui/{name}")
def ui_file(name:str):
    m=re.fullmatch(r"[a-z0-9_]+\.(js|css)",name)
    f=UI_DIR/name
    if not m or not f.is_file(): fail(404,"Not Found")
    return Response(f.read_text(encoding="utf-8"),media_type=UI_TYPES[m.group(1)])
# ---- ADR-0004 D3 (TH-D8-L4b): the hospital admin app. Its page sits at /admin/ beside the /admin/* API, and its files are
# served from /ui/admin/ (never under /admin/, so no file can collide with an API path). Static code with no data.
ADMIN_DIR=Path(__file__).with_name("admin")
@app.get("/admin/",response_class=HTMLResponse)   # "/admin" redirects here (redirect_slashes)
def admin_app(): return (ADMIN_DIR/"index.html").read_text(encoding="utf-8")
@app.get("/ui/admin/{name}")
def admin_ui_file(name:str):
    m=re.fullmatch(r"[a-z0-9_]+\.(js|css)",name)
    if not m or not (ADMIN_DIR/name).is_file(): fail(404,"Not Found")
    return Response((ADMIN_DIR/name).read_text(encoding="utf-8"),media_type=UI_TYPES[m.group(1)])
# ---- ADR-0004 D1, D4 (TH-D8-L3b): the appointments app, for `secretary` accounts (both scopes). Same pattern as the admin
# app: the page at /appointments/, its files from /ui/appointments/. Static code with no data; every API call it makes is
# decided by role and scope on the server.
APPOINTMENTS_DIR=Path(__file__).with_name("appointments")
@app.get("/appointments/",response_class=HTMLResponse)   # "/appointments" redirects here (redirect_slashes)
def appointments_app(): return (APPOINTMENTS_DIR/"index.html").read_text(encoding="utf-8")
@app.get("/ui/appointments/{name}")
def appointments_ui_file(name:str):
    m=re.fullmatch(r"[a-z0-9_]+\.(js|css)",name)
    if not m or not (APPOINTMENTS_DIR/name).is_file(): fail(404,"Not Found")
    return Response((APPOINTMENTS_DIR/name).read_text(encoding="utf-8"),media_type=UI_TYPES[m.group(1)])
# ---- §20 Hospital onboarding (G12): an operator script adds a hospital; its admin sees what is left to set up ----
# There is deliberately no web route that creates a hospital (least privilege): the owner runs scripts/add_hospital.py.
# §15's clinic body and rules live here (moved from §15) so that §20's admin add and §15's desk edit share them.
class ClinicIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    name:str=Field(min_length=1,max_length=80)
    weekdays:list[int]=Field(min_length=1,max_length=7)
    capacity:int=Field(ge=1,le=500)
    walk_in_reserve:int=Field(ge=0,le=500)
    opens_at:str=Field(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    requirements:str=Field(default="",max_length=600)
def check_clinic(body):
    """§15 clinic rules, shared by the desk's edit and the admin's add (§20): returns (name, weekdays text)."""
    if body.walk_in_reserve>body.capacity: fail(422,"walk_in_reserve cannot exceed capacity")
    if any(d<1 or d>7 for d in body.weekdays): fail(422,"weekdays are 1 (Monday) to 7 (Sunday)")
    name=" ".join(body.name.split())
    if not name: fail(422,"Name is required")
    return name,",".join(str(d) for d in sorted(set(body.weekdays)))
HOSPITAL_KINDS=("private","government")   # §20: a government hospital also needs an OPD clinic (§15)
HOSPITAL_ID_RE=re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$")   # GET /hospitals/{id}/clinics takes at most 40
def migrate_hospital_onboarding(c):
    """§20, idempotent: the hospital's kind, and when its admin last saved the booking mode (§6a). Hospitals that
    existed before this column count as confirmed (backfilled once, when the column is added); a hospital the operator
    adds starts unconfirmed, so a default is never shown as the hospital's own choice."""
    cols={r["name"] for r in c.execute("PRAGMA table_info(hospitals)")}
    if "kind" not in cols:
        c.execute("ALTER TABLE hospitals ADD COLUMN kind TEXT NOT NULL DEFAULT 'private' CHECK(kind IN ('private','government'))")
    if "mode_confirmed" not in cols:
        c.execute("ALTER TABLE hospitals ADD COLUMN mode_confirmed REAL")
        c.execute("UPDATE hospitals SET mode_confirmed=? WHERE mode_confirmed IS NULL",(time.time(),))
def hospital_slug(name):
    """§20: the hospital id is a slug of its name, cut to 40 characters (never ending in a dash)."""
    return re.sub(r"[^a-z0-9]+","-",(name or "").lower()).strip("-")[:40].strip("-")
def can_sign_in_desk(c,tenant):
    """At least one enabled appointments account that can run the schedule and can actually sign in: its own password,
    or a seeded demo persona while personas are on (§2.2). ADR-0004 D4: a hospital-wide desk, or a doctor's secretary
    with at least one doctor (one with none can do nothing)."""
    for r in c.execute("SELECT id,login,password_hash,created_by FROM accounts a WHERE role='secretary' AND tenant=? AND disabled=0 AND "
                       "(scope='hospital' OR EXISTS(SELECT 1 FROM secretary_doctors d WHERE d.secretary_id=a.id AND d.hospital_id=a.tenant))",(tenant,)):
        if r["login"] and r["password_hash"]: return True
        if r["created_by"]=="seed" and demo_personas_on(): return True
    return False
def setup_checklist(c,tenant):
    """§20: what the hospital still needs before patients can use it, computed from the data on every request.
    Counts and yes/no only: no patient, booking or person appears here (§2.7)."""
    h=c.execute("SELECT * FROM hospitals WHERE id=?",(tenant,)).fetchone()
    gov=h["kind"]=="government"
    doctors=c.execute("SELECT count(*) FROM affiliations WHERE hospital_id=? AND active=1",(tenant,)).fetchone()[0]
    times=c.execute("SELECT count(*) FROM slots s JOIN affiliations a ON a.hospital_id=s.hospital_id AND a.physician_id=s.physician_id "
                    "WHERE s.hospital_id=? AND a.active=1 AND s.withdrawn IS NULL AND s.starts_at IS NOT NULL AND "+upcoming_sql("s.starts_at"),(tenant,time.time())).fetchone()[0]
    clinics=c.execute("SELECT * FROM opd_clinics WHERE hospital_id=? AND archived IS NULL",(tenant,)).fetchall()   # §22.4
    # §19 (G10): an enabled doctor account linked to an active doctor on this roster. Optional (lead's call on #120).
    doctor_logins=c.execute("SELECT count(*) FROM doctor_accounts d JOIN accounts u ON u.id=d.account_id JOIN affiliations a ON "
                            "a.hospital_id=d.hospital_id AND a.physician_id=d.physician_id WHERE d.hospital_id=? AND u.disabled=0 AND a.active=1",
                            (tenant,)).fetchone()[0]
    dated=bool(clinics) and not any(clinic_view(c,cl)["requirements_stale"] for cl in clinics)
    item=lambda key,label,done,required,screen,who,how:{"key":key,"label":label,"done":bool(done),"required":required,
                                                     "fix":{"screen":screen,"who":who,"how":how}}
    items=[
        item("doctor","At least one active doctor on the roster",doctors>0,True,"roster-section","admin",
             "Add a doctor under Doctor roster. Until then, patients cannot find your hospital."),
        item("times","Appointment times published",times>0,True,"schedule-section","staff",
             "The appointments desk or a doctor's secretary publishes times on the Schedule screen."),
        item("booking_mode","How bookings are confirmed: chosen and saved",h["mode_confirmed"] is not None,True,"booking-settings","admin",
             "Choose automatic or requests under How bookings are confirmed, then save."),
        item("staff","At least one appointments account",can_sign_in_desk(c,tenant),True,"accounts-section","admin",
             "Create an appointments account under Staff accounts: a hospital-wide desk, or a doctor's secretary for named doctors."),
        item("doctor_accounts","Doctor accounts (optional: doctors see their own patients)",doctor_logins>0,False,"accounts-section","admin",
             "Create a doctor account under Staff accounts and choose the doctor from your roster. The desk works without one."),
        item("opd_clinic","OPD clinic set up"+("" if gov else " (optional for private hospitals)"),clinics,gov,"clinics-section","admin",
             "Add your first OPD clinic on the OPD clinics screen. The appointments desk then runs its daily numbers, and can change its settings, on the OPD desk screen."),
        item("requirements","What patients must bring: written and dated"+("" if gov or clinics else " (only if you run an OPD clinic)"),dated,
             gov or bool(clinics),"queue-section","staff",
             f"Write it when you add the clinic, or the appointments desk keeps it on the OPD desk screen. A list older than {REQUIREMENTS_STALE_DAYS} days counts as not done."),
    ]
    return {"hospital_id":h["id"],"hospital":h["name"],"kind":h["kind"],"ready":all(i["done"] for i in items if i["required"]),"items":items}
@app.get("/admin/setup")
def admin_setup(id=Depends(identity)):
    actor,tenant=admin_only(id); init()
    with tx() as c: return setup_checklist(c,tenant)
# Codex P2 on #120: a new (government) hospital had no way to create its first OPD clinic; the desk only edits existing
# ones. Setting up is the admin's job, so the admin adds a clinic; the desk then runs it (§15) and edits it as before.
@app.post("/admin/clinics",status_code=201)
def admin_add_clinic(body:ClinicIn,id=Depends(identity)):
    actor,tenant=admin_only(id); init()
    name,days=check_clinic(body)
    with booking_operation() as c:
        for r in c.execute("SELECT name,archived FROM opd_clinics WHERE hospital_id=?",(tenant,)):
            if " ".join(r["name"].split()).lower()==name.lower():
                fail(409,"A removed clinic has this name: reactivate it instead" if r["archived"] is not None else "This hospital already has a clinic with this name")
        cid=f"opd-{tenant}-{secrets.token_hex(4)}"; now=time.time(); req_text=body.requirements.strip()
        c.execute("INSERT INTO opd_clinics(id,hospital_id,name,weekdays,capacity,walk_in_reserve,opens_at,requirements,updated,updated_by,"
                  "requirements_updated,requirements_updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                  (cid,tenant,name,days,body.capacity,body.walk_in_reserve,body.opens_at,req_text,now,actor,now,actor))
        audit(c,actor,"clinic_created",cid)
        if req_text: audit(c,actor,"clinic_requirements_changed",cid)
        return clinic_view(c,get_clinic(c,cid),manila_today())

# ---- §15 Virtual OPD queue (government hospitals, PGH study P2) ----
SEED_CLINICS=[
  ("opd-north-cardio","north","Cardiology OPD","1,2,3,4,5,6",20,5,"00:00",
   "Sample requirements for this demo: a referral slip from your health center, one valid ID, and your previous records if any."),
  ("opd-central-im","central","Internal Medicine OPD","1,2,3,4,5",30,10,"00:00",
   "Sample requirements for this demo: one valid ID, and your previous prescriptions if any."),
]
QUEUE_MAX_ACTIVE=2          # §15: active tickets per patient across all clinics (today and later)
# §15.1 (G2, PGH P1) before you travel: requirements carry the date the hospital last changed them, and each day one
# travel answer decided here, so every screen says the same thing.
REQUIREMENTS_STALE_DAYS=90
TRAVEL=("past","no_clinic","closed","full","not_open","open")
def migrate_clinic_requirements(c):
    """§15.1, idempotent: when the requirements text last changed, and by whom (internal). Backfilled from `updated`."""
    cols={r["name"] for r in c.execute("PRAGMA table_info(opd_clinics)")}
    if "requirements_updated" not in cols:
        c.execute("ALTER TABLE opd_clinics ADD COLUMN requirements_updated REAL")
        c.execute("UPDATE opd_clinics SET requirements_updated=updated")
    if "requirements_updated_by" not in cols:
        c.execute("ALTER TABLE opd_clinics ADD COLUMN requirements_updated_by TEXT")
        c.execute("UPDATE opd_clinics SET requirements_updated_by=updated_by")
def travel_answer(cl,day,closed,app_left,now=None):
    """§15.1: the one travel rule. Order matters: a day that has passed or has no clinic says so before anything else."""
    if day<manila_today(now): return "past"
    if not clinic_runs(cl,day): return "no_clinic"
    if closed: return "closed"            # closed by staff: no numbers at all, walk-ins included
    if app_left<=0: return "full"         # full for the app; walk-in numbers may remain at the desk
    if not numbers_open(cl,day,now): return "not_open"
    return "open"
def manila_today(now=None): return datetime.fromtimestamp(now if now is not None else time.time(),MANILA).date()
def parse_day(text):
    try: return datetime.strptime(text,"%Y-%m-%d").date()
    except (TypeError,ValueError): fail(422,"date must be YYYY-MM-DD")
def clinic_runs(clinic,day): return str(day.isoweekday()) in clinic["weekdays"].split(",")
def numbers_open(clinic,day,now=None):
    """§15: numbers for a day open at `opens_at` (Manila) the day before and stay open through that day."""
    now=now if now is not None else time.time()
    h,m=map(int,clinic["opens_at"].split(":"))
    prev=day-timedelta(days=1)
    opens=datetime(prev.year,prev.month,prev.day,h,m,tzinfo=MANILA).timestamp()
    return time_passed(opens,now) and day>=manila_today(now)
def queue_counts(c,clinic_id,day):
    """(A, W): app and walk-in tickets ever issued that day. Cancelled tickets count: numbers are never reused."""
    r=c.execute("SELECT SUM(source='app'),SUM(source='walk_in') FROM queue_tickets WHERE clinic_id=? AND day=?",(clinic_id,day)).fetchone()
    return (r[0] or 0),(r[1] or 0)
def app_room(clinic,a,w):
    """The one app-capacity rule (§15): C - max(R, W) - A. The app never takes the walk-in reserve."""
    return clinic["capacity"]-max(clinic["walk_in_reserve"],w)-a
def walk_in_room(clinic,a,w):
    """The one walk-in rule (§15): C - A - W. A walk-in is refused only when the day is truly full."""
    return clinic["capacity"]-a-w
def day_closed(c,clinic_id,day): return c.execute("SELECT 1 FROM queue_closed WHERE clinic_id=? AND day=?",(clinic_id,day)).fetchone() is not None
def now_serving(c,clinic_id,day):
    return c.execute("SELECT MAX(ticket_no) FROM queue_tickets WHERE clinic_id=? AND day=? AND state IN ('called','done','no_show')",(clinic_id,day)).fetchone()[0]
def clinic_view(c,cl,day=None):
    d={"id":cl["id"],"hospital_id":cl["hospital_id"],"name":cl["name"],"weekdays":[int(x) for x in cl["weekdays"].split(",")],
       "capacity":cl["capacity"],"walk_in_reserve":cl["walk_in_reserve"],"opens_at":cl["opens_at"],"requirements":cl["requirements"]}
    ru=cl["requirements_updated"] if "requirements_updated" in cl.keys() else None
    d["requirements_updated"]=ru
    d["requirements_stale"]=ru is None or not cl["requirements"] or time.time()-ru>REQUIREMENTS_STALE_DAYS*86400
    if day is not None:
        a,w=queue_counts(c,cl["id"],day.isoformat())
        runs=clinic_runs(cl,day); cancelled=clinic_day_cancelled(c,cl["id"],day.isoformat())
        closed=cancelled or day_closed(c,cl["id"],day.isoformat())   # §15.2: a cancelled day is closed to new numbers too
        d.update({"date":day.isoformat(),"runs":runs,"numbers_open":runs and numbers_open(cl,day),
                  "full":(not runs) or closed or app_room(cl,a,w)<=0,"closed":closed,"cancelled":cancelled,
                  "travel":travel_answer(cl,day,closed,app_room(cl,a,w))})
    return d
def get_clinic(c,clinic_id):
    cl=c.execute("SELECT * FROM opd_clinics WHERE id=?",(clinic_id,)).fetchone()
    if not cl: fail(404,"Clinic not found")
    return cl
def ticket_view(c,t):
    """The patient's own ticket (§15). Patient-only: which clinic reveals a condition (§2.7)."""
    cl=get_clinic(c,t["clinic_id"])
    ahead=c.execute("SELECT COUNT(*) FROM queue_tickets WHERE clinic_id=? AND day=? AND state='waiting' AND ticket_no<?",
                    (t["clinic_id"],t["day"],t["ticket_no"])).fetchone()[0] if t["state"]=="waiting" else 0
    hosp=c.execute("SELECT name FROM hospitals WHERE id=?",(cl["hospital_id"],)).fetchone()
    return {"id":t["id"],"ticket_no":t["ticket_no"],"clinic":{"id":cl["id"],"name":cl["name"],"hospital_id":cl["hospital_id"],
            "hospital":hosp["name"] if hosp else None,"requirements":cl["requirements"]},"date":t["day"],"state":t["state"],
            "reference":t["reference"],"now_serving":now_serving(c,t["clinic_id"],t["day"]),"ahead":ahead,
            "hospital_cancel_reason":t["hospital_cancel_reason"]}   # §15.2: set only when the hospital cancelled the clinic day
def staff_ticket_view(t):
    """§15 staff allow-list: number, state, reference and source only. Never who (§2.7)."""
    return {"id":t["id"],"ticket_no":t["ticket_no"],"state":t["state"],"reference":t["reference"],"source":t["source"],"date":t["day"]}
def issue_ticket(c,cl,day,source,patient,issued_by,idem):
    """Issue the next number under the caller's BEGIN IMMEDIATE: no gaps and no duplicates (§15)."""
    n=c.execute("SELECT COALESCE(MAX(ticket_no),0)+1 FROM queue_tickets WHERE clinic_id=? AND day=?",(cl["id"],day)).fetchone()[0]
    tid=str(uuid.uuid4()); now=time.time()
    c.execute("INSERT INTO queue_tickets(id,clinic_id,day,ticket_no,source,patient_id,state,reference,issued_by,idem,created,updated) "
              "VALUES(?,?,?,?,?,?,'waiting',?,?,?,?,?)",(tid,cl["id"],day,n,source,patient,secrets.token_hex(4).upper(),issued_by,idem,now,now))
    audit(c,issued_by,"ticket_"+source,tid)
    return c.execute("SELECT * FROM queue_tickets WHERE id=?",(tid,)).fetchone()
def check_day_for_numbers(c,cl,day):
    if cl["archived"] is not None: fail(409,"This clinic was removed by the hospital and gives no numbers")   # §22.4: app and walk-in
    if not clinic_runs(cl,day): fail(409,"Clinic does not run on this day")
    if day<manila_today(): fail(409,"This day has passed")
    if clinic_day_cancelled(c,cl["id"],day.isoformat()): fail(409,"This clinic day was cancelled by the hospital")
    if not numbers_open(cl,day): fail(409,"Numbers for this day are not open yet")
    if day_closed(c,cl["id"],day.isoformat()): fail(409,"Today is full")
class TicketIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    clinic_id:str=Field(min_length=1,max_length=80)
    date:str=Field(min_length=10,max_length=10)
    idempotency_key:str=Field(min_length=1,max_length=80)
ClinicId=PathParam(min_length=1,max_length=80)
TicketId=PathParam(min_length=1,max_length=80)
@app.get("/hospitals/{hospital_id}/clinics")
def list_clinics(hospital_id:str=PathParam(min_length=1,max_length=40),date:str|None=Query(None,max_length=10),id=Depends(identity)):
    init(); day=parse_day(date) if date else manila_today()
    with tx() as c:
        if not c.execute("SELECT 1 FROM hospitals WHERE id=?",(hospital_id,)).fetchone(): fail(404,"Hospital not found")
        # §22.4: an archived (removed) clinic is not listed; its history stays.
        return [clinic_view(c,cl,day) for cl in c.execute("SELECT * FROM opd_clinics WHERE hospital_id=? AND archived IS NULL ORDER BY name,id",(hospital_id,)).fetchall()]
@app.get("/queue/board")
def queue_board(clinic_id:str=Query(min_length=1,max_length=80),date:str|None=Query(None,max_length=10),id=Depends(identity)):
    """§15 public board: numbers only. No identity and no per-person counts."""
    init(); day=parse_day(date) if date else manila_today()
    with tx() as c:
        cl=get_clinic(c,clinic_id)
        if cl["archived"] is not None: fail(404,"Clinic not found")   # §22.4: a removed clinic has no public board
        v=clinic_view(c,cl,day)
        return {"clinic_id":cl["id"],"date":day.isoformat(),"now_serving":now_serving(c,cl["id"],day.isoformat()),"full":v["full"]}
@app.post("/queue/tickets",status_code=201)
def take_ticket(body:TicketIn,response:Response,id=Depends(identity)):
    actor=patient_only(id); init(); day=parse_day(body.date)
    with booking_operation(actor) as c:
        old=c.execute("SELECT * FROM queue_tickets WHERE issued_by=? AND idem=?",(actor,body.idempotency_key)).fetchone()
        if old:
            if old["clinic_id"]!=body.clinic_id or old["day"]!=day.isoformat(): fail(409,"Idempotency key reused with a different request")
            response.status_code=200; return ticket_view(c,old)
        cl=get_clinic(c,body.clinic_id); check_day_for_numbers(c,cl,day)
        if c.execute("SELECT 1 FROM queue_tickets WHERE patient_id=? AND clinic_id=? AND day=? AND state IN ('waiting','called')",
                     (actor,cl["id"],day.isoformat())).fetchone(): fail(409,"You already have a number for this clinic on this day")
        active=c.execute("SELECT COUNT(*) FROM queue_tickets WHERE patient_id=? AND state IN ('waiting','called') AND day>=?",
                         (actor,manila_today().isoformat())).fetchone()[0]
        if active>=QUEUE_MAX_ACTIVE: fail(409,"Active number limit reached")
        a,w=queue_counts(c,cl["id"],day.isoformat())
        if app_room(cl,a,w)<=0: fail(409,"Today is full")
        return ticket_view(c,issue_ticket(c,cl,day.isoformat(),"app",actor,actor,body.idempotency_key))
@app.get("/queue/tickets")
def my_tickets(id=Depends(identity)):
    actor=patient_only(id); init()
    since=(manila_today()-timedelta(days=7)).isoformat()
    with tx() as c:
        rows=c.execute("SELECT * FROM queue_tickets WHERE patient_id=? AND day>=? ORDER BY day,ticket_no",(actor,since)).fetchall()
        return [ticket_view(c,t) for t in rows]
def own_ticket(c,actor,tid):
    t=c.execute("SELECT * FROM queue_tickets WHERE id=? AND patient_id=?",(tid,actor)).fetchone()
    if not t: fail(404,"Ticket not found")   # another patient's ticket reads as missing (§15)
    return t
@app.get("/queue/tickets/{tid}")
def my_ticket(tid:str=TicketId,id=Depends(identity)):
    actor=patient_only(id); init()
    with tx() as c: return ticket_view(c,own_ticket(c,actor,tid))
@app.post("/queue/tickets/{tid}/cancel")
def cancel_ticket(tid:str=TicketId,id=Depends(identity)):
    actor=patient_only(id); init()
    with booking_operation(actor) as c:
        t=own_ticket(c,actor,tid)
        if t["state"]=="cancelled": return ticket_view(c,t)
        if t["state"]!="waiting": fail(409,"Ticket is "+t["state"])
        c.execute("UPDATE queue_tickets SET state='cancelled',updated=? WHERE id=?",(time.time(),tid)); audit(c,actor,"ticket_cancel",tid)
        return ticket_view(c,own_ticket(c,actor,tid))
@app.put("/staff/queue/clinics/{clinic_id}")
def put_clinic(body:ClinicIn,response:Response,clinic_id:str=ClinicId,id=Depends(identity)):
    actor,tenant=desk_only(id); init()
    name,days=check_clinic(body)
    with booking_operation() as c:
        ex=c.execute("SELECT hospital_id FROM opd_clinics WHERE id=?",(clinic_id,)).fetchone()
        if ex and ex["hospital_id"]!=tenant: fail(404,"Clinic not found")
        # ADR-0004 D4b: a doctor's secretary edits only its assigned clinics and adds none (adding is the admin's or the
        # hospital-wide desk's); outside the scope a clinic reads as missing.
        if ex: desk_clinic(c,actor,tenant,clinic_id)
        elif desk_scope(c,actor)!="hospital": fail(404,"Clinic not found")
        if ex:
            # §15 invariant A + max(R, W) <= C must keep holding for days with numbers already issued (Codex, #106).
            # A cancelled day (§15.2) issues no more numbers and has none live, so it no longer constrains the settings.
            for r in c.execute("SELECT DISTINCT day FROM queue_tickets WHERE clinic_id=? AND day>=? AND day NOT IN "
                               "(SELECT day FROM queue_cancelled_days WHERE clinic_id=?) ORDER BY day",(clinic_id,manila_today().isoformat(),clinic_id)):
                a,w=queue_counts(c,clinic_id,r["day"]); need=a+max(body.walk_in_reserve,w)
                if body.capacity<need: fail(409,f"Numbers are already issued for {r['day']}: capacity must be at least {need} with this walk-in reserve")
            # Codex on #132: a day the clinic stops running reads "no_clinic", so its holders would be told not to travel
            # while still holding a live number, or (before the UI fix) to travel to a clinic that is not running. Fail
            # closed: the desk finishes or cancels those numbers first (cancelling shows "Cancelled" on the patient's ticket).
            keep=set(days.split(","))
            for r in c.execute("SELECT day,COUNT(*) n FROM queue_tickets WHERE clinic_id=? AND day>=? AND state IN ('waiting','called') "
                               "GROUP BY day ORDER BY day",(clinic_id,manila_today().isoformat())):
                if str(datetime.strptime(r["day"],"%Y-%m-%d").isoweekday()) not in keep:
                    fail(409,f"{r['n']} number{'s' if r['n']!=1 else ''} still waiting or called for {r['day']}: "
                             "the clinic must keep running that day. Finish those numbers, or cancel that clinic day first")
        req_text=body.requirements.strip(); now=time.time()
        old_req=c.execute("SELECT requirements,requirements_updated,requirements_updated_by FROM opd_clinics WHERE id=?",(clinic_id,)).fetchone()
        # §15.1: the requirements date moves only when the text changes, so a capacity edit never makes old
        # requirements look freshly confirmed.
        req_at,req_by=(old_req["requirements_updated"],old_req["requirements_updated_by"]) if old_req and old_req["requirements"]==req_text else (now,actor)
        c.execute("INSERT INTO opd_clinics(id,hospital_id,name,weekdays,capacity,walk_in_reserve,opens_at,requirements,updated,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?) "
                  "ON CONFLICT(id) DO UPDATE SET name=excluded.name,weekdays=excluded.weekdays,capacity=excluded.capacity,walk_in_reserve=excluded.walk_in_reserve,"
                  "opens_at=excluded.opens_at,requirements=excluded.requirements,updated=excluded.updated,updated_by=excluded.updated_by",
                  (clinic_id,tenant,name,days,body.capacity,body.walk_in_reserve,body.opens_at,req_text,now,actor))
        c.execute("UPDATE opd_clinics SET requirements_updated=?,requirements_updated_by=? WHERE id=?",(req_at,req_by,clinic_id))
        audit(c,actor,"clinic_upsert",clinic_id)
        if not old_req or old_req["requirements"]!=req_text: audit(c,actor,"clinic_requirements_changed",clinic_id)
        if not ex: response.status_code=201
        return clinic_view(c,get_clinic(c,clinic_id),manila_today())
@app.get("/staff/queue")
def staff_queue(clinic_id:str=Query(min_length=1,max_length=80),date:str|None=Query(None,max_length=10),id=Depends(identity)):
    actor,tenant=desk_only(id); init(); day=parse_day(date) if date else manila_today()
    with tx() as c:
        cl=desk_clinic(c,actor,tenant,clinic_id); a,w=queue_counts(c,cl["id"],day.isoformat())
        rows=c.execute("SELECT * FROM queue_tickets WHERE clinic_id=? AND day=? ORDER BY ticket_no",(cl["id"],day.isoformat())).fetchall()
        return {"clinic":clinic_view(c,cl,day),"now_serving":now_serving(c,cl["id"],day.isoformat()),
                "app_issued":a,"walk_in_issued":w,"app_room":max(0,app_room(cl,a,w)),"walk_in_room":max(0,walk_in_room(cl,a,w)),
                "tickets":[staff_ticket_view(t) for t in rows]}
@app.post("/staff/queue/walk_in",status_code=201)
def walk_in(body:TicketIn,response:Response,id=Depends(identity)):
    """§15: a number for someone without a phone. No identity is stored; the number is written down or printed."""
    actor,tenant=desk_only(id); init(); day=parse_day(body.date)
    with booking_operation() as c:
        cl=desk_clinic(c,actor,tenant,body.clinic_id)   # ADR-0004 D4b: in scope, before a replay is answered
        old=c.execute("SELECT * FROM queue_tickets WHERE issued_by=? AND idem=?",(actor,body.idempotency_key)).fetchone()
        if old:
            if old["clinic_id"]!=body.clinic_id or old["day"]!=day.isoformat(): fail(409,"Idempotency key reused with a different request")
            response.status_code=200; return staff_ticket_view(old)
        check_day_for_numbers(c,cl,day)
        a,w=queue_counts(c,cl["id"],day.isoformat())
        if walk_in_room(cl,a,w)<=0: fail(409,"Today is full")
        return staff_ticket_view(issue_ticket(c,cl,day.isoformat(),"walk_in",None,actor,body.idempotency_key))
NEXT_STATE={"call":({"waiting"},"called"),"done":({"called"},"done"),"no_show":({"called"},"no_show"),"cancel":({"waiting"},"cancelled")}
@app.post("/staff/queue/tickets/{tid}/{action}")
def staff_ticket_action(tid:str=TicketId,action:str=PathParam(pattern="^(call|done|no_show|cancel)$"),id=Depends(identity)):
    actor,tenant=desk_only(id); init()
    with booking_operation() as c:
        t=c.execute("SELECT t.* FROM queue_tickets t JOIN opd_clinics k ON k.id=t.clinic_id WHERE t.id=? AND k.hospital_id=?",(tid,tenant)).fetchone()
        # ADR-0004 D4b: a number at a clinic outside the account's scope reads as missing too.
        if not t or not desk_clinic_ok(c,actor,tenant,t["clinic_id"]): fail(404,"Ticket not found")
        allowed,new=NEXT_STATE[action]
        if t["state"]==new: return staff_ticket_view(t)
        if t["state"] not in allowed: fail(409,"Ticket is "+t["state"])
        c.execute("UPDATE queue_tickets SET state=?,updated=? WHERE id=?",(new,time.time(),tid)); audit(c,actor,"ticket_"+action,tid)
        return staff_ticket_view(c.execute("SELECT * FROM queue_tickets WHERE id=?",(tid,)).fetchone())
@app.post("/staff/queue/clinics/{clinic_id}/close")
def close_day(clinic_id:str=ClinicId,date:str|None=Query(None,max_length=10),id=Depends(identity)):
    actor,tenant=desk_only(id); init(); day=parse_day(date) if date else manila_today()
    with booking_operation() as c:
        cl=desk_clinic(c,actor,tenant,clinic_id)
        if c.execute("INSERT OR IGNORE INTO queue_closed VALUES(?,?,?,?)",(cl["id"],day.isoformat(),actor,time.time())).rowcount:
            audit(c,actor,"clinic_close",cl["id"]+":"+day.isoformat())
        return clinic_view(c,cl,day)

# ---- §15.2 Cancel a clinic day (DA-242): the desk cancels every live number of one clinic and day at once ----
# Staff only, own hospital only. Each app holder gets one simulated message (never SMS or e-mail; live sending is
# owner-only). Staff get counts only. The message and the ticket name the hospital and the day, never the clinic,
# a doctor or a specialty (directive #11): a clinic's name ("Cardiology OPD") reveals what the patient is seen for.
QUEUE_CANCELLED_DDL="""CREATE TABLE IF NOT EXISTS queue_cancelled_days(clinic_id TEXT NOT NULL REFERENCES opd_clinics(id), day TEXT NOT NULL,
  reason_code TEXT NOT NULL CHECK(reason_code IN ('doctor_unavailable','clinic_closed','hospital_emergency','holiday','other')),
  cancelled REAL NOT NULL, cancelled_by TEXT NOT NULL, PRIMARY KEY(clinic_id,day))"""
QUEUE_CANCEL_KIND="queue_day_cancel"
def migrate_queue_cancel(c):
    """§15.2, idempotent: the cancelled-days table, queue_tickets.hospital_cancel_reason, and the outbox kind
    'queue_day_cancel'. SQLite cannot alter a CHECK, so the outbox is rebuilt once with every row and id."""
    c.execute(QUEUE_CANCELLED_DDL)
    if "hospital_cancel_reason" not in {r["name"] for r in c.execute("PRAGMA table_info(queue_tickets)")}:
        c.execute("ALTER TABLE queue_tickets ADD COLUMN hospital_cancel_reason TEXT")
    ddl=c.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='outbox'").fetchone()[0]
    if f"'{QUEUE_CANCEL_KIND}'" in ddl: return
    old="'hospital_cancel')"
    head=re.match(r'CREATE TABLE\s+"?outbox"?\s*\(',ddl)
    if ddl.count(old)!=1 or not head: raise RuntimeError("outbox schema not recognised; refusing to migrate")
    new_ddl="CREATE TABLE outbox_new("+ddl[head.end():].replace(old,f"'hospital_cancel','{QUEUE_CANCEL_KIND}')")
    cols="id,recipient,kind,booking_id,waitlist_id,slot_id,body,dedupe_key,channel,created"
    c.execute(new_ddl)
    c.execute(f"INSERT INTO outbox_new({cols}) SELECT {cols} FROM outbox")
    c.execute("DROP TABLE outbox"); c.execute("ALTER TABLE outbox_new RENAME TO outbox")
    c.execute("CREATE INDEX IF NOT EXISTS outbox_recipient ON outbox(recipient, created)")
def clinic_day_cancelled(c,clinic_id,day):
    return c.execute("SELECT 1 FROM queue_cancelled_days WHERE clinic_id=? AND day=?",(clinic_id,day)).fetchone() is not None
def queue_day_label(day): return datetime.strptime(day,"%Y-%m-%d").strftime("%a %d %b")
def queue_cancel_message(c,cl,t,reason):
    h=c.execute("SELECT name FROM hospitals WHERE id=?",(cl["hospital_id"],)).fetchone()
    # Directive #11: the hospital and the day only. No clinic name, doctor or specialty (tests/test_condition_privacy.py).
    return (f"Cancelled by the hospital: your OPD number {t['ticket_no']} at {h['name']} for {queue_day_label(t['day'])} "
            f"will not be called ({CANCEL_REASONS[reason]}). Do not travel for this number.")
@app.post("/staff/queue/clinics/{clinic_id}/cancel-day")
def cancel_clinic_day(body:CancelDayIn,clinic_id:str=ClinicId,id=Depends(identity)):
    actor,tenant=desk_only(id)
    day=parse_day(body.date); today=manila_today()
    if day<today: fail(422,"date must be today or later (Manila)")
    if day>today+timedelta(days=CANCEL_MAX_DAYS): fail(422,f"date must be at most {CANCEL_MAX_DAYS} days ahead")
    init(); d=day.isoformat()
    with (preview_operation() if body.dry_run else booking_operation()) as c:
        cl=desk_clinic(c,actor,tenant,clinic_id)   # another hospital's clinic reads as missing (A11)
        prior=c.execute("SELECT reason_code FROM queue_cancelled_days WHERE clinic_id=? AND day=?",(cl["id"],d)).fetchone()
        reason=prior["reason_code"] if prior else body.reason_code
        live=c.execute("SELECT * FROM queue_tickets WHERE clinic_id=? AND day=? AND state IN ('waiting','called') ORDER BY ticket_no",(cl["id"],d)).fetchall()
        if not body.dry_run:
            now=time.time()
            if not prior: c.execute("INSERT INTO queue_cancelled_days VALUES(?,?,?,?,?)",(cl["id"],d,reason,now,actor))
            for t in live:
                c.execute("UPDATE queue_tickets SET state='cancelled',hospital_cancel_reason=?,updated=? WHERE id=?",(reason,now,t["id"]))
                if t["source"]=="app":   # a walk-in number stores no identity, so the desk tells that person itself
                    simulate_message(c,t["patient_id"],QUEUE_CANCEL_KIND,f"{QUEUE_CANCEL_KIND}:{t['id']}",queue_cancel_message(c,cl,t,reason))
            if not prior or live:   # one audit event per call that changed something; counts only, never who
                audit(c,actor,"clinic_day_cancel",f"{cl['id']}:{d}:numbers={len(live)}")
        # Totals for the day (already cancelled plus what this call cancels), so a repeat answers the same.
        done=c.execute("SELECT SUM(source='app'),SUM(source='walk_in') FROM queue_tickets WHERE clinic_id=? AND day=? AND hospital_cancel_reason IS NOT NULL",(cl["id"],d)).fetchone()
        app_n=(done[0] or 0)+(sum(t["source"]=="app" for t in live) if body.dry_run else 0)
        walk_n=(done[1] or 0)+(sum(t["source"]=="walk_in" for t in live) if body.dry_run else 0)
        kept=c.execute("SELECT COUNT(*) FROM queue_tickets WHERE clinic_id=? AND day=? AND state IN ('done','no_show')",(cl["id"],d)).fetchone()[0]
        return {"clinic_id":cl["id"],"date":d,"reason_code":reason,"dry_run":body.dry_run,"already_cancelled":prior is not None,
                "numbers_cancelled":app_n+walk_n,"patients_told":app_n,"walk_ins_to_tell":walk_n,"numbers_kept":kept}

# ---- §22 Hospital profile and services; Remove (delete or archive) for doctors, services and OPD clinics (TH-D8-L4a) ----
# ADR-0004 D5 and D6. The hospital admin, own hospital only, edits the hospital's public description and lists its services.
# The name, city and kind stay operator-set (§20.1). Everything here is the hospital's own words, shown as "Listed by the
# hospital, not verified", under the §10.8 claims rule. A service has no price, coverage or availability field and is never
# bookable (bookable services are R2-S-A). Nothing here holds or returns patient data (§2.7).
PROFILE_FIELDS={"description":600,"address":300,"contact_phone":40,"visiting_hours":200}   # field -> max length
OPERATOR_FIELDS=("name","city","kind","id")   # §20.1: what defines which hospital a listing is
SERVICE_FIELDS={"name":80,"description":400,"where_and_hours":200,"how_to_avail":400}
LISTING_NOTE="Listed by the hospital, not verified"
# §22.2: words that state a price, a fee or coverage (unknown stays unknown, AGENTS.md §3), or promise availability or a
# booking (the only open times are the published appointment times, §9). Ordinary directions and hours stay allowed:
# "Ground floor, Mon-Sat 07:00-17:00", "Bring your doctor's request".
PRICE_WORDS=re.compile(r"₱|\bphp\b|\bpesos?\b|\bpric(?:e[sd]?|ing)\b|\bfees?\b|\bcosts?\b|\bfree of charge\b|\bdiscount(?:s|ed)?\b|"
                       r"\bhmos?\b|\bphilhealth\b|\binsurance\b|\bcoverage\b|\bcovered\b|(?<![A-Za-z])P ?\d{2,}",re.I)
AVAILABILITY_WORDS=re.compile(r"\b(?:available|availability|vacanc(?:y|ies)|vacant|slots?|no (?:wait(?:ing)?|queues?|lines?)|same[- ]day|"
                              r"walk[- ]ins? (?:are )?welcome|book(?:ing)? (?:now|online|here|today)|bookable)\b",re.I)
PHONE_TEXT=re.compile(r"^[0-9+()./ -]{7,40}$")
def listing_text(field,value,limit):
    """One rule for every hospital-written listing text (§22.2): spaces collapsed, then the claims, price and availability
    words refused. Returns the cleaned text ('' clears a field)."""
    v=" ".join((value or "").split())
    if len(v)>limit: fail(422,f"{field} is at most {limit} characters")
    if CLAIM_WORDS.search(v): fail(422,"Listing text cannot claim verification, credentials or rankings")
    if PRICE_WORDS.search(v): fail(422,"Listing text cannot state prices, fees or HMO coverage: TrenovaHealth cannot check them")
    if AVAILABILITY_WORDS.search(v): fail(422,"Listing text cannot promise availability or bookings: only published appointment times are open")
    return v
def migrate_listing(c):
    """§22, idempotent: the hospital's profile columns, the services table, and `archived` on roster entries and clinics.
    Sample services for the seeded demo hospitals are written once and say they are sample text."""
    cols={r["name"] for r in c.execute("PRAGMA table_info(hospitals)")}
    for col in PROFILE_FIELDS:
        if col not in cols: c.execute(f"ALTER TABLE hospitals ADD COLUMN {col} TEXT NOT NULL DEFAULT ''")
    if "profile_updated" not in cols: c.execute("ALTER TABLE hospitals ADD COLUMN profile_updated REAL")
    if "profile_updated_by" not in cols: c.execute("ALTER TABLE hospitals ADD COLUMN profile_updated_by TEXT")
    for table in ("affiliations","opd_clinics"):   # NULL = listed; else when the admin removed it, history kept (§22.4)
        if "archived" not in {r["name"] for r in c.execute(f"PRAGMA table_info({table})")}: c.execute(f"ALTER TABLE {table} ADD COLUMN archived REAL")
    c.execute("""CREATE TABLE IF NOT EXISTS hospital_services(id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospitals(id),
        name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', where_and_hours TEXT NOT NULL DEFAULT '', how_to_avail TEXT NOT NULL DEFAULT '',
        created REAL NOT NULL, created_by TEXT NOT NULL, updated REAL NOT NULL, updated_by TEXT NOT NULL)""")
    c.execute("CREATE INDEX IF NOT EXISTS services_hospital ON hospital_services(hospital_id)")
    if not seed_due(c,"services","hospital_services",[r[0] for r in SEED_SERVICES]): return
    now=time.time()
    for sid,hid,name,desc,where,how in SEED_SERVICES:
        if c.execute("SELECT 1 FROM hospitals WHERE id=?",(hid,)).fetchone():
            c.execute("INSERT OR IGNORE INTO hospital_services VALUES(?,?,?,?,?,?,?,'seed',?,'seed')",(sid,hid,name,desc,where,how,now,now))
SEED_SERVICES=[   # synthetic and plainly sample text; no real hospital, price or promise
  ("svc-north-lab","north","Laboratory (sample)","Sample service for this demo: blood and urine tests that your doctor requests.",
   "Sample: ground floor, Mon to Sat 07:00 to 15:00","Sample: bring your doctor's request form to the laboratory window."),
  ("svc-central-xray","central","X-ray (sample)","Sample service for this demo: chest and bone X-rays that your doctor requests.",
   "Sample: second floor, Mon to Fri 08:00 to 16:00",""),
]
def hospital_profile_view(h):
    """The public profile (§22.1): fixed keys, the hospital's own words. Who edited it stays internal (the audit row)."""
    return {"hospital_id":h["id"],"name":h["name"],"city":h["city"],"kind":h["kind"],
            **{k:h[k] for k in PROFILE_FIELDS},"profile_updated_epoch":h["profile_updated"],"listing_note":LISTING_NOTE}
SERVICE_VIEW_FIELDS=("id","name","description","where_and_hours","how_to_avail","updated_epoch","bookable")
def service_view(r):
    return {"id":r["id"],"name":r["name"],"description":r["description"],"where_and_hours":r["where_and_hours"],
            "how_to_avail":r["how_to_avail"],"updated_epoch":r["updated"],"bookable":False}   # §22.3: never bookable (R2-S-A)
def own_services(c,tenant):
    return [service_view(r) for r in c.execute("SELECT * FROM hospital_services WHERE hospital_id=? ORDER BY name COLLATE NOCASE,id",(tenant,))]
def own_service(c,tenant,sid):
    r=c.execute("SELECT * FROM hospital_services WHERE id=? AND hospital_id=?",(sid,tenant)).fetchone()
    if not r: fail(404,"Service not found")   # another hospital's service reads as missing (A11)
    return r
@app.get("/hospitals/{hospital_id}/profile")
def hospital_profile(hospital_id:str=PathParam(min_length=1,max_length=80),id=Depends(identity)):
    """§22.1: the hospital page for patients: the profile and its services, public fields only, no patient data."""
    init()
    with tx() as c:
        h=c.execute("SELECT * FROM hospitals WHERE id=?",(hospital_id,)).fetchone()
        if not h: fail(404,"Hospital not found")
        return {**hospital_profile_view(h),"services":own_services(c,hospital_id)}
class ProfilePatch(BaseModel):
    model_config=ConfigDict(extra="allow")   # so name, city and kind get their own answer (§22.1); other keys are refused below
    description:str|None=Field(None,max_length=600)
    address:str|None=Field(None,max_length=300)
    contact_phone:str|None=Field(None,max_length=40)
    visiting_hours:str|None=Field(None,max_length=200)
@app.get("/admin/hospital")
def admin_hospital(id=Depends(identity)):
    actor,tenant=admin_only(id); init()
    with tx() as c: return hospital_profile_view(c.execute("SELECT * FROM hospitals WHERE id=?",(tenant,)).fetchone())
@app.patch("/admin/hospital")
def admin_hospital_update(body:ProfilePatch,id=Depends(identity)):
    """§22.1: the admin edits the description, address, public contact number and visiting hours of their own hospital."""
    actor,tenant=admin_only(id)
    extra=set(body.model_extra or {})
    if extra & set(OPERATOR_FIELDS): fail(422,"The hospital's name, city and kind are set by the TrenovaHealth operator, not here")
    if extra: fail(422,"Unknown field: "+", ".join(sorted(extra)))
    new={k:listing_text(k,v,PROFILE_FIELDS[k]) for k,v in body.model_dump(exclude_unset=True).items() if k in PROFILE_FIELDS and v is not None}
    if not new: fail(422,"Nothing to change")
    phone=new.get("contact_phone")
    if phone and (not PHONE_TEXT.match(phone) or sum(ch.isdigit() for ch in phone)<7):
        fail(422,"contact_phone: digits, spaces and + ( ) - . / only, with at least 7 digits")
    init()
    with booking_operation() as c:
        h=c.execute("SELECT * FROM hospitals WHERE id=?",(tenant,)).fetchone()
        if any(h[k]!=v for k,v in new.items()):   # an unchanged value is a no-op, with no audit row
            c.execute("UPDATE hospitals SET "+",".join(f"{k}=?" for k in new)+",profile_updated=?,profile_updated_by=? WHERE id=?",
                      (*new.values(),time.time(),actor,tenant))
            audit(c,actor,"hospital_profile_update","hospital:"+tenant)
        return hospital_profile_view(c.execute("SELECT * FROM hospitals WHERE id=?",(tenant,)).fetchone())
class ServiceIn(BaseModel):
    model_config=ConfigDict(extra="forbid")   # no price, coverage, availability, slot or patient field can be sent (§22.3)
    name:str=Field(min_length=1,max_length=80)
    description:str=Field(default="",max_length=400)
    where_and_hours:str=Field(default="",max_length=200)
    how_to_avail:str=Field(default="",max_length=400)
class ServicePatch(BaseModel):
    model_config=ConfigDict(extra="forbid")
    name:str|None=Field(None,min_length=1,max_length=80)
    description:str|None=Field(None,max_length=400)
    where_and_hours:str|None=Field(None,max_length=200)
    how_to_avail:str|None=Field(None,max_length=400)
def clean_service(fields):
    out={k:listing_text(k,v,SERVICE_FIELDS[k]) for k,v in fields.items() if v is not None}
    if "name" in out and not out["name"]: fail(422,"Name is required")
    return out
def service_name_taken(c,tenant,name,exclude=None):
    return any(r["id"]!=exclude and " ".join(r["name"].split()).lower()==name.lower()
               for r in c.execute("SELECT id,name FROM hospital_services WHERE hospital_id=?",(tenant,)))
ServiceId=PathParam(min_length=1,max_length=80)
@app.get("/admin/services")
def admin_services(id=Depends(identity)):
    actor,tenant=admin_only(id); init()
    with tx() as c: return own_services(c,tenant)
@app.post("/admin/services",status_code=201)
def admin_add_service(body:ServiceIn,id=Depends(identity)):
    actor,tenant=admin_only(id); new=clean_service(body.model_dump()); init()
    with booking_operation() as c:
        if service_name_taken(c,tenant,new["name"]): fail(409,"This hospital already lists a service with this name")
        sid=f"svc-{tenant}-{secrets.token_hex(4)}"; now=time.time()
        c.execute("INSERT INTO hospital_services(id,hospital_id,name,description,where_and_hours,how_to_avail,created,created_by,updated,updated_by) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?)",(sid,tenant,new["name"],new["description"],new["where_and_hours"],new["how_to_avail"],now,actor,now,actor))
        audit(c,actor,"service_add",f"{tenant}:{sid}")
        return service_view(own_service(c,tenant,sid))
@app.patch("/admin/services/{sid}")
def admin_update_service(body:ServicePatch,sid:str=ServiceId,id=Depends(identity)):
    actor,tenant=admin_only(id); new=clean_service(body.model_dump(exclude_unset=True)); init()
    if not new: fail(422,"Nothing to change")
    with booking_operation() as c:
        r=own_service(c,tenant,sid)
        if "name" in new and service_name_taken(c,tenant,new["name"],exclude=sid): fail(409,"This hospital already lists a service with this name")
        if any(r[k]!=v for k,v in new.items()):
            c.execute("UPDATE hospital_services SET "+",".join(f"{k}=?" for k in new)+",updated=?,updated_by=? WHERE id=?",(*new.values(),time.time(),actor,sid))
            audit(c,actor,"service_update",f"{tenant}:{sid}")
        return service_view(own_service(c,tenant,sid))
# ---- §22.4 Remove: delete only when nothing refers to it, otherwise archive (ADR-0004 D5) ----
# THE rule: removal() names every reason a row must be kept. No reason -> the row is deleted; any reason -> it is archived
# (hidden from patients, kept with its history, reactivatable). Audit rows are append-only and never deleted, so earlier
# rows that name the id stay. Reasons are codes and fixed words, never counts: a count by doctor of saved doctors or
# waitlist entries is health information (directive #11), and small booking counts are suppressed in reports (§18).
KEEP_REASONS={
    "patient_records":"patients' bookings, visits, waitlist entries or saved doctors refer to it",
    "doctor_account":"a doctor account is linked to it",
    "secretary_assignment":"a secretary is assigned to it",
    "queue_numbers":"OPD numbers were issued for it",
    "other_records":"other records refer to it",
}
def doctor_keep_reasons(c,tenant,pid):
    """§22.4: why one hospital's roster entry must be kept. Patient-side records are one reason, so the answer never says
    whether a patient saved or waits for this doctor (directive #11)."""
    why=[]
    patient=c.execute("SELECT EXISTS(SELECT 1 FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE s.hospital_id=? AND "
                      "(s.physician_id=? OR b.appt_physician_id=?)) OR EXISTS(SELECT 1 FROM waitlist WHERE hospital_id=? AND physician_id=?) "
                      "OR EXISTS(SELECT 1 FROM favourites WHERE hospital_id=? AND physician_id=?)",(tenant,pid,pid,tenant,pid,tenant,pid)).fetchone()[0]
    if patient: why.append("patient_records")
    if c.execute("SELECT 1 FROM doctor_accounts WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchone(): why.append("doctor_account")
    if c.execute("SELECT 1 FROM secretary_doctors WHERE hospital_id=? AND physician_id=?",(tenant,pid)).fetchone(): why.append("secretary_assignment")
    return why
def clinic_keep_reasons(c,cid):
    return ["queue_numbers"] if c.execute("SELECT 1 FROM queue_tickets WHERE clinic_id=?",(cid,)).fetchone() else []
def delete_doctor_rows(c,tenant,pid):
    """Hard delete of an unreferenced roster entry: its never-booked times, template and cancelled days at this hospital,
    the entry, and the shared doctor record when no hospital and no row anywhere still points at it."""
    for t in ("slots","schedule_templates","cancelled_days"):
        c.execute(f"DELETE FROM {t} WHERE hospital_id=? AND physician_id=?",(tenant,pid))
    c.execute("DELETE FROM affiliations WHERE hospital_id=? AND physician_id=?",(tenant,pid))
    # Another hospital's listing keeps the shared record. Otherwise it goes too; a row anywhere that still points at it
    # (a table the reasons do not know) fails the foreign key, and removal() archives instead (fail closed).
    if not c.execute("SELECT 1 FROM affiliations WHERE physician_id=?",(pid,)).fetchone():
        c.execute("DELETE FROM physicians WHERE id=?",(pid,))
def delete_clinic_rows(c,cid):
    for t in ("queue_closed","queue_cancelled_days"): c.execute(f"DELETE FROM {t} WHERE clinic_id=?",(cid,))
    c.execute("DELETE FROM opd_clinics WHERE id=?",(cid,))
def removal(c,reasons,delete,archive):
    """THE delete-or-archive decision (§22.4), for every entity. A foreign key the reasons did not foresee (a table added
    later) refuses the delete; that is caught here and the row is archived instead, so the rule fails closed."""
    why=list(reasons)
    if not why:
        c.execute("SAVEPOINT removal")
        try:
            delete()
        except sqlite3.IntegrityError:
            c.execute("ROLLBACK TO SAVEPOINT removal"); why=["other_records"]
        c.execute("RELEASE SAVEPOINT removal")
    if why: archive()
    return removal_answer(why)
def removal_answer(why):
    """The answer in codes and in words (the screen repeats the words), e.g. "Kept, with its history, ... because ..."."""
    words=("Deleted: nothing refers to it." if not why else
           "Kept, with its history, and hidden from patients, because "+"; ".join(KEEP_REASONS[w] for w in why)+". You can reactivate it.")
    return {"result":"archived" if why else "deleted","kept_because":list(why),"message":words}
@app.delete("/admin/physicians/{pid}")
def admin_remove_doctor(pid:str=DoctorId,id=Depends(identity)):
    """§22.4: Remove a doctor from the roster. 409 while an active booking exists (§10.6), as deactivate."""
    actor,tenant=admin_only(id); init()
    with booking_operation() as c:
        row=own_entry(c,tenant,pid)
        if active_bookings(c,tenant,pid): fail(409,"Doctor has active bookings")
        why=doctor_keep_reasons(c,tenant,pid)
        if row["archived"] and why: return {**removal_answer(why),"item":row}   # already archived: a no-op, no audit row
        def archive():
            stop_listing(c,actor,tenant,pid,row["name"],archived=time.time()); audit(c,actor,"physician_archive",f"{tenant}:{pid}")
        def delete():
            delete_doctor_rows(c,tenant,pid); audit(c,actor,"physician_delete",f"{tenant}:{pid}")
        return {**removal(c,why,delete,archive),"item":roster_row(c,tenant,pid)}
@app.delete("/admin/services/{sid}")
def admin_remove_service(sid:str=ServiceId,id=Depends(identity)):
    """§22.4: nothing refers to a service (it is not bookable), so Remove deletes it; the audit rows stay."""
    actor,tenant=admin_only(id); init()
    with booking_operation() as c:
        own_service(c,tenant,sid)
        def delete():
            c.execute("DELETE FROM hospital_services WHERE id=?",(sid,)); audit(c,actor,"service_delete",f"{tenant}:{sid}")
        def archive(): fail(409,"This service cannot be removed now")   # fail closed; a service has no referrer today
        return {**removal(c,[],delete,archive),"item":None}
def admin_clinic_view(c,cl):
    return {**clinic_view(c,cl,manila_today()),"archived":cl["archived"] is not None}
@app.get("/admin/clinics")
def admin_clinics(id=Depends(identity)):
    """§22.4: the admin's own clinics, including removed (archived) ones, so a removed clinic can be reactivated."""
    actor,tenant=admin_only(id); init()
    with tx() as c:
        return [admin_clinic_view(c,cl) for cl in c.execute("SELECT * FROM opd_clinics WHERE hospital_id=? ORDER BY archived IS NOT NULL,name,id",(tenant,))]
def admin_clinic(c,tenant,cid):
    cl=c.execute("SELECT * FROM opd_clinics WHERE id=? AND hospital_id=?",(cid,tenant)).fetchone()
    if not cl: fail(404,"Clinic not found")   # another hospital's clinic reads as missing (A11)
    return cl
@app.delete("/admin/clinics/{clinic_id}")
def admin_remove_clinic(clinic_id:str=ClinicId,id=Depends(identity)):
    """§22.4: Remove an OPD clinic. 409 while a number is still waiting or called today or later: those holders would be
    stranded (the desk finishes them or cancels the day first, §15.2)."""
    actor,tenant=admin_only(id); init(); cid=clinic_id
    with booking_operation() as c:
        cl=admin_clinic(c,tenant,cid)
        if c.execute("SELECT 1 FROM queue_tickets WHERE clinic_id=? AND state IN ('waiting','called') AND day>=?",(cid,manila_today().isoformat())).fetchone():
            fail(409,"Clinic has numbers still waiting or called: finish them or cancel the clinic day first")
        why=clinic_keep_reasons(c,cid)
        if cl["archived"] is not None and why: return {**removal_answer(why),"item":admin_clinic_view(c,cl)}   # a no-op, no audit row
        def archive():
            c.execute("UPDATE opd_clinics SET archived=? WHERE id=?",(time.time(),cid)); audit(c,actor,"clinic_archive",cid)
        def delete():
            delete_clinic_rows(c,cid); audit(c,actor,"clinic_delete",cid)
        out=removal(c,why,delete,archive)
        left=c.execute("SELECT * FROM opd_clinics WHERE id=?",(cid,)).fetchone()
        return {**out,"item":admin_clinic_view(c,left) if left else None}
@app.post("/admin/clinics/{clinic_id}/reactivate")
def admin_reactivate_clinic(clinic_id:str=ClinicId,id=Depends(identity)):
    """§22.4: a removed (archived) clinic is listed again; already listed is a no-op with no audit row."""
    actor,tenant=admin_only(id); init(); cid=clinic_id
    with booking_operation() as c:
        cl=admin_clinic(c,tenant,cid)
        if cl["archived"] is not None:
            c.execute("UPDATE opd_clinics SET archived=NULL WHERE id=?",(cid,)); audit(c,actor,"clinic_reactivate",cid)
        return admin_clinic_view(c,admin_clinic(c,tenant,cid))
