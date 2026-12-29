/* ---- §21 Language (G4): the hospital screens' rows of the Filipino table (ADR-0004 D7, TH-D8-L5, DA-310) ----
   DRAFT TRANSLATION. Machine-assisted and NOT reviewed by a native speaker, like app/i18n_fil.js; the native-speaker
   review is an owner gate before any real pilot (contract §21). Do not describe this text as reviewed.

   How it works: app/i18n_fil.js holds the DOM layer and the patient app's table, and nothing else, so the patient app
   carries no hospital wording (tests/test_patient_bundle.py). The hospital pages (the temporary hospital portal and the
   "For hospitals" page) load that file, then this one, which ADDS these rows to the same table and applies the visitor's
   choice again. A row never replaces an entry already there. Nothing here makes a network request. */
(function (g) {
  'use strict';
  const api = g.TH_I18N;
  if (!api) return;   // the shared table did not load: the page stays in English
  const ROWS = {
    // ---- The "For hospitals" page (ADR-0004 D7, DA-314)
    'TrenovaHealth · For hospitals': 'TrenovaHealth · Para sa mga ospital',
    'Which hospital app do you use?': 'Aling app ng ospital ang ginagamit mo?',
    'Hospital accounts are created by each hospital. There is no public sign-up.': 'Ang bawat ospital ang gumagawa ng mga account ng ospital. Walang pampublikong pag-sign up.',
    'Appointments app': 'App ng mga appointment',
    "For appointments desks, doctors' secretaries and doctors: appointment times, bookings, your patients and the OPD desk.":
      'Para sa mga appointments desk, sekretarya ng doktor at mga doktor: mga oras ng appointment, mga booking, ang inyong mga pasyente at ang OPD desk.',
    'Hospital admin app': 'App ng admin ng ospital',
    "For hospital admins: your hospital's page and services, its doctors and staff accounts, and reports.":
      'Para sa mga admin ng ospital: ang page at mga serbisyo ng inyong ospital, ang mga doktor at staff account nito, at mga ulat.',
    'Hospital portal': 'Hospital portal',
    'Choose a hospital account and Sign in.': 'Pumili ng account ng ospital at mag-sign in.',
    'The older combined hospital screens, until they are removed. Doctors now use the appointments app.':
      'Ang mas lumang pinagsamang mga screen ng ospital, hanggang alisin ang mga ito. Ang mga doktor ay gumagamit na ng app ng mga appointment.',
    'Each app has its own sign-in. Signing in to a hospital app does not sign anyone out of the patient app on this device.':
      'May sariling sign-in ang bawat app. Ang pag-sign in sa isang app ng ospital ay hindi nagsa-sign out ng sinuman sa app ng pasyente sa device na ito.',
    '← Back to the patient app': '← Bumalik sa app ng pasyente',

    // ---- The temporary hospital portal (app/index.html), moved from app/i18n_fil.js
    'Hospital portal: your doctors, profiles and appointment times': 'Hospital portal: ang inyong mga doktor, profile at oras ng appointment',
    'Bookings': 'Mga booking',
    'My bookings': 'Aking mga booking',
    'Portal home': 'Simula ng portal',
    "Hospital admins keep the doctor list and profiles. Scheduling staff or a doctor's secretary publish times and confirm holds.":
      'Ang mga hospital admin ang nag-aalaga ng listahan at profile ng mga doktor. Ang scheduling staff o ang sekretarya ng doktor ang naglalathala ng oras at nagkukumpirma ng mga hold.',
    'Go to the hospital portal': 'Pumunta sa hospital portal',
    'Staff confirm bookings without seeing who the patient is; admins see no bookings.':
      'Kinukumpirma ng staff ang mga booking nang hindi nakikita kung sino ang pasyente; walang booking na nakikita ang mga admin.',
    'TrenovaHealth for hospitals': 'TrenovaHealth para sa mga ospital',
    'Your listing,': 'Ang inyong listing,',
    'kept by your team.': 'inaalagaan ng inyong team.',
    "Patients see only what your hospital publishes here. Hospital admins keep the doctor list and profiles. Scheduling staff, or a doctor's secretary, publish appointment times and confirm patients' holds, without seeing what a patient is being seen for.":
      'Ang inilalathala lamang ng inyong ospital dito ang nakikita ng mga pasyente. Ang mga hospital admin ang nag-aalaga ng listahan at profile ng mga doktor. Ang scheduling staff, o ang sekretarya ng doktor, ang naglalathala ng oras ng appointment at nagkukumpirma ng hold ng mga pasyente, nang hindi nakikita kung para saan nagpapatingin ang pasyente.',
    'Sign in as scheduling staff': 'Mag-sign in bilang scheduling staff',
    'Sign in as hospital admin': 'Mag-sign in bilang hospital admin',
    'Hospital accounts are created by each hospital. There is no public sign-up. This preview uses sample accounts for Demo North Medical Center.':
      'Ang bawat ospital ang gumagawa ng sarili nitong mga account. Walang pampublikong sign-up. Gumagamit ang preview na ito ng mga sample na account para sa Demo North Medical Center.',
    '← Back to the patient site': '← Bumalik sa site para sa pasyente',
    "Scheduling staff or doctor's secretary": 'Scheduling staff o sekretarya ng doktor',
    "Publish and verify appointment times, confirm holds and run reminders. You see the patient's name, the doctor and the time, never what the patient is being seen for.":
      'Maglathala at mag-verify ng oras ng appointment, magkumpirma ng mga hold at magpatakbo ng mga paalala. Ang pangalan ng pasyente, ang doktor at ang oras ang nakikita mo, hindi kailanman kung ano ang ipinatitingin ng pasyente.',
    "Holds and appointments at your hospital. On confirmed visits you see the patient's name, the doctor and the day and time, to check the patient in; never what the patient is being seen for. Each list that shows names is logged.":
      'Mga hold at appointment sa iyong ospital. Sa mga kumpirmadong pagbisita, nakikita mo ang pangalan ng pasyente, ang doktor, at ang araw at oras, para ma-check in ang pasyente; hindi kailanman kung ano ang ipinatitingin ng pasyente. Nakatala ang bawat listahang may pangalan.',
    'Listed now; not ready yet. Patients can already find your hospital. Finish the required steps below so that patients who find you can be served.':
      'Nakalista na; hindi pa handa. Makikita na ng mga pasyente ang inyong ospital. Tapusin ang mga kinakailangang hakbang sa ibaba para mapagsilbihan ang mga pasyenteng makakahanap sa inyo.',
    "Your doctors' bookings": 'Mga booking ng iyong mga doktor',
    "Bookings with the doctors you work for, newest first. On requested and confirmed visits you see the patient's name and number, the doctor and the time; never what the patient is being seen for. Each view is logged.":
      'Mga booking sa mga doktor na pinagtatrabahuhan mo, pinakabago muna. Sa mga hiniling at kumpirmadong pagbisita, nakikita mo ang pangalan at numero ng pasyente, ang doktor at ang oras; hindi kailanman kung ano ang ipinatitingin ng pasyente. Nakatala ang bawat pagtingin.',
    'Hospital admin': 'Hospital admin',
    'Add doctors, keep their profiles, languages and clinic hours current, and take a doctor off the listing. Admins have no access to bookings.':
      'Magdagdag ng doktor, panatilihing napapanahon ang kanilang profile, wika at oras ng klinika, at alisin ang doktor sa listing. Walang access sa mga booking ang mga admin.',
    'Hospital account': 'Account ng ospital',
    'Hospital accounts': 'Mga account ng ospital',
    'Sign in with your staff account': 'Mag-sign in gamit ang iyong staff account',
    'Your mobile number (patients) or the username your hospital gave you (staff).': 'Ang iyong mobile number (pasyente) o ang username na ibinigay ng iyong ospital (staff).',
    'Mobile number or username': 'Mobile number o username',
    'Your published times': 'Ang iyong mga nailathalang oras',
    "Times your hospital has published for you, today and later. The hospital's scheduling staff change them.":
      'Mga oras na inilathala ng iyong ospital para sa iyo, ngayon at sa mga susunod na araw. Ang scheduling staff ng ospital ang nagpapalit ng mga ito.',
    'Doctor roster': 'Roster ng mga doktor',
    "Your hospital's own listing. Doctors are": 'Ang sariling listing ng inyong ospital. Ang mga doktor ay',
    'listed by your hospital, not verified': 'inilista ng inyong ospital, hindi beripikado',
    'by TrenovaHealth. Deactivate a doctor here to hide them from patients and keep their history. To remove a doctor, or edit your hospital page and services, use the':
      'ng TrenovaHealth. I-deactivate dito ang doktor para maitago sila sa mga pasyente at mapanatili ang kanilang kasaysayan. Para mag-alis ng doktor, o mag-edit ng page at mga serbisyo ng inyong ospital, gamitin ang',
    'hospital admin app': 'app ng admin ng ospital',
    "Appointments desks, doctors' secretaries and doctors now have their own":
      'May sarili nang app ang mga appointments desk, ang mga sekretarya ng doktor at ang mga doktor:',
    'appointments app': 'app ng mga appointment',
    '. These screens stay here for now.': '. Nananatili muna rito ang mga screen na ito.',
    'The hospital apps:': 'Ang mga app ng ospital:',
    "(appointments desks, doctors' secretaries and doctors) ·":
      '(mga appointments desk, sekretarya ng doktor at mga doktor) ·',
    'Staff accounts': 'Mga account ng staff',
    "Sign-in accounts for your hospital's scheduling staff and doctors' secretaries. Patients' accounts are never shown here.":
      'Mga sign-in account para sa scheduling staff ng inyong ospital at mga sekretarya ng doktor. Hindi kailanman ipinapakita rito ang mga account ng pasyente.',
    'Reports': 'Mga ulat',
    "Your hospital's own numbers, for planning and for reporting to others. Counts only: no patient is ever named or linked.":
      'Mga sariling bilang ng inyong ospital, para sa pagpaplano at pag-uulat sa iba. Bilang lamang: walang pasyenteng pinapangalanan o iniuugnay.',
    'Schedule': 'Iskedyul',
    "Publish or edit your hospital's appointment times, or generate them from a weekly template. A time with an active booking cannot be changed or withdrawn. Verify a time to confirm it is still correct; times not verified for 24 hours show as needing confirmation.":
      'Maglathala o mag-edit ng oras ng appointment ng inyong ospital, o gawin ang mga ito mula sa lingguhang template. Hindi mapapalitan o maaalis ang oras na may aktibong booking. I-verify ang oras para kumpirmahing tama pa ito; ang mga oras na hindi na-verify sa loob ng 24 oras ay lalabas na kailangang kumpirmahin.',
    'Confirm': 'Kumpirmahin',
    'Decline': 'Tanggihan',
  };
  for (const [k, v] of Object.entries(ROWS)) if (!(k in api.FIL)) api.FIL[k] = v;
  // Apply the visitor's choice again, now that these rows are in the table (English: nothing changes).
  if (api.setLang && api.lang === 'fil') api.setLang('fil', false);
})(typeof window !== 'undefined' ? window : globalThis);
