/*
 * app-logik.js - Logik der Mitarbeiter-App (ohne Oberflaeche), testbar in Node.
 * Braucht zeitformat.js (Browser: window.Zeitformat, Node: require).
 * Speicherstand (localStorage, JSON):
 *   { version:1, einstellungen:{name,kuerzel,tagessoll,mail},
 *     tage:{ 'JJJJ-MM-TT': [ {beginn,ende,pause_von,pause_bis,art,auftrag,notiz} ] },
 *     uebertrag:{ 'JJJJ-KWNN': Zahl },   // nur von Hand gesetzte Werte
 *     gesendet:{ 'JJJJ-KWNN': 'JJJJ-MM-TTTHH:MM' },
 *     gesendetInhalt:{ 'JJJJ-KWNN': Dateitext ohne Zeile «gesendet:» } }   // ergaenzt: erkennt Aenderungen nach dem Senden
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../zeitformat.js'));
  } else {
    root.AppLogik = factory(root.Zeitformat);
  }
}(typeof self !== 'undefined' ? self : this, function (Z) {
  'use strict';

  var SCHLUESSEL = 'beltronic_zeit_app_v1';
  var FELDER = ['beginn', 'ende', 'pause_von', 'pause_bis', 'art', 'auftrag', 'notiz'];

  function leererSpeicher() {
    return { version: 1, einstellungen: { name: '', kuerzel: '', tagessoll: 8.4, mail: '' }, tage: {}, uebertrag: {}, gesendet: {}, gesendetInhalt: {} };
  }

  function ladeSpeicher(roh) {
    var s = leererSpeicher();
    if (!roh) return s;
    try {
      var o = JSON.parse(roh);
      if (!o || typeof o !== 'object') return s;
      if (o.einstellungen && typeof o.einstellungen === 'object') {
        ['name', 'kuerzel', 'mail'].forEach(function (k) {
          if (typeof o.einstellungen[k] === 'string') s.einstellungen[k] = o.einstellungen[k];
        });
        if (typeof o.einstellungen.tagessoll === 'number') s.einstellungen.tagessoll = o.einstellungen.tagessoll;
      }
      ['tage', 'uebertrag', 'gesendet', 'gesendetInhalt'].forEach(function (k) {
        if (o[k] && typeof o[k] === 'object') s[k] = o[k];
      });
    } catch (e) { /* defekter Speicher: leer beginnen, nichts ueberschreiben bis zum naechsten Speichern */ }
    return s;
  }

  function istEingerichtet(s) {
    return !!(s.einstellungen.name && s.einstellungen.kuerzel);
  }

  // "8,4" oder "8.4" -> 8.4 ; sonst null
  function zahl(text) {
    var t = String(text === undefined || text === null ? '' : text).trim().replace(',', '.');
    if (!/^[+-]?\d+(\.\d+)?$/.test(t)) return null;
    return parseFloat(t);
  }

  // Zahl so schreiben, wie das Format sie verlangt (Punkt, hoechstens 2 Stellen)
  function zahlText(x) {
    var r = Math.round(x * 100) / 100;
    return String(r === 0 ? 0 : r);
  }

  function pruefeEinstellungen(e) {
    var m = [];
    var name = String(e.name || '').trim().replace(/\s+/g, ' ');
    var kuerzel = String(e.kuerzel || '').trim().toUpperCase();
    var soll = zahl(e.tagessoll);
    var mail = String(e.mail || '').trim();
    if (!name) m.push('Bitte den vollen Namen eintragen.');
    if (!/^[A-Z]{1,5}$/.test(kuerzel)) m.push('Das Kürzel besteht aus 1 bis 5 Buchstaben A–Z, z. B. RI.');
    if (soll === null || soll < 0 || soll > 24) m.push('Das Tagessoll muss eine Zahl zwischen 0 und 24 sein, z. B. 8.4.');
    if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) m.push('Die Empfänger-Adresse sieht nicht richtig aus (Beispiel: buero@firma.ch).');
    return { ok: m.length === 0, meldungen: m, werte: { name: name, kuerzel: kuerzel, tagessoll: soll, mail: mail } };
  }

  function setzeEinstellungen(s, e) {
    var p = pruefeEinstellungen(e);
    if (p.ok) s.einstellungen = p.werte;
    return p;
  }

  function zeilenDesTages(s, datum) {
    return s.tage[datum] || [];
  }

  function sauber(z) {
    var r = {};
    FELDER.forEach(function (k) { r[k] = z[k] === undefined || z[k] === null ? '' : String(z[k]).trim(); });
    if (!r.art) r.art = 'arbeit';
    if (r.art !== 'arbeit') { r.beginn = ''; r.ende = ''; r.pause_von = ''; r.pause_bis = ''; }
    return r;
  }

  function sortiere(liste) {
    return liste.slice().sort(function (a, b) {
      return (a.beginn || '99:99') < (b.beginn || '99:99') ? -1 : (a.beginn || '99:99') > (b.beginn || '99:99') ? 1 : 0;
    });
  }

  // index === null -> neue Zeile. Speichert nur, wenn die Zeile gueltig ist.
  function speichereZeile(s, datum, index, zeile) {
    var z = sauber(zeile);
    var woche = Z.wocheVonDatum(datum);
    if (!woche) return { ok: false, meldungen: ['Das Datum ist ungültig.'] };
    var e = { datum: datum };
    FELDER.forEach(function (k) { e[k] = z[k]; });
    var m = Z.pruefeZeile(e, woche);
    if (m.length) return { ok: false, meldungen: m };
    var liste = zeilenDesTages(s, datum).slice();
    if (index === null || index === undefined || index < 0 || index >= liste.length) liste.push(z);
    else liste[index] = z;
    s.tage[datum] = sortiere(liste);
    return { ok: true, meldungen: [] };
  }

  function loescheZeile(s, datum, index) {
    var liste = zeilenDesTages(s, datum).slice();
    if (index < 0 || index >= liste.length) return false;
    liste.splice(index, 1);
    if (liste.length) s.tage[datum] = liste; else delete s.tage[datum];
    return true;
  }

  function hatEintraege(s, woche) {
    return Z.tageDerWoche(woche).some(function (d) { return zeilenDesTages(s, d).length > 0; });
  }

  // Uebertrag: von Hand gesetzt, sonst Saldo inkl. Uebertrag der Vorwoche (wenn diese Eintraege hat), sonst 0.
  function uebertragFuer(s, woche, tiefe) {
    tiefe = tiefe || 0;
    if (Object.prototype.hasOwnProperty.call(s.uebertrag, woche)) return Number(s.uebertrag[woche]) || 0;
    if (tiefe > 520) return 0;
    var vor = Z.verschiebeWoche(woche, -1);
    if (!vor || !(hatEintraege(s, vor) || Object.prototype.hasOwnProperty.call(s.uebertrag, vor))) return 0;
    return Z.berechneWoche(baueWoche(s, vor, '', tiefe + 1)).saldoMitUebertrag;
  }

  function uebertragIstVonHand(s, woche) {
    return Object.prototype.hasOwnProperty.call(s.uebertrag, woche);
  }

  function setzeUebertrag(s, woche, text) {
    if (String(text).trim() === '') { delete s.uebertrag[woche]; return { ok: true }; }
    var v = zahl(text);
    if (v === null) return { ok: false, meldung: 'Der Übertrag muss eine Zahl sein, z. B. -1.5.' };
    s.uebertrag[woche] = Math.round(v * 100) / 100;
    return { ok: true };
  }

  // Wochenobjekt im Format von zeitformat.js
  function baueWoche(s, woche, gesendet, tiefe) {
    var eintraege = [];
    Z.tageDerWoche(woche).forEach(function (d) {
      zeilenDesTages(s, d).forEach(function (z) {
        var e = { datum: d };
        FELDER.forEach(function (k) { e[k] = z[k] || ''; });
        eintraege.push(e);
      });
    });
    return {
      format: Z.FORMAT,
      mitarbeiter: s.einstellungen.name,
      kuerzel: s.einstellungen.kuerzel,
      woche: woche,
      tagessoll: Number(zahlText(s.einstellungen.tagessoll)),
      uebertrag: Number(zahlText(uebertragFuer(s, woche, tiefe))),
      gesendet: gesendet || '',
      eintraege: eintraege
    };
  }

  function rechneWoche(s, woche) {
    return Z.berechneWoche(baueWoche(s, woche, ''));
  }

  // Wochendatei erzeugen; gesendet = Zeitpunkt-Text
  function erzeugeWochendatei(s, woche, gesendet) {
    var w = baueWoche(s, woche, gesendet);
    return { name: Z.dateiname(w.kuerzel, w.woche), text: Z.erzeugeDatei(w), woche: w };
  }

  // Vorschlag fuer eine neue Zeile: letzte Arbeitszeile der letzten 14 Tage vor (oder an) datum
  function vorschlag(s, datum) {
    var tage = Object.keys(s.tage).filter(function (d) { return d <= datum; }).sort().reverse();
    for (var i = 0; i < tage.length && i < 14; i++) {
      var liste = s.tage[tage[i]];
      for (var j = liste.length - 1; j >= 0; j--) {
        if (liste[j].art === 'arbeit') {
          var v = sauber(liste[j]);
          v.notiz = '';
          if (tage[i] === datum) {
            // Am gleichen Tag: neue Zeile beginnt beim letzten Ende
            return { beginn: v.ende, ende: '', pause_von: '', pause_bis: '', art: 'arbeit', auftrag: v.auftrag, notiz: '' };
          }
          return v;
        }
      }
    }
    return { beginn: '07:00', ende: '16:30', pause_von: '12:00', pause_bis: '12:45', art: 'arbeit', auftrag: '', notiz: '' };
  }


  // Die zuletzt benutzten Auftraege (neueste zuerst, ohne Doppelte), hoechstens n Stueck
  function letzteAuftraege(s, n) {
    var out = [];
    var tage = Object.keys(s.tage).sort().reverse();
    for (var i = 0; i < tage.length && out.length < n; i++) {
      var liste = s.tage[tage[i]];
      for (var j = liste.length - 1; j >= 0 && out.length < n; j--) {
        var a = String(liste[j].auftrag || '').trim();
        if (a && out.indexOf(a) < 0) out.push(a);
      }
    }
    return out;
  }

  function minAusText(t) {
    var m = /^(\d{2}):(\d{2})$/.exec(String(t || ''));
    return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
  }
  function textAusMin(x) {
    x = Math.max(0, Math.min(1439, x));
    return (x < 600 ? '0' : '') + Math.floor(x / 60) + ':' + (x % 60 < 10 ? '0' : '') + (x % 60);
  }

  // Pause fuer die Chips 30/45/60: ab 12:00, sonst ab Beginn+4h (nie ueber das Ende hinaus).
  // minuten 0 oder unbrauchbar -> null (keine Pause)
  function pauseVorschlag(beginn, ende, minuten) {
    if (!(minuten > 0)) return null;
    var b = minAusText(beginn), e = minAusText(ende);
    var start = 720;
    if (b !== null && e !== null && !(b <= 720 && 720 + minuten <= e)) {
      start = b + 240;
      if (start + minuten > e) start = Math.max(b, e - minuten);
    }
    return { pause_von: textAusMin(start), pause_bis: textAusMin(start + minuten) };
  }


  // ---- Ergaenzungen fuer die Handy-Oberflaeche ----

  // Kollidiert die Zeile mit einer anderen am selben Tag? null oder Meldungstext.
  // Berührende Zeiten (Ende 12:00 / Beginn 12:00) sind erlaubt. index = Zeile, die gerade bearbeitet wird (oder null).
  var ABSENZ = { ferien: 'Ferien', krank: 'Krank', feiertag: 'Feiertag', kompensation: 'Kompensation' };
  function ueberschneidung(s, datum, index, zeile) {
    var art = zeile.art || 'arbeit';
    var liste = zeilenDesTages(s, datum);
    var b = minAusText(zeile.beginn), e = minAusText(zeile.ende);
    for (var i = 0; i < liste.length; i++) {
      if (i === index) continue;
      var o = liste[i];
      if (art === 'arbeit') {
        if (o.art !== 'arbeit' || b === null || e === null || e <= b) continue;
        var ob = minAusText(o.beginn), oe = minAusText(o.ende);
        if (ob === null || oe === null) continue;
        if (b < oe && ob < e) return 'Diese Zeit überschneidet sich mit ' + o.beginn + '–' + o.ende + '.';
      } else if (o.art === art) {
        return 'Für diesen Tag gibt es schon eine Zeile «' + (ABSENZ[art] || art) + '».';
      }
    }
    return null;
  }

  // Wie speichereZeile, prueft vorher zusaetzlich die Ueberschneidung.
  function speichereZeileGeprueft(s, datum, index, zeile) {
    var u = ueberschneidung(s, datum, index === undefined ? null : index, zeile);
    if (u) return { ok: false, meldungen: [u] };
    return speichereZeile(s, datum, index, zeile);
  }

  // Vorschlag fuer eine weitere Zeile an einem Tag, der schon Eintraege hat:
  // Beginn nach der letzten Arbeitszeile (spaeteres von Ende und Pausenende), Ende = Feierabend des letzten frueheren Tages.
  function folgeZeile(s, datum) {
    var arbeit = zeilenDesTages(s, datum).filter(function (z) { return z.art === 'arbeit' && minAusText(z.ende) !== null; });
    if (!arbeit.length) return vorschlag(s, datum);
    var letzte = arbeit[arbeit.length - 1];
    var beginn = Math.max(minAusText(letzte.ende), minAusText(letzte.pause_bis) || 0);
    var ende = '';
    var frueher = Object.keys(s.tage).filter(function (d) { return d < datum; }).sort().reverse();
    for (var i = 0; i < frueher.length && i < 14 && !ende; i++) {
      var l = s.tage[frueher[i]];
      for (var j = l.length - 1; j >= 0; j--) {
        if (l[j].art === 'arbeit' && minAusText(l[j].ende) !== null) { ende = l[j].ende; break; }
      }
    }
    if (ende && minAusText(ende) <= beginn) ende = '';
    return { beginn: textAusMin(beginn), ende: ende, pause_von: '', pause_bis: '', art: 'arbeit', auftrag: '', notiz: '' };
  }

  // Dateitext der Woche ohne die Zeile «gesendet: ...» (Fingerabdruck des Inhalts)
  function inhaltOhneSendezeit(s, woche) {
    return erzeugeWochendatei(s, woche, '').text.replace(/^gesendet:.*\n?/m, '');
  }
  function merkeGesendet(s, woche, zeitpunkt) {
    s.gesendet[woche] = zeitpunkt;
    s.gesendetInhalt[woche] = inhaltOhneSendezeit(s, woche);
  }
  // 'nicht' | 'gesendet' | 'geaendert'
  function sendeStatus(s, woche) {
    if (!s.gesendet[woche]) return 'nicht';
    var alt = s.gesendetInhalt && s.gesendetInhalt[woche];
    if (typeof alt !== 'string') return 'gesendet';
    return alt === inhaltOhneSendezeit(s, woche) ? 'gesendet' : 'geaendert';
  }

  // Meldungen aus der Pruefung in verstaendliche Saetze bringen
  function menschlich(meldung) {
    var m = String(meldung);
    if (/^Bei «arbeit» müssen Beginn und Ende ausgefüllt sein\.?$/.test(m)) return 'Bitte Beginn und Ende eintragen.';
    return m.replace(/«(arbeit|ferien|krank|feiertag|kompensation)»/g, function (_, a) { return '«' + a.charAt(0).toUpperCase() + a.slice(1) + '»'; });
  }

  // Gesendete Wochendatei wieder einlesen (z. B. nach Handywechsel).
  function liesWochendatei(s, text, dname) {
    var r = Z.parseDatei(text, dname);
    if (!r.ok) return { ok: false, meldungen: r.fehler.map(function (f) { return f.meldung; }) };
    var w = r.woche;
    var hinweise = [];
    if (istEingerichtet(s) && s.einstellungen.kuerzel !== w.kuerzel) {
      return { ok: false, meldungen: ['Die Datei gehört zu Kürzel «' + w.kuerzel + '», hier ist «' + s.einstellungen.kuerzel + '» eingestellt.'] };
    }
    if (!istEingerichtet(s)) {
      s.einstellungen = { name: w.mitarbeiter, kuerzel: w.kuerzel, tagessoll: w.tagessoll, mail: s.einstellungen.mail || '' };
      hinweise.push('Name, Kürzel und Tagessoll wurden aus der Datei übernommen.');
    }
    Z.tageDerWoche(w.woche).forEach(function (d) { delete s.tage[d]; });
    w.eintraege.forEach(function (e) {
      var z = {};
      FELDER.forEach(function (k) { z[k] = e[k]; });
      (s.tage[e.datum] = s.tage[e.datum] || []).push(z);
    });
    Object.keys(s.tage).forEach(function (d) { s.tage[d] = sortiere(s.tage[d]); });
    s.uebertrag[w.woche] = w.uebertrag;
    s.gesendet[w.woche] = w.gesendet;
    s.gesendetInhalt[w.woche] = inhaltOhneSendezeit(s, w.woche);
    return { ok: true, meldungen: hinweise, woche: w.woche, anzahl: w.eintraege.length };
  }

  return {
    SCHLUESSEL: SCHLUESSEL,
    leererSpeicher: leererSpeicher,
    ladeSpeicher: ladeSpeicher,
    istEingerichtet: istEingerichtet,
    zahl: zahl,
    zahlText: zahlText,
    pruefeEinstellungen: pruefeEinstellungen,
    setzeEinstellungen: setzeEinstellungen,
    zeilenDesTages: zeilenDesTages,
    speichereZeile: speichereZeile,
    loescheZeile: loescheZeile,
    hatEintraege: hatEintraege,
    uebertragFuer: uebertragFuer,
    uebertragIstVonHand: uebertragIstVonHand,
    setzeUebertrag: setzeUebertrag,
    baueWoche: baueWoche,
    rechneWoche: rechneWoche,
    erzeugeWochendatei: erzeugeWochendatei,
    vorschlag: vorschlag,
    letzteAuftraege: letzteAuftraege,
    pauseVorschlag: pauseVorschlag,
    ueberschneidung: ueberschneidung,
    speichereZeileGeprueft: speichereZeileGeprueft,
    folgeZeile: folgeZeile,
    merkeGesendet: merkeGesendet,
    sendeStatus: sendeStatus,
    menschlich: menschlich,
    liesWochendatei: liesWochendatei
  };
}));
