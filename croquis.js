/* Coupe Studio — croquis.js
   Croquis technique pour le coiffeur : vues de profil et de dos, paliers de sabot, étapes.
   V1 : une seule coupe dessinée, le skin fade (id 'skin-fade'), qui suit les réglages
   hauteur (bas / mi / haut), sabot du bas, côtés (blanc = peau) et dessus (cm).
   Aucune dépendance. Couleurs = variables du thème (DESIGN.md) : --texte, --texte-2, --surface.
   Les paliers se lisent par la densité des hachures (pas de dégradé, pas d'autre gris).
   API : window.CROQUIS.disponible(coupe) → booléen
         window.CROQUIS.creer(coupe, reglages) → { titre, resume, vues: [{ nom, svg }], legende: [{ palier, mm }], etapes: [{ titre, texte }], aValider } */
(function () {
  'use strict';

  /* Ordre des paliers, du plus court au plus long. mm = longueur laissée (sabots standard). */
  var PALIERS = [
    { id: 'peau', fr: 'Peau', mm: '0 mm (shaver ou rasoir)', pas: 0 },
    { id: '0', fr: '0', mm: '≈ 0,5 à 1 mm (sans sabot)', pas: 9 },
    { id: '0.5', fr: '0,5', mm: '1,5 mm', pas: 7 },
    { id: '1', fr: '1', mm: '3 mm', pas: 5.5 },
    { id: '1.5', fr: '1,5', mm: '4,5 mm', pas: 4.5 },
    { id: '2', fr: '2', mm: '6 mm', pas: 3.5 },
    { id: '3', fr: '3', mm: '9 mm', pas: 2.8 }
  ];

  /* Hauteur de la ligne de transition (fin du dégradé), en y du profil. */
  var HAUTEURS = {
    bas: { y: 222, fr: 'basse', repere: 'juste au-dessus de la nuque, à mi-hauteur de l’oreille' },
    mi: { y: 178, fr: 'à mi-hauteur', repere: 'au niveau du haut de l’oreille et des tempes' },
    haut: { y: 142, fr: 'haute', repere: 'au niveau de l’arrondi du crâne (là où la tête « tourne »)' }
  };

  function index(id) {
    for (var i = 0; i < PALIERS.length; i++) if (PALIERS[i].id === id) return i;
    return -1;
  }

  /* Paliers coupés, du bas vers la ligne de transition. */
  function paliers(r) {
    var debut = index(String(r.sabot == null ? '0' : r.sabot));
    if (debut < 0) debut = 1;
    var fin = index(String(r.sabotHaut || '2'));
    if (fin <= debut) fin = Math.min(debut + 1, PALIERS.length - 1);
    var liste = PALIERS.slice(debut, fin + 1);
    if (r.cotes === 'blanc' && liste[0].id !== 'peau') liste.unshift(PALIERS[0]);
    return liste;
  }

  function virgule(n) { return String(n).replace('.', ','); }

  /* ---------- Dessin ---------- */

  var TRAIT = 'stroke="var(--texte)" fill="none" stroke-linecap="round" stroke-linejoin="round"';
  var POLICE = 'font-family="Inter, system-ui, sans-serif" fill="var(--texte)"';

  /* Hachures en quinconce : plus le palier est long, plus elles sont serrées et longues. */
  function motif(id, pas) {
    if (!pas) return '';
    var h = pas * 1.5, l = Math.min(pas * 0.85, 5.5);
    return '<pattern id="' + id + '" width="' + pas + '" height="' + h + '" patternUnits="userSpaceOnUse">' +
      '<line x1="' + (pas * 0.25) + '" y1="' + (h * 0.25 - l / 2) + '" x2="' + (pas * 0.25) + '" y2="' + (h * 0.25 + l / 2) + '" stroke="var(--texte)" stroke-width="0.9" stroke-linecap="round"/>' +
      '<line x1="' + (pas * 0.75) + '" y1="' + (h * 0.75 - l / 2) + '" x2="' + (pas * 0.75) + '" y2="' + (h * 0.75 + l / 2) + '" stroke="var(--texte)" stroke-width="0.9" stroke-linecap="round"/></pattern>';
  }

  /* Mèches du dessus : petits traits courbes orientés vers l'avant. */
  function motifDessus(id, sens) {
    var d = sens > 0 ? 'M2 11 q3 -6 9 -8' : 'M3 11 q1 -5 0 -9';
    return '<pattern id="' + id + '" width="12" height="12" patternUnits="userSpaceOnUse">' +
      '<path d="' + d + '" stroke="var(--texte)" stroke-width="1" fill="none" stroke-linecap="round" opacity="0.7"/></pattern>';
  }

  function bandes(liste, yBas, yHaut, x0, x1, prefixe) {
    var n = liste.length, h = (yBas - yHaut) / n, s = '';
    for (var i = 0; i < n; i++) {
      var y = yBas - (i + 1) * h;
      if (liste[i].pas) s += '<rect x="' + x0 + '" y="' + y.toFixed(1) + '" width="' + (x1 - x0) + '" height="' + (h + 0.3).toFixed(1) + '" fill="url(#' + prefixe + liste[i].id.replace('.', '-') + ')"/>';
      if (i > 0) s += '<line x1="' + x0 + '" y1="' + (y + h).toFixed(1) + '" x2="' + x1 + '" y2="' + (y + h).toFixed(1) + '" stroke="var(--texte)" stroke-width="0.6" stroke-dasharray="1 3" opacity="0.7"/>';
    }
    return { svg: s, h: h };
  }

  function etiquettes(liste, yBas, h, xTexte, xDebut, xFin, ancre) {
    var s = '';
    for (var i = 0; i < liste.length; i++) {
      var y = yBas - (i + 0.5) * h;
      s += '<line x1="' + xDebut + '" y1="' + y.toFixed(1) + '" x2="' + xFin + '" y2="' + y.toFixed(1) + '" stroke="var(--texte)" stroke-width="0.6" opacity="0.7"/>' +
        '<text x="' + xTexte + '" y="' + (y + 4).toFixed(1) + '" text-anchor="' + ancre + '" font-size="11" ' + POLICE + '>' + liste[i].fr + '</text>';
    }
    return s;
  }

  /* Zone du sabot le plus long : de la ligne de transition jusqu'à l'arrondi du crâne. */
  function zoneLongue(p, yR, yT, x0, x1, prefixe) {
    if (yT - yR < 2) return '';
    return '<rect x="' + x0 + '" y="' + yR + '" width="' + (x1 - x0) + '" height="' + (yT - yR + 0.3) + '" fill="url(#' + prefixe + p.id.replace('.', '-') + ')"/>';
  }

  function etiquetteLongue(p, yR, yT, xTexte, xDebut, xFin, ancre) {
    var y = (yR + yT) / 2;
    return '<line x1="' + xDebut + '" y1="' + y + '" x2="' + xFin + '" y2="' + y + '" stroke="var(--texte)" stroke-width="0.6" opacity="0.7"/>' +
      '<text x="' + xTexte + '" y="' + (y + 4) + '" text-anchor="' + ancre + '" font-size="11" ' + POLICE + '>' + p.fr + '</text>';
  }

  /* Volume du dessus = crâne agrandi moins crâne, gardé au-dessus de la ligne de transition. */
  function masseDessus(crane, cx, cy, vol, limite, prefixe, sens) {
    var k = 1 + vol / 130;
    var t = 'translate(' + cx + ' ' + cy + ') scale(' + k.toFixed(3) + ') translate(' + (-cx) + ' ' + (-cy) + ')';
    return '<defs>' + motifDessus(prefixe + 'dessus', sens) +
      '<mask id="' + prefixe + 'masse" maskUnits="userSpaceOnUse" x="0" y="0" width="320" height="340">' +
      '<rect width="320" height="340" fill="black"/><path d="' + crane + '" transform="' + t + '" fill="white"/><path d="' + crane + '" fill="black"/></mask>' +
      '<clipPath id="' + prefixe + 'haut"><path d="' + limite + '"/></clipPath></defs>' +
      '<g clip-path="url(#' + prefixe + 'haut)">' +
      '<rect width="320" height="340" fill="url(#' + prefixe + 'dessus)" mask="url(#' + prefixe + 'masse)"/>' +
      '<path d="' + crane + '" transform="' + t + '" ' + TRAIT + ' stroke-width="1.4" vector-effect="non-scaling-stroke"/></g>';
  }

  function vueProfil(liste, hauteur, dessus, prefixe) {
    var yT = HAUTEURS[hauteur].y, yNuque = 292;
    var silhouette = 'M114 322 C112 306 106 296 98 288 C76 264 62 230 62 190 C62 124 104 72 162 68 C214 64 244 98 246 140 ' +
      'C247 150 246 158 244 164 C252 176 262 188 263 196 C263 201 256 203 249 204 C251 209 250 213 246 215 ' +
      'C249 219 249 225 245 229 C248 238 246 252 240 258 C232 266 220 270 208 271 C204 288 203 306 205 322';
    var crane = 'M98 288 C76 264 62 230 62 190 C62 124 104 72 162 68 C214 64 244 98 246 140 C248 178 230 214 200 240 C170 266 120 300 98 288 Z';
    var cheveux = 'M98 288 C76 264 62 230 62 190 C62 124 104 72 162 68 C200 65 226 80 236 98 ' +
      'C214 104 198 116 190 132 C184 146 180 168 178 198 L164 198 C163 176 157 160 144 158 C131 157 126 172 126 194 C126 226 118 262 104 294 Z';
    var oreille = 'M142 156 C156 156 162 172 160 190 C158 206 152 214 144 212 C134 210 128 198 128 182 C128 166 132 156 142 156 Z';
    var yR = 120; /* arrondi du crâne : début du dessus */
    var limite = 'M0 0 H320 V98 L236 98 L192 ' + yR + ' L0 ' + yR + ' Z';
    var fondu = liste.slice(0, -1), long = liste[liste.length - 1];
    var b = bandes(fondu, yNuque, yT, 40, 200, prefixe);
    b.svg += zoneLongue(long, yR, yT, 40, 200, prefixe);
    b.svg += '<rect x="0" y="0" width="320" height="' + yR + '" fill="url(#' + prefixe + 'dessus)"/>';
    var vol = Math.max(5, Math.min(36, dessus * 3));
    return '<svg viewBox="0 0 320 340" role="img" aria-label="Croquis de profil" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' + liste.map(function (p) { return motif(prefixe + p.id.replace('.', '-'), p.pas); }).join('') +
      '<clipPath id="' + prefixe + 'clip"><path d="' + cheveux + '"/></clipPath>' +
      '<clipPath id="' + prefixe + 'bas"><rect x="0" y="' + yT + '" width="320" height="200"/></clipPath></defs>' +
      '<g clip-path="url(#' + prefixe + 'clip)">' + b.svg + '</g>' +
      masseDessus(crane, 156, 200, vol, limite, prefixe, 1) +
      '<path d="' + silhouette + '" ' + TRAIT + ' stroke-width="1.6"/>' +
      '<path d="' + 'M236 98 C214 104 198 116 190 132 C184 146 180 168 178 198' + '" ' + TRAIT + ' stroke-width="0.9" opacity="0.7"/>' +
      '<path d="M238 258 C214 262 190 256 172 236" ' + TRAIT + ' stroke-width="1" opacity="0.7"/>' +
      '<path d="' + oreille + '" fill="var(--surface)" ' + TRAIT + ' stroke-width="1.4"/>' +
      '<path d="M146 168 C152 174 152 188 145 196" ' + TRAIT + ' stroke-width="1" opacity="0.7"/>' +
      '<path d="M224 150 q6 -3 12 0" ' + TRAIT + ' stroke-width="1.2"/><path d="M226 158 q5 2 9 0" ' + TRAIT + ' stroke-width="1"/>' +
      '<line x1="40" y1="' + yT + '" x2="212" y2="' + yT + '" stroke="var(--texte)" stroke-width="1.3" stroke-dasharray="5 4"/>' +
      '<text x="214" y="' + (yT + 4) + '" font-size="10.5" ' + POLICE + '>transition</text>' +
      etiquettes(fondu, yNuque, b.h, 36, 40, 66, 'end') + etiquetteLongue(long, yR, yT, 36, 40, 76, 'end') +
      '<text x="250" y="40" font-size="11" ' + POLICE + '>' + virgule(dessus) + ' cm</text>' +
      '<line x1="252" y1="44" x2="' + (212 + vol * 0.3).toFixed(0) + '" y2="' + (72 - vol * 0.5).toFixed(0) + '" stroke="var(--texte)" stroke-width="0.6" opacity="0.7"/>' +
      '</svg>';
  }

  function vueDos(liste, hauteur, dessus, prefixe) {
    var yT = HAUTEURS[hauteur].y, yNuque = 288;
    var crane = 'M160 46 C226 46 256 102 256 166 C256 230 214 288 160 288 C106 288 64 230 64 166 C64 102 94 46 160 46 Z';
    var cheveux = 'M160 46 C226 46 256 102 256 166 C256 214 240 252 220 272 C206 284 190 288 176 288 C170 285 165 284 160 284 C155 284 150 285 144 288 C130 288 114 284 100 272 C80 252 64 214 64 166 C64 102 94 46 160 46 Z';
    var yR = 118;
    var limite = 'M0 0 H320 V' + yR + ' H0 Z';
    var fondu = liste.slice(0, -1), long = liste[liste.length - 1];
    var b = bandes(fondu, yNuque, yT, 40, 280, prefixe);
    b.svg += zoneLongue(long, yR, yT, 40, 280, prefixe);
    b.svg += '<rect x="0" y="0" width="320" height="' + yR + '" fill="url(#' + prefixe + 'dessus)"/>';
    var vol = Math.max(5, Math.min(36, dessus * 3));
    return '<svg viewBox="0 0 320 340" role="img" aria-label="Croquis de dos" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' + liste.map(function (p) { return motif(prefixe + p.id.replace('.', '-'), p.pas); }).join('') +
      '<clipPath id="' + prefixe + 'clip"><path d="' + cheveux + '"/></clipPath>' +
      '<clipPath id="' + prefixe + 'bas"><rect x="0" y="' + yT + '" width="320" height="200"/></clipPath></defs>' +
      '<g clip-path="url(#' + prefixe + 'clip)">' + b.svg + '</g>' +
      masseDessus(crane, 160, 190, vol, limite, prefixe, 0) +
      '<path d="M66 150 C54 146 48 160 50 178 C52 196 60 206 70 204" fill="var(--surface)" ' + TRAIT + ' stroke-width="1.4"/>' +
      '<path d="M254 150 C266 146 272 160 270 178 C268 196 260 206 250 204" fill="var(--surface)" ' + TRAIT + ' stroke-width="1.4"/>' +
      '<path d="M160 46 C226 46 256 102 256 166 C256 214 240 250 222 270 C216 290 212 306 212 330 M160 46 C94 46 64 102 64 166 C64 214 80 250 98 270 C104 290 108 306 108 330" ' + TRAIT + ' stroke-width="1.6"/>' +
      '<line x1="40" y1="' + yT + '" x2="280" y2="' + yT + '" stroke="var(--texte)" stroke-width="1.3" stroke-dasharray="5 4"/>' +
      etiquettes(fondu, yNuque, b.h, 286, 258, 282, 'start') + etiquetteLongue(long, yR, yT, 286, 256, 282, 'start') +
      '</svg>';
  }

  /* ---------- Étapes ---------- */

  function etapesSkinFade(liste, hauteur, dessus, r) {
    var H = HAUTEURS[hauteur];
    var haut = liste[liste.length - 1], bas = liste[0];
    var milieu = liste.slice(1, -1).filter(function (p) { return p.id !== 'peau' && p.id !== '0'; });
    var e = [
      { titre: 'Repères', texte: 'Cheveux propres et secs. Repère la ligne de transition ' + H.fr + ' : ' + H.repere + '. Elle doit être à la même hauteur des deux côtés.' },
      { titre: 'Sabot ' + haut.fr, texte: 'Passe le sabot ' + haut.fr + ' sur les côtés et la nuque, du bas jusqu’à l’arrondi du crâne (là où le dessus commence).' }
    ];
    if (milieu.length) {
      e.push({ titre: 'Descendre palier par palier', texte: 'Sabot ' + milieu.slice().reverse().map(function (p) { return p.fr; }).join(', puis ') + ' : le premier monte jusqu’à la ligne de transition, chaque suivant s’arrête environ 1 cm plus bas. Mouvement en cuillère (la tondeuse sort de la tête en remontant) pour ne pas marquer de ligne.' });
    }
    if (bas.id === 'peau') {
      e.push({ titre: 'Le bas à blanc', texte: 'Sans sabot, levier ouvert puis fermé, sur la bande du 0. Puis shaver ou rasoir sur le dernier centimètre, au ras de la nuque et des pattes.' });
    } else {
      e.push({ titre: 'Le bas au sabot ' + bas.fr, texte: 'Termine le bas de la nuque et des côtés au sabot ' + bas.fr + '.' });
    }
    e.push(
      { titre: 'Fondre', texte: 'Efface la limite entre chaque palier : levier à moitié ouvert ou sabot intermédiaire, petits mouvements. Aucune ligne ne doit se voir, de près comme de loin.' },
      { titre: 'Dessus aux ciseaux', texte: 'Coupe le dessus à ' + virgule(dessus) + ' cm. Effile les pointes (point cut) pour la texture. Raccorde le dessus et les côtés aux ciseaux sur peigne, au niveau de la ligne de transition.' },
      { titre: 'Contours', texte: r.contours === 'naturels' ? 'Contours naturels : nettoie seulement les poils isolés autour des oreilles et dans la nuque.' : 'Tondeuse de finition : tempes, tour des oreilles et nuque, lignes nettes.' },
      { titre: 'Contrôle et coiffage', texte: 'Vérifie la symétrie de face et dans le miroir. Coiffe le dessus avec une poudre ou une cire mate, mèches texturées.' }
    );
    return e;
  }

  /* ---------- API ---------- */

  var compteur = 0;

  function disponible(coupe) {
    return !!coupe && coupe.id === 'skin-fade';
  }

  function creer(coupe, reglages) {
    if (!disponible(coupe)) return null;
    var r = {};
    var base = coupe.recette || {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) r[k] = base[k];
    for (var k2 in (reglages || {})) if (reglages[k2] != null) r[k2] = reglages[k2];
    r.sabotHaut = coupe.sabotHaut || '2';
    var hauteur = HAUTEURS[r.hauteur] ? r.hauteur : 'mi';
    var dessus = typeof r.dessus === 'number' ? r.dessus : 5;
    var liste = paliers(r);
    var p = 'cq' + (++compteur) + '-';
    return {
      titre: 'Croquis · ' + coupe.fr,
      resume: (r.cotes === 'blanc' ? 'Dégradé à blanc' : 'Dégradé') + ' ' + HAUTEURS[hauteur].fr + ', ' + (liste[0].id === 'peau' ? 'de la peau' : 'du sabot ' + liste[0].fr) + ' au sabot ' + liste[liste.length - 1].fr + ', dessus ' + virgule(dessus) + ' cm',
      vues: [
        { nom: 'Profil', svg: vueProfil(liste, hauteur, dessus, p + 'p-') },
        { nom: 'Dos', svg: vueDos(liste, hauteur, dessus, p + 'd-') }
      ],
      legende: liste.map(function (x) { return { palier: x.fr, mm: x.mm }; }),
      etapes: etapesSkinFade(liste, hauteur, dessus, r),
      aValider: 'Repères et étapes à valider par un barber expérimenté.'
    };
  }

  window.CROQUIS = { disponible: disponible, creer: creer };
})();
