/* §21 Language (G4) for the appointments app (ADR-0004 D4, TH-D8-L3b): its own Filipino entries, added to the shared
   table in /i18n_fil.js at load. DRAFT TRANSLATION, machine-assisted and NOT reviewed by a native speaker (an owner gate
   before any real pilot, contract §21), like the shared table.
   Kept in this app's folder so the patient app's table (TH-D8-L2) and this one never edit the same file. An entry the
   shared table already has is left as it is there (one wording for one English string). Data is never translated:
   names, ids, times and numbers are drawn in [data-no-translate] or copied unchanged by the patterns below. */
(function (g) {
  'use strict';
  const I = g.TH_I18N;
  if (!I) return;   // the shared language file did not load: the page stays in English
  const FIL = {
    // ---- Page, header and sign-in
    'TrenovaHealth · Appointments': 'TrenovaHealth · Mga appointment',
    // TH-D8-L5 (DA-310): these were in the shared table; it now holds the patient app's words only.
    'Bookings': 'Mga booking',
    'Schedule': 'Iskedyul',
    'Confirm': 'Kumpirmahin',
    'Decline': 'Tanggihan',
    'TrenovaHealth Appointments': 'TrenovaHealth Appointments',
    "For doctors' secretaries and appointments desks": 'Para sa mga sekretarya ng doktor at appointments desk',
    'Local synthetic demo.': 'Lokal na synthetic demo.',
    'Sample data only. Nothing is sent by SMS or e-mail.': 'Sample na data lamang. Walang ipinapadala sa SMS o e-mail.',
    'Sign in to the appointments app': 'Mag-sign in sa appointments app',
    'For a doctor\'s secretary or a hospital appointments desk. Patients, doctors and hospital admins use their own apps.':
      'Para sa sekretarya ng doktor o sa appointments desk ng ospital. May sariling app ang mga pasyente, doktor at hospital admin.',
    'Demo accounts': 'Mga demo account',
    'Sign in as': 'Mag-sign in bilang',
    'Demo passcode': 'Demo passcode',
    'Your account': 'Ang iyong account',
    'Username': 'Username',
    'Set your own password to continue': 'Magtakda ng sariling password para magpatuloy',
    'Your hospital admin gave you a temporary password. Choose your own (10 or more characters) before you start.':
      'Binigyan ka ng hospital admin ng pansamantalang password. Pumili ng sarili mo (10 o higit pang character) bago magsimula.',
    'Temporary password': 'Pansamantalang password',
    'New password': 'Bagong password',
    'Change password': 'Palitan ang password',
    'Password changed.': 'Napalitan na ang password.',
    'This is the appointments app': 'Ito ang appointments app',
    "This app is for doctors' secretaries and appointments desks.": 'Ang app na ito ay para sa mga sekretarya ng doktor at appointments desk.',
    'Patients book and manage their own appointments in the patient app.': 'Sa patient app nagbo-book at namamahala ng sariling appointment ang mga pasyente.',
    'Hospital admins manage doctors, accounts and settings in the hospital admin app.': 'Sa app ng admin ng ospital pinamamahalaan ng mga hospital admin ang mga doktor, account at setting.',
    'Doctors see their own patients and times in the hospital portal.': 'Sa hospital portal nakikita ng mga doktor ang sarili nilang pasyente at oras.',
    'Your account uses another TrenovaHealth app.': 'Ibang TrenovaHealth app ang gamit ng iyong account.',
    'Open the patient app': 'Buksan ang patient app',
    'Open the hospital admin app': 'Buksan ang app ng admin ng ospital',
    'Open TrenovaHealth': 'Buksan ang TrenovaHealth',
    'Open your app': 'Buksan ang iyong app',
    'Signed in as': 'Naka-sign in bilang',
    'Demo sign-in account': 'Demo account para sa pag-sign in',
    'a demo sign-in account': 'isang demo account para sa pag-sign in',
    'a hospital account': 'isang account ng ospital',
    'Appointments desk, whole hospital': 'Appointments desk, buong ospital',
    "Doctor's secretary": 'Sekretarya ng doktor',
    'Appointments app': 'Appointments app',
    'OPD desk': 'OPD desk',
    // ---- The treating doctor's view (§19, TH-D8-L3c)
    'For doctors, their secretaries and appointments desks': 'Para sa mga doktor, kanilang sekretarya at appointments desk',
    'For a doctor, a doctor\'s secretary or a hospital appointments desk. Patients and hospital admins use their own apps.':
      'Para sa doktor, sekretarya ng doktor o appointments desk ng ospital. May sariling app ang mga pasyente at hospital admin.',
    'This app is for doctors, their secretaries and appointments desks.': 'Ang app na ito ay para sa mga doktor, kanilang sekretarya at appointments desk.',
    'North doctor (Dr. Demo A)': 'Doktor ng North (Dr. Demo A)',
    'My patients': 'Aking mga pasyente',
    'My times': 'Aking mga oras',
    'Seen for:': 'Ipinatingin para sa:',
    'Requested — your desk confirms or declines it': 'Ni-request — ang iyong desk ang magkukumpirma o tatanggi',
    'No upcoming bookings with you.': 'Walang paparating na booking sa iyo.',
    'Your own patients. You see each patient\'s name, mobile number and what they booked to see you for, on requests and confirmed visits. Each view is logged.':
      'Ang sarili mong mga pasyente. Nakikita mo ang pangalan, mobile number at kung para saan sila nag-book sa iyo, sa mga request at kumpirmadong pagbisita. Naitatala ang bawat pagtingin.',
    'Your own published times, today and later.': 'Ang sarili mong nailathalang oras, ngayon at sa susunod.',
    'Your published times': 'Ang iyong mga nailathalang oras',
    'Read-only. Your appointments desk or secretary publishes and changes your times.': 'Basahin lamang. Ang appointments desk o sekretarya mo ang naglalathala at nagbabago ng iyong mga oras.',
    'withdrawn': 'binawi',

    // ---- Bookings
    'Your doctors\' bookings. You see the patient\'s name and mobile number on requests and confirmed visits, to call and confirm. Each view is logged.':
      'Mga booking ng iyong mga doktor. Nakikita mo ang pangalan at mobile number ng pasyente sa mga request at kumpirmadong pagbisita, para matawagan at makumpirma. Naitatala ang bawat pagtingin.',
    'All of this hospital\'s bookings. You see the patient\'s name on confirmed visits only, to check them in; never their number. Each view is logged.':
      'Lahat ng booking ng ospital na ito. Nakikita mo ang pangalan ng pasyente sa kumpirmadong pagbisita lamang, para ma-check in sila; hindi kailanman ang kanilang numero. Naitatala ang bawat pagtingin.',
    'Doctor': 'Doktor',
    // QA-1: a validation refusal names the field; the server's reason after it is data and stays as sent
    'Refused.': 'Tinanggihan.',
    'A value': 'Isang value',
    'The server refused this request. Nothing was changed.': 'Tinanggihan ng server ang request na ito. Walang binago.',
    'Time id: use lower-case letters, digits and hyphens only.': 'Time id: maliliit na titik, numero at gitling lamang ang gamitin.',
    'All doctors': 'Lahat ng doktor',
    'All my doctors': 'Lahat ng aking doktor',
    'Doctor not listed': 'Hindi nakalista ang doktor',
    'Time not published': 'Hindi pa nailalathala ang oras',
    'No upcoming bookings.': 'Walang paparating na booking.',
    'No upcoming bookings for your doctors.': 'Walang paparating na booking para sa iyong mga doktor.',
    'Earlier and ended bookings': 'Mga nakaraan at natapos na booking',
    'The bookings could not be loaded.': 'Hindi ma-load ang mga booking.',
    'Patient is still booking (2-minute hold)': 'Nagbo-book pa ang pasyente (2 minutong hold)',
    'Request — confirm or decline before the deadline': 'Request — kumpirmahin o tanggihan bago ang deadline',
    'Confirmed': 'Kumpirmado',
    'Cancelled — the time was released': 'Kinansela — binitawan na ang oras',
    'Not booked — the hold ran out': 'Hindi na-book — naubos ang hold',
    'Not answered in time — the time was released': 'Hindi nasagot sa oras — binitawan na ang oras',
    'Moved to another time by the patient': 'Inilipat ng pasyente sa ibang oras',
    'Arrived — checked in at the desk': 'Dumating — naka-check in sa desk',
    'Seen by the doctor': 'Natingnan na ng doktor',
    'Did not attend': 'Hindi dumalo',
    'Arrived': 'Dumating',
    'Seen': 'Natingnan na',
    'No-show': 'Hindi dumating',
    'Patient:': 'Pasyente:',
    'Mobile:': 'Mobile:',
    'No number on file': 'Walang numerong nakatala',
    'Cancelled by the hospital:': 'Kinansela ng ospital:',
    'Answer by:': 'Sagutin bago ang:',
    'Reference': 'Reference no.',
    'Time id': 'Time id',
    'Today': 'Ngayon',
    'Tomorrow': 'Bukas',
    'Booking confirmed. The patient now sees it as confirmed.': 'Kumpirmado na ang booking. Kumpirmado na rin ito sa nakikita ng pasyente.',
    'Request declined. The time is open again.': 'Tinanggihan ang request. Bukas na ulit ang oras.',
    'Booking cancelled. The time is open again.': 'Kinansela ang booking. Bukas na ulit ang oras.',
    'The doctor is not available': 'Hindi available ang doktor',
    'The clinic is closed': 'Sarado ang clinic',
    'A hospital emergency': 'May emergency sa ospital',
    'A holiday': 'Holiday',
    'A hospital scheduling change': 'Pagbabago sa iskedyul ng ospital',

    // ---- Schedule
    'Publish and verify appointment times for your doctors. Patients see a time only while it is verified.':
      'Maglathala at mag-verify ng mga oras ng appointment para sa iyong mga doktor. Nakikita lamang ng pasyente ang oras habang verified ito.',
    'No active doctors are assigned to you. Ask your hospital admin.': 'Walang aktibong doktor na naka-assign sa iyo. Magtanong sa hospital admin.',
    'No active doctors on your hospital roster. Ask your hospital admin to add one.': 'Walang aktibong doktor sa roster ng ospital. Hilingin sa hospital admin na magdagdag.',
    'Publish a new time': 'Maglathala ng bagong oras',
    'Edit time': 'I-edit ang oras',
    'Time id: lower-case letters, digits and hyphens. Times are Manila time. Leave the fee blank if it is not known.':
      'Time id: maliliit na titik, numero at gitling. Oras sa Maynila ang mga oras. Iwanang blangko ang bayad kung hindi alam.',
    'Starts (Manila)': 'Simula (Maynila)',
    'Fee (₱, optional)': 'Bayad (₱, opsyonal)',
    'Fee unknown': 'Hindi alam ang bayad',
    'Save changes': 'I-save ang mga pagbabago',
    'Publish': 'Ilathala',
    'Cancel edit': 'Huwag nang i-edit',
    'Enter a time id.': 'Ilagay ang time id.',
    'Choose a start time.': 'Pumili ng oras ng simula.',
    'Saved. Patients see the change now.': 'Na-save. Nakikita na ng mga pasyente ang pagbabago.',
    'Published. Patients can book this time now.': 'Nailathala. Puwede nang i-book ng mga pasyente ang oras na ito.',
    'Published times': 'Mga nailathalang oras',
    'No times published yet.': 'Wala pang nailathalang oras.',
    'Status:': 'Status:',
    'open': 'bukas',
    'needs verification': 'kailangang i-verify',
    'patient is booking': 'nagbo-book ang pasyente',
    'requested': 'ni-request',
    'booked': 'naka-book',
    'Last verified:': 'Huling na-verify:',
    'Verify': 'I-verify',
    'Verified. This time is confirmed as current.': 'Na-verify. Kumpirmadong kasalukuyan ang oras na ito.',
    'Has an active booking; it cannot be changed.': 'May aktibong booking; hindi ito mababago.',
    'Edit': 'I-edit',
    'Withdraw': 'Bawiin',
    'Withdrawn. Patients no longer see this time.': 'Binawi. Hindi na nakikita ng mga pasyente ang oras na ito.',
    "Verify this week's times": 'I-verify ang mga oras ngayong linggo',
    "Verify this week's times (after the count)": 'I-verify ang mga oras ngayong linggo (pagkatapos ng bilang)',
    'Times need verifying every 24 hours. This confirms every open time in the next 7 days that has no booking.':
      'Kailangang i-verify ang mga oras tuwing 24 oras. Kinukumpirma nito ang bawat bukas na oras sa susunod na 7 araw na walang booking.',
    'Count times': 'Bilangin ang mga oras',
    'Count times to verify': 'Bilangin ang mga oras na ive-verify',
    'Weekly templates': 'Lingguhang template',
    'No templates yet. Set one per doctor, then generate the times below.': 'Wala pang template. Gumawa ng isa bawat doktor, saka bumuo ng mga oras sa ibaba.',
    'Minutes per patient:': 'Minuto bawat pasyente:',
    'Minutes per patient': 'Minuto bawat pasyente',
    'Doctor inactive: no times are generated': 'Hindi aktibo ang doktor: walang nabubuong oras',
    'Clinic days': 'Mga araw ng clinic',
    'Ends (same day)': 'Matatapos (parehong araw)',
    'Save template': 'I-save ang template',
    'Choose at least one clinic day.': 'Pumili ng kahit isang araw ng clinic.',
    'The end must be after the start on the same day.': 'Dapat mas huli ang pagtatapos kaysa sa simula, sa parehong araw.',
    'Template saved. Generate times to publish them.': 'Na-save ang template. Bumuo ng mga oras para mailathala ang mga ito.',
    'Generate times': 'Bumuo ng mga oras',
    'Generate times (after the preview)': 'Bumuo ng mga oras (pagkatapos ng preview)',
    'All doctors with a template': 'Lahat ng doktor na may template',
    'Next N days (today included, up to 28)': 'Susunod na N araw (kasama ngayon, hanggang 28)',
    'Choose 1 to 28 days.': 'Pumili ng 1 hanggang 28 araw.',
    'Preview': 'Preview',
    'Preview how many times will be generated': 'Tingnan kung ilang oras ang mabubuo',
    'Check again before confirming.': 'Suriin ulit bago kumpirmahin.',
    "Cancel a doctor's day": 'Kanselahin ang araw ng isang doktor',
    'Every booking with this doctor that day is cancelled by the hospital. Each patient gets a message in the app (simulated: no SMS or e-mail). The remaining times are withdrawn.':
      'Kinakansela ng ospital ang bawat booking sa doktor na ito sa araw na iyon. May mensahe sa app ang bawat pasyente (simulated: walang SMS o e-mail). Binabawi ang natitirang mga oras.',
    'Date (Manila)': 'Petsa (Maynila)',
    'Reason (the patient sees it)': 'Dahilan (nakikita ng pasyente)',
    'Choose a date.': 'Pumili ng petsa.',
    'Check who is affected': 'Tingnan kung sino ang apektado',
    'Check who is affected: how many patients will be told': 'Tingnan kung sino ang apektado: ilang pasyente ang sasabihan',
    'Check who is affected: how many numbers will be cancelled': 'Tingnan kung sino ang apektado: ilang numero ang kakanselahin',
    "Cancel this doctor's day": 'Kanselahin ang araw ng doktor na ito',
    "Confirm: cancel this doctor's day": 'Kumpirmahin: kanselahin ang araw ng doktor na ito',
    'Reminders': 'Mga paalala',
    'Create a simulated reminder for each confirmed booking with your doctors in the next 24 hours. Nothing is sent by SMS or e-mail.':
      'Gumawa ng simulated na paalala para sa bawat kumpirmadong booking sa iyong mga doktor sa susunod na 24 oras. Walang ipinapadala sa SMS o e-mail.',
    'Create a simulated reminder for each confirmed booking at your hospital in the next 24 hours. Nothing is sent by SMS or e-mail.':
      'Gumawa ng simulated na paalala para sa bawat kumpirmadong booking sa iyong ospital sa susunod na 24 oras. Walang ipinapadala sa SMS o e-mail.',
    'Create 24-hour reminders': 'Gumawa ng 24-oras na paalala',
    'Loading schedule…': 'Nilo-load ang iskedyul…',
    'The schedule could not be loaded.': 'Hindi ma-load ang iskedyul.',

    // ---- OPD desk
    'You see numbers and references only, never who holds a number. Check a patient in by the reference they show. Walk-in numbers store no name: write the number down for the patient.':
      'Mga numero at reference lamang ang nakikita mo, hindi kung sino ang may hawak ng numero. I-check in ang pasyente gamit ang reference na ipinapakita nila. Walang pangalang nakatala sa walk-in na numero: isulat ang numero para sa pasyente.',
    'Clinic': 'Clinic',
    'Day': 'Araw',
    'Give a walk-in number': 'Magbigay ng walk-in na numero',
    'Close numbers for this day': 'Isara ang mga numero para sa araw na ito',
    'Numbers closed for this day. Patients now see: "Closed by the hospital for this day: no numbers, including walk-ins. Do not travel for this clinic." Numbers already given are still called.':
      'Sarado na ang mga numero para sa araw na ito. Ito ang nakikita ng mga pasyente: "Isinara ng ospital para sa araw na ito: walang numero, kasama ang para sa walk-in. Huwag bumiyahe para sa klinikang ito." Tatawagin pa rin ang mga numerong naibigay na.',
    'Clinic settings and what to bring': 'Setting ng clinic at mga dadalhin',
    'Days the clinic runs': 'Mga araw na bukas ang clinic',
    'Numbers per day': 'Numero bawat araw',
    'Kept for walk-ins': 'Nakalaan para sa walk-in',
    'Numbers open the day before at': 'Nagbubukas ang mga numero sa araw bago, sa oras na',
    'What to bring (shown to patients)': 'Mga dadalhin (ipinapakita sa pasyente)',
    'Save clinic settings': 'I-save ang setting ng clinic',
    'Saved. Patients see the new settings now.': 'Na-save. Nakikita na ng mga pasyente ang bagong setting.',
    'Cancel this clinic day': 'Kanselahin ang araw na ito ng clinic',
    'Confirm: cancel this clinic day': 'Kumpirmahin: kanselahin ang araw na ito ng clinic',
    'This clinic day is cancelled. Its numbers were cancelled and app holders were told in the app.':
      'Kinansela ang araw na ito ng clinic. Kinansela ang mga numero nito at sinabihan sa app ang mga may hawak.',
    'Every waiting or called number for this day is cancelled and no new numbers are given. Each app holder gets a message in the app (simulated: no SMS or e-mail).':
      'Kakanselahin ang bawat naghihintay o natawag na numero sa araw na ito at walang bagong numerong ibibigay. May mensahe sa app ang bawat may hawak (simulated: walang SMS o e-mail).',
    'Numbers': 'Mga numero',
    'No numbers yet for this day.': 'Wala pang numero para sa araw na ito.',
    'No OPD clinics are assigned to you. Ask your hospital admin to assign one.': 'Walang OPD clinic na naka-assign sa iyo. Hilingin sa hospital admin na mag-assign.',
    'No OPD clinics are set up for your hospital yet. Ask your hospital admin to add one.': 'Wala pang OPD clinic ang iyong ospital. Hilingin sa hospital admin na magdagdag.',
    'Updated:': 'Na-update:',
    'This updates by itself every 20 seconds while the page is open.': 'Kusang nag-a-update ito tuwing 20 segundo habang bukas ang page.',
    'Absent': 'Wala',
    'Mon': 'Lun', 'Tue': 'Mar', 'Wed': 'Miy', 'Thu': 'Huw', 'Fri': 'Biy', 'Sat': 'Sab', 'Sun': 'Lin',
  };
  for (const [en, fil] of Object.entries(FIL)) if (!Object.prototype.hasOwnProperty.call(I.FIL, en)) I.FIL[en] = fil;

  // Sentences with a changing part. Groups that hold data (ids, counts, times) are copied unchanged.
  const N = '(\\d+)';
  const n = (k, one, many) => k + ' ' + (k === '1' ? one : many);
  const VISITS = {'arrived — checked in at the desk': 'dumating — naka-check in sa desk', 'seen by the doctor': 'natingnan na ng doktor', 'did not attend': 'hindi dumalo'};
  const SKIPS = {'already published': 'nailathala na', 'overlap a published time': 'sumasalubong sa nailathalang oras', 'already started': 'nagsimula na',
    'on a cancelled day': 'nasa kinanselang araw', 'doctor inactive': 'hindi aktibo ang doktor'};
  const skipped = s => !s ? '' : ' Nilaktawan: ' + s.replace(/^Skipped: /, '').replace(/\.$/, '').split(', ')
    .map(p => { const m = p.match(/^(\d+) (.+)$/); return m ? m[1] + ' ' + (SKIPS[m[2]] || m[2]) : p; }).join(', ') + '.';
  const TICKETS = {waiting: 'naghihintay', called: 'natawag', seen: 'natingnan na', absent: 'wala', cancelled: 'kinansela'};
  const ACTS = {Call: 'Tawagin', Cancel: 'Kanselahin', Seen: 'Natingnan na', Absent: 'Wala'};
  const walkIns = w => !w ? '' : ' ' + w.match(/\d+/)[0] + ' walk-in na numero ang walang contact: sabihan sila sa desk.';
  const RX = s => new RegExp('^' + s + '$');
  I.PATTERNS.push(
    [/^Recorded: (.+)\.$/, (m, v) => 'Naitala: ' + (VISITS[v] || v) + '.'],
    [/^Record booking ([0-9a-f]{8}) as (arrived|seen|no-show)$/, (m, id, a) => 'Itala ang booking ' + id + ' bilang ' + {arrived: 'dumating', seen: 'natingnan na', 'no-show': 'hindi dumating'}[a]],
    [/^(Confirm|Decline|Cancel) booking ([0-9a-f]{8})$/, (m, a, id) => ({Confirm: 'Kumpirmahin', Decline: 'Tanggihan', Cancel: 'Kanselahin'})[a] + ' ang booking ' + id],
    [/^(Verify|Edit|Withdraw) time (\S+)$/, (m, a, id) => ({Verify: 'I-verify', Edit: 'I-edit', Withdraw: 'Bawiin'})[a] + ' ang oras ' + id],
    [/^Runs on (Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/, (m, d) => 'Bukas tuwing ' + I.FIL[d]],
    [/^(Today|Tomorrow), (.+)$/, (m, r, d) => I.FIL[r] + ', ' + d],
    [RX('Preview: ' + N + ' new times? from (\\S+) to (\\S+)\\.(?: (Skipped: .*))?'), (m, k, a, b, s) => 'Preview: ' + n(k, 'bagong oras', 'bagong oras') + ' mula ' + a + ' hanggang ' + b + '.' + skipped(s)],
    [RX(N + ' times? published and verified\\.(?: (Skipped: .*))?'), (m, k, s) => k + ' oras ang nailathala at na-verify.' + skipped(s)],
    [RX(N + ' times? in the next 7 days will be marked verified\\.'), '$1 oras sa susunod na 7 araw ang mamarkahang verified.'],
    [RX(N + ' times? verified as correct now\\.'), '$1 oras ang na-verify na tama ngayon.'],
    [RX('(This day is already cancelled\\. )?This cancels ' + N + ' bookings?: ' + N + ' patients? will be told\\. ' + N + ' open times? will be withdrawn\\.'),
      (m, already, b, p, t) => (already ? 'Kinansela na ang araw na ito. ' : '') + 'Kakanselahin nito ang ' + b + ' booking: ' + p + ' pasyente ang sasabihan. ' + t + ' bukas na oras ang babawiin.'],
    [RX('Day cancelled\\. ' + N + ' (?:patient was|patients were) told in the app; ' + N + ' (?:time was|times were) withdrawn\\.'),
      'Kinansela ang araw. $1 pasyente ang sinabihan sa app; $2 oras ang binawi.'],
    [RX('Reminders created: ' + N + '; already created before: ' + N + '\\. Simulated only: nothing was sent\\.'),
      'Mga paalalang nagawa: $1; nagawa na dati: $2. Simulated lamang: walang naipadala.'],
    [RX('This cancels ' + N + ' numbers?: ' + N + ' patients? will be told in the app\\.( \\d+ walk-in numbers? ha(?:s|ve) no contact: tell them at the desk\\.)?'),
      (m, k, p, w) => 'Kakanselahin nito ang ' + k + ' numero: ' + p + ' pasyente ang sasabihan sa app.' + walkIns(w)],
    [RX('Clinic day cancelled\\. ' + N + ' (?:number was|numbers were) cancelled; ' + N + ' (?:patient was|patients were) told in the app\\.( \\d+ walk-in numbers? ha(?:s|ve) no contact: tell them at the desk\\.)?'),
      (m, k, p, w) => 'Kinansela ang araw ng clinic. ' + k + ' numero ang kinansela; ' + p + ' pasyente ang sinabihan sa app.' + walkIns(w)],
    [RX('Walk-in number ' + N + '\\. Write it down for the patient \\(reference (\\S+)\\)\\.'), 'Walk-in na numero $1. Isulat ito para sa pasyente (reference no. $2).'],
    [RX('Now serving: (\\d+|not started)\\. App numbers: ' + N + ' \\(room ' + N + '\\)\\. Walk-ins: ' + N + ' \\(room ' + N + '\\)\\.( No clinic on this day\\.| Clinic day cancelled by the hospital\\.| Closed for the day\\.)?'),
      (m, now, a, ar, w, wr, tail) => 'Tinatawag ngayon: ' + (now === 'not started' ? 'hindi pa nagsisimula' : now) + '. Numero sa app: ' + a + ' (natitira ' + ar + '). Walk-in: ' + w + ' (natitira ' + wr + ').' +
        ({' No clinic on this day.': ' Walang clinic sa araw na ito.', ' Clinic day cancelled by the hospital.': ' Kinansela ng ospital ang araw ng clinic.', ' Closed for the day.': ' Sarado na para sa araw na ito.'}[tail] || '')],
    [RX('Number ' + N + ' · (walk-in|app) · (waiting|called|seen|absent|cancelled) · reference (\\S+)'),
      (m, k, src, st, ref) => 'Numero ' + k + ' · ' + (src === 'app' ? 'app' : 'walk-in') + ' · ' + TICKETS[st] + ' · reference no. ' + ref],
    [RX('(Call|Cancel|Seen|Absent) number ' + N), (m, a, k) => ACTS[a] + ' · numero ' + k],
    // QA-5: the desk is told what happened to the number, in the past tense
    [RX('Number ' + N + ' (called|cancelled|seen|marked absent)\\.'), (m, k, a) => ({called: 'Natawag', cancelled: 'Kinansela', seen: 'Natingnan na', 'marked absent': 'Minarkahang wala'})[a] + ' ang numero ' + k + '.'],
  );
  // Draw the page again in Filipino if it is on: this file loads after the shared one already translated the page.
  if (I.setLang && I.lang === 'fil') I.setLang('fil', false);
})(typeof window !== 'undefined' ? window : globalThis);
