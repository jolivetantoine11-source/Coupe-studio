/* Coupe Studio — app.js
   Navigation page par page, état unique du client en cours, réglages d'une coupe,
   profil, catalogue personnalisé, catalogue fond, génération des prompts.
   Dépend de catalogue.js, caracteristiques.js, fonds.js, retouche.js et prompts.js.
   Aucun serveur, aucun compte : rien ne quitte le téléphone. */
(function () {
  'use strict';

  var C = window.CATALOGUE;
  var K = window.CARACTERISTIQUES;
  var F = window.FONDS;
  var R = window.RETOUCHE;
  var P = window.PROMPTS;

  /* ===================================================================
     1. Stockage : toujours dans un try/catch. L'appli marche sans.
        localStorage   : mode, coupes personnalisées enregistrées, coupes ajoutées
        sessionStorage : le client en cours
     =================================================================== */
  var CLES = {
    mode: 'coupe-studio:mode',
    enregistrees: 'coupe-studio:recettes', // nom de clé d'origine, gardé pour ne rien perdre
    coupes: 'coupe-studio:coupes',
    session: 'coupe-studio:session',
    acces: 'coupe-studio:acces' // V2 : code d'accès du salon, gardé sur le téléphone
  };
  var MAX_ENREGISTREES = 30;

  /* Si le stockage est bloqué ou plein, les données vivent en mémoire le temps de la visite. */
  var memoire = {};

  function lire(cle, defaut, session) {
    try {
      var brut = window[session ? 'sessionStorage' : 'localStorage'].getItem(cle);
      if (brut !== null) return JSON.parse(brut);
    } catch (e) { /* stockage bloqué ou donnée illisible */ }
    return Object.prototype.hasOwnProperty.call(memoire, cle) ? memoire[cle] : defaut;
  }

  /* Renvoie true si la valeur est gardée dans le navigateur, false si elle ne vit qu'en mémoire. */
  function ecrire(cle, valeur, session) {
    try {
      window[session ? 'sessionStorage' : 'localStorage'].setItem(cle, JSON.stringify(valeur));
      delete memoire[cle];
      return true;
    } catch (e) {
      memoire[cle] = valeur;
      return false;
    }
  }

  /* ===================================================================
     2. État unique
     Tout ce que le coiffeur a choisi pour le client en cours vit ici.
     Changer de page (en avant ou en arrière) ne le modifie jamais :
     seul « Nouveau client » le remet à zéro.
     =================================================================== */
  var ECRANS = ['accueil', 'pied', 'photo', 'questions', 'propositions', 'choix', 'catalogue', 'reglages', 'croquis', 'personnalise', 'resultat', 'fond', 'retouche', 'retouche-ia'];

  var QUESTIONS = [
    { id: 'texture', nom: 'Texture', options: [['lisses', 'Lisses'], ['ondules', 'Ondulés'], ['boucles', 'Bouclés'], ['crepus', 'Crépus']] },
    { id: 'visage', nom: 'Visage', options: [['ovale', 'Ovale'], ['rond', 'Rond'], ['carre', 'Carré'], ['allonge', 'Allongé'], ['coeur', 'Cœur']] },
    /* « Cheveux fins » n'est proposé qu'en salon. */
    { id: 'front', nom: 'Ligne frontale et densité', options: [['normale', 'Normale'], ['golfes-legers', 'Golfes légers'], ['golfes-marques', 'Golfes marqués'], ['clairsemes', 'Clairsemés'], ['chauve', 'Chauve / rasé'], ['fins', 'Cheveux fins', 'salon']] },
    { id: 'longueur', nom: 'Longueur actuelle', options: [['courte', 'Courte'], ['moyenne', 'Moyenne'], ['longue', 'Longue']] },
    { id: 'lunettes', nom: 'Lunettes', options: [['oui', 'Oui'], ['non', 'Non']] }
  ];

  /* Diagnostic · Questions : ce que veut le client (3 questions, une réponse chacune).
     Elles serviront aux propositions (étape 3). */
  var ENVIES = [
    { id: 'changement', nom: 'Changement', options: [['rafraichir', 'Rafraîchir'], ['evoluer', 'Faire évoluer'], ['changer', 'Changer complètement']] },
    { id: 'transformation', nom: 'Transformation', options: [['longueur', 'Longueur'], ['forme', 'Forme et volume'], ['couleur', 'Couleur']] },
    { id: 'habitudes', nom: 'Habitudes', options: [['aucun', 'Aucun coiffage'], ['cinq', '5 min'], ['dix', 'Plus de 10 min']] }
  ];

  function enviesVides() {
    return { changement: null, transformation: null, habitudes: null };
  }

  /* Lignes du résumé du pré-diagnostic : les questions du profil, puis peau et yeux. */
  var LIGNES_IA = [
    { id: 'peau', nom: 'Peau', options: [['claire', 'Claire'], ['mate', 'Mate'], ['foncee', 'Foncée']] },
    { id: 'yeux', nom: 'Yeux', options: [['clairs', 'Clairs'], ['fonces', 'Foncés']] }
  ];

  /* Ce que le pré-diagnostic (photo) ajoute au profil. Aucune règle ne s'en sert encore :
     ils serviront aux questions et aux propositions (parcours « Diagnostic d'abord »). */
  var PROFIL_IA = { peau: ['claire', 'mate', 'foncee'], yeux: ['clairs', 'fonces'] };
  var PHRASE_IA_MAX = 200;

  function profilVide() {
    return { texture: null, visage: null, front: null, longueur: null, lunettes: null, peau: null, yeux: null, style: null, remarque: null };
  }

  function retoucheVide() {
    return { outil: 'luminosite', luminosite: 0, contraste: 0, chaleur: 0, nb: false, format: 'original', montage: false };
  }

  /* Le client en cours, vide. */
  function clientVide() {
    return {
      profil: profilVide(),
      profilIa: false,        // le profil vient du pré-diagnostic de la photo (résumé modifiable)
      envies: enviesVides(),  // les 3 réponses de « Diagnostic · Questions »
      propositions: { cle: '', source: null, liste: [], erreur: '', choisie: null, validee: false, diagnostic: null }, // « Diagnostic · Propositions »
      coupe: null,            // la coupe choisie (catalogue ou coupe ajoutée)
      reglages: null,         // ses réglages
      reglagesParCoupe: {},   // les réglages de chaque coupe déjà réglée pour ce client
      avecCoupe: true,        // la coupe sert-elle de départ ? (« Coupe de départ » du Catalogue personnalisé)
      caracteristiques: [],   // caractéristiques choisies (ids)
      couleurLibre: '',       // texte de « Couleur libre »
      reference: false,       // « J'ai une photo de référence »
      fiche: 'barber',        // fiche voulue quand ni le mode ni la coupe ne le disent
      retouche: retoucheVide(),                        // retouches sans IA
      retoucheIa: { choix: [], couleur: 'bleu-gris' }  // retouches IA
    };
  }

  var etat = clientVide();
  etat.mode = null;       // null (thème neutre), 'barber' ou 'salon'
  etat.ecran = 'accueil';

  /* Photos du Catalogue fond : en mémoire seulement, jamais stockées ni envoyées. */
  var photos = { apres: null, avant: null, urlApres: null, urlAvant: null, urlFinale: null };

  /* ===================================================================
     3. Outils
     =================================================================== */
  function copie(objet) {
    var c = {};
    for (var k in objet) { if (Object.prototype.hasOwnProperty.call(objet, k)) c[k] = objet[k]; }
    return c;
  }

  /* Crée un élément. Le texte passe toujours par textContent : rien de saisi n'est interprété. */
  function el(balise, attributs, enfants) {
    var n = document.createElement(balise);
    for (var k in attributs) {
      if (!Object.prototype.hasOwnProperty.call(attributs, k)) continue;
      var v = attributs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'texte') n.textContent = v;
      else if (k === 'svg') n.innerHTML = v; // uniquement des tracés constants du code
      else n.setAttribute(k, v === true ? '' : v);
    }
    (enfants || []).forEach(function (e) {
      if (e === null || e === undefined || e === false) return;
      n.appendChild(typeof e === 'string' ? document.createTextNode(e) : e);
    });
    return n;
  }

  function vider(noeud) {
    while (noeud.firstChild) noeud.removeChild(noeud.firstChild);
  }

  function $(selecteur, racine) {
    return (racine || document).querySelector(selecteur);
  }

  function tous(selecteur, racine) {
    return Array.prototype.slice.call((racine || document).querySelectorAll(selecteur));
  }

  function texteCourt(valeur, max) {
    if (typeof valeur !== 'string') return '';
    return valeur.replace(/\s+/g, ' ').trim().slice(0, max);
  }

  /* Remplace un repère (X ou Y) sans interpréter la valeur insérée. */
  function inserer(modele, repereTexte, valeur) {
    return modele.split(repereTexte).join(String(valeur));
  }

  function sansDoublons(liste) {
    return liste.filter(function (x, i) { return liste.indexOf(x) === i; });
  }

  var ICONE_COCHE = '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12L10 17L19 7"/></svg>';

  function boutonChoix(texte, attributs) {
    var a = { type: 'button', 'class': 'choix', 'aria-pressed': 'false', texte: texte };
    for (var k in attributs) { if (Object.prototype.hasOwnProperty.call(attributs, k)) a[k] = attributs[k]; }
    return el('button', a);
  }

  /* Un bloc « étiquette + boutons à bascule ». */
  function blocChoix(id, nom, boutons) {
    return el('div', { id: 'bloc-' + id }, [
      el('span', { 'class': 'etiquette', id: 'etiquette-' + id, texte: nom }),
      el('div', { 'class': 'groupe', role: 'group', 'aria-labelledby': 'etiquette-' + id }, boutons)
    ]);
  }

  function alerte(titre, texte) {
    return el('div', { 'class': 'alerte' }, [
      titre ? el('b', { texte: titre }) : null,
      el('span', { 'class': titre ? 'discret' : null, texte: texte })
    ]);
  }

  /* ===================================================================
     4. Coupes : catalogue + coupes ajoutées
     =================================================================== */
  function coupeDuCatalogue(id) {
    for (var i = 0; i < C.coupes.length; i++) { if (C.coupes[i].id === id) return C.coupes[i]; }
    return null;
  }

  /* Vérifie une coupe ajoutée (venue du stockage ou d'un lien partagé). */
  function validerCoupePerso(o) {
    if (!o || typeof o !== 'object') return null;
    var nom = texteCourt(o.nom, 40);
    var ligne = texteCourt(o.ligne, 200);
    if (!nom || !ligne) return null;
    if (o.mode !== 'barber' && o.mode !== 'salon') return null;
    var id = typeof o.id === 'string' && /^perso-[a-z0-9]{1,20}$/.test(o.id) ? o.id : 'perso-partagee';
    return { id: id, perso: true, mode: o.mode, fr: nom, ligne: ligne, desc: texteCourt(o.en, 400), sil: 'perso', recette: {} };
  }

  function coupesPerso() {
    var liste = lire(CLES.coupes, []);
    if (!Array.isArray(liste)) return [];
    return liste.map(validerCoupePerso).filter(Boolean);
  }

  function trouverCoupe(id) {
    var c = coupeDuCatalogue(id);
    if (c) return c;
    var perso = coupesPerso();
    for (var i = 0; i < perso.length; i++) { if (perso[i].id === id) return perso[i]; }
    return etat.coupe && etat.coupe.id === id ? etat.coupe : null;
  }

  function coupeVersDonnees(c) {
    if (!c) return null;
    return c.perso ? { id: c.id, nom: c.fr, ligne: c.ligne, en: c.desc, mode: c.mode } : c.id;
  }

  function coupeDepuisDonnees(x) {
    return typeof x === 'string' ? coupeDuCatalogue(x) : validerCoupePerso(x);
  }

  /* Les coupes affichées : 12 du mode actif (ou 6 + 6 en thème neutre), puis les coupes ajoutées. */
  function coupesDuMode() {
    return C.ordre[etat.mode || 'neutre'].map(coupeDuCatalogue);
  }

  function coupesAffichees() {
    var perso = coupesPerso().filter(function (c) { return !etat.mode || c.mode === etat.mode; });
    return coupesDuMode().concat(perso);
  }

  /* ===================================================================
     5. Réglages d'une coupe : valeurs par défaut, résumé français, description anglaise
     =================================================================== */
  function reglagesParDefaut(coupe) {
    var r = copie(C.base[coupe.mode]);
    for (var k in coupe.recette) { if (Object.prototype.hasOwnProperty.call(coupe.recette, k)) r[k] = coupe.recette[k]; }
    return r;
  }

  function reglage(coupe, id) {
    var liste = C.reglages[coupe.mode];
    for (var i = 0; i < liste.length; i++) { if (liste[i].id === id) return liste[i]; }
    return null;
  }

  function option(g, valeur) {
    for (var i = 0; i < g.options.length; i++) { if (g.options[i].v === valeur) return g.options[i]; }
    return null;
  }

  /* Repère de longueur (menton, épaules…) qui correspond à une longueur en cm. */
  function repere(g, cm) {
    for (var i = 0; i < g.reperes.length; i++) { if (cm <= g.reperes[i].jusqua) return g.reperes[i]; }
    return g.reperes[g.reperes.length - 1];
  }

  /* Texte d'un réglage pour sa valeur actuelle : { en, fr }, ou null s'il est vide. */
  function texteReglage(g, r) {
    var v = r[g.id];
    if (v === null || v === undefined) return null;
    if (g.type === 'curseur') return { en: inserer(g.en, 'X', v), fr: inserer(g.res, 'X', v) };
    if (g.type === 'longueur') {
      var rp = repere(g, v);
      return { en: inserer(inserer(g.en, 'Y', v), 'X', rp.en), fr: inserer(inserer(g.res, 'Y', v), 'X', rp.res) };
    }
    var o = option(g, v);
    if (!o) return null;
    if (o.libre) {
      if (!r.couleurAutre) return { en: '', fr: '' };
      return { en: inserer(o.en, 'X', r.couleurAutre), fr: inserer(o.res, 'X', r.couleurAutre) };
    }
    return { en: o.en, fr: o.res };
  }

  /* ===================================================================
     6. Caractéristiques (Catalogue personnalisé)
     =================================================================== */
  function caracteristique(id) {
    for (var i = 0; i < K.categories.length; i++) {
      var liste = K.categories[i].liste;
      for (var j = 0; j < liste.length; j++) { if (liste[j].id === id) return liste[j]; }
    }
    return null;
  }

  /* Une seule caractéristique par groupe exclusif : la première rencontrée est gardée.
     Protège aussi contre un lien partagé ou une mémoire qui en contiendrait deux. */
  function validerCaracteristiques(liste) {
    if (!Array.isArray(liste)) return [];
    var propre = [];
    liste.forEach(function (id) {
      if (typeof id !== 'string' || !caracteristique(id) || propre.indexOf(id) >= 0) return;
      if (propre.some(function (autre) { return K.conflit(id, autre); })) return;
      propre.push(id);
    });
    return propre;
  }

  /* Les caractéristiques choisies qui comptent, dans l'ordre du catalogue.
     « Couleur libre » sans texte ne compte pas. */
  function caracteristiquesActives(x) {
    var liste = [];
    K.categories.forEach(function (categorie) {
      categorie.liste.forEach(function (c) {
        if (x.caracteristiques.indexOf(c.id) < 0) return;
        if (c.libre && !x.couleurLibre) return;
        liste.push(c);
      });
    });
    return liste;
  }

  function texteCaracteristique(c, x) {
    if (c.libre) return { en: inserer(c.en, 'X', x.couleurLibre), fr: c.res + ' ' + x.couleurLibre };
    return { en: c.en, fr: c.res || c.fr.toLowerCase() };
  }

  /* ===================================================================
     7. La coupe personnalisée, emplacement par emplacement
     Une « création » = { coupe, reglages, caracteristiques, couleurLibre }.
     Dans chaque emplacement (zone.part, voir catalogue.js), la valeur la plus précise
     REMPLACE les autres :  caractéristique choisie > réglage modifié > texte de la coupe.
     Rien ne s'ajoute en vrac à la fin : deux consignes contraires ne peuvent pas
     cohabiter dans une même zone.
     =================================================================== */
  function creation() {
    var avec = etat.avecCoupe && !!etat.coupe;
    return {
      coupe: avec ? etat.coupe : null,
      reglages: avec ? etat.reglages : null,
      caracteristiques: etat.caracteristiques,
      couleurLibre: etat.couleurLibre
    };
  }

  /* Compose la coupe. Renvoie :
       slots     : { 'sides.style': [{ en, fr }], … }  (fr null : texte de la coupe, absent du résumé)
       remplaces : { idDuReglage: caractéristique qui le remplace } */
  function composer(x) {
    var slots = {};
    var remplaces = {};
    var actives = caracteristiquesActives(x);
    var parSlot = {};
    var effaces = {};
    actives.forEach(function (c) {
      (parSlot[c.slot] = parSlot[c.slot] || []).push(c);
      (c.efface || []).forEach(function (slot) { if (!effaces[slot]) effaces[slot] = c; });
    });

    /* 1. Le texte de la coupe. */
    if (x.coupe && x.coupe.zones) {
      Object.keys(x.coupe.zones).forEach(function (slot) { slots[slot] = [{ en: x.coupe.zones[slot], fr: null, choix: false }]; });
    }

    /* 2. Les réglages : un réglage modifié remplace le texte de la coupe dans son emplacement. */
    var degrade = x.coupe ? C.texteDegrade(x.coupe, x.reglages) : null;
    if (x.coupe) {
      var base = reglagesParDefaut(x.coupe);
      C.reglages[x.coupe.mode].forEach(function (g) {
        var remplacant = (parSlot[g.slot] && parSlot[g.slot][0]) || effaces[g.slot] || null;
        if (!remplacant) {
          actives.forEach(function (c) {
            if (!remplacant && c.exclutReglage && (c.exclutReglage[g.id] || []).indexOf(x.reglages[g.id]) >= 0) remplacant = c;
          });
          if (remplacant) slots[g.slot] = [];
        }
        if (remplacant) { remplaces[g.id] = remplacant; return; }
        /* Côtés en dégradé : écrits d'un bloc plus bas (hauteur, skin fade ou fade, sabots). */
        if (degrade && (g.slot === 'sides.style' || g.slot === 'sides.guard')) return;
        if (g.siDegrade) return;
        var t = texteReglage(g, x.reglages);
        if (!t) return;
        var toujours = g.toujours || g.type !== 'choix'; // les mesures (sabot, dessus, longueur) figurent toujours dans le résumé
        if (x.reglages[g.id] !== base[g.id]) {
          slots[g.slot] = t.en || t.fr ? [{ en: t.en, fr: t.fr || null, choix: true }] : [];
        } else if (slots[g.slot] && slots[g.slot].length) {
          if (toujours) slots[g.slot][0].fr = t.fr;
        } else if (t.en) {
          slots[g.slot] = [{ en: t.en, fr: toujours ? t.fr : null, choix: false }];
        }
      });
    }

    /* Côtés en dégradé, s'ils ne sont pas remplacés par une caractéristique :
       « <low|mid|high> <skin fade|fade>, from guard X at the bottom to guard Y at the top ». */
    if (degrade) {
      var styleModifie = ['cotes', 'hauteur'].some(function (id) { return x.reglages[id] !== base[id]; });
      if (!remplaces.cotes && !remplaces.hauteur) slots['sides.style'] = [{ en: degrade.style.en, fr: styleModifie ? degrade.style.fr : null, choix: styleModifie }];
      if (!remplaces.sabot) slots['sides.guard'] = [{ en: degrade.guard.en, fr: degrade.guard.fr, choix: x.reglages.sabot !== base.sabot }];
    }

    /* 3. Les caractéristiques remplacent tout le reste dans leur emplacement. */
    Object.keys(parSlot).forEach(function (slot) {
      slots[slot] = parSlot[slot].map(function (c) { var t = texteCaracteristique(c, x); t.choix = true; return t; });
    });
    Object.keys(effaces).forEach(function (slot) { if (!parSlot[slot]) slots[slot] = []; });
    return { slots: slots, remplaces: remplaces };
  }

  /* Les morceaux d'une zone, dans l'ordre de ses emplacements. */
  function entreesZone(slots, zone) {
    var entrees = [];
    zone.parts.forEach(function (part) { (slots[zone.id + '.' + part] || []).forEach(function (e) { entrees.push(e); }); });
    return entrees;
  }

  function zoneBarbe() {
    for (var i = 0; i < C.zones.length; i++) { if (C.zones[i].id === 'beard') return C.zones[i]; }
    return null;
  }

  /* « Barbe seule » : choisie dans le groupe Barbe, et une barbe est bien décrite. */
  function barbeSeule(x) {
    if (!x.coupe || x.coupe.mode !== 'barber' || !x.reglages || x.reglages.barbeSeule !== true) return false;
    return entreesZone(composer(x).slots, zoneBarbe()).some(function (e) { return e.en; });
  }

  /* Vrai si rien n'est à générer. */
  function creationVide(x) {
    if (x.coupe) return false;
    var slots = composer(x).slots;
    return !Object.keys(slots).some(function (k) { return slots[k].some(function (e) { return e.en; }); });
  }

  function sansPointFinal(texte) {
    return String(texte).replace(/[\s.]+$/, '');
  }

  var FRONT_PAR_DEFAUT = 'no fringe, no bangs, no curtain bangs, forehead uncovered as in the original';

  /* Golfes marqués, clairsemés ou chauve (série contrôle, 16 novembre) : la ligne Density vient juste
     après le nom de la coupe, Front est forcé à FRONT_PAR_DEFAUT et la longueur du dessus devient
     TOP_DENSITE. */
  var DENSITE_FAIBLE = ['golfes-marques', 'clairsemes', 'chauve'];
  var DENSITE = 'Density: use only the existing hair; keep the original thin density and receding hairline, scalp visible as in the original';
  var TOP_DENSITE = 'kept at the current length, no added volume';

  function densiteFaible(profil) {
    return !!profil && DENSITE_FAIBLE.indexOf(profil.front) >= 0;
  }

  function chauve(profil) {
    return !!profil && profil.front === 'chauve';
  }

  /* [COUPE] du prompt image :
     « <nom anglais>. Length: … Sides: … Top: … Front: … Neckline: … Color: … Beard: … »
     Seules les zones qui ont une valeur sont écrites. Pas de point final : le prompt en a un. */
  function descAnglaise(x, sansCouleur, sansTexture) {
    var slots = composer(x).slots;
    var faible = densiteFaible(x.profil || etat.profil);
    var ligne = function (zone) {
      var en = entreesZone(slots, zone).map(function (e) { return e.en; }).filter(Boolean);
      return en.length ? zone.en + ': ' + sansDoublons(en).join(', ') : null;
    };
    if (barbeSeule(x)) return [ligne(zoneBarbe())].concat(faible ? [DENSITE] : []).join('. ');
    if (faible) {
      /* Densité faible : pas de frange, dessus gardé à sa longueur, sans volume ajouté.
         Le buzz cut (coupe sans longueur) garde sa tondeuse : c'est sa définition, et il ne rallonge rien.
         Un coiffage du dessus « avec volume » contredirait « no added volume » : il est retiré. */
      slots['front.style'] = [{ en: FRONT_PAR_DEFAUT, fr: null }];
      slots['front.extra'] = [];
      if (!(x.coupe && x.coupe.sansLongueur)) slots['top.length'] = [{ en: TOP_DENSITE, fr: null }];
      slots['top.style'] = (slots['top.style'] || []).filter(function (e) { return !/volum/i.test(e.en || ''); });
    }
    var tete = 'Custom haircut';
    if (x.coupe) tete = x.coupe.perso ? x.coupe.fr + ': ' + sansPointFinal(x.coupe.desc || x.coupe.ligne) : C.nomCoupe(x.coupe, x.reglages).en;
    /* Front toujours écrit (décision du 15 novembre) : sans frange ni mèche choisie, on le dit
       explicitement, pour que Gemini n'en invente pas. */
    return [sansPointFinal(tete)].concat(faible ? [DENSITE] : [], C.zones.map(function (zone) {
      if (sansCouleur && zone.id === 'color') return null; // la couleur a son étape à elle
      if (sansTexture && zone.id === 'texture') return null; // la texture aussi
      return ligne(zone) || (zone.id === 'front' ? zone.en + ': ' + FRONT_PAR_DEFAUT : null);
    }).filter(Boolean)).join('. ');
  }

  /* Résumé français en une ligne, dans l'ordre des zones,
     ex. « Skin fade, sabot 0,5, dessus 5 cm, barbe entretenue ». */
  function resume(x, nomDeLaCoupe) {
    var slots = composer(x).slots;
    var fr = function (zones) {
      var morceaux = [];
      zones.forEach(function (zone) {
        entreesZone(slots, zone).forEach(function (e) { if (e.fr) morceaux.push(e.fr); });
      });
      return sansDoublons(morceaux);
    };
    if (barbeSeule(x)) return 'Barbe seule : ' + fr([zoneBarbe()]).join(', ') + ', cheveux inchangés';
    var morceaux = fr(C.zones);
    if (!x.coupe) return morceaux.length ? 'Coupe personnalisée : ' + morceaux.join(', ') : '';
    var nom = nomDeLaCoupe || C.nomCoupe(x.coupe, x.reglages).fr;
    /* « Dégradé » + « dégradé haut » s'écrit « Dégradé haut ». */
    if (morceaux.length && morceaux[0].indexOf(nom.toLowerCase() + ' ') === 0) nom += morceaux.shift().slice(nom.length);
    return [nom].concat(morceaux).join(', ');
  }

  /* Couleur demandée par l'utilisateur (réglage ou caractéristique), sans « change to »,
     ou null. « Poivre et sel gardé » n'est pas un changement. Sert à l'étape Couleur. */
  function couleurDemandee(x) {
    if (!x.coupe && creationVide(x)) return null;
    if (barbeSeule(x)) return null;
    var zone = C.zones.filter(function (z) { return z.id === 'color'; })[0];
    var changements = entreesZone(composer(x).slots, zone)
      .filter(function (e) { return e.choix === true && /^change to /.test(e.en); })
      .map(function (e) { return e.en.replace(/^change to /, ''); });
    return changements.length ? changements.join(', ') : null;
  }

  /* Texture choisie par l'utilisateur (réglage ou caractéristique), ou null. Sert à l'étape Texture
     (série contrôle, 16 novembre). Le texte par défaut d'une coupe bouclée reste dans le prompt image. */
  function textureDemandee(x) {
    if (!x.coupe && creationVide(x)) return null;
    if (barbeSeule(x)) return null;
    var zone = C.zones.filter(function (z) { return z.id === 'texture'; })[0];
    var choisies = entreesZone(composer(x).slots, zone).filter(function (e) { return e.choix === true && e.en; }).map(function (e) { return e.en; });
    return choisies.length ? choisies.join(', ') : null;
  }

  /* Le prompt image interdit de toucher à la barbe et à la texture. Si l'utilisateur en demande un
     changement (réglage modifié ou caractéristique dans la zone Beard hors barbe seule, ou Texture),
     la ligne d'exception de PROMPTS.md est ajoutée. Le texte par défaut de la coupe (ex. « natural
     curls » du carré bouclé) ne la déclenche jamais.
     Renvoie 'barbe', 'texture', 'barbe-texture' ou null. */
  function changementDemande(x) {
    if (barbeSeule(x)) return null;
    var slots = composer(x).slots;
    var remplie = function (id) {
      var zone = C.zones.filter(function (z) { return z.id === id; })[0];
      return entreesZone(slots, zone).some(function (e) { return e.en && e.choix === true; });
    };
    var barbe = remplie('beard');
    var texture = remplie('texture');
    if (barbe && texture) return 'barbe-texture';
    return barbe ? 'barbe' : (texture ? 'texture' : null);
  }

  /* Texte français qui remplace [COUPE] dans le diagnostic.
     Une coupe ajoutée n'est pas connue de Gemini : on joint sa description. */
  function coupePourDiagnostic(x) {
    if (x.coupe && x.coupe.perso && !barbeSeule(x)) return resume(x, x.coupe.fr + ' (' + x.coupe.ligne + ')');
    return resume(x);
  }

  /* Choisir une coupe : ses réglages déjà faits pour ce client sont retrouvés. */
  function choisirCoupe(coupe) {
    etat.coupe = coupe;
    etat.reglages = etat.reglagesParCoupe[coupe.id] || reglagesParDefaut(coupe);
    etat.reglagesParCoupe[coupe.id] = etat.reglages;
    etat.avecCoupe = true;
    memoriser();
  }

  /* ===================================================================
     8. Mémoire : session en cours, coupes enregistrées, lien partagé
     =================================================================== */
  function validerReglages(coupe, r) {
    var base = reglagesParDefaut(coupe);
    if (!r || typeof r !== 'object') return base;
    var propre = copie(base);
    C.reglages[coupe.mode].forEach(function (g) {
      var v = r[g.id];
      if (g.type === 'choix') {
        if (v === null && base[g.id] === null) propre[g.id] = null;
        else if (typeof v === 'string' && option(g, v)) propre[g.id] = v;
      } else if (typeof v === 'number' && isFinite(v)) {
        propre[g.id] = Math.min(g.max, Math.max(g.min, Math.round(v)));
      }
    });
    if (coupe.mode === 'barber') {
      propre.barbeSeule = r.barbeSeule === true;
      C.accorderDegrade(propre, null);
    }
    if (coupe.mode === 'salon') propre.couleurAutre = texteCourt(r.couleurAutre, 80);
    return propre;
  }

  function validerProfil(p) {
    var propre = profilVide();
    if (!p || typeof p !== 'object') return propre;
    QUESTIONS.forEach(function (q) {
      q.options.forEach(function (o) { if (p[q.id] === o[0]) propre[q.id] = o[0]; });
    });
    Object.keys(PROFIL_IA).forEach(function (k) { if (PROFIL_IA[k].indexOf(p[k]) >= 0) propre[k] = p[k]; });
    ['style', 'remarque'].forEach(function (k) { propre[k] = texteCourt(p[k], PHRASE_IA_MAX) || null; });
    return propre;
  }

  function validerEnvies(e) {
    var propre = enviesVides();
    if (!e || typeof e !== 'object') return propre;
    ENVIES.forEach(function (q) {
      q.options.forEach(function (o) { if (e[q.id] === o[0]) propre[q.id] = o[0]; });
    });
    return propre;
  }

  function validerRetouche(t) {
    var propre = retoucheVide();
    if (!t || typeof t !== 'object') return propre;
    ['luminosite', 'contraste', 'chaleur'].forEach(function (k) {
      if (typeof t[k] === 'number' && isFinite(t[k])) propre[k] = Math.min(50, Math.max(-50, Math.round(t[k])));
    });
    propre.nb = t.nb === true;
    propre.montage = t.montage === true;
    F.formats.forEach(function (f) { if (t.format === f.id) propre.format = f.id; });
    F.sansIa.forEach(function (o) { if (t.outil === o.id) propre.outil = o.id; });
    return propre;
  }

  function validerRetoucheIa(t) {
    var propre = { choix: [], couleur: 'bleu-gris' };
    if (!t || typeof t !== 'object') return propre;
    if (Array.isArray(t.choix)) F.ia.forEach(function (r) { if (t.choix.indexOf(r.id) >= 0) propre.choix.push(r.id); });
    F.couleurs.forEach(function (c) { if (t.couleur === c.id) propre.couleur = c.id; });
    return propre;
  }

  /* La coupe personnalisée en cours, sous forme de données simples (enregistrement, lien partagé).
     Le lien partagé n'emporte pas le profil du client. */
  function versDonnees(avecProfil) {
    var x = creation();
    var d = { v: 2, c: coupeVersDonnees(x.coupe), r: x.reglages ? copie(x.reglages) : null, k: x.caracteristiques.slice(), kl: x.couleurLibre };
    if (avecProfil) d.p = copie(etat.profil);
    return d;
  }

  /* Relit des données (stockage ou lien). Tout est vérifié : une valeur inconnue est ignorée. */
  function depuisDonnees(d) {
    if (!d || typeof d !== 'object') return null;
    var coupe = d.c ? coupeDepuisDonnees(d.c) : null;
    if (d.c && !coupe) return null;
    var x = {
      coupe: coupe,
      reglages: coupe ? validerReglages(coupe, d.r) : null,
      caracteristiques: validerCaracteristiques(d.k),
      couleurLibre: texteCourt(d.kl, 80),
      profil: d.p ? validerProfil(d.p) : null
    };
    return creationVide(x) ? null : x;
  }

  /* Charge une coupe personnalisée enregistrée ou partagée dans le client en cours. */
  function charger(x) {
    if (x.coupe) {
      etat.coupe = x.coupe;
      etat.reglages = x.reglages;
      etat.reglagesParCoupe[x.coupe.id] = x.reglages;
    }
    etat.avecCoupe = !!x.coupe;
    etat.caracteristiques = x.caracteristiques;
    etat.couleurLibre = x.couleurLibre;
    if (x.profil) etat.profil = x.profil;
    etat.reference = false;
    memoriser();
  }

  /* Tout l'état du client part dans sessionStorage à chaque changement :
     un retour arrière ou un rechargement de la page ne perd rien. */
  function memoriser() {
    var parCoupe = {};
    for (var id in etat.reglagesParCoupe) {
      if (Object.prototype.hasOwnProperty.call(etat.reglagesParCoupe, id)) parCoupe[id] = etat.reglagesParCoupe[id];
    }
    ecrire(CLES.session, {
      v: 2,
      p: etat.profil,
      pi: etat.profilIa,
      e: etat.envies,
      pr: etat.propositions,
      c: coupeVersDonnees(etat.coupe),
      r: etat.reglages,
      rp: parCoupe,
      b: etat.avecCoupe,
      k: etat.caracteristiques,
      kl: etat.couleurLibre,
      ref: etat.reference,
      fi: etat.fiche,
      t: etat.retouche,
      ti: etat.retoucheIa
    }, true);
  }

  function restaurer() {
    var d = lire(CLES.session, null, true);
    if (!d || typeof d !== 'object') return;
    etat.profil = validerProfil(d.p);
    etat.profilIa = d.pi === true;
    etat.envies = validerEnvies(d.e);
    etat.propositions = validerPropositions(d.pr);
    var coupe = d.c ? coupeDepuisDonnees(d.c) : null;
    if (coupe) {
      etat.coupe = coupe;
      etat.reglages = validerReglages(coupe, d.r);
    }
    if (d.rp && typeof d.rp === 'object') {
      Object.keys(d.rp).forEach(function (id) {
        var c = trouverCoupe(id);
        if (c) etat.reglagesParCoupe[id] = validerReglages(c, d.rp[id]);
      });
    }
    if (coupe) etat.reglagesParCoupe[coupe.id] = etat.reglages;
    etat.avecCoupe = d.b !== false;
    etat.caracteristiques = validerCaracteristiques(d.k);
    etat.couleurLibre = texteCourt(d.kl, 80);
    etat.reference = d.ref === true;
    etat.fiche = d.fi === 'salon' ? 'salon' : 'barber';
    etat.retouche = validerRetouche(d.t);
    etat.retoucheIa = validerRetoucheIa(d.ti);
  }

  /* Vrai si rien n'a encore été choisi pour ce client. */
  function clientEstVide() {
    var p = etat.profil;
    var t = etat.retouche;
    var profilRenseigne = QUESTIONS.some(function (q) { return p[q.id] !== null; }) ||
      ENVIES.some(function (q) { return etat.envies[q.id] !== null; });
    var retouche = t.luminosite || t.contraste || t.chaleur || t.nb || t.montage || t.format !== 'original';
    return !profilRenseigne && !etat.coupe && etat.caracteristiques.length === 0 && !etat.couleurLibre &&
      !retouche && etat.retoucheIa.choix.length === 0 && !photos.apres && !photos.avant && !v2.selfie && !v2.pied;
  }

  function oublierPhoto(cle) {
    var cleUrl = cle === 'apres' ? 'urlApres' : 'urlAvant';
    if (photos[cleUrl]) { try { window.URL.revokeObjectURL(photos[cleUrl]); } catch (e) { /* sans gravité */ } }
    photos[cle] = null;
    photos[cleUrl] = null;
  }

  /* « Nouveau client » : le seul geste qui remet tout à zéro. Le mode et les coupes enregistrées restent. */
  function nouveauClient() {
    var vide = clientVide();
    for (var k in vide) { if (Object.prototype.hasOwnProperty.call(vide, k)) etat[k] = vide[k]; }
    oublierPhoto('apres');
    oublierPhoto('avant');
    viderV2();
    memoriser();
  }

  function enregistrees() {
    var liste = lire(CLES.enregistrees, []);
    return Array.isArray(liste) ? liste : [];
  }

  /* base64url d'un JSON (UTF-8). */
  function encoder(objet) {
    var octets = new TextEncoder().encode(JSON.stringify(objet));
    var binaire = '';
    for (var i = 0; i < octets.length; i++) binaire += String.fromCharCode(octets[i]);
    return window.btoa(binaire).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decoder(texte) {
    var b64 = texte.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var binaire = window.atob(b64);
    var octets = new Uint8Array(binaire.length);
    for (var i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(octets));
  }

  function dateRelative(horodatage) {
    var jour = 24 * 60 * 60 * 1000;
    var d = new Date(horodatage);
    if (isNaN(d.getTime())) return 'Enregistrée';
    var debutAujourdhui = new Date();
    debutAujourdhui.setHours(0, 0, 0, 0);
    if (d.getTime() >= debutAujourdhui.getTime()) return 'Enregistrée aujourd’hui';
    if (d.getTime() >= debutAujourdhui.getTime() - jour) return 'Enregistrée hier';
    return 'Enregistrée le ' + d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  }

  /* ===================================================================
     9. Navigation : une entrée d'historique par page
     La flèche, le glissement depuis le bord gauche et le bouton retour du
     téléphone font tous la même chose : history.back(). Aucun ne touche à l'état.
     =================================================================== */
  var RENDUS = {};
  var premierAffichage = true;
  var rang = 0; // nombre de pages de l'appli derrière nous dans l'historique

  function ecranDepuisAdresse() {
    var h = (window.location.hash || '').replace(/^#/, '');
    return ECRANS.indexOf(h) >= 0 && $('#ecran-' + h) ? h : 'accueil';
  }

  /* La page d'où l'on vient logiquement, si l'historique est vide (lien ouvert directement). */
  function parent(ecran) {
    var x = creation();
    switch (ecran) {
      case 'croquis': return 'reglages';
      case 'pied': return 'accueil';
      case 'photo': return 'pied';
      case 'questions': return 'photo';
      case 'propositions': return 'questions';
      case 'choix': return 'propositions';
      case 'reglages': return 'catalogue';
      case 'resultat': return x.coupe ? 'reglages' : 'personnalise';
      case 'retouche':
      case 'retouche-ia': return 'fond';
      case 'accueil': return 'accueil';
      default: return 'choix';
    }
  }

  function appliquerTheme() {
    document.documentElement.setAttribute('data-theme', etat.mode || 'neutre');
  }

  function afficher(ecran) {
    /* En quittant l'écran Photo, le champ du code n'est plus « gardé ouvert » : au retour, il n'est
       demandé que s'il manque ou vient d'être refusé (CLAUDE.md, 4.1b). */
    if (etat.ecran === 'photo' && ecran !== 'photo') v2.codeAffiche = false;
    /* Une seule case d'accord : sur l'écran en pied, ou, si elle n'y a pas été cochée (« Passer »),
       sur l'écran visage. Décidé en arrivant sur l'écran visage, pour qu'elle ne disparaisse pas
       dès qu'on la coche. */
    if (ecran === 'photo' && etat.ecran !== 'photo') v2.caseVisage = !v2.consentement;
    etat.ecran = ecran;
    if (RENDUS[ecran]) RENDUS[ecran]();
    ECRANS.forEach(function (e) {
      var section = $('#ecran-' + e);
      if (section) section.hidden = e !== ecran;
    });
    $('#entete').hidden = ecran === 'accueil';
    var section = $('#ecran-' + ecran);
    var defile = $('.defile', section);
    if (defile) defile.scrollTop = 0;
    if (!premierAffichage) {
      var titre = $('h1', section);
      if (titre) titre.focus({ preventScroll: true });
    }
    premierAffichage = false;
  }

  /* Avancer : affiche la page tout de suite et ajoute une entrée à l'historique. */
  function aller(ecran) {
    if (!$('#ecran-' + ecran)) ecran = 'accueil';
    if (ecran === etat.ecran) { afficher(ecran); return; }
    rang++;
    try {
      window.history.pushState({ rang: rang }, '', '#' + ecran);
    } catch (e) {
      window.location.hash = ecran;
    }
    afficher(ecran);
  }

  /* Reculer d'une page. */
  function retour() {
    if (etat.ecran === 'accueil') return;
    if (rang > 0) { window.history.back(); return; }
    var cible = parent(etat.ecran);
    try { window.history.replaceState({ rang: 0 }, '', '#' + cible); } catch (e) { /* sans gravité */ }
    afficher(cible);
  }

  /* Bouton retour du téléphone, geste natif, flèche : l'historique a bougé, on affiche la page. */
  window.addEventListener('popstate', function (evenement) {
    rang = evenement.state && typeof evenement.state.rang === 'number' ? evenement.state.rang : 0;
    var ecran = ecranDepuisAdresse();
    if (ecran !== etat.ecran) afficher(ecran);
  });

  window.addEventListener('hashchange', function () {
    var ecran = ecranDepuisAdresse();
    if (ecran !== etat.ecran) afficher(ecran);
  });

  $('#retour').addEventListener('click', retour);

  /* Liens internes (boutons principaux, gros boutons) : même chemin que `aller`. */
  document.addEventListener('click', function (evenement) {
    var lien = evenement.target.closest('a[href^="#"]');
    if (!lien) return;
    var cible = lien.getAttribute('href').slice(1);
    if (ECRANS.indexOf(cible) < 0) return;
    evenement.preventDefault();
    aller(cible);
  });

  /* Glissement depuis le bord gauche : retour. Sur iPhone, le geste natif de Safari fait
     déjà reculer l'historique ; on attend donc un instant et on ne recule que si la page
     n'a pas déjà changé. */
  var glissement = null;
  document.addEventListener('touchstart', function (evenement) {
    glissement = null;
    if (etat.ecran === 'accueil' || evenement.touches.length !== 1) return;
    var doigt = evenement.touches[0];
    if (doigt.clientX > 24) return;
    if (evenement.target.closest && evenement.target.closest('input[type="range"]')) return;
    glissement = { x: doigt.clientX, y: doigt.clientY, ecran: etat.ecran };
  }, { passive: true });

  document.addEventListener('touchend', function (evenement) {
    if (!glissement) return;
    var doigt = evenement.changedTouches[0];
    var depart = glissement;
    glissement = null;
    if (doigt.clientX - depart.x < 64 || Math.abs(doigt.clientY - depart.y) > 48) return;
    window.setTimeout(function () { if (etat.ecran === depart.ecran) retour(); }, 80);
  }, { passive: true });

  document.addEventListener('touchcancel', function () { glissement = null; }, { passive: true });

  /* ---- « Nouveau client » : confirmation dans la page, jamais de confirm() ---- */
  function fermerConfirmations() {
    tous('[data-zone-nouveau]').forEach(function (zone) {
      $('[data-nouveau-normal]', zone).hidden = false;
      $('[data-nouveau-confirmation]', zone).hidden = true;
    });
  }

  document.addEventListener('click', function (evenement) {
    var b = evenement.target.closest('button');
    if (!b) return;
    var zone = b.closest('[data-zone-nouveau]');
    if (!zone) return;
    if (b.hasAttribute('data-nouveau-client')) {
      if (clientEstVide()) { aller('pied'); return; }
      $('[data-nouveau-normal]', zone).hidden = true;
      $('[data-nouveau-confirmation]', zone).hidden = false;
      $('[data-confirmer-nouveau]', zone).focus();
    } else if (b.hasAttribute('data-confirmer-nouveau')) {
      nouveauClient();
      fermerConfirmations();
      aller('pied');
    } else if (b.hasAttribute('data-annuler-nouveau')) {
      fermerConfirmations();
      $('[data-nouveau-client]', zone).focus();
    }
  });

  /* ---- Copier un texte (prompts, lien) ---- */
  function selectionner(noeud) {
    if (noeud.select) { noeud.focus(); noeud.select(); return; }
    var plage = document.createRange();
    plage.selectNodeContents(noeud);
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(plage);
  }

  /* Si le presse-papiers est refusé : on sélectionne le texte affiché et on tente
     l'ancienne commande. Renvoie une promesse : true si la copie a réussi. */
  function copier(texte, noeudAffiche) {
    function repli() {
      selectionner(noeudAffiche);
      try { return document.execCommand('copy') === true; } catch (e) { return false; }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(texte).then(function () { return true; }, repli);
      }
    } catch (e) { /* presse-papiers indisponible */ }
    return Promise.resolve(repli());
  }

  /* Change le libellé d'un bouton pendant 1,5 s (« Copié », « Enregistrée »…). */
  function confirmer(bouton, texte) {
    var initial = bouton.getAttribute('data-libelle') || bouton.textContent;
    bouton.setAttribute('data-libelle', initial);
    bouton.textContent = texte;
    window.clearTimeout(bouton.minuterie);
    bouton.minuterie = window.setTimeout(function () { bouton.textContent = initial; }, 1500);
  }

  document.addEventListener('click', function (evenement) {
    var b = evenement.target.closest('[data-copier]');
    if (!b) return;
    var bloc = $('#' + b.getAttribute('data-copier'));
    var message = $('#message-' + b.getAttribute('data-copier'));
    copier(bloc.textContent, bloc).then(function (reussi) {
      message.hidden = reussi;
      if (reussi) confirmer(b, 'Copié');
      else message.textContent = 'Copie refusée par le navigateur. Le texte est sélectionné : copie-le à la main.';
    });
  });

  /* ===================================================================
     10. Accueil
     =================================================================== */
  RENDUS.accueil = function () {
    tous('#ecran-accueil [data-mode]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === etat.mode));
    });
    var liste = $('#liste-creations');
    vider(liste);
    var n = 0;
    enregistrees().forEach(function (donnees, index) {
      var x = depuisDonnees(donnees);
      if (!x) return;
      n++;
      liste.appendChild(el('button', { type: 'button', 'class': 'carte pile', 'data-enregistree': String(index) }, [
        el('span', { 'class': 'carte-titre', texte: resume(x) }),
        el('span', { 'class': 'discret', texte: dateRelative(donnees.date) })
      ]));
    });
    if (n === 0) {
      liste.appendChild(el('p', { 'class': 'discret', texte: 'Aucune pour l’instant. Touche « Enregistrer » sur la page Résultat pour en garder une.' }));
    }
    $('#action-accueil').textContent = clientEstVide() ? 'Commencer' : 'Continuer';
    fermerConfirmations();
  };

  $('#ecran-accueil').addEventListener('click', function (evenement) {
    var boutonMode = evenement.target.closest('[data-mode]');
    if (boutonMode) {
      var mode = boutonMode.getAttribute('data-mode');
      /* Retoucher le mode actif le retire : retour au thème neutre (établissement mixte). */
      etat.mode = etat.mode === mode ? null : mode;
      ecrire(CLES.mode, etat.mode);
      appliquerTheme();
      RENDUS.accueil();
      return;
    }
    var carte = evenement.target.closest('[data-enregistree]');
    if (carte) {
      var x = depuisDonnees(enregistrees()[Number(carte.getAttribute('data-enregistree'))]);
      if (!x) return;
      charger(x);
      aller(x.coupe ? 'reglages' : 'personnalise');
    }
  });

  /* ===================================================================
     11. Profil client (en premier dans le parcours, facultatif)
     =================================================================== */
  /* Le mode qui compte pour une coupe : le sien, sinon celui de l'accueil. */
  function modeDeLaCoupe() {
    return etat.coupe && etat.avecCoupe ? etat.coupe.mode : etat.mode;
  }

  function profilRenseigne() {
    return QUESTIONS.some(function (q) { return etat.profil[q.id] !== null; });
  }

  /* ===================================================================
     Diagnostic · Questions (parcours « Diagnostic d'abord », étape 2)
     En haut, le profil : résumé du pré-diagnostic (une ligne par réponse, un toucher pour la
     corriger) ou, sans pré-diagnostic, les questions de l'ancien profil en boutons compacts.
     Dessous, les 3 questions sur ce que veut le client.
     =================================================================== */
  var ligneOuverte = null; // la ligne du résumé ouverte pour correction

  /* Les questions du profil à montrer : « Cheveux fins » seulement en salon (ou déjà choisi). */
  function optionsVisibles(q) {
    return q.options.filter(function (o) { return !(o[2] && etat.mode === 'barber' && etat.profil[q.id] !== o[0]); });
  }

  function boutonsQuestion(q, source) {
    return optionsVisibles(q).map(function (o) {
      return boutonChoix(o[1], { 'data-question': q.id, 'data-valeur': o[0], 'aria-pressed': String(source[q.id] === o[0]) });
    });
  }

  function libelleValeur(q, valeur) {
    var o = q.options.filter(function (x) { return x[0] === valeur; })[0];
    return o ? o[1] : 'À préciser';
  }

  RENDUS.questions = function () {
    var resume = $('#profil-ia');
    var compact = $('#questions-profil');
    resume.hidden = !etat.profilIa;
    compact.hidden = etat.profilIa;
    vider(compact);
    var lignes = $('#lignes-profil');
    vider(lignes);
    if (etat.profilIa) {
      QUESTIONS.concat(LIGNES_IA).forEach(function (q) {
        var ouverte = ligneOuverte === q.id;
        lignes.appendChild(el('button', { type: 'button', 'class': 'ligne-profil', 'data-ligne': q.id, 'aria-expanded': String(ouverte), 'aria-controls': 'options-' + q.id }, [
          el('span', { 'class': 'discret', texte: q.nom }),
          el('span', { 'class': 'carte-titre', texte: libelleValeur(q, etat.profil[q.id]) })
        ]));
        if (ouverte) lignes.appendChild(el('div', { 'class': 'groupe', id: 'options-' + q.id, role: 'group', 'aria-label': q.nom }, boutonsQuestion(q, etat.profil)));
      });
      var style = etat.profil.style;
      var remarque = etat.profil.remarque;
      $('#style-ia').hidden = !style;
      $('#style-ia').textContent = style ? 'Style : ' + style : '';
      $('#remarque-ia').hidden = !remarque;
      $('#remarque-ia').textContent = remarque || '';
    } else {
      compact.appendChild(el('h2', { texte: 'Le client' }));
      QUESTIONS.forEach(function (q) { compact.appendChild(blocChoix('question-' + q.id, q.nom, boutonsQuestion(q, etat.profil))); });
    }
    var envies = $('#envies');
    vider(envies);
    envies.appendChild(el('h2', { texte: 'Ce qu’il veut' }));
    ENVIES.forEach(function (q) {
      envies.appendChild(blocChoix('envie-' + q.id, q.nom, q.options.map(function (o) {
        return boutonChoix(o[1], { 'data-envie': q.id, 'data-valeur': o[0], 'aria-pressed': String(etat.envies[q.id] === o[0]) });
      })));
    });
  };

  $('#ecran-questions').addEventListener('click', function (evenement) {
    var b = evenement.target.closest('button');
    if (!b) return;
    var valeur = b.getAttribute('data-valeur');
    var id;
    if (b.hasAttribute('data-ligne')) {
      id = b.getAttribute('data-ligne');
      ligneOuverte = ligneOuverte === id ? null : id;
      RENDUS.questions();
      $('#ecran-questions [data-ligne="' + id + '"]').focus();
      return;
    }
    if (b.hasAttribute('data-question')) {
      id = b.getAttribute('data-question');
      etat.profil[id] = etat.profil[id] === valeur ? null : valeur; // retoucher une réponse la retire
      var depuisResume = ligneOuverte === id;
      if (depuisResume) ligneOuverte = null; // corrigée : la ligne se referme
      memoriser();
      RENDUS.questions();
      var cible = depuisResume ? $('#ecran-questions [data-ligne="' + id + '"]') : $('#ecran-questions [data-question="' + id + '"][data-valeur="' + valeur + '"]');
      if (cible) cible.focus();
      return;
    }
    if (b.hasAttribute('data-envie')) {
      id = b.getAttribute('data-envie');
      etat.envies[id] = etat.envies[id] === valeur ? null : valeur;
      memoriser();
      RENDUS.questions();
      $('#ecran-questions [data-envie="' + id + '"][data-valeur="' + valeur + '"]').focus();
    }
  });

  /* ===================================================================
     Diagnostic · Propositions (parcours « Diagnostic d'abord », étape 3)
     Avec le Worker et le code : l'IA propose 3 coupes (PROMPTS.md, 0b), du catalogue ou non.
     Sinon, ou en cas d'erreur : les 3 coupes conseillées par les règles de l'appli (section 7).
     Une proposition choisie et validée devient la coupe du client (catalogue ou coupe personnalisée).
     =================================================================== */
  var EN_PROFIL = {
    visage: ['face', { ovale: 'oval', rond: 'round', carre: 'square', allonge: 'long', coeur: 'heart-shaped' }],
    texture: ['hair texture', { lisses: 'straight', ondules: 'wavy', boucles: 'curly', crepus: 'coily' }],
    front: ['hairline and density', { normale: 'normal', 'golfes-legers': 'slightly receding temples', 'golfes-marques': 'strongly receding temples', clairsemes: 'thinning hair', chauve: 'bald or shaved head', fins: 'fine hair' }],
    longueur: ['current length', { courte: 'short', moyenne: 'medium', longue: 'long' }],
    lunettes: ['glasses', { oui: 'yes', non: 'no' }],
    peau: ['skin', { claire: 'fair', mate: 'tan', foncee: 'dark' }],
    yeux: ['eyes', { clairs: 'light', fonces: 'dark' }]
  };
  var EN_ENVIES = {
    changement: ['change', { rafraichir: 'refresh the current cut', evoluer: 'evolve the current cut', changer: 'change completely' }],
    transformation: ['transformation', { longueur: 'length', forme: 'shape and volume', couleur: 'color' }],
    habitudes: ['daily styling', { aucun: 'no styling', cinq: '5 minutes', dix: 'more than 10 minutes' }]
  };
  var IMPOSSIBLES = {
    chauve: 'bald or shaved head: only a buzz cut or a beard-only change',
    densite: 'thin hair or receding hairline: no fringe, no added volume, keep the current top length'
  };
  var ATTENTE_PROPOSITIONS = 'Recherche des propositions… Cela peut prendre 30 secondes.';
  var propsEnCours = null; // la clé des propositions demandées à l'IA, pendant la demande
  var propsJeton = 0;

  function propositionsVides() {
    return { cle: '', source: null, liste: [], erreur: '', choisie: null, validee: false, diagnostic: null };
  }

  function decrire(table, valeurs) {
    var morceaux = [];
    Object.keys(table).forEach(function (k) {
      var v = valeurs[k];
      if (v && table[k][1][v]) morceaux.push(table[k][0] + ': ' + table[k][1][v]);
    });
    return morceaux;
  }

  /* Le texte de chaque repère du prompt « propositions ». */
  function reperesPropositions() {
    var p = etat.profil;
    var profil = decrire(EN_PROFIL, p);
    if (p.style) profil.push('style (in French): ' + p.style);
    if (p.remarque) profil.push('note (in French): ' + p.remarque);
    var envies = decrire(EN_ENVIES, etat.envies);
    return {
      mode: etat.mode === 'barber' ? 'barbershop' : (etat.mode === 'salon' ? 'hair salon' : 'hair salon or barbershop'),
      profil: profil.join('; ') || 'not specified',
      envies: envies.join('; ') || 'not specified',
      catalogue: coupesDuMode().map(function (c) { return c.id + ': ' + c.en + ' — ' + c.ligne; }).join('\n'),
      impossibles: chauve(p) ? IMPOSSIBLES.chauve : (densiteFaible(p) ? IMPOSSIBLES.densite : 'none')
    };
  }

  /* Ce qui fait changer les propositions : le mode, le profil, les 3 réponses, la V2 active ou non. */
  function clePropositions() {
    var p = etat.profil;
    return JSON.stringify([etat.mode, QUESTIONS.concat(LIGNES_IA).map(function (q) { return p[q.id]; }), p.style, p.remarque,
      ENVIES.map(function (q) { return etat.envies[q.id]; }), v2Active()]);
  }

  /* Pourquoi une coupe locale est proposée : les règles qui la favorisent pour ce client. */
  function pourquoiLocal(coupe) {
    var p = etat.profil;
    var raisons = [];
    REGLES.forEach(function (regle) {
      if (regle.favorise.indexOf(coupe.id) < 0 || regle.reponses.indexOf(p[regle.question]) < 0) return;
      var q = QUESTIONS.filter(function (x) { return x.id === regle.question; })[0];
      var mot = libelleValeur(q, p[regle.question]).toLowerCase();
      var raison = regle.question === 'visage' ? 'visage ' + mot : (regle.question === 'texture' ? 'cheveux ' + mot : mot);
      if (raisons.indexOf(raison) < 0) raisons.push(raison);
    });
    return raisons.length ? 'Convient à : ' + raisons.join(', ') + '.' : 'Parmi les coupes les plus demandées.';
  }

  function propositionCatalogue(coupe, pourquoi) {
    return { id: coupe.id, nom: coupe.fr, ligne: coupe.ligne, en: null, pourquoi: pourquoi || pourquoiLocal(coupe) };
  }

  /* Verdict de faisabilité d'une proposition (PROMPTS.md, 0b), ou null. Il remplace le diagnostic de
     Résultat pour la coupe choisie : il n'a de sens que si la photo du client a été envoyée. */
  var VERDICTS = ['faisable', 'apres_pousse', 'avec_technique'];

  function lireVerdict(o) {
    if (!o || VERDICTS.indexOf(o.verdict) < 0) return null;
    var v = { verdict: o.verdict, mois: null, technique: '', raison: texteCourt(o.raison, 200) };
    if (o.verdict === 'apres_pousse') {
      var mois = Math.round(Number(o.mois));
      v.mois = mois >= 1 && mois <= 36 ? mois : null;
    }
    if (o.verdict === 'avec_technique') v.technique = texteCourt(o.technique, 60);
    return v;
  }

  /* Badge court de la carte : « Faisable », « Après 3 mois de pousse », « Avec lissage ». */
  function badgeVerdict(v) {
    if (v.verdict === 'faisable') return { texte: 'Faisable', alerte: false };
    if (v.verdict === 'apres_pousse') return { texte: v.mois ? 'Après ' + v.mois + ' mois de pousse' : 'Après pousse', alerte: true };
    return { texte: v.technique ? 'Avec ' + v.technique : 'Avec technique', alerte: true };
  }

  /* Le verdict au format du diagnostic (PROMPTS.md, 1) : « VERDICT : … », « RAISON : … ». */
  function texteVerdict(v) {
    var ligne = v.verdict === 'faisable' ? '✅ FAISABLE MAINTENANT'
      : (v.verdict === 'apres_pousse' ? '⏳ FAISABLE APRÈS POUSSE' + (v.mois ? ' (' + v.mois + ' mois)' : '')
        : '⚠️ FAISABLE AVEC TECHNIQUE' + (v.technique ? ' (' + v.technique + ')' : ''));
    return 'VERDICT : ' + ligne + (v.raison ? '\nRAISON : ' + v.raison : '');
  }

  /* Lit le tableau JSON de l'IA. Garde seulement ce qui est possible pour ce client :
     un id du catalogue du mode, ou une coupe hors catalogue complète (nom, description anglaise).
     Tête chauve ou rasée : seulement les coupes sans longueur du catalogue (buzz cut). */
  function lirePropositionsIa(texte, avecPhoto) {
    var t = String(texte || '');
    var debut = t.indexOf('[');
    var fin = t.lastIndexOf(']');
    if (debut < 0 || fin <= debut) return null;
    var brut;
    try { brut = JSON.parse(t.slice(debut, fin + 1)); } catch (e) { return null; }
    if (!Array.isArray(brut)) return null;
    var ids = coupesDuMode().map(function (c) { return c.id; });
    var tete = chauve(etat.profil);
    var vus = {};
    var liste = [];
    brut.forEach(function (o) {
      if (!o || typeof o !== 'object' || liste.length >= 3) return;
      var pourquoi = texteCourt(o.pourquoi, 200);
      var item = null;
      if (typeof o.id === 'string' && ids.indexOf(o.id) >= 0) {
        var c = coupeDuCatalogue(o.id);
        if (tete && !c.sansLongueur) return;
        item = propositionCatalogue(c, pourquoi);
      } else {
        var nom = texteCourt(o.nom, 40);
        var en = sansPointFinal(texteCourt(o.description_en, 400));
        if (!nom || !en || tete) return;
        item = { id: null, nom: nom, ligne: texteCourt(o.ligne, 60) || nom, en: en, pourquoi: pourquoi };
      }
      var verdict = avecPhoto ? lireVerdict(o) : null;
      if (verdict) item.verdict = verdict;
      var cle = (item.id || item.nom).toLowerCase();
      if (vus[cle]) return;
      vus[cle] = true;
      liste.push(item);
    });
    return liste;
  }

  /* Complète jusqu'à 3 avec les propositions locales, sans doublon. */
  function completerPropositions(liste) {
    var dejaLa = liste.map(function (x) { return x.id; });
    propositions(etat.profil).forEach(function (c) {
      if (liste.length < 3 && dejaLa.indexOf(c.id) < 0) liste.push(propositionCatalogue(c));
    });
    return liste;
  }

  /* Le verdict sur la carte : « Faisable » en badge, sinon en avertissement court (comme « Pousse nécessaire »). */
  function badgeDe(item) {
    if (!item.verdict) return null;
    var b = badgeVerdict(item.verdict);
    return el('span', { 'class': b.alerte ? 'risque' : 'badge', 'data-verdict': item.verdict.verdict, texte: b.texte });
  }

  function poserPropositions(cle, source, liste, erreur) {
    etat.propositions = { cle: cle, source: source, liste: liste, erreur: erreur || '', choisie: null, validee: false, diagnostic: null };
    memoriser();
  }

  /* Demande les propositions si elles ne correspondent plus au client (ou n'existent pas encore). */
  function preparerPropositions() {
    var cle = clePropositions();
    if (etat.propositions.cle === cle && etat.propositions.liste.length) return;
    if (propsEnCours === cle) return;
    if (!v2Active()) { poserPropositions(cle, 'local', completerPropositions([]), ''); return; }
    propsEnCours = cle;
    var jeton = ++propsJeton;
    /* Les photos ne partent qu'avec l'accord : le visage puis la photo en pied, ou l'une des deux seule.
       Le verdict de faisabilité se juge sur le visage : il n'est gardé que si la photo du visage part. */
    var photosJointes = v2.consentement ? [v2.selfie, v2.pied].filter(Boolean) : [];
    var avecVisage = !!(v2.consentement && v2.selfie);
    genererTexte(photosJointes, P.propositions(reperesPropositions()), { json: true, recherche: true }).then(function (reponse) {
      var liste = lirePropositionsIa(reponse.texte, avecVisage);
      if (!liste || !liste.length) throw erreurV2('REFUS');
      return liste;
    }).then(function (liste) {
      if (jeton !== propsJeton) return;
      propsEnCours = null;
      poserPropositions(cle, 'ia', completerPropositions(liste), '');
    }, function (e) {
      if (jeton !== propsJeton) return;
      propsEnCours = null;
      var raison = e && e.code ? e.message.replace(SUITE_ERREUR, '') : ERREURS_V2.SERVEUR;
      if (e && e.code === 'REFUS') raison = 'L’IA n’a rien proposé d’utilisable.';
      poserPropositions(cle, 'local', completerPropositions([]), 'Propositions de l’IA indisponibles : ' + raison + ' Voici les conseils de l’appli.');
    }).then(function () {
      if (etat.ecran === 'propositions') RENDUS.propositions();
    });
  }

  /* La coupe d'une proposition : celle du catalogue, ou une coupe personnalisée (comme « Ajouter ma coupe »). */
  function coupeDeProposition(item, i) {
    if (item.id) return coupeDuCatalogue(item.id);
    if (!item.idPerso) item.idPerso = 'perso-ia' + i + Date.now().toString(36).slice(-8);
    return validerCoupePerso({ id: item.idPerso, nom: item.nom, ligne: item.ligne, en: item.en, mode: etat.mode || etat.fiche });
  }

  function validerPropositions(d) {
    var propre = propositionsVides();
    if (!d || typeof d !== 'object' || !Array.isArray(d.liste)) return propre;
    propre.cle = typeof d.cle === 'string' ? d.cle : '';
    propre.source = d.source === 'ia' ? 'ia' : 'local';
    propre.erreur = texteCourt(d.erreur, 300);
    propre.liste = d.liste.slice(0, 3).map(function (o) {
      if (!o || typeof o !== 'object') return null;
      if (typeof o.id === 'string') { var c = coupeDuCatalogue(o.id); return c ? propositionCatalogue(c, texteCourt(o.pourquoi, 200)) : null; }
      var nom = texteCourt(o.nom, 40);
      var en = texteCourt(o.en, 400);
      if (!nom || !en) return null;
      var item = { id: null, nom: nom, ligne: texteCourt(o.ligne, 60) || nom, en: en, pourquoi: texteCourt(o.pourquoi, 200) };
      if (typeof o.idPerso === 'string' && /^perso-[a-z0-9]{1,20}$/.test(o.idPerso)) item.idPerso = o.idPerso;
      return item;
    }).filter(Boolean);
    /* Le verdict de chaque proposition (gardé tel quel s'il est valide). */
    d.liste.slice(0, 3).forEach(function (o, i) {
      var v = o && o.verdict ? lireVerdict(o.verdict) : null;
      if (v && propre.liste[i]) propre.liste[i].verdict = v;
    });
    var dg = d.diagnostic;
    propre.diagnostic = dg && typeof dg.prompt === 'string' && typeof dg.texte === 'string' ? { prompt: dg.prompt, texte: dg.texte.slice(0, 400) } : null;
    propre.choisie = typeof d.choisie === 'number' && d.choisie >= 0 && d.choisie < propre.liste.length ? d.choisie : null;
    propre.validee = propre.choisie !== null && d.validee === true;
    return propre;
  }

  RENDUS.propositions = function () {
    preparerPropositions();
    var pr = etat.propositions;
    var attente = propsEnCours === clePropositions();
    var etatAttente = $('#etat-propositions');
    etatAttente.hidden = !attente;
    etatAttente.textContent = attente ? ATTENTE_PROPOSITIONS : '';
    var m = $('#message-propositions');
    m.hidden = attente || !pr.erreur;
    m.textContent = pr.erreur;
    $('#aide-propositions').hidden = true;
    var zone = $('#liste-propositions');
    vider(zone);
    var b = $('#action-propositions');
    b.textContent = pr.validee ? 'Variantes' : 'Valider ce choix';
    if (attente) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy');
    if (attente) return;
    if (!pr.validee) {
      pr.liste.forEach(function (item, i) {
        zone.appendChild(el('button', { type: 'button', 'class': 'carte coupe', 'data-proposition': String(i), 'aria-pressed': String(pr.choisie === i) }, [
          item.id ? null : el('span', { 'class': 'badge', texte: 'Hors catalogue' }),
          el('span', { 'class': 'coupe-nom', texte: item.nom }),
          el('span', { 'class': 'coupe-ligne', texte: item.ligne }),
          item.pourquoi ? el('span', { texte: item.pourquoi }) : null,
          badgeDe(item)
        ]));
      });
      return;
    }
    var choisie = pr.liste[pr.choisie];
    var details = etat.coupe ? resume(creation()) : '';
    zone.appendChild(el('div', { 'class': 'carte pile-large', id: 'proposition-choisie' }, [
      el('div', { 'class': 'pile' }, [
        choisie.id ? null : el('span', { 'class': 'badge', texte: 'Hors catalogue' }),
        el('h2', { id: 'titre-proposition', tabindex: '-1', texte: choisie.nom }),
        el('span', { 'class': 'coupe-ligne', texte: choisie.ligne }),
        choisie.pourquoi ? el('p', { texte: choisie.pourquoi }) : null,
        badgeDe(choisie),
        choisie.verdict && choisie.verdict.raison ? el('p', { 'class': 'discret', texte: choisie.verdict.raison }) : null,
        details ? el('p', { 'class': 'discret', texte: 'Détails : ' + details }) : null
      ]),
      el('div', { 'class': 'pile' }, [
        /* « Croquis » : actif si croquis.js sait dessiner cette coupe, sinon « Bientôt ». */
        croquisDisponible(etat.coupe)
          ? el('a', { 'class': 'btn-2', href: '#croquis', id: 'bouton-croquis', texte: 'Croquis' })
          : el('button', { type: 'button', 'class': 'btn-2', id: 'bouton-croquis', disabled: true, 'aria-describedby': 'bientot-croquis', texte: 'Croquis' }),
        croquisDisponible(etat.coupe) ? null : el('p', { 'class': 'legende', id: 'bientot-croquis', texte: 'Bientôt' })
      ]),
      el('a', { 'class': 'btn-2', href: '#resultat', id: 'essayer-client', texte: 'Essayer sur le client' })
    ]));
    pr.liste.forEach(function (item, i) {
      if (i === pr.choisie) return;
      zone.appendChild(el('button', { type: 'button', 'class': 'ligne-profil', 'data-changer': String(i) }, [
        el('span', { 'class': 'carte-titre', texte: item.nom }),
        el('span', { 'class': 'discret', texte: 'Changer' })
      ]));
    });
  };

  $('#ecran-propositions').addEventListener('click', function (evenement) {
    var b = evenement.target.closest('button');
    if (!b) return;
    var pr = etat.propositions;
    if (b.hasAttribute('data-proposition')) {
      pr.choisie = parseInt(b.getAttribute('data-proposition'), 10);
      memoriser();
      RENDUS.propositions();
      $('#ecran-propositions [data-proposition="' + pr.choisie + '"]').focus();
      return;
    }
    if (b.hasAttribute('data-changer')) {
      pr.validee = false;
      pr.choisie = parseInt(b.getAttribute('data-changer'), 10);
      memoriser();
      RENDUS.propositions();
      $('#ecran-propositions [data-proposition="' + pr.choisie + '"]').focus();
      return;
    }
    if (b.id !== 'action-propositions' || propsEnCours) return;
    if (pr.validee) { aller('reglages'); return; } // « Variantes » : Réglages, coupe déjà choisie
    if (pr.choisie === null) {
      $('#aide-propositions').textContent = 'Choisis une proposition.';
      $('#aide-propositions').hidden = false;
      return;
    }
    var coupe = coupeDeProposition(pr.liste[pr.choisie], pr.choisie);
    if (!coupe) return;
    choisirCoupe(coupe);
    pr.validee = true;
    /* « 3 appels par client » : le verdict de la proposition sert de diagnostic dans Résultat, tant que
       le prompt du diagnostic (donc la coupe, ses réglages et ses caractéristiques) ne change pas. */
    var item = pr.liste[pr.choisie];
    var diag = etapesResultat().filter(function (e) { return e.id === 'diagnostic'; })[0];
    pr.diagnostic = item.verdict && diag ? { prompt: diag.texte, texte: texteVerdict(item.verdict) } : null;
    memoriser();
    RENDUS.propositions();
    $('#titre-proposition').focus();
  });

  /* ===================================================================
     Croquis (27 novembre) : croquis technique de la coupe choisie, avec ses réglages actuels.
     Le dessin vient de croquis.js (fourni par Antoine) : CROQUIS.disponible(coupe), CROQUIS.creer(coupe, reglages).
     Sans croquis.js, ou s'il échoue, l'appli marche : « Croquis » reste « Bientôt ».
     =================================================================== */
  function croquisDisponible(coupe) {
    var K = window.CROQUIS;
    if (!coupe || !K || typeof K.disponible !== 'function') return false;
    try { return !!K.disponible(coupe); } catch (e) { return false; }
  }

  /* Le SVG du croquis, lu par l'analyseur HTML (qui n'exécute rien et tolère un attribut en double,
     ce que fait croquis.js pour « fill » sur les textes), puis inséré sans rien d'exécutable. */
  function dessinSvg(texte) {
    var doc;
    try { doc = new DOMParser().parseFromString('<!doctype html><body>' + String(texte || ''), 'text/html'); } catch (e) { return null; }
    var racine = doc && doc.body && doc.body.firstElementChild;
    if (!racine || !(racine instanceof window.SVGSVGElement)) return null;
    Array.prototype.slice.call(racine.querySelectorAll('script, foreignObject, iframe, a')).forEach(function (n) { n.parentNode.removeChild(n); });
    [racine].concat(Array.prototype.slice.call(racine.querySelectorAll('*'))).forEach(function (n) {
      Array.prototype.slice.call(n.attributes).forEach(function (at) {
        var nom = at.name.toLowerCase();
        if (nom.indexOf('on') === 0 || ((nom === 'href' || nom === 'xlink:href') && !/^#/.test(at.value))) n.removeAttribute(at.name);
      });
    });
    return document.importNode(racine, true);
  }

  RENDUS.croquis = function () {
    var zone = $('#contenu-croquis');
    vider(zone);
    var c = null;
    if (croquisDisponible(etat.coupe)) {
      try { c = window.CROQUIS.creer(etat.coupe, etat.reglages); } catch (e) { c = null; }
    }
    $('#titre-croquis').textContent = c ? c.titre : 'Croquis';
    $('#resume-croquis').textContent = c ? c.resume : 'Pas de croquis pour cette coupe.';
    if (!c) return;
    zone.appendChild(el('div', { 'class': 'croquis-vues' }, (c.vues || []).map(function (v) {
      var dessin = dessinSvg(v.svg);
      return el('figure', { 'class': 'carte croquis-vue' }, [
        dessin ? el('div', { 'class': 'croquis-dessin' }, [dessin]) : null,
        el('figcaption', { 'class': 'legende', texte: v.nom })
      ]);
    })));
    zone.appendChild(el('div', {}, [
      el('h2', { texte: 'Paliers' }),
      el('table', { 'class': 'paliers' }, [
        el('thead', {}, [el('tr', {}, [el('th', { scope: 'col', texte: 'Palier' }), el('th', { scope: 'col', texte: 'Longueur' })])]),
        el('tbody', {}, (c.legende || []).map(function (l) { return el('tr', {}, [el('td', { texte: l.palier }), el('td', { texte: l.mm })]); }))
      ])
    ]));
    zone.appendChild(el('div', {}, [
      el('h2', { texte: 'Étapes' }),
      el('ol', { 'class': 'etapes-croquis' }, (c.etapes || []).map(function (e) {
        return el('li', {}, [el('b', { texte: e.titre }), el('span', { texte: e.texte })]);
      }))
    ]));
    if (c.aValider) zone.appendChild(alerte('À valider', c.aValider));
  };

  /* ---- Avertissements (CLAUDE.md, section 7) ---- */
  var RANG_LONGUEUR = { courte: 0, moyenne: 1, longue: 2 };
  /* Limites en cm entre courte, moyenne et longue. Barber : longueur du dessus. Salon : longueur totale. */
  var SEUILS_LONGUEUR = { barber: [5, 10], salon: [19, 39] };

  function longueurDemandee(coupe, r) {
    var cm = coupe.mode === 'barber' ? r.dessus : r.longueur;
    if (cm === null || cm === undefined) return coupe.classe || null;
    var seuils = SEUILS_LONGUEUR[coupe.mode];
    return cm <= seuils[0] ? 'courte' : (cm <= seuils[1] ? 'moyenne' : 'longue');
  }

  /* Avertissements complets pour une coupe réglée (page Réglages). `court` sert aux cartes du catalogue. */
  function avertissements(coupe, r, profil) {
    var liste = [];
    /* Barbe seule : les cheveux ne changent pas. */
    if (!coupe || barbeSeule({ coupe: coupe, reglages: r, caracteristiques: etat.caracteristiques, couleurLibre: etat.couleurLibre })) return liste;
    var demandee = longueurDemandee(coupe, r);
    var boucles = profil.texture === 'boucles' || profil.texture === 'crepus';
    if (demandee && profil.longueur && RANG_LONGUEUR[demandee] > RANG_LONGUEUR[profil.longueur]) {
      liste.push({ id: 'pousse', court: 'Pousse nécessaire', titre: 'Pousse', texte: 'Il faut laisser pousser : environ 1 cm par mois.' });
    }
    if (coupe.lisse && boucles) {
      liste.push({ id: 'lissage', court: 'Lissage nécessaire', titre: 'Lissage', texte: 'Le rendu demande un lissage ou un brushing.' });
    }
    if (coupe.front && profil.front === 'golfes-marques') {
      liste.push({ id: 'golfes', court: 'Golfes', titre: 'Golfes marqués', texte: 'Ces coupes dégagent le front : garder du dessus pour couvrir la ligne frontale.' });
    }
    if (profil.longueur === 'longue' && demandee === 'courte') {
      liste.push({ id: 'radical', titre: 'Changement radical', texte: 'Plus de 10 cm coupés : changement radical, plusieurs mois pour revenir en arrière.' });
    }
    if (demandee && profil.longueur && demandee === profil.longueur) {
      liste.push({ id: 'leger', titre: 'Changement léger', texte: 'Le rendu sera peu visible.' });
    }
    if (coupe.mode === 'salon' && profil.front === 'fins' && (r.couches === 'marquees' || coupe.id === 'shag' || coupe.id === 'wolf-cut')) {
      liste.push({ id: 'fins', titre: 'Cheveux fins', texte: 'Garder du volume en haut : une coupe très dégradée aplatit la forme.' });
    }
    if (chauve(profil) && !coupe.sansLongueur) {
      liste.push({ id: 'chauve', titre: 'Impossible sans cheveux', texte: 'Sur une tête chauve ou rasée, seuls le buzz cut et la barbe seule sont possibles.' });
    }
    if (decolorationNecessaire(r, { caracteristiques: etat.caracteristiques, couleurLibre: etat.couleurLibre })) liste.push(ALERTE_DECOLORATION);
    if (profil.lunettes === 'oui') {
      liste.push({ id: 'lunettes', titre: 'Lunettes', texte: 'Vérifie le contour d’oreille avec les lunettes remises.' });
    }
    return liste;
  }

  /* Couleur fantaisie ou fort éclaircissement : sur cheveux foncés, il faut décolorer.
     Le profil ne dit pas la couleur actuelle : l'avertissement le précise. */
  var MOTS_ECLAIRCISSEMENT = /blond|platin|silver|grey|gray|white|ash|ice|pastel|pink|blue|green|purple|violet|lilac|lavender|turquoise|teal|neon|rainbow|bleach|rose|mint|peach/i;

  function decolorationNecessaire(r, x) {
    var libre = [];
    if (r && r.couleur === 'autre' && r.couleurAutre) libre.push(r.couleurAutre);
    var fort = caracteristiquesActives(x).some(function (c) {
      if (c.libre) { libre.push(x.couleurLibre); return false; }
      return c.eclaircit === true;
    });
    return fort || libre.some(function (t) { return MOTS_ECLAIRCISSEMENT.test(t); });
  }

  var ALERTE_DECOLORATION = { id: 'decoloration', titre: 'Décoloration', texte: 'Sur cheveux foncés : nécessite une décoloration, souvent en plusieurs séances.' };

  /* Coupe à risque pour ce client : golfes, lissage nécessaire, pousse nécessaire. */
  function risques(coupe, profil) {
    return avertissements(coupe, reglagesParDefaut(coupe), profil)
      .filter(function (a) { return a.court; })
      .map(function (a) { return a.court; });
  }

  /* ---- Coupes conseillées (CLAUDE.md, section 7) ----
     Règles simples : chaque réponse du profil favorise des coupes (+2 points chacune)
     ou en écarte (retirées de la liste). Une coupe à risque perd 1 point par risque.
     On garde les 3 meilleures du mode actif. À égalité, l'ordre du catalogue départage :
     les plus demandées d'abord. Visage ovale : aucune règle, donc les 3 plus demandées. */
  var REGLES = [
    /* Rond : volume en hauteur, côtés courts. Éviter buzz cut et carré arrondi au menton. */
    { question: 'visage', reponses: ['rond'], favorise: ['quiff', 'crop-texture', 'carre-plongeant', 'long-couches'], ecarte: ['buzz-cut', 'carre-boucle'] },
    /* Carré : adoucir. */
    { question: 'visage', reponses: ['carre'], favorise: ['raie-cote', 'mi-long-flow', 'carre-flou', 'frange-rideau'], ecarte: [] },
    /* Allongé : éviter la hauteur, garder de la largeur. En salon : carré droit et coupes à frange. */
    { question: 'visage', reponses: ['allonge'], favorise: ['crew-cut', 'crop-texture', 'carre-droit', 'frange-rideau', 'shag'], ecarte: ['quiff'] },
    /* Bouclés ou crépus. */
    { question: 'texture', reponses: ['boucles', 'crepus'], favorise: ['degrade-boucle', 'buzz-cut', 'carre-boucle', 'shag'], ecarte: [] },
    /* Golfes marqués. */
    { question: 'front', reponses: ['golfes-marques'], favorise: ['crop-texture', 'buzz-cut', 'crew-cut'], ecarte: ['slick-back', 'quiff'] }
  ];

  function propositions(profil) {
    var points = {};
    var ecartees = {};
    REGLES.forEach(function (regle) {
      if (regle.reponses.indexOf(profil[regle.question]) < 0) return;
      regle.favorise.forEach(function (id) { points[id] = (points[id] || 0) + 2; });
      regle.ecarte.forEach(function (id) { ecartees[id] = true; });
    });
    return coupesDuMode()
      .map(function (c, ordre) { return { coupe: c, points: (points[c.id] || 0) - risques(c, profil).length, ordre: ordre }; })
      .filter(function (x) { return !ecartees[x.coupe.id] && (!chauve(profil) || x.coupe.sansLongueur); })
      .sort(function (a, b) { return b.points - a.points || a.ordre - b.ordre; })
      .slice(0, 3)
      .map(function (x) { return x.coupe; });
  }

  /* ===================================================================
     12. Catalogue coupe
     =================================================================== */
  /* Carte de coupe, en texte : nom, une ligne, badges (« Conseillée », risques). */
  function carteCoupe(c, o) {
    o = o || {};
    var carte = el('button', {
      type: 'button',
      'class': 'carte coupe',
      'data-coupe': c.id,
      'aria-pressed': String(!!etat.coupe && etat.avecCoupe && etat.coupe.id === c.id),
      disabled: !!o.impossible
    }, [
      o.badge ? el('span', { 'class': 'badge', texte: 'Conseillée' }) : null,
      el('span', { 'class': 'coupe-nom', texte: c.fr }),
      el('span', { 'class': 'coupe-ligne', texte: c.ligne })
    ]);
    (o.risques || []).forEach(function (r) { carte.appendChild(el('span', { 'class': 'risque', texte: r })); });
    if (o.impossible) carte.appendChild(el('span', { 'class': 'legende', texte: 'Impossible sans cheveux' }));
    return carte;
  }

  var typeAjout = null; // en thème neutre, la coupe ajoutée doit dire si elle se règle en barber ou en salon

  function fermerAjout() {
    $('#form-ajout').hidden = true;
    $('#form-ajout').reset();
    $('#ajout-erreur').hidden = true;
    $('#ouvrir-ajout').setAttribute('aria-expanded', 'false');
    typeAjout = null;
    tous('#ajout-type [data-type]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
  }

  RENDUS.catalogue = function () {
    var liste = coupesAffichees();
    var ajoutees = liste.length - 12;
    var sousTitre = etat.mode === 'salon' ? '12 coupes salon' : (etat.mode === 'barber' ? '12 coupes barber' : 'Barber et salon');
    if (ajoutees === 1) sousTitre += ', 1 ajoutée';
    if (ajoutees > 1) sousTitre += ', ' + ajoutees + ' ajoutées';
    $('#sous-titre-catalogue').textContent = sousTitre;

    /* Profil rempli : 3 coupes conseillées en haut, et les coupes à risque sont marquées. */
    var avecProfil = profilRenseigne();
    var conseillees = avecProfil ? propositions(etat.profil) : [];
    var zone = $('#conseillees');
    vider(zone);
    conseillees.forEach(function (c) { zone.appendChild(carteCoupe(c, { badge: true, risques: risques(c, etat.profil) })); });
    /* Aucune coupe possible (ex. salon, tête chauve) : pas de titre vide. */
    $('#bloc-conseillees').hidden = !avecProfil || !conseillees.length;
    $('#titre-toutes').hidden = !avecProfil || !conseillees.length;

    /* « Autres coupes » : sans répéter les conseillées. */
    var grille = $('#grille-coupes');
    vider(grille);
    liste.forEach(function (c) {
      if (conseillees.indexOf(c) >= 0) return;
      var impossible = chauve(etat.profil) && !c.sansLongueur; // tête chauve ou rasée : seulement les coupes sans longueur
      grille.appendChild(carteCoupe(c, {
        risques: avecProfil && !impossible ? risques(c, etat.profil) : [],
        impossible: impossible
      }));
    });
    $('#ajout-type').hidden = !!etat.mode;
    fermerAjout();
  };

  $('#ecran-catalogue').addEventListener('click', function (evenement) {
    var carte = evenement.target.closest('[data-coupe]');
    if (!carte) return;
    var c = trouverCoupe(carte.getAttribute('data-coupe'));
    if (!c) return;
    choisirCoupe(c);
    aller('reglages');
  });

  $('#ouvrir-ajout').addEventListener('click', function () {
    var formulaire = $('#form-ajout');
    if (!formulaire.hidden) { fermerAjout(); return; }
    formulaire.hidden = false;
    $('#ouvrir-ajout').setAttribute('aria-expanded', 'true');
    $('#ajout-nom').focus();
    formulaire.scrollIntoView({ block: 'start' });
  });

  $('#annuler-ajout').addEventListener('click', function () {
    fermerAjout();
    $('#ouvrir-ajout').focus();
  });

  $('#ajout-type').addEventListener('click', function (evenement) {
    var b = evenement.target.closest('[data-type]');
    if (!b) return;
    typeAjout = b.getAttribute('data-type');
    tous('#ajout-type [data-type]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
  });

  $('#form-ajout').addEventListener('submit', function (evenement) {
    evenement.preventDefault();
    var nom = texteCourt($('#ajout-nom').value, 40);
    var ligne = texteCourt($('#ajout-ligne').value, 140);
    var mode = etat.mode || typeAjout;
    var erreur = '';
    var fautif = null;
    if (!nom) { erreur = 'Il manque le nom : écris comment tu appelles cette coupe.'; fautif = $('#ajout-nom'); }
    else if (!ligne) { erreur = 'Il manque la description : décris la coupe en une phrase, c’est elle qui part dans le prompt.'; fautif = $('#ajout-ligne'); }
    else if (!mode) { erreur = 'Choisis Barber ou Salon : cela fixe les réglages proposés.'; fautif = $('#ajout-type [data-type]'); }
    if (erreur) {
      $('#ajout-erreur').textContent = erreur;
      $('#ajout-erreur').hidden = false;
      fautif.focus();
      return;
    }
    var nouvelle = { id: 'perso-' + Date.now().toString(36), nom: nom, ligne: ligne, en: texteCourt($('#ajout-en').value, 200), mode: mode };
    var brutes = lire(CLES.coupes, []);
    if (!Array.isArray(brutes)) brutes = [];
    brutes.push(nouvelle);
    ecrire(CLES.coupes, brutes);
    choisirCoupe(validerCoupePerso(nouvelle));
    aller('reglages');
  });

  /* ===================================================================
     13. Réglages d'une coupe
     =================================================================== */
  function blocCurseur(g) {
    return el('div', { id: 'bloc-curseur-' + g.id }, [
      el('label', { 'class': 'etiquette', 'for': 'curseur-' + g.id, texte: g.type === 'longueur' ? 'Longueur en centimètres' : g.nom }),
      el('input', { 'class': 'curseur', type: 'range', id: 'curseur-' + g.id, 'data-curseur': g.id, min: String(g.min), max: String(g.max), step: '1' }),
      el('div', { 'class': 'graduations' }, [
        el('span', { texte: g.min + ' cm' }),
        el('span', { id: 'valeur-' + g.id }),
        el('span', { texte: g.max + ' cm' })
      ])
    ]);
  }

  /* Chaque réglage vit dans une enveloppe : ses contrôles, ou la phrase « Côtés remplacés par : … »
     quand une caractéristique du même emplacement le remplace. */
  function construireReglages() {
    var zone = $('#zone-reglages');
    vider(zone);
    C.reglages[etat.coupe.mode].forEach(function (g) {
      var controles;
      if (g.type === 'curseur') {
        controles = [blocCurseur(g)];
      } else if (g.type === 'longueur') {
        controles = [
          blocChoix(g.id, g.nom, g.reperes.map(function (rp) { return boutonChoix(rp.fr, { 'data-repere': rp.v }); })),
          blocCurseur(g)
        ];
      } else {
        controles = [blocChoix(g.id, g.nom, g.options.map(function (o) {
          return boutonChoix(o.fr, { 'data-reglage': g.id, 'data-valeur': o.v });
        }))];
        if (g.id === 'couleur') {
          controles.push(el('div', { id: 'bloc-couleur-autre' }, [
            el('label', { 'class': 'etiquette', 'for': 'couleur-autre', texte: 'Couleur voulue, en anglais' }),
            el('input', { 'class': 'champ', type: 'text', id: 'couleur-autre', maxlength: '80', lang: 'en', autocomplete: 'off', placeholder: 'copper red' })
          ]));
        }
      }
      var enveloppe = el('div', { 'class': 'pile', id: 'reglage-' + g.id }, [
        el('div', { 'class': 'blocs', 'data-controles': g.id }, controles),
        el('div', { 'class': 'pile', 'data-remplace': g.id, hidden: true }, [
          el('p', { 'class': 'discret', id: 'texte-remplace-' + g.id }),
          el('a', { 'class': 'btn-2', href: '#personnalise', texte: 'Modifier' })
        ])
      ]);
      /* « Barbe seule » : dans le groupe Barbe, sous les styles. */
      if (g.id === 'barbe') {
        enveloppe.appendChild(el('div', { 'class': 'groupe', role: 'group', 'aria-label': 'Barbe seule' }, [
          boutonChoix('Barbe seule (ne pas toucher aux cheveux)', { 'data-barbe-seule': 'oui' })
        ]));
        enveloppe.appendChild(el('p', { 'class': 'alerte', id: 'message-barbe-seule', hidden: true,
          texte: 'Barbe seule : choisis aussi la barbe voulue (au-dessus ou dans le Catalogue personnalisé).' }));
      }
      zone.appendChild(enveloppe);
    });
  }

  /* Met la page en accord avec les réglages : boutons actifs, curseurs, réglages remplacés,
     blocs conditionnels, avertissements, résumé. */
  function synchroniserReglages() {
    var r = etat.reglages;
    var coupe = etat.coupe;
    var x = { coupe: coupe, reglages: r, caracteristiques: etat.caracteristiques, couleurLibre: etat.couleurLibre };
    var remplaces = composer(x).remplaces;
    tous('#zone-reglages [data-reglage]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(r[b.getAttribute('data-reglage')] === b.getAttribute('data-valeur')));
    });
    C.reglages[coupe.mode].forEach(function (g) {
      if (g.siDegrade) $('#reglage-' + g.id).hidden = !C.estDegrade(r);
      var remplacant = remplaces[g.id];
      $('[data-controles="' + g.id + '"]').hidden = !!remplacant;
      $('[data-remplace="' + g.id + '"]').hidden = !remplacant;
      if (remplacant) $('#texte-remplace-' + g.id).textContent = g.nom + ' ' + g.accord + ' par : ' + remplacant.fr.toLowerCase();
      if (g.type === 'choix') return;
      var v = r[g.id];
      var curseur = $('#curseur-' + g.id);
      var texte = g.vide;
      if (v !== null) {
        texte = v + ' cm';
        if (g.type === 'longueur') texte += ', ' + repere(g, v).res;
      }
      curseur.value = String(v === null ? g.depart : v);
      curseur.setAttribute('aria-valuetext', texte);
      $('#valeur-' + g.id).textContent = texte;
      if (g.type === 'longueur') {
        tous('#zone-reglages [data-repere]').forEach(function (b) {
          b.setAttribute('aria-pressed', String(v !== null && repere(g, v).v === b.getAttribute('data-repere')));
        });
      }
    });
    if (coupe.mode === 'barber') {
      $('#zone-reglages [data-barbe-seule]').setAttribute('aria-pressed', String(r.barbeSeule === true));
      $('#message-barbe-seule').hidden = !(r.barbeSeule === true && !barbeSeule(x));
    }
    if (coupe.mode === 'salon') {
      var champ = $('#couleur-autre');
      $('#bloc-couleur-autre').hidden = r.couleur !== 'autre';
      if (document.activeElement !== champ) champ.value = r.couleurAutre;
    }
    var zone = $('#avertissements');
    vider(zone);
    avertissements(coupe, r, etat.profil).forEach(function (a) { zone.appendChild(alerte(a.titre, a.texte)); });
    zone.hidden = !zone.firstChild;
    /* Le résumé de cette page décrit toujours la coupe affichée. */
    $('#resume-reglages').textContent = resume(x);
    memoriser();
  }

  var minuterieSuppression = null;

  RENDUS.reglages = function () {
    var vide = !etat.coupe;
    $('#titre-reglages').textContent = vide ? 'Réglages' : etat.coupe.fr;
    $('#sous-titre-reglages').textContent = vide ? 'Aucune coupe choisie. Choisis-en une dans le catalogue pour la régler.' : 'Règle chaque détail.';
    $('#zone-reglages').hidden = vide;
    $('#avertissements').hidden = vide;
    $('#reglages-secondaires').hidden = vide;
    $('#voir-croquis').hidden = vide || !croquisDisponible(etat.coupe);
    $('#resume-reglages').hidden = vide;
    var action = $('#action-reglages');
    action.textContent = vide ? 'Choisir une coupe' : 'Voir le résultat';
    action.setAttribute('href', vide ? '#catalogue' : '#resultat');
    if (vide) return;
    construireReglages();
    synchroniserReglages();
    var n = etat.caracteristiques.length;
    $('#vers-caracteristiques').textContent = n === 0 ? 'Ajouter des caractéristiques'
      : (n === 1 ? '1 caractéristique ajoutée : modifier' : n + ' caractéristiques ajoutées : modifier');
    window.clearTimeout(minuterieSuppression);
    var supprimer = $('#supprimer-coupe');
    supprimer.hidden = !etat.coupe.perso;
    supprimer.textContent = 'Supprimer cette coupe';
    supprimer.removeAttribute('data-confirmer');
  };

  /* Agir sur cette page (régler, continuer), c'est prendre cette coupe comme coupe de départ.
     Simplement y revenir en arrière ne change rien. */
  $('#ecran-reglages').addEventListener('click', function (evenement) {
    if (!etat.coupe || etat.avecCoupe) return;
    if (!evenement.target.closest('button, a')) return;
    etat.avecCoupe = true;
    memoriser();
  }, true);

  $('#zone-reglages').addEventListener('click', function (evenement) {
    var r = etat.reglages;
    var b = evenement.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-reglage')) {
      var id = b.getAttribute('data-reglage');
      var valeur = b.getAttribute('data-valeur');
      if (r[id] !== valeur) r[id] = valeur;
      /* Retoucher un choix actif le retire, mais seulement si la coupe ne l'imposait pas
         (et jamais le sabot ou la hauteur d'un dégradé, qui en ont besoin). */
      else if (reglagesParDefaut(etat.coupe)[id] === null && !(C.estDegrade(r) && (id === 'sabot' || id === 'hauteur'))) r[id] = null;
      if (id === 'cotes' || id === 'sabot') C.accorderDegrade(r, id);
      if (id === 'cotes' && r.cotes === 'ciseaux') r.sabot = null; // pas de sabot aux ciseaux
    } else if (b.hasAttribute('data-repere')) {
      var g = reglage(etat.coupe, 'longueur');
      var cible = b.getAttribute('data-repere');
      var actif = r.longueur !== null && repere(g, r.longueur).v === cible;
      if (!actif) g.reperes.forEach(function (rp) { if (rp.v === cible) r.longueur = rp.cm; });
      else if (reglagesParDefaut(etat.coupe).longueur === null) r.longueur = null;
    } else if (b.hasAttribute('data-barbe-seule')) {
      r.barbeSeule = r.barbeSeule !== true;
    } else {
      return;
    }
    synchroniserReglages();
  });

  $('#zone-reglages').addEventListener('input', function (evenement) {
    var cible = evenement.target;
    if (cible.hasAttribute('data-curseur')) etat.reglages[cible.getAttribute('data-curseur')] = Number(cible.value);
    else if (cible.id === 'couleur-autre') etat.reglages.couleurAutre = texteCourt(cible.value, 80);
    else return;
    synchroniserReglages();
  });

  /* Suppression d'une coupe ajoutée : deux touches, pour éviter l'erreur. */
  $('#supprimer-coupe').addEventListener('click', function () {
    var bouton = $('#supprimer-coupe');
    if (!bouton.hasAttribute('data-confirmer')) {
      bouton.setAttribute('data-confirmer', '');
      bouton.textContent = 'Touche encore pour supprimer';
      minuterieSuppression = window.setTimeout(function () {
        bouton.removeAttribute('data-confirmer');
        bouton.textContent = 'Supprimer cette coupe';
      }, 3000);
      return;
    }
    window.clearTimeout(minuterieSuppression);
    var id = etat.coupe.id;
    var brutes = lire(CLES.coupes, []);
    if (!Array.isArray(brutes)) brutes = [];
    ecrire(CLES.coupes, brutes.filter(function (c) { return !c || c.id !== id; }));
    delete etat.reglagesParCoupe[id];
    etat.coupe = null;
    etat.reglages = null;
    memoriser();
    aller('catalogue');
  });

  /* ===================================================================
     14. Catalogue personnalisé : magazine de caractéristiques
     =================================================================== */
  /* Conflit en attente : la caractéristique touchée et celles qu'elle contredit.
     En mémoire seulement : ce n'est pas encore un choix. */
  var conflit = null;

  function nomCarac(id) {
    return caracteristique(id).fr;
  }

  /* Messages qui ne bloquent rien. */
  function messagesPersonnalise() {
    var liste = [];
    var x = creation();
    var horsBarbe = caracteristiquesActives(x).filter(function (c) { return c.slot.split('.')[0] !== 'beard'; });
    if (horsBarbe.length && barbeSeule(x)) {
      liste.push('« Barbe seule » est choisi dans les réglages : seules les caractéristiques de barbe partent dans le prompt.');
    }
    if (horsBarbe.length && chauve(etat.profil)) {
      liste.push('Tête chauve ou rasée : seules les caractéristiques de barbe sont possibles. Retire les autres.');
    }
    if (decolorationNecessaire(x.reglages, x)) liste.push(ALERTE_DECOLORATION.texte);
    return liste;
  }

  function synchroniserPersonnalise() {
    tous('#categories [data-caracteristique]').forEach(function (b) {
      var choisie = etat.caracteristiques.indexOf(b.getAttribute('data-caracteristique')) >= 0;
      b.setAttribute('aria-pressed', String(choisie));
      /* Tête chauve ou rasée : seules les caractéristiques de barbe ; une carte déjà choisie reste touchable pour la retirer. */
      var impossible = chauve(etat.profil) && b.getAttribute('data-categorie') !== 'barbe' && !choisie;
      b.disabled = impossible;
      $('.legende', b).hidden = !impossible;
    });
    var champ = $('#couleur-libre');
    $('#bloc-couleur-libre').hidden = etat.caracteristiques.indexOf('couleur-libre') < 0;
    if (document.activeElement !== champ) champ.value = etat.couleurLibre;

    var aUneCoupe = !!etat.coupe;
    $('#bloc-base').hidden = !aUneCoupe;
    if (aUneCoupe) {
      $('#bloc-base [data-base="oui"]').textContent = etat.coupe.fr;
      tous('#bloc-base [data-base]').forEach(function (b) {
        b.setAttribute('aria-pressed', String((b.getAttribute('data-base') === 'oui') === etat.avecCoupe));
      });
    }

    /* Conflit en attente : « Garder X » / « Garder Y ». */
    var zoneConflit = $('#conflit');
    zoneConflit.hidden = !conflit;
    if (conflit) {
      var existantes = conflit.existantes.map(nomCarac);
      $('#texte-conflit').textContent = '« ' + nomCarac(conflit.nouvelle) + ' » et « ' + existantes.join(' » et « ') +
        ' » se contredisent (' + conflit.groupe + '). Laquelle garder ?';
      $('#garder-existantes').textContent = 'Garder ' + existantes.join(' et ');
      $('#garder-nouvelle').textContent = 'Garder ' + nomCarac(conflit.nouvelle);
    }

    var zone = $('#contradictions');
    vider(zone);
    messagesPersonnalise().forEach(function (texte) { zone.appendChild(alerte('', texte)); });
    zone.hidden = !zone.firstChild;
    $('#resume-personnalise').textContent = resume(creation()) || 'Aucune caractéristique choisie.';
    memoriser();
  }

  RENDUS.personnalise = function () {
    conflit = null;
    var zone = $('#categories');
    vider(zone);
    K.categories.forEach(function (categorie) {
      var grille = el('div', { 'class': 'coupes' });
      categorie.liste.forEach(function (c) {
        grille.appendChild(el('button', { type: 'button', 'class': 'carte coupe', 'data-caracteristique': c.id, 'data-categorie': categorie.id, 'aria-pressed': 'false' }, [
          el('span', { 'class': 'coupe-nom', texte: c.fr }),
          el('span', { 'class': 'legende', texte: 'Impossible sans cheveux', hidden: true })
        ]));
      });
      zone.appendChild(el('div', {}, [el('h2', { texte: categorie.nom }), grille]));
      if (categorie.liste.some(function (c) { return c.libre; })) {
        zone.appendChild(el('div', { id: 'bloc-couleur-libre' }, [
          el('label', { 'class': 'etiquette', 'for': 'couleur-libre', texte: 'Couleur voulue, en anglais' }),
          el('input', { 'class': 'champ', type: 'text', id: 'couleur-libre', maxlength: '80', lang: 'en', autocomplete: 'off', placeholder: 'copper red' })
        ]));
      }
    });
    synchroniserPersonnalise();
  };

  /* Toucher une carte : l'ajoute, la retire, ou ouvre un conflit si son groupe est déjà occupé. */
  function toucherCaracteristique(id) {
    var i = etat.caracteristiques.indexOf(id);
    if (i >= 0) { etat.caracteristiques.splice(i, 1); conflit = null; return; }
    var groupe = null;
    var existantes = etat.caracteristiques.filter(function (autre) {
      var g = K.conflit(id, autre);
      if (g && !groupe) groupe = g;
      return !!g;
    });
    if (existantes.length) { conflit = { nouvelle: id, existantes: existantes, groupe: groupe }; return; }
    conflit = null;
    etat.caracteristiques.push(id);
  }

  $('#ecran-personnalise').addEventListener('click', function (evenement) {
    var b = evenement.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-caracteristique')) {
      toucherCaracteristique(b.getAttribute('data-caracteristique'));
    } else if (b.hasAttribute('data-base')) {
      etat.avecCoupe = b.getAttribute('data-base') === 'oui'; // « Aucune » n'efface pas la coupe
    } else if ((b.id === 'garder-nouvelle' || b.id === 'garder-existantes') && conflit) {
      var c = conflit;
      var gardee = b.id === 'garder-nouvelle' ? c.nouvelle : c.existantes[0];
      if (b.id === 'garder-nouvelle') {
        etat.caracteristiques = etat.caracteristiques.filter(function (id) { return c.existantes.indexOf(id) < 0; });
        etat.caracteristiques.push(c.nouvelle);
      }
      conflit = null;
      synchroniserPersonnalise();
      $('#categories [data-caracteristique="' + gardee + '"]').focus();
      return;
    } else {
      return;
    }
    synchroniserPersonnalise();
    if (conflit) $('#garder-existantes').focus();
  });

  $('#ecran-personnalise').addEventListener('input', function (evenement) {
    if (evenement.target.id !== 'couleur-libre') return;
    etat.couleurLibre = texteCourt(evenement.target.value, 80);
    synchroniserPersonnalise();
  });

  /* ===================================================================
     15. Résultat : les prompts à copier dans Gemini
     =================================================================== */
  var ADRESSE_GEMINI = 'https://gemini.google.com/app';

  /* Barber ou salon, pour le diagnostic et la fiche : la coupe le dit, sinon le mode de l'accueil,
     sinon le choix fait sur la page Résultat. */
  function modePrompts(x) {
    if (x.coupe) return x.coupe.mode;
    return etat.mode || etat.fiche;
  }

  /* Les étapes, dans l'ordre : Diagnostic, Image, Texture, Couleur, Fiche (Texture et Couleur si demandées).
     Chaque étape est une donnée complète, prête pour la V2 (CLAUDE.md, section 14) :
       id      : 'diagnostic' | 'image' | 'texture' | 'couleur' | 'fiche'
       texte   : le prompt final, sans marqueur
       joindre : les photos à envoyer avec, dans l'ordre ('selfie', 'reference', 'image-generee')
     En V1, l'écran les affiche ; en V2, l'appli les enverra elle-même (generateImage). */
  function etapesResultat() {
    var x = creation();
    var seule = barbeSeule(x);
    var mode = modePrompts(x);
    var etapes = [{
      id: 'diagnostic', titre: 'Diagnostic', consigne: P.consignes.diagnostic, photo: P.consignes.photo,
      texte: P.diagnostic(coupePourDiagnostic(x), mode), joindre: ['selfie']
    }];
    if (etat.reference) {
      etapes.push({ id: 'image', titre: 'Image', consigne: P.consignes.reference, texte: P.reference(), joindre: ['selfie', 'reference'], apres: P.consignes.apresImage });
    } else {
      etapes.push({
        id: 'image', titre: 'Image',
        consigne: P.consignes.image + (seule ? ' ' + P.consignes.barbeSeule : ''),
        texte: P.image(descAnglaise(x, !!couleurDemandee(x), !!textureDemandee(x)), seule, /^barbe/.test(changementDemande(x) || '') ? 'barbe' : null),
        joindre: ['selfie'], apres: P.consignes.apresImage
      });
    }
    /* Changement de texture puis couleur : chacun son étape, sur la dernière image générée.
       Ordre : Image → Texture → Couleur (série contrôle, 16 novembre). */
    var texture = textureDemandee(x);
    if (texture) {
      etapes.push({ id: 'texture', titre: 'Texture', consigne: P.consignes.texture, texte: P.texture(texture), joindre: ['image-generee'] });
    }
    var couleur = couleurDemandee(x);
    if (couleur) {
      etapes.push({ id: 'couleur', titre: 'Couleur', consigne: P.consignes.couleur, texte: P.couleur(couleur), joindre: ['image-generee'] });
    }
    etapes.push({
      id: 'fiche', titre: 'Fiche', consigne: mode === 'salon' ? P.consignes.ficheSalon : P.consignes.ficheBarber,
      texte: P.fiche(mode), joindre: ['selfie', 'image-generee']
    });
    return etapes;
  }

  function messageResultat(texte) {
    var m = $('#message-resultat');
    m.textContent = texte || '';
    m.hidden = !texte;
  }

  /* Bloc de prompt de la V1 : consigne, prompt, « Copier », « Ouvrir Gemini ». */
  function blocPromptV1(etape, n) {
    return [
      etape.photo ? el('p', { 'class': 'consigne carte-titre', texte: etape.photo }) : null,
      el('p', { 'class': 'consigne', texte: etape.consigne }),
      el('pre', { 'class': 'prompt', id: 'prompt-' + n, tabindex: '0', role: 'group', 'aria-label': 'Prompt de l’étape ' + n, texte: etape.texte }),
      el('div', { 'class': 'rangee' }, [
        el('button', { type: 'button', 'class': 'btn-2', 'data-copier': 'prompt-' + n, texte: 'Copier' }),
        el('a', { 'class': 'btn-2', href: ADRESSE_GEMINI, target: '_blank', rel: 'noopener', texte: 'Ouvrir Gemini' })
      ]),
      etape.apres ? el('p', { 'class': 'consigne discret', texte: etape.apres }) : null,
      el('p', { 'class': 'alerte consigne', id: 'message-prompt-' + n, role: 'alert', hidden: true })
    ];
  }

  /* V1 : chaque carte montre son prompt à copier. V2 (Worker réglé + code saisi) : « Générer ». */
  function construireEtapes() {
    var zone = $('#etapes');
    vider(zone);
    var etapes = etapesResultat();
    var active = v2Active();
    etapes.forEach(function (etape, i) {
      var n = i + 1;
      var contenu = active ? blocGenerationV2(etape, etapes, i) : blocPromptV1(etape, n);
      zone.appendChild(el('div', { 'class': 'carte', 'data-etape': etape.id }, [
        el('p', { 'class': 'etape', texte: 'Étape ' + n + ' · ' + etape.titre })
      ].concat(contenu)));
    });
  }

  /* Avertissements de l'écran Résultat (composant Avertissement). */
  function alertesResultat(x) {
    var liste = [];
    var changement = changementDemande(x);
    if (changement === 'texture' || changement === 'barbe-texture') {
      liste.push({ titre: 'Changement de texture', texte: 'Vérifie que la tête et le visage n’ont pas bougé. Sinon, relance.' });
    }
    var profil = etat.profil;
    var demandee = x.coupe && !barbeSeule(x) ? longueurDemandee(x.coupe, x.reglages) : null;
    if (demandee && profil.longueur && RANG_LONGUEUR[demandee] > RANG_LONGUEUR[profil.longueur]) {
      liste.push({ titre: 'Rallongement', texte: 'Environ 1 cm par mois de pousse. Sinon, extensions.' });
    }
    return liste;
  }

  RENDUS.resultat = function () {
    var x = creation();
    var vide = creationVide(x);
    $('#sous-titre-resultat').textContent = vide
      ? 'Rien à générer pour l’instant. Choisis une coupe ou des caractéristiques.'
      : (v2Active() ? 'Ajoute la photo du client, puis génère chaque étape.' : 'Copie, ouvre Gemini, colle, joins la photo.');
    $('#etapes').hidden = vide;
    $('#bloc-reference').hidden = vide;
    $('#resultat-secondaires').hidden = vide;
    $('#actions-resultat').hidden = !vide;
    $('#bloc-fiche').hidden = vide || !!x.coupe || !!etat.mode;
    messageResultat('');
    $('#lien-partage').hidden = true;
    fermerConfirmations();
    var zoneAlertes = $('#alertes-resultat');
    vider(zoneAlertes);
    if (!vide) alertesResultat(x).forEach(function (a) { zoneAlertes.appendChild(alerte(a.titre, a.texte)); });
    zoneAlertes.hidden = !zoneAlertes.firstChild;
    rendreGeneration(vide);
    if (vide) return;
    construireEtapes();
    tous('#bloc-reference [data-reference]').forEach(function (b) {
      b.setAttribute('aria-pressed', String((b.getAttribute('data-reference') === 'oui') === etat.reference));
    });
    tous('#bloc-fiche [data-fiche]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-fiche') === etat.fiche));
    });
  };

  $('#ecran-resultat').addEventListener('click', function (evenement) {
    var b = evenement.target.closest('button');
    if (!b) return;

    if (b.hasAttribute('data-reference')) {
      etat.reference = b.getAttribute('data-reference') === 'oui';
      memoriser();
      RENDUS.resultat();
      $('#bloc-reference [data-reference="' + (etat.reference ? 'oui' : 'non') + '"]').focus();
      return;
    }

    if (b.hasAttribute('data-fiche')) {
      etat.fiche = b.getAttribute('data-fiche');
      memoriser();
      RENDUS.resultat();
      $('#bloc-fiche [data-fiche="' + etat.fiche + '"]').focus();
      return;
    }

    if (clicV2(b)) return;

    if (b.id === 'enregistrer') {
      var donnees = versDonnees(true);
      var empreinte = JSON.stringify(donnees);
      /* Une coupe déjà enregistrée à l'identique remonte en tête au lieu d'être doublée. */
      var liste = enregistrees().filter(function (e) {
        var sansDate = copie(e);
        delete sansDate.id;
        delete sansDate.date;
        return JSON.stringify(sansDate) !== empreinte;
      });
      donnees.id = Date.now();
      donnees.date = Date.now();
      liste.unshift(donnees);
      var gardee = ecrire(CLES.enregistrees, liste.slice(0, MAX_ENREGISTREES));
      confirmer(b, 'Enregistrée');
      messageResultat(gardee ? '' : 'Coupe gardée pour cette visite seulement : le stockage du navigateur est bloqué ou plein. Touche « Partager » pour la conserver.');
      return;
    }

    if (b.id === 'partager') {
      /* Le lien ne contient que la coupe, ses réglages et les caractéristiques : rien sur le client. */
      var lien = window.location.href.split('#')[0].split('?')[0] + '?r=' + encoder(versDonnees(false));
      var champ = $('#lien-partage');
      champ.value = lien;
      champ.hidden = false;
      copier(lien, champ).then(function (reussi) {
        if (reussi) { champ.hidden = true; confirmer(b, 'Lien copié'); messageResultat(''); }
        else messageResultat('Copie refusée par le navigateur. Le lien est sélectionné ci-dessous : copie-le à la main.');
      });
    }
  });

  /* ===================================================================
     16. Catalogue fond : page d'entrée, les deux familles
     =================================================================== */
  function enumerer(liste) {
    return liste.map(function (r) { return r.fr.toLowerCase(); }).join(', ') + '.';
  }

  RENDUS.fond = function () {
    var sansIa = enumerer(F.sansIa);
    var ia = enumerer(F.ia);
    $('#liste-sans-ia').textContent = sansIa.charAt(0).toUpperCase() + sansIa.slice(1);
    $('#liste-ia').textContent = ia.charAt(0).toUpperCase() + ia.slice(1);
  };

  /* ===================================================================
     17. Retouches sans IA : tout se passe sur un canvas, dans le téléphone.
     La photo n'est jamais envoyée ni stockée. Les cheveux restent intacts.
     =================================================================== */
  var COTE_APERCU = 720;
  var dessinDemande = false;

  function formatChoisi() {
    for (var i = 0; i < F.formats.length; i++) { if (F.formats[i].id === etat.retouche.format) return F.formats[i]; }
    return F.formats[0];
  }

  function reglagesRetouche() {
    var t = etat.retouche;
    return { luminosite: t.luminosite, contraste: t.contraste, chaleur: t.chaleur, nb: t.nb, ratio: formatChoisi().ratio, montage: t.montage };
  }

  function messageRetouche(texte) {
    var m = $('#message-retouche');
    m.textContent = texte || '';
    m.hidden = !texte;
  }

  /* Appui long sur la photo : l'original s'affiche tant qu'on appuie. */
  var voirOriginal = false;

  function dessinerApercu() {
    if (dessinDemande || !photos.apres) return;
    dessinDemande = true;
    window.requestAnimationFrame(function () {
      dessinDemande = false;
      if (!photos.apres) return;
      var r = reglagesRetouche();
      /* L'original garde le cadrage choisi, pour que la photo ne saute pas. */
      if (voirOriginal) { r.luminosite = 0; r.contraste = 0; r.chaleur = 0; r.nb = false; }
      try {
        R.dessiner($('#apercu'), photos.apres, photos.avant, r, COTE_APERCU);
      } catch (e) {
        messageRetouche('Cette photo ne peut pas être affichée. Essaie avec une autre photo.');
      }
    });
  }

  function signe(n) {
    return n > 0 ? '+' + n : String(n);
  }

  /* Un panneau par outil ; seul celui de l'outil actif est visible, sous la photo. */
  function construireOutils() {
    var barre = $('#barre-outils');
    var zone = $('#panneaux-outils');
    vider(barre);
    vider(zone);
    F.sansIa.forEach(function (outil) {
      barre.appendChild(boutonChoix(outil.court, { 'data-outil': outil.id, 'aria-controls': 'panneau-' + outil.id }));
      var contenu;
      if (outil.type === 'curseur') {
        contenu = [
          el('label', { 'class': 'etiquette', 'for': 'retouche-' + outil.id, texte: outil.fr }),
          el('input', { 'class': 'curseur', type: 'range', id: 'retouche-' + outil.id, 'data-retouche': outil.id, min: String(outil.min), max: String(outil.max), step: '1' }),
          el('div', { 'class': 'graduations' }, [
            el('span', { texte: outil.gauche }),
            el('span', { id: 'valeur-retouche-' + outil.id }),
            el('span', { texte: outil.droite })
          ])
        ];
      } else if (outil.type === 'bascule') {
        contenu = [
          el('span', { 'class': 'etiquette', id: 'titre-outil-' + outil.id, texte: outil.fr }),
          el('div', { 'class': 'groupe', role: 'group', 'aria-labelledby': 'titre-outil-' + outil.id }, [
            boutonChoix('Non', { 'data-bascule': outil.id, 'data-valeur': 'non' }),
            boutonChoix('Oui', { 'data-bascule': outil.id, 'data-valeur': 'oui' })
          ])
        ];
      } else if (outil.type === 'format') {
        contenu = [
          el('span', { 'class': 'etiquette', id: 'titre-outil-' + outil.id, texte: outil.fr }),
          el('div', { 'class': 'groupe', role: 'group', 'aria-labelledby': 'titre-outil-' + outil.id }, F.formats.map(function (f) {
            return boutonChoix(f.fr, { 'data-format': f.id });
          }))
        ];
      } else {
        contenu = [
          el('span', { 'class': 'etiquette', id: 'titre-outil-' + outil.id, texte: outil.fr }),
          el('div', { 'class': 'pile' }, [
            el('p', { 'class': 'discret', texte: 'La photo d’avant à gauche, la photo retouchée à droite.' }),
            el('button', { type: 'button', 'class': 'btn-2', id: 'choisir-avant', texte: 'Choisir la photo d’avant' }),
            el('div', { 'class': 'groupe', id: 'groupe-montage', role: 'group', 'aria-labelledby': 'titre-outil-' + outil.id }, [
              boutonChoix('Sans montage', { 'data-montage': 'non' }),
              boutonChoix('Avec montage', { 'data-montage': 'oui' })
            ])
          ])
        ];
      }
      zone.appendChild(el('div', { id: 'panneau-' + outil.id, 'data-panneau': outil.id }, contenu));
    });
  }

  function synchroniserRetouche() {
    var t = etat.retouche;
    tous('#barre-outils [data-outil]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-outil') === t.outil));
    });
    tous('#panneaux-outils [data-panneau]').forEach(function (p) { p.hidden = p.getAttribute('data-panneau') !== t.outil; });
    F.sansIa.forEach(function (outil) {
      if (outil.type === 'curseur') {
        var curseur = $('#retouche-' + outil.id);
        curseur.value = String(t[outil.id]);
        curseur.setAttribute('aria-valuetext', signe(t[outil.id]));
        $('#valeur-retouche-' + outil.id).textContent = signe(t[outil.id]);
      } else if (outil.type === 'bascule') {
        tous('#panneaux-outils [data-bascule="' + outil.id + '"]').forEach(function (b) {
          b.setAttribute('aria-pressed', String((b.getAttribute('data-valeur') === 'oui') === t[outil.id]));
        });
      }
    });
    tous('#panneaux-outils [data-format]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-format') === t.format));
    });
    $('#groupe-montage').hidden = !photos.avant;
    $('#choisir-avant').textContent = photos.avant ? 'Changer la photo d’avant' : 'Choisir la photo d’avant';
    tous('#panneaux-outils [data-montage]').forEach(function (b) {
      b.setAttribute('aria-pressed', String((b.getAttribute('data-montage') === 'oui') === t.montage));
    });
    $('#image-enregistree').hidden = true; // l'image enregistrée ne correspond plus aux réglages
    memoriser();
    dessinerApercu();
  }

  RENDUS.retouche = function () {
    var aPhoto = !!photos.apres;
    voirOriginal = false;
    $('#zone-apercu').hidden = !aPhoto;
    $('#legende-apercu').hidden = !aPhoto;
    $('#legende-apercu').textContent = 'Appui long sur la photo : voir l’original.';
    $('#intro-retouche').hidden = aPhoto;
    $('#barre-outils').hidden = !aPhoto;
    $('#panneaux-outils').hidden = !aPhoto;
    $('#retouche-secondaires').hidden = !aPhoto;
    $('#action-retouche').textContent = aPhoto ? 'Enregistrer l’image' : 'Choisir une photo';
    if (!$('#barre-outils').firstChild) construireOutils();
    synchroniserRetouche();
  };

  /* Appui long sur la photo (doigt, souris ou stylet). */
  var minuterieOriginal = null;

  function montrerOriginal(oui) {
    window.clearTimeout(minuterieOriginal);
    if (voirOriginal === oui) return;
    voirOriginal = oui;
    $('#legende-apercu').textContent = oui ? 'Original : relâche pour revoir la retouche.' : 'Appui long sur la photo : voir l’original.';
    dessinerApercu();
  }

  $('#apercu').addEventListener('pointerdown', function () {
    window.clearTimeout(minuterieOriginal);
    minuterieOriginal = window.setTimeout(function () { montrerOriginal(true); }, 250);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
    $('#apercu').addEventListener(type, function () { montrerOriginal(false); });
  });
  $('#apercu').addEventListener('contextmenu', function (evenement) { evenement.preventDefault(); });

  /* Ouvre une photo du téléphone. Elle reste en mémoire : ni envoi, ni stockage. */
  function ouvrirPhoto(fichier, cle) {
    if (!fichier) return;
    var url;
    try { url = window.URL.createObjectURL(fichier); } catch (e) { url = null; }
    if (!url) { messageRetouche('Cette photo ne peut pas être ouverte. Choisis une photo JPEG ou PNG.'); return; }
    var image = new window.Image();
    image.onload = function () {
      oublierPhoto(cle);
      photos[cle] = image;
      photos[cle === 'apres' ? 'urlApres' : 'urlAvant'] = url;
      if (cle === 'avant') etat.retouche.montage = true;
      messageRetouche('');
      RENDUS.retouche();
    };
    image.onerror = function () {
      try { window.URL.revokeObjectURL(url); } catch (e) { /* sans gravité */ }
      messageRetouche('Cette photo ne peut pas être ouverte. Choisis une photo JPEG ou PNG.');
    };
    image.src = url;
  }

  $('#fichier-photo').addEventListener('change', function (evenement) {
    ouvrirPhoto(evenement.target.files && evenement.target.files[0], 'apres');
    evenement.target.value = '';
  });

  $('#fichier-avant').addEventListener('change', function (evenement) {
    ouvrirPhoto(evenement.target.files && evenement.target.files[0], 'avant');
    evenement.target.value = '';
  });

  function enregistrerImage() {
    var toile = document.createElement('canvas');
    try {
      R.dessiner(toile, photos.apres, photos.avant, reglagesRetouche(), R.COTE_MAX);
    } catch (e) {
      messageRetouche('L’image n’a pas pu être préparée. Essaie avec une photo plus petite.');
      return;
    }
    toile.toBlob(function (blob) {
      if (!blob) { messageRetouche('L’image n’a pas pu être préparée. Essaie avec une photo plus petite.'); return; }
      if (photos.urlFinale) { try { window.URL.revokeObjectURL(photos.urlFinale); } catch (e) { /* sans gravité */ } }
      photos.urlFinale = window.URL.createObjectURL(blob);
      var telechargee = false;
      try {
        var lien = document.createElement('a');
        if ('download' in lien) {
          lien.href = photos.urlFinale;
          lien.download = 'coupe-studio.jpg';
          lien.hidden = true;
          document.body.appendChild(lien);
          lien.click();
          document.body.removeChild(lien);
          telechargee = true;
        }
      } catch (e) { telechargee = false; }
      /* Si le téléchargement est bloqué, l'image est là, en grand : appui long pour l'enregistrer. */
      $('#image-finale').src = photos.urlFinale;
      $('#texte-image-enregistree').textContent = telechargee
        ? 'Image envoyée dans tes téléchargements. Si rien ne s’est passé : appui long sur l’image ci-dessous, puis « Enregistrer ».'
        : 'Appui long sur l’image ci-dessous, puis « Enregistrer ».';
      $('#image-enregistree').hidden = false;
      $('#image-enregistree').scrollIntoView({ block: 'start' });
    }, 'image/jpeg', 0.92);
  }

  $('#ecran-retouche').addEventListener('click', function (evenement) {
    var b = evenement.target.closest('button');
    if (!b) return;
    var t = etat.retouche;
    if (b.id === 'action-retouche') {
      if (photos.apres) enregistrerImage();
      else $('#fichier-photo').click();
      return;
    }
    if (b.id === 'changer-photo') { $('#fichier-photo').click(); return; }
    if (b.id === 'choisir-avant') { $('#fichier-avant').click(); return; }
    if (b.id === 'remettre-retouches') {
      etat.retouche = retoucheVide();
      etat.retouche.outil = t.outil;
      etat.retouche.montage = !!photos.avant && t.montage;
    } else if (b.hasAttribute('data-outil')) t.outil = b.getAttribute('data-outil');
    else if (b.hasAttribute('data-bascule')) t[b.getAttribute('data-bascule')] = b.getAttribute('data-valeur') === 'oui';
    else if (b.hasAttribute('data-format')) t.format = b.getAttribute('data-format');
    else if (b.hasAttribute('data-montage')) t.montage = b.getAttribute('data-montage') === 'oui';
    else return;
    synchroniserRetouche();
  });

  $('#ecran-retouche').addEventListener('input', function (evenement) {
    var cible = evenement.target;
    if (!cible.hasAttribute('data-retouche')) return;
    etat.retouche[cible.getAttribute('data-retouche')] = Number(cible.value);
    synchroniserRetouche();
  });

  /* ===================================================================
     18. Retouches IA : un prompt à copier dans Gemini
     =================================================================== */
  function synchroniserRetoucheIa() {
    var t = etat.retoucheIa;
    tous('#cartes-ia [data-retouche-ia]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(t.choix.indexOf(b.getAttribute('data-retouche-ia')) >= 0));
    });
    var avecCouleur = F.ia.some(function (r) { return r.couleurs && t.choix.indexOf(r.id) >= 0; });
    $('#bloc-couleur-fond').hidden = !avecCouleur;
    var pastilles = $('#pastilles');
    vider(pastilles);
    F.couleurs.forEach(function (c) {
      var active = t.couleur === c.id;
      pastilles.appendChild(el('button', {
        type: 'button', 'class': 'choix pastille', 'data-couleur': c.id, 'aria-label': c.fr,
        'aria-pressed': String(active), style: '--teinte:' + c.teinte, svg: active ? ICONE_COCHE : ''
      }));
    });
    var zone = $('#contradictions-ia');
    vider(zone);
    F.contradictions(t.choix).forEach(function (paire) {
      zone.appendChild(alerte('', '« ' + paire[0] + ' » et « ' + paire[1] + ' » se contredisent. Garde un seul des deux, sauf si c’est voulu.'));
    });
    zone.hidden = !zone.firstChild;
    var vide = t.choix.length === 0;
    $('#carte-prompt-ia').hidden = vide;
    $('#apres-prompt-ia').hidden = vide;
    $('#message-prompt-ia').hidden = true;
    if (!vide) $('#prompt-ia').textContent = P.retouche(F.combinaison(t.choix, t.couleur));
    memoriser();
  }

  RENDUS['retouche-ia'] = function () {
    var zone = $('#cartes-ia');
    vider(zone);
    F.ia.forEach(function (r) {
      var carte = el('button', { type: 'button', 'class': 'carte coupe', 'data-retouche-ia': r.id, 'aria-pressed': 'false' });
      carte.innerHTML = C.picto(r.trace, false); // tracé constant de fonds.js
      carte.appendChild(el('span', { 'class': 'coupe-nom', texte: r.fr }));
      zone.appendChild(carte);
    });
    $('#consigne-ia').textContent = P.consignes.retouche;
    $('#apres-prompt-ia').textContent = P.consignes.apresRetouche;
    synchroniserRetoucheIa();
  };

  $('#ecran-retouche-ia').addEventListener('click', function (evenement) {
    var b = evenement.target.closest('button');
    if (!b) return;
    var t = etat.retoucheIa;
    if (b.hasAttribute('data-retouche-ia')) {
      var id = b.getAttribute('data-retouche-ia');
      var i = t.choix.indexOf(id);
      if (i >= 0) t.choix.splice(i, 1);
      else t.choix.push(id);
      synchroniserRetoucheIa();
    } else if (b.hasAttribute('data-couleur')) {
      t.couleur = b.getAttribute('data-couleur');
      synchroniserRetoucheIa();
      $('#pastilles [data-couleur="' + t.couleur + '"]').focus();
    }
  });

  /* ===================================================================
     V2, étape 1 : génération dans l'appli (CLAUDE.md, section 14).
     Active seulement si config.js donne l'adresse du Worker ET si le code d'accès du salon est saisi.
     Sinon, la V1 est inchangée : prompts à copier dans Gemini.

     - Les photos (client, référence) et les résultats restent en mémoire : jamais stockés.
     - La photo part au Worker (worker/src/index.js), qui garde la clé Gemini.
     - Les étapes de etapesResultat() s'enchaînent selon `joindre` :
       'image-generee' = l'image de l'étape d'image précédente (Image, puis Texture, puis Couleur).
     =================================================================== */
  var COTE_ENVOI = 1024; // plus grand côté de la photo envoyée, en pixels
  var DELAI_V2 = 90000;
  var ETAPES_IMAGE = ['image', 'texture', 'couleur'];
  var CONSENTEMENT = 'Le client accepte que ses photos soient envoyées à Google pour l’essai.';
  var SUITE_ERREUR = ' Relance ou passe par Gemini (Copier).';
  var ERREURS_V2 = {
    RESEAU: 'Pas de connexion au service. Vérifie le réseau.',
    DELAI: 'La génération a pris trop de temps.',
    ACCES: 'Code d’accès refusé. Vérifie le code du salon.',
    QUOTA_IMAGES: 'Limite du jour atteinte : [N] images par jour.',
    QUOTA_TEXTES: 'Limite du jour atteinte : [N] textes par jour.',
    QUOTA_GOOGLE: 'Google est saturé pour le moment. Attends une minute.',
    REFUS: 'Gemini a refusé cette demande ou n’a rien rendu.',
    SERVEUR: 'Le service a rencontré un problème.',
    REGLAGE: 'La génération dans l’appli n’est pas réglée.'
  };

  /* Tout ce que la V2 garde pour le client en cours. En mémoire seulement. */
  var v2 = {
    selfie: null, reference: null, consentement: false, resultats: {}, erreurs: {}, enCours: null, jeton: 0,
    /* Écran « Diagnostic · Photo » : n° de la photo, n° de la photo déjà analysée, analyse en cours, message. */
    pied: null, piedN: 0, caseVisage: true, // photo en pied (facultative) ; la case d'accord sur l'écran visage ?
    selfieN: 0, analysee: '', analyse: false, analyseJeton: 0, messagePhoto: '', codeRefuse: false,
    codeAffiche: false // le champ du code, une fois affiché, reste là tant que le code n'est pas accepté
  };

  function viderV2() {
    v2.selfie = null;
    v2.reference = null;
    v2.consentement = false;
    v2.resultats = {};
    v2.erreurs = {};
    v2.enCours = null;
    v2.jeton++; // une génération en cours pour l'ancien client est ignorée à son retour
    v2.analysee = '';
    v2.pied = null;
    v2.caseVisage = true;
    v2.analyse = false;
    v2.analyseJeton++;
    v2.messagePhoto = '';
    v2.codeRefuse = false;
  }

  function adresseWorker() {
    var c = window.CONFIG;
    return c && typeof c.worker === 'string' ? c.worker.trim().replace(/\/+$/, '') : '';
  }

  function codeAcces() {
    var c = lire(CLES.acces, '');
    return typeof c === 'string' ? c : '';
  }

  function v2Reglee() { return !!adresseWorker(); }
  function v2Active() { return v2Reglee() && !!codeAcces(); }

  function erreurV2(code, limite) {
    var e = new Error((ERREURS_V2[code] || ERREURS_V2.SERVEUR).replace('[N]', String(limite || '')) + SUITE_ERREUR);
    e.code = code;
    return e;
  }

  function sansPrefixe(photo) {
    var t = String(photo || '');
    var i = t.indexOf('base64,');
    return i >= 0 ? t.slice(i + 7) : t;
  }

  /* Envoie { photos, prompt } au Worker. Promesse : la réponse JSON, ou une erreur en français (e.code). */
  function appelerWorker(chemin, photos, prompt, enPlus) {
    var adresse = adresseWorker();
    if (!adresse || !codeAcces()) return Promise.reject(erreurV2('REGLAGE'));
    var controle = typeof AbortController === 'function' ? new AbortController() : null;
    var minuterie = window.setTimeout(function () { if (controle) controle.abort(); }, DELAI_V2);
    var fini = function () { window.clearTimeout(minuterie); };
    return window.fetch(adresse + chemin, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Acces': codeAcces() },
      body: JSON.stringify(Object.assign({ photos: [].concat(photos || []).map(sansPrefixe), prompt: String(prompt || '') }, enPlus || {})),
      signal: controle ? controle.signal : undefined
    }).then(function (rep) {
      return rep.json().then(function (j) { return j; }, function () { return null; }).then(function (json) {
        fini();
        if (rep.ok && json && !json.erreur) return json;
        var code = json && typeof json.erreur === 'string' ? json.erreur : 'SERVEUR';
        if (code === 'QUOTA') code = chemin === '/image' ? 'QUOTA_IMAGES' : 'QUOTA_TEXTES';
        throw erreurV2(code, json && json.limite);
      });
    }, function (e) {
      fini();
      throw erreurV2(e && e.name === 'AbortError' ? 'DELAI' : 'RESEAU');
    });
  }

  /* Génère une image à partir d'une ou plusieurs photos (base64 ou data URL) et d'un prompt.
     Promesse : { image: data URL, reste }. */
  function generateImage(photo, prompt) {
    return appelerWorker('/image', photo, prompt).then(function (json) {
      if (typeof json.image !== 'string' || !json.image) throw erreurV2('REFUS');
      return { image: 'data:' + (json.mime || 'image/jpeg') + ';base64,' + json.image, reste: json.reste };
    });
  }

  /* Génère un texte (diagnostic, fiche) à partir de photos et d'un prompt. Promesse : { texte, reste }. */
  function genererTexte(photosJointes, prompt, options) {
    var enPlus = {};
    if (options && options.json) enPlus.json = true; // réponse JSON seule (pré-diagnostic, propositions)
    if (options && options.recherche) enPlus.recherche = true; // recherche web de Gemini (propositions)
    return appelerWorker('/texte', photosJointes, prompt, enPlus).then(function (json) {
      if (typeof json.texte !== 'string' || !json.texte) throw erreurV2('REFUS');
      return { texte: json.texte, reste: json.reste };
    });
  }

  /* Réduit une image (fichier ou data URL) à 1024 px au plus grand côté, en JPEG. Promesse : data URL. */
  function reduire(source) {
    return new Promise(function (resoudre, rejeter) {
      var url = null;
      var liberer = function () { if (url) { try { window.URL.revokeObjectURL(url); } catch (e) { /* sans gravité */ } } };
      var image = new Image();
      image.onload = function () {
        try {
          var l = image.naturalWidth, h = image.naturalHeight;
          var echelle = Math.min(1, COTE_ENVOI / Math.max(l, h));
          var toile = document.createElement('canvas');
          toile.width = Math.max(1, Math.round(l * echelle));
          toile.height = Math.max(1, Math.round(h * echelle));
          toile.getContext('2d').drawImage(image, 0, 0, toile.width, toile.height);
          var donnees = toile.toDataURL('image/jpeg', 0.9);
          liberer();
          resoudre(donnees);
        } catch (e) { liberer(); rejeter(e); }
      };
      image.onerror = function () { liberer(); rejeter(new Error('image illisible')); };
      if (typeof source === 'string') image.src = source;
      else { url = window.URL.createObjectURL(source); image.src = url; }
    });
  }

  /* Le résultat d'une étape : celui généré ici, sinon, pour le diagnostic, le verdict des propositions. */
  function resultatDe(etape) {
    if (v2.resultats[etape.id]) return v2.resultats[etape.id];
    var dg = etat.propositions && etat.propositions.diagnostic;
    return etape.id === 'diagnostic' && dg ? { prompt: dg.prompt, texte: dg.texte, propositions: true } : null;
  }

  function resultatValide(etape) {
    var r = resultatDe(etape);
    return r && !r.perime && r.prompt === etape.texte ? r : null;
  }

  /* L'étape d'image la plus proche avant l'étape i (Image, Texture ou Couleur). */
  function etapeImageAvant(etapes, i) {
    for (var j = i - 1; j >= 0; j--) { if (ETAPES_IMAGE.indexOf(etapes[j].id) >= 0) return etapes[j]; }
    return null;
  }

  /* Les photos à joindre à l'étape i, dans l'ordre de `joindre`, ou ce qui manque. */
  function entreesEtape(etapes, i) {
    var photosJointes = [];
    var manque = null;
    etapes[i].joindre.forEach(function (quoi) {
      if (manque) return;
      if (quoi === 'selfie') {
        if (v2.selfie) photosJointes.push(v2.selfie); else manque = 'Ajoute la photo du client.';
      } else if (quoi === 'reference') {
        if (v2.reference) photosJointes.push(v2.reference); else manque = 'Ajoute la photo de référence.';
      } else if (quoi === 'image-generee') {
        var avant = etapeImageAvant(etapes, i);
        var r = avant ? resultatValide(avant) : null;
        if (r) photosJointes.push(r.envoi); else manque = 'Génère d’abord l’étape ' + (avant ? avant.titre : 'Image') + '.';
      }
    });
    if (!manque && !v2.consentement) manque = 'Coche l’accord du client.';
    return { photos: photosJointes, manque: manque };
  }

  /* Contenu d'une carte d'étape en V2 : « Générer », puis le résultat, « Relancer », « Enregistrer ». */
  function blocGenerationV2(etape, etapes, i) {
    var n = i + 1;
    var estImage = ETAPES_IMAGE.indexOf(etape.id) >= 0;
    var r = resultatDe(etape);
    var valide = resultatValide(etape);
    var enCours = v2.enCours === etape.id;
    var entrees = entreesEtape(etapes, i);
    var bloque = !!v2.enCours || !!entrees.manque;
    var bouton = function (libelle) {
      return el('button', { type: 'button', 'class': 'btn-2', 'data-generer': etape.id, disabled: bloque, 'aria-busy': enCours ? 'true' : null, texte: enCours ? 'Génération…' : libelle });
    };
    var noeuds = [];
    if (r && !valide) {
      noeuds.push(el('p', { 'class': 'alerte consigne', texte: r.perime ? 'À refaire : l’image d’avant a changé.' : 'À refaire : la coupe a changé.' }));
    }
    if (r && estImage) {
      noeuds.push(el('div', { 'class': 'avant-apres' }, [
        el('figure', {}, [el('img', { src: r.avant, alt: 'Photo du client, avant' }), el('figcaption', { 'class': 'legende', texte: 'Avant' })]),
        el('figure', {}, [el('img', { src: r.image, alt: etape.titre + ' générée, après', 'data-image-generee': etape.id }), el('figcaption', { 'class': 'legende', texte: 'Après' })])
      ]));
    } else if (r) {
      noeuds.push(el('pre', { 'class': 'reponse', id: 'reponse-' + n, tabindex: '0', role: 'group', 'aria-label': etape.titre, texte: r.texte }));
    }
    if (r && estImage) {
      noeuds.push(el('div', { 'class': 'rangee' }, [bouton('Relancer'), el('button', { type: 'button', 'class': 'btn-2', 'data-enregistrer-image': etape.id, texte: 'Enregistrer' })]));
      noeuds.push(el('p', { 'class': 'legende consigne', id: 'aide-image-' + etape.id, hidden: true }));
    } else if (r) {
      noeuds.push(el('div', { 'class': 'rangee' }, [el('button', { type: 'button', 'class': 'btn-2', 'data-copier': 'reponse-' + n, texte: 'Copier' }), bouton('Relancer')]));
      noeuds.push(el('p', { 'class': 'alerte consigne', id: 'message-reponse-' + n, role: 'alert', hidden: true }));
    } else {
      noeuds.push(el('div', { 'class': 'consigne' }, [bouton('Générer')]));
    }
    if (r && r.propositions && valide) noeuds.push(el('p', { 'class': 'legende consigne', texte: 'Diagnostic fait avec les propositions.' }));
    if (enCours) noeuds.push(el('p', { 'class': 'legende consigne', role: 'status', texte: 'Génération en cours. Cela peut prendre une minute.' }));
    else if (entrees.manque && !v2.enCours) noeuds.push(el('p', { 'class': 'legende consigne', 'data-manque': etape.id, texte: entrees.manque }));
    if (etape.apres && r && estImage && !v2.erreurs[etape.id]) noeuds.push(el('p', { 'class': 'consigne discret', texte: etape.apres }));
    /* En cas d'erreur : le message, puis le prompt et les boutons de la V1, pour passer par Gemini. */
    if (v2.erreurs[etape.id]) {
      noeuds.push(el('p', { 'class': 'alerte consigne', role: 'alert', 'data-erreur': etape.id, texte: v2.erreurs[etape.id] }));
      noeuds = noeuds.concat(blocPromptV1(etape, n));
    }
    return noeuds;
  }

  /* Carte « Génération dans l'appli » : code d'accès, photos, accord du client. */
  function rendreGeneration(vide) {
    var carte = $('#generation');
    carte.hidden = !!vide || !v2Reglee();
    if (carte.hidden) return;
    var champ = $('#code-acces');
    if (document.activeElement !== champ) champ.value = codeAcces();
    var active = v2Active();
    $('#generation-aide').hidden = active;
    $('#generation-photos').hidden = !active;
    if (!active) return;
    $('#consigne-photo-v2').textContent = P.consignes.photo;
    var photo = function (cle, idVignette, idBouton, sans, avec) {
      var v = $('#' + idVignette);
      v.hidden = !v2[cle];
      if (v2[cle]) v.src = v2[cle]; else v.removeAttribute('src');
      $('#' + idBouton).textContent = v2[cle] ? avec : sans;
    };
    /* La photo et l'accord se donnent sur l'écran « Diagnostic · Photo » : sans eux, le bouton y ramène. */
    var pret = !!v2.selfie && v2.consentement;
    photo('selfie', 'vignette-selfie', 'choisir-selfie', 'Ajouter la photo du client', pret ? 'Changer la photo du client' : 'Cocher l’accord du client');
    $('#ligne-reference').hidden = !etat.reference;
    photo('reference', 'vignette-reference', 'choisir-reference', 'Photo de référence', 'Changer la photo de référence');
  }

  function messageGeneration(texte) {
    var m = $('#message-generation');
    m.textContent = texte || '';
    m.hidden = !texte;
  }

  /* Après une génération ou un changement de photo : seules les cartes d'étapes sont redessinées. */
  function redessinerV2(idAFocaliser) {
    if (etat.ecran !== 'resultat') return;
    rendreGeneration(false);
    construireEtapes();
    if (idAFocaliser) {
      var b = $('#etapes [data-generer="' + idAFocaliser + '"]');
      if (b && !b.disabled) b.focus();
    }
  }

  function generer(id) {
    if (v2.enCours) return;
    var etapes = etapesResultat();
    var i = -1;
    etapes.forEach(function (e, k) { if (e.id === id) i = k; });
    if (i < 0) return;
    var etape = etapes[i];
    var entrees = entreesEtape(etapes, i);
    if (entrees.manque) return;
    var estImage = ETAPES_IMAGE.indexOf(id) >= 0;
    var jeton = v2.jeton;
    v2.enCours = id;
    delete v2.erreurs[id];
    redessinerV2();
    var demande = estImage ? generateImage(entrees.photos, etape.texte) : genererTexte(entrees.photos, etape.texte);
    demande.then(function (reponse) {
      if (!estImage) return { prompt: etape.texte, texte: reponse.texte };
      /* L'image générée servira d'entrée à l'étape suivante : on en garde une copie à 1024 px. */
      return reduire(reponse.image).then(function (envoi) {
        return { prompt: etape.texte, image: reponse.image, envoi: envoi, avant: v2.selfie };
      }, function () { throw erreurV2('REFUS'); });
    }).then(function (resultat) {
      if (jeton !== v2.jeton) return;
      v2.resultats[id] = resultat;
      /* Une nouvelle image rend « à refaire » les étapes qui partaient de l'ancienne. */
      if (estImage) {
        etapes.slice(i + 1).forEach(function (e) {
          if (v2.resultats[e.id] && e.joindre.indexOf('image-generee') >= 0) v2.resultats[e.id].perime = true;
        });
      }
    }, function (e) {
      if (jeton !== v2.jeton) return;
      v2.erreurs[id] = e && e.code ? e.message : erreurV2('SERVEUR').message;
    }).then(function () {
      if (jeton !== v2.jeton) return;
      v2.enCours = null;
      redessinerV2(id);
    });
  }

  function choisirPhotoV2(fichier, cle) {
    if (!fichier) return;
    reduire(fichier).then(function (donnees) {
      v2[cle] = donnees;
      if (cle === 'pied') { v2.piedN++; v2.messagePied = ''; RENDUS.pied(); return; } // la photo en pied ne sert qu'au diagnostic
      if (cle === 'selfie') {
        v2.selfieN++;
        v2.messagePhoto = '';
        if (etat.propositions.diagnostic) { etat.propositions.diagnostic = null; memoriser(); } // jugé sur l'ancienne photo
      }
      /* Une autre photo : les résultats d'avant ne valent plus. */
      v2.resultats = {};
      v2.erreurs = {};
      messageGeneration('');
      if (etat.ecran === 'photo') RENDUS.photo();
      redessinerV2();
    }, function () {
      var m = 'Cette photo ne peut pas être ouverte. Choisis une photo JPEG ou PNG.';
      if (cle === 'pied') { v2.messagePied = m; RENDUS.pied(); return; }
      if (etat.ecran === 'photo') { v2.messagePhoto = m; RENDUS.photo(); } else messageGeneration(m);
    });
  }

  function enregistrerGeneree(id) {
    var r = v2.resultats[id];
    if (!r || !r.image) return;
    var telechargee = false;
    try {
      var lien = document.createElement('a');
      if ('download' in lien) {
        lien.href = r.image;
        lien.download = 'coupe-studio-' + id + '.jpg';
        lien.hidden = true;
        document.body.appendChild(lien);
        lien.click();
        document.body.removeChild(lien);
        telechargee = true;
      }
    } catch (e) { telechargee = false; }
    var aide = $('#aide-image-' + id);
    aide.textContent = telechargee
      ? 'Image envoyée dans tes téléchargements. Si rien ne s’est passé : appui long sur l’image « Après », puis « Enregistrer ».'
      : 'Appui long sur l’image « Après », puis « Enregistrer ».';
    aide.hidden = false;
  }

  /* Clics de la V2 dans l'écran Résultat. Renvoie true si le clic a été traité. */
  function clicV2(b) {
    if (b.hasAttribute('data-generer')) { generer(b.getAttribute('data-generer')); return true; }
    if (b.hasAttribute('data-enregistrer-image')) { enregistrerGeneree(b.getAttribute('data-enregistrer-image')); return true; }
    if (b.id === 'choisir-selfie') {
      if (v2.selfie && v2.consentement) $('#fichier-selfie').click(); else aller('photo');
      return true;
    }
    if (b.id === 'choisir-reference') { $('#fichier-reference').click(); return true; }
    return false;
  }

  $('#fichier-selfie').addEventListener('change', function (evenement) {
    choisirPhotoV2(evenement.target.files && evenement.target.files[0], 'selfie');
    evenement.target.value = '';
  });

  $('#fichier-reference').addEventListener('change', function (evenement) {
    choisirPhotoV2(evenement.target.files && evenement.target.files[0], 'reference');
    evenement.target.value = '';
  });

  $('#code-acces').addEventListener('input', function (evenement) {
    ecrire(CLES.acces, evenement.target.value.trim());
    v2.erreurs = {};
    redessinerV2();
    $('#sous-titre-resultat').textContent = v2Active() ? 'Ajoute la photo du client, puis génère chaque étape.' : 'Copie, ouvre Gemini, colle, joins la photo.';
  });

  $('#consentement').addEventListener('change', function (evenement) {
    v2.consentement = evenement.target.checked;
    if (v2.consentement) v2.messagePhoto = '';
    RENDUS.photo();
    redessinerV2();
  });

  /* ===================================================================
     Diagnostic · Photo (parcours « Diagnostic d'abord », étape 1)
     Premier écran après l'Accueil. La photo du client est prise une seule fois :
     elle sert au pré-diagnostic, puis à l'écran Résultat (V2). En mémoire seulement.
     Avec le Worker, le code et l'accord : « Continuer » envoie la photo (pré-diagnostic,
     PROMPTS.md, 0) et le JSON reçu remplit le profil. Sinon, ou avec « Passer » : pas d'IA.
     =================================================================== */
  var SUITE_PHOTO = ' Touche « Continuer » pour réessayer, ou « Passer ».';
  var ANALYSE_EN_COURS = 'Analyse de la photo… Cela peut prendre 30 secondes.';

  /* Valeurs permises de la réponse, et leur valeur dans l'appli (« long » → « allonge »). */
  function valeurIa(cle, valeur) {
    if (typeof valeur !== 'string') return null;
    if (cle === 'visage' && valeur === 'long') return 'allonge';
    if (cle === 'front' && valeur === 'fins' && etat.mode === 'barber') return null; // « Cheveux fins » : salon seulement
    if (PROFIL_IA[cle]) return PROFIL_IA[cle].indexOf(valeur) >= 0 ? valeur : null;
    var q = QUESTIONS.filter(function (x) { return x.id === cle; })[0];
    return q && q.options.some(function (o) { return o[0] === valeur; }) ? valeur : null;
  }

  /* Lit le JSON du pré-diagnostic, même entouré de texte. Renvoie un objet ou null. */
  function lireProfilIa(texte) {
    var t = String(texte || '');
    var debut = t.indexOf('{');
    var fin = t.lastIndexOf('}');
    if (debut < 0 || fin <= debut) return null;
    var o;
    try { o = JSON.parse(t.slice(debut, fin + 1)); } catch (e) { return null; }
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  }

  /* Remplit le profil avec les valeurs reconnues. Une valeur absente, null ou inconnue ne change rien.
     Les règles (densité, chauve…) lisent ce profil comme si le coiffeur avait répondu. */
  function appliquerProfilIa(o) {
    var n = 0;
    QUESTIONS.map(function (q) { return q.id; }).concat(Object.keys(PROFIL_IA)).forEach(function (cle) {
      var v = valeurIa(cle, o[cle]);
      if (v) { etat.profil[cle] = v; n++; }
    });
    ['style', 'remarque'].forEach(function (cle) {
      var t = texteCourt(o[cle], PHRASE_IA_MAX);
      if (t) { etat.profil[cle] = t; n++; }
    });
    return n;
  }

  /* Le champ du code apparaît s'il n'y a pas de code ou s'il vient d'être refusé. Ensuite il reste
     affiché pendant que le coiffeur tape ou corrige (même quand le code n'est plus vide), jusqu'à ce
     que le Worker l'accepte. Sinon il disparaîtrait à la première lettre. */
  function demanderCodePhoto() {
    if (!v2Reglee()) return false;
    if (!codeAcces() || v2.codeRefuse) v2.codeAffiche = true;
    return v2.codeAffiche;
  }

  RENDUS.photo = function () {
    var reglee = v2Reglee();
    $('#consigne-photo-client').textContent = P.consignes.photo;
    var image = $('#apercu-client');
    $('#zone-photo-client').hidden = !v2.selfie;
    if (v2.selfie) image.src = v2.selfie; else image.removeAttribute('src');
    $('#changer-photo-client').hidden = !v2.selfie || v2.analyse;
    /* L'accord ne sert que si la photo peut partir à Google (Worker réglé). */
    $('#accord-photo').hidden = !reglee || !v2.caseVisage;
    $('#consentement').checked = v2.consentement;
    $('#texte-consentement').textContent = CONSENTEMENT;
    $('#bloc-code-photo').hidden = !demanderCodePhoto();
    var champ = $('#code-acces-photo');
    if (document.activeElement !== champ) champ.value = codeAcces();
    var b = $('#action-photo');
    b.textContent = v2.analyse ? 'Analyse en cours…' : (v2.selfie ? 'Continuer' : 'Prendre la photo');
    if (v2.analyse) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy');
    var etatAnalyse = $('#etat-analyse');
    etatAnalyse.hidden = !v2.analyse;
    etatAnalyse.textContent = v2.analyse ? ANALYSE_EN_COURS : '';
    var m = $('#message-photo');
    m.textContent = v2.messagePhoto;
    m.hidden = !v2.messagePhoto;
  };

  function messagePhoto(texte) {
    v2.messagePhoto = texte || '';
    RENDUS.photo();
    montrerMessagePhoto();
  }

  /* Le message doit se voir sans défiler : il peut être sous la photo. */
  function montrerMessagePhoto() {
    var m = $('#message-photo');
    if (!m.hidden && m.scrollIntoView) m.scrollIntoView({ block: 'nearest' });
  }

  function continuerPhoto() {
    if (v2.analyse) return;
    if (!v2.selfie) { $('#fichier-selfie').click(); return; }
    /* Sans Worker : pas d'IA, la photo est gardée pour la suite. */
    if (!v2Reglee()) { aller('questions'); return; }
    if (!v2.consentement) { messagePhoto('Coche l’accord du client, ou touche « Passer ».'); return; }
    if (!codeAcces()) { messagePhoto('Saisis le code d’accès du salon, ou touche « Passer ».'); $('#code-acces-photo').focus(); return; }
    var n = v2.selfieN + '-' + v2.piedN; // les photos envoyées : visage et, s'il y en a une, en pied
    if (v2.analysee === n) { aller('questions'); return; } // ces photos sont déjà analysées
    var jeton = ++v2.analyseJeton;
    v2.analyse = true;
    v2.messagePhoto = '';
    RENDUS.photo();
    genererTexte([v2.selfie].concat(v2.pied ? [v2.pied] : []), P.preDiagnostic(), { json: true }).then(function (reponse) {
      var o = lireProfilIa(reponse.texte);
      if (!o) throw erreurV2('REFUS');
      return o;
    }).then(function (o) {
      if (jeton !== v2.analyseJeton || n !== v2.selfieN + '-' + v2.piedN) return;
      if (appliquerProfilIa(o) > 0) etat.profilIa = true;
      ligneOuverte = null;
      memoriser();
      v2.analyse = false;
      v2.analysee = n;
      v2.codeRefuse = false;
      v2.codeAffiche = false; // code accepté : on ne le redemande plus
      if (etat.ecran === 'photo') aller('questions');
    }, function (e) {
      if (jeton !== v2.analyseJeton) return;
      v2.analyse = false;
      if (e && e.code === 'ACCES') v2.codeRefuse = true;
      var texte = e && e.code ? e.message.replace(SUITE_ERREUR, SUITE_PHOTO) : ERREURS_V2.SERVEUR + SUITE_PHOTO;
      if (e && e.code === 'REFUS') texte = 'L’analyse de la photo n’a rien donné.' + SUITE_PHOTO;
      v2.messagePhoto = texte;
      if (etat.ecran === 'photo') { RENDUS.photo(); montrerMessagePhoto(); }
    });
  }

  $('#action-photo').addEventListener('click', continuerPhoto);

  /* ---- Diagnostic · Photo en pied (facultative, 27 novembre) : debout, avant la cape.
     Elle sert au style dans le pré-diagnostic et les propositions ; jamais à Résultat.
     La case d'accord est ici, avant toute photo, si le Worker est réglé. ---- */
  RENDUS.pied = function () {
    var image = $('#apercu-pied');
    $('#zone-photo-pied').hidden = !v2.pied;
    if (v2.pied) image.src = v2.pied; else image.removeAttribute('src');
    $('#changer-photo-pied').hidden = !v2.pied;
    $('#accord-pied').hidden = !v2Reglee();
    $('#consentement-pied').checked = v2.consentement;
    $('#texte-consentement-pied').textContent = CONSENTEMENT;
    $('#action-pied').textContent = v2.pied ? 'Continuer' : 'Prendre la photo';
    var m = $('#message-pied');
    m.textContent = v2.messagePied || '';
    m.hidden = !v2.messagePied;
  };

  $('#action-pied').addEventListener('click', function () {
    if (!v2.pied) { $('#fichier-pied').click(); return; }
    aller('photo');
  });

  $('#passer-pied').addEventListener('click', function () { aller('photo'); });

  $('#changer-photo-pied').addEventListener('click', function () { $('#fichier-pied').click(); });

  $('#fichier-pied').addEventListener('change', function (evenement) {
    choisirPhotoV2(evenement.target.files && evenement.target.files[0], 'pied');
    evenement.target.value = '';
  });

  $('#consentement-pied').addEventListener('change', function (evenement) {
    v2.consentement = evenement.target.checked;
    RENDUS.pied();
  });

  $('#changer-photo-client').addEventListener('click', function () { $('#fichier-selfie').click(); });

  /* « Passer » : pas d'IA. Une analyse en cours est abandonnée. La photo, si elle existe, reste. */
  $('#passer-photo').addEventListener('click', function () {
    if (v2.analyse) { v2.analyse = false; v2.analyseJeton++; }
    v2.messagePhoto = '';
    aller('questions');
  });

  $('#code-acces-photo').addEventListener('input', function (evenement) {
    ecrire(CLES.acces, evenement.target.value.trim());
    v2.codeRefuse = false;
    if (v2.messagePhoto) { v2.messagePhoto = ''; RENDUS.photo(); }
  });

  /* ===================================================================
     Démarrage
     =================================================================== */
  function demarrer() {
    var mode = lire(CLES.mode, null);
    etat.mode = mode === 'barber' || mode === 'salon' ? mode : null;
    appliquerTheme();
    restaurer();

    var etatHistorique = null;
    try { etatHistorique = window.history.state; } catch (e) { etatHistorique = null; }
    rang = etatHistorique && typeof etatHistorique.rang === 'number' ? etatHistorique.rang : 0;

    /* Lien partagé : ?r=<coupe personnalisée en base64url>. On la charge puis on nettoie l'adresse. */
    var parametre = /[?&]r=([A-Za-z0-9_-]+)/.exec(window.location.search);
    if (parametre) {
      var partagee = null;
      try { partagee = depuisDonnees(decoder(parametre[1])); } catch (e) { partagee = null; }
      var cible = 'accueil';
      if (partagee) {
        charger(partagee);
        cible = partagee.coupe ? 'reglages' : 'personnalise';
      } else {
        $('#message-accueil').textContent = 'Ce lien est illisible. Demande un nouveau lien, ou commence avec un client.';
        $('#message-accueil').hidden = false;
      }
      rang = 0;
      try {
        window.history.replaceState({ rang: 0 }, '', window.location.pathname + '#' + cible);
      } catch (e) { /* adresse non modifiable : sans gravité */ }
      afficher(cible);
      return;
    }

    afficher(ecranDepuisAdresse());
  }

  /* Accès pour les tests et pour la V2. */
  window.CoupeStudio = {
    etat: etat,
    photos: photos,
    generateImage: generateImage,
    genererTexte: genererTexte,
    v2: v2,
    v2Active: v2Active,
    ENVIES: ENVIES,
    croquisDisponible: croquisDisponible,
    lirePropositionsIa: lirePropositionsIa,
    reperesPropositions: reperesPropositions,
    lireProfilIa: lireProfilIa,
    appliquerProfilIa: appliquerProfilIa,
    rendre: function () { if (RENDUS[etat.ecran]) RENDUS[etat.ecran](); },
    creation: creation,
    composer: composer,
    validerCaracteristiques: validerCaracteristiques,
    resume: resume,
    descAnglaise: descAnglaise,
    changementDemande: changementDemande,
    alertesResultat: alertesResultat,
    couleurDemandee: couleurDemandee,
    textureDemandee: textureDemandee,
    decolorationNecessaire: decolorationNecessaire,
    coupePourDiagnostic: coupePourDiagnostic,
    reglagesParDefaut: reglagesParDefaut,
    coupeDuCatalogue: coupeDuCatalogue,
    propositions: propositions,
    avertissements: avertissements,
    risques: risques,
    contradictions: contradictions,
    etapesResultat: etapesResultat,
    encoder: encoder,
    decoder: decoder
  };

  demarrer();
})();
