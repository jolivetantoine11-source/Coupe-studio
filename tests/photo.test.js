/* Test de l'écran « Diagnostic · Photo » (parcours « Diagnostic d'abord », étape 1).
   Un petit Worker simulé (serveur local) répond au pré-diagnostic ; aucune clé, aucun appel à Google.
   Les photos sont des images de synthèse : aucune personne.
   Lancer : node tests/photo.test.js */
'use strict';
const http = require('http');
const { ADRESSE, chromium } = require('./outils');

let echecs = 0;
let reussites = 0;
function verifier(nom, obtenu, attendu) {
  const ok = arguments.length === 2 ? obtenu === true : JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (ok) { reussites++; console.log('  OK      ' + nom); return; }
  echecs++;
  console.log('  ÉCHEC   ' + nom + '\n            attendu : ' + JSON.stringify(attendu) + '\n            obtenu  : ' + JSON.stringify(obtenu));
}

const SUITE = ' Touche « Continuer » pour réessayer, ou « Passer ».';
const CONSENTEMENT = 'Le client accepte que ses photos soient envoyées à Google pour l’essai.';

/* Largeur x hauteur d'un JPEG en base64 (marqueur SOF). */
function tailleJpeg(base64) {
  const o = Buffer.from(base64, 'base64');
  let i = 2;
  while (i < o.length) {
    if (o[i] !== 0xFF) { i++; continue; }
    const m = o[i + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return o.readUInt16BE(i + 7) + 'x' + o.readUInt16BE(i + 5);
    i += 2 + o.readUInt16BE(i + 2);
  }
  return '?';
}
const PROFIL_VIDE = { texture: null, visage: null, front: null, longueur: null, lunettes: null, peau: null, yeux: null, style: null, remarque: null };

(async () => {
  /* ---- Worker simulé : la réponse est réglée par le test (`reponse`), chaque demande est notée. ---- */
  const recues = [];
  let reponse = { statut: 200, corps: { texte: '{}' } };
  let attente = 0;
  const serveur = http.createServer((req, res) => {
    const morceaux = [];
    req.on('data', (m) => morceaux.push(m));
    req.on('end', () => {
      const entetes = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Acces', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' };
      if (req.method === 'OPTIONS') { res.writeHead(204, entetes); res.end(); return; }
      recues.push({ chemin: req.url, acces: req.headers['x-acces'], corps: JSON.parse(Buffer.concat(morceaux).toString('utf8')) });
      setTimeout(() => { res.writeHead(reponse.statut, entetes); res.end(JSON.stringify(reponse.corps)); }, attente);
    });
  });
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  const WORKER = 'http://127.0.0.1:' + serveur.address().port;

  const navigateur = await chromium.launch();
  const erreurs = [];
  const ouvrir = async (avecWorker, code) => {
    const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 } });
    await contexte.addInitScript(([adresse, c]) => {
      Object.defineProperty(window, 'CONFIG', { get() { return { worker: adresse }; }, set() { /* config.js ignoré */ } });
      if (c) { try { localStorage.setItem('coupe-studio:acces', JSON.stringify(c)); } catch (e) { /* bloqué */ } }
    }, [avecWorker ? WORKER : '', code || '']);
    const page = await contexte.newPage();
    page.on('pageerror', (e) => erreurs.push(e.message));
    await page.goto(ADRESSE);
    return { contexte, page };
  };
  const A = (page, f, arg) => page.evaluate(f, arg);
  const ecran = (page) => A(page, () => window.CoupeStudio.etat.ecran);
  const profil = (page) => A(page, () => window.CoupeStudio.etat.profil);
  const dessin = (page) => page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1600; c.height = 1200;
    const x = c.getContext('2d');
    x.fillStyle = '#9aa7b1'; x.fillRect(0, 0, 1600, 1200);
    x.fillStyle = '#4b5a66'; x.beginPath(); x.arc(800, 600, 300, 0, 7); x.fill();
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  const photo = async (page) => {
    const buffer = Buffer.from(await dessin(page), 'base64');
    await page.setInputFiles('#fichier-selfie', { name: 'client.jpg', mimeType: 'image/jpeg', buffer });
    await page.waitForFunction(() => !!window.CoupeStudio.v2.selfie);
  };
  const analyser = async (page) => {
    await page.click('#action-photo');
    await page.waitForFunction(() => !window.CoupeStudio.v2.analyse);
  };
  const message = (page) => page.isVisible('#message-photo').then((v) => (v ? page.textContent('#message-photo') : ''));

  /* ============ 1. Sans Worker : V1, pas d'IA ============ */
  console.log('1. Sans Worker : photo possible, pas d’accord demandé, aucun envoi');
  let { contexte, page } = await ouvrir(false);
  const reseau = [];
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url()) && !/fonts\.(googleapis|gstatic)\.com/.test(r.url())) reseau.push(r.url()); });
  await page.click('[data-mode="salon"]');
  await page.click('#action-accueil');
  await page.click('#passer-pied');
  verifier('« Commencer » ouvre Diagnostic · Photo', await ecran(page), 'photo');
  verifier('titre, étape, consigne', [await page.textContent('#titre-photo'), await page.textContent('#ecran-photo .etape'), await page.textContent('#consigne-photo-client')],
    ['Photo du visage', 'Diagnostic', 'Tête droite, face à l’objectif. Si elle est tournée, Gemini la redresse.']);
  verifier('ni code ni case d’accord sans Worker', [await page.isVisible('#bloc-code-photo'), await page.isVisible('#accord-photo')], [false, false]);
  verifier('boutons : « Prendre la photo » et « Passer »', [await page.textContent('#action-photo'), await page.textContent('#passer-photo')], ['Prendre la photo', 'Passer']);
  const choix = page.waitForEvent('filechooser');
  await page.click('#action-photo');
  verifier('« Prendre la photo » ouvre l’appareil photo ou la galerie', !!(await choix));
  await photo(page);
  await page.click('#action-photo');
  verifier('« Continuer » sans Worker : profil, sans IA', [await ecran(page), await profil(page)], ['questions', PROFIL_VIDE]);
  verifier('aucune demande réseau', reseau.join(), '');
  await page.goBack();
  verifier('retour arrière : la photo est toujours là', [await ecran(page), await page.isVisible('#apercu-client'), await page.textContent('#action-photo')], ['photo', true, 'Continuer']);
  await contexte.close();

  /* ============ 2. Avec Worker : réponses du pré-diagnostic ============ */
  console.log('2. Pré-diagnostic : JSON lu, valeurs vérifiées');
  ({ contexte, page } = await ouvrir(true, 'salon-test'));
  await page.click('[data-mode="barber"]');
  await page.click('#action-accueil');
  await page.click('#passer-pied');
  verifier('code déjà enregistré : pas de champ du code', await page.isVisible('#bloc-code-photo'), false);
  await photo(page);
  await page.check('#consentement');
  /* JSON entouré de texte, valeurs inconnues, « fins » en barber, phrases trop longues. */
  reponse = { statut: 200, corps: { texte: 'Voici :\n```json\n' + JSON.stringify({ visage: 'coeur', texture: 'ondules', front: 'fins', longueur: 'moyenne', lunettes: 'oui', peau: 'violette', yeux: 'clairs', style: 'Veste en jean. '.repeat(30), remarque: null, age: 40 }) + '\n```' } };
  await analyser(page);
  const p1 = await profil(page);
  verifier('JSON lu même entouré de texte ; « coeur » accepté', [await ecran(page), p1.visage, p1.texture, p1.longueur, p1.lunettes, p1.yeux], ['questions', 'coeur', 'ondules', 'moyenne', 'oui', 'clairs']);
  verifier('« fins » ignoré en barber, valeur inconnue ignorée, champ en trop ignoré', [p1.front, p1.peau, p1.age], [null, null, undefined]);
  verifier('phrases coupées à 200 caractères ; null laisse vide', [p1.style.length, p1.remarque], [200, null]);
  verifier('demande : code, photo à 1024 px, prompt du pré-diagnostic, json: true',
    [recues[0].chemin, recues[0].acces, recues[0].corps.photos.length, recues[0].corps.json, recues[0].corps.prompt === await A(page, () => window.PROMPTS.preDiagnostic())], ['/texte', 'salon-test', 1, true, true]);
  verifier('profil venu de la photo : résumé en lignes, questions compactes cachées', [await page.isVisible('#profil-ia'), await page.isVisible('#questions-profil')], [true, false]);
  verifier('ligne Visage : « Cœur »', await page.textContent('[data-ligne="visage"] .carte-titre'), 'Cœur');
  /* Une réponse donnée à la main n'est pas effacée par un null de l'IA. */
  await page.click('[data-ligne="front"]');
  await page.click('[data-question="front"][data-valeur="normale"]');
  await page.goBack();
  await photo(page);
  reponse = { statut: 200, corps: { texte: JSON.stringify({ visage: null, texture: null, front: null, longueur: null, lunettes: null, peau: 'foncee', yeux: null, style: null, remarque: 'Cheveux cachés par une casquette.' }) } };
  await analyser(page);
  const p2 = await profil(page);
  verifier('nouvelle photo : nouvelle analyse ; les null ne changent rien', [recues.length, p2.front, p2.visage, p2.peau, p2.remarque], [2, 'normale', 'coeur', 'foncee', 'Cheveux cachés par une casquette.']);
  await contexte.close();

  /* ============ 3. Erreurs ============ */
  console.log('3. Erreurs : message en français, on reste sur l’écran');
  ({ contexte, page } = await ouvrir(true, 'salon-test'));
  await page.click('#action-accueil');
  await page.click('#passer-pied');
  await photo(page);
  await page.check('#consentement');
  const cas = [
    [{ statut: 429, corps: { erreur: 'QUOTA', limite: 60 } }, 'Limite du jour atteinte : 60 textes par jour.' + SUITE],
    [{ statut: 503, corps: { erreur: 'QUOTA_GOOGLE' } }, 'Google est saturé pour le moment. Attends une minute.' + SUITE],
    [{ statut: 200, corps: { texte: 'Je ne peux pas analyser cette photo.' } }, 'L’analyse de la photo n’a rien donné.' + SUITE],
    [{ statut: 422, corps: { erreur: 'REFUS' } }, 'L’analyse de la photo n’a rien donné.' + SUITE]
  ];
  for (const [r, attendu] of cas) {
    reponse = r;
    await analyser(page);
    verifier('erreur ' + (r.corps.erreur || 'JSON illisible') + ' : ' + attendu.slice(0, 40) + '…', [await ecran(page), await message(page)], ['photo', attendu]);
  }
  verifier('le message se voit entier, au-dessus de la barre du bas', await page.evaluate(() => {
    const m = document.querySelector('#message-photo').getBoundingClientRect();
    const barre = document.querySelector('#ecran-photo .actions').getBoundingClientRect();
    return m.top >= 0 && m.bottom <= barre.top;
  }));
  verifier('après les erreurs, le profil est vide', await profil(page), PROFIL_VIDE);
  await page.click('#passer-photo');
  verifier('« Passer » après une erreur : profil, sans IA', await ecran(page), 'questions');
  await contexte.close();

  /* ============ 4. « Passer » pendant l'analyse, accord, code ============ */
  console.log('4. « Passer » pendant l’analyse, accord obligatoire, code demandé');
  ({ contexte, page } = await ouvrir(true, ''));
  await page.click('#action-accueil');
  await page.click('#passer-pied');
  verifier('pas de code enregistré : champ du code affiché', await page.isVisible('#bloc-code-photo'), true);
  await photo(page);
  const envoisAvant = recues.length;
  await page.click('#action-photo');
  verifier('sans accord : message, rien n’est envoyé', [await message(page), recues.length], ['Coche l’accord du client, ou touche « Passer ».', envoisAvant]);
  await page.check('#consentement');
  await page.click('#action-photo');
  verifier('sans code : message', await message(page), 'Saisis le code d’accès du salon, ou touche « Passer ».');
  await page.fill('#code-acces-photo', 'salon-test');
  verifier('code gardé dans le téléphone', await A(page, () => JSON.parse(localStorage.getItem('coupe-studio:acces'))), 'salon-test');
  reponse = { statut: 200, corps: { texte: JSON.stringify({ visage: 'rond' }) } };
  attente = 1500;
  await page.click('#action-photo');
  verifier('analyse en cours : bouton et message', [await page.textContent('#action-photo'), await page.textContent('#etat-analyse'), await page.getAttribute('#action-photo', 'aria-busy')],
    ['Analyse en cours…', 'Analyse de la photo… Cela peut prendre 30 secondes.', 'true']);
  await page.click('#passer-photo');
  verifier('« Passer » pendant l’analyse : on avance tout de suite', await ecran(page), 'questions');
  await page.waitForTimeout(2000);
  verifier('…et la réponse arrivée après est ignorée', (await profil(page)).visage, null);
  attente = 0;

  /* ============ 4b. Code mal tapé, puis corrigé ============ */
  console.log('4b. Code mal tapé : le champ reste là pour le corriger');
  await contexte.close();
  ({ contexte, page } = await ouvrir(true, ''));
  await page.click('#action-accueil');
  await page.click('#passer-pied');
  const champCode = () => page.isVisible('#code-acces-photo');
  await page.type('#code-acces-photo', 'salon-tset');
  await photo(page);
  verifier('code tapé puis photo prise : le champ reste affiché', [await champCode(), await page.inputValue('#code-acces-photo')], [true, 'salon-tset']);
  await page.check('#consentement');
  verifier('accord coché : le champ reste affiché', await champCode(), true);
  reponse = { statut: 401, corps: { erreur: 'ACCES' } };
  await analyser(page);
  verifier('code refusé : message et champ', [await message(page), await champCode()], ['Code d’accès refusé. Vérifie le code du salon.' + SUITE, true]);
  await page.focus('#code-acces-photo');
  await page.press('#code-acces-photo', 'End');
  for (let i = 0; i < 4; i++) await page.press('#code-acces-photo', 'Backspace');
  verifier('correction lettre par lettre : le champ reste affiché, le focus aussi', [await champCode(), await page.inputValue('#code-acces-photo'), await page.evaluate(() => document.activeElement.id)], [true, 'salon-', 'code-acces-photo']);
  await page.type('#code-acces-photo', 'test');
  verifier('code corrigé, gardé dans le téléphone', await A(page, () => JSON.parse(localStorage.getItem('coupe-studio:acces'))), 'salon-test');
  reponse = { statut: 200, corps: { texte: JSON.stringify({ visage: 'rond' }) } };
  await analyser(page);
  verifier('code accepté : on avance, le profil est rempli', [await ecran(page), (await profil(page)).visage], ['questions', 'rond']);
  await page.goBack();
  verifier('de retour sur l’écran : le code accepté n’est plus demandé', await champCode(), false);

  /* ============ 4c. Photo en pied (facultative), une seule case d'accord ============ */
  console.log('4c. Photo en pied, puis photo du visage : une seule case d’accord, 2 photos dans le même appel');
  await contexte.close();
  ({ contexte, page } = await ouvrir(true, 'salon-test'));
  await page.click('#action-accueil');
  verifier('« Commencer » ouvre Diagnostic · Photo en pied', await ecran(page), 'pied');
  verifier('titre, sous-titre, boutons', [await page.textContent('#titre-pied'), await page.textContent('#ecran-pied .sous-titre'), await page.textContent('#action-pied'), await page.textContent('#passer-pied')],
    ['Photo en pied', 'Debout, avant la cape. Facultative : elle aide à lire son style.', 'Prendre la photo', 'Passer']);
  verifier('la case d’accord est sur cet écran, avant toute photo, texte au pluriel', [await page.isVisible('#accord-pied'), await page.textContent('#texte-consentement-pied'),
    await page.evaluate(() => document.querySelector('#accord-pied').compareDocumentPosition(document.querySelector('#zone-photo-pied')) & Node.DOCUMENT_POSITION_FOLLOWING ? 'avant' : 'après')],
    [true, CONSENTEMENT, 'avant']);
  const dessinVertical = async () => Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 1600;
    const x = c.getContext('2d'); x.fillStyle = '#556677'; x.fillRect(0, 0, 1200, 1600);
    return c.toDataURL('image/jpeg').split(',')[1];
  }), 'base64');
  await page.check('#consentement-pied');
  await page.setInputFiles('#fichier-pied', { name: 'pied.jpg', mimeType: 'image/jpeg', buffer: await dessinVertical() });
  await page.waitForFunction(() => !!window.CoupeStudio.v2.pied);
  verifier('photo en pied : aperçu, « Changer la photo », 1024 px au plus', [await page.isVisible('#apercu-pied'), await page.isVisible('#changer-photo-pied'), await page.textContent('#action-pied'), tailleJpeg((await A(page, () => window.CoupeStudio.v2.pied)).split(',')[1])],
    [true, true, 'Continuer', '768x1024']);
  await page.click('#action-pied');
  verifier('« Continuer » : photo du visage ; accord déjà donné, la case n’y est plus', [await ecran(page), await page.isVisible('#accord-photo')], ['photo', false]);
  await photo(page);
  reponse = { statut: 200, corps: { texte: JSON.stringify({ visage: 'ovale', style: 'Veste en cuir, bottines, silhouette élancée.' }) } };
  const avantPied = recues.length;
  await analyser(page);
  const envoi = recues[recues.length - 1].corps;
  verifier('un seul appel, les 2 photos : le visage (image 1), puis en pied (image 2)', [recues.length - avantPied, envoi.photos.map(tailleJpeg)], [1, ['1024x768', '768x1024']]);
  verifier('le prompt annonce les 2 images', envoi.prompt.includes('Image 1 is a close-up of the face (seated, head straight). Image 2, if present, is a full-length photo (standing, before the cape).'));
  verifier('le style lu sur la photo en pied remplit le profil', [await ecran(page), (await profil(page)).style], ['questions', 'Veste en cuir, bottines, silhouette élancée.']);
  await page.click('#action-questions');
  await page.waitForFunction(() => document.querySelector('#etat-propositions').hidden);
  const props = recues[recues.length - 1].corps;
  verifier('propositions : les 2 photos et le style partent aussi', [props.photos.length, props.prompt.includes('style (in French): Veste en cuir, bottines, silhouette élancée.'), props.prompt.includes('a face close-up and/or a full-length photo, in that order')], [2, true, true]);
  await page.goBack(); await page.goBack(); await page.goBack();
  verifier('retour jusqu’à la photo en pied : photo et case gardées', [await ecran(page), await page.isVisible('#apercu-pied'), await page.isChecked('#consentement-pied')], ['pied', true, true]);
  const n1 = recues.length;
  await page.click('#action-pied');
  await page.click('#action-photo');
  await page.waitForFunction(() => window.CoupeStudio.etat.ecran === 'questions');
  verifier('mêmes photos : pas de 2e analyse', recues.length, n1);
  await page.goBack(); await page.goBack();
  await page.setInputFiles('#fichier-pied', { name: 'pied2.jpg', mimeType: 'image/jpeg', buffer: await dessinVertical() });
  await page.waitForFunction(() => window.CoupeStudio.v2.piedN === 2);
  await page.click('#action-pied');
  await analyser(page);
  verifier('nouvelle photo en pied : nouvelle analyse', recues.length, n1 + 1);
  await contexte.close();

  console.log('4d. « Passer » la photo en pied : la case s’affiche sur l’écran visage, une seule photo part');
  ({ contexte, page } = await ouvrir(true, 'salon-test'));
  await page.click('#action-accueil');
  await page.click('#passer-pied');
  verifier('« Passer » : la case est sur l’écran visage, non cochée', [await ecran(page), await page.isVisible('#accord-photo'), await page.isChecked('#consentement'), await page.textContent('#texte-consentement')], ['photo', true, false, CONSENTEMENT]);
  await photo(page);
  await page.check('#consentement');
  verifier('cochée : elle reste à l’écran (une seule case, même accord partout)', [await page.isVisible('#accord-photo'), await A(page, () => window.CoupeStudio.v2.consentement)], [true, true]);
  reponse = { statut: 200, corps: { texte: JSON.stringify({ visage: 'rond', style: 'T-shirt blanc.' }) } };
  await analyser(page);
  verifier('sans photo en pied : seule la photo du visage part', recues[recues.length - 1].corps.photos.length, 1);
  await page.goBack(); await page.goBack();
  verifier('retour sur l’écran en pied : la même case, cochée', await page.isChecked('#consentement-pied'), true);
  await contexte.close();

  console.log('4f. Photo en pied seule (visage passé) : elle part aux propositions, sans verdict');
  ({ contexte, page } = await ouvrir(true, 'salon-test'));
  await page.click('#action-accueil');
  await page.check('#consentement-pied');
  await page.setInputFiles('#fichier-pied', { name: 'pied.jpg', mimeType: 'image/jpeg', buffer: await dessinVertical() });
  await page.waitForFunction(() => !!window.CoupeStudio.v2.pied);
  await page.click('#action-pied');
  const avantSeule = recues.length;
  await page.click('#passer-photo');
  verifier('sans photo du visage : pas de pré-diagnostic', [await ecran(page), recues.length - avantSeule], ['questions', 0]);
  reponse = { statut: 200, corps: { texte: JSON.stringify([
    { id: 'quiff', nom: 'Quiff', ligne: '', description_en: '', pourquoi: 'Allure soignée.', verdict: 'faisable', mois: null, technique: null, raison: 'Longueur suffisante.' },
    { id: 'crew-cut', nom: 'Crew cut', ligne: '', description_en: '', pourquoi: 'Simple.', verdict: 'faisable', mois: null, technique: null, raison: 'Rien à attendre.' },
    { id: 'buzz-cut', nom: 'Buzz cut', ligne: '', description_en: '', pourquoi: 'Net.', verdict: 'faisable', mois: null, technique: null, raison: 'Rien à attendre.' }
  ]) } };
  await page.click('#action-questions');
  await page.waitForFunction(() => document.querySelector('#etat-propositions').hidden);
  const seule = recues[recues.length - 1].corps;
  verifier('propositions : la photo en pied part seule', [recues.length - avantSeule, seule.photos.map(tailleJpeg)], [1, ['768x1024']]);
  verifier('pas de verdict sans la photo du visage', [await A(page, () => window.CoupeStudio.etat.propositions.liste.map((x) => !!x.verdict)), await page.$$eval('[data-verdict]', (b) => b.length)], [[false, false, false], 0]);
  await contexte.close();

  console.log('4e. Sans Worker : écran en pied sans case d’accord, rien n’est envoyé');
  ({ contexte, page } = await ouvrir(false));
  await page.click('#action-accueil');
  verifier('pas de case d’accord sans Worker', await page.isVisible('#accord-pied'), false);
  await page.click('#passer-pied');
  verifier('« Passer » : photo du visage', await ecran(page), 'photo');
  await contexte.close();
  ({ contexte, page } = await ouvrir(true, 'salon-test'));

  /* ============ 5. Nouveau client ============ */
  console.log('5. Nouveau client');
  await page.goto(ADRESSE);
  verifier('rechargement : la photo n’est plus là (jamais stockée)', await A(page, () => window.CoupeStudio.v2.selfie), null);
  await page.click('#action-accueil');
  await page.click('#passer-pied');
  await photo(page);
  await page.check('#consentement');
  await page.goBack();
  await page.goBack();
  await page.click('#ecran-accueil [data-nouveau-client]');
  verifier('une photo prise : « Nouveau client » demande confirmation', await page.isVisible('#ecran-accueil [data-confirmer-nouveau]'));
  await page.click('#ecran-accueil [data-confirmer-nouveau]');
  verifier('« Nouveau client » : écran Photo en pied, sans photo ni accord', [await ecran(page), await A(page, () => [window.CoupeStudio.v2.selfie, window.CoupeStudio.v2.pied]), await page.isChecked('#consentement-pied'), await page.textContent('#action-pied')],
    ['pied', [null, null], false, 'Prendre la photo']);
  await contexte.close();

  await navigateur.close();
  await new Promise((r) => serveur.close(r));
  verifier('aucune erreur JavaScript', erreurs.join(' | '), '');
  console.log(echecs === 0 ? '\nPHOTO : ' + reussites + ' vérifications réussies.' : '\nPHOTO : ' + echecs + ' échec(s).');
  process.exit(echecs === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
