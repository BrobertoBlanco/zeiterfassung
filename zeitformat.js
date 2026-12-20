/*
 * zeitformat.js - Dateiformat "beltronic-zeit v1"
 * Ein Modul fuer Browser (window.Zeitformat) und Node (module.exports).
 * Keine Abhaengigkeiten. Rechnet intern in ganzen Minuten.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Zeitformat = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FORMAT = 'beltronic-zeit v1';
  var SPALTEN = ['datum', 'beginn', 'ende', 'pause_von', 'pause_bis', 'art', 'auftrag', 'notiz'];
  var ARTEN = ['arbeit', 'ferien', 'krank', 'feiertag', 'kompensation'];
  var PFLICHTFELDER = ['format', 'mitarbeiter', 'kuerzel', 'woche', 'tagessoll', 'uebertrag', 'gesendet'];
  var WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

  // ---------- Datums-Hilfen (alles in UTC, Tageszahl seit 1970-01-01) ----------

  function tageszahl(j, m, t) {
    return Math.round(Date.UTC(j, m - 1, t) / 86400000);
  }

  function datumVonTageszahl(tz) {
    return new Date(tz * 86400000).toISOString().slice(0, 10);
  }

  // 1 = Montag ... 7 = Sonntag
  function isoWochentag(tz) {
    return ((((tz + 3) % 7) + 7) % 7) + 1;
  }

  function mondagVonWoche(jahr, kw) {
    var jan4 = tageszahl(jahr, 1, 4);
    var montag1 = jan4 - (isoWochentag(jan4) - 1);
    return montag1 + (kw - 1) * 7;
  }

  // Liefert {jahr, kw, montag} oder null, wenn die Woche nicht existiert.
  function parseWoche(text) {
    var m = /^(\d{4})-KW(\d{2})$/.exec(text || '');
    if (!m) return null;
    var jahr = parseInt(m[1], 10);
    var kw = parseInt(m[2], 10);
    if (kw < 1 || kw > 53) return null;
    var montag = mondagVonWoche(jahr, kw);
    // Donnerstag der Woche bestimmt das ISO-Jahr
    var donnerstagJahr = new Date((montag + 3) * 86400000).getUTCFullYear();
    if (donnerstagJahr !== jahr) return null;
    return { jahr: jahr, kw: kw, montag: montag };
  }

  // Liefert Tageszahl oder null
  function parseDatum(text) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
    if (!m) return null;
    var j = parseInt(m[1], 10), mo = parseInt(m[2], 10), t = parseInt(m[3], 10);
    var tz = tageszahl(j, mo, t);
    if (datumVonTageszahl(tz) !== text) return null;
    return tz;
  }

  // "HH:MM" -> Minuten oder null
  function parseZeit(text) {
    var m = /^(\d{2}):(\d{2})$/.exec(text || '');
    if (!m) return null;
    var h = parseInt(m[1], 10), mi = parseInt(m[2], 10);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  function parseGesendet(text) {
    var m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(text || '');
    if (!m) return false;
    return parseDatum(m[1]) !== null && parseZeit(m[2]) !== null;
  }

  function parseZahl(text) {
    if (!/^[+-]?\d+(\.\d+)?$/.test(text || '')) return null;
    return parseFloat(text);
  }

  // ---------- Rechen-Hilfen ----------

  function rundeMinuten(stunden) {
    var r = Math.round(Math.abs(stunden) * 60);
    return stunden < 0 ? -r : r;
  }

  function alsStunden(minuten) {
    var r = Math.round(Math.abs(minuten) / 60 * 100) / 100;
    r = minuten < 0 ? -r : r;
    return r === 0 ? 0 : r;
  }

  function basisname(pfad) {
    return String(pfad).split(/[\\/]/).pop();
  }

  // ---------- Dateiname ----------

  function dateiname(kuerzel, woche) {
    return 'zeit_' + kuerzel + '_' + woche + '.md';
  }

  // ---------- Lesen und Pruefen ----------

  function parseDatei(text, dname) {
    var fehler = [];
    function f(zeile, msg) {
      fehler.push({ zeile: zeile || 0, meldung: zeile ? 'Zeile ' + zeile + ': ' + msg : msg });
    }

    if (typeof text !== 'string') {
      f(0, 'Die Datei ist leer oder kann nicht gelesen werden.');
      return { ok: false, woche: null, fehler: fehler };
    }
    var zeilen = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    if (text.trim() === '') {
      f(0, 'Die Datei ist leer.');
      return { ok: false, woche: null, fehler: fehler };
    }

    // --- Kopf ---
    var kopf = {};
    var kopfZeile = {};
    var i = 0;
    for (; i < zeilen.length; i++) {
      var z = zeilen[i].trim();
      if (z === '' || z.charAt(0) === '#') continue;
      if (z.charAt(0) === '|') break;
      var m = /^([A-Za-z_]+)\s*:\s*(.*)$/.exec(z);
      if (!m) {
        f(i + 1, 'Diese Zeile gehört nicht ins Format: «' + z + '».');
        continue;
      }
      kopf[m[1].toLowerCase()] = m[2].trim();
      kopfZeile[m[1].toLowerCase()] = i + 1;
    }

    PFLICHTFELDER.forEach(function (feld) {
      if (!(feld in kopf) || kopf[feld] === '') {
        f(0, 'Pflichtfeld «' + feld + '» fehlt oder ist leer.');
      }
    });

    function istDa(feld) { return (feld in kopf) && kopf[feld] !== ''; }

    if (istDa('format') && kopf.format !== FORMAT) {
      f(kopfZeile.format, 'Unbekannte Formatversion «' + kopf.format + '». Erwartet wird «' + FORMAT + '».');
    }
    if (istDa('kuerzel') && !/^[A-Z]{1,5}$/.test(kopf.kuerzel)) {
      f(kopfZeile.kuerzel, 'Das Kürzel «' + kopf.kuerzel + '» ist ungültig. Erlaubt sind 1 bis 5 Grossbuchstaben (A-Z).');
    }
    var wocheInfo = null;
    if (istDa('woche')) {
      wocheInfo = parseWoche(kopf.woche);
      if (!wocheInfo) {
        f(kopfZeile.woche, 'Die Woche «' + kopf.woche + '» ist ungültig. Erwartet wird z. B. «2026-KW51» mit einer echten Kalenderwoche.');
      }
    }
    var tagessoll = null;
    if (istDa('tagessoll')) {
      tagessoll = parseZahl(kopf.tagessoll);
      if (tagessoll === null) {
        f(kopfZeile.tagessoll, 'Das Tagessoll «' + kopf.tagessoll + '» ist keine Zahl. Bitte einen Punkt als Dezimaltrenner verwenden (z. B. 8.4).');
      } else if (tagessoll < 0 || tagessoll > 24) {
        f(kopfZeile.tagessoll, 'Das Tagessoll «' + kopf.tagessoll + '» muss zwischen 0 und 24 Stunden liegen.');
        tagessoll = null;
      }
    }
    var uebertrag = null;
    if (istDa('uebertrag')) {
      uebertrag = parseZahl(kopf.uebertrag);
      if (uebertrag === null) {
        f(kopfZeile.uebertrag, 'Der Übertrag «' + kopf.uebertrag + '» ist keine Zahl. Bitte einen Punkt als Dezimaltrenner verwenden (z. B. -1.5).');
      }
    }
    if (istDa('gesendet') && !parseGesendet(kopf.gesendet)) {
      f(kopfZeile.gesendet, 'Das Sendedatum «' + kopf.gesendet + '» ist ungültig. Erwartet wird z. B. «2026-12-20T17:05».');
    }

    // --- Dateiname ---
    if (dname !== undefined && dname !== null && dname !== '') {
      var bn = basisname(dname);
      var dm = /^zeit_([A-Z]{1,5})_(\d{4}-KW\d{2})\.(md|txt)$/.exec(bn);
      if (!dm) {
        f(0, 'Der Dateiname «' + bn + '» ist falsch. Erwartet wird «zeit_<KÜRZEL>_<JJJJ>-KW<NN>.md», z. B. «zeit_AB_2026-KW51.md».');
      } else if ((istDa('kuerzel') && dm[1] !== kopf.kuerzel) || (istDa('woche') && dm[2] !== kopf.woche)) {
        f(0, 'Der Dateiname «' + bn + '» passt nicht zum Inhalt (Kürzel «' + (kopf.kuerzel || '?') + '», Woche «' + (kopf.woche || '?') + '»).');
      }
    }

    // --- Tabelle ---
    var eintraege = [];
    if (i >= zeilen.length) {
      f(0, 'Die Tabelle fehlt.');
    } else {
      var kopfzellen = zellen(zeilen[i]);
      var spaltenOk = kopfzellen.length === SPALTEN.length &&
        kopfzellen.every(function (c, k) { return c.toLowerCase() === SPALTEN[k]; });
      if (!spaltenOk) {
        f(i + 1, 'Die Tabellenspalten stimmen nicht. Erwartet werden genau diese 8 Spalten: ' + SPALTEN.join(' | ') + '.');
      } else {
        i++;
        // Trennzeile
        if (i < zeilen.length && /^\|[\s|:-]+$/.test(zeilen[i].trim()) && zeilen[i].indexOf('-') >= 0) i++;
        else f(i + 1, 'Unter der Spaltenüberschrift fehlt die Trennzeile (|---|---|...).');

        for (; i < zeilen.length; i++) {
          var rz = zeilen[i].trim();
          if (rz === '') continue;
          if (rz.charAt(0) !== '|') {
            f(i + 1, 'Diese Zeile gehört nicht zur Tabelle: «' + rz + '».');
            continue;
          }
          var c = zellen(rz);
          if (c.length !== SPALTEN.length) {
            f(i + 1, 'Die Zeile hat ' + c.length + ' statt ' + SPALTEN.length + ' Spalten.');
            continue;
          }
          var e = {};
          SPALTEN.forEach(function (name, k) { e[name] = c[k]; });
          pruefeEintrag(e, i + 1, wocheInfo, f);
          eintraege.push(e);
        }
      }
    }

    if (fehler.length > 0) return { ok: false, woche: null, fehler: fehler };
    return {
      ok: true,
      woche: {
        format: kopf.format,
        mitarbeiter: kopf.mitarbeiter,
        kuerzel: kopf.kuerzel,
        woche: kopf.woche,
        tagessoll: tagessoll,
        uebertrag: uebertrag,
        gesendet: kopf.gesendet,
        eintraege: eintraege
      },
      fehler: []
    };
  }

  function zellen(zeile) {
    var s = zeile.trim();
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.charAt(s.length - 1) === '|') s = s.slice(0, -1);
    return s.split('|').map(function (x) { return x.trim(); });
  }

  function pruefeEintrag(e, zeile, wocheInfo, f) {
    // Datum
    var tz = parseDatum(e.datum);
    if (tz === null) {
      f(zeile, 'Das Datum «' + e.datum + '» ist ungültig. Erwartet wird JJJJ-MM-TT, z. B. 2026-12-14.');
    } else if (wocheInfo && (tz < wocheInfo.montag || tz > wocheInfo.montag + 6)) {
      f(zeile, 'Das Datum ' + e.datum + ' liegt nicht in der Woche ' + wocheInfo.jahr + '-KW' + (wocheInfo.kw < 10 ? '0' : '') + wocheInfo.kw + '.');
    }

    // Art
    if (ARTEN.indexOf(e.art) < 0) {
      f(zeile, 'Die Art «' + e.art + '» ist unbekannt. Erlaubt sind: ' + ARTEN.join(', ') + '.');
      return;
    }

    // Zeiten einzeln lesen
    var namen = { beginn: 'Beginn', ende: 'Ende', pause_von: 'Pause von', pause_bis: 'Pause bis' };
    var w = {};
    var zeitFehler = false;
    Object.keys(namen).forEach(function (k) {
      if (e[k] === '') { w[k] = null; return; }
      var v = parseZeit(e[k]);
      if (v === null) {
        f(zeile, namen[k] + ' «' + e[k] + '» ist keine gültige Zeit. Erwartet wird HH:MM zwischen 00:00 und 23:59, z. B. 07:00.');
        zeitFehler = true;
      }
      w[k] = v;
    });

    if (e.art !== 'arbeit') {
      if (e.beginn || e.ende || e.pause_von || e.pause_bis) {
        f(zeile, 'Bei «' + e.art + '» dürfen keine Zeiten (Beginn, Ende, Pause) stehen.');
      }
      return;
    }
    if (zeitFehler) return;

    // arbeit
    if (e.beginn === '' || e.ende === '') {
      f(zeile, 'Bei «arbeit» müssen Beginn und Ende ausgefüllt sein.');
      return;
    }
    if (w.ende < w.beginn) {
      f(zeile, 'Ende ' + e.ende + ' liegt vor Beginn ' + e.beginn + '.');
      return;
    }
    if (w.ende === w.beginn) {
      f(zeile, 'Ende ' + e.ende + ' ist gleich wie Beginn ' + e.beginn + '. Das Ende muss nach dem Beginn liegen.');
      return;
    }
    var pv = e.pause_von !== '', pb = e.pause_bis !== '';
    if (pv !== pb) {
      f(zeile, 'Die Pause ist nur halb ausgefüllt. Bitte «Pause von» und «Pause bis» beide ausfüllen oder beide leer lassen.');
      return;
    }
    if (pv && pb) {
      if (w.pause_bis <= w.pause_von) {
        f(zeile, 'Pause bis ' + e.pause_bis + ' liegt nicht nach Pause von ' + e.pause_von + '.');
      } else if (w.pause_von < w.beginn || w.pause_bis > w.ende) {
        f(zeile, 'Die Pause ' + e.pause_von + '–' + e.pause_bis + ' liegt ausserhalb der Arbeitszeit ' + e.beginn + '–' + e.ende + '.');
      }
    }
  }

  // ---------- Schreiben ----------

  function erzeugeDatei(w) {
    var k = [];
    k.push('# Zeiterfassung');
    k.push('format: ' + w.format);
    k.push('mitarbeiter: ' + w.mitarbeiter);
    k.push('kuerzel: ' + w.kuerzel);
    k.push('woche: ' + w.woche);
    k.push('tagessoll: ' + w.tagessoll);
    k.push('uebertrag: ' + w.uebertrag);
    k.push('gesendet: ' + w.gesendet);
    k.push('');
    k.push('| ' + SPALTEN.join(' | ') + ' |');
    k.push('|' + SPALTEN.map(function () { return '---|'; }).join(''));
    (w.eintraege || []).forEach(function (e) {
      var zeile = '|';
      SPALTEN.forEach(function (name) {
        var v = e[name] === undefined || e[name] === null ? '' : String(e[name]);
        v = v.replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').trim();
        zeile += v === '' ? ' |' : ' ' + v + ' |';
      });
      k.push(zeile);
    });
    return k.join('\n') + '\n';
  }

  // ---------- Rechnen ----------

  function berechneWoche(w) {
    var info = parseWoche(w.woche);
    var tagesMin = rundeMinuten(Number(w.tagessoll));
    var tage = {};
    var order = [];
    var istMin = {}, sollMin = {};
    var j;
    if (info) {
      for (j = 0; j < 7; j++) {
        var d = datumVonTageszahl(info.montag + j);
        order.push(d);
        istMin[d] = 0;
        sollMin[d] = j < 5 ? tagesMin : 0;
      }
    }
    var gutschrift = {};
    var zaehler = { ferien: {}, krank: {}, feiertag: {}, kompensation: {} };

    (w.eintraege || []).forEach(function (e) {
      if (!(e.datum in istMin)) { istMin[e.datum] = 0; sollMin[e.datum] = 0; order.push(e.datum); }
      if (e.art === 'arbeit') {
        var b = parseZeit(e.beginn), en = parseZeit(e.ende);
        if (b === null || en === null) return;
        var min = en - b;
        var pv = parseZeit(e.pause_von), pb = parseZeit(e.pause_bis);
        if (pv !== null && pb !== null) min -= (pb - pv);
        istMin[e.datum] += min;
      } else if (e.art === 'ferien' || e.art === 'krank' || e.art === 'feiertag') {
        if (!gutschrift[e.datum]) {
          gutschrift[e.datum] = true;
          istMin[e.datum] += sollMin[e.datum];   // Gutschrift = Tagessoll (Sa/So: 0)
        }
      }
      if (zaehler[e.art] && sollMin[e.datum] > 0) zaehler[e.art][e.datum] = true;
    });

    var sumIst = 0, sumSoll = 0;
    order.sort();
    order.forEach(function (d) {
      sumIst += istMin[d];
      sumSoll += sollMin[d];
      tage[d] = {
        ist: alsStunden(istMin[d]),
        soll: alsStunden(sollMin[d]),
        saldo: alsStunden(istMin[d] - sollMin[d])
      };
    });
    var saldoMin = sumIst - sumSoll;
    var uebMin = rundeMinuten(Number(w.uebertrag) || 0);
    return {
      tage: tage,
      ist: alsStunden(sumIst),
      soll: alsStunden(sumSoll),
      saldo: alsStunden(saldoMin),
      saldoMitUebertrag: alsStunden(saldoMin + uebMin),
      ferienTage: Object.keys(zaehler.ferien).length,
      krankTage: Object.keys(zaehler.krank).length,
      feiertagTage: Object.keys(zaehler.feiertag).length,
      kompensationTage: Object.keys(zaehler.kompensation).length
    };
  }

  // ---------- Duplikatregel ----------

  // Eintraege brauchen kuerzel, woche, gesendet (auch Huellobjekte mit diesen Feldern).
  // Bei gleichem gesendet gewinnt der spaetere Eintrag in der Liste.
  function waehleNeueste(liste) {
    var beste = {};
    liste.forEach(function (w, idx) {
      var key = w.kuerzel + '|' + w.woche;
      var b = beste[key];
      if (!b || w.gesendet >= b.w.gesendet) beste[key] = { w: w, idx: idx };
    });
    var gueltig = [], ersetzt = [];
    liste.forEach(function (w, idx) {
      var b = beste[w.kuerzel + '|' + w.woche];
      (b.idx === idx ? gueltig : ersetzt).push(w);
    });
    return { gueltig: gueltig, ersetzt: ersetzt };
  }

  // ---------- Wochen-Hilfen (fuer App und Dashboard) ----------

  function p2(n) { return (n < 10 ? '0' : '') + n; }

  function wocheText(jahr, kw) { return jahr + '-KW' + p2(kw); }

  // "2026-12-14" -> "2026-KW51" oder null
  function wocheVonDatum(datum) {
    var tz = parseDatum(datum);
    if (tz === null) return null;
    var donnerstag = tz - (isoWochentag(tz) - 1) + 3;
    var jahr = new Date(donnerstag * 86400000).getUTCFullYear();
    var kw = Math.floor((donnerstag - tageszahl(jahr, 1, 1)) / 7) + 1;
    return wocheText(jahr, kw);
  }

  // Liste der 7 Datumstexte Mo..So oder []
  function tageDerWoche(woche) {
    var info = parseWoche(woche);
    if (!info) return [];
    var r = [];
    for (var j = 0; j < 7; j++) r.push(datumVonTageszahl(info.montag + j));
    return r;
  }

  // Woche um delta Wochen verschieben
  function verschiebeWoche(woche, delta) {
    var info = parseWoche(woche);
    if (!info) return null;
    return wocheVonDatum(datumVonTageszahl(info.montag + 7 * delta));
  }

  // Lokales Datum eines Date-Objekts als "JJJJ-MM-TT"
  function datumText(d) {
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }

  // Lokaler Zeitpunkt als "JJJJ-MM-TTTHH:MM"
  function zeitpunktText(d) {
    return datumText(d) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }

  // Eine einzelne Zeile pruefen (gleiche Regeln wie beim Lesen).
  // Liefert eine Liste verstaendlicher Meldungen (leer = in Ordnung).
  function pruefeZeile(e, woche) {
    var z = {};
    SPALTEN.forEach(function (s) { z[s] = e[s] === undefined || e[s] === null ? '' : String(e[s]).trim(); });
    var meldungen = [];
    pruefeEintrag(z, 0, woche ? parseWoche(woche) : null, function (zeile, msg) { meldungen.push(msg); });
    return meldungen;
  }

  // Minuten einer arbeit-Zeile (ohne Pruefung), sonst 0
  function minutenDerZeile(e) {
    if (e.art !== 'arbeit') return 0;
    var b = parseZeit(e.beginn), en = parseZeit(e.ende);
    if (b === null || en === null || en <= b) return 0;
    var min = en - b;
    var pv = parseZeit(e.pause_von), pb = parseZeit(e.pause_bis);
    if (pv !== null && pb !== null && pb > pv) min -= (pb - pv);
    return min;
  }

  return {
    wocheVonDatum: wocheVonDatum,
    tageDerWoche: tageDerWoche,
    verschiebeWoche: verschiebeWoche,
    datumText: datumText,
    zeitpunktText: zeitpunktText,
    pruefeZeile: pruefeZeile,
    minutenDerZeile: minutenDerZeile,
    alsStunden: alsStunden,
    FORMAT: FORMAT,
    SPALTEN: SPALTEN,
    ARTEN: ARTEN,
    WOCHENTAGE: WOCHENTAGE,
    parseDatei: parseDatei,
    erzeugeDatei: erzeugeDatei,
    dateiname: dateiname,
    berechneWoche: berechneWoche,
    waehleNeueste: waehleNeueste,
    parseWoche: parseWoche
  };
}));
