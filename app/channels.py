"""Contract §17.4 (G6): message channels. Every channel has send(message) -> SendResult.

- InAppChannel is the current simulated outbox (§12).
- SmsChannel refuses to send unless TRENOVAHEALTH_LIVE_SEND=1, a provider is configured AND an adapter for it is
  installed. No adapter is installed in this build, so it never sends and never touches the network. Choosing a
  provider, its credentials and turning on live sending are owner-only.

Directive #11: an SMS can be read on a lock screen or a shared phone, so it never reuses the in-app text (which names
the doctor and hospital). SMS_TEMPLATES are its only text and may use only SMS_PLACEHOLDERS.
"""
import os
import string
import time
from dataclasses import dataclass

LIVE_SEND_ENV = "TRENOVAHEALTH_LIVE_SEND"
PROVIDER_ENV = "TRENOVAHEALTH_SMS_PROVIDER"
SMS_PLACEHOLDERS = frozenset({"when"})   # the appointment or offered time, Manila; nothing that names a doctor or place
SMS_TEMPLATES = {
    "waitlist_offer": "TrenovaHealth: a time you were waiting for has opened ({when}). Open the app to see it. This is not a booking.",
    "waitlist_closed": "TrenovaHealth: there is an update on your waitlist. Open the app to see it.",
    "reminder_24h": "TrenovaHealth reminder: you have an appointment on {when}. Open the app for details or to cancel.",
    # §9.8 (G9): the in-app text names the hospital and the reason; an SMS names neither.
    "hospital_cancel": "TrenovaHealth: your appointment on {when} was cancelled by the hospital. Open the app to book another time.",
    # §15.2 (DA-242): a cancelled OPD clinic day. Never the clinic's name, which can name a specialty.
    "queue_day_cancel": "TrenovaHealth: your clinic number for {when} was cancelled by the hospital. Do not travel for it. Open the app for details.",
}
# Provider adapters (name -> callable). Empty on purpose: integrating a provider is owner-only.
ADAPTERS = {}
NOT_SENT_OFF = "not sent: live sending is off"
NOT_SENT_NO_PROVIDER = "not sent: no SMS provider is configured"
NOT_SENT_NO_ADAPTER = "not sent: no adapter for the configured provider is installed"


@dataclass(frozen=True)
class Message:
    recipient: str
    kind: str
    body: str            # the in-app text; never used by SmsChannel
    dedupe_key: str
    booking_id: str | None = None
    waitlist_id: str | None = None
    slot_id: str | None = None
    when: str | None = None


@dataclass(frozen=True)
class SendResult:
    sent: bool
    status: str          # 'queued', 'duplicate', 'not_sent'
    reason: str = ""


def migrate(c):
    """Idempotent. One record per message and channel, so a refused SMS is recorded once and never retried."""
    c.execute("CREATE TABLE IF NOT EXISTS channel_log(dedupe_key TEXT NOT NULL, channel TEXT NOT NULL, "
              "status TEXT NOT NULL CHECK(status IN ('not_sent','sent')), reason TEXT NOT NULL, created REAL NOT NULL, "
              "PRIMARY KEY(dedupe_key, channel))")


class InAppChannel:
    """The simulated outbox: one row per dedupe key, nothing leaves the database (§12)."""
    name = "in_app"

    def __init__(self, c):
        self.c = c

    def send(self, message):
        from app import main
        new = main.simulate_message(self.c, message.recipient, message.kind, message.dedupe_key, message.body,
                                    booking=message.booking_id, entry=message.waitlist_id, slot=message.slot_id)
        return SendResult(True, "queued") if new else SendResult(False, "duplicate")


def sms_text(message):
    """The only text an SMS may carry. Raises KeyError for a kind without an SMS template (never falls back to body)."""
    return SMS_TEMPLATES[message.kind].format(when=message.when or "the time shown in the app")


def sms_settings():
    """Booleans only (§17.3 status); never the provider's name or any credential."""
    provider = os.environ.get(PROVIDER_ENV, "").strip()
    return {"live_send": os.environ.get(LIVE_SEND_ENV, "").strip() == "1",
            "provider_configured": bool(provider),
            "adapter_installed": provider in ADAPTERS}


class SmsChannel:
    name = "sms"

    def __init__(self, c):
        self.c = c

    @staticmethod
    def refusal():
        """Why sending is refused, or '' if all three switches are on. Checked before anything else."""
        s = sms_settings()
        if not s["live_send"]:
            return NOT_SENT_OFF
        if not s["provider_configured"]:
            return NOT_SENT_NO_PROVIDER
        if not s["adapter_installed"]:
            return NOT_SENT_NO_ADAPTER
        return ""

    def record(self, message, status, reason):
        return self.c.execute("INSERT OR IGNORE INTO channel_log(dedupe_key,channel,status,reason,created) VALUES(?,?,?,?,?)",
                              (message.dedupe_key, self.name, status, reason, time.time())).rowcount == 1

    def send(self, message):
        sms_text(message)   # rendered first, so a kind without a privacy-safe template fails loudly
        reason = self.refusal()
        if reason:
            self.record(message, "not_sent", reason)
            return SendResult(False, "not_sent", reason)
        # Unreachable in this build (ADAPTERS is empty). Wiring an adapter, which must receive only sms_text(message) and a phone
        # number resolved at send time, is owner-only work with its own review; until then nothing can be sent.
        raise NotImplementedError("SMS sending is not built; an adapter is owner-only")


def template_placeholders(template):
    return {field for _, field, _, _ in string.Formatter().parse(template) if field is not None}
