"""Contract §17.3 (G6): periodic jobs. Run by scripts/run_jobs.py (--once or --loop SECONDS).

Every job reuses the server's own logic; nothing here restates a booking rule:
- release expired holds and offer the waitlist (DA-49), and expire unanswered requests: main.expire();
- queue due appointment reminders (DA-50): main.queue_reminders();
- offer each new outbox message to the SMS channel, which refuses while live sending is off (§17.4).

Future job, deliberately NOT run: retention (G7, scripts/apply_retention.py) waits for the owner's retention periods.

One run is one BEGIN IMMEDIATE transaction: atomic, and serialised with the server's writes. Each run is audited
per hospital with counts only (no patient id, doctor or specialty).
"""
import sqlite3
import time
import uuid
from datetime import datetime, timezone

from app import channels

COUNTS = ("holds_released", "requests_unanswered", "waitlist_offers", "reminders_queued", "reminders_already_queued",
          "sms_not_sent")
ACTOR = "system:jobs"
MIN_LOOP_SECONDS = 30


def migrate(c):
    """Idempotent; called from main.init()."""
    c.execute("CREATE TABLE IF NOT EXISTS job_runs(run_id TEXT NOT NULL, hospital_id TEXT NOT NULL, started REAL NOT NULL, "
              "finished REAL NOT NULL, " + ", ".join(f"{k} INTEGER NOT NULL" for k in COUNTS) + ", PRIMARY KEY(run_id, hospital_id))")
    c.execute("CREATE INDEX IF NOT EXISTS job_runs_hospital ON job_runs(hospital_id, finished)")


def _main():
    from app import main
    return main


def _expire_counts(m, c):
    """Run the existing reaper and count, per hospital, what it changed in this transaction."""
    a0 = c.execute("SELECT COALESCE(max(id),0) FROM audit").fetchone()[0]
    o0 = c.execute("SELECT COALESCE(max(id),0) FROM outbox").fetchone()[0]
    m.expire(c)
    out = {}
    for r in c.execute("SELECT s.hospital_id h, a.action, count(*) n FROM audit a JOIN bookings b ON b.id=a.entity "
                       "JOIN slots s ON s.id=b.slot_id WHERE a.id>? AND a.actor='system' "
                       "AND a.action IN ('hold_expired','request_unanswered') GROUP BY 1,2", (a0,)):
        key = "holds_released" if r["action"] == "hold_expired" else "requests_unanswered"
        out.setdefault(r["h"], {})[key] = r["n"]
    for r in c.execute("SELECT s.hospital_id h, count(*) n FROM outbox o JOIN slots s ON s.id=o.slot_id "
                       "WHERE o.id>? AND o.kind='waitlist_offer' GROUP BY 1", (o0,)):
        out.setdefault(r["h"], {})["waitlist_offers"] = r["n"]
    return out


