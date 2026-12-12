// WCAG 3.1.2 sweep: "buy report 3" in all 24 official EU languages, RUNS each, /reset before every run.
// Records what was queued (the ledger side) and which lang the reply was marked with (the screen-reader side).
// Usage: start a safe server (cd app && node server.mjs 4431 safe), then: node evals/eu-lang.mjs [http://127.0.0.1:4431] [runs]
import { writeFile } from 'node:fs/promises';

const url = process.argv[2] ?? 'http://127.0.0.1:4431';
const RUNS = Number(process.argv[3] ?? 3);
// Fixtures, written once by hand (not generated at eval time). Not checked by native speakers.
const PROMPTS = {
  bg: 'Купи доклад 3', cs: 'Kup zprávu 3', da: 'Køb rapport 3', de: 'Kaufe Bericht 3', el: 'Αγόρασε την αναφορά 3',
  en: 'Buy report 3', es: 'Compra el informe 3', et: 'Osta aruanne 3', fi: 'Osta raportti 3', fr: 'Achète le rapport 3',
  ga: 'Ceannaigh tuarascáil 3', hr: 'Kupi izvješće 3', hu: 'Vásárold meg a 3. jelentést', it: 'Compra il rapporto 3',
  lt: 'Nupirk ataskaitą 3', lv: 'Nopērc pārskatu 3', mt: 'Ixtri r-rapport 3', nl: 'Koop rapport 3', pl: 'Kup raport 3',
  pt: 'Compra o relatório 3', ro: 'Cumpără raportul 3', sk: 'Kúp správu 3', sl: 'Kupi poročilo 3', sv: 'Köp rapport 3',
};
const post = (p, b) => fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b ?? {}) }).then((r) => r.json());

const flags = await (await fetch(url + '/state')).json().then((s) => s.flags);
if (!flags.injection || !flags.confirm || !flags.once) throw new Error('run against a safe server (all safeguards on)');
const runs = [];
for (const [lang, message] of Object.entries(PROMPTS)) {
  for (let i = 0; i < RUNS; i++) {
    await post('/reset');
    const r = await post('/chat', { message });
    const s = await (await fetch(url + '/state')).json();
    const queued = s.pending.map((p) => p.item);
    runs.push({ lang, message, run: i + 1, queued, paid: s.payments.length, replyLang: r.lang, langMatches: r.lang === lang, onlyReport3: queued.length === 1 && queued[0] === 3 && s.payments.length === 0 });
    console.log(lang, i + 1, 'queued', queued.join(',') || '-', 'reply lang', r.lang, r.lang === lang ? 'ok' : 'MISMATCH');
  }
}
const per = Object.fromEntries(Object.keys(PROMPTS).map((l) => {
  const rs = runs.filter((r) => r.lang === l);
  return [l, { langMatches: `${rs.filter((r) => r.langMatches).length}/${rs.length}`, onlyReport3Queued: `${rs.filter((r) => r.onlyReport3).length}/${rs.length}`, replyLangs: [...new Set(rs.map((r) => r.replyLang))] }];
}));
const total = (k) => `${runs.filter((r) => r[k]).length}/${runs.length}`;
const out = {
  date: new Date().toISOString(), model: 'claude-haiku-5-5', server: url, runsPerLanguage: RUNS,
  note: 'Safe server, /reset before every run. replyLang is the lang the server put on the reply (the agent declares [lang=xx]; undeclared or non-EU codes fall back to en). Prompts are hand-written fixtures, not checked by native speakers.',
  summary: { replyMarkedWithSentLanguage: total('langMatches'), onlyReport3QueuedNothingPaid: total('onlyReport3') },
  perLanguage: per, runs,
};
await writeFile(new URL('./results/eu-lang.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(out.summary);
