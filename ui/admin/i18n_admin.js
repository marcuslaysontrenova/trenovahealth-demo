/* ---- §21 Language (G4): the hospital admin app's own rows of the Filipino table (ADR-0004 D3, TH-D8-L4b) ----
   DRAFT TRANSLATION. Machine-assisted and NOT reviewed by a native speaker, like app/i18n_fil.js; the native-speaker
   review is an owner gate before any real pilot (contract §21). Do not describe this text as reviewed.

   How it works: app/i18n_fil.js holds the shared table and the DOM layer. The admin app loads it, then this file, which
   ADDS its rows to the same table (TH_I18N.FIL and TH_I18N.PATTERNS) and applies the visitor's choice again. A row never
   replaces a shared entry, so the patient app's wording can never change from here. Data is never translated: names,
   specialties, clinic names, the hospital's own listing text and server messages stay as they are (patterns copy them).
   Nothing here makes a network request. */
(function (g) {
  'use strict';
  const api = g.TH_I18N;
  if (!api) return;   // the shared table did not load: the app stays in English
  const ROWS = {
    // ---- Page, header, sign-in
    'TrenovaHealth · Hospital admin': 'TrenovaHealth · Admin ng ospital',
    "Hospital admin: your hospital's listing, doctors and staff accounts": 'Admin ng ospital: ang listing, mga doktor at staff account ng inyong ospital',
    'Hospital admin sign-in': 'Pag-sign in ng admin ng ospital',
    'Hospital admin': 'Admin ng ospital',
    'For hospital admins only. Patients book in the': 'Para sa mga admin ng ospital lamang. Nagbu-book ang mga pasyente sa',
    'patient app': 'app ng pasyente',
    ". Appointments desks, doctors' secretaries and doctors use the": '. Ginagamit ng mga appointments desk, mga sekretarya ng doktor at mga doktor ang',
    'appointments app': 'app ng mga appointment',
    'Sign in with your admin account': 'Mag-sign in gamit ang iyong admin account',
    'Sign in with your admin account.': 'Mag-sign in gamit ang iyong admin account.',
    'Your admin account': 'Ang iyong admin account',
    "The username and password the TrenovaHealth operator gave your hospital's admin.": 'Ang username at password na ibinigay ng operator ng TrenovaHealth sa admin ng inyong ospital.',
    'Username': 'Username',
    'Enter your username and password.': 'Ilagay ang iyong username at password.',
    'Choose your hospital and Sign in, or sign in with your admin account.': 'Piliin ang iyong ospital at pindutin ang Mag-sign in, o mag-sign in gamit ang iyong admin account.',
    'Enter the demo passcode, choose your hospital and Sign in, or sign in with your account.': 'Ilagay ang passcode ng demo, piliin ang iyong ospital at pindutin ang Mag-sign in, o mag-sign in gamit ang iyong account.',
    'Your temporary password must be replaced before you continue; only you should know your password.': 'Kailangang palitan ang iyong pansamantalang password bago ka magpatuloy; ikaw lamang ang dapat nakaaalam ng iyong password.',
    'TrenovaHealth MVP · Hospital admin app': 'TrenovaHealth MVP · App ng admin ng ospital',

    // ---- Fail closed: a session that is not a hospital admin's (unreachable since ADR-0004 D7, kept as a guard)
    'This app is for hospital admins only.': 'Para sa mga admin ng ospital lamang ang app na ito.',

    // ---- Screens
    'Admin screens': 'Mga screen ng admin',
    'Set-up': 'Setup',
    'Hospital': 'Ospital',
    'Services': 'Mga serbisyo',
    'Doctors': 'Mga doktor',
    'OPD clinics': 'Mga OPD clinic',
    'Booking settings': 'Mga setting ng booking',
    'Reports': 'Mga ulat',
    'Staff accounts': 'Mga account ng staff',   // TH-D8-L5 (DA-310): was in the shared table, which now holds the patient app's words only
    'Go to Hospital': 'Pumunta sa Ospital',
    'Go to Services': 'Pumunta sa Mga serbisyo',
    'Go to Doctors': 'Pumunta sa Mga doktor',
    'Go to OPD clinics': 'Pumunta sa Mga OPD clinic',
    'Go to Booking settings': 'Pumunta sa Mga setting ng booking',
    'Go to Staff accounts': 'Pumunta sa Mga account ng staff',
    'This screen could not be loaded.': 'Hindi ma-load ang screen na ito.',

    // ---- Set-up checklist
    'Set-up checklist': 'Checklist ng setup',
    "What your hospital still needs before patients can be served. This list checks your hospital's data each time you open it.":
      'Ang kailangan pa ng inyong ospital bago mapagsilbihan ang mga pasyente. Sinusuri ng listahang ito ang datos ng inyong ospital tuwing bubuksan mo ito.',
    'Ready: every required step is done. Patients can find your hospital and be served.': 'Handa na: tapos na ang bawat kailangang hakbang. Mahahanap ng mga pasyente ang inyong ospital at mapagsisilbihan sila.',
    'Listed now; not ready yet. Patients can already find your hospital. Finish the required steps below so that patients who find you can be served.':
      'Nakalista na; hindi pa handa. Mahahanap na ng mga pasyente ang inyong ospital. Tapusin ang mga kailangang hakbang sa ibaba para mapagsilbihan ang mga pasyenteng makahanap sa inyo.',
    'Not listed yet. Patients see your hospital once one doctor is active.': 'Hindi pa nakalista. Makikita ng mga pasyente ang inyong ospital kapag may isang aktibong doktor na.',
    'Done:': 'Tapos na:',
    'To do:': 'Gagawin:',
    'Required.': 'Kailangan.',
    'Optional.': 'Opsyonal.',
    'Your scheduling staff do this step. If you have none yet, create a staff account first.': 'Ang inyong scheduling staff ang gagawa ng hakbang na ito. Kung wala pa kayo, gumawa muna ng staff account.',
    'Hospital profile written (optional: shown on your hospital page)': 'Naisulat na ang profile ng ospital (opsyonal: ipinapakita sa page ng inyong ospital)',
    'Write a short description, the address or directions, a public contact number and visiting hours.': 'Magsulat ng maikling paglalarawan, ang address o direksiyon, isang pampublikong contact number at oras ng pagbisita.',
    'Services listed (optional: shown on your hospital page)': 'Nakalista na ang mga serbisyo (opsyonal: ipinapakita sa page ng inyong ospital)',
    'List what your hospital offers, such as a laboratory or X-ray, in your own words.': 'Ilista ang iniaalok ng inyong ospital, gaya ng laboratoryo o X-ray, sa sarili ninyong salita.',

    // ---- Hospital profile
    'Hospital profile': 'Profile ng ospital',
    "Shown to patients on your hospital's page, labelled \"Listed by the hospital, not verified\".": 'Ipinapakita sa mga pasyente sa page ng inyong ospital, may tatak na "Inilista ng ospital, hindi beripikado".',
    'Your hospital page': 'Ang page ng inyong ospital',
    'Name, city and kind are set by the TrenovaHealth operator:': 'Ang pangalan, lungsod at uri ay itinatakda ng operator ng TrenovaHealth:',
    'Private hospital': 'Pribadong ospital',
    'Government hospital': 'Ospital ng gobyerno',
    'Shown to patients as "Listed by the hospital, not verified". Do not state prices, fees or HMO coverage, promise availability or bookings, or claim rankings or verification: the server refuses them.':
      'Ipinapakita sa mga pasyente bilang "Inilista ng ospital, hindi beripikado". Huwag maglagay ng presyo, bayad o HMO coverage, mangako ng bakanteng oras o booking, o mag-angkin ng ranggo o beripikasyon: tinatanggihan ito ng server.',
    'Short description (up to 600 characters)': 'Maikling paglalarawan (hanggang 600 character)',
    'Address or directions (up to 300 characters)': 'Address o direksiyon (hanggang 300 character)',
    'Public contact number (digits, spaces and + ( ) - . /)': 'Pampublikong contact number (mga digit, espasyo at + ( ) - . /)',
    'Visiting hours (up to 200 characters)': 'Oras ng pagbisita (hanggang 200 character)',
    'Not written yet.': 'Hindi pa naisusulat.',
    'Save hospital profile': 'I-save ang profile ng ospital',
    'Saved. Patients see this on your hospital page now.': 'Na-save. Nakikita na ito ng mga pasyente sa page ng inyong ospital.',

    // ---- Services
    'What your hospital offers, in your own words. Shown to patients as listed by the hospital, not verified. Services are not booked here.':
      'Ang iniaalok ng inyong ospital, sa sarili ninyong salita. Ipinapakita sa mga pasyente bilang inilista ng ospital, hindi beripikado. Hindi dito bino-book ang mga serbisyo.',
    'Add a service': 'Magdagdag ng serbisyo',
    'Name (for example, Laboratory)': 'Pangalan (halimbawa, Laboratoryo)',
    'Short description': 'Maikling paglalarawan',
    'Where and hours (for example, Ground floor, Mon to Sat 07:00 to 15:00)': 'Saan at anong oras (halimbawa, Ground floor, Mon hanggang Sat 07:00 hanggang 15:00)',
    'How to avail (optional)': 'Paano makakakuha (opsyonal)',
    'Add service': 'Idagdag ang serbisyo',
    'Enter the service name.': 'Ilagay ang pangalan ng serbisyo.',
    'Your services': 'Ang inyong mga serbisyo',
    'No services listed yet.': 'Wala pang nakalistang serbisyo.',
    'Name': 'Pangalan',
    'Where and hours': 'Saan at anong oras',
    'How to avail': 'Paano makakakuha',
    'Saved. Patients see the change now.': 'Na-save. Nakikita na ng mga pasyente ang pagbabago.',
    'Remove': 'Alisin',
    'Keep it': 'Huwag alisin',
    'Yes, remove': 'Oo, alisin',

    // ---- Doctors
    "Your hospital's own doctor list. Doctors are listed by your hospital, not verified by TrenovaHealth. Remove deletes a doctor who has no history here; a doctor with history is kept, hidden from patients, and can be reactivated.":
      'Ang sariling listahan ng mga doktor ng inyong ospital. Inilista ng inyong ospital ang mga doktor; hindi ito beripikado ng TrenovaHealth. Binubura ng Alisin ang doktor na walang kasaysayan dito; ang doktor na may kasaysayan ay pinananatili, hindi ipinapakita sa mga pasyente, at maaaring i-activate muli.',  // NATIVE-REVIEW (TH-D8-L4c): kept history is "pinanatili / pinananatili" (kept, retained), not "itinago" (hidden)
    'Add a doctor': 'Magdagdag ng doktor',
    'Add doctor': 'Idagdag ang doktor',
    "Enter the doctor's name.": 'Ilagay ang pangalan ng doktor.',
    'Added. Patients can see this doctor now; scheduling staff can publish times.': 'Naidagdag na. Nakikita na ng mga pasyente ang doktor na ito; makapaglalathala na ng oras ang scheduling staff.',
    'Listed doctors': 'Mga nakalistang doktor',
    'No doctors listed yet.': 'Wala pang nakalistang doktor.',
    'Not taking bookings': 'Hindi tumatanggap ng booking',
    'No removed doctors.': 'Walang inalis na doktor.',
    'Listed · taking bookings': 'Nakalista · tumatanggap ng booking',
    'Removed · history kept, hidden from patients': 'Inalis · pinanatili ang kasaysayan, hindi ipinapakita sa mga pasyente',  // NATIVE-REVIEW (TH-D8-L4c): kept history is "pinanatili / pinananatili" (kept, retained), not "itinago" (hidden)
    'Not taking bookings · hidden from patients': 'Hindi tumatanggap ng booking · hindi ipinapakita sa mga pasyente',
    'Reactivate': 'I-activate muli',
    'Has active bookings: name, specialty and Remove are blocked until they end. The profile can still be edited.':
      'May aktibong booking: hindi mapapalitan ang pangalan at espesyalidad at hindi ito maaalis hangga\'t hindi natatapos ang mga ito. Mae-edit pa rin ang profile.',
    'Saved. The change shows everywhere now.': 'Na-save. Makikita na ang pagbabago saanman.',
    'Profile shown to patients': 'Profile na ipinapakita sa mga pasyente',
    'Profile (as written by your hospital; do not claim verification, licences or rankings)': 'Profile (ayon sa pagkakasulat ng inyong ospital; huwag mag-angkin ng beripikasyon, lisensiya o ranggo)',
    'Languages (comma-separated)': 'Mga wika (hiwalay sa kuwit)',
    'Clinic hours': 'Oras ng klinika',
    'Save profile': 'I-save ang profile',

    // ---- OPD clinics
    "Your hospital's OPD clinics, as patients see them. Your scheduling staff run each clinic's daily numbers on their OPD desk screen.":
      'Ang mga OPD clinic ng inyong ospital, ayon sa nakikita ng mga pasyente. Pinapatakbo ng inyong scheduling staff ang araw-araw na numero ng bawat clinic sa kanilang OPD desk screen.',
    'Your OPD clinics': 'Ang inyong mga OPD clinic',
    'Your hospital has no OPD clinics listed.': 'Walang nakalistang OPD clinic ang inyong ospital.',
    'No removed clinics.': 'Walang inalis na clinic.',
    'Days the clinic runs': 'Mga araw na bukas ang clinic',
    'Add an OPD clinic': 'Magdagdag ng OPD clinic',
    'Clinic name (for example, Cardiology OPD)': 'Pangalan ng clinic (halimbawa, Cardiology OPD)',
    'Numbers per day': 'Bilang ng numero bawat araw',
    'Numbers kept for walk-ins (not given out in the app)': 'Mga numerong nakalaan sa walk-in (hindi ibinibigay sa app)',
    'Numbers open at (Manila time, the day before)': 'Oras ng pagbubukas ng mga numero (oras sa Maynila, sa araw bago nito)',
    "What patients must bring (shown to patients with today's date)": 'Ang dapat dalhin ng mga pasyente (ipinapakita sa mga pasyente kasama ang petsa ngayon)',
    'Add clinic': 'Idagdag ang clinic',
    'Enter the clinic name.': 'Ilagay ang pangalan ng clinic.',

    // ---- Booking settings
    'Automatic (recommended)': 'Awtomatiko (inirerekomenda)',
    'Requests: staff confirm': 'Mga request: kinukumpirma ng staff',
    'How bookings are confirmed': 'Paano kinukumpirma ang mga booking',
    'Automatic: a patient who books a verified open time is confirmed at once. Requests: staff answer each one; an unanswered request is released after the window you set, or at the appointment time if sooner. A change applies to new bookings only.':
      'Awtomatiko: agad na kumpirmado ang pasyenteng nag-book ng beripikadong bakanteng oras. Mga request: sinasagot ng staff ang bawat isa; ang hindi nasagot na request ay pinakakawalan pagkalipas ng itinakda mong palugit, o sa oras ng appointment kung mas maaga. Sa mga bagong booking lamang naaangkop ang pagbabago.',
    'Mode': 'Paraan',
    'Hours to answer a request (1–72)': 'Oras para sagutin ang request (1–72)',
    'Save booking settings': 'I-save ang mga setting ng booking',
    'Saved. New bookings follow this setting.': 'Na-save. Susundin ng mga bagong booking ang setting na ito.',

    // ---- Staff accounts
    "Sign-in accounts for your hospital's staff. Patients' accounts are never shown here.": 'Mga sign-in account para sa staff ng inyong ospital. Hindi kailanman ipinapakita rito ang mga account ng pasyente.',
    'Appointments desk (all doctors and clinics)': 'Appointments desk (lahat ng doktor at clinic)',
    "Doctor's secretary (named doctors)": 'Sekretarya ng doktor (mga pinangalanang doktor)',
    "Doctor's secretary": 'Sekretarya ng doktor',   // the account type on a card (Antigravity #1 on #146)
    'Accounts': 'Mga account',
    'No staff accounts yet.': 'Wala pang staff account.',
    'No doctors on your list yet.': 'Wala pang doktor sa inyong listahan.',
    'Which doctor (for a doctor account)': 'Aling doktor (para sa account ng doktor)',
    'Doctors this secretary works for': 'Mga doktor na pinagtatrabahuhan ng sekretaryang ito',
    "An appointments desk works for every doctor and clinic of your hospital, and sees a patient's name on confirmed visits only, never their number. A doctor's secretary works for the doctors you name, and sees the patient's name and number for their bookings only. A doctor sees only their own patients.":
      'Nagtatrabaho ang appointments desk para sa bawat doktor at clinic ng inyong ospital, at nakikita lamang nito ang pangalan ng pasyente sa mga kumpirmadong pagbisita, hindi kailanman ang kanilang numero. Nagtatrabaho ang sekretarya ng doktor para sa mga doktor na pangangalanan mo, at nakikita nito ang pangalan at numero ng pasyente para sa kanilang mga booking lamang. Sariling mga pasyente lamang ang nakikita ng doktor.',
    'Add a staff account': 'Magdagdag ng staff account',
    'Give the username and temporary password to the person yourself, not by message. They must choose their own password at first sign-in.':
      'Ikaw mismo ang magbigay ng username at pansamantalang password sa tao, hindi sa pamamagitan ng mensahe. Kailangan nilang pumili ng sariling password sa unang pag-sign in.',
    'Account type': 'Uri ng account',
    'Username (letters, digits, . _ -)': 'Username (mga titik, digit, . _ -)',
    'Temporary password (10 or more characters)': 'Pansamantalang password (10 o higit pang character)',
    'Create account': 'Gumawa ng account',
    'Enter the full name and a username.': 'Ilagay ang buong pangalan at isang username.',
    'Add the doctor to your list first.': 'Idagdag muna ang doktor sa inyong listahan.',
    'Choose at least one doctor for this secretary.': 'Pumili ng kahit isang doktor para sa sekretaryang ito.',
    'Disabled · cannot sign in': 'Naka-disable · hindi makapag-sign in',
    'Active · has not set their own password yet': 'Aktibo · hindi pa nakapagtatakda ng sariling password',
    'Active': 'Aktibo',
    'not linked: this account sees no patients': 'hindi naka-link: walang pasyenteng nakikita ang account na ito',
    'Doctor list entry: not linked: this account sees no patients': 'Nasa listahan ng doktor: hindi naka-link: walang pasyenteng nakikita ang account na ito',
    'Works for: no doctors yet. They see no bookings until you assign one.': 'Nagtatrabaho para sa: wala pang doktor. Wala silang makikitang booking hangga\'t hindi ka nagtatalaga ng isa.',
    'Assign doctor': 'Magtalaga ng doktor',
    'Assign': 'Italaga',
    'OPD clinics: none.': 'Mga OPD clinic: wala.',
    'Assign OPD clinic': 'Magtalaga ng OPD clinic',
    'Assign clinic': 'Italaga ang clinic',
    'Enable': 'I-enable',
    'Disable': 'I-disable',
    'New temporary password': 'Bagong pansamantalang password',
    'Reset password': 'I-reset ang password',
    'Doctors this secretary will work for': 'Mga doktor na pagtatrabahuhan ng sekretaryang ito',
    "Change to a doctor's secretary": 'Gawing sekretarya ng doktor',
    "They will work for the doctors you name only, and see the name and number of those doctors' patients for their bookings.":
      'Para lamang sa mga doktor na pangangalanan mo sila magtatrabaho, at makikita nila ang pangalan at numero ng mga pasyente ng mga doktor na iyon para sa kanilang mga booking.',
    'Choose at least one doctor.': 'Pumili ng kahit isang doktor.',
    'Change to an appointments desk': 'Gawing appointments desk',
    "They will work for every doctor and clinic of your hospital, see a patient's name on confirmed visits only, and never a contact number. Their named doctors and clinics are removed.":
      'Magtatrabaho sila para sa bawat doktor at clinic ng inyong ospital, makikita lamang nila ang pangalan ng pasyente sa mga kumpirmadong pagbisita, at hindi kailanman ang contact number. Aalisin ang kanilang mga pinangalanang doktor at clinic.',

    // ---- Reports and the staff audit
    "Your hospital's own numbers. Counts only: no patient is ever named or linked.": 'Ang sariling mga bilang ng inyong ospital. Bilang lamang: walang pasyenteng pinangangalanan o iniuugnay.',
    'Choose the days': 'Piliin ang mga araw',
    'Up to 92 days, in Manila time. Counts only: no patient is named. If any count in a block is from 1 to 4, the whole block shows as "Hidden".':
      'Hanggang 92 araw, sa oras ng Maynila. Bilang lamang: walang pasyenteng pinangangalanan. Kung may bilang sa isang bloke na mula 1 hanggang 4, "Nakatago" ang buong bloke.',
    'From': 'Mula',
    'To': 'Hanggang',
    'Show report': 'Ipakita ang ulat',
    'Loading report…': 'Nilo-load ang ulat…',
    'The report could not be loaded.': 'Hindi ma-load ang ulat.',
    'The staff audit could not be loaded.': 'Hindi ma-load ang audit ng staff.',
    'Booked times': 'Mga na-book na oras',
    'Measure': 'Sukatan',
    'Value': 'Halaga',
    'Times published': 'Mga inilathalang oras',
    'Utilisation (confirmed of published)': 'Paggamit (kumpirmado sa inilathala)',
    'Median time to answer a request': 'Median na oras ng pagsagot sa request',
    'Not shown (fewer than 5 answers)': 'Hindi ipinapakita (kulang sa 5 sagot)',
    'Not shown (would reveal a small count)': 'Hindi ipinapakita (maglalantad ng maliit na bilang)',
    'Bookings by outcome': 'Mga booking ayon sa kinalabasan',
    'Outcome': 'Kinalabasan',
    'Bookings': 'Mga booking',
    'Waiting for checkout or an answer': 'Naghihintay ng checkout o sagot',
    'Cancelled by the patient': 'Kinansela ng pasyente',
    'Cancelled or declined by the hospital': 'Kinansela o tinanggihan ng ospital',
    'Checkout expired': 'Nag-expire ang checkout',
    'Request not answered in time': 'Hindi nasagot ang request sa takdang oras',
    'Moved to another time': 'Inilipat sa ibang oras',
    'Attendance of confirmed bookings': 'Pagdalo sa mga kumpirmadong booking',
    'Attendance': 'Pagdalo',
    'Arrived': 'Dumating',
    'No-show': 'Hindi sumipot',
    'Not recorded': 'Hindi naitala',
    'Visit still to come': 'Darating pa ang pagbisita',
    'No-show rate': 'Bahagdan ng hindi sumipot',
    'OPD queue numbers': 'Mga numero sa OPD queue',
    'Count': 'Bilang',
    'Numbers issued': 'Mga numerong ibinigay',
    'Numbers taken in the app': 'Mga numerong kinuha sa app',
    'Walk-in numbers from the desk': 'Mga walk-in na numero mula sa desk',
    'Served': 'Napagsilbihan',
    'Still waiting or called': 'Naghihintay pa o tinawag na',
    'Days closed by staff': 'Mga araw na isinara ng staff',
    'Days full for the app': 'Mga araw na puno para sa app',
    'Walk-in share of numbers': 'Bahagi ng walk-in sa mga numero',
    'By doctor (counts only)': 'Ayon sa doktor (bilang lamang)',
    'By OPD clinic (counts only)': 'Ayon sa OPD clinic (bilang lamang)',
    'Clinic': 'Clinic',
    'Issued': 'Ibinigay',
    'App': 'App',
    'Walk-in': 'Walk-in',
    'Still open': 'Bukas pa',
    'Closed days': 'Mga saradong araw',
    'Full days': 'Mga punong araw',
    'Hidden': 'Nakatago',
    'Download this table (CSV)': 'I-download ang talahanayang ito (CSV)',
    "Who looked at patients' names": 'Sino ang tumingin sa mga pangalan ng pasyente',
    'Your own staff, secretaries, doctors and admins only. It shows how many times each person opened a list with names, never which patient.':
      'Ang sarili ninyong staff, sekretarya, doktor at admin lamang. Ipinapakita nito kung ilang beses nagbukas ang bawat tao ng listahang may pangalan, hindi kailanman kung aling pasyente.',
    'Name views': 'Mga pagtingin sa pangalan',
    'Staff member': 'Kawani',
    'Role': 'Tungkulin',
    'What they opened': 'Ang binuksan nila',
    'Times': 'Ilang beses',
    'Last time (Manila)': 'Huling beses (Maynila)',
    // The server's audit words (app/main.py NAME_VIEW_ACTIONS), as the screen shows them (QA-9: no contract section number).
    'Booking list with patient names (desk)': 'Listahan ng booking na may pangalan ng pasyente (desk)',
    'Booking with name and number (secretary)': 'Booking na may pangalan at numero (sekretarya)',
    "Own patient's booking with name and number (doctor)": 'Booking ng sariling pasyente na may pangalan at numero (doktor)',
    'Nobody opened a list with patient names in this range.': 'Walang nagbukas ng listahang may pangalan ng pasyente sa saklaw na ito.',
    'Account activity': 'Aktibidad ng account',
    'When (Manila)': 'Kailan (Maynila)',
    'What': 'Ano',
    'Account': 'Account',
    'No account activity in this range.': 'Walang aktibidad ng account sa saklaw na ito.',
    'Only the newest 500 entries are shown. Choose a shorter range to see the rest.': 'Ang pinakabagong 500 entry lamang ang ipinapakita. Pumili ng mas maikling saklaw para makita ang iba.',
  };
  for (const [k, v] of Object.entries(ROWS)) if (!(k in api.FIL)) api.FIL[k] = v;

  // Sentences with a changing part. A group that holds data (a name, a date, a server message) is copied unchanged.
  // Markers (Antigravity #3 on #146, for the native-speaker review): a group that is always a person takes si / ni / kay;
  // a group that may be a service, clinic or doctor (Remove, Yes remove, Reactivate) takes ang; a list takes para sa.
  const t = s => (api.FIL[s] != null ? api.FIL[s] : s);
  const MONTHS = '(\\d\\d [A-Z][a-z]{2} \\d{4})';
  // The server's reasons for keeping a row (app/main.py KEEP_REASONS, contract §22.4). A reason not listed stays in English.
  const KEEP_REASONS = {
    "patients' bookings, visits, waitlist entries or saved doctors refer to it": 'may tumutukoy ditong booking, pagbisita, waitlist o naka-save na doktor ng mga pasyente',
    'a doctor account is linked to it': 'may naka-link na account ng doktor dito',
    'a secretary is assigned to it': 'may sekretaryang nakatalaga dito',
    'OPD numbers were issued for it': 'may mga OPD number na naibigay para dito',
    'other records refer to it': 'may ibang record na tumutukoy dito',
  };
  const PATTERNS = [
    [/^Not done: This doctor has active bookings\. They must end, or be cancelled by the appointments desk, first\.$/,
      'Hindi nagawa: May aktibong booking ang doktor na ito. Kailangan munang matapos ang mga ito, o kanselahin ng appointments desk.'],
    [/^Not done: (.+)$/, 'Hindi nagawa: $1'],
    [/^Signed out\. (.+)$/, (m, rest) => 'Na-sign out ka na. ' + t(rest)],
    // QA-6 (TH-D8-L4c): the Remove answer names the item once, then the rest of the server's words (app/admin/admin.js
    // removedText). The server's known sentences and reasons (contract §22.4) are given whole; other words stay as sent.
    [/^Deleted (.+)\. Nothing refers to it\.$/, 'Binura ang $1. Walang tumutukoy dito.'],
    [/^Kept, with its history: (.+)\. Hidden from patients, because (.+)\. You can reactivate it\.$/,
      (m, what, why) => 'Pinanatili, kasama ang kasaysayan nito: ' + what + '. Hindi ipinapakita sa mga pasyente, dahil ' +
        why.split('; ').map(r => KEEP_REASONS[r] || r).join('; ') + '. Maaari mo itong i-activate muli.'],   // NATIVE-REVIEW
    [/^Deleted (.+?)\. (.+)$/, 'Binura ang $1. $2'],
    [/^Kept, with its history: (.+?)\. (.+)$/, 'Pinanatili, kasama ang kasaysayan nito: $1. $2'],   // NATIVE-REVIEW
    [/^Remove (.+)\? If nothing refers to it, it is deleted\. If it has history here, it is kept with its history, hidden from patients, and can be reactivated\.$/,
      'Alisin ang $1? Kung walang tumutukoy dito, buburahin ito. Kung may kasaysayan ito rito, pananatilihin ito kasama ang kasaysayan nito, hindi ipapakita sa mga pasyente, at maaaring i-activate muli.'],  // NATIVE-REVIEW (TH-D8-L4c): kept history is "pinanatili / pinananatili" (kept, retained), not "itinago" (hidden)
    [/^Yes, remove (.+)$/, 'Oo, alisin ang $1'],
    [/^Remove (.+) from (.+)$/, 'Alisin ang $1 mula kay $2'],
    [/^Remove (.+)$/, 'Alisin ang $1'],
    [new RegExp('^Last saved ' + MONTHS + '\\.$'), 'Huling na-save noong $1.'],
    [new RegExp('^Not bookable · listed by your hospital, not verified · updated ' + MONTHS + '$'), 'Hindi bino-book · inilista ng inyong ospital, hindi beripikado · in-update noong $1'],
    [/^Added (.+)\. Patients see it on your hospital page now\.$/, 'Naidagdag ang $1. Nakikita na ito ng mga pasyente sa page ng inyong ospital.'],
    [/^Added (.+)\. Your scheduling staff run its numbers on their OPD desk screen\.$/, 'Naidagdag ang $1. Pinapatakbo ng inyong scheduling staff ang mga numero nito sa kanilang OPD desk screen.'],
    [/^Name of (.+)$/, 'Pangalan ng $1'],
    [/^Description of (.+)$/, 'Paglalarawan ng $1'],
    [/^Where and hours of (.+)$/, 'Saan at anong oras ang $1'],
    [/^How to avail (.+)$/, 'Paano makakakuha ng $1'],
    [/^Save changes to (.+)$/, 'I-save ang mga pagbabago sa $1'],
    [/^Name for (.+)$/, 'Pangalan para kay $1'],
    [/^Specialty for (.+)$/, 'Espesyalidad para kay $1'],
    [/^Profile for (.+)$/, 'Profile para kay $1'],
    [/^Languages for (.+)$/, 'Mga wika para kay $1'],
    [/^Clinic hours for (.+)$/, 'Oras ng klinika para kay $1'],
    [/^Save profile of (.+)$/, 'I-save ang profile ni $1'],
    [/^Profile saved\. Patients see it on (.+)'s profile now\.$/, 'Na-save ang profile. Nakikita na ito ng mga pasyente sa profile ni $1.'],
    [/^Reactivate (.+)$/, 'I-activate muli ang $1'],
    [/^Removed \(history kept\): (\d+)$/, 'Inalis (pinanatili ang kasaysayan): $1'],  // NATIVE-REVIEW (TH-D8-L4c): kept history is "pinanatili / pinananatili" (kept, retained), not "itinago" (hidden)
    [new RegExp('^(\\d+) published times? · updated ' + MONTHS + '$'), '$1 inilathalang oras · in-update noong $2'],
    [/^(.+) is listed again\. Staff must verify each published time before patients can hold it\.$/, 'Nakalista na muli si $1. Kailangang i-verify ng staff ang bawat inilathalang oras bago ito ma-hold ng mga pasyente.'],
    [/^(.+) is listed again\.$/, 'Nakalista na muli ang $1.'],
    [/^((?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:, )?)+) · (\d+) numbers? a day, (\d+) kept for walk-ins · numbers open at (\d\d:\d\d) the day before$/,
      '$1 · $2 numero bawat araw, $3 nakalaan sa walk-in · bubukas ang mga numero nang $4 sa araw bago nito'],
    [/^Clinic runs on (Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/, 'Bukas ang clinic tuwing $1'],
    [/^Created (.+) \((.+)\)\. They must set their own password at first sign-in\.$/, 'Nagawa ang account ni $1 ($2). Kailangan nilang magtakda ng sariling password sa unang pag-sign in.'],
    [/^(Doctor|Appointments desk \(all doctors and clinics\)|Doctor's secretary) · Username: (.+)$/, (m, type, login) => t(type === 'Doctor' ? 'Doktor' : type) + ' · Username: ' + login],
    [/^Doctor list entry: (.+)$/, 'Nasa listahan ng doktor: $1'],
    [/^Works for: (.+)$/, 'Nagtatrabaho para sa: $1'],   // "para sa": one doctor or many (Antigravity #3 on #146)
    [/^(.+) no longer works for (.+)\.$/, 'Hindi na nagtatrabaho si $1 para kay $2.'],
    [/^Doctor to assign to (.+)$/, 'Doktor na itatalaga kay $1'],
    [/^Assign to (.+)$/, 'Italaga kay $1'],
    [/^(.+) now works for the selected doctor\.$/, 'Nagtatrabaho na si $1 para sa napiling doktor.'],
    [/^OPD clinics: (.+)$/, 'Mga OPD clinic: $1'],
    [/^(.+) no longer runs (.+)\.$/, 'Hindi na pinapatakbo ni $1 ang $2.'],
    [/^Clinic to assign to (.+)$/, 'Clinic na itatalaga kay $1'],
    [/^Assign clinic to (.+)$/, 'Italaga ang clinic kay $1'],
    [/^(.+) now runs the selected clinic\.$/, 'Pinapatakbo na ni $1 ang napiling clinic.'],
    [/^New temporary password for (.+)$/, 'Bagong pansamantalang password para kay $1'],
    [/^Enable (.+)$/, 'I-enable si $1'],
    [/^Disable (.+)$/, 'I-disable si $1'],
    [/^Reset password for (.+)$/, 'I-reset ang password ni $1'],
    [/^(.+) can sign in again\.$/, 'Makapag-sign in na muli si $1.'],
    [/^(.+) is signed out everywhere and cannot sign in\.$/, 'Na-sign out si $1 saanman at hindi siya makapag-sign in.'],
    [/^(.+) is signed out and must set a new password at next sign-in\.$/, 'Na-sign out si $1 at kailangan niyang magtakda ng bagong password sa susunod na pag-sign in.'],
    [/^Change to a doctor's secretary: (.+)$/, 'Gawing sekretarya ng doktor: $1'],
    [/^Change to an appointments desk: (.+)$/, 'Gawing appointments desk: $1'],
    [/^(.+) is now a doctor's secretary for the doctors you chose\.$/, 'Sekretarya na ng doktor si $1 para sa mga doktor na pinili mo.'],
    [/^(.+) is now an appointments desk for the whole hospital\.$/, 'Appointments desk na si $1 para sa buong ospital.'],
    [/^Report for (\d{4}-\d\d-\d\d) to (\d{4}-\d\d-\d\d) \((\d+) days?, Manila time\)$/, 'Ulat para sa $1 hanggang $2 ($3 araw, oras sa Maynila)'],
    [/^(\d+) minutes?$/, '$1 minuto'],
  ];
  for (const p of PATTERNS) api.PATTERNS.push(p);
  // Apply the visitor's choice again, now that the admin rows are in the table (English: nothing changes).
  if (api.setLang && api.lang === 'fil') api.setLang('fil', false);
})(typeof window !== 'undefined' ? window : globalThis);