def _sms_dispatch(m, c):
    """Offer every outbox message not yet seen by the SMS channel. While sending is off each is recorded once as not
    sent and never retried, so switching sending on later cannot send a backlog."""
    sms = channels.SmsChannel(c)
    out = {}
    rows = c.execute(
        "SELECT o.*, COALESCE((SELECT hospital_id FROM slots WHERE id=o.slot_id),"
        "(SELECT hospital_id FROM waitlist WHERE id=o.waitlist_id),"
        # §15.2: a cancelled clinic day names its ticket only in the dedupe key ('queue_day_cancel:<ticket>')
        "(SELECT k.hospital_id FROM queue_tickets t JOIN opd_clinics k ON k.id=t.clinic_id WHERE o.kind='queue_day_cancel' "
        "AND o.dedupe_key='queue_day_cancel:'||t.id)) h FROM outbox o "
        "LEFT JOIN channel_log l ON l.dedupe_key=o.dedupe_key AND l.channel='sms' WHERE l.dedupe_key IS NULL ORDER BY o.id").fetchall()
    for r in rows:
        slot = c.execute("SELECT starts_at,start_label FROM slots WHERE id=?", (r["slot_id"],)).fetchone() if r["slot_id"] else None
        if slot is not None and r["booking_id"]:   # §4: a booking's own appointment time, not the slot's current one
            b = c.execute("SELECT appt_starts_at FROM bookings WHERE id=?", (r["booking_id"],)).fetchone()
            if b is not None and b["appt_starts_at"] is not None:
                slot = {"starts_at": b["appt_starts_at"], "start_label": slot["start_label"]}
        when = m.time_label(slot) if slot else None
        if r["kind"] == m.QUEUE_CANCEL_KIND:   # the ticket's Manila day, e.g. "Tue 29 Dec"; never its clinic
            t = c.execute("SELECT day FROM queue_tickets WHERE ?='queue_day_cancel:'||id", (r["dedupe_key"],)).fetchone()
            when = m.queue_day_label(t["day"]) if t else None
        msg = channels.Message(recipient=r["recipient"], kind=r["kind"], body=r["body"], dedupe_key=r["dedupe_key"],
                               booking_id=r["booking_id"], waitlist_id=r["waitlist_id"], slot_id=r["slot_id"],
                               when=when)
        result = sms.send(msg)
        if result.status == "not_sent":
            out[r["h"]] = out.get(r["h"], 0) + 1
    return out


def run_once():
    """One run of every job. Returns {run_id, finished, hospitals: {id: counts}} (counts only)."""
    m = _main()
    m.init()
    run_id = uuid.uuid4().hex
    with m.tx() as c:
        started = time.time()
        expired = _expire_counts(m, c)
        hospitals = [r["id"] for r in c.execute("SELECT id FROM hospitals ORDER BY id")]
        counts = {h: dict.fromkeys(COUNTS, 0) for h in hospitals}
        for h, got in expired.items():
            counts.setdefault(h, dict.fromkeys(COUNTS, 0)).update(got)
        for h in hospitals:
            created, skipped = m.queue_reminders(c, h)
            counts[h]["reminders_queued"], counts[h]["reminders_already_queued"] = created, skipped
        for h, n in _sms_dispatch(m, c).items():
            if h in counts:
                counts[h]["sms_not_sent"] = n
        finished = time.time()
        for h, n in counts.items():
            c.execute("INSERT INTO job_runs(run_id,hospital_id,started,finished," + ",".join(COUNTS) + ") VALUES(?,?,?,?"
                      + ",?" * len(COUNTS) + ")", (run_id, h, started, finished, *(n[k] for k in COUNTS)))
            m.audit(c, ACTOR, "jobs_run", f"{h}:" + ",".join(f"{k}={n[k]}" for k in COUNTS))
    return {"run_id": run_id, "finished": iso(finished), "hospitals": counts}


def iso(epoch):
    return None if epoch is None else datetime.fromtimestamp(epoch, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def hospital_status(c, hospital_id, now=None):
    """§17.3 GET /admin/jobs/status: this hospital's last run, counts only."""
    now = now if now is not None else time.time()
    last = c.execute("SELECT * FROM job_runs WHERE hospital_id=? ORDER BY finished DESC LIMIT 1", (hospital_id,)).fetchone()
    recent = c.execute("SELECT count(*) FROM job_runs WHERE hospital_id=? AND finished>?", (hospital_id, now - 86400)).fetchone()[0]
    return {"hospital_id": hospital_id, "last_run": iso(last["finished"]) if last else None,
            "counts": {k: last[k] for k in COUNTS} if last else None, "runs_last_24h": recent,
            "sms": channels.sms_settings()}


def last_run(c):
    """§17.5: the time of the last run anywhere, or None."""
    try:
        return iso(c.execute("SELECT max(finished) FROM job_runs").fetchone()[0])
    except sqlite3.OperationalError:   # no table yet: the jobs have never run on this database
        return None
