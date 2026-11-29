// 2.20 · E2E σε πραγματικό Chrome κινητού: FEAT-27 «Πώς πήγε;» με 1 πάτημα, FEAT-28 επιβεβαίωση αυριανών υποδείξεων.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
let pw;
try { pw = await import('playwright-core'); } catch (e) {
  try { pw = await import('/opt/npm-tools/node_modules/playwright/index.mjs'); } catch (x) { pw = null; }
}
const skip = !pw ? 'χωρίς playwright-core' : false;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/json', '.png': 'image/png' };
let server, base, browser;

const now = Date.now();
const pad = (n) => (n < 10 ? '0' : '') + n;
const T = new Date(); const TM = new Date(T.getFullYear(), T.getMonth(), T.getDate() + 1, 12);
const TOMORROW = TM.getFullYear() + '-' + pad(TM.getMonth() + 1) + '-' + pad(TM.getDate());
const TMR_TS = (h) => new Date(TM.getFullYear(), TM.getMonth(), TM.getDate(), Math.floor(h), (h % 1) * 60).getTime();
const ST = ['Αναπάντητη', 'Απαντημένη', 'Δεν απάντησε', 'Υπόδειξη', 'Κλειστή', 'Δεν ενδιαφέρθηκε'];
const lead = (id, name, status, over = {}) => ({ id, name, status, property: 'Διαμέρισμα 80τμ', code: 'A-12', phone: '6900000000', phoneIntl: '+306900000000',
  date: '13/11/2026 07:00', ts: now - 3600e3, source: 'Spitogatos', history: [], outcome: '', offer: '', showingTs: 0, ...over });

function boot(flags) {
  return {
    session: { device: 'Android · εφαρμογή', since: '' }, roles: { agent: true }, env: 'test', version: '1.28',
    agent: { name: 'Test Agent', smsName: 'T', phone: '', link: '', calendar: {}, prefs: {} },
    defaults: { templates: {}, colors: {} }, placeholders: [], callLog: {}, docsRequires: '', maxUploadMb: 10,
    docSlots: [{ key: 'pea', label: 'ΠΕΑ' }, { key: 'mandate', label: 'Εντολή' }],
    reqSlots: [{ key: 'title', label: 'Τίτλος ιδιοκτησίας' }, { key: 'e9', label: 'Ε9' }], billSlots: [],
    mapEnabled: false, outcomes: ['Ενδιαφέρθηκε', 'Θέλει δεύτερη υπόδειξη', 'Δεν ενδιαφέρθηκε', 'Δεν ήρθε'], mandateSoon: 30, tasks: [], drive: null,
    appAccount: '', push: { ready: false, devices: 0 }, smsMode: 'manual', office: {}, forms: [], bookingUrl: '', statuses: ST,
    leads: [
      lead('L1', 'Αλέξης Α', 'Απαντημένη'),
      lead('L2', 'Βάσω Β', 'Υπόδειξη', { showingDate: TOMORROW, showingTime: '10:00', showingTs: TMR_TS(10), showingAt: '', address: 'Ερατοσθένους 5' }),
      lead('L3', 'Γιώργος Γ', 'Υπόδειξη', { showingDate: TOMORROW, showingTime: '12:30', showingTs: TMR_TS(12.5), showingAt: '', phone: '', phoneIntl: '' }),
      lead('L4', 'Δήμητρα Δ', 'Αναπάντητη')
    ],
    props: [{ code: 'A-12', street: 'Ερατοσθένους 5', area: 'Παγκράτι', price: 250000, sqm: 80, title: 'Διαμέρισμα', mine: true }],
    reviews: [], flags
  };
}


async function openApp(flags, at) {
  const ctx = await browser.newContext({ ...pw.devices['Pixel 7'], locale: 'el-GR', serviceWorkers: 'block' });
  const errors = [], sent = [];
  await ctx.route(/script\.google\.com/, async (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    sent.push({ a: b.action, d: b.data });
    const L = (id, st) => lead(id, 'x', st, { calls: [] });
    const data = b.action === 'bootstrap' ? boot(flags)
      : b.action === 'leads' ? boot(flags).leads
      : b.action === 'callNote' ? { lead: L(b.data.id, 'Απαντημένη'), masked: false }
      : b.action === 'status' ? L(b.data.id, b.data.status) : {};
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data }) });
  });
  await ctx.route(/gstatic|googleapis|firebase/, (r) => r.abort());
  await ctx.addInitScript(() => { localStorage.setItem('kw_token', 'TEST'); });
  const page = await ctx.newPage();
  if (at) await page.clock.install({ time: at });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForFunction(() => window.S && window.S.boot, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  return { ctx, page, errors, sent };
}

