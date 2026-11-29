// 2.20 · FEAT-28 · Επιβεβαίωση αυριανών υποδείξεων με 1 πάτημα (flag showConfirm)
//
// Από τις 17:00, στο «Σήμερα» εμφανίζεται μία γραμμή: «Επιβεβαίωσε τις αυριανές υποδείξεις».
// Ανοίγει λίστα με όσους έχουν υπόδειξη αύριο. Σε κάθε πελάτη: SMS ή WhatsApp με το
// έτοιμο μήνυμα υπενθύμισης του μεσίτη (⚙ → Μηνύματα SMS → Υπενθύμιση). Ένα πάτημα ανοίγει
// το μήνυμα· ο μεσίτης πατά μόνο «Αποστολή» (κανένα μήνυμα δεν φεύγει χωρίς αυτόν).
//
// Κόστος: 0 κλήσεις στον server για να ανοίξει. Το πάτημα γράφει «SMS υπενθύμισης» στην κλήση
// (beacon 'sms', kind 'reminder': το ίδιο με το κουμπί μέσα στον πελάτη). Χωρίς σήμα μπαίνει στην ουρά.
(function () {
  'use strict';
  var W = window;
  var HOUR = 3600000;
  var FROM_HOUR = 17;          // από τις 17:00 και μετά
  var SENT_WINDOW = 48 * HOUR; // «στάλθηκε» = υπενθύμιση τις τελευταίες 48 ώρες

  function on() { return !!(W.S && W.S.flags && W.S.flags.showConfirm); }

  function isoOf(d) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /** «Αύριο» με βάση το ημερολόγιο (όχι +24 ώρες): σωστό και στην αλλαγή ώρας. */
  function tomorrowIso(now) {
    var d = new Date(now);
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12);
    return isoOf(d);
  }

  /** Στάλθηκε υπενθύμιση πρόσφατα; parse = parseStamp («ηη/μμ/εεεε ωω:λλ» → Date). */
  function wasSent(l, now, parse) {
    var d = l.smsRemind && parse(l.smsRemind);
    return !!(d && now - d.getTime() < SENT_WINDOW && d.getTime() <= now + 60000);
  }

  /**
   * Οι αυριανές υποδείξεις, με τη σειρά της ώρας.
   * leads: S.leads · now: ms · parse: parseStamp. Καθαρή συνάρτηση (τρέχει και στα tests).
   */
  function list(leads, now, parse) {
    var day = tomorrowIso(now);
    return (leads || []).filter(function (l) {
      return l && l.showingDate === day && l.showingTs > now;
    }).map(function (l) {
      return { l: l, sent: wasSent(l, now, parse), phone: !!l.phoneIntl };
    }).sort(function (a, b) { return (a.l.showingTs || 0) - (b.l.showingTs || 0); });
  }

  /** Πόσοι θέλουν ακόμα μήνυμα (με τηλέφωνο, χωρίς υπενθύμιση). Δείχνεται μόνο από τις 17:00. */
  function pending(leads, now, parse) {
    if (new Date(now).getHours() < FROM_HOUR) return 0;
    return list(leads, now, parse).filter(function (x) { return x.phone && !x.sent; }).length;
  }

  /** wa.me θέλει μόνο ψηφία, με κωδικό χώρας (π.χ. 3069…). */
  function waHref(phoneIntl, text) {
    var d = String(phoneIntl || '').replace(/\D/g, '');
    return d.length >= 10 ? 'https://wa.me/' + d + '?text=' + encodeURIComponent(text) : '';
  }

  // ── Οθόνη ──

  function count() { return on() ? pending(W.S.leads, Date.now(), W.parseStamp) : 0; }

  function row(x) {
    var l = x.l, esc = W.esc;
    var text = W.buildSmsText(l, W.S.me, 'el', 'reminder');
    var sms = x.phone ? W.smsHref(l.phoneIntl, text) : '';
    var wa = x.phone ? waHref(l.phoneIntl, text) : '';
    var sub = [l.showingTime, l.address || l.property].filter(Boolean).join(' · ');
    var tag = !x.phone ? '<i class="tag noanswer">Χωρίς τηλέφωνο</i>'
      : x.sent ? '<i class="tag answered">✓ Στάλθηκε</i>' : '';
    return '<div class="cf-row' + (x.sent ? ' is-sent' : '') + '">' +
      '<div class="cf-who"><b>' + esc(l.name || 'Χωρίς όνομα') + '</b><span>' + esc(sub) + '</span>' + tag + '</div>' +
      (x.phone ? '<div class="cf-acts">' +
        '<a class="btn' + (x.sent ? '' : ' solid-red') + '" data-cf="' + esc(l.id) + '" href="' + esc(sms) + '">' + W.ico('sms') + '<span>' + (x.sent ? 'SMS ξανά' : 'SMS') + '</span></a>' +
        (wa ? '<a class="btn" data-cf="' + esc(l.id) + '" href="' + esc(wa) + '" target="_blank" rel="noopener">' + W.ico('sms') + '<span>WhatsApp</span></a>' : '') +
      '</div>' : '') +
    '</div>';
  }

  function render() {
    var box = W.$('cf-body');
    var all = list(W.S.leads, Date.now(), W.parseStamp);
    if (!all.length) {
      box.innerHTML = '<div class="empty small"><b>Καμία υπόδειξη αύριο</b>Όταν κλείσεις υπόδειξη για αύριο, θα τη δεις εδώ.</div>';
      return;
    }
    var left = all.filter(function (x) { return x.phone && !x.sent; }).length;
    box.innerHTML = '<p class="cl-step">' + (left ? 'Μένουν ' + left + ' από ' + all.length : 'Όλοι ενημερώθηκαν ✓') + '</p>' +
      all.map(row).join('');
    box.querySelectorAll('[data-cf]').forEach(function (a) {
      a.addEventListener('click', function () { mark(a.dataset.cf); });
    });
  }

  /** Το μήνυμα ανοίγει από το href· εδώ μόνο καταγράφουμε (ίδιο με το κουμπί μέσα στον πελάτη). */
  function mark(id) {
    var l = W.findLead(id);
    if (!l) return;
    l.smsRemind = W.nowStamp();
    W.beacon('sms', { id: id, kind: 'reminder' });
    // Ξαναζωγραφίζουμε αφού ανοίξει η εφαρμογή μηνυμάτων (αλλιώς ο browser ακυρώνει το link).
    setTimeout(function () { render(); W.render(); }, 400);
  }

  function open() {
    if (!on()) return;
    render();
    W.openPop('confbox');
  }

  W.kwConfirm = { open: open, count: count, list: list, pending: pending, waHref: waHref, tomorrowIso: tomorrowIso };
  if (W.S && W.S.boot && typeof W.render === 'function') W.render();
})();
