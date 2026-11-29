// 2.20 · FEAT-28 (επιβεβαίωση αυριανών υποδείξεων) + FEAT-27 (flag/δομή «Πώς πήγε;» με 1 πάτημα).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../confirm.js', import.meta.url), 'utf8');
const APP = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const HTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const SW = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const CODE = readFileSync(new URL('../apps-script/Code.js', import.meta.url), 'utf8');

const win = {};
vm.runInNewContext(SRC, { window: win });
const C = win.kwConfirm;

const pad = (n) => (n < 10 ? '0' : '') + n;
const stamp = (d) => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
const parse = (s) => { const m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)$/.exec(s || ''); return m ? new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]) : null; };
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const show = (id, y, m, d, h, over = {}) => {
  const w = new Date(y, m - 1, d, h, 0);
  return Object.assign({ id, name: id, phoneIntl: '+306900000000', showingDate: iso(w), showingTime: pad(h) + ':00', showingTs: w.getTime(), smsRemind: '' }, over);
};

test('αύριο με βάση το ημερολόγιο: τέλος μήνα, τέλος έτους, αλλαγή ώρας', () => {
  assert.equal(C.tomorrowIso(new Date(2026, 10, 30, 18).getTime()), '2026-12-01');
  assert.equal(C.tomorrowIso(new Date(2026, 11, 31, 23, 30).getTime()), '2027-01-01');
  assert.equal(C.tomorrowIso(new Date(2027, 2, 27, 23, 30).getTime()), '2027-03-28');   // πριν την αλλαγή ώρας
});

test('λίστα: μόνο αυριανές, με σειρά ώρας· όχι σημερινές ή μεθαυριανές', () => {
  const now = new Date(2026, 10, 29, 18).getTime();
  const leads = [show('B', 2026, 11, 30, 13), show('A', 2026, 11, 30, 10), show('today', 2026, 11, 29, 20), show('later', 2026, 12, 1, 10), { id: 'x' }];
  assert.deepEqual(C.list(leads, now, parse).map((x) => x.l.id), ['A', 'B']);
});

test('«στάλθηκε»: υπενθύμιση τις τελευταίες 48 ώρες· παλιότερη δεν μετράει', () => {
  const now = new Date(2026, 10, 29, 18);
  const leads = [
    show('fresh', 2026, 11, 30, 10, { smsRemind: stamp(new Date(2026, 10, 29, 17, 5)) }),
    show('old', 2026, 11, 30, 11, { smsRemind: stamp(new Date(2026, 10, 20, 9)) }),
    show('none', 2026, 11, 30, 12)
  ];
  const r = C.list(leads, now.getTime(), parse);
  assert.deepEqual(r.map((x) => [x.l.id, x.sent]), [['fresh', true], ['old', false], ['none', false]]);
});

test('μετρητής: μόνο από τις 17:00, χωρίς όσους δεν έχουν τηλέφωνο ή ενημερώθηκαν', () => {
  const leads = [
    show('A', 2026, 11, 30, 10),
    show('B', 2026, 11, 30, 11, { phoneIntl: '' }),
    show('C', 2026, 11, 30, 12, { smsRemind: '29/11/2026 17:01' })
  ];
  assert.equal(C.pending(leads, new Date(2026, 10, 29, 16, 59).getTime(), parse), 0);
  assert.equal(C.pending(leads, new Date(2026, 10, 29, 17, 0).getTime(), parse), 1);
});

test('WhatsApp: μόνο ψηφία, κείμενο κωδικοποιημένο· χωρίς έγκυρο τηλέφωνο, κενό', () => {
  assert.equal(C.waHref('+30 690 000 0000', 'Γεια σας & καλησπέρα'), 'https://wa.me/306900000000?text=' + encodeURIComponent('Γεια σας & καλησπέρα'));
  assert.equal(C.waHref('+3069', 'x'), '');
  assert.equal(C.waHref('', 'x'), '');
});

test('καλωδίωση: flags με προεπιλογή admin, νέο αρχείο στο shell, γέφυρα, popup', () => {
  assert.match(CODE, /quickCall: 'admin', showConfirm: 'admin'/);
  assert.match(SW, /'confirm\.js'/);
  assert.match(SW, /kw-shell-2\.20/);
  assert.match(HTML, /<script src="confirm\.js"><\/script>/);
  assert.match(HTML, /id="confbox"/);
  assert.match(HTML, /id="cn-quick"/);
  ['buildSmsText', 'nowStamp', 'smsHref', 'parseStamp', 'beacon', 'findLead', 'ico'].forEach((f) => assert.match(APP, new RegExp('window\\.' + f + ' = ' + f + ';'), 'λείπει από τη γέφυρα: ' + f));
  assert.match(APP, /'confbox'\]/);
});

test('FEAT-27: τα 4 κουμπιά γράφουν αποτέλεσμα που δέχεται ο server', () => {
  const allowed = JSON.parse(/const CL_RESULTS = (\[[^\]]*\])/.exec(CODE)[1].replace(/'/g, '"'));
  const quick = /var QUICK_CALL = \{([\s\S]*?)\n\};/.exec(APP)[1];
  const results = [...quick.matchAll(/result: '([^']+)'/g)].map((m) => m[1]);
  assert.equal(results.length, 4);
  results.forEach((r) => assert.ok(allowed.includes(r), r + ' δεν είναι στο CL_RESULTS'));
  const keys = [...HTML.matchAll(/data-q="(\w+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(keys, ['na', 'notint', 'show', 'talk']);
});
