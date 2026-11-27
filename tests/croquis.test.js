/* Test de l'écran « Croquis » (27 novembre).
   Le croquis vient de croquis.js (CROQUIS.disponible, CROQUIS.creer) : seul le skin fade est dessiné.
   Vérifie : boutons « Voir le croquis » (Réglages) et « Croquis » (Propositions), contenu de l'écran,
   la hauteur bas / mi / haut qui change le dessin, pas de défilement horizontal à 390 px,
   « Essayer sur le client », retour arrière, coupes sans croquis (« Bientôt »).
   Lancer : node tests/croquis.test.js */
'use strict';
const { FORMATS, VARIANTES, ouvrir, chromium } = require('./outils');

let echecs = 0;
let reussites = 0;
function verifier(nom, obtenu, attendu) {
  const ok = arguments.length === 2 ? obtenu === true : JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (ok) { reussites++; console.log('  OK      ' + nom); return; }
  echecs++;
  console.log('  ÉCHEC   ' + nom + '\n            attendu : ' + JSON.stringify(attendu) + '\n            obtenu  : ' + JSON.stringify(obtenu));
}

(async () => {
  const navigateur = await chromium.launch();
  const toutes = [];
  const format = FORMATS[0]; // 390 px
  const A = (page, f) => page.evaluate(f);
  const ecran = (page) => A(page, () => window.CoupeStudio.etat.ecran);
  /* Les identifiants des motifs changent à chaque dessin (cqN-) : on les retire pour comparer. */
  const dessins = (page) => page.$$eval('#contenu-croquis .croquis-dessin svg', (s) => s.map((x) => x.outerHTML.replace(/cq\d+-/g, '')));
  const variante = VARIANTES.croquis[0];

  /* ============ 1. Depuis Réglages ============ */
  console.log('1. Skin fade : « Voir le croquis » dans Réglages, puis l’écran Croquis');
  let { contexte, page, erreurs } = await ouvrir(navigateur, { theme: 'barber', format, ecran: 'reglages', variante });
  toutes.push(erreurs);
  verifier('Réglages du skin fade : « Voir le croquis » visible', [await page.textContent('#titre-reglages'), await page.isVisible('#voir-croquis')], ['Skin fade', true]);
  await page.click('[data-reglage="hauteur"][data-valeur="bas"]');
  await page.click('#voir-croquis');
  verifier('« Voir le croquis » ouvre l’écran Croquis', await ecran(page), 'croquis');
  verifier('titre et résumé', [await page.textContent('#titre-croquis'), (await page.textContent('#resume-croquis')).length > 0], ['Croquis · Skin fade', true]);
  verifier('2 vues nommées, chacune avec son dessin', await page.$$eval('#contenu-croquis .croquis-vue', (v) => v.map((x) => x.querySelector('figcaption').textContent + ':' + !!x.querySelector('svg'))), ['Profil:true', 'Dos:true']);
  verifier('tableau des paliers (côtés à blanc : la peau, puis 0 à 2)', await page.$$eval('.paliers tbody tr td:first-child', (t) => t.map((x) => x.textContent).join(', ')), 'Peau, 0, 0,5, 1, 1,5, 2');
  verifier('étapes numérotées (liste ordonnée, titre + texte)', await page.$$eval('.etapes-croquis li', (l) => l.length >= 3 && l.every((x) => x.querySelector('b').textContent && x.querySelector('span').textContent)));
  verifier('« À valider » dans un avertissement', await page.$eval('#contenu-croquis .alerte', (a) => a.textContent.includes('À valider') && a.textContent.includes('barber expérimenté')));
  verifier('bouton principal « Essayer sur le client »', await page.textContent('#action-croquis'), 'Essayer sur le client');
  verifier('dessin sans script ni gestionnaire d’événement', await page.$$eval('#contenu-croquis svg', (s) => s.every((x) => !x.querySelector('script') && !/ on[a-z]+=/i.test(x.outerHTML))));
  verifier('couleurs du thème seulement (var(--texte), var(--surface)… ; le masque, invisible, compte à part)', await page.$$eval('#contenu-croquis svg *', (n) => n.filter((x) => !x.closest('mask')).every((x) => ['stroke', 'fill'].every((a) => { const v = x.getAttribute(a); return !v || v === 'none' || /^var\(--|^url\(#/.test(v); }))));
  const bas = await dessins(page);

  console.log('2. La hauteur change le dessin');
  await page.goBack();
  verifier('retour : Réglages, hauteur « Bas » gardée', [await ecran(page), await page.getAttribute('[data-reglage="hauteur"][data-valeur="bas"]', 'aria-pressed')], ['reglages', 'true']);
  await page.click('[data-reglage="hauteur"][data-valeur="mi"]');
  await page.click('#voir-croquis');
  const mi = await dessins(page);
  await page.goBack();
  await page.click('[data-reglage="hauteur"][data-valeur="haut"]');
  await page.click('#voir-croquis');
  const haut = await dessins(page);
  verifier('bas, mi et haut : 3 dessins différents', new Set([bas.join(), mi.join(), haut.join()]).size, 3);
  verifier('le résumé suit la hauteur', (await page.textContent('#resume-croquis')).toLowerCase().includes('haut'));

  console.log('3. Largeur 390 px, Essayer sur le client, retour');
  verifier('pas de défilement horizontal à 390 px', await A(page, () => document.documentElement.scrollWidth <= window.innerWidth));
  verifier('les 2 vues empilées sous 600 px', await page.$$eval('.croquis-vue', (v) => v[1].getBoundingClientRect().top >= v[0].getBoundingClientRect().bottom));
  await page.click('#action-croquis');
  verifier('« Essayer sur le client » : Résultat, coupe gardée', [await ecran(page), await A(page, () => window.CoupeStudio.etat.coupe.id)], ['resultat', 'skin-fade']);
  await page.goBack();
  verifier('retour : le croquis, toujours en hauteur haute', [await ecran(page), (await dessins(page)).join() === haut.join()], ['croquis', true]);
  await page.goBack();
  verifier('retour : Réglages, hauteur « Haut » gardée', [await ecran(page), await page.getAttribute('[data-reglage="hauteur"][data-valeur="haut"]', 'aria-pressed')], ['reglages', 'true']);
  await contexte.close();

  /* ============ 4. À 1280 px, les vues côte à côte ============ */
  ({ contexte, page, erreurs } = await ouvrir(navigateur, { theme: 'salon', format: FORMATS[1], ecran: 'croquis', variante }));
  toutes.push(erreurs);
  verifier('1280 px : les 2 vues côte à côte', await page.$$eval('.croquis-vue', (v) => Math.abs(v[1].getBoundingClientRect().top - v[0].getBoundingClientRect().top) < 1 && v[1].getBoundingClientRect().left > v[0].getBoundingClientRect().right));
  await contexte.close();

  /* ============ 5. Propositions ============ */
  console.log('4. Propositions : « Croquis » actif pour le skin fade, « Bientôt » sinon');
  ({ contexte, page, erreurs } = await ouvrir(navigateur, { theme: 'barber', format, ecran: 'propositions', variante: VARIANTES.propositions.find((v) => v.nom === 'propositions-ia') }));
  toutes.push(erreurs);
  await page.click('[data-proposition="0"]');
  await page.click('#action-propositions');
  verifier('skin fade validé : « Croquis » est un lien actif, sans « Bientôt »', [await page.$eval('#bouton-croquis', (b) => b.tagName + ':' + b.getAttribute('href')), await page.isVisible('#bientot-croquis')], ['A:#croquis', false]);
  await page.click('#bouton-croquis');
  verifier('« Croquis » ouvre le croquis du skin fade', [await ecran(page), await page.textContent('#titre-croquis')], ['croquis', 'Croquis · Skin fade']);
  await page.goBack();
  verifier('retour : Propositions, carte toujours agrandie', [await ecran(page), await page.isVisible('#proposition-choisie')], ['propositions', true]);
  await page.click('[data-changer="1"]');
  await page.click('#action-propositions');
  verifier('coupe hors catalogue : « Croquis » désactivé, « Bientôt »', [await page.isDisabled('#bouton-croquis'), await page.textContent('#bientot-croquis')], [true, 'Bientôt']);
  await page.click('[data-changer="2"]');
  await page.click('#action-propositions');
  verifier('crop texturé : « Bientôt » aussi', [await page.isDisabled('#bouton-croquis'), await page.textContent('#bientot-croquis')], [true, 'Bientôt']);
  await page.click('#action-propositions');
  verifier('Réglages du crop texturé : pas de « Voir le croquis »', [await ecran(page), await page.isVisible('#voir-croquis')], ['reglages', false]);
  await contexte.close();

  /* ============ 6. Écran ouvert sans croquis ============ */
  console.log('5. Écran Croquis sans coupe dessinable');
  ({ contexte, page, erreurs } = await ouvrir(navigateur, { theme: 'barber', format, ecran: 'croquis', variante: VARIANTES.croquis.find((v) => v.nom === 'croquis-indisponible') }));
  toutes.push(erreurs);
  verifier('quiff : message clair, pas de dessin', [await page.textContent('#titre-croquis'), await page.textContent('#resume-croquis'), await page.$$eval('#contenu-croquis > *', (e) => e.length)], ['Croquis', 'Pas de croquis pour cette coupe.', 0]);
  await contexte.close();

  await navigateur.close();
  verifier('aucune erreur JavaScript', [].concat(...toutes).join(' | '), '');
  console.log(echecs === 0 ? '\nCROQUIS : ' + reussites + ' vérifications réussies.' : '\nCROQUIS : ' + echecs + ' échec(s).');
  process.exit(echecs === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