/** Σαν να πάτησε «Κλήση» πριν 10" και να γύρισε στην εφαρμογή. */
async function backFromCall(page, id) {
  await page.evaluate((id) => {
    window.S.pendingCall = { lead: id, cid: 'abcdef123456', at: Date.now() - 10000, name: 'Αλέξης Α' };
    document.dispatchEvent(new Event('visibilitychange'));
  }, id);
  await page.waitForSelector('#callnote:not([hidden])', { timeout: 3000 });
}

before(async () => {
  if (skip) return;
  server = createServer(async (req, res) => {
    let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    if (p.endsWith('/')) p += 'index.html';
    try { const body = await readFile(join(ROOT, p)); res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); }
    catch (e) { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port + '/';
  browser = await pw.chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

test('FEAT-27: χωρίς flag, το «Πώς πήγε;» μένει όπως ήταν (επιλογή + Αποθήκευση)', { skip }, async () => {
  const a = await openApp({});
  await backFromCall(a.page, 'L1');
  assert.equal(await a.page.locator('#cn-quick').isVisible(), false);
  assert.equal(await a.page.locator('#cn-save').isVisible(), true);
  assert.equal(await a.page.locator('#cn-result').isVisible(), true);
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});

test('FEAT-27: «Μιλήσαμε» = 1 πάτημα, αποθηκεύει με τη σημείωση και κλείνει', { skip }, async () => {
  const a = await openApp({ quickCall: true });
  await backFromCall(a.page, 'L1');
  assert.equal(await a.page.locator('#cn-save').isVisible(), false);
  assert.equal(await a.page.locator('#cn-quick [data-q]').count(), 4);
  await a.page.fill('#cn-note', 'Ψάχνει 2άρι');
  await a.page.locator('#cn-quick [data-q="talk"]').click();
  await a.page.waitForSelector('#callnote[hidden]', { state: 'attached', timeout: 3000 });
  const cn = a.sent.filter((x) => x.a === 'callNote');
  assert.equal(cn.length, 1);
  assert.equal(cn[0].d.result, 'Μιλήσαμε');
  assert.equal(cn[0].d.note, 'Ψάχνει 2άρι');
  assert.equal(a.sent.filter((x) => x.a === 'status').length, 0);
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});

test('FEAT-27: «Δεν ενδιαφέρθηκε» γράφει την κλήση και αλλάζει κατάσταση', { skip }, async () => {
  const a = await openApp({ quickCall: true });
  await backFromCall(a.page, 'L1');
  await a.page.locator('#cn-quick [data-q="notint"]').click();
  await a.page.waitForTimeout(600);
  const st = a.sent.filter((x) => x.a === 'status');
  assert.equal(a.sent.filter((x) => x.a === 'callNote')[0].d.result, 'Μιλήσαμε');
  assert.equal(st.length, 1);
  assert.equal(st[0].d.status, 'Δεν ενδιαφέρθηκε');
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});

test('FEAT-27: «Δεν απάντησε» → κατάσταση Δεν απάντησε (follow-up)', { skip }, async () => {
  const a = await openApp({ quickCall: true });
  await backFromCall(a.page, 'L1');
  await a.page.locator('#cn-quick [data-q="na"]').click();
  await a.page.waitForTimeout(600);
  assert.equal(a.sent.filter((x) => x.a === 'callNote')[0].d.result, 'Δεν απάντησε');
  assert.equal(a.sent.filter((x) => x.a === 'status')[0].d.status, 'Δεν απάντησε');
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});

test('FEAT-27: «Κλείσαμε υπόδειξη» ανοίγει τον πελάτη με «Νέα υπόδειξη»', { skip }, async () => {
  const a = await openApp({ quickCall: true });
  await backFromCall(a.page, 'L1');
  await a.page.locator('#cn-quick [data-q="show"]').click();
  await a.page.waitForSelector('#showing:not([hidden])', { timeout: 3000 });
  assert.match(await a.page.locator('#s-title').innerText(), /Νέα υπόδειξη/);
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});

test('FEAT-28: λίστα αυριανών με SMS/WhatsApp· το πάτημα σημειώνει «Στάλθηκε»', { skip }, async () => {
  const a = await openApp({ showConfirm: true });
  await a.page.evaluate(() => window.kwConfirm.open());
  await a.page.waitForSelector('#confbox:not([hidden])');
  const rows = a.page.locator('#cf-body .cf-row');
  assert.equal(await rows.count(), 2);
  assert.match(await rows.nth(0).innerText(), /Βάσω Β[\s\S]*10:00/);
  assert.match(await rows.nth(1).innerText(), /Χωρίς τηλέφωνο/);
  const sms = await rows.nth(0).locator('a').nth(0).getAttribute('href');
  const wa = await rows.nth(0).locator('a').nth(1).getAttribute('href');
  assert.match(sms, /^sms:\+306900000000\?body=/);
  assert.match(wa, /^https:\/\/wa\.me\/306900000000\?text=/);
  assert.ok(decodeURIComponent(wa.split('text=')[1]).length > 10, 'άδειο μήνυμα');
  // Το πάτημα: δεν ακολουθούμε το sms: link στο test, καλούμε ό,τι καλεί το click.
  await a.page.evaluate(() => { const el = document.querySelector('#cf-body a[data-cf]'); el.addEventListener('click', (e) => e.preventDefault(), { capture: true }); el.click(); });
  await a.page.waitForTimeout(700);
  assert.match(await a.page.locator('#cf-body .cf-row').nth(0).innerText(), /Στάλθηκε/);
  assert.match(await a.page.locator('#cf-body .cl-step').innerText(), /Όλοι ενημερώθηκαν/);
  assert.equal(a.sent.filter((x) => x.a === 'sms' && x.d.kind === 'reminder' && x.d.id === 'L2').length, 1);
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});

test('FEAT-28: γραμμή στο «Σήμερα» μόνο με flag και μόνο από τις 17:00', { skip }, async () => {
  const off = await openApp({});
  assert.equal(await off.page.evaluate(() => window.kwConfirm.count()), 0);
  await off.ctx.close();
  const a = await openApp({ showConfirm: true });
  const expect = new Date().getHours() >= 17 ? 1 : 0;
  assert.equal(await a.page.evaluate(() => window.kwConfirm.count()), expect);
  await a.page.evaluate(() => window.goto('today'));
  await a.page.waitForTimeout(300);
  assert.equal(await a.page.locator('[data-confirm]:visible').count() > 0, expect === 1);
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});

test('FEAT-28: στις 18:00 η γραμμή είναι πρώτη στο «Σήμερα» και ανοίγει τη λίστα', { skip }, async () => {
  const at = new Date(T.getFullYear(), T.getMonth(), T.getDate(), 18, 0);
  const a = await openApp({ showConfirm: true }, at);
  assert.equal(await a.page.evaluate(() => window.kwConfirm.count()), 1);   // Βάσω (ο Γιώργος δεν έχει τηλέφωνο)
  await a.page.evaluate(() => window.goto('today'));
  await a.page.waitForTimeout(300);
  const row = a.page.locator('[data-confirm]:visible').first();
  assert.match(await row.innerText(), /Επιβεβαίωσε τις αυριανές υποδείξεις[\s\S]*1 πελάτης/);
  await row.click();
  await a.page.waitForSelector('#confbox:not([hidden])', { timeout: 3000 });
  assert.equal(await a.page.locator('#cf-body .cf-row').count(), 2);
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});

test('FEAT-27: χωρίς σήμα, το πάτημα μπαίνει στην ουρά και το παράθυρο κλείνει', { skip }, async () => {
  const a = await openApp({ quickCall: true });
  await backFromCall(a.page, 'L1');
  await a.ctx.setOffline(true);
  await a.page.locator('#cn-quick [data-q="notint"]').click();
  await a.page.waitForSelector('#callnote[hidden]', { state: 'attached', timeout: 3000 });
  const q = await a.page.evaluate(() => window.S.queue.map((o) => o.a + ':' + (o.d.status || o.d.result)));
  assert.deepEqual(q, ['callNote:Μιλήσαμε', 'status:Δεν ενδιαφέρθηκε']);
  assert.equal(await a.page.evaluate(() => window.findLead('L1').status), 'Δεν ενδιαφέρθηκε');
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});
