/* ---- §21 Language (G4): the Filipino interface ----
   DRAFT TRANSLATION. Machine-assisted and NOT reviewed by a native speaker. A native-speaker review is an owner gate
   before any real pilot (contract §21). Do not describe this text as reviewed.

   How it works: English in app/index.html stays the source of truth. This file holds one table (English -> Filipino)
   and a short list of patterns for sentences with a changing part (a name, a time, a count). With Filipino chosen, the
   page's interface text is swapped at the DOM layer, and a MutationObserver swaps new text as the app draws it.
   - Data is never translated: names, hospital, clinic and city names, specialties, bios, requirements, server messages.
     Anything inside [data-no-translate] is skipped, and pattern groups that hold data are copied unchanged.
   - Emergency, privacy, consent and account-deletion text is translated in full, never shortened.
   - Nothing here makes a network request. The choice is kept in localStorage ('th-lang') on this device only. */
(function (g) {
  'use strict';
  const FIL = {
    // ---- Page title, header and the language control
    'TrenovaHealth · Book hospital appointments': 'TrenovaHealth · Mag-book ng appointment sa ospital',
    'Find participating hospitals, doctors and open appointment times': 'Hanapin ang mga kalahok na ospital, doktor at bakanteng oras ng appointment',
    'Hospital portal: your doctors, profiles and appointment times': 'Hospital portal: ang inyong mga doktor, profile at oras ng appointment',
    'Main': 'Pangunahin',
    'Find care': 'Maghanap',
    'Bookings': 'Mga booking',
    'My bookings': 'Aking mga booking',
    'About TrenovaHealth': 'Tungkol sa TrenovaHealth',
    'Portal home': 'Simula ng portal',
    'Switch to dark mode': 'Lumipat sa dark mode',
    'Switch to light mode': 'Lumipat sa light mode',
    'Language': 'Wika',
    'Draft translation; tell us if something is unclear.': 'Draft na salin pa lamang ito; sabihin sa amin kung may hindi malinaw.',

    // ---- Emergency panel (SERVICE_PROTOCOLS.md §3.1): translated in full, never shortened
    'Emergency': 'Emerhensiya',
    'In an emergency, call now': 'Kung may emerhensiya, tumawag ngayon',
    'National emergency hotline': 'Pambansang emergency hotline',
    'Call': 'Tumawag',
    'Police, fire and medical emergencies, nationwide.': 'Para sa pulis, sunog at medikal na emerhensiya, sa buong bansa.',
    'Ambulance and emergency help. Ask about any fee when you call.': 'Ambulansiya at tulong sa emerhensiya. Itanong kung may bayad kapag tumawag ka.',
    "TrenovaHealth does not send ambulances and cannot receive emergency calls or messages. Nothing on this panel is sent anywhere. Your city's rescue hotline will be listed here only after it has been checked against the city's own published number.":
      'Hindi nagpapadala ng ambulansiya ang TrenovaHealth at hindi ito makatatanggap ng tawag o mensahe para sa emerhensiya. Walang ipinapadala kahit saan mula sa panel na ito. Ililista lamang dito ang rescue hotline ng inyong lungsod kapag nasuri na ito laban sa numerong mismong inilathala ng lungsod.',
    'Sources: DILG Unified 911; Philippine Red Cross. Listed 25 Dec 2026, to be re-checked by a person before any real launch.':
      'Mga pinagmulan: DILG Unified 911; Philippine Red Cross. Inilista noong 25 Disyembre 2026; susuriin muli ng isang tao bago ang anumang tunay na paglulunsad.',

    // ---- Front page (patient door)
    'Hospital appointments, made simple': 'Madaling pag-book ng appointment sa ospital',
    'See open times. Hold one.': 'Tingnan ang mga bakanteng oras. Mag-hold ng isa.',
    'The hospital confirms.': 'Ang ospital ang magkukumpirma.',
    "TrenovaHealth shows participating hospitals, their doctors and the times they have published. Hold a time in a few taps; the hospital's scheduling staff confirm it, and you follow every booking in one place.":
      'Ipinapakita ng TrenovaHealth ang mga kalahok na ospital, ang kanilang mga doktor at ang mga oras na inilathala nila. Mag-hold ng oras sa ilang pindot; kukumpirmahin ito ng scheduling staff ng ospital, at masusubaybayan mo ang bawat booking sa iisang lugar.',
    'Book an appointment': 'Mag-book ng appointment',
    'How it works': 'Paano ito gumagana',
    'Times published by the hospital': 'Mga oras na inilathala ng ospital',
    'Confirmed by hospital staff': 'Kinukumpirma ng staff ng ospital',
    'No paid rankings': 'Walang bayad na ranggo',
    'Preview of the patient view, with sample data': 'Silip sa makikita ng pasyente, gamit ang sample na datos',
    'Confirmed': 'Kumpirmado',
    'Date': 'Petsa',
    'Tomorrow': 'Bukas',
    'Time': 'Oras',
    'Fee': 'Bayad',
    'Open times · Pediatrics': 'Mga bakanteng oras · Pediatrics',
    'Find care by specialty': 'Maghanap ayon sa espesyalidad',
    'Choose a specialty to see the hospitals and doctors that list it, with their open times and fees.':
      'Pumili ng espesyalidad para makita ang mga ospital at doktor na naglilista nito, kasama ang kanilang mga bakanteng oras at bayad.',
    'Heart and blood vessels': 'Puso at mga daluyan ng dugo',
    'View doctors →': 'Tingnan ang mga doktor →',
    'Babies, children and teens': 'Mga sanggol, bata at tinedyer',
    'Adult check-ups and illness': 'Check-up at sakit ng mga nasa hustong gulang',
    'All hospitals': 'Lahat ng ospital',
    'Browse every listing': 'Tingnan ang bawat listing',
    'Browse →': 'Tingnan →',
    'Three steps, with the hospital in control of its own schedule.': 'Tatlong hakbang, at ang ospital ang may hawak ng sarili nitong iskedyul.',
    'Find a doctor': 'Maghanap ng doktor',
    // ---- TH-D8-L2: the patient app (views, the hospital page, patient-only sign-in)
    'My appointments': 'Aking mga appointment',
    'The mobile number and password of your patient account.': 'Ang mobile number at password ng iyong account bilang pasyente.',
    'Choose a view': 'Pumili ng view',
    'Doctors and appointments': 'Mga doktor at appointment',
    'Hospital page': 'Pahina ng ospital',
    'Listed by the hospital, not verified. TrenovaHealth does not check what a hospital writes here.':
      'Inilista ng ospital, hindi beripikado. Hindi sinusuri ng TrenovaHealth ang isinusulat ng ospital dito.',
    'This is the patient app. Hospital accounts sign in through "For hospitals" at the foot of this page.':
      'Ito ang app para sa mga pasyente. Ang mga account ng ospital ay nagsa-sign in sa "Para sa mga ospital" sa ibaba ng pahinang ito.',
    'Loading the hospital page…': 'Nilo-load ang pahina ng ospital…',
    'This hospital page could not be loaded.': 'Hindi ma-load ang pahina ng ospital na ito.',
    'Address or directions': 'Address o direksiyon',
    'Contact number': 'Numero ng contact',
    'Visiting hours': 'Oras ng pagbisita',
    'The hospital has not written a description yet.': 'Wala pang isinusulat na paglalarawan ang ospital.',
    'The hospital has not listed any services yet.': 'Wala pang nakalistang serbisyo ang ospital.',
    'Ask the hospital about this service. It cannot be booked in this app.': 'Magtanong sa ospital tungkol sa serbisyong ito. Hindi ito mabu-book sa app na ito.',
    'Close hospital page': 'Isara ang pahina ng ospital',
    'Services': 'Mga serbisyo',
    'The hospital has not updated this page yet.': 'Hindi pa ina-update ng ospital ang pahinang ito.',
    'Listed by the hospital, not verified': 'Inilista ng ospital, hindi beripikado',
    'Search by specialty or city. Hospitals list their own doctors, fees and times; TrenovaHealth does not rate or rank them.':
      'Maghanap ayon sa espesyalidad o lungsod. Ang mga ospital ang naglilista ng sarili nilang mga doktor, bayad at oras; hindi sila nire-rate o niraranggo ng TrenovaHealth.',
    'Hold a time': 'Mag-hold ng oras',
    'Holding reserves the time for a short while. It is not yet an appointment, and you can cancel it.':
      'Ang pag-hold ay naglalaan ng oras sa maikling sandali. Hindi pa ito appointment, at maaari mo itong kanselahin.',
    'The hospital confirms': 'Kinukumpirma ng ospital',
    'The hospital\'s scheduling staff confirm the hold. You see "confirmed" in your bookings. If a doctor is full, join their waitlist.':
      'Kinukumpirma ng scheduling staff ng ospital ang hold. Makikita mo ang "kumpirmado" sa iyong mga booking. Kung puno na ang doktor, sumali sa kanilang waitlist.',
    'Built for patients, kept up to date by hospitals': 'Ginawa para sa mga pasyente, pinananatiling napapanahon ng mga ospital',
    "Every doctor, profile, fee and open time you see is entered by the hospital's own team in the hospital portal. Each hospital sees only its own data.":
      'Ang bawat doktor, profile, bayad at bakanteng oras na nakikita mo ay inilalagay ng sariling team ng ospital sa hospital portal. Sariling datos lamang ang nakikita ng bawat ospital.',
    'Patients': 'Mga pasyente',
    'Find hospitals and doctors, hold a time, follow your bookings and waitlist.': 'Maghanap ng ospital at doktor, mag-hold ng oras, subaybayan ang iyong mga booking at waitlist.',
    'For hospitals': 'Para sa mga ospital',
    "Hospital admins keep the doctor list and profiles. Scheduling staff or a doctor's secretary publish times and confirm holds.":
      'Ang mga hospital admin ang nag-aalaga ng listahan at profile ng mga doktor. Ang scheduling staff o ang sekretarya ng doktor ang naglalathala ng oras at nagkukumpirma ng mga hold.',
    'Go to the hospital portal': 'Pumunta sa hospital portal',
    'Our commitments': 'Ang aming mga pangako',
    'Private by design': 'Pribado mula sa disenyo',
    // DA (TH-D8-L2): the patient app's privacy line, true to §2.7 (the desk sees a name on confirmed visits, DA-206).
    'Only your doctor and the hospital team handling your appointment see your name, never what you are being seen for. Hospital admins see no bookings.':
      'Ang iyong doktor at ang team ng ospital na humahawak sa iyong appointment lamang ang nakakakita ng iyong pangalan, hindi kailanman kung para saan ka magpapatingin. Walang nakikitang booking ang mga hospital admin.',
    'Staff confirm bookings without seeing who the patient is; admins see no bookings.':
      'Kinukumpirma ng staff ang mga booking nang hindi nakikita kung sino ang pasyente; walang booking na nakikita ang mga admin.',
    'No paid rankings, ratings or reviews': 'Walang bayad na ranggo, rating o review',
    'Hospitals and doctors are listed alphabetically.': 'Nakalista ayon sa alpabeto ang mga ospital at doktor.',
    'Fees as each hospital lists them': 'Bayad ayon sa listahan ng bawat ospital',
    'HMO coverage is shown only when the hospital lists it.': 'Ipinapakita lamang ang HMO coverage kapag inilista ito ng ospital.',

    // ---- Hospital portal front page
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
    // DA-206: the desk sees who the visit is for (owner decision G1b-2), never what the patient is seen for (directive #11).
    "Publish and verify appointment times, confirm holds and run reminders. You see the patient's name, the doctor and the time, never what the patient is being seen for.":
      'Maglathala at mag-verify ng oras ng appointment, magkumpirma ng mga hold at magpatakbo ng mga paalala. Ang pangalan ng pasyente, ang doktor at ang oras ang nakikita mo, hindi kailanman kung ano ang ipinatitingin ng pasyente.',
    "Holds and appointments at your hospital. On confirmed visits you see the patient's name, the doctor and the day and time, to check the patient in; never what the patient is being seen for. Each list that shows names is logged.":
      'Mga hold at appointment sa iyong ospital. Sa mga kumpirmadong pagbisita, nakikita mo ang pangalan ng pasyente, ang doktor, at ang araw at oras, para ma-check in ang pasyente; hindi kailanman kung ano ang ipinatitingin ng pasyente. Nakatala ang bawat listahang may pangalan.',
    // DA-208 (owner decision 2026-12-28): listed once it has a doctor; the checklist says it is not ready yet.
    'Listed now; not ready yet. Patients can already find your hospital. Finish the required steps below so that patients who find you can be served.':
      'Nakalista na; hindi pa handa. Makikita na ng mga pasyente ang inyong ospital. Tapusin ang mga kinakailangang hakbang sa ibaba para mapagsilbihan ang mga pasyenteng makakahanap sa inyo.',
    // DA-216: the heading of a named desk or secretary booking, which carries no specialty.
    'Appointment': 'Appointment',
    // DA-211: the secretary's own heading and wording.
    "Your doctors' bookings": 'Mga booking ng iyong mga doktor',
    "Bookings with the doctors you work for, newest first. On requested and confirmed visits you see the patient's name and number, the doctor and the time; never what the patient is being seen for. Each view is logged.":
      'Mga booking sa mga doktor na pinagtatrabahuhan mo, pinakabago muna. Sa mga hiniling at kumpirmadong pagbisita, nakikita mo ang pangalan at numero ng pasyente, ang doktor at ang oras; hindi kailanman kung ano ang ipinatitingin ng pasyente. Nakatala ang bawat pagtingin.',
    'Hospital admin': 'Hospital admin',
    'Add doctors, keep their profiles, languages and clinic hours current, and take a doctor off the listing. Admins have no access to bookings.':
      'Magdagdag ng doktor, panatilihing napapanahon ang kanilang profile, wika at oras ng klinika, at alisin ang doktor sa listing. Walang access sa mga booking ang mga admin.',

    // ---- Notice, sign-in and accounts (§2.8)
    'LOCAL SYNTHETIC DEMO.': 'LOKAL NA SINTETIKONG DEMO.',
    'Fictional facilities, schedules, fees and identities only. No clinical advice, actual appointment or payment. For urgent medical needs, seek appropriate emergency care.':
      'Kathang-isip na pasilidad, iskedyul, bayad at pagkakakilanlan lamang. Walang payong medikal, tunay na appointment o bayad. Para sa agarang pangangailangang medikal, humingi ng angkop na pangangalaga sa emerhensiya.',
    'Sign in as': 'Mag-sign in bilang',
    'Hospital account': 'Account ng ospital',
    'Hospital accounts': 'Mga account ng ospital',
    'Demo passcode': 'Passcode ng demo',
    'Sign in': 'Mag-sign in',
    'Sign out': 'Mag-sign out',
    'Not signed in.': 'Hindi naka-sign in.',
    'Sign in with your account': 'Mag-sign in gamit ang iyong account',
    'Sign in with your staff account': 'Mag-sign in gamit ang iyong staff account',
    'Sign in or create an account': 'Mag-sign in o gumawa ng account',
    'Your account': 'Ang iyong account',
    'Your mobile number (patients) or the username your hospital gave you (staff).': 'Ang iyong mobile number (pasyente) o ang username na ibinigay ng iyong ospital (staff).',
    'Mobile number or username': 'Mobile number o username',
    'Password': 'Password',
    'Sign in with account': 'Mag-sign in gamit ang account',
    'New patient? Create an account': 'Bagong pasyente? Gumawa ng account',
    'For booking only. Do not enter health details. Your number is used to sign in; nothing is sent to it.':
      'Para sa booking lamang. Huwag maglagay ng anumang detalye tungkol sa kalusugan. Ginagamit ang iyong numero para mag-sign in; walang ipinapadala rito.',
    'Demo only: use a made-up name and number. Everything stays in this demo; nothing is sent to the number.':
      'Demo lamang: gumamit ng gawa-gawang pangalan at numero. Nananatili ang lahat sa demo na ito; walang ipinapadala sa numero.',
    'Full name': 'Buong pangalan',
    'Mobile number': 'Mobile number',
    'Password (10 or more characters)': 'Password (10 o higit pang character)',
    'Create account': 'Gumawa ng account',
    'Change your password': 'Palitan ang iyong password',
    'Set your own password to continue': 'Magtakda ng sarili mong password para makapagpatuloy',
    'Set your own password to continue.': 'Magtakda ng sarili mong password para makapagpatuloy.',
    'Set your own password first.': 'Magtakda muna ng sarili mong password.',
    'Your hospital gave you a temporary password. Choose your own before you continue; only you should know it.':
      'Binigyan ka ng iyong ospital ng pansamantalang password. Pumili ng sarili mo bago magpatuloy; ikaw lamang ang dapat makaalam nito.',
    'Other devices signed in to this account are signed out.': 'Masa-sign out ang ibang device na naka-sign in sa account na ito.',
    'Current password': 'Kasalukuyang password',
    'New password (10 or more characters)': 'Bagong password (10 o higit pang character)',
    'Change password': 'Palitan ang password',
    'Enter the demo passcode and choose Sign in, or sign in with your account.': 'Ilagay ang passcode ng demo at piliin ang Mag-sign in, o mag-sign in gamit ang iyong account.',
    'Sign in with your account.': 'Mag-sign in gamit ang iyong account.',
    'Enter your mobile number or username, and your password.': 'Ilagay ang iyong mobile number o username, at ang iyong password.',
    'Enter your full name and mobile number.': 'Ilagay ang iyong buong pangalan at mobile number.',
    'Choose a password of 10 or more characters.': 'Pumili ng password na may 10 o higit pang character.',
    'Account created. You are signed in.': 'Nagawa na ang account. Naka-sign in ka na.',
    'Choose a new password of 10 or more characters.': 'Pumili ng bagong password na may 10 o higit pang character.',
    'The password was not changed.': 'Hindi napalitan ang password.',
    'Password changed. This browser is now signed in differently — sign in again.': 'Napalitan na ang password. Iba na ang naka-sign in sa browser na ito — mag-sign in muli.',
    'Password changed. Other devices signed in to this account were signed out.': 'Napalitan na ang password. Na-sign out ang ibang device na naka-sign in sa account na ito.',
    'The password was not changed. Check the connection and try again.': 'Hindi napalitan ang password. Suriin ang koneksiyon at subukang muli.',
    'your account': 'iyong account',
    'Signed out — sign in again.': 'Na-sign out ka — mag-sign in muli.',
    'Please check the highlighted values and try again.': 'Pakisuri ang mga naka-highlight na halaga at subukang muli.',
    'Sign in to see this.': 'Mag-sign in para makita ito.',
    'Signing in…': 'Nagsa-sign in…',
    'Sign-in failed.': 'Hindi nakapag-sign in.',
    'Sign-in failed. Check the connection and try again.': 'Hindi nakapag-sign in. Suriin ang koneksiyon at subukang muli.',
    'Signing out…': 'Nagsa-sign out…',
    'Signed out.': 'Na-sign out ka na.',
    'Sign-out could not be confirmed by the server; sign in again to continue.': 'Hindi makumpirma ng server ang pag-sign out; mag-sign in muli para makapagpatuloy.',
    'Updated.': 'Na-update.',
    'Loading…': 'Nilo-load…',
    // ---- Public demo only (scripts/build_demo_site.py, demo/shim.js; D8a, DA-275)
    'Reset demo data': 'I-reset ang demo data',
    'This page is out of date. Reload to continue.': 'Luma na ang pahinang ito. I-reload para magpatuloy.',
    'Reload': 'I-reload',
    'Account': 'Account',
    'Home': 'Simula',
    'App': 'App',

    // ---- §16 Data rights (G7): privacy and deletion wording, translated in full
    'Your data': 'Ang iyong datos',
    'Download my data': 'I-download ang aking datos',
    'Everything TrenovaHealth holds about you, in one file: your account, bookings, waitlist, saved doctors, queue numbers, messages and your own activity log. The file is made on this device and saved here; keep it somewhere safe.':
      'Lahat ng hawak ng TrenovaHealth tungkol sa iyo, sa iisang file: ang iyong account, mga booking, waitlist, naka-save na doktor, numero sa pila, mga mensahe at ang sarili mong talaan ng aktibidad. Ginagawa ang file sa device na ito at dito rin sine-save; itago ito sa ligtas na lugar.',
    'Delete my account': 'Burahin ang aking account',
    'This cannot be undone. Download your data first if you want a copy. Cancel any current booking or queue number before you delete.':
      'Hindi na ito maibabalik. I-download muna ang iyong datos kung gusto mo ng kopya. Kanselahin ang anumang kasalukuyang booking o numero sa pila bago ka magbura.',
    'Erased:': 'Buburahin:',
    'your name, mobile number and password, your waitlist, saved doctors and messages. You are signed out everywhere.':
      'ang iyong pangalan, mobile number at password, ang iyong waitlist, mga naka-save na doktor at mga mensahe. Masa-sign out ka kahit saan ka naka-sign in.',
    'Kept without your name or number:': 'Itatago nang wala ang iyong pangalan o numero:',
    'your past bookings and queue numbers, because hospitals need to count visits. Nothing links them to you.':
      'ang iyong mga nakaraang booking at numero sa pila, dahil kailangang bilangin ng mga ospital ang mga pagbisita. Walang nag-uugnay sa mga ito sa iyo.',
    'Type DELETE to confirm': 'I-type ang DELETE para kumpirmahin',
    'Demo personas cannot be deleted. Create an account to try deleting one.': 'Hindi mabubura ang mga demo persona. Gumawa ng account para masubukang magbura ng isa.',
    'Your data could not be downloaded.': 'Hindi ma-download ang iyong datos.',
    'Your data was saved as a file on this device.': 'Na-save ang iyong datos bilang file sa device na ito.',
    'Your data could not be downloaded. Check the connection and try again.': 'Hindi ma-download ang iyong datos. Suriin ang koneksiyon at subukang muli.',
    'Type DELETE in capital letters to confirm.': 'I-type ang DELETE sa malalaking titik para kumpirmahin.',
    'Enter your password to confirm.': 'Ilagay ang iyong password para kumpirmahin.',
    'Your account was not deleted.': 'Hindi nabura ang iyong account.',
    'Your account was deleted. Your name, number, waitlist, saved doctors and messages are erased; past bookings are kept without your name.':
      'Nabura na ang iyong account. Nabura na ang iyong pangalan, numero, waitlist, mga naka-save na doktor at mga mensahe; itinatago ang mga nakaraang booking nang wala ang iyong pangalan.',
    'Your account was not deleted. Check the connection and try again.': 'Hindi nabura ang iyong account. Suriin ang koneksiyon at subukang muli.',

    // ---- Workspace sections (static headings and notices)
    'Your holds and appointments, soonest first.': 'Ang iyong mga hold at appointment, pinakamalapit muna.',
    'Your published times': 'Ang iyong mga nailathalang oras',
    "Times your hospital has published for you, today and later. The hospital's scheduling staff change them.":
      'Mga oras na inilathala ng iyong ospital para sa iyo, ngayon at sa mga susunod na araw. Ang scheduling staff ng ospital ang nagpapalit ng mga ito.',
    'OPD queue numbers': 'Mga numero sa pila ng OPD',
    'Waitlist and messages': 'Waitlist at mga mensahe',
    "Join a doctor's waitlist from the doctor list. When a time opens you get a message here. A message is":
      'Sumali sa waitlist ng doktor mula sa listahan ng mga doktor. Kapag may nagbukas na oras, makakatanggap ka ng mensahe rito. Ang mensahe ay',
    'not a booking': 'hindi booking',
    ': another patient may book the time first. Messages are': ': maaaring maunang mag-book ng oras ang ibang pasyente. Ang mga mensahe ay',
    'simulated': 'simulasyon lamang',
    ': nothing is sent by SMS or e-mail.': ': walang ipinapadala sa SMS o e-mail.',
    'Your waitlist': 'Ang iyong waitlist',
    'Messages': 'Mga mensahe',
    'Doctor roster': 'Roster ng mga doktor',
    "Your hospital's own listing. Doctors are": 'Ang sariling listing ng inyong ospital. Ang mga doktor ay',
    'listed by your hospital, not verified': 'inilista ng inyong ospital, hindi beripikado',
    'by TrenovaHealth. Deactivate a doctor here to hide them from patients and keep their history. To remove a doctor, or edit your hospital page and services, use the':
      'ng TrenovaHealth. I-deactivate dito ang doktor para maitago sila sa mga pasyente at mapanatili ang kanilang kasaysayan. Para mag-alis ng doktor, o mag-edit ng page at mga serbisyo ng inyong ospital, gamitin ang',
    'hospital admin app': 'app ng admin ng ospital',
    "Appointments desks and doctors' secretaries now have their own": 'May sarili nang app ang mga appointments desk at ang mga sekretarya ng doktor:',
    'appointments app': 'app ng mga appointment',
    '. These screens stay here for now.': '. Nananatili muna rito ang mga screen na ito.',
    'The hospital apps:': 'Ang mga app ng ospital:',
    "(appointments desks and doctors' secretaries) ·": '(mga appointments desk at sekretarya ng doktor) ·',
    'Staff accounts': 'Mga account ng staff',
    "Sign-in accounts for your hospital's scheduling staff and doctors' secretaries. Patients' accounts are never shown here.":
      'Mga sign-in account para sa scheduling staff ng inyong ospital at mga sekretarya ng doktor. Hindi kailanman ipinapakita rito ang mga account ng pasyente.',
    'Reports': 'Mga ulat',
    "Your hospital's own numbers, for planning and for reporting to others. Counts only: no patient is ever named or linked.":
      'Mga sariling bilang ng inyong ospital, para sa pagpaplano at pag-uulat sa iba. Bilang lamang: walang pasyenteng pinapangalanan o iniuugnay.',
    'Schedule': 'Iskedyul',
    "Publish or edit your hospital's appointment times, or generate them from a weekly template. A time with an active booking cannot be changed or withdrawn. Verify a time to confirm it is still correct; times not verified for 24 hours show as needing confirmation.":
      'Maglathala o mag-edit ng oras ng appointment ng inyong ospital, o gawin ang mga ito mula sa lingguhang template. Hindi mapapalitan o maaalis ang oras na may aktibong booking. I-verify ang oras para kumpirmahing tama pa ito; ang mga oras na hindi na-verify sa loob ng 24 oras ay lalabas na kailangang kumpirmahin.',
    'Saved doctors': 'Mga naka-save na doktor',
    'Only you can see this list. Hospitals and TrenovaHealth staff cannot.': 'Ikaw lamang ang nakakakita ng listahang ito. Hindi ito nakikita ng mga ospital at ng staff ng TrenovaHealth.',
    'Doctor profile': 'Profile ng doktor',
    'The hospital wrote this profile. TrenovaHealth does not verify credentials.': 'Ang ospital ang sumulat ng profile na ito. Hindi bine-verify ng TrenovaHealth ang mga kredensiyal.',
    'Hospitals and doctors': 'Mga ospital at doktor',
    'Listed alphabetically. TrenovaHealth does not rate or recommend providers. Doctors are listed by each hospital, not verified. HMO coverage and unpublished fees are not verified.':
      'Nakalista ayon sa alpabeto. Hindi nire-rate o inirerekomenda ng TrenovaHealth ang mga provider. Ang mga doktor ay inilista ng bawat ospital, hindi beripikado. Hindi beripikado ang HMO coverage at ang mga bayad na hindi pa nailathala.',
    'Specialty': 'Espesyalidad',
    'City': 'Lungsod',
    'e.g. Cardiology': 'hal. Cardiology',
    'e.g. Manila': 'hal. Manila',
    'Hospitals': 'Mga ospital',
    'Doctors': 'Mga doktor',
    'Available appointments': 'Mga bakanteng appointment',
    'Choose a day, then a time. Times are Manila time.': 'Pumili ng araw, saka ng oras. Ang mga oras ay ayon sa oras sa Maynila.',
    'Choose a day': 'Pumili ng araw',
    'Show all appointments': 'Ipakita ang lahat ng appointment',
    'TrenovaHealth MVP · HMO coverage is shown only as each hospital lists it.': 'TrenovaHealth MVP · Ipinapakita lamang ang HMO coverage ayon sa listahan ng bawat ospital.',

    // ---- Directory, saved doctors and profiles
    'Not verified': 'Hindi beripikado',
    'Fee: Not verified': 'Bayad: Hindi beripikado',
    'HMO coverage: Not verified': 'HMO coverage: Hindi beripikado',
    'HMO coverage': 'HMO coverage',
    'Saved': 'Naka-save',
    'Save': 'I-save',
    'doctor': 'doktor',
    'doctors': 'doktor',
    'open appointment': 'bakanteng appointment',
    'open appointments': 'bakanteng appointment',
    'No open appointments listed': 'Walang nakalistang bakanteng appointment',
    'No open appointments listed.': 'Walang nakalistang bakanteng appointment.',
    'View profile': 'Tingnan ang profile',
    'Saved doctors could not be loaded.': 'Hindi ma-load ang mga naka-save na doktor.',
    'Loading profile…': 'Nilo-load ang profile…',
    'This profile could not be loaded.': 'Hindi ma-load ang profile na ito.',
    'Languages': 'Mga wika',
    'Not listed': 'Hindi nakalista',
    'Clinic hours': 'Oras ng klinika',
    'The hospital has not written a profile for this doctor yet.': 'Wala pang naisusulat na profile ang ospital para sa doktor na ito.',
    'Close profile': 'Isara ang profile',
    'Open times': 'Mga bakanteng oras',
    'No hospitals match this specialty or city.': 'Walang ospital na tugma sa espesyalidad o lungsod na ito.',
    'No listed specialties': 'Walang nakalistang espesyalidad',
    'Show doctors and appointments': 'Ipakita ang mga doktor at appointment',
    'No doctors match this specialty or city.': 'Walang doktor na tugma sa espesyalidad o lungsod na ito.',
    'Show appointments': 'Ipakita ang mga appointment',
    'Notify me when a time opens': 'Abisuhan ako kapag may nagbukas na oras',
    'Loading hospitals…': 'Nilo-load ang mga ospital…',
    'Loading doctors…': 'Nilo-load ang mga doktor…',
    'Hospitals could not be loaded.': 'Hindi ma-load ang mga ospital.',
    'Doctors could not be loaded.': 'Hindi ma-load ang mga doktor.',
    'Open times are confirmed as soon as you book': 'Kumpirmado agad ang mga bakanteng oras sa sandaling mag-book ka',

    // ---- Appointments
    'Open for booking': 'Bukas para sa booking',
    'Unavailable — already booked or being booked': 'Hindi available — naka-book na o may nagbu-book',
    'Schedule unconfirmed — needs provider confirmation, cannot be held yet': 'Hindi pa kumpirmado ang iskedyul — kailangang kumpirmahin ng provider, hindi pa maaaring i-hold',
    'Time to be confirmed': 'Kukumpirmahin pa ang oras',
    'Morning': 'Umaga',
    'Afternoon': 'Hapon',
    'Evening': 'Gabi',
    'All days': 'Lahat ng araw',
    'TBC': 'TBC',
    'No matching appointments. Try another specialty or city.': 'Walang tugmang appointment. Subukan ang ibang espesyalidad o lungsod.',
    'Date to be confirmed': 'Kukumpirmahin pa ang petsa',
    'Fee unknown': 'Hindi alam ang bayad',
    'Book this time': 'I-book ang oras na ito',
    'Loading appointments…': 'Nilo-load ang mga appointment…',
    'Appointments could not be loaded.': 'Hindi ma-load ang mga appointment.',

    // ---- Bookings (§4, §6a, §4a)
    'Not booked yet — finish booking to keep this time': 'Hindi pa naka-book — tapusin ang booking para makuha ang oras na ito',
    'Requested — waiting for the hospital to answer': 'Hiniling — hinihintay ang sagot ng ospital',
    'Cancelled — the time was released': 'Kinansela — binitawan na ang oras',
    'Not booked — the 2-minute hold ran out and the time was released': 'Hindi naka-book — naubos ang 2 minutong hold at binitawan na ang oras',
    'Not answered — the hospital did not reply in time, so the time was released. Please book another time.':
      'Hindi nasagot — hindi sumagot sa takdang oras ang ospital, kaya binitawan na ang oras. Mag-book po ng ibang oras.',
    'Moved to another time (see the new booking)': 'Inilipat sa ibang oras (tingnan ang bagong booking)',
    'Arrived — checked in at the desk': 'Dumating — naka-check in sa desk',
    'Seen by the doctor': 'Natingnan na ng doktor',
    'Did not attend': 'Hindi dumalo',
    'Recorded as not attended. If this is wrong, tell the hospital desk.': 'Naitalang hindi dumalo. Kung mali ito, sabihin sa desk ng ospital.',
    'If the doctor has a secretary, they will see your name and number to manage this appointment.':
      'Kung may sekretarya ang doktor, makikita nila ang iyong pangalan at numero para pamahalaan ang appointment na ito.',
    // §9.8 (G9): a day the hospital cancelled, with the reason in words
    'Cancelled by the hospital': 'Kinansela ng ospital',
    'the doctor is not available': 'hindi available ang doktor',
    'the clinic is closed': 'sarado ang klinika',
    'a hospital emergency': 'may emerhensiya sa ospital',
    'a holiday': 'pista opisyal',
    'a hospital scheduling change': 'may pagbabago sa iskedyul ng ospital',
    'Booked. Your appointment is confirmed.': 'Naka-book na. Kumpirmado na ang iyong appointment.',
    'The connection dropped before your booking was finished. The time is held for you for 2 minutes: press the button again to finish booking.':
      'Naputol ang koneksiyon bago natapos ang iyong booking. Naka-hold ang oras para sa iyo nang 2 minuto: pindutin muli ang button para tapusin ang booking.',
    'The hold ran out — checking…': 'Naubos na ang hold — sinusuri…',
    'Doctor not listed': 'Hindi nakalista ang doktor',
    'Time not published': 'Hindi pa nailathala ang oras',
    'Do not travel until it is confirmed.': 'Huwag munang bumiyahe hangga\'t hindi ito kumpirmado.',
    'Finish booking': 'Tapusin ang booking',
    'Confirm': 'Kumpirmahin',
    'Decline': 'Tanggihan',
    'Cancel': 'Kanselahin',
    'Booking cancelled. The time is open again.': 'Kinansela ang booking. Bukas na muli ang oras.',
    'This appointment time has passed.': 'Lumipas na ang oras ng appointment na ito.',
    'Change to': 'Palitan sa',
    'Move booking': 'Ilipat ang booking',
    'Moved. Finish booking to keep the new time; your old time was released.': 'Nailipat na. Tapusin ang booking para makuha ang bagong oras; binitawan na ang dati mong oras.',
    'Moved; your old time was released.': 'Nailipat na; binitawan na ang dati mong oras.',
    'No other open times to move to.': 'Walang ibang bakanteng oras na malilipatan.',
    'Upcoming': 'Paparating',
    'No upcoming bookings.': 'Walang paparating na booking.',
    'Loading bookings…': 'Nilo-load ang mga booking…',
    'Bookings could not be loaded.': 'Hindi ma-load ang mga booking.',
    'Booking was not finished in time, so the time was released.': 'Hindi natapos sa oras ang booking, kaya binitawan na ang oras.',
    'Your booking is confirmed.': 'Kumpirmado na ang iyong booking.',
    'Your request was sent to the hospital.': 'Naipadala na sa ospital ang iyong hiling.',

    // ---- Waitlist and messages (§12)
    'Waiting for a time': 'Naghihintay ng oras',
    'Ended: you held a time with this doctor': 'Tapos na: nakapag-hold ka ng oras sa doktor na ito',
    'You left this waitlist': 'Umalis ka na sa waitlist na ito',
    'Closed: the doctor is no longer taking bookings here': 'Sarado: hindi na tumatanggap ng booking dito ang doktor',
    'A time opened': 'May nagbukas na oras',
    'Waitlist closed': 'Sarado na ang waitlist',
    'Appointment reminder': 'Paalala sa appointment',
    'You are not on any waitlist. Use "Notify me when a time opens" on a doctor.': 'Wala ka sa anumang waitlist. Gamitin ang "Abisuhan ako kapag may nagbukas na oras" sa isang doktor.',
    'Leave waitlist': 'Umalis sa waitlist',
    'No messages yet.': 'Wala pang mensahe.',
    'Loading waitlist…': 'Nilo-load ang waitlist…',
    'Loading messages…': 'Nilo-load ang mga mensahe…',
    'The waitlist could not be loaded.': 'Hindi ma-load ang waitlist.',
    'Messages could not be loaded.': 'Hindi ma-load ang mga mensahe.',

    // ---- OPD queue numbers (§15) and before you travel (§15.1)
    'Take a number for a hospital outpatient clinic instead of lining up early.': 'Kumuha ng numero para sa outpatient clinic ng ospital sa halip na pumila nang maaga.',
    'A number is not an appointment time. Watch "Now serving" and go when your number is near. Some numbers are kept for people who come without a phone. Bring what the clinic asks for.':
      'Ang numero ay hindi oras ng appointment. Bantayan ang "Now serving" at pumunta kapag malapit na ang iyong numero. May mga numerong nakalaan para sa mga taong dumarating nang walang telepono. Dalhin ang hinihingi ng klinika.',
    'The queue could not be loaded.': 'Hindi ma-load ang pila.',
    'Could not update just now; will try again.': 'Hindi ma-update ngayon; susubukang muli.',
    'Waiting': 'Naghihintay',
    'Called — go to the clinic now': 'Tinawag na — pumunta na sa klinika',
    'Seen': 'Natingnan na',
    'Marked absent': 'Minarkahang wala',
    'Cancelled': 'Kinansela',
    'not started yet': 'hindi pa nagsisimula',
    'This day has passed.': 'Lumipas na ang araw na ito.',
    'This day has passed. Do not travel for this number.': 'Lumipas na ang araw na ito. Huwag bumiyahe para sa numerong ito.',
    'No clinic on this day. Do not travel for this clinic.': 'Walang klinika sa araw na ito. Huwag bumiyahe para sa klinikang ito.',
    'Closed by the hospital for this day: no numbers, including walk-ins. Do not travel for this clinic.':
      'Isinara ng ospital para sa araw na ito: walang numero, kasama ang para sa walk-in. Huwag bumiyahe para sa klinikang ito.',
    'Full for app numbers. A few numbers are kept for walk-ins at the hospital, first come, first served; they may also run out.':
      'Puno na ang mga numero sa app. May ilang numerong nakalaan para sa walk-in sa ospital, kung sino ang mauna ay siyang mauuna; maaari rin itong maubos.',
    'Numbers are available. Get a number before you travel.': 'May mga numero pa. Kumuha ng numero bago ka bumiyahe.',
    'Check with the hospital before you travel.': 'Magtanong muna sa ospital bago ka bumiyahe.',
    'The hospital has not listed what to bring. Ask the hospital before you travel.': 'Hindi pa inilista ng ospital kung ano ang dapat dalhin. Magtanong sa ospital bago ka bumiyahe.',
    'The hospital has not dated this list. Check with the hospital before you travel.': 'Walang petsa mula sa ospital ang listahang ito. Magtanong muna sa ospital bago ka bumiyahe.',
    'My numbers': 'Aking mga numero',
    'You have no numbers. Choose a clinic below.': 'Wala ka pang numero. Pumili ng klinika sa ibaba.',
    'Give up this number': 'Bitawan ang numerong ito',
    'Clinics': 'Mga klinika',
    'No clinics take numbers yet.': 'Wala pang klinikang tumatanggap ng numero.',
    'Before you travel': 'Bago ka bumiyahe',
    'You have a number for this day. Bring the items above and your reference.': 'May numero ka na para sa araw na ito. Dalhin ang mga nakalista sa itaas at ang iyong reference.',
    'Get a number': 'Kumuha ng numero',
  };

  // Words used inside patterns (a status inside a sentence), kept apart so a pattern never looks a data group up.
  const STATE_CODE = {held: 'naka-hold', requested: 'hiniling', confirmed: 'kumpirmado', canceled: 'kinansela', expired: 'nag-expire',
    unanswered: 'hindi nasagot', rescheduled: 'inilipat'};
  const DAY = {Today: 'Ngayon', Tomorrow: 'Bukas'};
  const day = (rel, rest) => (rel ? DAY[rel] + ', ' : '') + rest;   // "Today, Mon, Dec 28": only Today/Tomorrow changes
  const DAYP = '(?:(Today|Tomorrow), )?([A-Z][a-z]{2}, (?:\\d{1,2} [A-Z][a-z]{2}|[A-Z][a-z]{2} \\d{1,2}))';   // browsers order en-PH day and month differently
  const re = s => new RegExp('^' + s + '$');
  const own = s => Object.prototype.hasOwnProperty.call(FIL, s);
  // A captured group is copied unchanged unless it is one of the fixed interface fragments listed for that pattern
  // (Codex on #124): a name, doctor, hospital or clinic that happens to equal a table key ("Confirmed", "Cancel")
  // stays exactly as typed.
  const only = (s, allowed) => (allowed.includes(s) && own(s) ? FIL[s] : s);
  const SIGNED_IN_FALLBACK = ['your account'];
  const SIGN_IN_PROMPTS = ['Enter the demo passcode and choose Sign in, or sign in with your account.', 'Sign in with your account.'];
  const FEE_WORDS = ['Fee unknown'];
  const CANCEL_REASONS = ['the doctor is not available', 'the clinic is closed', 'a hospital emergency', 'a holiday', 'a hospital scheduling change'];
  const QUEUE_STATES = ['Waiting', 'Called — go to the clinic now', 'Seen', 'Marked absent', 'Cancelled'];
  const NOT_STARTED = ['not started yet'];
  const BOOKED = ['Booked. Your appointment is confirmed.'];
  const REQUEST_SENT = /^Request sent\. The hospital will answer by (.+)\. Do not travel until it is confirmed\. If the hospital does not answer, the time is released and you can book another\.$/;
  const REQUEST_SENT_FIL = 'Naipadala na ang hiling. Sasagot ang ospital bago mag-$1. Huwag munang bumiyahe hangga\'t hindi ito kumpirmado. Kung hindi sumagot ang ospital, bibitawan ang oras at maaari kang mag-book ng iba.';

  // Sentences with a changing part. Groups that hold data (names, times, references) are copied unchanged.
  const PATTERNS = [
    [/^Signed in as (.+) \(([a-z]+)(, [a-z0-9-]+)?\)\. Session ends at (\d\d:\d\d) Manila time\.$/,
      (m, who, r, t, end) => 'Naka-sign in bilang ' + only(who, SIGNED_IN_FALLBACK) + ' (' + r + (t || '') + '). Matatapos ang session nang ' + end + ', oras sa Maynila.'],
    [/^Sign in required\. (.+)$/, (m, rest) => 'Kailangang mag-sign in. ' + only(rest, SIGN_IN_PROMPTS)],
    [/^Fee: ₱(\d+)(–₱\d+)?$/, 'Bayad: ₱$1$2'],
    [/^(\d+) open appointments?$/, '$1 bakanteng appointment'],
    [/^(\d+) open$/, '$1 bukas'],
    [/^([A-Z][a-z]{2}) · (\d+) open$/, '$1 · $2 bukas'],
    [/^(\d+) (?:schedule needs|schedules need) provider confirmation$/, '$1 iskedyul ang kailangang kumpirmahin ng provider'],
    [/^No longer taking bookings at (.+)$/, 'Hindi na tumatanggap ng booking sa $1'],
    [/^Removed (.+) from your saved doctors\.$/, 'Inalis ang $1 sa iyong mga naka-save na doktor.'],
    [/^Saved (.+)\. Only you can see your saved doctors\.$/, 'Na-save ang $1. Ikaw lamang ang nakakakita ng iyong mga naka-save na doktor.'],
    [/^(Saved|Save) (.+) \(only you can see your saved doctors\)$/,
      (m, s, who) => (s === 'Saved' ? 'Naka-save: ' : 'I-save ang ') + who + ' (ikaw lamang ang nakakakita ng iyong mga naka-save na doktor)'],
    [/^View profile of (.+) at (.+)$/, 'Tingnan ang profile ni $1 sa $2'],
    [/^Hospital page of (.+): its services and contact details$/, 'Pahina ng ospital ng $1: ang mga serbisyo at contact details nito'],
    [/^Where and when: (.+)$/, 'Saan at kailan: $1'],
    [/^How to avail: (.+)$/, 'Paano makakuha: $1'],
    [/^Updated by the hospital (\d\d [A-Z][a-z]{2} \d{4})\.$/, 'In-update ng ospital noong $1.'],
    [/^Listed by (.+?)(?:, updated (\d\d [A-Z][a-z]{2} \d{4}))?\. The hospital wrote this profile; TrenovaHealth does not verify credentials\.$/,
      (m, by, d) => 'Inilista ng ' + by + (d ? ', na-update noong ' + d : '') + '. Ang ospital ang sumulat ng profile na ito; hindi bine-verify ng TrenovaHealth ang mga kredensiyal.'],
    [/^Listed by (.+?)(?:, updated (\d\d [A-Z][a-z]{2} \d{4}))?( · HMO coverage: Not verified)?$/,
      (m, by, d, hmo) => 'Inilista ng ' + by + (d ? ', na-update noong ' + d : '') + (hmo ? ' · HMO coverage: Hindi beripikado' : '')],
    [/^(.+), book with (.+)$/, '$1, mag-book kay $2'],
    [/^Show doctors and appointments at (.+)$/, 'Ipakita ang mga doktor at appointment sa $1'],
    [/^No doctors listed at (.+) for this search\.$/, 'Walang doktor na nakalista sa $1 para sa paghahanap na ito.'],
    [/^Show appointments with (.+) at (.+)$/, 'Ipakita ang mga appointment kay $1 sa $2'],
    [/^Notify me when a time opens with (.+) at (.+)$/, 'Abisuhan ako kapag may nagbukas na oras kay $1 sa $2'],
    [/^You are on the waitlist for (.+) at (.+?)\. When a time opens you get a message in this app\. It is not a booking\.(?: (\d+) (?:time is|times are) open now\.)?$/,
      (m, who, at, n) => 'Nasa waitlist ka na para kay ' + who + ' sa ' + at + '. Kapag may nagbukas na oras, makakatanggap ka ng mensahe sa app na ito. Hindi ito booking.' + (n ? ' ' + n + ' oras ang bukas ngayon.' : '')],
    [/^Bookings are requests: the hospital answers within (\d+) hours? \(or before the appointment\)$/,
      'Ang mga booking ay hiling: sasagot ang ospital sa loob ng $1 oras (o bago ang appointment)'],
    [/^Showing appointments for (.+) only\.$/, 'Ipinapakita lamang ang mga appointment para sa $1.'],
    [/^No open appointments for (.+)\. Show all appointments or try another search\.$/, 'Walang bakanteng appointment para sa $1. Ipakita ang lahat ng appointment o sumubok ng ibang paghahanap.'],
    [/^(.+) · (Fee unknown|₱\d+) · HMO unknown$/, (m, t, f) => t + ' · ' + only(f, FEE_WORDS) + ' · Hindi alam ang HMO'],
    [/^Book this time with (.+), (.+)$/, 'I-book ang oras na ito kay $1, $2'],
    [REQUEST_SENT, REQUEST_SENT_FIL],
    [/^Moved; your old time was released\. (.+)$/, (m, rest) => 'Nailipat na; binitawan na ang dati mong oras. ' + (REQUEST_SENT.test(rest) ? rest.replace(REQUEST_SENT, REQUEST_SENT_FIL) : only(rest, BOOKED))],
    [/^Cancelled by the hospital — (.+)\. Please book another time\.$/, (m, why) => 'Kinansela ng ospital — ' + only(why, CANCEL_REASONS) + '. Mag-book po ng ibang oras.'],
    [/^Cancelled by the hospital — (.+)\. Do not travel for this number\.$/, (m, why) => 'Kinansela ng ospital — ' + only(why, CANCEL_REASONS) + '. Huwag bumiyahe para sa numerong ito.'],
    [/^This time is held for you for (\d+:\d\d)\.$/, 'Naka-hold ang oras na ito para sa iyo nang $1.'],
    [/^The hospital will answer by (.+?)\.( Do not travel until it is confirmed\.)?$/,
      (m, w, dont) => 'Sasagot ang ospital bago mag-' + w + '.' + (dont ? ' Huwag munang bumiyahe hangga\'t hindi ito kumpirmado.' : '')],
    [/^(.+) · (held|requested|confirmed|canceled|expired|unanswered|rescheduled)$/, (m, s, c) => s + ' · ' + STATE_CODE[c]],
    [/^Reference ([0-9a-f]{8}) · (\S+)$/, 'Reference no. $1 · $2'],
    [/^Finish booking ([0-9a-f]{8})$/, 'Tapusin ang booking $1'],
    [/^Cancel booking ([0-9a-f]{8})$/, 'Kanselahin ang booking $1'],
    [/^Move booking ([0-9a-f]{8}) to the selected time$/, 'Ilipat ang booking $1 sa napiling oras'],
    [/^New time for booking ([0-9a-f]{8})$/, 'Bagong oras para sa booking $1'],
    [/^Past bookings \((\d+)\)$/, 'Mga nakaraang booking ($1)'],
    [/^(\d+) (?:time is|times are) open now: see Available appointments\.$/, '$1 oras ang bukas ngayon: tingnan ang Mga bakanteng appointment.'],
    [/^You left the waitlist for (.+) at (.+)\.$/, 'Umalis ka na sa waitlist para kay $1 sa $2.'],
    [/^Leave waitlist for (.+) at (.+)$/, 'Umalis sa waitlist para kay $1 sa $2'],
    [/^Simulated message, not sent by SMS or e-mail · (.+)$/, 'Simulasyong mensahe, hindi ipinadala sa SMS o e-mail · $1'],
    [/^Updated (.+)\. This updates by itself every 20 seconds while the page is open\.$/, 'Na-update $1. Kusa itong nag-a-update tuwing 20 segundo habang bukas ang page.'],
    [/^Number (\d+)$/, 'Numero $1'],
    [re('· (.+) · ' + DAYP), (m, place, rel, d) => '· ' + place + ' · ' + day(rel, d)],
    [/^(Waiting|Called — go to the clinic now)\. Now serving: (.+)\. Ahead of you: (\d+)\.$/,
      (m, st, now, ahead) => only(st, QUEUE_STATES) + '. Now serving: ' + only(now, NOT_STARTED) + '. Nauuna sa iyo: ' + ahead + '.'],
    [/^(Waiting|Called — go to the clinic now|Seen|Marked absent|Cancelled)\.$/, (m, st) => only(st, QUEUE_STATES) + '.'],
    [/^Reference ([0-9A-F]{8}) \(show this at the desk\)$/, 'Reference no. $1 (ipakita ito sa desk)'],
    [/^Do not travel yet\. Numbers for this day open at (\d\d:\d\d) the day before\.$/, 'Huwag munang bumiyahe. Magbubukas ang mga numero para sa araw na ito nang $1 sa araw bago nito.'],
    [/^Bring: ([\s\S]+)$/, 'Dalhin: $1'],
    [/^Last updated by the hospital on (.+?), more than 90 days ago\. It may have changed: check with the hospital before you travel\.$/,
      'Huling in-update ng ospital noong $1, mahigit 90 araw na ang nakalipas. Maaaring nagbago na ito: magtanong muna sa ospital bago ka bumiyahe.'],
    [/^Last updated by the hospital on (.+)\.$/, 'Huling in-update ng ospital noong $1.'],
    [/^You gave up number (\d+)\.$/, 'Binitawan mo na ang numero $1.'],
    [/^Give up this number: number (\d+), (.+)$/, 'Bitawan ang numerong ito: numero $1, $2'],
    [re('Your number is (\\d+) for (.+), ' + DAYP + '\\. Reference ([0-9A-F]{8})\\.'),
      (m, n, c, rel, d, ref) => 'Ang numero mo ay ' + n + ' para sa ' + c + ', ' + day(rel, d) + '. Reference no. ' + ref + '.'],
    [re('Get a number for (.+), ' + DAYP), (m, c, rel, d) => 'Kumuha ng numero para sa ' + c + ', ' + day(rel, d)],
    [re(DAYP + ':'), (m, rel, d) => day(rel, d) + ':'],
  ];

  function core(s) {
    if (own(s)) return FIL[s];
    for (const [rx, to] of PATTERNS) {
      const m = s.match(rx);
      if (m) return typeof to === 'function' ? to(...m) : s.replace(rx, to);
    }
    return null;
  }
  // Filipino for one piece of interface text, keeping its surrounding spaces; null when there is none (data, or not listed).
  function tr(s) {
    if (typeof s !== 'string') return null;
    const t = s.trim();
    if (!t) return null;
    let v = core(t);
    if (v == null && /\s\s|\n/.test(t)) v = core(t.replace(/\s+/g, ' '));
    if (v == null) return null;
    return s.slice(0, s.length - s.trimStart().length) + v + s.slice(s.trimEnd().length);
  }

  const ATTRS = ['aria-label', 'placeholder', 'title', 'label'];
  const api = {FIL, PATTERNS, ATTRS, tr, lang: 'en', setLang: null, translateTree: null, observing: null};
  g.TH_I18N = api;
  const doc = g.document;
  if (!doc || !doc.documentElement || !doc.body) return;   // loaded by a test without a page: the table only

  const textWas = new WeakMap();   // text node -> {en, fil}: what this layer replaced, so English comes back exactly
  const attrWas = new WeakMap();   // element -> {attr: {en, fil}}
  let titleWas = null;
  const elOf = n => (n.nodeType === 1 ? n : n.parentElement);
  // Data is never translated: anything inside [data-no-translate], and what a person types.
  const blocked = n => { const e = elOf(n); return !e || !!(e.closest && e.closest('[data-no-translate],script,style,textarea')); };
  function doText(n) {
    if (blocked(n)) return;
    const cur = n.nodeValue, was = textWas.get(n);
    if (api.lang === 'fil') {
      if (was && was.fil === cur) return;
      const v = tr(cur);
      if (v != null && v !== cur) { textWas.set(n, {en: cur, fil: v}); n.nodeValue = v; }
    } else if (was) {
      if (was.fil === cur) n.nodeValue = was.en;   // unless the app rewrote it meanwhile
      textWas.delete(n);
    }
  }
  function doAttrs(e) {
    if (blocked(e)) return;
    for (const a of ATTRS) {
      if (!e.hasAttribute(a)) continue;
      const cur = e.getAttribute(a), all = attrWas.get(e), was = all && all[a];
      if (api.lang === 'fil') {
        if (was && was.fil === cur) continue;
        const v = tr(cur);
        if (v != null && v !== cur) { let rec = all; if (!rec) attrWas.set(e, rec = {}); rec[a] = {en: cur, fil: v}; e.setAttribute(a, v); }
      } else if (was) {
        if (was.fil === cur) e.setAttribute(a, was.en);
        delete all[a];
      }
    }
  }
  function translateTree(node) {
    if (!node) return;
    if (node.nodeType === 3) { doText(node); return; }
    if (node.nodeType !== 1 || blocked(node)) return;
    doAttrs(node);
    for (const c of Array.from(node.childNodes)) translateTree(c);
  }
  api.translateTree = translateTree;

  // New text the app draws while Filipino is on. This layer's own writes are recognised (textWas/attrWas) and left alone.
  const OBSERVE = {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS};
  const observer = new MutationObserver(records => {
    if (api.lang !== 'fil') return;
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach(translateTree);
      else if (r.type === 'characterData') doText(r.target);
      else if (r.type === 'attributes') doAttrs(r.target);
    }
  });
  observer.observe(doc.body, OBSERVE);
  api.observing = OBSERVE;

  const store = (() => { try { return g.localStorage || null; } catch (e) { return null; } })();
  const $ = id => doc.getElementById(id);
  function setLang(l, keep) {
    api.lang = l === 'fil' ? 'fil' : 'en';
    doc.documentElement.setAttribute('lang', api.lang);
    for (const [id, v] of [['lang-en', 'en'], ['lang-fil', 'fil']]) { const b = $(id); if (b) b.setAttribute('aria-pressed', String(api.lang === v)); }
    const draft = $('lang-draft'); if (draft) draft.hidden = api.lang !== 'fil';
    if (titleWas === null) titleWas = doc.title;
    doc.title = api.lang === 'fil' ? (tr(titleWas) || titleWas) : titleWas;
    translateTree(doc.body);
    if (keep) { try { if (store) store.setItem('th-lang', api.lang); } catch (e) { /* storage blocked: this page only */ } }
  }
  api.setLang = setLang;
  const box = $('lang');
  if (box) {
    $('lang-en').onclick = () => setLang('en', true);
    $('lang-fil').onclick = () => setLang('fil', true);
    box.hidden = false;   // shown only once this file has loaded, so the control never does nothing
  }
  let saved = null;
  try { saved = store && store.getItem('th-lang'); } catch (e) { saved = null; }
  setLang(saved === 'fil' ? 'fil' : 'en', false);
})(typeof window !== 'undefined' ? window : globalThis);
