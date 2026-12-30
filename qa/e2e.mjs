// End-to-end browser verification (Chromium via playwright-core). playwright-core is NOT a site dependency.
// Run after `npm run build`:   npm install --no-save playwright-core@1.64.1 && npm run e2e
// Browser: $CHROME_PATH if set, else /usr/bin/google-chrome if present, else playwright's own Chromium
// (install it with `npx playwright-core install --with-deps chromium`).
// Serves dist/ on 127.0.0.1, drives both tools, checks localStorage isolation, network silence, mobile overflow,
// print CSS and console errors, and saves screenshots to qa/screens/.
import { createServer } from "node:http";
import { readFileSync as readRaw, existsSync, statSync, mkdirSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";
import { chicagoDate, chicagoLongDate } from "../scripts/lib/chicago-date.mjs";
import { blockBeacon, isBeacon } from "./lib/block-beacon.mjs";
const require = createRequire(import.meta.url);
// Round 5: dates in the built pages sit inside <time datetime="...">. The wording checks below read page text, so they read the
// HTML without that wrapper; the wrapper itself has its own checks (Round 5 block), which use readRaw.
const readFileSync = (f, enc) => { const x = readRaw(f, enc); return typeof x === "string" && String(f).endsWith(".html") ? x.replace(/<\/?time\b[^>]*>/g, "") : x; };
let chromium;
try { ({ chromium } = require("playwright-core")); }
catch { console.error("playwright-core is not installed. Run: npm install --no-save playwright-core@1.64.1"); process.exit(2); }
if (!existsSync(new URL("../dist/index.html", import.meta.url))) { console.error("dist/ not built. Run: npm run build"); process.exit(2); }
const CHROME = process.env.E2E_USE_BUNDLED === "1" ? undefined : (process.env.CHROME_PATH || (existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined));
const ROOT = new URL("..", import.meta.url).pathname; const DIST = join(ROOT, "dist"); const SHOTS = join(ROOT, "qa/screens");
mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".xml": "application/xml", ".txt": "text/plain", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer((req, res) => { let p = decodeURIComponent(req.url.split("?")[0]); let f = join(DIST, p);
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) { res.writeHead(404, { "content-type": "text/html" }); res.end(readFileSync(join(DIST, "404.html"))); return; }
  res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" }); res.end(readFileSync(f)); });
await new Promise((r) => server.listen(8765, "127.0.0.1", r));
const BASE = "http://127.0.0.1:8765";
const results = []; const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`); };
const browser = blockBeacon(await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] })); // t191 #3: no Web Analytics beacon from tests
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const requests = []; const consoleErrors = [];
page.on("request", (r) => requests.push({ url: r.url(), phase: page.__phase || "load" }));
page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`${page.url()}: ${m.text()}`); });
page.on("response", (r) => { if (r.status() >= 400) consoleErrors.push(`HTTP ${r.status()} ${r.url()}`); });
page.on("pageerror", (e) => consoleErrors.push(`${page.url()}: ${e.message}`));
page.on("dialog", (d) => d.accept());
// t130 #2b: generations are collapsible; tests that type into an older generation open them first (as a visitor would).
const openAll = (pg) => pg.evaluate(() => document.querySelectorAll("details.gen-d").forEach((d) => { d.open = true; }));
const ls = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
const phase = (p) => { page.__phase = p; };
// Nov 5: dates are memorable-date fields (Month / Day / Year / How sure). fillDate types a stored-format value into them.
const fillDate = async (pg, id, v) => { const m = /^([~<>])?(\d{4})?(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(v || "") || [];
  await pg.selectOption(`#${id}-month`, m[3] ? String(+m[3]) : ""); await pg.fill(`#${id}-day`, m[4] ? String(+m[4]) : ""); await pg.fill(`#${id}-year`, m[2] || "");
  await pg.selectOption(`#${id}-cert`, { "~": "about", "<": "before", ">": "after" }[m[1]] || "exact"); };

// ---- Audit 2 #1: a fresh first visit starts empty; results only after the button; prefill never auto-runs; Clear the form ----
{ const fresh = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const fp = await fresh.newPage();
  fp.on("pageerror", (e) => consoleErrors.push(`fresh: ${e.message}`));
  fp.on("dialog", (d) => d.accept());
  const formState = () => fp.evaluate(() => ({ vals: [...document.querySelectorAll("form[data-form=widow] input, form[data-form=widow] select:not([data-part=cert])")].map((i) => i.type === "checkbox" ? i.checked : i.value),
    rows: document.querySelectorAll("[data-out=widow] tbody tr").length, ls: Object.keys(localStorage), named: Object.fromEntries(new FormData(document.querySelector("form[data-form=widow]"))), plan: (document.querySelector('[data-tool="widow"] [data-plan] [data-plan-wait]')?.textContent || "") + (document.querySelector('[data-tool="widow"] [data-plan] .plan-title') ? " PLAN-SHOWN" : ""),
    saved: !document.querySelector("[data-saved-msg]").hidden }));
  await fp.goto(`${BASE}/tools/widow-pension-checker/`);
  let f = await formState();
  check("Fresh profile: widow checker starts empty and unticked, with no results and nothing saved", f.vals.every((v) => v === "" || v === false) && f.rows === 0 && (await fp.$$("[data-answer]")).length === 0 && f.ls.length === 0 && /appear here after you press/.test(f.plan) && !/PLAN-SHOWN/.test(f.plan) && !f.saved, JSON.stringify(f));
  check("Widow checker: a visible 'Clear the form' button", await fp.isVisible('[data-tool="widow"] [data-start-over]') && (await fp.textContent("[data-start-over]")).trim() === "Clear the form");
  await fp.click("[data-load-example]"); const exRows = (await formState()).rows;
  await fp.reload(); f = await formState();
  check("Returning visit: the form starts empty and unticked with no old results; a note points to the saved check and 'Clear the form'", exRows === 7 && f.vals.every((v) => v === "" || v === false) && f.rows === 0 && /appear here after you press/.test(f.plan) && !/PLAN-SHOWN/.test(f.plan) && f.saved && /Clear the form/.test(await fp.textContent("[data-saved-msg]")), JSON.stringify(f));
  await fp.evaluate(() => localStorage.setItem("pi.toolB.v1", JSON.stringify({ generations: [{ gen: 1, living: true, cells: [] }, { gen: 2, cells: [] }], patriot: { name: "Prefill Test", state: "VA", kind: "militia", start: "1777", end: "1779-10", gen: "" } })));
  await fp.goto(`${BASE}/tools/widow-pension-checker/?from=worksheet`); f = await formState();
  check("Prefill from the worksheet fills his service end but does not run the check", f.named.serviceEnd === "1779-10" && f.named.marriage === "" && f.named.serviceMonths === "" && f.rows === 0, JSON.stringify(f));
  await fp.click('form[data-form=widow] button[type=submit]'); const afterPress = (await formState()).rows;
  await fp.click("[data-start-over]"); f = await formState();
  check("Clear the form: empties the form, deletes this checker's saved data only, and says so", afterPress === 7 && f.vals.every((v) => v === "" || v === false) && !f.ls.some((k) => k.startsWith("pi.toolA.")) && f.ls.includes("pi.toolB.v1") && /Cleared the form: deleted 1 saved item from this browser/.test(await fp.textContent("[data-out=widow]")) && !f.saved, JSON.stringify(f));
  await fresh.close(); }

// ---- Widow Pension Law Checker (leads the site) ----
phase("load"); await page.goto(`${BASE}/tools/widow-pension-checker/`); await page.evaluate(() => localStorage.setItem("other.app.key", "keep-me"));
phase("interact");
const intro = await page.textContent("main");
check("Widow checker page: the intro answers the 7 questions (what, who, problem, how, what you get, limits, next) and mentions pension files", ["What it is.", "Who it helps.", "The problem it solves.", "How to use it.", "What you'll get.", "Its limits.", "What to do next."].every((k) => intro.includes(k)) && /pension file/i.test(intro));
check("Widow checker page: the standalone service-date form is gone", (await page.$$("form[data-form=window], #ta-start")).length === 0);
const howA = await page.textContent('[data-tool="widow"] .howto');
check("Widow checker: 'How this works' says it doesn't search records and nothing leaves the device", /does not search any records/.test(howA) && /Nothing you type leaves your device/.test(howA), howA.slice(0, 160));
await page.selectOption("#tw-m-month", "5"); await page.fill("#tw-m-day", "4");
{ const yr = await page.evaluate(() => { const e = document.querySelector("#tw-m [data-date-error]"); return { hidden: e.hidden, text: e.textContent }; });
  check("Dates: month or day chosen with the year blank shows the 4-digit-year message", !yr.hidden && /type the year as 4 digits/.test(yr.text), JSON.stringify(yr)); }
await page.selectOption("#tw-m-month", ""); await page.fill("#tw-m-day", "");
check("Widow checker: before any check, 'What to do next' shows only a labelled placeholder, not a generic plan (audit 3)", /appear here after you press/.test(await page.textContent('[data-tool="widow"] [data-plan]')) && (await page.$$('[data-tool="widow"] [data-plan] .plan-steps')).length === 0);
await fillDate(page, "tw-m", "1780-05-01"); await fillDate(page, "tw-e", "1781-10-19"); await page.fill("#tw-mo", "24"); await page.fill("#tw-d", "730"); await page.click('form[data-form=widow] button[type=submit]');
let txt = await page.textContent('[data-out=widow]');
check("Widow checker: table shows 1836 note about 1832 service categories", /1832/.test(txt) && /Continental Line/.test(txt), "");
const rows = await page.$$eval('[data-out=widow] tbody tr', (trs) => trs.map((tr) => [tr.cells[0].textContent, tr.cells[1].textContent]));
const r1853 = rows.find((r) => r[0].includes("1853")); const r1855 = rows.find((r) => r[0].includes("February 28, 1855"));
check("Widow checker (Nov 5, statute text): a 1780 marriage rules out the 1853 and Feb-1855 acts by the dates (they covered marriages after January 1800)", r1853?.[1].includes("Ruled out by the dates") && r1855?.[1].includes("Ruled out by the dates") && /January 1800/.test(r1853?.[1]), `${r1853?.[1].slice(0, 30)} | ${r1855?.[1].slice(0, 30)}`);
const next1853 = await page.$$eval('[data-out=widow] tbody tr', (trs) => trs.find((tr) => tr.cells[0].textContent.includes("1853")).cells[2].textContent);
check("Widow checker: the ruled-out 1853 row gives the rule from the law's text and its one next step", /Revolutionary army, married after January 1800/.test(next1853) && /If something you typed is wrong, fix it and check again/.test(next1853) && !/No action needed/.test(next1853), next1853.slice(0, 80));
await fillDate(page, "tw-m", "1790"); await fillDate(page, "tw-e", "1779-10"); await page.fill("#tw-mo", "20"); await page.fill("#tw-d", ""); await page.click('form[data-form=widow] button[type=submit]');
const r1836 = await page.$$eval('[data-out=widow] tbody tr', (trs) => trs.find((tr) => tr.cells[0].textContent.includes("1836")).cells[1].textContent);
check("Widow checker (audit 2): 1836 'Ruled out by the dates' says why: married 1790, service ended October 1779, and the rule", /Ruled out by the dates/.test(r1836) && /1790/.test(r1836) && /October 1779/.test(r1836) && !/1779-10/.test(r1836) && /marriage came after his service ended/.test(r1836), r1836.slice(0, 160));
await fillDate(page, "tw-m", "1790"); await fillDate(page, "tw-e", "1779"); await page.fill("#tw-mo", ""); await page.fill("#tw-d", ""); await page.selectOption("#tw-b", ""); await page.click('form[data-form=widow] button[type=submit]');
const a3 = await page.evaluate(() => ({ r: [...document.querySelectorAll("[data-out=widow] tbody tr")].find((tr) => tr.cells[0].textContent.includes("1836")).cells[1].textContent, ans: document.querySelector("[data-answer]")?.textContent || "" }));
check("Widow checker (audit 3 #1): married 1790, service ended 1779, no months typed -> 1836 'Ruled out by the dates' with the plain reason", /Ruled out by the dates/.test(a3.r) && !/Still possible/.test(a3.r) && /marriage came after his service ended/.test(a3.r) && /Ruled out: the 1836, 1853 and February 1855 laws \(by the dates\)/.test(a3.ans), a3.r.slice(0, 120));
// ---- Dates only (the owner): every conclusion the dates support, open laws labelled with what they need, one question asked ----
{ const d = await page.evaluate(() => { const rows = [...document.querySelectorAll("[data-out=widow] tbody tr")].map((tr) => [tr.cells[0].textContent, tr.cells[1].querySelector(".badge").textContent]);
    const ask = document.querySelector("[data-out=widow] [data-ask]"); return { rows, ask: ask?.textContent || "", key: ask?.dataset.ask, href: ask?.querySelector("a")?.getAttribute("href") }; });
  const v = (y) => d.rows.find((r) => r[0].includes(y))?.[1] || "";
  check("Widow checker, dates only (audit 4): 'Ruled out by the dates' (1836); 1838 and 1848 'Still possible' because their own text also needs his service; 1855 bounty-land and 1878 'Still possible: need …'; 1853 and Feb 1855 ruled out by a 1790 marriage; nothing 'Fits'",
    v("1836") === "Ruled out by the dates" && v("1838") === "Still possible: need whether he served 6 months or more, and his kind of service" && v("1848") === "Still possible: need his kind of service" && v("Bounty-land act").startsWith("Still possible: need how many days he served, or whether he was in a battle") && v("1878").startsWith("Still possible") && v("February 3, 1853") === "Ruled out by the dates" && v("February 28, 1855") === "Ruled out by the dates"
    && d.rows.filter((r) => /^Fits/.test(r[1])).length === 0, JSON.stringify(d.rows.map((r) => r[1])));
  const out1836 = await page.$$eval("[data-out=widow] tbody tr", (trs) => trs.find((tr) => tr.cells[0].textContent.includes("1836")).cells[2].textContent);
  check("Widow checker (audit 4 #3): the ruled-out 1836 row gives its one next step (Round 5: search the pension index anyway, not 'No action needed') and no longer says 'find out what kind of unit'", /so search the pension index anyway/.test(out1836) && !/No action needed/.test(out1836) && !/find out/i.test(out1836), out1836.slice(0, 160));
  await page.click("[data-out=widow] [data-ask-link]");
  check("Widow checker, dates only: asks the one question that settles the most (his kind of service) and its link, named for the box, goes to that box", d.key === "kind" && d.href === "#tw-k" && /What kind of service was it\?/.test(d.ask) && (await page.evaluate(() => document.activeElement?.id)) === "tw-k", d.ask);
  await page.selectOption("#tw-k", "militia"); await page.click('form[data-form=widow] button[type=submit]');
  const sp = await page.evaluate(() => { const a = document.querySelector("[data-out=widow] [data-ask]"); return { key: a?.dataset.ask, links: [...(a?.querySelectorAll("[data-ask-link]") || [])].map((x) => [x.getAttribute("href"), x.textContent]) }; });
  check("Widow checker (audit 4 #4): '14 days or a battle' is two separate questions, each linked by the box's own name", sp.key === "days" && JSON.stringify(sp.links) === JSON.stringify([["#tw-d", 'Go to "Total days of service"'], ["#tw-b", 'Go to "Was he in at least one battle?"']]), JSON.stringify(sp));
  await page.click('[data-out=widow] [data-ask-link="tw-b"]'); check("Widow checker: the battle link focuses the battle box", (await page.evaluate(() => document.activeElement?.id)) === "tw-b");
  await page.fill("#tw-d", "30"); await page.click('form[data-form=widow] button[type=submit]');
  const after = await page.$$eval("[data-out=widow] tbody tr", (trs) => trs.map((tr) => [tr.cells[1].querySelector(".badge").textContent, !!tr.querySelector("[data-unchecked]")]));
  check("Widow checker: answering (militia, 30 days) settles 1848, 1855 bounty-land and 1878 as 'Fits the rules checked here; other terms not checked', each listing what isn't checked; never a plain 'Fits'",
    after.filter(([t]) => t === "Fits the rules checked here; other terms not checked").length === 3 && after.every(([t, u]) => !/^Fits/.test(t) || (t === "Fits the rules checked here; other terms not checked" && u)), JSON.stringify(after));
  await page.selectOption("#tw-k", "");
  await page.fill("#tw-d", "");
}
check("Widow checker: each field shows a 'Why it matters' line", (await page.$$eval("form[data-form=widow] [data-why]", (ps) => ps.filter((p) => p.textContent.startsWith("Why it matters")).length)) === 6);
await page.click('[data-tool="widow"] [data-load-example]');
const exD = await page.textContent('[data-out=widow]');
const planA = await page.textContent('[data-tool="widow"] [data-plan]');
check("Widow checker: example plan -> look for the widow's pension file, registrar (DAR Chapter Locator), start application", /Look for the widow's pension file/.test(planA) && /Contact a local chapter's registrar/.test(planA) && /Start the application/.test(planA)
  && (await page.$$('[data-tool="widow"] [data-plan] a[href="https://www.dar.org/discover/become-member/chapter-locator"]')).length === 1, planA.slice(0, 80));
check("Widow checker (Nov 5): every law is now read from its own text, so the example plan has no 'Can't check here' step", !/Can't check here/.test(planA));
await page.evaluate(() => { window.__printed = 0; window.__planOnly = null; window.print = () => { window.__printed++; window.__planOnly = document.body.classList.contains("print-plan"); }; });
await page.click('[data-tool="widow"] [data-print-plan]');
check("Widow checker: 'Print or save this plan' prints in plan-only mode", (await page.evaluate(() => window.__printed === 1 && window.__planOnly === true)));
check("Widow checker: no 'Not evaluated' wording anywhere on the page", !/not evaluated/i.test(await page.textContent("main")));
check("Widow checker: 'Load an example' shows results at once", /Fits the rules checked here; other terms not checked/.test(exD) && /Not checked here \(from the law's own text\)/.test(exD), exD.slice(0, 60));
const ans = await page.evaluate(() => { const a = document.querySelector("[data-out=widow] [data-answer]"); const t = document.querySelector("[data-out=widow] table.widow");
  return a && t ? { text: a.textContent, lines: [...a.querySelectorAll("li[data-line]")].map((l) => l.dataset.line), above: !!(a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) } : null; });
check("Widow checker (iPhone fix): 'In short' sits above the table as short lines: Fits / Ruled out / Still possible / Next", ans?.above && ans.lines.join("|") === "Fits|Ruled out|Still possible|Next" && /Fits: the March 1855 bounty-land and 1878 laws/.test(ans.text) && /Ruled out: the 1838, 1853 and February 1855 laws \(by the dates\)/.test(ans.text) && /Still possible: the 1836 and 1848 laws \(need his kind of service\)/.test(ans.text) && /Next: .*look for the widow's pension file/.test(ans.text), ans?.text);
const terms = await page.textContent("[data-out=widow] [data-terms]");
check("Widow checker: results explain 'Stat.' (Statutes at Large: volume, page) and 'bounty land' in plain words", /Statutes at Large/.test(terms) && /volume 5, page 128/.test(terms) && /Bounty land was free public land/.test(terms), terms.slice(0, 120));
check("Widow checker page: no 'Qualif' anywhere in rendered text", !/qualif/i.test(await page.textContent("body")));
let store = await ls();
check("Widow checker: saved under namespaced keys only", Object.keys(store).filter((k) => k.startsWith("pi.toolA.")).sort().join(",") === "pi.toolA.widow", Object.keys(store).join(","));
await page.screenshot({ path: join(SHOTS, "desktop-widow.png"), fullPage: false });
phase("load"); await page.goto(`${BASE}/tools/widow-pension-checker/report/`); phase("interact");
txt = await page.textContent("[data-report]");
check("Widow report renders saved results from localStorage", /Widow pension/i.test(txt) && /1836/.test(txt), txt.slice(0, 80));
check("Widow report: 'What to do next' plan with a 'Print or save this plan' button", /What to do next/.test(txt) && /Contact a local chapter's registrar/.test(txt) && (await page.$$("[data-report] [data-print-plan]")).length === 1);
await page.emulateMedia({ media: "print" });
const printHidden = await page.$$eval("header.site, footer.site, .tool button", (els) => els.every((e) => getComputedStyle(e).display === "none"));
check("Widow report: print CSS hides nav, footer and buttons", printHidden); await page.emulateMedia({ media: "screen" });
await page.click('[data-tool-report="widow"] [data-clear=toolA]');
store = await ls();
check("Widow clear: removes pi.toolA.* only, keeps unrelated key", !Object.keys(store).some((k) => k.startsWith("pi.toolA.")) && store["other.app.key"] === "keep-me", Object.keys(store).join(","));
phase("load"); await page.goto(`${BASE}/guides/read-pension-file/`); phase("interact");
check("Guide #3 shows the widow checker card linking the checker", (await page.$$('[data-tool-card="widow"] a[href="/tools/widow-pension-checker/"]')).length === 1);
// Retired service-date check: redirects, sitemap, no internal links left
const redirects = readFileSync(join(DIST, "_redirects"), "utf8");
check("Retired /tools/service-window-checker/ (and its report) 301-redirect to the widow checker", /^\/tools\/service-window-checker\/ \/tools\/widow-pension-checker\/ 301$/m.test(redirects) && /^\/tools\/service-window-checker\/report\/ \/tools\/widow-pension-checker\/report\/ 301$/m.test(redirects));
const sm = readFileSync(join(DIST, "sitemap.xml"), "utf8");
const { readdirSync: rd0 } = await import("node:fs");
const htmlFiles = (function walk(d) { return rd0(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".html") ? [join(d, e.name)] : []); })(DIST);
check("Sitemap lists the widow checker and not the retired URL; no page links to the retired URL", sm.includes("/tools/widow-pension-checker/") && !sm.includes("service-window-checker") && htmlFiles.every((f) => !readFileSync(f, "utf8").includes('href="/tools/service-window-checker')), "");

// ---- Worksheet patriot step ----
phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/`); phase("interact");
// Audit 4 proposal #2: a first visit shows the purpose line, a Start button and the "Don't know your patriot's name yet?" checklist;
// the steps (and the generation cards) stay hidden until the visitor starts.
{ const st = await page.evaluate(() => ({ purpose: document.querySelector("[data-purpose]")?.textContent || "", start: !!document.querySelector("[data-ws-start]") && !document.querySelector("[data-ws-start]").hidden,
    bodyHidden: document.querySelector("[data-ws-body]")?.hidden, genVisible: [...document.querySelectorAll("details.gen")].some((g) => g.offsetParent !== null),
    list: [...document.querySelectorAll("[data-ws-start] [data-name-check]")].length, step0: !!document.querySelector('[data-ws-start] a[href="/guides/lineage-proof-roadmap/#step-0-find-your-patriot-s-name"]'), ls: Object.keys(localStorage).filter((k) => k.startsWith("pi.toolB")) }));
  check("Worksheet (audit 4 proposal): a first visit opens with the purpose line and a Start button; the generation cards stay hidden; nothing is saved yet", /What it's for/.test(st.purpose) && st.start && st.bodyHidden === true && !st.genVisible && st.ls.length === 0, JSON.stringify(st));
  check("Worksheet (audit 4 proposal): the start screen has the inline 'Don't know your patriot's name yet?' checklist (4 items) plus the Step 0 link", st.list === 4 && st.step0 && /Don't know your patriot's name yet\?/.test(await page.textContent("[data-ws-start]")), JSON.stringify(st));
  await page.check('[data-ws-start] [data-name-check="known"]');
  await page.click("[data-ws-begin]");
  const after = await page.evaluate(() => ({ startHidden: document.querySelector("[data-ws-begin-wrap]").hidden, bodyHidden: document.querySelector("[data-ws-body]").hidden, focus: document.activeElement?.id, saved: !!localStorage.getItem("pi.toolB.v1"), tick: JSON.parse(localStorage.getItem("pi.toolB.nameChecklist") || "{}").known, patBox: document.querySelector('[data-patriot-form] details[data-name-box] [data-name-check="known"]')?.checked }));
  check("Worksheet (audit 4 proposal, t130 #2a): 'Start with just the patriot and me' opens the steps at the patriot step, saves a blank worksheet, and keeps the checklist tick (also shown in the patriot step)", after.startHidden && !after.bodyHidden && after.focus === "tb-patriot" && after.saved && after.tick === true && after.patBox === true, JSON.stringify(after));
  phase("load"); await page.reload(); phase("interact");
  check("Worksheet (audit 4 proposal): once started, a reload goes straight to the steps", !(await page.isVisible("[data-ws-begin]")) && await page.isVisible("#pat-name")); }
check("Worksheet: step 1 is the patriot step", /Your Patriot/.test(await page.textContent("#tb-patriot")) && (await page.$$("[data-patriot-form] #pat-kind option")).length >= 9);
await page.fill("#pat-name", "Test Patriot"); await page.selectOption("#pat-state", "NC"); await page.selectOption("#pat-kind", "continental"); await fillDate(page, "pat-start", "1776-02"); await fillDate(page, "pat-end", "1779-06");
txt = await page.textContent("[data-patriot-check]");
check("Patriot step: dates checked against DAR's period for that type of service (not a ruling), linking the widow checker", /Dates fit DAR's period/.test(txt) && /not a ruling/.test(txt) && (await page.$$('[data-patriot-check] a[href="/tools/widow-pension-checker/?from=worksheet"]')).length === 1, txt.slice(0, 120));
await fillDate(page, "pat-start", "1785"); await fillDate(page, "pat-end", "");
check("Patriot step: dates outside the period are flagged", /outside|does not fit|not inside/i.test(await page.textContent("[data-patriot-check]")), (await page.textContent("[data-patriot-check]")).slice(0, 100));
await fillDate(page, "pat-start", "1776-02"); await fillDate(page, "pat-end", "1779-06");
const planP = await page.textContent('[data-tool="lineage-matrix"] [data-plan]');
check("Patriot step drives the plan: prove his service (North Carolina troop returns, M881), then the widow-pension step", /Prove the patriot's service/.test(planP) && /North Carolina/.test(planP) && /M881/.test(planP) && /widow-pension laws/.test(planP), planP.slice(0, 160));
phase("load"); await page.goto(`${BASE}/tools/widow-pension-checker/?from=worksheet`); phase("interact");
check("Widow checker auto-fills his service end from the worksheet patriot", (await page.inputValue("#tw-e-value")) === "1779-06" && /Test Patriot/.test(await page.textContent("[data-worksheet-msg]")), await page.textContent("[data-worksheet-msg]"));
{ // Nov 5: memorable-date fields on a real page
  const f = await page.evaluate(() => { const g = (id) => document.getElementById(id); const fs = g("tw-m");
    return { legend: fs?.querySelector("legend")?.textContent, months: [...g("tw-m-month").options].map((o) => o.textContent), first: g("tw-m-month").value, day: [g("tw-m-day").inputMode, g("tw-m-day").maxLength], year: [g("tw-m-year").inputMode, g("tw-m-year").maxLength],
      off: ["tw-m-day", "tw-m-year", "tw-m-month", "tw-m-cert"].every((id) => g(id).getAttribute("autocomplete") === "off" && g(id).getAttribute("autocorrect") === "off" && g(id).getAttribute("autocapitalize") === "off"), certs: [...g("tw-m-cert").options].map((o) => o.textContent),
      noPicker: !document.querySelector('form[data-form=widow] input[type=date], form[data-form=widow] input[type=month]') }; });
  check("Dates (Nov 5): fieldset + legend; Month list starts at \"Don't know\"; Day 2 and Year 4 digits on the number pad; Exactly/About/Before/After; autocomplete, autocorrect, autocapitalize off; no picker", f.legend === "When did the couple marry?" && f.months[0] === "Don't know" && f.months.length === 13 && f.first === "" && f.day.join() === "numeric,2" && f.year.join() === "numeric,4" && f.off && f.certs.join() === "Exactly,About,Before,After" && f.noPicker, JSON.stringify(f));
  await fillDate(page, "tw-m", "~1780-05-04"); const about = await page.textContent("#tw-m [data-range]");
  check("Dates (Nov 5): 'About May 1780' shows its range in words, says the day is ignored, and says 'About' is the site's rule of thumb", /About May 1780 is treated as November 1, 1779 to November 30, 1780\./.test(about) && /the day is ignored/.test(about) && /'About' is this site's rule of thumb, not part of the law\./.test(about) && (await page.inputValue("#tw-m-value")) === "~1780-05", about);
  await fillDate(page, "tw-m", "1780-02-30"); await page.click('form[data-form=widow] button[type=submit]');
  check("Dates (Nov 5): an impossible day (February 30) gets a plain message and no results table", /February 1780 has no day 30/.test(await page.textContent("[data-out=widow]")) && (await page.$$("[data-out=widow] tbody tr")).length === 0, await page.textContent("[data-out=widow]"));
  await fillDate(page, "tw-m", ""); }
await page.click("[data-clear=toolA]");
phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/`); phase("interact");
// ---- Audit 4 #1: date sanity (patriot born 1850 with 1777–79 service) ----
await page.evaluate(() => localStorage.setItem("pi.toolB.v1", JSON.stringify({ generations: [{ gen: 1, who: "", living: true, born: "1950", died: "", state: "VA", cells: [] }, { gen: 2, who: "", living: false, born: "1920", died: "", state: "VA", cells: [] }, { gen: 3, who: "", living: false, born: "1890", died: "", state: "VA", cells: [] }, { gen: 4, who: "", living: false, born: "1850", died: "", state: "VA", cells: [] }],
  patriot: { name: "Test", state: "VA", kind: "militia", start: "1777", end: "1779", gen: "4" } })));
phase("load"); await page.reload(); phase("interact");
{ const ds = await page.evaluate(() => ({ check: document.querySelector("[data-patriot-check]")?.textContent || "", plan: document.querySelector('[data-tool="lineage-matrix"] [data-plan] [data-date-warnings]')?.textContent || "", first: document.querySelector('[data-tool="lineage-matrix"] [data-plan] .plan-steps > li .plan-title')?.textContent }));
  check("Worksheet (audit 4 #1): a patriot born 1850 with 1777–79 service gets 'Your patriot's dates don't add up', not 'Dates fit', and the plan opens with 'Check these dates first'", /Your patriot's dates don't add up/.test(ds.check) && /wasn't born yet/.test(ds.check) && !/Dates fit/.test(ds.check) && ds.first === "Check these dates first" && /wasn't born yet/.test(ds.plan), JSON.stringify(ds).slice(0, 240));
  phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/report/`); phase("interact");
  const rs = await page.textContent("[data-report]");
  check("Report (audit 4 #1): the summary says his birth year and service don't add up, and never 'dates fit'", /don't add up/.test(rs) && !/dates fit/i.test(rs) && /Check these dates first/.test(rs), rs.slice(0, 200));
  phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/`); phase("interact"); }
await page.evaluate(() => localStorage.removeItem("pi.toolB.v1")); phase("load"); await page.reload(); phase("interact");
await page.click("[data-ws-begin]");

// ---- Tool B ----
// t130 #2a: "Start with just the patriot and me" creates only the patriot step and generation 1 (you).
{ const st0 = await page.evaluate(() => ({ gens: [...document.querySelectorAll("details.gen-d")].map((d) => d.dataset.gen).join(","), saved: JSON.parse(localStorage.getItem("pi.toolB.v1") || "{}").generations?.length,
    patriotOpen: document.querySelector('details[data-group="patriot"]')?.open, groups: [...document.querySelectorAll("[data-group]")].map((g) => g.querySelector("h3")?.textContent.replace(/^\d+\s*/, "")).join("|"), g1Open: document.querySelector('details.gen-d[data-gen="1"]')?.open }));
  check("t130 #2a: the default start shows only 'Your patriot' and Generation 1 (you); older generations stay hidden until added; saved worksheet has 1 generation", st0.gens === "1" && st0.saved === 1 && st0.patriotOpen === true && st0.g1Open === true && st0.groups === "Your Patriot|Generations", JSON.stringify(st0)); }
check("Tool B: 'How this works' says it doesn't search records and nothing leaves the device", /does not search any records/.test(await page.textContent('[data-tool="lineage-matrix"] .howto')));
check("Tool B: generation 1 is labelled 'Generation 1: You'", (await page.$$eval("details.gen h3", (hs) => hs.map((h) => h.textContent).join("|"))) === "Generation 1: You");
await page.click('[data-add-evidence="1"]'); await page.click('[data-add-evidence="1"]');
check("Tool B: clicking 'Add a record' twice does not stack a second blank record", (await page.$$('details.gen[data-gen="1"] .cell')).length === 1);
const blankStatus = await page.textContent('details.gen[data-gen="1"] .cell .status');
check("Tool B (regression): a blank record shows no label at all (no 'Evidence Entered')", !/Evidence Entered/.test(blankStatus) && (await page.$$('details.gen[data-gen="1"] .cell .status .badge')).length === 0 && /Empty record/.test(blankStatus), blankStatus);
await page.selectOption('details.gen[data-gen="1"] select[name=fact]', "birth");
await page.selectOption('details.gen[data-gen="1"] select[name=docType]', "birth_cert_long");
await page.check('details.gen[data-gen="1"] input[type=radio][value=direct]');
await page.fill('details.gen[data-gen="1"] input[name=citation]', "Long-form birth certificate, state vital records office, image 1");
txt = await page.textContent('details.gen[data-gen="1"] .cell .status');
check("Tool B: complete direct entry shows 'Evidence Entered — Review Required'", txt.includes("Evidence Entered — Review Required"), txt.slice(0, 60));
await page.fill("#who-1", "Test Me");
// t130 #2b: "+ Add an older generation" adds generation 2, opens it, and folds generation 1 under its title and name.
await page.click("[data-add-gen]");
{ const c1 = await page.evaluate(() => ({ gens: [...document.querySelectorAll("details.gen-d")].map((d) => `${d.dataset.gen}:${d.open ? "open" : "closed"}`).join(","), h1: document.querySelector('details.gen-d[data-gen="1"] > summary h3')?.textContent,
    h2: document.querySelector('details.gen-d[data-gen="2"] > summary h3')?.textContent, g1FieldsVisible: document.querySelector("#who-1")?.checkVisibility() }));
  check("t130 #2b: adding an older generation opens it; the earlier one collapses with its title and name as the heading", c1.gens === "1:closed,2:open" && c1.h1 === "Generation 1: You — Test Me" && c1.h2 === "Generation 2: Your parent" && !c1.g1FieldsVisible, JSON.stringify(c1));
  await page.click('details.gen-d[data-gen="1"] > summary');
  const c2 = await page.evaluate(() => ({ open: document.querySelector('details.gen-d[data-gen="1"]').open, vis: document.querySelector("#who-1")?.checkVisibility(), val: document.querySelector("#who-1")?.value }));
  await page.click('details.gen-d[data-gen="1"] > summary');
  const c3 = await page.evaluate(() => document.querySelector('details.gen-d[data-gen="1"]').open);
  check("t130 #2b: clicking a collapsed generation's heading expands it (entries intact); clicking again collapses it", c2.open && c2.vis && c2.val === "Test Me" && c3 === false, JSON.stringify({ c2, c3 })); }
await page.click('[data-add-evidence="2"]');
await page.selectOption('details.gen[data-gen="2"] select[name=fact]', "parentage");
await page.selectOption('details.gen[data-gen="2"] select[name=docType]', "census_1850_1870");
await page.check('details.gen[data-gen="2"] input[type=radio][value=direct]');
await page.fill('details.gen[data-gen="2"] input[name=citation]', "1860 census, county and page as on image");
{ const g1Still = await page.evaluate(() => document.querySelector('details.gen-d[data-gen="1"]').open);
  check("t130 #2b: an expanded or collapsed choice is kept while the visitor works (generation 1 stays collapsed after editing generation 2)", g1Still === false); }
txt = await page.textContent('details.gen[data-gen="2"] .cell .status');
check("Tool B: 1850-70 census for parentage marked direct gets NSCDA caution, not an upgrade", txt.includes("Evidence Entered — Review Required") && /do not state relationships/.test(txt));
// t130 #2c: key questions first; "This record disagrees with another record" sits under a closed "More details" toggle.
{ const md = await page.evaluate(() => { const c = document.querySelector('details.gen[data-gen="2"] .cell'); const d = c.querySelector("details.more-details");
    const order = [...c.querySelectorAll("label, summary")].map((x) => x.textContent.trim().slice(0, 2));
    return { has: !!d, open: d?.open, summary: d?.querySelector("summary")?.textContent, conflictInside: !!d?.querySelector("input[name=conflict]"), conflictVisible: c.querySelector("input[name=conflict]")?.checkVisibility(), keyFirst: order.indexOf("A.") < order.indexOf("Mo") && order.indexOf("D.") < order.indexOf("Mo") }; });
  check("t130 #2c: each record shows questions A–D first; the 'disagrees with another record' box is under a closed 'More details' toggle", md.has && md.open === false && md.summary === "More details" && md.conflictInside && !md.conflictVisible && md.keyFirst, JSON.stringify(md)); }
await page.click('details.gen[data-gen="2"] .cell details.more-details > summary');
await page.check('details.gen[data-gen="2"] input[name=conflict]');
txt = await page.textContent('details.gen[data-gen="2"] .cell .status');
check("Tool B: conflict flag changes label to 'Conflict Flagged — Review Required'", txt.includes("Conflict Flagged — Review Required"));
check("t130 #2c: a record flagged as disagreeing keeps its 'More details' open after the redraw", await page.evaluate(() => document.querySelector('details.gen[data-gen="2"] .cell details.more-details').open));
await page.click("[data-add-gen]");
check("Tool B: add generation works", (await page.$$("details.gen")).length === 3);
const gapsTxt = await page.textContent("[data-gaps]");
check("Tool B: gap list shows the flagged conflict and missing items", /flagged a conflict/i.test(gapsTxt) && /no death evidence/i.test(gapsTxt), gapsTxt.slice(0, 120));
const genOrder = await page.$$eval("[data-gaps] .gaps > li[data-gap-gen]", (lis) => lis.map((l) => l.dataset.gapGen));
check("Tool B (regression): gap list shows each generation once, in order", genOrder.length >= 2 && genOrder.every((g, i) => i === 0 || +g > +genOrder[i - 1]), genOrder.join(","));
const gapItems = await page.$$eval("[data-gaps] .gap-items > li", (lis) => lis.map((li) => ({ ref: li.querySelector("[data-where-ref]")?.dataset.whereRef || "", text: li.textContent })));
const wsIndex = await page.evaluate(() => { const bs = [...document.querySelectorAll("[data-gaps] [data-where-block]")]; return { letters: bs.map((b) => b.dataset.whereBlock), texts: bs.map((b) => b.querySelector("p").textContent.replace(/^[A-Z]+\. /, "")), intro: document.querySelector("[data-gaps] [data-where-index]")?.textContent || "", full: document.querySelectorAll("main .where").length,
  planRefs: [...document.querySelectorAll('[data-tool="lineage-matrix"] [data-plan] [data-where-ref] a')].map((a) => a.getAttribute("href").slice(7)), longForm: (document.querySelector("main").textContent.match(/Look for a long-form birth certificate \(the kind that names the parents\)/g) || []).length }; });
check("Tool B: every listed gap points to lettered 'Where to look' advice on the page (and the index says to ask the registrar)", gapItems.length > 0 && gapItems.every((g) => g.ref && g.ref.split(",").every((L) => wsIndex.letters.includes(L)) && /Where to look/.test(g.text)) && /registrar/.test(wsIndex.intro), `${gapItems.length} gaps`);
check("Worksheet page (lettered 'Where to look'): each block appears once in full, the list and the plan point to it by letter, and the general advice is no longer repeated", wsIndex.letters.length > 0 && new Set(wsIndex.texts).size === wsIndex.texts.length && wsIndex.full === 0 && wsIndex.planRefs.length > 0 && wsIndex.planRefs.every((L) => wsIndex.letters.includes(L)) && wsIndex.longForm <= 1, JSON.stringify({ blocks: wsIndex.letters.length, planRefs: wsIndex.planRefs.length, longForm: wsIndex.longForm }));
const whereHrefs = await page.$$eval("[data-gaps] [data-where-block] a", (as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
const mUrls = new Set(JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8")).claims.map((c) => c.source_url));
check("Tool B: 'Where to look' links are only Source Manifest sources or this site's guides", whereHrefs.length > 0 && whereHrefs.every((h) => mUrls.has(h) || /^\/guides\/[a-z-]+\/$/.test(h)), whereHrefs.join(" "));
await page.screenshot({ path: join(SHOTS, "desktop-tool-b.png"), fullPage: false });
phase("load"); await page.reload(); phase("interact");
check("Tool B: state persists after reload (localStorage)", (await page.$$("details.gen")).length === 3 && (await page.$$("details.gen .cell")).length === 2);
const bText = await page.textContent('[data-tool="lineage-matrix"]'); check("Tool B: the word 'Documented' never appears in tool output", !/\bdocumented\b/i.test(bText), "");
phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/report/`); phase("interact");
txt = await page.textContent("[data-report]");
check("Tool B report page renders generations, labels and gaps", /Generation 1: You/.test(txt) && /Conflict Flagged/.test(txt) && /still missing/.test(txt));
const planRep = await page.textContent("[data-report] .plan");
check("Tool B report: numbered action plan (records with where-to-look letters, registrar, start application) + Save as PDF", /What to Do Next/.test(txt) && /Records to find or fix, generation by generation/.test(planRep) && /registrar/.test(planRep) && /Start the application/.test(planRep) && (await page.$$("[data-save-pdf]")).length === 1);
check("Tool B report: every gap points to a 'Where to look' block", (await page.$$("[data-report] .plan-sub > li [data-where-ref]")).length === (await page.$$("[data-report] .plan-sub > li")).length && (await page.$$("[data-report] .plan-sub > li")).length > 0 && /Where to look/.test(txt));
phase("load"); await page.goto(`${BASE}/guides/same-name/`); phase("interact");
txt = await page.textContent("[data-card-status]");
check("Tool B embed card on guide #8 reads saved state", /3 generations, 2 evidence entries/.test(txt), txt);
store = await ls();
// Regression: a blank record is neither counted on the card nor listed on the report.
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("pi.toolB.v1")); s.generations[0].cells.push({ id: "blank1", fact: "", docType: "", mode: "", conflict: false, citation: "" }); localStorage.setItem("pi.toolB.v1", JSON.stringify(s)); });
phase("load"); await page.reload(); phase("interact"); const cardBlank = await page.textContent("[data-card-status]");
phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/report/`); phase("interact"); const repRows = await page.$$eval("[data-report] table tbody tr", (x) => x.length); const repTxt = await page.textContent("[data-report]");
check("Tool B (regression): blank record not counted on the card or shown on the report", /2 evidence entries/.test(cardBlank) && repRows === 2 && !/No Evidence Entered/.test(repTxt), `${cardBlank} | rows=${repRows}`);
phase("load"); await page.goto(`${BASE}/guides/same-name/`); phase("interact");
check("Tool B: saved under pi.toolB.* only (the worksheet in pi.toolB.v1, plus pi.toolB.nameChecklist once a name-checklist box is ticked)", Object.keys(store).filter((k) => k.startsWith("pi.toolB")).sort().join(",") === "pi.toolB.nameChecklist,pi.toolB.v1" && Object.keys(store).filter((k) => k.startsWith("pi.") && !k.startsWith("pi.toolA") && !k.startsWith("pi.toolB")).length === 0, Object.keys(store).join(","));
phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/`); phase("interact");
await page.click('[data-tool="lineage-matrix"] [data-load-example]');
const planB = await page.textContent('[data-tool="lineage-matrix"] [data-plan]');
const orderItems = await page.$$eval('[data-tool="lineage-matrix"] [data-plan] .plan-steps > li', (lis) => { const li = lis.find((l) => l.querySelector(".plan-title").textContent === "Records to find or fix, generation by generation"); return li ? [...li.querySelectorAll(".plan-sub > li")].map((x) => !!x.querySelector("[data-where-ref] a")) : []; });
const planGens = await page.$$eval('[data-tool="lineage-matrix"] [data-plan] .plan-group', (x) => x.map((e) => e.textContent));
check("Tool B (regression): action plan groups each generation once, in order", planGens.length >= 2 && new Set(planGens).size === planGens.length && planGens.every((g, i) => i === 0 || +g.match(/\d+/)[0] > +planGens[i - 1].match(/\d+/)[0]), planGens.join(" | "));
check("Tool B: action plan lists each missing record with a Where-to-look link, then registrar and application steps", orderItems.length >= 3 && orderItems.every(Boolean) && /Contact a local chapter's registrar/.test(planB) && /Start the application/.test(planB), `${orderItems.length} items`);
check("Tool B: 'Load an example' fills a made-up patriot and family and shows gaps with where to look", (await page.$$("details.gen")).length === 5 && (await page.inputValue("#pat-name")).length > 0 && (await page.$$("[data-gaps] [data-where-block] a[href*='archives.gov']")).length > 0);
{ const nn = await page.evaluate(() => { const p = document.querySelector("[data-patriot] [data-no-name]"); return p ? { text: p.textContent, href: p.querySelector("a")?.getAttribute("href") } : null; });
  const road = readFileSync(join(DIST, "guides/lineage-proof-roadmap/index.html"), "utf8");
  check("Worksheet patriot step: 'Don't know your patriot's name yet?' links in plain words to Roadmap Step 0", nn && /^Don't know your patriot's name yet\?/.test(nn.text) && nn.href === "/guides/lineage-proof-roadmap/#step-0-find-your-patriot-s-name" && road.includes('id="step-0-find-your-patriot-s-name"'), JSON.stringify(nn)); }
const notes = await page.$$eval("[data-gaps] [data-where-block] p:first-child", (ns) => ns.map((n) => n.textContent));
check("Where to look is tailored: Virginia's 1853-1896 birth registers and the censuses in each lifetime appear", notes.some((n) => /1853 to 1896/.test(n)) && notes.some((n) => /Census: (The 1850–1870 censuses|NSCDA's South Carolina society's standards say the 1850–1870 censuses)/.test(n)), notes.slice(0, 2).join(" | ").slice(0, 160));
check("Where to look: the patriot's generation is labelled", /\(the patriot\)/.test(await page.textContent("[data-gaps]")));
const noteHrefs = await page.$$eval("[data-gaps] [data-where-block] a", (as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
check("Where to look: state/era links (Library of Virginia, Pennsylvania) are Source Manifest sources", noteHrefs.includes("https://lva-virginia.libguides.com/bmd") && noteHrefs.some((h) => h.startsWith("https://www.pa.gov/")) && noteHrefs.every((h) => mUrls.has(h) || /^\/guides\/[a-z-]+\/$/.test(h)), noteHrefs.join(" "));
// ---- Beginner changes: the example report (one-page summary, "Where to look" once, Save as PDF, page count) ----
phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/report/`); phase("interact");
const rep = await page.evaluate(() => { const r = document.querySelector("[data-report]");
  const blocks = [...r.querySelectorAll("[data-where-block]")]; const texts = blocks.map((b) => b.querySelector("p").textContent.replace(/^[A-Z]+\. /, ""));
  const refs = [...r.querySelectorAll("[data-where-ref] a")].map((a) => a.getAttribute("href").slice(7));
  return { first: r.firstElementChild?.dataset.summary !== undefined, h2: [...r.querySelectorAll("h2")].map((h) => h.textContent), blocks: texts.length, unique: new Set(texts).size, refs, letters: blocks.map((b) => b.dataset.whereBlock),
    fullWhere: r.querySelectorAll(".where").length, censusDup: texts.filter((t) => /^Censuses in their lifetime/.test(t)).length, save: !!document.querySelector("[data-save-pdf]") && document.querySelector("[data-save-pdf]").offsetParent !== null }; });
check("Report: opens with a one-page summary (patriot, where you are, what to do next) before 'Where to look' and the records", rep.first && rep.h2[0] === "Summary" && rep.h2[1] === "Where to Look" && /The patriot: John \(made up\)/.test(await page.textContent("[data-summary]")), rep.h2.join(" | "));
{ const ns = await page.evaluate(() => { const r = document.querySelector("[data-report]"); return { uses: /NSCDA/.test(r.textContent), terms: r.querySelectorAll("[data-nscda-term]").length, text: r.querySelector("[data-nscda-term]")?.textContent || "" }; });
  check("Report (audit 4 #5): where advice cites NSCDA, the report explains it once (The National Society of the Colonial Dames of America)", ns.uses && ns.terms === 1 && /Colonial Dames of America/.test(ns.text), JSON.stringify(ns).slice(0, 200)); }
check("Report: each 'Where to look' block appears once, and every to-do points to it by letter", rep.blocks > 0 && rep.unique === rep.blocks && rep.fullWhere === 0 && rep.refs.length > 0 && rep.refs.every((L) => rep.letters.includes(L)) && rep.letters.every((L) => rep.refs.includes(L)), JSON.stringify({ blocks: rep.blocks, unique: rep.unique, refs: rep.refs.length }));
check("Report: a visible 'Save as PDF' button prints the summary only", rep.save && await (async () => { await page.evaluate(() => { window.__sp = null; window.print = () => { window.__sp = document.body.classList.contains("print-summary"); }; }); await page.click("[data-save-pdf]"); return page.evaluate(() => window.__sp === true); })());
await page.emulateMedia({ media: "print" }); await page.evaluate(() => document.body.classList.add("print-summary"));
const pdfPages = (buf) => (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
// Measured like Chrome's print window: Letter, the page's own margins, headers and footers on (audit 3 printed 3 and 5 pages).
const PDF_OPTS = { format: "Letter", displayHeaderFooter: true, preferCSSPageSize: true };
const summaryPages = pdfPages(await page.pdf({ ...PDF_OPTS, path: join(SHOTS, "example-report-summary.pdf") }));
const printUrls = await page.evaluate(() => [...document.querySelectorAll("main a")].filter((a) => /http/.test(getComputedStyle(a, "::after").content)).length);
await page.evaluate(() => document.body.classList.remove("print-summary")); const fullPages = pdfPages(await page.pdf({ ...PDF_OPTS, path: join(SHOTS, "example-report-full.pdf") }));
const printUrlsFull = await page.evaluate(() => [...document.querySelectorAll("main a")].filter((a) => /http/.test(getComputedStyle(a, "::after").content)).length);
const hostRefs = await page.evaluate(() => [...document.querySelectorAll("main a[data-host]")].map((a) => getComputedStyle(a, "::after").content).filter((c) => /^"\s\(/.test(c)).length);
await page.emulateMedia({ media: "screen" }); globalThis.__reportPages = { ...(globalThis.__reportPages || {}), summaryPages, fullPages };
const claim = await page.$eval("[data-page-claim]", (e) => ({ s: +e.dataset.summaryPages, f: +e.dataset.fullPages, t: e.textContent }));
check("Report: the page-count claim names both print paths (Save as PDF and Ctrl+P) and matches headless Chrome's print-to-PDF of the example for each", claim.s === summaryPages && claim.f === fullPages && claim.t.includes(`takes ${summaryPages} Letter pages this way`) && claim.t.includes(`Ctrl+P`) && claim.t.includes(`every record as well: ${fullPages} pages for the example`) && summaryPages <= 2 && fullPages <= 3, `summary ${summaryPages}, full ${fullPages}; claim ${claim.s}/${claim.f}`);
check("Report: printing shows no link addresses, only short source references like (archives.gov)", printUrls === 0 && printUrlsFull === 0 && hostRefs > 0, `${printUrls}/${printUrlsFull} URL expansions, ${hostRefs} short refs`);
check("Report: links to the definitions", (await page.$$('main a[href="/#glossary"]')).length >= 1);
// ---- Audit 3 regressions: persona B (Virginia militia, Ohio family, a ticked census entry) ----
{
  const cellB = (fact, docType) => ({ id: "b" + Math.random().toString(36).slice(2), fact, docType, mode: "", conflict: false, citation: "" });
  const personaB = { version: 1, updated: new Date().toISOString(), patriot: { name: "", state: "VA", unit: "", kind: "militia", start: "1777", end: "1779", gen: "6" },
    generations: [
      { gen: 1, who: "", living: true, born: "1960", died: "", state: "OH", cells: [cellB("birth", "birth_cert_long")] },
      { gen: 2, who: "", living: false, born: "1930", died: "1999", state: "OH", cells: [cellB("parentage", "probate"), cellB("birth", "birth_cert_long"), cellB("death", "death_cert")] },
      { gen: 3, who: "", living: false, born: "1900", died: "1970", state: "OH", cells: [] },
      { gen: 4, who: "", living: false, born: "1850", died: "1920", state: "VA", cells: [] },
      { gen: 5, who: "", living: false, born: "1800", died: "1870", state: "VA", cells: [cellB("parentage", "probate")] },
      { gen: 6, who: "", living: false, born: "1755", died: "1830", state: "VA", cells: [] } ] };
  phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/`); await page.evaluate((d) => localStorage.setItem("pi.toolB.v1", JSON.stringify(d)), personaB);
  await page.goto(`${BASE}/tools/lineage-matrix/`); phase("interact"); await openAll(page);
  await page.check('[data-have="3"] input[data-have-item="census"]');
  const g3 = await page.$eval('details.gen[data-gen="3"] .cell', (c) => ({ doc: c.querySelector("select[name=docType]").value, status: c.querySelector(".status").textContent }));
  // Repeated notes: Ohio's note (t174: the owner's CDC/FamilySearch sentence, as Ohio is outside the 13) is printed in full once on the worksheet page; later mentions are one-line pointers.
  const ohio = await page.evaluate(() => ({ full: (document.querySelector("main").textContent.match(/For birth, death and marriage records in Ohio, start with the CDC's Where to Write for Vital Records page/g) || []).length,
    refs: [...document.querySelectorAll("[data-gaps] [data-where-ref]")].length }));
  check("Audit 3 #5 / t174: the Ohio note appears in full once on the worksheet page; the gaps point to it by letter", ohio.full === 1 && ohio.refs >= 3, JSON.stringify(ohio));
  // Patriot generation: a missing birth or death record has a clear way to add it.
  const addBtn = await page.$('[data-gaps] [data-add-for="6:birth"]');
  const btnText = addBtn ? await addBtn.textContent() : "";
  await addBtn?.click(); const g6 = await page.$$eval('details.gen[data-gen="6"] .cell select[name=fact]', (s) => s.map((x) => x.value));
  check("Audit 3 #4: the patriot's generation's 'add a birth or death record' item has a button that adds one there", /Add a birth or death record/.test(btnText) && g6.includes("birth"), `${btnText} -> ${g6}`);
  await page.click('details.gen[data-gen="6"] [data-remove-cell]').catch(() => {});
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("pi.toolB.v1")); s.generations[5].cells = []; localStorage.setItem("pi.toolB.v1", JSON.stringify(s)); });
  phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/report/`); phase("interact");
  const rb = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("table.records tbody tr")].map((tr) => [...tr.children].map((td) => td.textContent));
    const where = document.querySelector("[data-summary]").textContent.match(/(\d+) evidence entr/);
    const gen2 = [...document.querySelectorAll(".plan-group")].find((g) => /^Generation 2/.test(g.textContent))?.parentElement.querySelectorAll(".plan-sub > li");
    const blocks = [...document.querySelectorAll("[data-where-block] p:first-child")].map((p) => p.textContent);
    const g6 = [...document.querySelectorAll(".plan-group")].find((g) => /the patriot/.test(g.textContent))?.parentElement;
    const tables = [...document.querySelectorAll(".report-detail h3")].map((h) => h.textContent);
    return { rows, entries: where ? +where[1] : -1, gen2: gen2 ? [...gen2].map((li) => li.firstChild.textContent) : [], ohio: blocks.filter((t) => /For birth, death and marriage records in Ohio, start with/.test(t)).length,
      censusBlocks: blocks.filter((t) => /^[A-Z]+\. Census:/.test(t)).map((t) => t.replace(/^[A-Z]+\. /, "")), g6add: g6?.querySelector("[data-add-link]")?.getAttribute("href") || "" }; });
  const census = rb.rows.find((r) => /Census/.test(r[1]));
  check("Audit 3 #3: a ticked 'Census entry' shows its kind and 'Needs details' in the report, and every counted entry is a row there", g3.doc === "census" && /Needs details/.test(g3.status) && census && /Census entry/.test(census[1]) && /Needs details/.test(census[4]) && rb.entries === rb.rows.length && !rb.rows.some((r) => /No Evidence Entered/.test(r[4])), JSON.stringify({ g3, census, entries: rb.entries, rows: rb.rows.length }));
  check("Audit 3 #4: within a generation, the person's own records (birth, death) come before the link record, in the plan and in the records table", /^The birth record/.test(rb.gen2[0] || "") && /^The death record/.test(rb.gen2[1] || "") && /link/.test(rb.gen2.at(-1) || "") && rb.rows.findIndex((r) => r[0] === "Birth") < rb.rows.findIndex((r) => /Parent/.test(r[0])), rb.gen2.join(" | "));
  check("Audit 3 #4: in the report, the patriot's missing birth or death record links to his generation in the worksheet", rb.g6add === "/tools/lineage-matrix/#gen-6", rb.g6add);
  check("Audit 3 #5 / t174: the report prints the Ohio note once, and each census fact once", rb.ohio === 1 && rb.censusBlocks.length === new Set(rb.censusBlocks).size && rb.censusBlocks.length >= 2, JSON.stringify(rb.censusBlocks));
  await page.emulateMedia({ media: "print" }); await page.evaluate(() => document.body.classList.add("print-summary"));
  const bS = pdfPages(await page.pdf(PDF_OPTS)); await page.evaluate(() => document.body.classList.remove("print-summary")); const bF = pdfPages(await page.pdf({ ...PDF_OPTS, path: join(SHOTS, "persona-b-report-full.pdf") }));
  await page.emulateMedia({ media: "screen" }); globalThis.__reportPages = { ...(globalThis.__reportPages || {}), personaB: { summaryPages: bS, fullPages: bF } };
  check("Audit 3 #2 / t172: the persona-B full report is at most 4 pages (t172 added the SAR census-policy sentence to worksheet cautions); Save as PDF stays at most 2", bS <= 2 && bF <= 4, `summary ${bS}, full ${bF}`);
  await page.evaluate(() => localStorage.removeItem("pi.toolB.v1"));
  phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/`); await page.click("[data-load-example]"); phase("interact");
}
phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/`); phase("interact"); await openAll(page);
await page.selectOption("#state-3", "TX");
const genOpts = await page.$$eval("#pat-gen option", (os) => os.map((o) => [o.value, o.textContent]));
check("Generation picker (audit 2): Generation 1 is not offered; the default is the oldest generation", !genOpts.some(([v]) => v === "1") && genOpts[0][0] === "" && /oldest generation I've added \(now my 2nd-great-grandfather, generation 5\)/.test(genOpts[0][1]) && genOpts.some(([v, t]) => v === "6" && t === "My 3rd-great-grandfather (generation 6)"), JSON.stringify(genOpts.slice(0, 2)));
const subst = await page.$$eval("[data-gaps] [data-where-block] a[data-substitute]", (as) => as.map((a) => [a.getAttribute("href"), a.closest(".where-block").textContent]));
check("Birth gap (audit 2): Virginia before 1853 says births were not systematically recorded statewide (t185 wording) and links the substitute-evidence guide right there", subst.some(([h, t]) => h === "/guides/substitute-evidence/" && /did not systematically record births statewide before 1853/.test(t)), JSON.stringify(subst).slice(0, 160));
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("pi.toolB.v1")); s.patriot.gen = "1"; localStorage.setItem("pi.toolB.v1", JSON.stringify(s)); });
phase("load"); await page.reload(); phase("interact");
const heads = await page.$$eval("details.gen h3", (hs) => hs.map((h) => h.textContent));
check("Generation picker (audit 2): an old saved 'Generation 1' shows a plain warning and the oldest generation stays the patriot", await page.isVisible("[data-gen-warn]") && /Generation 1 is you/.test(await page.textContent("[data-gen-warn]")) && !/patriot/.test(heads[0]) && /\(the patriot\)/.test(heads.at(-1)), heads.join(" | "));
const txNote = await page.textContent("[data-gaps] [data-where-index]");
check("Where to look (t174): Texas, outside the 13, gets the owner's one CDC/FamilySearch sentence (no invented records)", txNote.includes("For birth, death and marriage records in Texas, start with the CDC's Where to Write for Vital Records page and the FamilySearch Research Wiki page for that state.") && !/no verified source yet on when Texas/.test(txNote), txNote.slice(0, 120));
await page.click("[data-clear=toolB]");
store = await ls();
check("Tool B clear: removes pi.toolB.* only, keeps unrelated key", !Object.keys(store).some((k) => k.startsWith("pi.toolB")) && store["other.app.key"] === "keep-me", Object.keys(store).join(","));
// ---- Simpler worksheet: "What do you have?" checklist and plain relationship choices ----
phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/`); phase("interact");
await page.click("[data-ws-begin]"); await page.click("[data-add-gen]");
await page.check('[data-have="2"] input[data-have-item="will"]');
const willCell = await page.evaluate(() => { const c = document.querySelectorAll('details.gen[data-gen="2"] .cell'); return { n: c.length, fact: c[0]?.querySelector("select[name=fact]").value, doc: c[0]?.querySelector("select[name=docType]").value }; });
await page.uncheck('[data-have="2"] input[data-have-item="will"]'); const afterUntick = (await page.$$('details.gen[data-gen="2"] .cell')).length;
check("Worksheet: ticking 'Will or probate record' under 'What do you have?' adds a record with what it shows and its kind already picked; unticking removes it", willCell.n === 1 && willCell.fact === "parentage" && willCell.doc === "probate" && afterUntick === 0, JSON.stringify(willCell));
check("Worksheet: the checklist offers birth certificate, will, census, Bible record and pension file", (await page.$$eval('[data-have="1"] input', (xs) => xs.map((x) => x.value))).join(",").includes("birth_cert,death_cert,marriage,will,census,bible,church,pension"));
await page.selectOption("#pat-gen", "7");
const g7 = await page.$$eval("details.gen h3", (hs) => hs.map((h) => h.textContent));
check("Worksheet: choosing 'My 4th-great-grandfather (generation 7)' adds the generations in between", g7.length === 7 && g7[6].startsWith("Generation 7: Your 4th-great-grandparent") && (await page.inputValue("#pat-gen")) === "7", g7.at(-1));
await page.evaluate(() => localStorage.removeItem("pi.toolB.v1"));
await page.evaluate(() => localStorage.setItem("pi.toolB.v1", JSON.stringify({ generations: [{ gen: 1, living: true, cells: [{ id: "a", fact: "birth", docType: "birth_cert_long", mode: "direct", conflict: false, citation: "Certificate 1" }] }, { gen: 2, cells: [] }], patriot: {} })));
phase("load"); await page.goto(`${BASE}/guides/same-name/`); phase("interact"); const card1 = await page.textContent("[data-card-status]");
check("Grammar (audit 2): the worksheet card says '1 evidence entry', never '1 evidence entries'", /2 generations, 1 evidence entry,/.test(card1) && !/\b1 evidence entries|\b1 things|\b1 generations/.test(card1), card1);
await page.evaluate(() => localStorage.removeItem("pi.toolB.v1"));
const srcHtml = readFileSync(join(DIST, "sources/index.html"), "utf8");
check("Grammar (audit 2): the Sources page says '(1 claim)', never '(1 claims)'", !/\(1 claims\)/.test(srcHtml) && /\(1 claim\)/.test(srcHtml));

// ---- Usefulness pass: home, guides, dead ends ----
phase("load"); await page.goto(`${BASE}/`); phase("interact");
const home = await page.textContent("main");
const gloss = await page.textContent(".glossary");
check("Home: short glossary defines Patriot, DAR, SAR, NSCDA and lineage society, each with a source note", ["Patriot:", "DAR:", "SAR:", "NSCDA:", "Lineage society:"].every((k) => gloss.includes(k)) && (await page.$$eval(".glossary li", (lis) => lis.every((li) => li.querySelector("sup a[href^='#src-']")))) && (await page.$$("#sources + ol.sources li")).length >= 3);
check("Home (t130 #1, replaces 'Ready to get started?'): the start cards link to both tools and to the Roadmap guide", (await page.$$('main [data-start-cards] a[href="/tools/lineage-matrix/"]')).length === 1 && (await page.$$('main [data-start-cards] a[href="/tools/widow-pension-checker/"]')).length === 1 && (await page.$$('main [data-start-cards] a[data-start-button][href="/guides/lineage-proof-roadmap/"]')).length === 1);
const homeOrder = await page.evaluate(() => [...document.querySelectorAll("main h2")].map((h) => h.id));
{ const hm = await page.evaluate(() => { const m = document.querySelector("main [data-mission]"); return { ps: m.querySelectorAll("p").length, lists: m.querySelectorAll("ul, ol").length, text: m.textContent, sub: document.querySelector("main [data-subtitle]")?.textContent || "",
    ai: document.querySelector("main [data-ai-line]")?.textContent.trim() || "", afterCards: !!(m.compareDocumentPosition(document.querySelector("[data-start-cards]")) & Node.DOCUMENT_POSITION_PRECEDING), words: document.querySelector("main").innerText.split(/\s+/).length }; });
  globalThis.__home = hm;
  check("Home (Nov 5 lock; t130 moved the paragraphs below the start cards, unchanged): subtitle names DAR and SAR; mission in flowing paragraphs (no lists) after the cards; purpose line, both tool names, one-sentence privacy", /DAR/.test(hm.sub) && /SAR/.test(hm.sub) && hm.lists === 0 && hm.ps >= 6 && hm.afterCards && homeOrder.filter(Boolean)[0] === "guides"
    && /organize the records that connect you to a Revolutionary War patriot/.test(hm.text) && /Widow Pension Law Checker/.test(hm.text) && /Lineage Evidence Matrix/.test(hm.text) && /what you type into the tools stays in your own browser\./.test(hm.text), JSON.stringify({ ...hm, text: hm.text.slice(0, 80) }));
  check("Home (Nov 5 lock, SAR line updated by t125u): the exact AI line, the exact SAR line (sourced), no unsourced 'most people get stuck' / 'give up' / guarantee lines", hm.ai === "Written with AI assistance and reviewed by the site's owner. Each fact is tied to a quoted, published source, and software checks that the quote is still there."
    && /SAR's local sponsor can guide you through the application\./.test(hm.text) && !/most people get stuck|give up|so that doesn't happen to you|make sure you walk/i.test(hm.text) && !/No person reviews/i.test(await page.textContent("main")), hm.ai); }
const firstLinks = await page.$$eval("main a", (as) => as.filter((a) => !a.closest("[data-diy]")).map((a) => a.getAttribute("href")).filter((h) => !h.startsWith("#src-")).slice(0, 3));
check("Home: the first links (after source notes and the owner's hiring-guide link) are the worksheet, the widow checker and the Roadmap guide", firstLinks[0] === "/tools/lineage-matrix/" && firstLinks[1] === "/tools/widow-pension-checker/" && firstLinks[2] === "/guides/lineage-proof-roadmap/", firstLinks.join(" "));
const navLinks = await page.$$eval("header.site nav a", (as) => as.map((a) => [a.getAttribute("href"), a.textContent]));
check("Navigation: 'Start here' (the Roadmap) comes first, then the widow-pension check", navLinks[0][0] === "/guides/lineage-proof-roadmap/" && navLinks[0][1] === "Start Here" && navLinks[1][0] === "/tools/widow-pension-checker/", navLinks.map((x) => x[1]).join(" | "));
// The beginner's three clicks: the big button -> Roadmap, whose top has "How to join" and "Step 0"
phase("load"); await page.click("main [data-start-button]"); await page.waitForURL("**/guides/lineage-proof-roadmap/"); phase("interact");
const rmOrder = await page.evaluate(() => [...document.querySelectorAll("main h2:not(.in-short-h)")].slice(0, 3).map((h) => h.id));
check("Roadmap: opens with 'How to join, in short' and 'Step 0: find your patriot's name' before the rest", rmOrder[0] === "how-to-join-in-short" && rmOrder[1] === "step-0-find-your-patriot-s-name", rmOrder.join(","));
const joinItems = await page.$$eval("#how-to-join ol > li", (lis) => lis.map((li) => ({ t: li.textContent, sup: li.querySelectorAll("sup a").length })));
check("Roadmap: 'How to join, in short' has 4 sourced steps, the DAR chapter locator and the SAR contact finder", joinItems.length === 4 && joinItems.every((x) => x.sup > 0) && (await page.$$('#how-to-join a[href="https://www.dar.org/discover/become-member/chapter-locator"]')).length === 1 && (await page.$$('#how-to-join a[href="https://www.sar.org/find-your-contact/"]')).length === 1);
const step0 = await page.evaluate(() => { const h = document.getElementById("step-0-find-your-patriot-s-name"); const ul = h.nextElementSibling.nextElementSibling; return [...ul.querySelectorAll("li")].map((li) => li.querySelectorAll("sup a").length); });
check("Roadmap Step 0: every point is sourced", step0.length >= 4 && step0.every((n) => n > 0), JSON.stringify(step0));
phase("load"); await page.goto(`${BASE}/`); phase("interact");
const glossTerms = ["DAR:", "SAR:", "NSCDA:", "Lineage society:", "Patriot:", "Bounty land:", "Stat.:"];
check("Home glossary also explains 'Bounty land' and 'Stat.', each sourced", ["Bounty land:", "Stat.:"].every((k) => gloss.includes(k)) && /Statutes at Large/.test(gloss) && /free land in the public domain/.test(gloss));
const defsBad = [];
for (const gp of ["/guides/lineage-proof-roadmap/", "/guides/substitute-evidence/", "/guides/read-pension-file/", "/guides/records-by-state/", "/guides/bounty-land-warrants/", "/guides/census-bridge/", "/guides/patriotic-service/", "/guides/same-name/", "/guides/patriot-or-loyalist/", "/guides/application-problems/", "/guides/hire-a-pro/", "/guides/other-lineage-societies/", "/guides/brick-walls/", "/tools/widow-pension-checker/", "/tools/lineage-matrix/"]) {
  const h = readFileSync(join(DIST, gp, "index.html"), "utf8"); const d = (h.match(/<details class="defs"[\s\S]*?<\/details>/) || [""])[0];
  const isTool = gp.startsWith("/tools/");
  // Guides: defs sit right under the title (t146: after the "In Short" box). Tool pages: title, purpose, limits, then tool; glossary sits below the tool.
  const isEnd = h.indexOf("</aside>", h.indexOf("data-in-short")) + 8;
  const posOk = isTool ? (d && h.indexOf(d) > h.indexOf("data-tool=")) : (d && h.indexOf("data-in-short") > h.indexOf("</h1>") && h.indexOf(d) === (h.startsWith('<div data-nosnippet>', isEnd) ? isEnd + '<div data-nosnippet>'.length : isEnd) && h.slice(h.indexOf("</h1>") + 5, h.indexOf("data-in-short")).trim() === '<aside class="in-short"');
  if (!d || !posOk || !glossTerms.every((k) => d.includes(`<strong>${k}</strong>`)) || !/<sup><a href="#src-/.test(d) || !d.includes('href="/#glossary"')) defsBad.push(gp); }
check("Definitions box (DAR, SAR, NSCDA, lineage society, patriot, bounty land, Stat.) on all 13 guides (under title) and both tools (below the tool), sourced", defsBad.length === 0, defsBad.join(" "));
{ // Audit 3 #7: plain terms
  const homeHtml = readFileSync(join(DIST, "index.html"), "utf8"); const mainTxt = homeHtml.slice(homeHtml.indexOf("</h1>", homeHtml.indexOf("<main"))).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const firstP = mainTxt.search(/patriot/i);
  check("Audit 3 #7: 'patriot' is glossed in plain words, with a source, at its first use on the home page's first screen (after the site name)", firstP > 0 && /A patriot here means someone who supported the cause of American independence/.test(mainTxt.slice(firstP, firstP + 260)) && /sar-about-patriots|#src-/.test(homeHtml.slice(homeHtml.indexOf("A <strong>patriot</strong> here"), homeHtml.indexOf("A <strong>patriot</strong> here") + 600)), mainTxt.slice(firstP - 40, firstP + 200));
  const toolTerms = ["/tools/widow-pension-checker/", "/tools/lineage-matrix/"].map((tp) => { const h = readFileSync(join(DIST, tp, "index.html"), "utf8"); const i = h.indexOf('class="card box-tool-terms"'); const j = h.indexOf("data-tool="); const box = i > 0 ? h.slice(i, h.indexOf("</aside>", i)) : "";
    return i > 0 && i > j && /<strong>society<\/strong>/.test(box) && /<strong>registrar<\/strong>/.test(box) && (box.match(/<sup>/g) || []).length >= 2 && box.includes('href="/#glossary"'); });
  check("Audit 3 #7: both tools explain 'society' and 'registrar' in plain, sourced words just below the tool", toolTerms.every(Boolean), JSON.stringify(toolTerms));
  check("Audit 3 #7: the glossary explains 'society' (under Lineage society) and Registrar, each sourced", /"society" on its own means a lineage society/.test(gloss) && gloss.includes("Registrar:") && /chapter registrar/.test(gloss));
}
check("Both reports link to the definitions", ["/tools/widow-pension-checker/report/", "/tools/lineage-matrix/report/"].every((p) => readFileSync(join(DIST, p, "index.html"), "utf8").includes('href="/#glossary"')));
const plainTerms = ["/tools/widow-pension-checker/", "/guides/bounty-land-warrants/"].every((p) => { const h = readFileSync(join(DIST, p, "index.html"), "utf8").replace(/<details[\s\S]*?<\/details>/, ""); return /free land in the public domain/.test(h); })
  && /Statutes at Large/.test(readFileSync(join(DIST, "tools/widow-pension-checker/index.html"), "utf8").replace(/<details[\s\S]*?<\/details>/, ""));
check("Plain terms: the widow checker page and the bounty-land guide explain 'Stat.' and 'bounty land' in the text too", plainTerms);
check("No doubled source markers like [1][1] on any page", htmlFiles.every((f) => !/<a href="#src-(\d+)"[^>]*>\[\d+\]<\/a>(?:<\/sup>\s*<sup>)?<a href="#src-\1"/.test(readFileSync(f, "utf8"))));
{ // Logo (A0): every page links the new icons and a share image, all cache-busted; the old "PI" icon is gone.
  const bad = htmlFiles.filter((f) => { const h = readFileSync(f, "utf8");
    return !/<link rel="icon" href="\/favicon\.svg\?v=[0-9a-f]{10}" type="image\/svg\+xml">/.test(h) || !/<link rel="icon" href="\/favicon-32\.png\?v=[0-9a-f]{10}" type="image\/png" sizes="32x32">/.test(h) || !/<link rel="apple-touch-icon" href="\/apple-touch-icon\.png\?v=[0-9a-f]{10}" sizes="180x180">/.test(h)
      || !/<meta property="og:image" content="https:\/\/patriotinlays\.com\/assets\/og-image\.png\?v=[0-9a-f]{10}">/.test(h) || !/<img class="logo" src="\/assets\/logo-horizontal-white\.svg\?v=[0-9a-f]{10}" alt="Patriot, In Lay Terms"/.test(h); });
  const fav = readFileSync(join(DIST, "favicon.svg"), "utf8");
  check(`Logo: all ${htmlFiles.length} pages link the new favicon (SVG + 32/16 PNG), apple-touch-icon and og:image, with the header logo, all cache-busted; the old 'PI' icon is replaced`, bad.length === 0 && !/>PI</.test(fav) && /#0f2444/.test(fav) && ["favicon-32.png", "favicon-16.png", "apple-touch-icon.png", "assets/og-image.png", "assets/logo-horizontal-white.svg"].every((f) => existsSync(join(DIST, f))), bad.map((f) => f.replace(DIST, "")).join(" ")); }
const guidePaths = ["/guides/lineage-proof-roadmap/", "/guides/substitute-evidence/", "/guides/read-pension-file/", "/guides/records-by-state/", "/guides/bounty-land-warrants/", "/guides/census-bridge/", "/guides/patriotic-service/", "/guides/same-name/", "/guides/patriot-or-loyalist/", "/guides/application-problems/", "/guides/hire-a-pro/", "/guides/other-lineage-societies/", "/guides/brick-walls/"];
const guideBad = [];
for (const gp of guidePaths) { const h = readFileSync(join(DIST, gp, "index.html"), "utf8");
  if (!/<h2 id="what-to-do-next">/.test(h) || !h.includes('href="/tools/lineage-matrix/"') || !h.includes('href="/tools/widow-pension-checker/"') || !h.includes("chapter-locator") || !/class="next-guide"/.test(h)) guideBad.push(gp); }
check("Guides: all 13 end with 'What to do next' (both tools, chapter finder) and a next-guide link", guideBad.length === 0, guideBad.join(" "));
const toolGuideLinks = ["/tools/widow-pension-checker/", "/tools/lineage-matrix/"].every((p) => /href="\/guides\/[a-z-]+\/"/.test(readFileSync(join(DIST, p, "index.html"), "utf8")));
check("Tools: each tool page links to matching guides", toolGuideLinks);
const deadEnds = ["/about/", "/privacy/", "/contact/", "/sources/"].filter((p) => (readFileSync(join(DIST, p, "index.html"), "utf8").match(/data-start-card="/g) || []).length !== 3);
check("No dead ends (t133 #3): About, Privacy, Contact, Sources and 404 offer the three start cards", deadEnds.length === 0 && (readFileSync(join(DIST, "404.html"), "utf8").match(/data-start-card="/g) || []).length === 3, deadEnds.join(" "));

// ---- Network silence ----
const external = requests.filter((r) => !r.url.startsWith(BASE));
// The browser itself fetches the favicon lazily after load; that is not tool traffic and is excluded (and reported).
const isIcon = (u) => /\/(favicon[^/?]*|apple-touch-icon\.png)(\?|$)/.test(new URL(u).pathname + (new URL(u).search ? "?" : ""));
const faviconLate = requests.filter((r) => r.phase === "interact" && isIcon(r.url)).length;
const duringInteraction = requests.filter((r) => r.phase === "interact" && !isIcon(r.url));
check("Network: zero requests to any host other than the local site", external.length === 0, external.map((r) => r.url).slice(0, 3).join(" "));
check("Network: zero requests while using the tools (after page load)", duringInteraction.length === 0, duringInteraction.map((r) => r.url).slice(0, 3).join(" "));

// ---- Mobile and desktop rendering ----
const pagesToCheck = ["/", "/guides/lineage-proof-roadmap/", "/guides/substitute-evidence/", "/guides/read-pension-file/", "/guides/records-by-state/", "/guides/bounty-land-warrants/",
  "/guides/census-bridge/", "/guides/patriotic-service/", "/guides/same-name/", "/guides/patriot-or-loyalist/", "/guides/application-problems/", "/guides/hire-a-pro/", "/guides/other-lineage-societies/", "/guides/brick-walls/",
  "/tools/widow-pension-checker/", "/tools/lineage-matrix/", "/tools/widow-pension-checker/report/", "/tools/lineage-matrix/report/", "/about/", "/privacy/", "/contact/", "/sources/", "/faq/", "/walkthroughs/"];
const mobile = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await mobile.newPage(); const overflow = [];
mp.on("pageerror", (e) => consoleErrors.push(`mobile ${mp.url()}: ${e.message}`));
for (const p of pagesToCheck) {
  await mp.goto(BASE + p);
  const o = await mp.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  if (o.sw > o.iw + 1) overflow.push(`${p} (${o.sw}px)`);
}
check(`Mobile 375px: no horizontal page overflow on ${pagesToCheck.length} pages`, overflow.length === 0, overflow.join(", "));
const tapTargets = await (async () => { await mp.goto(`${BASE}/tools/lineage-matrix/`); if (await mp.isVisible("[data-ws-begin]")) await mp.click("[data-ws-begin]"); return mp.$$eval(".tool button:not(.link)", (bs) => bs.filter((b) => b.offsetParent !== null && b.getBoundingClientRect().height < 44).length); })();
// Regression: widow-act table reflows into stacked cards at 360px with no horizontal page overflow.
const narrow = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const np = await narrow.newPage(); np.on("pageerror", (e) => consoleErrors.push(`360px: ${e.message}`));
await np.goto(`${BASE}/tools/widow-pension-checker/`); await np.click("[data-load-example]");
const wInfo = await np.evaluate(() => { const t = document.querySelector("table.widow"); const tr = t.querySelector("tbody tr"); const td = tr.querySelector("td");
  return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, tw: t.getBoundingClientRect().width, td: getComputedStyle(td).display, thead: getComputedStyle(t.querySelector("thead")).display, label: getComputedStyle(td, "::before").content }; });
check("Mobile 360px (regression): widow-act table shows stacked cards, no horizontal overflow", wInfo.sw <= wInfo.iw + 1 && wInfo.tw <= wInfo.iw && wInfo.td === "block" && wInfo.thead === "none" && /Pension law/.test(wInfo.label), JSON.stringify(wInfo));
await np.screenshot({ path: join(SHOTS, "m360-widow-cards.png"), fullPage: false }); await np.evaluate(() => document.querySelector("table.widow").scrollIntoView()); await np.screenshot({ path: join(SHOTS, "m360-widow-cards.png") });
await np.goto(`${BASE}/tools/widow-pension-checker/report/`);
const rInfo = await np.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, td: getComputedStyle(document.querySelector("table.widow td")).display }));
check("Mobile 360px (regression): checker report's widow table also stacks, no overflow", rInfo.sw <= rInfo.iw + 1 && rInfo.td === "block", JSON.stringify(rInfo));
// A phone browser widens its layout viewport when anything is wider than the screen, so also require innerWidth === 360.
const npages = ["/", "/tools/lineage-matrix/", "/tools/lineage-matrix/report/", "/tools/widow-pension-checker/", "/tools/widow-pension-checker/report/"]; const nOver = [];
for (const p of npages) { await np.goto(BASE + p); if (p === "/tools/lineage-matrix/" || p === "/tools/widow-pension-checker/") await np.click("[data-load-example]");
  const o = await np.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, out: [...document.querySelectorAll("body *")].filter((e) => !e.closest(".table-wrap:not(:has(table.widow)):not(:has(table.records))") && e.getBoundingClientRect().right > 361).length }));
  if (o.sw > 360 || o.iw !== 360 || o.out) nOver.push(`${p} sw=${o.sw} iw=${o.iw} out=${o.out}`); }
// Logo (A0): the header logo loads, is modest (at most 44px tall) and fits a true 360px screen; the home page's independence note is on the first screen.
await np.goto(`${BASE}/`);
{ const lg = await np.evaluate(() => { const i = document.querySelector("header.site img.logo"); const r = i.getBoundingClientRect(); const n = document.querySelector("[data-independent]"); const hr = document.querySelector("header.site").getBoundingClientRect();
    return { ok: i.complete && i.naturalWidth > 0, h: Math.round(r.height), right: Math.round(r.right), alt: i.alt, header: Math.round(hr.height), note: n?.textContent || "", noteTop: n ? Math.round(n.getBoundingClientRect().top) : 9999 }; });
  check("Logo (360px): the header logo loads, is at most 44px tall, fits the screen, has alt text, and the header stays compact (no hero image)", lg.ok && lg.h <= 44 && lg.right <= 360 && /Patriot, In Lay Terms/.test(lg.alt) && lg.header <= 140, JSON.stringify(lg));
  check("Home (audit 4 proposal, 360px): the first screen says the site is independent (not DAR, SAR or any society) and doesn't search records", /independent/.test(lg.note) && /not affiliated with DAR, SAR or any lineage society/.test(lg.note) && /doesn't search records/.test(lg.note) && lg.noteTop < 780, JSON.stringify(lg)); }
// Birth substitutes (audit 4 proposal #1), on a phone: the example's generations without a birth record get the panel, in order; the patriot's includes the pension file.
await np.goto(`${BASE}/tools/lineage-matrix/`); await np.click("[data-load-example]");
{ const bs = await np.evaluate(() => ({ gens: [...document.querySelectorAll("[data-birth-subs]")].map((d) => d.dataset.birthSubs).join(","), open: [...document.querySelectorAll("[data-birth-subs]")].some((d) => d.open),
    title: document.querySelector("[data-birth-subs] summary")?.textContent, g5: [...document.querySelectorAll('[data-birth-subs="5"] [data-sub]')].map((li) => li.dataset.sub).join(","), g3: [...document.querySelectorAll('[data-birth-subs="3"] [data-sub]')].map((li) => li.dataset.sub).join(","),
    guide: !!document.querySelector('[data-birth-subs="5"] a[href="/guides/substitute-evidence/"]') }));
  await np.click('[data-birth-subs="5"] summary'); const wide = await np.evaluate(() => ({ sw: document.documentElement.scrollWidth, r: Math.round(document.querySelector('[data-birth-subs="5"]').getBoundingClientRect().right) }));
  check("Worksheet (audit 4 proposal): 'No birth certificate? Try these substitutes, in order' appears, closed, at each generation with no birth record (example: 3, 4, 5), in order, with the pension-file step only for older generations, and fits 360px open", bs.gens === "3,4,5" && !bs.open && bs.title === "No birth certificate? Try these substitutes, in order" && bs.g5 === "baptism,bible,pension,age,affidavit" && bs.g3 === "baptism,bible,age,affidavit" && bs.guide && wide.sw <= 360 && wide.r <= 360, JSON.stringify({ ...bs, ...wide })); }
check("True 360px (audit 2): home, worksheet (example loaded), its report, widow checker (example loaded) and its report fit 360px with nothing off-screen", nOver.length === 0, nOver.join(", "));
const recCards = await (async () => { await np.goto(`${BASE}/tools/lineage-matrix/report/`); return np.evaluate(() => { const t = document.querySelector("table.records"); return t ? getComputedStyle(t.querySelector("td")).display + "|" + getComputedStyle(t.querySelector("thead")).display : "none"; }); })();
check("True 360px (audit 2): the worksheet report's records table stacks into cards", recCards === "block|none", recCards);
await np.goto(`${BASE}/tools/lineage-matrix/`); await np.evaluate(() => document.querySelector("#tb-patriot").scrollIntoView()); await np.screenshot({ path: join(SHOTS, "m360-patriot.png") });
await narrow.close();
check("Mobile: tool buttons are at least 44px tall", tapTargets === 0, `${tapTargets} small`);
for (const [p, name] of [["/faq/", "m-faq"], ["/walkthroughs/", "m-walkthroughs"], ["/", "m-home"], ["/guides/substitute-evidence/", "m-guide-table"], ["/tools/widow-pension-checker/", "m-widow"], ["/tools/lineage-matrix/", "m-tool-b"]]) {
  await mp.goto(BASE + p); if (name === "m-guide-table") await mp.evaluate(() => document.querySelector(".table-wrap").scrollIntoView());
  if (name === "m-tool-b") { await openAll(mp); await mp.click('[data-add-evidence="1"]'); await mp.evaluate(() => document.querySelector("details.gen").scrollIntoView()); }
  await mp.screenshot({ path: join(SHOTS, `${name}.png`) });
}
// ---- FAQ and job-aid walkthroughs (Nov 5 second batch) ----
await page.goto(`${BASE}/faq/`);
{ const h = readFileSync(join(DIST, "faq/index.html"), "utf8"); const main = h.slice(h.indexOf("<main"));
  check("FAQ: sourced plain-English answers, not a bullet list; linked from nav, footer, home and every guide; in the sitemap", (main.match(/<h2 id=/g) || []).length >= 10 && (main.match(/<sup>/g) || []).length >= 15 && !/<ul>|<ol>/.test(main.split("<h2")[0])
    && (await page.$$('header.site nav a[href="/faq/"]')).length === 1 && (await page.$$('footer.site a[href="/faq/"], footer.site a[href="/walkthroughs/"]')).length === 2
    && readFileSync(join(DIST, "index.html"), "utf8").includes('href="/walkthroughs/"') && readFileSync(join(DIST, "guides/lineage-proof-roadmap/index.html"), "utf8").includes('href="/faq/"')
    && readFileSync(join(DIST, "sitemap.xml"), "utf8").includes("https://patriotinlays.com/faq/") && readFileSync(join(DIST, "sitemap.xml"), "utf8").includes("https://patriotinlays.com/walkthroughs/")); }
await page.goto(`${BASE}/walkthroughs/`); await page.waitForFunction(() => [...document.querySelectorAll("figure.job-aid img")].every((i) => i.complete));
{ const w = await page.evaluate(() => ({ figures: [...document.querySelectorAll("figure.job-aid img")].map((i) => ({ src: i.getAttribute("src"), ok: i.complete && i.naturalWidth > 0, alt: i.alt })),
    quotes: [...document.querySelectorAll("blockquote.tool-output p")].map((q) => q.textContent.trim()),
    madeUp: /Every name below is made up\./.test(document.querySelector("main").textContent) }));
  check("Walkthroughs: real screenshots load with captions and alt text; quoted outputs match the captured tool results; the example family is labeled made up", w.figures.length === 5 && w.figures.every((f) => f.ok && f.alt && f.src.includes("?v=")) && w.madeUp, JSON.stringify(w.figures));
  const captured = JSON.parse(readFileSync(join(ROOT, "qa/walkthroughs/texts.json"), "utf8")).texts;
  check("Walkthroughs: every quoted output is a real captured result, and no bare 'Fits' verdict is shown", w.quotes.length === 8 && w.quotes.every((q) => captured.includes(q)) && w.quotes.every((q) => !/^Fits[:.]?$/.test(q)) && w.quotes.every((q) => !/^Fits$/.test(q)), JSON.stringify(w.quotes)); }
// Print CSS: both new pages print without the header/footer, figures don't split, and nothing overflows.
for (const p of ["/faq/", "/walkthroughs/"]) { await page.goto(BASE + p); await page.emulateMedia({ media: "print" });
  const pdf = await page.pdf({ ...PDF_OPTS, path: join(SHOTS, `${p.replaceAll("/", "")}.pdf`) }); const pages = pdfPages(pdf);
  const printed = await page.evaluate(() => ({ header: getComputedStyle(document.querySelector("header.site")).display, footer: getComputedStyle(document.querySelector("footer.site")).display, text: document.querySelector("main").innerText.length }));
  check(`Print (${p}): a real PDF is produced, header/footer hidden, figures keep together`, pages >= 1 && pages <= 10 && printed.text > 500 && printed.header === "none" && printed.footer === "none" && readFileSync(join(DIST, "assets/site.css"), "utf8").includes("figure.job-aid{break-inside:avoid}"), `${pages} page(s)`);
  await page.emulateMedia({ media: "screen" }); }
// (360px overflow for the new pages is covered by pagesToCheck at 375px and by the mobile screenshots below.)
await page.goto(`${BASE}/guides/read-pension-file/`); await page.screenshot({ path: join(SHOTS, "desktop-guide.png") });
// ---- Polish batch t119u (Nov 9) ----
{ // #1 Home: no "Choose a tool:" row; the two big tool buttons now sit in the t130 start cards
  const home = readFileSync(join(DIST, "index.html"), "utf8"); const gs = (home.match(/<section[^>]*data-start-cards[\s\S]*?<\/section>/) || [""])[0];
  check('t119u #1 (t130 cards): home has no "Choose a tool:" link row; the start cards keep both big tool buttons', !/Choose a tool/.test(home) && !/home-tool-choice/.test(home)
    && /class="button-link" href="\/tools\/lineage-matrix\/"/.test(gs) && /class="button-link" href="\/tools\/widow-pension-checker\/"/.test(gs)); }
{ // #2 / t156: the (single) Roadmap callout sits right under the one-sentence purpose, above the "What it does" box; the t119 "New to this?" pointer is gone
  const LINE = 'New here? Start with the <a href="/guides/lineage-proof-roadmap/">Roadmap guide</a> for the full step-by-step process.';
  const bad = [];
  for (const tp of ["/tools/widow-pension-checker/", "/tools/lineage-matrix/"]) { const h = readFileSync(join(DIST, tp, "index.html"), "utf8");
    const after = h.slice(h.indexOf("</h1>") + 5).trimStart(); const m = after.match(/^<p>[\s\S]*?<\/p>(<p class="roadmap-pointer"[^>]*>[\s\S]*?<\/p>)\s*<aside class="card box-limits/);
    if (!m || m[1] !== `<p class="roadmap-pointer" data-roadmap-callout>${LINE}</p>` || (h.match(/data-roadmap-callout/g) || []).length !== 1
      || h.includes("data-roadmap-pointer") || h.includes("New to this?")) bad.push(tp); }
  check('t119u #2 / t156: both tool pages show only the t155 callout ("New here? Start with the Roadmap guide for the full step-by-step process."), once, directly under the purpose, above "What it does"; the t119 "New to this?" pointer is gone', bad.length === 0, bad.join(" ")); }
{ // #5 Sitemap: report pages left out; robots.txt rules unchanged
  const sm5 = readFileSync(join(DIST, "sitemap.xml"), "utf8"); const rb5 = readFileSync(join(DIST, "robots.txt"), "utf8");
  check("t119u #5: sitemap.xml lists neither report page; robots.txt still disallows both", !/\/tools\/widow-pension-checker\/report\//.test(sm5) && !/\/tools\/lineage-matrix\/report\//.test(sm5)
    && /^Disallow: \/tools\/widow-pension-checker\/report\/$/m.test(rb5) && /^Disallow: \/tools\/lineage-matrix\/report\/$/m.test(rb5)); }
{ // #4 Roadmap: the record-copies section right after Step 0, every fact sourced, ending with the registrar line
  const h = readFileSync(join(DIST, "guides/lineage-proof-roadmap/index.html"), "utf8"); const ids = [...h.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
  const i0 = ids.indexOf("step-0-find-your-patriot-s-name"); const sec = (h.match(/<h2 id="if-your-patriot-is-already-in-dar-s-or-sar-s-database">[\s\S]*?(?=<h2 )/) || [""])[0];
  check("t119u #4: Roadmap has 'If your patriot is already in DAR's or SAR's database' right after Step 0; its facts are sourced and it ends with the registrar line", i0 >= 0 && ids[i0 + 1] === "if-your-patriot-is-already-in-dar-s-or-sar-s-database"
    && (sec.match(/<sup>/g) || []).length >= 4 && /Ask your chapter registrar which of your generations still need proof\.<\/p>\s*$/.test(sec), ids.slice(i0, i0 + 2).join(",")); }
{ // #3 Worksheet: "Skip for now" on A to D; skipped answers read "Still needed", never an error
  phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/`); phase("interact");
  await page.evaluate(() => localStorage.setItem("pi.toolB.v1", JSON.stringify({ version: 1, updated: new Date().toISOString(), generations: [{ gen: 1, cells: [] }, { gen: 2, cells: [{ id: "cskip", fact: "", docType: "", mode: "", conflict: false, citation: "" }] }] })));
  phase("load"); await page.reload(); phase("interact");
  const cell = '[data-cell="cskip"]';
  const offers = await page.evaluate((c) => { const x = document.querySelector(c); return { a: !!x.querySelector('select[name=fact] option[value="__skip"]'), b: !!x.querySelector('select[name=docType] option[value="__skip"]'), c: !!x.querySelector('[data-skip="mode"]'), d: !!x.querySelector('[data-skip="citation"]'),
    texts: [...x.querySelectorAll('option[value="__skip"]')].map((o) => o.textContent).concat([...x.querySelectorAll('[data-skip="mode"], [data-skip="citation"]')].map((i) => i.closest("label").textContent.trim())), req: x.querySelectorAll("[required]").length }; }, cell);
  await page.selectOption(`${cell} select[name=fact]`, "__skip"); await page.selectOption(`${cell} select[name=docType]`, "__skip");
  await page.check(`${cell} [data-skip="mode"]`); await page.check(`${cell} [data-skip="citation"]`);
  const st = await page.evaluate((c) => { const x = document.querySelector(c); const s = JSON.parse(localStorage.getItem("pi.toolB.v1")).generations[1].cells[0];
    return { badge: x.querySelector(".badge")?.textContent || "", notes: [...x.querySelectorAll("[data-still-needed]")].map((d) => d.textContent), color: getComputedStyle(x.querySelector("[data-still-needed]") || x).color,
      skipped: s.skipped, kept: x.querySelector('select[name=fact]').value === "__skip" && x.querySelector('[data-skip="mode"]').checked && x.querySelector('[data-skip="citation"]').checked,
      gap: [...document.querySelectorAll("[data-gaps] .gap-text")].map((g) => g.textContent).find((t) => /record isn't finished/.test(t)) || "", conflictItems: document.querySelectorAll("[data-gaps] li.conflict").length }; }, cell);
  check('t119u #3: every record question (A to D) offers "Skip for now"; none is required', offers.a && offers.b && offers.c && offers.d && offers.texts.length === 4 && offers.texts.every((t) => t === "Skip for now") && offers.req === 0, JSON.stringify(offers));
  check('t119u #3: skipping all four keeps the record as "Needs details" with four amber "Still needed (skipped for now)" notes, saved, and the gap list says "Still needed", not an error or conflict',
    st.badge === "Needs details" && st.notes.length === 4 && st.notes.every((n) => n.startsWith("Still needed (skipped for now): ")) && st.color === "rgb(107, 69, 0)" && JSON.stringify(st.skipped) === JSON.stringify(["fact", "docType", "mode", "citation"]) && st.kept
    && /^The record isn't finished\. Still needed/.test(st.gap) && st.conflictItems === 0 && !/error|invalid/i.test(st.gap), JSON.stringify(st));
  phase("load"); await page.goto(`${BASE}/tools/lineage-matrix/report/`); phase("interact");
  const rr = await page.evaluate(() => { const tr = document.querySelector("table.records tbody tr"); const t = document.querySelector("[data-report]").textContent;
    return { cells: tr ? [...tr.children].map((td) => td.textContent) : [], err: /\berror\b|invalid/i.test(t), conflict: /Conflict Flagged/.test(t) }; });
  check('t119u #3: the printable gap report shows each skipped answer as "Still needed" and the record as "Needs details", never an error', rr.cells.slice(0, 4).every((c) => c === "Still needed") && /Needs details/.test(rr.cells[4] || "") && !rr.err && !rr.conflict, JSON.stringify(rr));
  await page.evaluate(() => localStorage.removeItem("pi.toolB.v1")); }

// ---- t122u (Nov 9): warm booklet styling; WCAG AA contrast on every visible text element of every page ----
{ const css = readFileSync(join(ROOT, "src/assets/site.css"), "utf8");
  check("t122u: no outside fonts or services (no @import, @font-face or http URLs in the stylesheet)", !/@import|@font-face|url\(\s*["']?https?:/i.test(css));
  check("t122u: serif stack, warm page and card colors, warm charcoal text, navy headings", /--serif:"Iowan Old Style","Charter","Palatino Linotype","Palatino","Book Antiqua",Georgia,serif/.test(css) && /--bg:#faf7f0/.test(css) && /--card:#fffdf8/.test(css) && /--line:#e6ded0/.test(css) && /--ink:#2b2622/.test(css)); }
phase("load"); await page.goto(`${BASE}/`); phase("interact");
{ const h = await page.evaluate(() => { const h1 = document.querySelector("main h1"); const sr = h1.querySelector(".sr-only"); const vis = h1.querySelector("[data-subtitle]");
    return { h1s: document.querySelectorAll("main h1").length, sr: sr?.textContent || "", srHidden: sr ? sr.getBoundingClientRect().width <= 1 : false, vis: vis?.textContent || "", visH: vis ? vis.getBoundingClientRect().height : 0, title: document.title, rule: getComputedStyle(h1, "::after").backgroundColor, ruleW: getComputedStyle(h1, "::after").width }; });
  check("t122u #9/#8: the home page's one visible heading is the tagline; the site name is in the h1 for screen readers and in the title; a short red rule sits under it", h.h1s === 1 && /^Patriot, In Lay Terms/.test(h.sr) && h.srHidden && /^Plain-English Help With DAR And SAR Applications, For The Daughters And The Sons Of The American Revolution$/.test(h.vis) && h.visH > 20 && /Patriot, In Lay Terms/.test(h.title) && h.rule === "rgb(178, 34, 52)" && parseFloat(h.ruleW) <= 80, JSON.stringify(h)); }
{ const pages = htmlFiles.map((f) => "/" + f.slice(DIST.length + 1).replace(/index\.html$/, "")).filter((u) => !u.endsWith("404.html"));
  const fails = []; let checked = 0; const mins = {};
  for (const u of pages) {
    phase("load"); await page.goto(`${BASE}${u}`); phase("interact");
    if (u.includes("lineage-matrix") && !u.includes("report")) await page.click("[data-ws-begin]").catch(() => {});
    const r = await page.evaluate(() => {
      const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
      const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } }
        let out = { r: 255, g: 255, b: 255 }; for (const c of stack.reverse()) out = { r: c.r * c.a + out.r * (1 - c.a), g: c.g * c.a + out.g * (1 - c.a), b: c.b * c.a + out.b * (1 - c.a) }; return out; };
      const out = []; let n = 0; const mins = {};
      for (const el of document.querySelectorAll("body *")) {
        if (!["#text"].some(() => [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))) continue;
        if (el.closest(".sr-only,script,style,noscript")) continue; const rc = el.getBoundingClientRect(); const cs = getComputedStyle(el);
        if (rc.width < 2 || rc.height < 2 || cs.visibility === "hidden" || cs.display === "none" || el.closest("[hidden]")) continue;
        const fg = parse(cs.color); const bg = bgOf(el); const fs = parseFloat(cs.fontSize); const bold = +cs.fontWeight >= 700;
        const large = fs >= 24 || (bold && fs >= 18.66); const need = large ? 3 : 4.5; const r = ratio(fg, bg); n++;
        const key = `${cs.color} on rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`; if (!mins[key] || mins[key] > r) mins[key] = +r.toFixed(2);
        if (r < need) out.push(`${el.tagName.toLowerCase()}.${el.className}: ${r.toFixed(2)} (${key}, ${fs}px) "${el.textContent.trim().slice(0, 30)}"`); }
      return { out, n, mins }; });
    checked += r.n; for (const f of r.out) fails.push(`${u} ${f}`); for (const [k, v] of Object.entries(r.mins)) if (!mins[k] || mins[k] > v) mins[k] = v; }
  globalThis.__contrast = mins;
  check(`t122u #11: every visible text element on all ${pages.length} pages passes WCAG AA contrast (4.5:1, large text 3:1) — ${checked} elements`, fails.length === 0 && checked > 1000, fails.slice(0, 6).join(" | ")); }
{ // hover and focus states
  phase("load"); await page.goto(`${BASE}/`); phase("interact");
  await page.hover("main a.button-link"); await page.waitForTimeout(250);
  const bh = await page.evaluate(() => { const a = document.querySelector("main a.button-link"); const cs = getComputedStyle(a); return { bg: cs.backgroundColor, fg: cs.color, tf: cs.transform, sh: cs.boxShadow }; });
  await page.hover("main .guide-list a"); const lh = await page.evaluate(() => { const cs = getComputedStyle(document.querySelector("main .guide-list a")); return { fg: cs.color, deco: cs.textDecorationLine }; });
  check("t122u #7: buttons darken and lift gently on hover (white on dark navy); links darken on hover and stay underlined", bh.bg === "rgb(11, 26, 51)" && bh.fg === "rgb(255, 255, 255)" && /matrix/.test(bh.tf) && bh.sh !== "none" && lh.fg === "rgb(11, 26, 51)" && /underline/.test(lh.deco), JSON.stringify({ bh, lh })); }

// ---- t123u (Nov 9): phone home heading; guide "Sources last checked" = oldest recorded pass among the page's own sources ----
{ const sizes = {};
  for (const w of [375, 390, 600, 1280]) { const c = await browser.newContext({ viewport: { width: w, height: 800 } }); const pg = await c.newPage(); phase("load"); await pg.goto(`${BASE}/`); phase("interact");
    sizes[w] = await pg.evaluate(() => { const s = document.querySelector("h1.home-h1 [data-subtitle]"); const cs = getComputedStyle(s); return { fs: parseFloat(cs.fontSize), lines: Math.round(s.getBoundingClientRect().height / parseFloat(cs.lineHeight)) }; });
    await c.close(); }
  globalThis.__homeHeading = sizes;
  check("t123u #1: (size raised in Round 5): on phones the home heading is 24px and fits in at most 4 lines at 375px and 390px; 600px and wider unchanged (28.8px)",
    sizes[375].fs === 24 && sizes[390].fs === 24 && sizes[375].lines <= 4 && sizes[390].lines <= 4 && sizes[600].fs === 28.8 && sizes[1280].fs === 28.8, JSON.stringify(sizes)); }
{ const lp = JSON.parse(readFileSync(join(ROOT, "manifest/source-last-passed.json"), "utf8")).sources; const bad = []; const seen = [];
  for (const g of ["lineage-proof-roadmap", "substitute-evidence", "read-pension-file", "records-by-state", "bounty-land-warrants", "census-bridge", "patriotic-service", "same-name", "patriot-or-loyalist", "application-problems", "hire-a-pro", "other-lineage-societies", "brick-walls"]) {
    const h = readFileSync(join(DIST, "guides", g, "index.html"), "utf8"); const shown = (h.match(/Sources last checked (\d{4}-\d{2}-\d{2})/) || [])[1];
    const srcs = [...(h.match(/<h2 id="sources">Sources<\/h2><ol class="sources">([\s\S]*?)<\/ol>/) || ["", ""])[1].matchAll(/<span class="url">([^<]+)<\/span>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    const missing = srcs.filter((u) => !lp[u]); const oldest = srcs.map((u) => lp[u]).filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b))[0]; const want = oldest ? chicagoDate(oldest) : null;
    seen.push(`${g}=${shown}`); if (!shown || !srcs.length || missing.length || shown !== want) bad.push(`${g}: shown ${shown}, oldest ${want}, missing ${missing.join(" ")}`); }
  check("t123u #2: each guide's 'Sources last checked' date is the oldest recorded live pass among its own listed sources (every source has a record; nothing invented)", bad.length === 0, bad.join(" | ") || seen.join(" ")); }

// ---- t124u (Nov 9): sources labels, AI disclosure page, privacy/FAQ/corrections copy, external links, dated rules, CT/GA/MA guidance ----
{ const staticPages = htmlFiles.map((f) => "/" + f.slice(DIST.length + 1).replace(/index\.html$/, "")).filter((u) => !u.endsWith("404.html"));
  const lp = JSON.parse(readFileSync(join(ROOT, "manifest/source-last-passed.json"), "utf8")).sources;
  const longDate = (t) => chicagoLongDate(t);
  const claimsById = new Map(JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8")).claims.map((c) => [c.claim_id, c]));
  const res = {};
  for (const w of [390, 1280]) {
    const c = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await c.newPage(); const r = res[w] = { srcPages: 0, items: 0, badItems: [], ext: 0, badExt: [], internalTargets: [], overflow: [], footer: [] };
    for (const u of staticPages) {
      await pg.goto(`${BASE}${u}`);
      const x = await pg.evaluate(() => {
        const items = [...document.querySelectorAll("ol.sources > li")].map((li) => { const use = li.querySelector("[data-source-use]"); const url = li.querySelector(".url");
          return { use: use?.textContent || "", useShown: use ? getComputedStyle(use).display !== "none" && use.getBoundingClientRect().height > 0 : false, urlHidden: url ? getComputedStyle(url).display === "none" : false }; });
        const ext = [...document.querySelectorAll("a[href^='http']")].filter((a) => !/^https?:\/\/(www\.)?patriotinlays\.com/.test(a.href)).map((a) => { const i = a.querySelector("svg.ext-icon"); const s = a.querySelector(".sr-only");
          return { href: a.getAttribute("href"), target: a.target, rel: a.rel, icon: !!i && i.getAttribute("aria-hidden") === "true" && (a.getClientRects().length === 0 || i.getBoundingClientRect().width > 0), sr: s?.textContent === " (opens in new tab)" }; });
        const internal = [...document.querySelectorAll("a[href]")].filter((a) => /^(\/|#|mailto:)/.test(a.getAttribute("href")) && (a.target || a.querySelector(".ext-icon"))).map((a) => a.getAttribute("href"));
        const foot = [...document.querySelectorAll("footer.site a")].slice(0, 2).map((a) => `${a.textContent}=${a.getAttribute("href")}`).join(",");
        return { items, ext, internal, foot, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 }; });
      if (x.items.length) r.srcPages++;
      for (const it of x.items) { r.items++; const words = it.use.replace(/^Used for: /, "").replace(/\.$/, "").split(/\s+/).length;
        if (!/^Used for: .+\.$/.test(it.use) || words > 9 || !it.useShown || !it.urlHidden) r.badItems.push(`${u}: ${JSON.stringify(it)}`); }
      for (const e of x.ext) { r.ext++; if (e.target !== "_blank" || e.rel !== "noopener noreferrer" || !e.icon || !e.sr) r.badExt.push(`${u} ${e.href}`); }
      r.internalTargets.push(...x.internal.map((h) => `${u} ${h}`)); if (x.overflow) r.overflow.push(u); if (x.foot !== "About=/about/,AI Disclosure=/ai-disclosure/") r.footer.push(`${u}: ${x.foot}`);
    }
    // Print: the raw URL shows under each source; the new-tab icon and its screen-reader text do not.
    await pg.goto(`${BASE}/guides/lineage-proof-roadmap/`); await pg.emulateMedia({ media: "print" });
    r.print = await pg.evaluate(() => ({ urls: [...document.querySelectorAll("ol.sources .url")].every((s) => getComputedStyle(s).display !== "none"), icons: [...document.querySelectorAll(".ext-icon")].every((i) => getComputedStyle(i).display === "none") }));
    await pg.emulateMedia({ media: "screen" });
    // Tool-rendered links (worksheet "Where to look") open in a new tab too; CT, GA and MA show the owner's sentences.
    await pg.goto(`${BASE}/tools/lineage-matrix/`);
    await pg.evaluate(() => localStorage.setItem("pi.toolB.v1", JSON.stringify({ version: 1, updated: new Date().toISOString(), generations: [{ gen: 1, living: true, born: "1950", state: "OH", cells: [] },
      { gen: 2, born: "1780", died: "1840", state: "CT", cells: [] }, { gen: 3, born: "1750", died: "1820", state: "GA", cells: [] }, { gen: 4, born: "1720", died: "1790", state: "MA", cells: [] }] })));
    await pg.reload();
    r.tool = await pg.evaluate(() => { const t = document.querySelector("[data-gaps]")?.textContent || ""; const links = [...document.querySelectorAll("[data-gaps] a[href^='http']")];
      return { t, n: links.length, ok: links.every((a) => a.target === "_blank" && a.rel === "noopener noreferrer" && a.querySelector("svg.ext-icon") && a.querySelector(".sr-only")?.textContent === " (opens in new tab)"),
        hrefs: links.map((a) => a.getAttribute("href")), overflow: document.documentElement.scrollWidth > window.innerWidth + 1 }; });
    await pg.evaluate(() => localStorage.removeItem("pi.toolB.v1"));
    await c.close();
  }
  for (const w of [390, 1280]) { const r = res[w];
    check(`t124u #1 (${w}px): every Sources entry on every page (${r.srcPages} pages, ${r.items} entries) has a visible "Used for: ..." line of at most about 8 words, and the raw URL is hidden on screen`, r.srcPages >= 15 && r.badItems.length === 0, r.badItems.slice(0, 3).join(" | "));
    check(`t124u #1 (${w}px): in print the raw URLs show under each source and the new-tab icons do not`, r.print.urls && r.print.icons, JSON.stringify(r.print));
    check(`t124u #11 (${w}px): every link that leaves the site (${r.ext}) opens in a new tab with rel="noopener noreferrer", a small icon and "(opens in new tab)" for screen readers; no internal or email link does`, r.ext > 100 && r.badExt.length === 0 && r.internalTargets.length === 0, [...r.badExt, ...r.internalTargets].slice(0, 4).join(" | "));
    check(`t124u #2 (${w}px): every page's footer starts with two links, "About" and "AI disclosure"`, r.footer.length === 0, r.footer.slice(0, 3).join(" | "));
    check(`t124u (${w}px): no page scrolls sideways`, r.overflow.length === 0 && !r.tool.overflow, r.overflow.join(" "));
    check(`t124u #13 + #11 (${w}px): the worksheet's "Where to look" shows the owner's CT, GA and MA sentences and links their sources, and its outside links open in a new tab`,
      [claimsById.get("ct-vital-town-clerk"), claimsById.get("ct-vital-barbour"), claimsById.get("ga-vital-1919"), claimsById.get("ma-vital-1841-1920")].every((c) => r.tool.t.includes(c.claim_text))
      && !r.tool.t.includes("no verified source yet on when Massachusetts began keeping")
      && ["https://guides.loc.gov/connecticut-local-history-genealogy/vital-records", "https://georgiaarchives.org/research/vital_records", "https://www.mass.gov/guides/guide-to-genealogical-resources-in-the-state-library"].every((h) => r.tool.hrefs.includes(h)) && !r.tool.hrefs.some((h) => h.includes("sec.state.ma.us")) && r.tool.ok && r.tool.n > 0,
      JSON.stringify({ n: r.tool.n, ok: r.tool.ok }));
  }
  const H = (p) => readFileSync(join(DIST, p, "index.html"), "utf8"); const text = (p) => H(p).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
  const AI = "Written with AI assistance and reviewed by the site's owner. Each fact is tied to a quoted, published source, and software checks that the quote is still there. The owner supervises the project, decides what goes on the site and reads the pages; the source check is what holds every fact to its quote.";
  check("t124u #2: a separate AI disclosure page carries the AI text unchanged; About no longer has it; guide top lines and the Sources page point to the AI disclosure", /<h1>AI Disclosure<\/h1>/.test(H("ai-disclosure")) && text("ai-disclosure").includes(AI) && !/How AI is used/i.test(H("about")) && !text("about").includes("The owner supervises the project")
    && /Sources last checked [^<]*· Written with AI; every fact is tied to a quoted, published source \(<a href="\/ai-disclosure\/">how this works<\/a>\)/.test(H("guides/census-bridge")) && /See the <a href="\/ai-disclosure\/">AI disclosure<\/a>/.test(H("sources")) && !/About &amp; AI disclosure/.test(H("")));
  // ---- t125u ----
  check("t125u #2: 'often the chapter registrar' is gone from the home SAR line and the glossary (and every built page)", text("").includes("SAR's local sponsor can guide you through the application.") && !rd0(DIST, { recursive: true }).filter((f) => f.endsWith(".html")).some((f) => /often the chapter registrar/i.test(readFileSync(join(DIST, f), "utf8")))
    && /At SAR, your local contact guides you through the application and can review what you've gathered, and the chapter registrar receives the finished application to begin processing\./.test(text("")));
  check("t125u #1: About says the quote check runs each time the site is updated, and on a regular schedule (FAQ wording); 'when the site is built' is gone", text("about").includes("Each time the site is updated, and on a regular schedule, software checks that each quoted passage still appears in its source.") && !/when the site is built/i.test(text("about")));
  check("t125u #3 / t126u: the widow checker's storage note is the owner's text, preceded by 'Nothing you type is sent anywhere.' (t191 #1b wording) in the same paragraph, with no 'pi.toolA' key names", /<p class="small">Nothing you type is sent anywhere\. Your entries are saved only in this browser, and that storage isn't encrypted\. On a shared or public computer, use the delete button when you're done\.<\/p>/.test(H("tools/widow-pension-checker").replace(/&#39;|&apos;/g, "'")) && text("tools/widow-pension-checker").includes("Nothing you type is sent anywhere. Your entries are saved only in this browser, and that storage isn't encrypted. On a shared or public computer, use the delete button when you're done.") && !/pi\.tool/.test(text("tools/widow-pension-checker")));
  const priv = text("privacy");
  check("t124u #3/#4 / t132 #2: Privacy's 'collects' section is the owner's t132 sentence (t191: three Cloudflare features), then the owner's t191 Web Analytics line and the t193 cookie line, then the ads line, and the technical note has no storage key names", /What The Site Itself Collects\s*We don't ask for, collect or store personal information through the website\. Cloudflare, which hosts the site, processes the technical information needed to deliver and protect it, and adds three small features: a script that hides email addresses from spam robots, a short error report if a page fails to load, and a visit-counting script that loads from Cloudflare\.\s*The site uses Cloudflare Web Analytics to count page visits\. Cloudflare Web Analytics doesn't use cookies to collect usage metrics\.(?:\s*\[\d+\])?\s*There are no ads at present\./.test(priv)
    && !/pi\.tool/.test(priv) && priv.includes("Your entries are saved only in this browser, and that storage isn't encrypted. On a shared or public computer, use the delete button when you're done.") && !/network-error report|Cloudflare's servers deliver/.test(priv));
  const faq = text("faq");
  check("t124u #5/#6/#7: the FAQ's genealogist answer, trust answer and intro use the owner's wording", faq.includes("That help comes with joining. Our guides can help you prepare: what records to gather and what questions to ask.") && !/often the chapter registrar/.test(faq.slice(faq.indexOf("Do I Have To Hire"), faq.indexOf("What Does This Site Cost")))
    && faq.includes("Every factual statement is tied to a quoted passage from a published source. Each time the site is updated, and on a regular schedule, software checks that every quote still appears on its source page. Any statement that can't be matched is removed. Each page lists its sources at the bottom with the date each was last checked, and the Sources & Methodology page explains the method. The site is written with AI assistance and reviewed by its owner.")
    && faq.includes("If your question isn't here, a DAR or SAR chapter registrar is the best person to ask. To report a mistake on this site, use the Contact page."));
  const corr = "Each correction is checked against the cited source before the page is updated. Every suggestion is read, though not every one can be added.";
  check("t124u #8: About and Contact both have 'Corrections and suggestions' with the same wording", /<h2 id="corrections-and-suggestions">Corrections And Suggestions<\/h2>/.test(H("about")) && /<h2 id="corrections-and-suggestions">Corrections And Suggestions<\/h2>/.test(H("contact"))
    && text("about").includes(`If you find an error, or have an idea for a tool or guide that would help, please tell us through the Contact page. ${corr}`) && text("contact").includes(corr));
  const rm = H("guides/lineage-proof-roadmap"); const asof = [...rm.matchAll(/As of <span data-asof="([a-z0-9-]+)">([^<]+)<\/span>, (DAR|SAR) says/g)];
  const prac = (rm.match(/<h2 id="practical-details-people-miss">[\s\S]*?<\/p>/) || [""])[0];
  check("t124u #10: dated rules start 'As of <date>, DAR says' with the date of that source's last recorded pass (Roadmap 'Practical details' and the application guide)", (prac.match(/As of <span data-asof/g) || []).length === 0 /* each source is dated once per page; this section's source is dated in the steps above it */
    && [...asof, ...H("guides/application-problems").matchAll(/As of <span data-asof="([a-z0-9-]+)">([^<]+)<\/span>, (DAR|SAR) says/g)].every((m) => m[2] === longDate(lp[claimsById.get(m[1]).source_url])) && asof.length === 2 /* DAR FAQs and DAR Step by Step, once each */);
  check("t124u #9 / t183: Roadmap Step 0 reads 'Step 0: find your patriot's name' and 'To search for your patriot's name, use the tools below.'; the old #step-0 link still lands there", /<h2 id="step-0-find-your-patriot-s-name">Step 0: Find Your Patriot&#39;s Name<\/h2>|<h2 id="step-0-find-your-patriot-s-name">Step 0: Find Your Patriot's Name<\/h2>/.test(rm)
    && text("guides/lineage-proof-roadmap").includes("To search for your patriot's name, use the tools below.") /* t183 wording */ && !text("guides/lineage-proof-roadmap").includes("start here.") && rm.includes('id="step-0-find-the-soldier-s-name"') && !/find the soldier/.test(H("")));
}

// ---- t127u: audit fixes (attribution, 1855 navy act, registrar phrase, About, worksheet start/confirm, Virginia scope, rule 7) ----
{
  const lp = JSON.parse(readFileSync(join(ROOT, "manifest/source-last-passed.json"), "utf8")).sources;
  const longDate = (t) => chicagoLongDate(t);
  const claimsAll = JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8")).claims;
  const H = (p) => readFileSync(join(DIST, p, "index.html"), "utf8"); const text = (p) => H(p).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
  const { readdirSync: rdT } = await import("node:fs");
  const pagesOf = (re) => rdT(DIST, { recursive: true }).filter((f) => re.test(f)).map((f) => [f, readFileSync(join(DIST, f), "utf8")]);
  const ap = text("guides/application-problems"), apH = H("guides/application-problems");
  const BAD = /\b(?:SAR|NSCDA)(?:'s)? (?:says|wants|lists|treats|notes|states|considers|rejects|advises|asks for|cites)\b|\bSAR:(?! the National)|\bNSCDA:(?! The National)|SAR presenters|under NSCDA rules|Listed by NSCDA|SAR's guidance|NSCDA's own example|NSCDA Standards of Proof\)/;
  // Dec 30, 2026: the moved "on hold" section brought two national-policy sentences that say "SAR wants" / "SAR says"; they cite SAR's national policies, not the Ohio talk.
  const movedNational = (t) => t.replace("If it takes more than two or three sentences, SAR wants a written proof argument.", "").replace("SAR says to avoid duplicates,", "");
  const ohSentences = ["A 2023 Ohio Society SAR presentation put it in capitals: always complete an application from the documentation.", "A 2023 Ohio Society SAR presentation said a correctly prepared application can be reviewed at National in as little as 30 minutes."];
  check("t127u #1: Application Returned attributes the Ohio points to 'A 2023 Ohio Society SAR presentation', never 'SAR says' or 'SAR:', and none of them carries an 'As of' date",
    ohSentences.every((x) => ap.includes(x)) && !/\bSAR says\b|SAR: (?!the National)/.test(movedNational(ap)) && ![...apH.matchAll(/data-asof="([a-z0-9-]+)"/g)].some((m) => m[1].startsWith("ohsar-")), ohSentences.filter((x) => !ap.includes(x)).join(" | "));
  check("t127u #1 / t172 #6a: SAR new-member signatures come from SAR's Application Preparation Guide (Missing Signatures); that source is dated at its first mention on the page",
    new RegExp(`SAR(?:'|&#39;)s application guide lists signatures from the applicant, two sponsors, the State Registrar and the State Secretary\\.`).test(apH.replace(/&apos;/g, "&#39;"))
    && apH.includes('href="https://www.sar.org/app/uploads/APG-07-June-2026.pdf"') && !/five signatures/.test(ap) && !/application checklist asks whether the State Registrar, State Secretary and two sponsors have signed a new-member application/.test(ap));
  const se = H("guides/substitute-evidence");
  check("t127u #1: Substitute Evidence opens its matrix with the owner's sentence, and the source is renamed 'NSCDA South Carolina Society — Standards of Proof (2025)'",
    /<h2 id="era-by-era-substitute-matrix">Era-By-Era Substitute Matrix<\/h2>\s*<p>Many examples below come from one state society(?:'|&#39;)s standards \(NSCDA in South Carolina\)\. DAR and SAR apply their own standards, so ask your registrar\.<\/p>\s*(<div class="table-wrap[^>]*>)?\s*<table/.test(se.replace(/&apos;/g, "&#39;"))
    && se.includes("NSCDA South Carolina Society — Standards of Proof (2025)") && !/NSCDA \(South Carolina\) — Standards of Proof \(rev/.test(se));
  const affected = ["guides/application-problems", "guides/same-name", "guides/substitute-evidence", "guides/census-bridge", "tools/lineage-matrix"];
  const bad = affected.filter((p) => BAD.test(p === "guides/application-problems" ? movedNational(text(p)) : text(p)));
  check("t127u #1: Application Returned, Same Name, Substitute Evidence, Census Bridge and the Lineage Evidence Matrix never word the Ohio or South Carolina points as SAR-wide or NSCDA-wide rules", bad.length === 0, bad.join(" "));
  check("t127u #1: those pages use the honest attributions", text("guides/same-name").includes("A 2023 Ohio Society SAR presentation said") && /NSCDA's South Carolina society's standards (say|give)/.test(text("guides/same-name"))
    && /NSCDA's South Carolina society's standards say (they|the 1850–1870 censuses) do not state relationships/.test(text("guides/census-bridge")) /* t182 #2 reworded the subject */ && text("tools/lineage-matrix").includes("NSCDA's South Carolina society's standards say"));
  const ta = H("tools/widow-pension-checker"), rp = text("guides/read-pension-file");
  check("t127u #2: the navy-widow law is cited as the Act of February 28, 1855, ch. 126, sec. 3, 10 Stat. 616 on the widow checker and the Read a Pension File guide",
    text("tools/widow-pension-checker").includes("The Act of February 28, 1855 (ch. 126, sec. 3, 10 Stat. 616) did the same for widows of navy officers") && rp.includes("navy widows (Act of February 28, 1855, ch. 126, sec. 3, 10 Stat. 616)")
    && /Act of February 28, 1855, ch\. 126, sec\. 3 at 10 Stat\. 616, and Act of March 3, 1855 at 10 Stat\. 701/.test(H("guides/read-pension-file")));
  const s701 = pagesOf(/\.(html|js)$/).flatMap(([f, h]) => [...h.replace(/<[^>]+>/g, " ").matchAll(/.{0,160}10 Stat\. 701.{0,10}/g)].map((m) => [f, m[0]]));
  check(`t127u #2: every '10 Stat. 701' (${s701.length}) is the March 3, 1855 bounty-land act, never the navy-widow law`, s701.length > 0 && s701.every(([, c]) => /March( 3,)? 1855|bounty-land|Bounty-land/.test(c) && !/navy widows \(|February 28, 1855 \(/.test(c.slice(-60))), s701.filter(([, c]) => !/March|bounty/i.test(c)).map(([f]) => f).join(" "));
  // t128u #2: the owner restored exactly one sentence in the FAQ's genealogist answer; every other form stays gone.
  const TIM_REG = /SAR(?:'|&#39;|&apos;)s national site says your sponsor is often the local chapter registrar\./g;
  const reg = pagesOf(/\.(html|js)$/).filter(([, h]) => /often (?:the|a) (?:local )?(?:SAR )?chapter registrar/i.test(h.replace(TIM_REG, ""))).map(([f]) => f);
  const timRegAt = pagesOf(/\.(html|js)$/).flatMap(([f, h]) => (h.match(TIM_REG) || []).map(() => f));
  check("t127u #3 / t128u #2: 'often the chapter registrar' (any form) is gone from every built page and script except the owner's one FAQ sentence, and Patriotic Service keeps its sponsor line", reg.length === 0 && timRegAt.length === 1 && /^faq[\\/]index\.html$/.test(timRegAt[0]) && /next step is finding a sponsor near you/.test(text("guides/patriotic-service")), reg.concat(timRegAt).join(" "));
  const ab = text("about");
  check("t127u #4: About uses the FAQ wording ('each time the site is updated, and on a regular schedule') and spells out NSCDA on first use", ab.includes("Each time the site is updated, and on a regular schedule, software checks") && !/when the site is built/i.test(ab)
    && ab.indexOf("The National Society of the Colonial Dames of America (NSCDA)") > -1 && ab.indexOf("The National Society of the Colonial Dames of America (NSCDA)") <= ab.indexOf("NSCDA") - "The National Society of the Colonial Dames of America (".length);
  const rs = text("guides/records-by-state");
  check("t127u #6: Records by State makes the militia bounty-land sentence Virginia-specific (its source is the Library of Virginia)", rs.includes("Virginia gave no state bounty land for militia service.") && !/No state bounty land was given for militia service/.test(rs));
  for (const w of [390, 1280]) {
    const c = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await c.newPage();
    await pg.goto(`${BASE}/tools/lineage-matrix/`);
    await pg.evaluate(() => localStorage.setItem("pi.toolB.v1", JSON.stringify({ version: 1, updated: new Date().toISOString(), generations: [{ gen: 1, living: true, cells: [] }, { gen: 2, cells: [] }, { gen: 3, born: "1750", cells: [{ fact: "birth", docType: "other", mode: "direct", citation: "family Bible page 2" }] }] })));
    await pg.reload();
    const step2 = (await pg.textContent("h3.step:nth-of-type(2), .tool h3.step >> nth=1")).replace(/\s+/g, " ").trim();
    const msgs = []; let answer = false;
    pg.on("dialog", async (d) => { msgs.push(d.message()); answer ? await d.accept() : await d.dismiss(); });
    const n0 = (await pg.evaluate(() => JSON.parse(localStorage.getItem("pi.toolB.v1")).generations.length));
    await pg.click("[data-remove-gen]"); await pg.waitForTimeout(150);
    const n1 = (await pg.evaluate(() => JSON.parse(localStorage.getItem("pi.toolB.v1")).generations.length));
    answer = true; await pg.click("[data-remove-gen]"); await pg.waitForTimeout(150);
    const n2 = (await pg.evaluate(() => JSON.parse(localStorage.getItem("pi.toolB.v1")).generations.length));
    check(`t127u #5 (${w}px): "Remove the oldest generation" asks "Remove this generation and its entries? This can't be undone."; Cancel keeps it, OK removes it`, msgs[0] === "Remove this generation and its entries? This can't be undone." && n0 === 3 && n1 === 3 && n2 === 2, JSON.stringify({ msgs, n0, n1, n2 }));
    check(`t127u #5 / t130 #2b (${w}px): the worksheet's starting point is consistent: step 1 is your patriot, step 2 'Generations' starts the family with yourself`, /^2 Generations$/.test(step2) && /Start with yourself, and go back one generation at a time\./.test(text("tools/lineage-matrix")) && /Start with your patriot/.test(text("tools/lineage-matrix")), step2);
    await c.close();
  }
  // ---- t128u ----
  const fq = text("faq"), fqH = H("faq");
  const gen = fq.slice(fq.indexOf("Do I Have To Hire A Genealogist?"), fq.indexOf("What Does This Site Cost"));
  check("t128u #2: the FAQ's genealogist answer has the owner's exact sentence, after the sponsor line, sourced to sar.org/how-to-apply",
    gen.includes("SAR's local sponsor can guide you through the application.") && /SAR's local sponsor can guide you through the application\.\s*(?:\[?\d+\]?\s*)?SAR's national site says your sponsor is often the local chapter registrar\./.test(gen.replace(/\s+/g, " "))
    && fqH.includes('href="https://www.sar.org/how-to-apply/"'), gen.slice(0, 400));
  check("t128u #3: supplemental signatures come from SAR's national application checklist with an 'As of' date; the Ohio two-signatures line is gone",
    new RegExp(`As of <span data-asof="sar-checklist-supp-sig">${longDate(lp["https://members.sar.org/media/uploads/pages/334/wPXSPrcD0cuU.pdf"])}</span>, SAR(?:'|&#39;)s application checklist asks whether the member and the State Registrar \\(or another designated officer\\) have signed a supplemental application on the back\\.`).test(apH.replace(/&apos;/g, "&#39;"))
    && !/supplemental applications need two signatures/.test(ap) && ap.includes("These points come from SAR's national application checklist, Genealogy Committee Policies and Application Preparation Guide."));
  // t146 #2: three Ohio points are now stated by SAR's national Application Preparation Guide and re-sourced to it, with an "As of" date.
  const apgDate = longDate(lp["https://www.sar.org/app/uploads/APG-07-June-2026.pdf"]);
  check("t146 #2 / t128u #3: DAR record copies, the birth certificate and the date format are re-sourced to SAR's national Application Preparation Guide ('SAR's application guide says', As of its last pass); the Ohio wording for them is gone",
    !!apgDate && [["sar-apg-fee-nonrefundable", "an applicant(?:'|&#39;)s filing fee is not refundable"], ["sar-apg-record-copy", "a DAR application used as proof must be an official DAR record copy, not a chapter copy"], ["sar-apg-bc-gender", '"Birth certificate or court order is required for all new applicants that specifies his gender as male."'], ["sar-apg-date-format", "all dates must be entered in the format 01 Jan 1900"]].every(([id, t]) => new RegExp(`${id === "sar-apg-bc-gender" ? `As of <span data-asof="${id}">${apgDate}</span>, ` : ""}SAR(?:'|&#39;)s application guide says ${t}`).test(apH.replace(/&apos;/g, "&#39;").replace(/&quot;/g, '"')))
    && apH.includes('href="https://www.sar.org/app/uploads/APG-07-June-2026.pdf"') && !/Ohio Society SAR presentation said (only DAR record copies|dates go in the form|a missing applicant birth certificate)/.test(ap), apgDate);
  // Dec 2 dry run: the 14 held t127/t128 uses were restored automatically by the live-source check once the DAR pages passed again (manifest/held-back.json status "restored").
  const heldFile = JSON.parse(readFileSync(join(ROOT, "manifest/held-back.json"), "utf8")); const heldList = Array.isArray(heldFile) ? heldFile : (heldFile.entries);
  const stillHeld = heldList.filter((h) => h.status === "held").map((h) => h.id);
  check("t128u #1 (restored Dec 2): no held-back uses remain; the DAR FAQ/Step-by-step rewordings are back on the substitute-evidence and census-bridge pages",
    stillHeld.length === 0 && heldList.length > 0
    && text("guides/substitute-evidence").includes("DAR says church records are usually acceptable")
    && text("guides/substitute-evidence").includes("DAR lists probate, court and land records among the most common sources")
    && text("guides/census-bridge").includes("DAR lists probate, court and land records among the most common sources used to establish lineage."), stillHeld.join(" "));
  const { execFileSync: xT } = await import("node:child_process");
  const gateOut = xT("node", [join(ROOT, "scripts/check-manifest.mjs")], { encoding: "utf8" });
  check("t127u #7: every claim has a source scope tag, and the gate reports 0 society-wide wordings backed only by state, chapter-local or third-party sources", /Source scope \(rule 7\): 0 flagged/.test(gateOut) && claimsAll.every((c) => ["national", "state", "chapter-local", "third-party"].includes(c.source_scope)));
}

// ---- t130 #2: example-load confirmation and saved data unchanged (fresh browser context) ----
{ const cx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const pg = await cx.newPage();
  pg.on("pageerror", (e) => consoleErrors.push(`t130: ${e.message}`));
  const dialogs = []; let accept = false; pg.on("dialog", async (d) => { dialogs.push(d.message()); accept ? await d.accept() : await d.dismiss(); });
  // An older saved worksheet (3 generations, a named patriot, records, a skipped question) must load exactly as before.
  const saved = { version: 1, updated: "2026-11-01T12:00:00.000Z", patriot: { name: "Saved Patriot", state: "NC", unit: "", kind: "continental", start: "1776-02", end: "1779-06", gen: "3" },
    generations: [{ gen: 1, who: "Saved Me", living: true, born: "1960", died: "", state: "NC", cells: [{ id: "s1", fact: "birth", docType: "birth_cert_long", mode: "direct", conflict: false, citation: "My certificate" }] },
      { gen: 2, who: "Saved Parent", living: false, born: "1930", died: "2001", state: "NC", cells: [{ id: "s2", fact: "parentage", docType: "probate", mode: "", conflict: true, citation: "", skipped: ["mode"] }] },
      { gen: 3, who: "Saved Patriot", living: false, born: "1750", died: "1820", state: "NC", cells: [] }] };
  await pg.goto(`${BASE}/tools/lineage-matrix/`); await pg.evaluate((d) => localStorage.setItem("pi.toolB.v1", JSON.stringify(d)), saved);
  const raw0 = await pg.evaluate(() => localStorage.getItem("pi.toolB.v1"));
  await pg.reload();
  const sv = await pg.evaluate(() => ({ raw: localStorage.getItem("pi.toolB.v1"), gens: [...document.querySelectorAll("details.gen-d")].map((d) => `${d.dataset.gen}:${d.open ? "open" : "closed"}`).join(","),
    who: [1, 2, 3].map((g) => document.querySelector(`#who-${g}`)?.value).join("|"), pat: document.querySelector("#pat-name")?.value, begin: document.querySelector("[data-ws-begin-wrap]")?.hidden, body: document.querySelector("[data-ws-body]")?.hidden,
    conflictOpen: document.querySelector('[data-cell="s2"] details.more-details')?.open, conflict: document.querySelector('[data-cell="s2"] input[name=conflict]')?.checked, skip: document.querySelector('[data-cell="s2"] input[data-skip="mode"]')?.checked, cite: document.querySelector('[data-cell="s1"] input[name=citation]')?.value }));
  check("t130 #2d: an older saved worksheet loads exactly as before: storage unchanged, all 3 generations and every entry shown (newest open, flagged record's More details open)", sv.raw === raw0 && sv.gens === "1:closed,2:closed,3:open" && sv.who === "Saved Me|Saved Parent|Saved Patriot" && sv.pat === "Saved Patriot" && sv.begin === true && sv.body === false && sv.conflictOpen === true && sv.conflict === true && sv.skip === true && sv.cite === "My certificate", JSON.stringify({ ...sv, raw: sv.raw === raw0 }));
  // "See a filled-in example" with saved entries asks first; Cancel keeps everything.
  await pg.click("[data-load-example]");
  const raw1 = await pg.evaluate(() => localStorage.getItem("pi.toolB.v1"));
  check("t130 #2a: with saved entries, 'See a filled-in example' first asks \"Loading the example replaces your current entries. Continue?\"; Cancel changes nothing", dialogs[0] === "Loading the example replaces your current entries. Continue?" && raw1 === raw0 && (await pg.inputValue("#who-1")) === "Saved Me", JSON.stringify(dialogs));
  accept = true; await pg.click("[data-load-example]");
  const ex = await pg.evaluate(() => ({ gens: JSON.parse(localStorage.getItem("pi.toolB.v1")).generations.length, pat: document.querySelector("#pat-name")?.value }));
  check("t130 #2a: OK loads the example (5 made-up generations)", dialogs.length === 2 && ex.gens === 5 && /made up/.test(ex.pat), JSON.stringify(ex));
  // A fresh browser: the example loads without a question (nothing to replace), and the two start buttons sit at the top of the tool.
  await pg.evaluate(() => localStorage.clear()); await pg.reload(); const n0 = dialogs.length;
  const top = await pg.evaluate(() => { const t = document.querySelector('[data-tool="lineage-matrix"]'); const kids = [...t.children].map((k) => k.matches("[data-purpose]") ? "purpose" : k.matches(".howto") ? "howto" : k.matches("[data-ws-start]") ? "start" : k.matches("[data-ws-body]") ? "body" : "");
    return { order: kids.filter(Boolean).join(","), b1: t.querySelector("[data-ws-begin]")?.textContent, b2: t.querySelector("[data-load-example]")?.textContent, rec: t.querySelector(".ws-rec")?.textContent, limitsAbove: !!document.querySelector("main") && document.querySelector("main").textContent.indexOf("What it does.") < document.querySelector("main").textContent.indexOf("Start with just the patriot and me") }; });
  check("t130 #2a: at the top of the tool (after the purpose line and 'What it does' box), two buttons: 'Start with just the patriot and me' (Recommended) and 'See a filled-in example'", top.order === "purpose,howto,start,body" && top.b1 === "Start with just the patriot and me" && top.b2 === "See a filled-in example" && top.rec === "Recommended" && top.limitsAbove, JSON.stringify(top));
  await pg.click("[data-load-example]");
  check("t130 #2a: on a fresh browser the example loads without a question", dialogs.length === n0 && (await pg.evaluate(() => JSON.parse(localStorage.getItem("pi.toolB.v1")).generations.length)) === 5);
  // Remove the oldest generation still asks; a single generation (you) can't be removed.
  await pg.evaluate(() => localStorage.clear()); await pg.reload(); await pg.click("[data-ws-begin]"); await pg.click("[data-add-gen]"); accept = false; await pg.click("[data-remove-gen]");
  const keep = await pg.evaluate(() => document.querySelectorAll("details.gen-d").length); accept = true; await pg.click("[data-remove-gen]");
  const after1 = await pg.evaluate(() => document.querySelectorAll("details.gen-d").length); const nD = dialogs.length; await pg.click("[data-remove-gen]");
  check("t130 #2d: 'Remove the oldest generation' still asks first (Cancel keeps it, OK removes it), and generation 1 (you) is never removed", keep === 2 && after1 === 1 && dialogs.length === nD && (await pg.evaluate(() => document.querySelectorAll("details.gen-d").length)) === 1 && dialogs.at(-1) === "Remove this generation and its entries? This can't be undone.", JSON.stringify({ keep, after1 }));
  for (const w of [390, 1280]) { await pg.setViewportSize({ width: w, height: 900 }); await pg.evaluate(() => localStorage.clear()); await pg.reload(); await pg.click("[data-load-example]");
    const o = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth })); await pg.evaluate(() => document.querySelector('[data-group="generations"]').scrollIntoView()); await pg.screenshot({ path: join(SHOTS, `t130-worksheet-${w}.png`) });
    check(`t130 #2 (${w}px): the worksheet with collapsed generations has no horizontal overflow`, o.sw <= o.iw + 1, JSON.stringify(o)); }
  await cx.close(); }
// ---- t130 #4: both printable reports hide the menu, footer and buttons; the to-do list prints in readable dark text ----
{ const cx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const pg = await cx.newPage(); pg.on("dialog", (d) => d.accept());
  await pg.goto(`${BASE}/tools/widow-pension-checker/`); await pg.click("[data-load-example]");
  await pg.goto(`${BASE}/tools/lineage-matrix/`); await pg.click("[data-load-example]");
  const out = {};
  for (const [name, url] of [["widow", "/tools/widow-pension-checker/report/"], ["worksheet", "/tools/lineage-matrix/report/"]]) {
    await pg.goto(BASE + url); await pg.emulateMedia({ media: "print" });
    out[name] = await pg.evaluate(() => { const hidden = (e) => !e.checkVisibility();
      const chrome = [...document.querySelectorAll("header.site, footer.site, nav, main button, main a.button-link")];
      const items = [...document.querySelectorAll("[data-report] .plan-steps > li, [data-report] .plan-sub > li")];
      const fs = items.map((li) => parseFloat(getComputedStyle(li).fontSize)); const col = items.map((li) => getComputedStyle(li).color);
      return { chrome: chrome.length, shown: chrome.filter((e) => !hidden(e)).map((e) => e.tagName + (e.textContent || "").trim().slice(0, 30)), items: items.length, minFont: Math.min(...fs), colors: [...new Set(col)] }; });
    await pg.emulateMedia({ media: "screen" }); }
  const dark = (c) => { const m = c.match(/\d+/g).map(Number); return m[0] < 90 && m[1] < 90 && m[2] < 110; };
  check("t130 #4: both printable reports hide the menu, footer and every button when printed", out.widow.chrome >= 3 && out.widow.shown.length === 0 && out.worksheet.chrome >= 3 && out.worksheet.shown.length === 0, JSON.stringify({ w: out.widow.shown, m: out.worksheet.shown }));
  check("t130 #4: the printed to-do list (What to do next) is at least 12px and in dark ink on both reports", out.widow.items > 0 && out.worksheet.items > 0 && out.widow.minFont >= 12 && out.worksheet.minFont >= 12 && [...out.widow.colors, ...out.worksheet.colors].every(dark), JSON.stringify({ w: [out.widow.items, out.widow.minFont, out.widow.colors], m: [out.worksheet.items, out.worksheet.minFont, out.worksheet.colors] }));
  await cx.close(); }
// ---- t130 #5: real M804 page in the pension-file guide: self-hosted, under 150 KB, alt text, caption naming the NARA file, 3 labels inside the image ----
{ const imgBytes = statSync(join(DIST, "assets/archives/m804-w14734-daniels-brief.jpg")).size;
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    await pg.goto(`${BASE}/guides/read-pension-file/`); await pg.locator("figure.archive-fig").scrollIntoViewIfNeeded(); await pg.waitForFunction(() => document.querySelector("figure.archive-fig img").complete);
    const f = await pg.evaluate(() => { const fig = document.querySelector('figure.archive-fig[data-archive-fig="m804-daniels"]'); const img = fig.querySelector("img"); const ib = img.getBoundingClientRect();
      const marks = [...fig.querySelectorAll(".af-n")].map((m) => { const b = m.getBoundingClientRect(); return b.left >= ib.left - 1 && b.right <= ib.right + 1 && b.top >= ib.top - 1 && b.bottom <= ib.bottom + 1; });
      return { src: img.getAttribute("src"), nat: img.naturalWidth, alt: img.alt, cap: fig.querySelector("figcaption").textContent, keys: [...fig.querySelectorAll(".af-key li")].map((l) => l.textContent), marks, sw: document.documentElement.scrollWidth, iw: innerWidth,
        afterList: !!fig.previousElementSibling && fig.previousElementSibling.tagName === "OL" }; });
    check(`t130 #5 (${w}px): the pension-file guide shows the self-hosted M804 page (under 150 KB) with alt text, 3 numbered labels inside the image, and a caption naming the NARA file and identifier`,
      /^\/assets\/archives\/m804-w14734-daniels-brief\.jpg/.test(f.src) && f.nat === 700 && imgBytes < 150 * 1024 && f.alt.length > 80 && /Dolly Foss/.test(f.alt) && /W\. 14,734, Jacob Daniels, N\.H\./.test(f.cap) && /M804/.test(f.cap) && /National Archives Identifier 54368689/.test(f.cap) && /4156793_00373\.jpg/.test(f.cap)
      && f.keys.length === 3 && /^Names/.test(f.keys[0]) && /^Dates/.test(f.keys[1]) && /^Service/.test(f.keys[2]) && f.marks.length === 3 && f.marks.every(Boolean) && f.sw <= f.iw && f.afterList, JSON.stringify({ imgBytes, ...f, alt: f.alt.length }));
    await cx.close(); } }
const { readdirSync: rd132 } = await import("node:fs");
// ---- t132 #1: guide and tool pages: glossary collapsed under "Terms used on this page" (opens on tap, expanded in print); home glossary open ----
{ const pages = rd132(join(DIST, "guides")).map((g) => `/guides/${g}/`).concat(["/tools/widow-pension-checker/", "/tools/lineage-matrix/"]);
  const bad = pages.filter((p) => { const h = readFileSync(join(DIST, p, "index.html"), "utf8"); const m = h.match(/<details class="defs" data-defs>(<summary>[^<]*<\/summary>)/g) || [];
    return m.length !== 1 || !m[0].includes("<summary>Terms Used On This Page</summary>"); });
  check(`t132 #1: every guide and tool page (${pages.length}) has exactly one closed 'Terms used on this page' glossary`, pages.length >= 12 && bad.length === 0, bad.join(","));
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); const r = {};
    for (const p of ["/guides/read-pension-file/", "/tools/lineage-matrix/"]) { await pg.goto(BASE + p);
      const st = () => pg.evaluate(() => { const d = document.querySelector("details.defs"); return { open: d.open, sum: d.querySelector("summary").textContent, termVis: d.querySelector("li").checkVisibility(), sw: document.documentElement.scrollWidth, iw: innerWidth }; });
      const a = await st(); await pg.locator("details.defs > summary").scrollIntoViewIfNeeded(); await pg.click("details.defs > summary"); const b = await st();
      await pg.click("details.defs > summary"); await pg.emulateMedia({ media: "print" }); const c = await st(); await pg.emulateMedia({ media: "screen" });
      r[p] = { closedByDefault: !a.open && !a.termVis, opensOnTap: b.open && b.termVis, printExpanded: !c.open && c.termVis, sum: a.sum, fits: a.sw <= a.iw && b.sw <= b.iw }; }
    await pg.goto(BASE + "/"); const home = await pg.evaluate(() => { const g = document.querySelector(".glossary"); return { inDetails: !!g.closest("details"), vis: g.querySelector("li").checkVisibility(), noDefs: !document.querySelector("details.defs") }; });
    if (w === 390) { await pg.goto(BASE + "/guides/read-pension-file/"); await pg.click("details.defs > summary"); await pg.locator("details.defs").screenshot({ path: join(SHOTS, `t132-terms-${w}.png`) }); }
    check(`t132 #1 (${w}px): glossary on a guide and a tool page is closed by default, opens on tap, prints expanded; home has no 'Terms Used On This Page' box (its glossary is the t152 expand, tested there)`, Object.values(r).every((x) => x.closedByDefault && x.opensOnTap && x.printExpanded && x.sum === "Terms Used On This Page" && x.fits) && home.inDetails && !home.vis && home.noDefs, JSON.stringify({ r, home }));
    await cx.close(); } }
// ---- t132 #2 / #3: privacy wording; no "collects nothing" anywhere; $100 SAR fee claim gone ----
{ const all = (function walk(d) { return rd132(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".html") ? [join(d, e.name)] : []); })(DIST);
  const text = (p) => readFileSync(join(DIST, p, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "").replace(/&#39;|&apos;|&#x27;|&rsquo;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
  const priv = text("privacy");
  check("t132 #2: privacy page has the owner's exact sentence, keeps the ads line, and the old 'collects nothing' and 'Like any web host' sentences are gone", priv.includes("We don't ask for, collect or store personal information through the website. Cloudflare, which hosts the site, processes the technical information needed to deliver and protect it, and adds three small features: a script that hides email addresses from spam robots, a short error report if a page fails to load, and a visit-counting script that loads from Cloudflare.") && priv.includes("The site uses Cloudflare Web Analytics to count page visits.") && /There are no ads at present\./.test(priv) && !/collects nothing/i.test(priv) && !/Like any web host/.test(priv));
  const hits = all.filter((f) => /collects? nothing|collect nothing|nothing is collected/i.test(readFileSync(f, "utf8")));
  check("t132 #2: no built page says the site 'collects nothing'", hits.length === 0, hits.join(","));
  const ap = text("guides/application-problems"); const claims = JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8")); const ids = JSON.stringify(claims);
  check("t132 #3 / t146 #2: Application Returned's non-refundable line now cites SAR's application guide (re-sourced from the Ohio talk), followed by 'Confirm current fees with your registrar.'; '$100', ohsar-fee and ohsar-nonrefundable are gone (page and manifest)", /SAR's application guide says an applicant's filing fee is not refundable\.\s*\S*\s*Confirm current fees with your registrar\./.test(ap) && !ap.includes("$100") && !all.some((f) => !f.includes("other-lineage-societies") && readFileSync(f, "utf8").includes("$100")) && !ids.includes('"ohsar-fee"') && !ids.includes('"ohsar-nonrefundable"') && ids.includes('"sar-apg-fee-nonrefundable"'), ap.match(/not refundable.{0,80}/)?.[0]); }
// ---- t133: no page-level About row; phone footer 2-column grid, links on one line; desktop footer unchanged; 'About' label; cards replace 'Ready to start?'; smaller phone gap ----
{ const { readdirSync: rd133 } = await import("node:fs");
  const all = (function walk(d) { return rd133(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".html") ? [join(d, e.name)] : []); })(DIST);
  const rel = (f) => f.slice(DIST.length);
  const rows = all.filter((f) => { const h = readFileSync(f, "utf8"); const main = h.slice(h.indexOf("<main"), h.indexOf("</main>")); return /About this site/.test(h) || /<a href="\/about\/">[^<]*<\/a> · <a href="\/ai-disclosure\/">/.test(main); });
  check("t133 #1/#2: no page has the page-level 'About this site · AI disclosure · Privacy' row, and 'About this site' appears nowhere", rows.length === 0, rows.map(rel).join(","));
  const footBad = all.filter((f) => { const h = readFileSync(f, "utf8"); return !/<footer class="site"><div class="wrap"><a href="\/about\/" data-foot-about>About<\/a><a href="\/ai-disclosure\/" data-foot-ai>AI Disclosure<\/a>/.test(h) && !/noindex/.test(h.slice(0, 600)) ? true : false; });
  check("t133 #2: every page's footer starts with 'About' then 'AI disclosure'", footBad.length === 0, footBad.map(rel).join(","));
  const ready = all.filter((f) => /Ready to start\?|start-here|which widow pension laws a marriage fits|get a to-do list fitted to each person/.test(readFileSync(f, "utf8")));
  check("t133 #3: no page has the old 'Ready to start?' box or its 'fits' run-on wording", ready.length === 0, ready.map(rel).join(","));
  const homeCards = readFileSync(join(DIST, "index.html"), "utf8").match(/<section class="start-cards"[^>]*>([\s\S]*?)<\/section>/)[1];
  const cardPages = ["about/index.html", "ai-disclosure/index.html", "contact/index.html", "faq/index.html", "privacy/index.html", "sources/index.html", "walkthroughs/index.html", "404.html"];
  const notSame = cardPages.filter((p) => { const m = readFileSync(join(DIST, p), "utf8").match(/<section class="start-cards start-cards-page"[^>]*>([\s\S]*?)<\/section>/); return !m || m[1] !== homeCards; });
  check(`t133 #3: the ${cardPages.length} pages that had 'Ready to start?' now show the home page's three cards, identical markup and wording`, notSame.length === 0 && (homeCards.match(/data-start-card="/g) || []).length === 3, notSame.join(","));
  const selfLink = cardPages.filter((p) => { const h = readFileSync(join(DIST, p), "utf8"); const m = h.match(/<link rel="canonical" href="https:\/\/patriotinlays\.com([^"]*)"/); return m && /href="(\/tools\/lineage-matrix\/|\/tools\/widow-pension-checker\/|\/guides\/lineage-proof-roadmap\/)"/.test(h) && ["/tools/lineage-matrix/", "/tools/widow-pension-checker/", "/guides/lineage-proof-roadmap/"].includes(m[1]); });
  check("t133 #3: no card page links to itself", selfLink.length === 0, selfLink.join(","));
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); const out = {};
    for (const p of ["/about/", "/privacy/", "/guides/read-pension-file/", "/tools/lineage-matrix/", "/"]) { await pg.goto(BASE + p);
      out[p] = await pg.evaluate(() => { const f = document.querySelector("footer.site"); const links = [...f.querySelectorAll("a")]; const rects = links.map((a) => a.getBoundingClientRect());
        const lineH = parseFloat(getComputedStyle(links[0]).lineHeight) || 20; const oneLine = links.every((a) => { const c = getComputedStyle(a); return a.getClientRects().length === 1 && a.getBoundingClientRect().height - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom) < lineH * 1.6; });
        const xs = [...new Set(rects.map((r) => Math.round(r.left)))]; const m = document.querySelector("main"); let last = m;
        while (last.lastElementChild) { let c = last.lastElementChild; while (c && c.getBoundingClientRect().height === 0) c = c.previousElementSibling; if (!c) break; last = c; }
        const cards = document.querySelectorAll(".start-card"); const cr = [...cards].map((c) => c.getBoundingClientRect());
        const ws = getComputedStyle(f.querySelector(".wrap")); const ls = getComputedStyle(links[0]);
        return { cols: ws.display === "grid" ? ws.gridTemplateColumns.split(" ").length : 0, display: ws.display, wrap: ws.flexWrap, justify: ws.justifyContent, gapCss: ws.rowGap + " " + ws.columnGap, font: ls.fontSize, minH: Math.min(...rects.map((r) => r.height)),
          dpFont: getComputedStyle(f).fontSize, pFont: getComputedStyle(f.querySelector("p")).fontSize, xs: xs.length, oneLine, n: links.length, labels: links.map((a) => a.textContent),
          gap: Math.round(f.getBoundingClientRect().top - last.getBoundingClientRect().bottom), sw: document.documentElement.scrollWidth, iw: innerWidth, nav: getComputedStyle(f.querySelector("a")).marginRight,
          cards: cards.length, stacked: cr.length === 3 && cr[1].top > cr[0].bottom - 1, sideBySide: cr.length === 3 && Math.abs(cr[0].top - cr[2].top) < 2 }; }); }
    const vals = Object.values(out);
    if (w === 390) { await pg.goto(BASE + "/about/"); await pg.evaluate(() => scrollTo(0, document.body.scrollHeight)); await pg.screenshot({ path: join(SHOTS, `t133-about-bottom-${w}.png`) });
      check("t134 (390px): phone footer is a cluster (flex, wrap, centered, gap 4px 20px), links 15px and at least 32px tall, each on one line, labelled 'About' and 'Sources', no grid, no sideways scroll", vals.every((v) => v.cols === 0 && v.display === "flex" && v.wrap === "wrap" && v.justify === "center" && v.gapCss === "4px 20px" && v.font === "15px" && v.minH >= 32 && v.oneLine && v.n === 7 && v.labels[0] === "About" && v.labels.includes("Sources") && !v.labels.includes("Sources & Methodology") && v.sw <= v.iw), JSON.stringify(out["/about/"]));
      check("t133 #4 (390px): the empty space between the last content and the footer is at most 48px (was 77-126px)", vals.every((v) => v.gap <= 48), JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.gap]))));
      check("t133 #3 (390px): the three cards are stacked on the inner pages", ["/about/", "/privacy/"].every((p) => out[p].cards === 3 && out[p].stacked), JSON.stringify(out["/about/"])); }
    else { await pg.goto(BASE + "/about/"); await pg.evaluate(() => scrollTo(0, document.body.scrollHeight)); await pg.screenshot({ path: join(SHOTS, `t133-about-bottom-${w}.png`) });
      check("t133 #2 / t134 (1280px): desktop footer (Round 5: centered row, 20px apart): 14px, all 7 on one row, 'About' first, footer label now 'Sources', disclaimer 14px", vals.every((v) => v.cols === 0 && v.display === "flex" && v.justify === "center" && v.gapCss === "4px 20px" && v.font === "14px" && v.nav === "0px" && v.n === 7 && v.labels[0] === "About" && v.labels.includes("Sources") && v.oneLine && v.pFont === "14px"), JSON.stringify(out["/about/"]));
      check("t133 #3 (1280px): the three cards sit side by side on the inner pages", ["/about/", "/privacy/"].every((p) => out[p].cards === 3 && out[p].sideBySide), JSON.stringify(out["/about/"])); }
    await cx.close(); } }
// ---- t138: About page "Why 'Patriot, In Lay Terms'?" section, the owner's exact words, right after the opening description ----
for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); await pg.goto(BASE + "/about/");
  const a = await pg.evaluate(() => { const h = [...document.querySelectorAll("main h2")].find((x) => x.textContent.startsWith("Why")); const h1 = document.querySelector("main h1");
    const intro = h1.nextElementSibling; return { h: h && h.textContent, tag: h && h.tagName, sameStyle: h && getComputedStyle(h).fontSize === getComputedStyle([...document.querySelectorAll("main h2")].find((x) => x.textContent === "What You Can Do Here")).fontSize,
      p: h && h.nextElementSibling.textContent, afterIntro: !!h && intro.tagName === "P" && /^Patriot In Lay Terms \(patriotinlays\.com\) helps people prove/.test(intro.textContent) && intro.nextElementSibling === h,
      next: h && h.nextElementSibling.nextElementSibling.textContent, sw: document.documentElement.scrollWidth, iw: innerWidth }; });
  await pg.locator("#why-patriot-in-lay-terms").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(SHOTS, `t138-about-${w}.png`) });
  check(`t138 (${w}px): About has "Why 'Patriot, In Lay Terms'?" (h2, same style as the other About headings) right after the opening description, with the owner's paragraph word for word, followed by "What you can do here"`, a.h === "Why 'Patriot, In Lay Terms'?" && a.tag === "H2" && a.sameStyle && a.afterIntro && a.next === "What You Can Do Here"
    && a.p === "An inlay is a piece of wood set so deep into another that it becomes part of the grain. The patriots of the Revolution did something like that with the idea of a free country, and it's still part of the grain today. This site's job is smaller: it explains, in lay terms, how to trace your own family line back to one of them. Inlays, and lay terms: that's the name." && a.sw <= a.iw, JSON.stringify(a));
  await cx.close(); }
// ---- t146: In Short boxes, Title Case headings, housekeeping re-checks, release screenshots (390px and 1280px) ----
{ const { readdirSync: rd146 } = await import("node:fs"); const { titleCase: tc146 } = await import("../scripts/lib/title-case.mjs");
  const REL = join(ROOT, "qa/release-logs/t146"); mkdirSync(REL, { recursive: true });
  const walk146 = (d) => rd146(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk146(join(d, e.name)) : e.name.endsWith(".html") ? [join(d, e.name)] : []);
  const files = walk146(DIST); const rel = (f) => f.slice(DIST.length);
  const txt146 = (s) => s.replace(/<[^>]+>/g, "").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();
  const GUIDES = ["lineage-proof-roadmap", "substitute-evidence", "read-pension-file", "records-by-state", "bounty-land-warrants", "census-bridge", "patriotic-service", "same-name", "patriot-or-loyalist", "application-problems", "hire-a-pro", "other-lineage-societies", "brick-walls"];
  // #3: one "In Short" box on each guide, under the title and before the glossary, three labelled lines, a working Then-link.
  const isBad = []; const linkBad = []; const boxes = {};
  for (const g of GUIDES) { const h = readFileSync(join(DIST, "guides", g, "index.html"), "utf8");
    const box = (h.match(/<aside class="in-short"[\s\S]*?<\/aside>/g) || []); const b = box[0] || "";
    const lines = [...b.matchAll(/<li data-in-short-line="([a-z]+)"><strong>([^<]+)<\/strong>([\s\S]*?)<\/li>/g)].map((m) => ({ k: m[1], label: m[2], text: txt146(m[3]) }));
    const ok = box.length === 1 && /<h2 class="in-short-h" id="in-short-h">In Short<\/h2>/.test(b) && h.indexOf(b) === h.indexOf("</h1>") + 5 && (h.indexOf('<details class="defs"') === h.indexOf(b) + b.length || h.slice(h.indexOf(b) + b.length, h.indexOf('<details class="defs"')) === '<div data-nosnippet>')
      && lines.map((l) => l.label).join("|") === "This guide helps you:|Start by:|Then:" && lines.every((l) => l.text.split(/\s+/).length <= 22);
    if (!ok) isBad.push(g); boxes[g] = lines.map((l) => `${l.label} ${l.text}`);
    const thenA = [...(b.match(/data-in-short-line="then">[\s\S]*?<\/li>/) || [""])[0].matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    if (!thenA.length) linkBad.push(`${g}: no link`);
    for (const u of thenA) { const [path, hash] = u.split("#"); const f = join(DIST, path, "index.html");
      if (!/^\/(tools|guides)\//.test(path) || !existsSync(f)) linkBad.push(`${g}: ${u}`); else if (hash && !readFileSync(f, "utf8").includes(`id="${hash}"`)) linkBad.push(`${g}: ${u} (no #${hash})`); } }
  writeFileSync(join(REL, "in-short-boxes.json"), JSON.stringify(boxes, null, 2));
  check("t146 #3: all 13 guides have one 'In Short' box right under the title and right before the glossary, with 'This guide helps you / Start by / Then' lines of about 20 words or fewer", isBad.length === 0, isBad.join(","));
  check("t146 #3: every In Short 'Then' line links to a tool or guide page that exists (and its #anchor, if any)", linkBad.length === 0, linkBad.join(" | "));
  // #4: Title Case for every heading in the built pages, page titles, the menu and the named section links.
  const tcBad = [];
  for (const f of files) { const h = readFileSync(f, "utf8");
    for (const m of h.matchAll(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/g)) { const t = txt146(m[2]); if (t !== tc146(t)) tcBad.push(`${rel(f)}: ${t}`); }
    const title = txt146((h.match(/<title>([\s\S]*?)<\/title>/) || ["", ""])[1]).replace(/ \| Patriot In Lay Terms$/, ""); if (title !== tc146(title)) tcBad.push(`${rel(f)} <title>: ${title}`);
    const h1 = txt146((h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/) || ["", ""])[1]);
    if (!/^\/index\.html$/.test(rel(f)) && title !== h1) tcBad.push(`${rel(f)}: <title> "${title}" != h1 "${h1}"`); }
  const home = readFileSync(join(DIST, "index.html"), "utf8");
  const nav = [...home.match(/<nav class="top"[\s\S]*?<\/nav>/)[0].matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]);
  const foot = [...home.match(/<footer class="site">[\s\S]*?<\/footer>/)[0].matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
  check("t146 #4: every heading on every page (h1–h6), every page <title> (matching its h1) and the menu labels are in Title Case", tcBad.length === 0 && nav.join("|") === "Start Here|Widow Pension Check|Worksheet|Guides|FAQ|About" && foot.every((x) => x === tc146(x)), [...tcBad.slice(0, 6), nav.join("|"), foot.join("|")].join(" || "));
  check("t146 #4: named titles: 'Words You'll See Here', 'Terms Used On This Page', 'The Guides', 'Questions, Answered Simply', home card titles, 'In Short'", /<details class="home-more" data-home-glossary id="glossary"><summary>Words You(?:'|&#39;)ll See Here<\/summary>/.test(home) && /<h2 id="guides">The Guides<\/h2>/.test(home) && home.includes('<a href="/faq/">Questions, Answered Simply</a>')
    && ["Build Your To-Do List", "Check A Widow(?:'|&#39;)s Pension", "Read The Full Plan"].every((t) => new RegExp(`<h2 class="start-card-h">${t}</h2>`).test(home)) && readFileSync(join(DIST, "guides/same-name/index.html"), "utf8").includes("<summary>Terms Used On This Page</summary>"));
  check("t146 #4 / t163 #4: named section link is 'See How The Tools Work'; buttons, body and the site name keep their case", home.includes(">Open the Lineage Evidence Matrix</a>") && home.includes(">Open the Roadmap guide</a>") && home.includes(">See How The Tools Work</a>") && /Why (?:'|&#39;)Patriot, In Lay Terms(?:'|&#39;)\?/.test(readFileSync(join(DIST, "about/index.html"), "utf8")));
  // #1 housekeeping, re-checked: no page-level About/AI/Privacy row; home cards on every inner page instead of "Ready to start?".
  const rowBad = files.filter((f) => { const h = readFileSync(f, "utf8"); const main = h.slice(h.indexOf("<main"), h.indexOf("</main>")); return /About this site/.test(h) || /<a href="\/about\/">[^<]*<\/a>\s*·\s*<a href="\/ai-disclosure\/">/.test(main) || /<a href="\/ai-disclosure\/">[^<]*<\/a>\s*·\s*<a href="\/privacy\/">/.test(main); });
  check("t146 #1a: no page has a page-level 'About · AI disclosure · Privacy' row", rowBad.length === 0, rowBad.map(rel).join(","));
  const cardsHome = home.match(/<section class="start-cards"[\s\S]*?<\/section>/)[0];
  const inner = ["about", "faq", "privacy", "contact", "ai-disclosure", "walkthroughs"].map((p) => [p, readFileSync(join(DIST, p, "index.html"), "utf8")]);
  const cardBad = inner.filter(([, h]) => { const c = (h.match(/<section class="start-cards start-cards-page"[\s\S]*?<\/section>/) || [""])[0]; return c.replace(' start-cards-page', "") !== cardsHome; }).map(([p]) => p);
  const readyBad = files.filter((f) => /Ready to (get )?start/i.test(readFileSync(f, "utf8").replace(/<!--[\s\S]*?-->/g, ""))).map(rel);
  check("t146 #1c: the inner pages show the home page's three cards (same titles, wording and buttons) and no 'Ready to start?' box remains", cardBad.length === 0 && readyBad.length === 0, [...cardBad, ...readyBad].join(","));
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    // Footer: no link wraps onto two lines; nothing scrolls sideways.
    const footRes = {};
    for (const p of ["/", "/about/", "/guides/application-problems/", "/tools/lineage-matrix/"]) { await pg.goto(BASE + p);
      footRes[p] = await pg.evaluate(() => { const as = [...document.querySelectorAll("footer.site a")];
        return { wrapped: as.filter((a) => { const r = document.createRange(); r.selectNodeContents(a); return [...r.getClientRects()].filter((x) => x.width > 0).length > 1; }).map((a) => a.textContent), n: as.length, sw: document.documentElement.scrollWidth, iw: innerWidth }; }); }
    check(`t146 #1b (${w}px): footer links never break across lines (7 links, no sideways scroll)`, Object.values(footRes).every((r) => r.wrapped.length === 0 && r.n === 7 && r.sw <= r.iw), JSON.stringify(footRes));
    // In Short box: visible under the title, before the closed glossary, inside the page width; the Then-link works.
    await pg.goto(BASE + "/guides/read-pension-file/");
    const isv = await pg.evaluate(() => { const b = document.querySelector("[data-in-short]"); const h1 = document.querySelector("main h1"); const d = document.querySelector("details.defs"); const r = b.getBoundingClientRect();
      return { vis: b.checkVisibility(), below: r.top >= h1.getBoundingClientRect().bottom, beforeDefs: d.getBoundingClientRect().top >= r.bottom, fits: r.right <= innerWidth && r.left >= 0, sw: document.documentElement.scrollWidth, iw: innerWidth, title: b.querySelector("h2").textContent }; });
    check(`t146 #3 (${w}px): the In Short box shows under the guide title and above the glossary, inside the page width`, isv.vis && isv.below && isv.beforeDefs && isv.fits && isv.sw <= isv.iw && isv.title === "In Short", JSON.stringify(isv));
    await pg.screenshot({ path: join(REL, `guide-read-pension-file-top-${w}.png`) });
    await pg.click('[data-in-short-line="then"] a'); await pg.waitForURL("**/tools/widow-pension-checker/");
    check(`t146 #3 (${w}px): clicking the In Short 'Then' link opens the matching tool`, /\/tools\/widow-pension-checker\/$/.test(pg.url()));
    await pg.goto(BASE + "/"); await pg.screenshot({ path: join(REL, `home-top-${w}.png`) }); await pg.screenshot({ path: join(REL, `home-full-${w}.png`), fullPage: true });
    await pg.goto(BASE + "/guides/application-problems/"); await pg.screenshot({ path: join(REL, `application-returned-top-${w}.png`) });
    await pg.locator("#problem-cause-and-fix").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL, `application-returned-table-${w}.png`) });
    await pg.evaluate(() => scrollTo(0, document.body.scrollHeight)); await pg.screenshot({ path: join(REL, `footer-application-returned-${w}.png`) });
    await pg.goto(BASE + "/about/"); await pg.evaluate(() => scrollTo(0, document.body.scrollHeight)); await pg.screenshot({ path: join(REL, `footer-about-${w}.png`) });
    await cx.close(); } }
// ---- t147: SAR policy re-sourcing, patriot-generation split, the owner's caveat, two In Short edits (390px and 1280px) ----
{ const H7 = (p) => readFileSync(join(DIST, p, "index.html"), "utf8").replace(/&#39;|&apos;/g, "'");
  const lp7 = JSON.parse(readFileSync(join(ROOT, "manifest/source-last-passed.json"), "utf8")).sources; const ld7 = (t) => chicagoLongDate(t);
  const GCP = "https://www.sar.org/app/uploads/2026-Oct-03-Genealogy-Policies-Manual.pdf", APG = "https://www.sar.org/app/uploads/APG-07-June-2026.pdf";
  const ap = H7("guides/application-problems"); const apT = ap.replace(/<[^>]+>/g, "");
  const want = [["sar-gcp-replace-once", GCP, "SAR's genealogy policies say an applicant may replace a pended application with another patriot ancestor one time without paying an additional fee."],
    ["sar-gcp-replacements-all-once", GCP, "SAR's genealogy policies say replacements were reduced to once for all applications."],
    ["sar-gcp-pended-two-years", GCP, "SAR's genealogy policies say pended applications stay on file for two years from the date they were pended, then expire and are no longer considered."],
    ["sar-apg-patriot-residence", APG, "SAR's application guide says the patriot's residence during the Revolution must agree with the service being claimed."],
    ["sar-apg-patriot-age", APG, "SAR's application guide says that if the patriot's birth date can't be found, you cite a proven fact showing the patriot was living at the time of the service and of age for it"]];
  const miss = want.filter(([id, u, t]) => !lp7[u] || !ap.includes(id === "sar-gcp-replace-once" ? `As of <span data-asof="${id}">${ld7(lp7[u])}</span>, ${t}` : t));
  check("t147 #1/#2: Application Returned states the current SAR policy points (one replacement, replacements reduced to once, two-year expiry) and the two patriot-generation sentences, with each source dated at its first mention", miss.length === 0 && ap.includes(`href="${GCP}"`), miss.map((m) => m[0]).join(","));
  check("t147 #1/#2: the outdated Ohio replacement, supplemental-once, three-year and patriot-generation lines are gone from Application Returned", !/two chances to resolve|supplemental may be replaced only once|pended for three years|patriot's generation should prove/.test(apT));
  check("t147 #3 / t148 #1: the Supplementals caveat is the owner's t148 sentence word for word (the t147 one is gone)", apT.includes("These points come from SAR's national application checklist, Genealogy Committee Policies and Application Preparation Guide.") && !apT.includes("Except where marked as SAR's application guide"));
  const ps = H7("guides/patriotic-service"), sn = H7("guides/same-name");
  check("t147 #4: Patriotic Service's In Short 'Then' line reads the owner's text and links the Same Name guide", /<li data-in-short-line="then"><strong>Then:<\/strong> read <a href="\/guides\/same-name\/">Same Name, Different Man<\/a> to make sure each record is your patriot's\.<\/li>/.test(ps));
  check("t147 #5: Same Name's In Short says 'is your patriot's, not someone else's.'", /data-in-short-line="helps"><strong>This guide helps you:<\/strong> prove that a service record with your ancestor's name is your patriot's, not someone else's\.<\/li>/.test(sn) && !/another man's/.test(sn.slice(sn.indexOf("data-in-short"), sn.indexOf("</aside>", sn.indexOf("data-in-short")))));
  const { mkdirSync: mk7 } = await import("node:fs"); const REL7 = join(ROOT, "qa/release-logs/t147"); mk7(REL7, { recursive: true });
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    const r = {};
    for (const p of ["/guides/application-problems/", "/guides/patriotic-service/", "/guides/same-name/"]) { await pg.goto(BASE + p);
      r[p] = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, box: document.querySelector("[data-in-short]").getBoundingClientRect().right <= innerWidth })); }
    check(`t147 (${w}px): the changed pages fit the screen (no sideways scroll; In Short box inside the page)`, Object.values(r).every((x) => x.sw <= x.iw && x.box), JSON.stringify(r));
    await pg.goto(BASE + "/guides/application-problems/"); await pg.locator("#supplementals-and-replacements-sar").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL7, `application-returned-supplementals-${w}.png`) });
    await pg.locator("#problem-cause-and-fix").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL7, `application-returned-table-${w}.png`) });
    await pg.goto(BASE + "/guides/patriotic-service/"); await pg.screenshot({ path: join(REL7, `patriotic-service-in-short-${w}.png`) });
    await pg.click('[data-in-short-line="then"] a'); await pg.waitForURL("**/guides/same-name/");
    check(`t147 #4 (${w}px): the Patriotic Service 'Then' link opens Same Name, Different Man`, /\/guides\/same-name\/$/.test(pg.url()));
    await pg.screenshot({ path: join(REL7, `same-name-in-short-${w}.png`) });
    await cx.close(); } }
// ---- t148: Ohio caveat above the problem table and the pre-submission checklist; Same Name uses the two APG sentences (390px and 1280px) ----
{ const H8 = (p) => readFileSync(join(DIST, p, "index.html"), "utf8").replace(/&#39;|&apos;/g, "'");
  const OH8 = "Points attributed to the 2023 Ohio Society SAR presentation come from that talk, not SAR's national rules. Confirm current requirements with your registrar.";
  const ap = H8("guides/application-problems");
  const at = (id) => ap.indexOf(`<h2 id="${id}">`); const tbl = ap.indexOf("<table", at("problem-cause-and-fix")); const ol = ap.indexOf("<ol", at("pre-submission-checklist"));
  const between = (a, b) => ap.slice(a, b).replace(/<\/h2>/, "").trim();
  check("t148 #2: the owner's Ohio caveat appears exactly twice on Application Returned (two caveats: the table and the checklist are not next to each other) and nowhere else on the site", ap.split(OH8).length - 1 === 2 && ["guides/same-name", "faq", "guides/substitute-evidence"].every((p) => !H8(p).includes(OH8)));
  check("t148 #2: the pre-submission checklist starts right after the Ohio caveat", ap.slice(ap.indexOf("</h2>", at("pre-submission-checklist")) + 5, ol).replace(/\s+/g, " ").trim() === `<p>${OH8}</p>`);
  check("t148 #2: the problem table starts right after the Ohio caveat", ap.slice(ap.indexOf("</h2>", at("problem-cause-and-fix")) + 5, tbl).replace(/<div class="table-wrap[^>]*>/, "").replace(/\s+/g, " ").trim() === `<p>${OH8}</p>`, ap.slice(ap.indexOf("</h2>", at("problem-cause-and-fix")) + 5, tbl).slice(0, 300));
  check("t148 #1: the Supplementals section has the owner's caveat and no Ohio point", (() => { const sec = ap.slice(at("supplementals-and-replacements-sar"), at("pre-submission-checklist")); return sec.includes("<p>These points come from SAR's national application checklist, Genealogy Committee Policies and Application Preparation Guide.</p>") && !/Ohio/.test(sec); })());
  const sn = H8("guides/same-name"); const snT = sn.replace(/<[^>]+>/g, "");
  const two = ["SAR's application guide says the patriot's residence during the Revolution must agree with the service being claimed.", "SAR's application guide says that if the patriot's birth date can't be found, you cite a proven fact showing the patriot was living at the time of the service and of age for it"];
  check("t148 #3 (t149: split across two rows): Same Name's 'Right age' row has the same two APG sentences as Application Returned (same claims; the source is dated at its first mention), and the Ohio patriot-generation line is gone from the site",
    two.every((t) => snT.includes(t) && ap.replace(/<[^>]+>/g, "").includes(t)) && /data-asof="sar-apg-patriot-residence"/.test(sn) && !/data-asof="sar-apg-patriot-age"/.test(sn) && !/patriot's generation should/.test(snT) && !JSON.stringify(JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8"))).includes('"ohsar-patriot-gen"'));
  const { mkdirSync: mk8 } = await import("node:fs"); const REL8 = join(ROOT, "qa/release-logs/t148"); mk8(REL8, { recursive: true });
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); const r = {};
    await pg.goto(BASE + "/guides/application-problems/"); r.ap = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    await pg.locator("#problem-cause-and-fix").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL8, `application-returned-table-caveat-${w}.png`) });
    await pg.locator("#supplementals-and-replacements-sar").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL8, `application-returned-supplementals-${w}.png`) });
    await pg.locator("#pre-submission-checklist").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL8, `application-returned-checklist-caveat-${w}.png`) });
    await pg.goto(BASE + "/guides/same-name/"); r.sn = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    await pg.locator("text=Right age").first().scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL8, `same-name-right-age-${w}.png`) });
    check(`t148 (${w}px): Application Returned and Same Name fit the screen (no sideways scroll)`, Object.values(r).every((x) => x.sw <= x.iw), JSON.stringify(r));
    await cx.close(); } }
// ---- t149: Same Name: the SAR residency sentence sits in "Residence vs. Service" (after DAR's point); "Right Age" keeps only the alive-and-of-age sentence ----
{ const sn = readFileSync(join(DIST, "guides/same-name/index.html"), "utf8").replace(/&#39;|&apos;/g, "'");
  const row = (label) => { const rows = [...sn.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1]); const r = rows.find((x) => new RegExp(`^\\s*<td>${label}</td>`).test(x)); return r ? r.replace(/<[^>]+>/g, "").replace(/\[\d+\]/g, "") : ""; };
  const res = row("Residence vs\\. Service|Residence vs\\. service"), age = row("Right Age|Right age");
  const RES = "SAR's application guide says the patriot's residence during the Revolution must agree with the service being claimed.";
  const AGE = "SAR's application guide says that if the patriot's birth date can't be found, you cite a proven fact showing the patriot was living at the time of the service and of age for it";
  check("t149: Same Name's 'Residence vs. Service' row keeps DAR's point and then has the SAR residency sentence ('As of' its date); 'Right Age' has only the alive-and-of-age sentence",
    /A residence and service location that do not match is a standard DAR review trigger/.test(res) && res.indexOf("DAR review trigger") < res.indexOf(RES) && /As of [A-Z][a-z]+ \d{1,2}, \d{4}, SAR's application guide says the patriot's residence/.test(res)
    && age.includes(AGE) && !age.includes(RES) && sn.split('data-asof="sar-apg-patriot-residence"').length === 2, JSON.stringify({ res: res.slice(0, 300), age: age.slice(0, 300) }));
  const { mkdirSync: mk9 } = await import("node:fs"); const REL9 = join(ROOT, "qa/release-logs/t149"); mk9(REL9, { recursive: true });
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); await pg.goto(BASE + "/guides/same-name/");
    const r = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    await pg.locator("#the-disambiguation-checklist").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL9, `same-name-checklist-${w}.png`) });
    check(`t149 (${w}px): Same Name fits the screen (no sideways scroll)`, r.sw <= r.iw, JSON.stringify(r)); await cx.close(); } }
// ---- t150: home page's longer explanation in a native <details> ("Why This Site Exists"), closed by default ----
{ const hm = readFileSync(join(DIST, "index.html"), "utf8"); const md10 = readFileSync(join(ROOT, "src/partials/home.md"), "utf8");
  const ids = [...md10.matchAll(/\[\[claim:([a-z0-9-]+)\]\]/g)].map((m) => m[1]);
  const det = (hm.match(/<details class="home-more" data-home-more>[\s\S]*?<\/details>/g) || []);
  const supCount = (h) => (h.match(/<a href="#src-\d+" title="/g) || []).length; // Round 5: neighboring markers share one <sup>, so count the links
  const mission = hm.slice(hm.indexOf("data-mission"), hm.indexOf("</section>", hm.indexOf("data-mission")));
  check("t150: the home page has one 'Why This Site Exists' expand (native details, no 'open' attribute) holding the four longer paragraphs; purpose paragraph, 'It's free' line and AI line stay outside it",
    det.length === 1 && /^<details class="home-more" data-home-more><summary>Why This Site Exists<\/summary>/.test(det[0]) && (det[0].match(/<p>/g) || []).length === 4
    && /<p>Somewhere in your family/.test(det[0]) && /That can be harder than it sounds/.test(det[0]) && /explains the process in everyday language/.test(det[0]) && /What this site does is explain/.test(det[0])
    && !/This site helps you organize/.test(det[0]) && /<p>This site helps you organize/.test(mission.slice(0, mission.indexOf("<details"))) && /It(?:'|&#39;)s free, there(?:'|&#39;)s nothing to sign up for/.test(mission.slice(mission.indexOf("</details>"))) && /data-ai-line>Written with AI assistance and reviewed by the site(?:'|&#39;)s owner\. Each fact is tied to a quoted, published source, and software checks that the quote is still there\./.test(mission.slice(mission.indexOf("</details>"))));
  // Adjacent markers from the same source render as one citation, so the expected count collapses those runs.
  const srcOf = new Map(JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8")).claims.map((c) => [c.claim_id, c.source_url]));
  const want10 = [...md10.matchAll(/(?:\[\[claim:[a-z0-9-]+\]\]\s*)+/g)].reduce((n, m) => n + [...m[0].matchAll(/\[\[claim:([a-z0-9-]+)\]\]/g)].map((x) => srcOf.get(x[1])).filter((u, i, a) => i === 0 || u !== a[i - 1]).length, 0);
  const titles10 = [...mission.matchAll(/<a href="#src-\d+" title="([^"]+)">/g)].map((m) => m[1]);
  check(`t150: every home-page claim marker in home.md (${ids.length} markers, ${want10} citations) still renders as a citation in the home text (${supCount(mission)}; ${supCount(det[0] || "")} inside the expand), every marker's claim is in the manifest`, ids.length >= 8 && ids.every((id) => srcOf.has(id)) && supCount(mission) === want10 && titles10.length === want10, JSON.stringify({ ids: ids.length, want10, sups: supCount(mission) }));
  const REL10 = join(ROOT, "qa/release-logs/t150"); mkdirSync(REL10, { recursive: true });
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); await pg.goto(BASE + "/");
    const closed = await pg.evaluate(() => { const d = document.querySelector("details[data-home-more]"); const p = d.querySelector("p"); const s = d.querySelector("summary");
      return { open: d.open, pHidden: !p.checkVisibility(), sumVis: s.checkVisibility(), cards: [...document.querySelectorAll("main [data-start-card]")].filter((c) => c.checkVisibility()).length, hero: document.querySelector("[data-subtitle]").checkVisibility() && document.querySelector("[data-independent]").checkVisibility() && document.querySelector("[data-home-intro]").checkVisibility(),
        purpose: [...document.querySelectorAll("[data-mission] > p")][0].textContent.startsWith("This site helps you organize") && [...document.querySelectorAll("[data-mission] > p")][0].checkVisibility(), ai: document.querySelector("[data-ai-line]").checkVisibility(), sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    check(`t150 (${w}px): closed by default: the summary shows, the long paragraphs are hidden; hero, independent line, intro, 3 cards, purpose paragraph and AI line stay visible; no sideways scroll`, !closed.open && closed.pHidden && closed.sumVis && closed.cards === 3 && closed.hero && closed.purpose && closed.ai && closed.sw <= closed.iw, JSON.stringify(closed));
    await pg.screenshot({ path: join(REL10, `home-top-closed-${w}.png`) });
    await pg.locator("details[data-home-more] > summary").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL10, `home-expand-closed-${w}.png`) });
    // Keyboard: Tab reaches the summary, it has a visible focus style, and Enter opens it.
    await pg.evaluate(() => document.querySelector("[data-see-how] a").focus()); let tabs = 0, onSum = false;
    while (tabs < 15 && !onSum) { await pg.keyboard.press("Tab"); tabs++; onSum = await pg.evaluate(() => document.activeElement?.matches("details[data-home-more] > summary")); }
    const focusStyle = await pg.evaluate(() => { const s = document.activeElement; const cs = getComputedStyle(s); return { ow: cs.outlineWidth, os: cs.outlineStyle, marker: getComputedStyle(s).display === "list-item" }; });
    await pg.keyboard.press("Enter");
    const opened = await pg.evaluate(() => { const d = document.querySelector("details[data-home-more]"); const ps = [...d.querySelectorAll("p")]; return { open: d.open, allVis: ps.every((p) => p.checkVisibility()), n: ps.length, sups: d.querySelectorAll("sup a[href^='#src-']").length, text: d.textContent }; });
    check(`t150 (${w}px): keyboard: Tab reaches the summary, it shows a focus outline and a disclosure marker, and Enter opens it; all four paragraphs and their citations are then visible`, onSum && focusStyle.os !== "none" && parseFloat(focusStyle.ow) >= 2 && focusStyle.marker && opened.open && opened.allVis && opened.n === 4 && opened.sups >= 6
      && opened.text.includes("SAR's local sponsor can guide you through the application.") && opened.text.includes("The Widow Pension Law Checker shows which federal widow pension laws"), JSON.stringify({ onSum, focusStyle, ...opened, text: undefined }));
    await pg.locator("details[data-home-more] > summary").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL10, `home-expand-open-${w}.png`) }); await pg.screenshot({ path: join(REL10, `home-full-open-${w}.png`), fullPage: true });
    // One click from a fresh load also opens it.
    await pg.goto(BASE + "/"); await pg.click("details[data-home-more] > summary");
    check(`t150 (${w}px): one click on 'Why This Site Exists' opens the full explanation`, await pg.evaluate(() => document.querySelector("details[data-home-more]").open && document.querySelector("details[data-home-more] p").checkVisibility()));
    // Print shows the explanation even when closed.
    await pg.goto(BASE + "/"); await pg.emulateMedia({ media: "print" });
    check(`t150 (${w}px): print shows the explanation even when the expand is closed`, await pg.evaluate(() => { const d = document.querySelector("details[data-home-more]"); return !d.open && d.querySelector("p").getBoundingClientRect().height > 0; }));
    await pg.emulateMedia({ media: "screen" }); await cx.close(); } }
// ---- t152: home glossary expand; Lineage Evidence Matrix start note; wrap 44rem and body line-height 1.7 ----
{ const hm = readFileSync(join(DIST, "index.html"), "utf8");
  const gloss = (hm.match(/<details class="home-more" data-home-glossary id="glossary">[\s\S]*?<\/details>/) || [""])[0];
  const terms = ["Patriot:", "DAR:", "SAR:", "NSCDA:", "Lineage society:", "Bounty land:", "Stat.:"];
  check("t152 #1: the home glossary is one native 'Words You'll See Here' expand (closed, id=glossary for in-page links), with every term and its citations unchanged",
    /^<details class="home-more" data-home-glossary id="glossary"><summary>Words You'll See Here<\/summary>/.test(gloss.replace(/&#39;/g, "'")) && !/\sopen[\s>]/.test(gloss.slice(0, 80))
    && terms.every((t) => gloss.includes(`<strong>${t}</strong>`)) && (gloss.match(/<sup><a href="#src-/g) || []).length >= 10 && !/<h2[\s>]/.test(gloss));
  const mx = readFileSync(join(DIST, "tools/lineage-matrix/index.html"), "utf8");
  const wd = readFileSync(join(DIST, "tools/widow-pension-checker/index.html"), "utf8");
  const NOTE = "You can skip any field for now and come back later. Rough dates and states are enough to start.";
  const notePos = mx.indexOf('data-form-note'); const formPos = mx.indexOf('data-ws-start'); const h2Pos = mx.indexOf('id="tb-h"');
  check("t152 #2: the Lineage Evidence Matrix page has the owner's start note verbatim, visible near the start of the form (after the heading, before the start buttons); the widow checker is unchanged",
    mx.includes(`<p class="form-note" data-form-note>${NOTE}</p>`) && notePos > h2Pos && notePos < formPos && !wd.includes("data-form-note") && !wd.includes(NOTE));
  const css = readFileSync(join(DIST, "assets/site.css"), "utf8");
  check("t152 #3: main wrap max-width is 44rem (was 46rem) and the screen body line-height is 1.7 (was 1.65); font-family and colors are unchanged",
    /\.wrap\{max-width:46rem;/.test(css) && /@media screen\{\.wrap\{max-width:44rem\}\}/.test(css) && /@media screen\{[\s\S]*?body\{font-family:var\(--serif\);line-height:1\.7;/.test(css)
    && /--serif:"Iowan Old Style"/.test(css) && /--navy:#13294b/.test(css) && /--red:#b22234/.test(css));
  const REL12 = join(ROOT, "qa/release-logs/t152"); mkdirSync(REL12, { recursive: true });
  const pages12 = ["/", "/tools/lineage-matrix/", "/tools/widow-pension-checker/", "/guides/application-problems/", "/guides/same-name/", "/about/", "/faq/"];
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    // Glossary: closed, one click / Enter opens, print shows it, #glossary lands on it.
    await pg.goto(BASE + "/");
    const closed = await pg.evaluate(() => { const d = document.querySelector("[data-home-glossary]"); const li = d.querySelector("li");
      return { open: d.open, id: d.id, sum: d.querySelector("summary").textContent, liHidden: !li.checkVisibility(), sumVis: d.querySelector("summary").checkVisibility(), sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    check(`t152 #1 (${w}px): home glossary is closed by default, the summary shows, the terms are hidden, id is 'glossary', no sideways scroll`,
      !closed.open && closed.id === "glossary" && closed.sum === "Words You'll See Here" && closed.liHidden && closed.sumVis && closed.sw <= closed.iw, JSON.stringify(closed));
    await pg.locator("[data-home-glossary] > summary").scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL12, `home-glossary-closed-${w}.png`) });
    await pg.click("[data-home-glossary] > summary");
    const opened = await pg.evaluate(() => { const d = document.querySelector("[data-home-glossary]");
      return { open: d.open, vis: [...d.querySelectorAll(".glossary li")].every((li) => li.checkVisibility()), n: d.querySelectorAll(".glossary li").length, sups: d.querySelectorAll("sup a[href^='#src-']").length }; });
    check(`t152 #1 (${w}px): one click on 'Words You'll See Here' opens the glossary; every term and its citations are then visible`,
      opened.open && opened.vis && opened.n >= 7 && opened.sups >= 10, JSON.stringify(opened));
    await pg.screenshot({ path: join(REL12, `home-glossary-open-${w}.png`) });
    await pg.goto(BASE + "/"); await pg.emulateMedia({ media: "print" });
    check(`t152 #1 (${w}px): print shows the glossary even when the expand is closed`, await pg.evaluate(() => { const d = document.querySelector("[data-home-glossary]"); return !d.open && d.querySelector("li").getBoundingClientRect().height > 0; }));
    await pg.emulateMedia({ media: "screen" });
    await pg.goto(BASE + "/#glossary");
    const hash = await pg.evaluate(() => { const d = document.querySelector("[data-home-glossary]"); const r = d.getBoundingClientRect();
      return { id: d.id, inView: r.top < innerHeight && r.bottom > 0, open: d.open, sumVis: d.querySelector("summary").checkVisibility() }; });
    check(`t152 #1 / t154 (${w}px): a /#glossary link lands on the glossary expand (the summary is in view) and opens it`,
      hash.id === "glossary" && hash.inView && hash.sumVis && hash.open === true, JSON.stringify(hash));
    // Matrix note + no note on widow; layout: no sideways scroll on key pages.
    const layout = {};
    for (const p of pages12) { await pg.goto(BASE + p);
      layout[p] = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, wrap: getComputedStyle(document.querySelector("main .wrap")).maxWidth, lh: getComputedStyle(document.body).lineHeight, fs: getComputedStyle(document.body).fontSize })); }
    await pg.goto(BASE + "/tools/lineage-matrix/");
    const note = await pg.evaluate(() => { const n = document.querySelector("[data-form-note]"); const start = document.querySelector("[data-ws-start]");
      const nr = n.getBoundingClientRect(), sr = start.getBoundingClientRect(), hr = document.querySelector("#tb-h").getBoundingClientRect();
      return { vis: n.checkVisibility(), text: n.textContent, above: nr.bottom <= sr.top + 1, belowH: nr.top >= hr.bottom - 1, notLabel: n.tagName === "P" && !n.closest("label") }; });
    check(`t152 #2 (${w}px): the matrix start note is visible, not inside a label, sits after the worksheet heading and above the start buttons`,
      note.vis && note.text === "You can skip any field for now and come back later. Rough dates and states are enough to start." && note.above && note.belowH && note.notLabel, JSON.stringify(note));
    await pg.locator("[data-form-note]").scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL12, `matrix-note-${w}.png`) });
    await pg.goto(BASE + "/tools/widow-pension-checker/");
    check(`t152 #2 (${w}px): the widow checker has no start note`, await pg.evaluate(() => !document.querySelector("[data-form-note]")));
    const wrapPx = 44 * 16;
    const cssOk = Object.values(layout).every((x) => x.sw <= x.iw && (w === 1280 ? Math.abs(parseFloat(x.wrap) - wrapPx) < 2 : true));
    check(`t152 #3 (${w}px): no page develops horizontal scroll; at 1280px the main wrap is 44rem`, cssOk, JSON.stringify(layout));
    await pg.goto(BASE + "/"); await pg.screenshot({ path: join(REL12, `home-top-${w}.png`) });
    await pg.goto(BASE + "/guides/application-problems/"); await pg.locator("#problem-cause-and-fix").scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL12, `guide-table-${w}.png`) });
    await pg.goto(BASE + "/tools/widow-pension-checker/"); await pg.screenshot({ path: join(REL12, `widow-top-${w}.png`) });
    await cx.close(); } }
// ---- t154: URL hash opens the target <details> (and ancestor details), site-wide ----
{ const REL14 = join(ROOT, "qa/release-logs/t154"); mkdirSync(REL14, { recursive: true });
  const { readdirSync: rd154 } = await import("node:fs");
  const walk154 = (d) => rd154(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk154(join(d, e.name)) : e.name.endsWith(".html") ? [join(d, e.name)] : []);
  const htmls = walk154(DIST);
  const missing = htmls.filter((f) => !/<script src="\/assets\/js\/open-details\.js\?v=[a-f0-9]+" defer><\/script>/.test(readFileSync(f, "utf8")));
  check("t154: every built page includes the deferred self-hosted open-details script (cache-busted)", missing.length === 0 && htmls.length >= 20, missing.map((f) => f.slice(DIST.length)).join(","));
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    // No hash: nothing opens.
    await pg.goto(BASE + "/");
    const noHash = await pg.evaluate(() => ({
      why: document.querySelector("[data-home-more]")?.open,
      gloss: document.querySelector("[data-home-glossary]")?.open,
      anyOpen: [...document.querySelectorAll("details")].some((d) => d.open),
    }));
    await pg.goto(BASE + "/guides/same-name/");
    const noHashG = await pg.evaluate(() => ({ defs: document.querySelector("details.defs")?.open }));
    check(`t154 (${w}px): without a hash, home expands and the guide glossary stay closed`,
      noHash.why === false && noHash.gloss === false && noHash.anyOpen === false && noHashG.defs === false, JSON.stringify({ noHash, noHashG }));
    // /#glossary opens the home glossary on arrival.
    await pg.goto(BASE + "/#glossary");
    const g = await pg.evaluate(() => { const d = document.querySelector("[data-home-glossary]"); const r = d.getBoundingClientRect();
      const lis = [...d.querySelectorAll(".glossary li")];
      return { open: d.open, id: d.id, inView: r.top < innerHeight && r.bottom > 0, vis: lis.every((li) => li.checkVisibility()), n: lis.length, why: document.querySelector("[data-home-more]").open, sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    check(`t154 (${w}px): arriving at /#glossary opens the glossary; the terms are visible and in view; 'Why This Site Exists' stays closed`,
      g.open && g.id === "glossary" && g.inView && g.vis && g.n >= 7 && g.why === false && g.sw <= g.iw, JSON.stringify(g));
    await pg.screenshot({ path: join(REL14, `glossary-hash-open-${w}.png`) });
    // Hashchange: start with no hash, then set #glossary.
    await pg.goto(BASE + "/");
    await pg.evaluate(() => { location.hash = "glossary"; });
    await pg.waitForFunction(() => document.querySelector("[data-home-glossary]")?.open === true);
    const hc = await pg.evaluate(() => document.querySelector("[data-home-glossary]").open);
    check(`t154 (${w}px): setting location.hash to #glossary (hashchange) opens the glossary`, hc === true);
    // Same-hash click: close it, click a #glossary link already matching the current hash.
    await pg.evaluate(() => { document.querySelector("[data-home-glossary]").open = false; });
    const same = await pg.evaluate(() => location.hash);
    await pg.evaluate(() => {
      const a = document.createElement("a"); a.href = "#glossary"; a.textContent = "jump"; a.setAttribute("data-t154-same", "");
      document.querySelector("main").appendChild(a);
    });
    await pg.click("[data-t154-same]");
    await pg.waitForFunction(() => document.querySelector("[data-home-glossary]")?.open === true);
    check(`t154 (${w}px): clicking an in-page #glossary link when that hash is already current re-opens the glossary`,
      await pg.evaluate(() => document.querySelector("[data-home-glossary]").open) === true, same);
    // An anchor inside a closed details (including a nested ancestor) opens every enclosing details.
    await pg.goto(BASE + "/guides/same-name/");
    await pg.evaluate(() => {
      const defs = document.querySelector("details.defs");
      const inner = document.createElement("details"); inner.setAttribute("data-t154-inner", "");
      const sum = document.createElement("summary"); sum.textContent = "Inner";
      const p = document.createElement("p"); p.id = "t154-inside"; p.textContent = "inside a nested details";
      inner.append(sum, p); defs.appendChild(inner);
    });
    await pg.evaluate(() => { location.hash = "t154-inside"; });
    await pg.waitForFunction(() => document.getElementById("t154-inside") && document.querySelector("details.defs")?.open && document.querySelector("[data-t154-inner]")?.open);
    const inn = await pg.evaluate(() => {
      const p = document.getElementById("t154-inside"); const r = p.getBoundingClientRect();
      return { defs: document.querySelector("details.defs").open, inner: document.querySelector("[data-t154-inner]").open, vis: p.checkVisibility(), inView: r.top < innerHeight && r.bottom > 0 };
    });
    check(`t154 (${w}px): a hash pointing inside a nested closed details opens it and every ancestor details, and scrolls the target into view`,
      inn.defs && inn.inner && inn.vis && inn.inView, JSON.stringify(inn));
    await pg.screenshot({ path: join(REL14, `inner-anchor-open-${w}.png`) });
    await cx.close(); } }
// ---- t156: only the t155 Roadmap callout remains on both tool pages; the t119 "New to this?" pointer is gone ----
{ const REL16 = join(ROOT, "qa/release-logs/t156"); mkdirSync(REL16, { recursive: true });
  const LINE = 'New here? Start with the <a href="/guides/lineage-proof-roadmap/">Roadmap guide</a> for the full step-by-step process.';
  const tools = ["/tools/widow-pension-checker/", "/tools/lineage-matrix/"];
  const bad = [];
  for (const p of tools) { const h = readFileSync(join(DIST, p, "index.html"), "utf8");
    const m = [...h.matchAll(/<p class="roadmap-pointer"[^>]*>([\s\S]*?)<\/p>/g)];
    if (m.length !== 1 || m[0][1] !== LINE || (h.match(/data-roadmap-callout/g) || []).length !== 1
      || h.includes("data-roadmap-pointer") || h.includes("New to this?")) bad.push(p + " count=" + m.length + " " + (m[0] ? m[0][1] : "no match")); }
  check("t156: both tool pages have the t155 callout verbatim once, linking only 'Roadmap guide'; the t119 'New to this?' pointer is gone",
    bad.length === 0, bad.join(" | "));
  const others = ["about", "faq", "guides/lineage-proof-roadmap", "tools/widow-pension-checker/report", "tools/lineage-matrix/report"];
  const leaked = others.filter((p) => { const h = readFileSync(join(DIST, p, "index.html"), "utf8"); return h.includes("data-roadmap-callout") || h.includes("New to this?"); });
  check("t156: the callout is not on About, FAQ, the Roadmap, or the report pages, and those pages also lack the old 'New to this?' pointer",
    leaked.length === 0, leaked.join(","));
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    for (const p of tools) { await pg.goto(BASE + p);
      const r = await pg.evaluate(() => {
        const c = document.querySelector("[data-roadmap-callout]"); const a = c && c.querySelector("a");
        const all = [...document.querySelectorAll("[data-roadmap-callout], [data-roadmap-pointer]")];
        return { vis: !!c && c.checkVisibility(), text: c && c.textContent, href: a && a.getAttribute("href"),
          linkText: a && a.textContent, n: all.length, old: !!document.body.innerText.includes("New to this?"),
          sw: document.documentElement.scrollWidth, iw: innerWidth }; });
      check(`t156 (${w}px) ${p}: the callout is visible once, the old 'New to this?' line is gone, only 'Roadmap guide' is linked, and the page does not scroll sideways`,
        r.vis && r.n === 1 && !r.old && r.text === "New here? Start with the Roadmap guide for the full step-by-step process." && r.href === "/guides/lineage-proof-roadmap/" && r.linkText === "Roadmap guide" && r.sw <= r.iw, JSON.stringify(r));
      const shot = p.replace(/\//g, "-").replace(/^-|-$/g, "");
      await pg.locator("[data-roadmap-callout]").scrollIntoViewIfNeeded();
      await pg.screenshot({ path: join(REL16, `${shot}-${w}.png`) }); }
    await cx.close(); } }
// ---- t158: two description wording fixes; last-checked dates in America/Chicago ----
{ const { META_DESCRIPTIONS } = await import(new URL("../scripts/lib/page-meta.mjs", import.meta.url));
  const sn = META_DESCRIPTIONS["/guides/same-name/"], ap = META_DESCRIPTIONS["/guides/application-problems/"];
  const H = (p) => readFileSync(join(DIST, p, "index.html"), "utf8");
  const same = H("guides/same-name"), app = H("guides/application-problems");
  const hasAll = (h, d) => h.includes(`<meta name="description" content="${d}">`)
    && h.includes(`<meta property="og:description" content="${d}">`)
    && h.includes(`<meta name="twitter:description" content="${d}">`);
  check("t158: Same Name meta, og:description and twitter:description use 'not to someone else with the same name'",
    /not to someone else with the same name\.$/.test(sn) && !/another man/.test(sn) && hasAll(same, sn));
  check("Dec 30, 2026 (was t158): Application Problems meta, og:description and twitter:description are the approved AIR/pended wording",
    ap === "Got a DAR AIR letter, or a pended SAR application? See the usual proof problems, what each society asks for, and how to answer point by point." && hasAll(app, ap));
  const lp = JSON.parse(readFileSync(join(ROOT, "manifest/source-last-passed.json"), "utf8")).sources;
  const claimsById = new Map(JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8")).claims.map((c) => [c.claim_id, c]));
  const asofBad = [];
  for (const [file, html] of [["same-name", same], ["application-problems", app]]) {
    for (const m of html.matchAll(/As of <span data-asof="([^"]+)">([^<]+)<\/span>/g)) {
      const url = claimsById.get(m[1])?.source_url; const want = url && lp[url] ? chicagoLongDate(lp[url]) : null;
      if (m[2] !== want) asofBad.push(`${file} ${m[1]}: shown ${m[2]}, want ${want}`);
    }
    const shown = (html.match(/Sources last checked (\d{4}-\d{2}-\d{2})/) || [])[1];
    const urls = [...(html.match(/<h2 id="sources">Sources<\/h2><ol class="sources">([\s\S]*?)<\/ol>/) || ["", ""])[1].matchAll(/<span class="url">([^<]+)<\/span>/g)].map((x) => x[1].replace(/&amp;/g, "&"));
    const oldest = urls.map((u) => lp[u]).filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b))[0];
    const want = oldest ? chicagoDate(oldest) : null;
    if (shown !== want) asofBad.push(`${file} sources-last-checked: shown ${shown}, want ${want}`);
  }
  { const rep = [], none = [];
    for (const d of ["guides/application-problems", "guides/lineage-proof-roadmap", "guides/same-name"]) {
      const h = readFileSync(join(DIST, d, "index.html"), "utf8"); const seen = [...h.matchAll(/data-asof="([^"]+)"/g)].map((m) => claimsById.get(m[1]).source_url);
      if (new Set(seen).size !== seen.length) rep.push(d);
      const md = readFileSync(join(ROOT, "src/content", `${d.split("/")[1]}.md`), "utf8");
      for (const m of md.matchAll(/\{\{asof:([a-z0-9-]+)\}\}/g)) if (!seen.includes(claimsById.get(m[1]).source_url)) none.push(`${d} ${m[1]}`); }
    check("'As of' dates: each dated source is dated exactly once per page, and none is left undated", !rep.length && !none.length, [...rep, ...none].join(" | ")); }
  check("t158: 'Sources last checked' and 'As of' on Same Name and Application Returned are America/Chicago dates of the recorded last-passed instants",
    asofBad.length === 0, asofBad.join(" | "));
}
// ---- t162: home blurbs match metas; "the patriot was living"; widow Matrix sentence; Same Name Ohio caveat above heading (390px and 1280px) ----
{ const REL162 = join(ROOT, "qa/release-logs/t162"); mkdirSync(REL162, { recursive: true });
  const { META_DESCRIPTIONS } = await import(new URL("../scripts/lib/page-meta.mjs", import.meta.url));
  const H = (p) => readFileSync(join(DIST, p === "" ? "index.html" : join(p, "index.html")), "utf8").replace(/&#39;|&apos;/g, "'");
  const home = H(""), sn = H("guides/same-name"), ap = H("guides/application-problems"), wid = H("tools/widow-pension-checker");
  const snBlurb = META_DESCRIPTIONS["/guides/same-name/"];
  // Dec 30, 2026: the home list blurb is the guide's frontmatter description, which stays as it was (home page locked).
  const apBlurb = "Diagnose why a DAR or SAR application or a patriot's service was questioned, and how to fix it, from DAR guidance and SAR's national application rules.";
  const homeGuides = home.slice(home.indexOf('id="guides"'), home.indexOf("</ol>", home.indexOf('id="guides"')) + 5);
  check("t162 #1: home Same Name and Application Returned guide blurbs match the t158 meta descriptions exactly (old endings gone)",
    homeGuides.includes(`<span class="small">${snBlurb}</span>`)
    && homeGuides.includes(`<span class="small">${apBlurb}</span>`)
    && snBlurb.endsWith("not to someone else with the same name.")
    && apBlurb.endsWith("from DAR guidance and SAR's national application rules.")
    && !homeGuides.includes("another man of the same name")
    && !homeGuides.includes("a 2023 Ohio Society SAR presentation."));
  const AGE = "SAR's application guide says that if the patriot's birth date can't be found, you cite a proven fact showing the patriot was living at the time of the service and of age for it";
  check("t162 #2: Same Name and Application Returned say 'showing the patriot was living at the time of the service'; 'showing he was living' is gone",
    sn.includes(AGE) && ap.includes(AGE) && !/showing he was living/.test(sn) && !/showing he was living/.test(ap));
  const WID = "There it checks your patriot's dates against the period DAR accepts for your patriot's type of service, points you to the records for your patriot's state and type of service, and can pass your patriot's service end date to this checker.";
  const widT = wid.replace(/<[^>]+>/g, "").replace(/\[\d+\]/g, "").replace(/\s+/g, " ");
  check("t162 #3: widow checker Matrix-patriot sentence uses 'your patriot's' for dates, type of service, state, and service end date; 'a patriot and his wife' and other widow-husband wording stay",
    widT.includes(WID) && !/checks his dates against/.test(widT)
    && widT.includes("Anyone whose line runs through a patriot and his wife")
    && /what you know about his service/.test(widT));
  const CAV = "Points attributed to the 2023 Ohio Society SAR presentation come from that talk, not SAR's national rules.";
  const h2 = sn.indexOf('<h2 id="how-often-this-goes-wrong">How Often This Goes Wrong</h2>');
  const before = sn.slice(0, h2);
  const lastP = before.lastIndexOf("<p>");
  const para = sn.slice(lastP, h2).replace(/\s+/g, " ").trim();
  check("t162 #4: Same Name has the Ohio caveat as a paragraph directly above 'How Often This Goes Wrong' (the owner's wording, without the 'Confirm…' sentence)",
    h2 > 0 && para === `<p>${CAV}</p>`
    && !sn.includes("Confirm current requirements with your registrar.")
    && (sn.split(CAV).length - 1) === 1, `h2=${h2} para=${para}`);
  for (const w of [390, 1280]) {
    const cx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const pg = await cx.newPage();
    await pg.goto(BASE + "/");
    await pg.locator("#guides").scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL162, `home-guides-${w}.png`) });
    await pg.goto(BASE + "/guides/same-name/");
    await pg.locator("#how-often-this-goes-wrong").scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL162, `same-name-ohio-caveat-${w}.png`) });
    await pg.locator("text=Right age").first().scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL162, `same-name-right-age-${w}.png`) });
    await pg.goto(BASE + "/guides/application-problems/");
    await pg.locator("#problem-cause-and-fix").scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL162, `application-returned-table-${w}.png`) });
    await pg.goto(BASE + "/tools/widow-pension-checker/");
    await pg.locator("#checking-a-patriot-s-service-dates").scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL162, `widow-matrix-sentence-${w}.png`) });
    const fit = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    check(`t162 (${w}px): widow checker (last page visited) fits the screen`, fit.sw <= fit.iw, JSON.stringify(fit));
    await cx.close();
  }
}
// ---- t157: unique meta descriptions, title suffix policy, sitemap lastmod, complete OG/Twitter tags; nothing visible changed ----
{ const REL17 = join(ROOT, "qa/release-logs/t157"); mkdirSync(REL17, { recursive: true });
  const { META_DESCRIPTIONS, META_MIN, META_MAX, TITLE_SUFFIX, TITLE_BUDGET, withSuffixIfFits } = await import(new URL("../scripts/lib/page-meta.mjs", import.meta.url));
  const { lastmodFor } = await import(new URL("../scripts/lib/page-lastmod.mjs", import.meta.url));
  const { readdirSync: rd157 } = await import("node:fs");
  const htmlFiles17 = [];
  const walk17 = (d) => { for (const f of rd157(d, { withFileTypes: true })) { const p = join(d, f.name); if (f.isDirectory()) walk17(p); else if (f.name.endsWith(".html")) htmlFiles17.push(p); } };
  walk17(DIST);
  const pathOf = (f) => { if (f.endsWith("/404.html") || f === join(DIST, "404.html")) return "/404.html"; let r = f.slice(DIST.length).replace(/\\/g, "/"); if (r.endsWith("/index.html")) r = r.slice(0, -10); if (r === "") r = "/"; if (!r.endsWith("/") && r !== "/404.html") r += "/"; return r; };
  const descBad = [], titleBad = [], ogBad = [], visTitle = new Set(), visDesc = new Set();
  const SUF = TITLE_SUFFIX.replace(/[|]/g, "\\|");
  for (const f of htmlFiles17) {
    const p = pathOf(f); const h = readFileSync(f, "utf8");
    const desc = ((h.match(/<meta name="description" content="([^"]*)">/) || [])[1] || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const expect = META_DESCRIPTIONS[p];
    const n = [...desc].length;
    if (!expect || desc !== expect || n < META_MIN || n > META_MAX) descBad.push(`${p}: ${n} ${desc && desc.slice(0, 60)}`);
    if (visDesc.has(desc)) descBad.push(`${p}: duplicate description`);
    visDesc.add(desc);
    const dec = (x) => x.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const title = dec((h.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "");
    const h1raw = (h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || "";
    const h1 = dec(h1raw.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
    const h1full = dec(h1raw.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
    const pageTitle = title.replace(new RegExp(SUF + "$"), "");
    if (p !== "/" && pageTitle !== h1full && pageTitle !== h1) titleBad.push(`${p}: title "${title}" vs h1 "${h1full}"`);
    const shouldSuffix = (pageTitle + TITLE_SUFFIX).length <= TITLE_BUDGET;
    if (shouldSuffix && !title.endsWith(TITLE_SUFFIX)) titleBad.push(`${p}: missing suffix (${title.length})`);
    if (!shouldSuffix && title.endsWith(TITLE_SUFFIX)) titleBad.push(`${p}: suffix should have been dropped (${title.length})`);
    if (visTitle.has(title)) titleBad.push(`${p}: duplicate title "${title}"`);
    visTitle.add(title);
    const abs = "https://patriotinlays.com" + p;
    const imgRe = 'https://patriotinlays\\.com/assets/og-image\\.png\\?v=[0-9a-f]{10}';
    const escTitle = title.replace(/&/g, "&amp;");
    const escDesc = expect.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    const need = [
      `<meta property="og:type" content="website">`,
      `<meta property="og:title" content="${escTitle}">`,
      `<meta property="og:description" content="${escDesc}">`,
      `<meta property="og:url" content="${abs}">`,
      new RegExp(`<meta property="og:image" content="${imgRe}">`),
      `<meta name="twitter:card" content="summary_large_image">`,
      `<meta name="twitter:title" content="${escTitle}">`,
      `<meta name="twitter:description" content="${escDesc}">`,
      new RegExp(`<meta name="twitter:image" content="${imgRe}">`),
    ];
    const missing = need.filter((x) => x instanceof RegExp ? !x.test(h) : !h.includes(x));
    if (missing.length) ogBad.push(`${p}: missing ${missing.map((x) => x instanceof RegExp ? x.source : x).join(" | ")}`);
  }
  check("t157: every page has a unique meta description, 120–155 characters, matching the t157 list and used for og:description and twitter:description",
    descBad.length === 0 && htmlFiles17.length === 26, descBad.join(" || ") + ` pages=${htmlFiles17.length}`);
  check("t157: every page <title> is unique, matches its visible heading in Title Case, and keeps the site-name suffix only when the full title is ≤ 60 characters",
    titleBad.length === 0, titleBad.join(" || "));
  check("t157: every page has og:type, og:title, og:description, og:url, og:image (absolute, cache-busted existing share image), twitter:card summary_large_image, twitter:title, twitter:description, twitter:image",
    ogBad.length === 0 && existsSync(join(DIST, "assets/og-image.png")), ogBad.slice(0, 6).join(" || "));
  const sm = readFileSync(join(DIST, "sitemap.xml"), "utf8");
  const smBad = [];
  const urls = [...sm.matchAll(/<url><loc>https:\/\/patriotinlays\.com([^<]*)<\/loc><lastmod>([^<]*)<\/lastmod><\/url>/g)];
  for (const [, p, d] of urls) {
    let expect; try { expect = lastmodFor(p); } catch (e) { smBad.push(`${p}: ${e.message}`); continue; }
    if (d !== expect) smBad.push(`${p}: sitemap ${d} != ${expect}`);
  }
  check("t157: sitemap.xml lastmod on each URL is the Chicago date of that page's last content change (git history of its source files, ignoring template-only and meta-only commits)",
    urls.length === 23 && smBad.length === 0 && !sm.includes("/report/") && !sm.includes("404"), `n=${urls.length} ${smBad.join(" || ")}`);
  // Spot-check that the visible body did not gain search-housekeeping copy: the t156 callout is still the only Roadmap line, home intro is unchanged, no new visible "meta" text.
  for (const p of ["/tools/widow-pension-checker/", "/tools/lineage-matrix/"]) {
    const h = readFileSync(join(DIST, p, "index.html"), "utf8");
    check(`t157: ${p} still has the single t156 callout and no t119 pointer (visible body unchanged except we didn't touch it)`,
      (h.match(/data-roadmap-callout/g) || []).length === 1 && !h.includes("New to this?") && !h.includes("data-roadmap-pointer"));
  }
  const homeH = readFileSync(join(DIST, "index.html"), "utf8");
  check("t157: home page visible intro, AI line, and guide-list blurbs are unchanged (meta lives only in <head>)",
    homeH.includes("Two free tools and 13 guides help you organize what you have and see what's still missing. What you type into the tools stays in your own browser.")
    && homeH.includes("A generation-by-generation plan for documenting descent from a Revolutionary War patriot, with DAR and SAR rules side by side.")
    && !homeH.includes("data-roadmap-callout")
    && (homeH.match(/<meta name="description"/g) || []).length === 1);
  const shotPages = ["/", "/about/", "/tools/widow-pension-checker/", "/tools/lineage-matrix/", "/guides/lineage-proof-roadmap/", "/faq/"];
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    for (const p of shotPages) { await pg.goto(BASE + (p === "/" ? "/" : p));
      const name = (p === "/" ? "home" : p.replace(/\//g, "-").replace(/^-|-$/g, "")) + `-${w}.png`;
      await pg.screenshot({ path: join(REL17, name), fullPage: false }); }
    await cx.close(); } }
// ---- t130 #1 / #3: home start cards, spacing, guide titles, menu (390px and 1280px) ----
{ const hH = readFileSync(join(DIST, "index.html"), "utf8");
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); await pg.goto(`${BASE}/`);
    const h = await pg.evaluate(() => { const main = document.querySelector("main .wrap"); const kids = [...main.children];
      const idx = (sel) => kids.findIndex((k) => k.matches(sel));
      const cards = [...document.querySelectorAll("[data-start-card]")].map((c) => { const r = c.getBoundingClientRect(); const a = c.querySelector("a.button-link"); const cs = getComputedStyle(a);
        return { title: c.querySelector("h2")?.textContent, line: c.querySelector("p")?.textContent, btn: a?.textContent, href: a?.getAttribute("href"), top: Math.round(r.top), left: Math.round(r.left), bg: cs.backgroundColor, color: cs.color, cardBg: getComputedStyle(c).backgroundColor }; });
      const gt = document.querySelector(".home-guides a.guide-title"), gd = document.querySelector(".home-guides .small");
      const nav = document.querySelector("nav.top"); const navLinks = [...nav.querySelectorAll("a")]; const hs = getComputedStyle(document.querySelector("header.site"));
      return { order: [idx("h1"), idx("[data-independent]"), idx("[data-home-intro]"), idx("[data-start-cards]"), idx("[data-see-how]"), idx("[data-mission]"), idx("#guides")], intro: document.querySelector("[data-home-intro]")?.textContent, cards,
        seeHow: [document.querySelector("[data-see-how] a")?.textContent, document.querySelector("[data-see-how] a")?.getAttribute("href")], oldBox: !!document.querySelector("[data-get-started]") || /Ready to get started\?/.test(document.body.textContent),
        guideTitle: [getComputedStyle(gt).fontWeight, parseFloat(getComputedStyle(gt).fontSize)], guideDesc: [getComputedStyle(gd).fontWeight, parseFloat(getComputedStyle(gd).fontSize)],
        navVisible: navLinks.every((a) => a.offsetParent !== null && a.getBoundingClientRect().right <= innerWidth + 1), navColor: getComputedStyle(navLinks[0]).color, headerBg: hs.backgroundColor, sw: document.documentElement.scrollWidth,
        gap: Math.round(document.querySelector("#guides").getBoundingClientRect().top - document.querySelector("[data-mission]").getBoundingClientRect().bottom) }; });
    const want = [["Build Your To-Do List", "Enter the records you already have. The worksheet shows what's still missing for each generation and where to look.", "Open the Lineage Evidence Matrix", "/tools/lineage-matrix/"],
      ["Check A Widow's Pension", "Compare a widow's marriage date and her husband's service with the major federal widow pension laws.", "Open the Widow Pension Law Checker", "/tools/widow-pension-checker/"],
      ["Read The Full Plan", "A generation-by-generation roadmap for DAR and SAR applications.", "Open the Roadmap guide", "/guides/lineage-proof-roadmap/"]];
    const textOk = h.cards.length === 3 && h.cards.every((c, i) => c.title === want[i][0] && c.line === want[i][1] && c.btn === want[i][2] && c.href === want[i][3]);
    const layout = w < 760 ? h.cards.every((c, i) => i === 0 || (c.top > h.cards[i - 1].top && c.left === h.cards[0].left)) : h.cards.every((c) => c.top === h.cards[0].top) && h.cards[1].left > h.cards[0].left;
    check(`t130 #1 (${w}px): under the heading and independent line, the owner's sentence, then the three start cards (${w < 760 ? "stacked" : "side by side"}) with his exact titles, lines and navy buttons, then 'See How The Tools Work', then the longer paragraphs; the 'Ready to get started?' box is gone`,
      h.intro === "Two free tools and 13 guides help you organize what you have and see what's still missing. What you type into the tools stays in your own browser." && h.order.every((x, i) => x >= 0 && (i === 0 || x > h.order[i - 1])) && textOk && layout && h.seeHow[0] === "See How The Tools Work" && h.seeHow[1] === "/walkthroughs/" && !h.oldBox && h.sw <= w + 1, JSON.stringify({ order: h.order, cards: h.cards.map((c) => [c.top, c.left]), seeHow: h.seeHow, oldBox: h.oldBox }));
    check(`t130 #3 (${w}px): start cards have a soft warm background and navy buttons with white text`, h.cards.every((c) => c.bg === "rgb(19, 41, 75)" && c.color === "rgb(255, 255, 255)" && c.cardBg !== "rgba(0, 0, 0, 0)" && c.cardBg !== "rgb(255, 255, 255)"), JSON.stringify(h.cards.map((c) => [c.bg, c.color, c.cardBg])));
    check(`t130 #3 (${w}px): home guide titles are bolder and larger than their descriptions; more space between sections`, +h.guideTitle[0] >= 700 && +h.guideTitle[0] > +h.guideDesc[0] && h.guideTitle[1] > h.guideDesc[1] && h.gap >= 40, JSON.stringify({ t: h.guideTitle, d: h.guideDesc, gap: h.gap }));
    check(`t130 #3 (${w}px): the top menu is fully visible (wraps, never hidden) in white on navy`, h.navVisible && h.navColor === "rgb(255, 255, 255)" && h.headerBg === "rgb(19, 41, 75)", JSON.stringify({ nav: h.navVisible, c: h.navColor, bg: h.headerBg }));
    await pg.screenshot({ path: join(SHOTS, `t130-home-${w}.png`) }); await cx.close(); }
  const aiLine = "Written with AI assistance and reviewed by the site's owner. Each fact is tied to a quoted, published source, and software checks that the quote is still there.";
  check("t130: the home AI line and the locked SAR line are unchanged, word for word", hH.replace(/&#39;|&apos;/g, "'").includes(aiLine) && hH.replace(/&#39;|&apos;/g, "'").includes("SAR's local sponsor can guide you through the application.")); }

// ---- t163: SAR birth-certificate wording; Sources last-retrieved from live check; "quoted, published source"; every-word Title Case (390px and 1280px) ----
{ const REL163 = join(ROOT, "qa/release-logs/t163"); mkdirSync(REL163, { recursive: true });
  const { readdirSync: rd163 } = await import("node:fs");
  const { chicagoLongDate: cld163 } = await import("../scripts/lib/chicago-date.mjs");
  const apH = readFileSync(join(DIST, "guides/application-problems/index.html"), "utf8").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
  const apText = apH.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const cause = 'SAR\'s application guide says "Birth certificate or court order is required for all new applicants that specifies his gender as male."';
  const court = "The applicant may need a court order if the birth certificate fails to identify the applicant's gender as male.";
  const shortf = "Short-form birth certificates that do not identify the parents are insufficient.";
  check("t163 #1: Application Returned explanation quotes SAR verbatim on the birth-certificate-or-court-order rule, when a court order may be needed, and on short-form certificates",
    apText.includes(cause) && apText.includes(court) && apText.includes(shortf)
    && /data-asof="sar-apg-bc-gender"/.test(apH)
    && apH.includes("SAR — Application Preparation Guide"),
    apText.slice(Math.max(0, apText.indexOf("Applicant birth")), Math.max(0, apText.indexOf("Applicant birth")) + 700));
  check("t163 #1: the suggested fix is the same two verbatim SAR sentences (court-order condition and short-form), with no Ohio maiden-name or 'order a long-form' advice",
    apText.includes(court) && apText.includes(shortf)
    && !/mother(?:'|’)s maiden name/.test(apH) && !/ohsar-bc-parents/.test(apH)
    && !/Order a long-form certificate naming both parents/.test(apH));
  const srcH = readFileSync(join(DIST, "sources/index.html"), "utf8");
  const live163 = JSON.parse(readFileSync(join(ROOT, "manifest-live-check-report.json"), "utf8"));
  const claims163 = JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8"));
  const expectDate = (live163.live_source_check === "RUN" && live163.checkedAt) ? cld163(live163.checkedAt) : null;
  const srcLine = ((srcH.match(/data-last-retrieved>([^<]+)</) || [])[1] || "");
  const shownCount = +(srcLine.match(/Manifest: (\d+) verified claims/) || [])[1];
  check("t163 #2: Sources 'Last retrieved' is the Central-time date of the most recent full live-source check, and the claim count equals the manifest",
    !!expectDate && srcLine === `Manifest: ${claims163.claims.length} verified claims. Last retrieved: ${expectDate}.`
    && shownCount === claims163.claims.length && shownCount > 0,
    JSON.stringify({ srcLine, expectDate, shownCount, manifest: claims163.claims.length, checkedAt: live163.checkedAt }));
  const walk163 = (d) => rd163(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk163(join(d, e.name)) : e.name.endsWith(".html") ? [join(d, e.name)] : []);
  const leftover = [];
  for (const f of walk163(DIST)) {
    const stripped = readFileSync(f, "utf8").replace(/quoted, published source/g, "");
    if (/quoted official source/.test(stripped)) leftover.push(f.slice(DIST.length));
  }
  const AI163 = "Written with AI assistance and reviewed by the site's owner. Each fact is tied to a quoted, published source, and software checks that the quote is still there.";
  const home163 = readFileSync(join(DIST, "index.html"), "utf8").replace(/&#39;|&apos;/g, "'");
  const ai163p = readFileSync(join(DIST, "ai-disclosure/index.html"), "utf8").replace(/&#39;|&apos;/g, "'");
  check("t163 #3: every page says 'quoted, published source'; the locked AI line uses the new wording; the old phrase is gone",
    leftover.length === 0 && home163.includes(AI163) && ai163p.includes(AI163)
    && /every fact is tied to a quoted, published source/.test(readFileSync(join(DIST, "guides/census-bridge/index.html"), "utf8")), leftover.join(", "));
  const homeCards = ["Build Your To-Do List", "Check A Widow's Pension", "Read The Full Plan"];
  check("t163 #4: every-word Title Case on card titles, the see-how link, glossary summaries, Era-By-Era, and the home tagline; the site name is kept; buttons stay as written",
    homeCards.every((c) => home163.includes(`<h2 class="start-card-h">${c}</h2>`))
    && home163.includes(">See How The Tools Work</a>")
    && home163.includes(">See them in action</a>")
    && /<h2 id="guides">The Guides<\/h2>/.test(home163)
    && readFileSync(join(DIST, "guides/same-name/index.html"), "utf8").includes("<summary>Terms Used On This Page</summary>")
    && /<h2 id="era-by-era-substitute-matrix">Era-By-Era Substitute Matrix<\/h2>/.test(readFileSync(join(DIST, "guides/substitute-evidence/index.html"), "utf8"))
    && /For The Daughters And The Sons Of The American Revolution/.test(home163)
    && /Patriot, In Lay Terms/.test(home163)
    && home163.includes(">Open the Lineage Evidence Matrix</a>")
    && home163.includes(">Open the Roadmap guide</a>")
    && !home163.includes(">See how the tools work</a>")
    && !home163.includes("<h2 class=\"start-card-h\">Check a Widow")
    && !home163.includes("<h2 class=\"start-card-h\">Read the Full Plan</h2>"));
  for (const w of [390, 1280]) {
    const cx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const pg = await cx.newPage();
    await pg.goto(BASE + "/guides/application-problems/");
    await pg.locator("table").first().scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL163, `application-problems-${w}.png`), fullPage: false });
    await pg.goto(BASE + "/sources/");
    await pg.locator("[data-last-retrieved]").scrollIntoViewIfNeeded();
    await pg.screenshot({ path: join(REL163, `sources-${w}.png`), fullPage: false });
    await pg.goto(BASE + "/");
    await pg.screenshot({ path: join(REL163, `home-${w}.png`), fullPage: false });
    const fit = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    check(`t163 (${w}px): home fits the screen`, fit.sw <= fit.iw + 1, JSON.stringify(fit));
    await cx.close();
  }
}


// ---- t170: "based on each person's era and state"; phone footer links do not wrap at 390px; glossary labels ----
{ const REL170 = join(ROOT, "qa/release-logs/t170"); mkdirSync(REL170, { recursive: true });
  const { readdirSync: rd170 } = await import("node:fs");
  const walk170 = (d) => rd170(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk170(join(d, e.name)) : e.name.endsWith(".html") ? [join(d, e.name)] : []);
  const files170 = walk170(DIST);
  const oldPhrase = "fitted to each person's era and state";
  const newPhrase = "based on each person's era and state";
  const hasOld = files170.filter((f) => readFileSync(f, "utf8").includes(oldPhrase)).map((f) => f.slice(DIST.length));
  const hasNew = files170.filter((f) => readFileSync(f, "utf8").includes(newPhrase)).map((f) => f.slice(DIST.length));
  check("t170 #3: the old phrase 'fitted to each person's era and state' is gone from every built page; the new 'based on...' wording is present",
    hasOld.length === 0 && hasNew.length > 0, JSON.stringify({ hasOld, hasNew }));
  // Glossary labels: still "Patriot:" in the HTML (not rewritten), in the plain bold label style (Round 5). Not title-cased as headings.
  const gPages = ["/guides/same-name/", "/tools/lineage-matrix/", "/"];
  for (const w of [390, 1280]) {
    const cx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const pg = await cx.newPage();
    const gBad = [];
    for (const pth of gPages) {
      await pg.goto(BASE + pth);
      const g = await pg.evaluate(() => {
        const box = document.querySelector("details.defs") || document.querySelector(".glossary, [data-home-glossary]");
        if (!box) return { ok: false, why: "no glossary" };
        const strong = box.querySelector("li > strong");
        if (!strong) return { ok: false, why: "no label" };
        const cs = getComputedStyle(strong);
        return { ok: true, text: strong.textContent, caps: cs.fontVariantCaps, family: cs.fontFamily };
      });
      if (!g.ok || g.text !== "Patriot:" || g.caps !== "normal") gBad.push({ pth, g });
    }
    check(`t170 #2 (${w}px): glossary row labels stay 'Patriot:' in the plain bold label style, no small caps (the title-case rule does not apply to them)`,
      gBad.length === 0, JSON.stringify(gBad));
    // Footer wrap: every page, every footer link is one line at 390px. Do not change the footer if any wraps — just report.
    if (w === 390) {
      const pages = ["/","/about/","/ai-disclosure/","/contact/","/faq/","/privacy/","/sources/","/walkthroughs/",
        "/guides/lineage-proof-roadmap/","/guides/substitute-evidence/","/guides/read-pension-file/","/guides/records-by-state/",
        "/guides/bounty-land-warrants/","/guides/census-bridge/","/guides/patriotic-service/","/guides/same-name/",
        "/guides/patriot-or-loyalist/","/guides/application-problems/","/guides/hire-a-pro/","/guides/other-lineage-societies/","/guides/brick-walls/","/tools/widow-pension-checker/","/tools/lineage-matrix/",
        "/tools/widow-pension-checker/report/","/tools/lineage-matrix/report/"];
      // 404
      pages.push("/404.html");
      const wrapped = [];
      let firstShot = true;
      for (const pth of pages) {
        const url = pth === "/404.html" ? BASE + "/404.html" : BASE + pth;
        await pg.goto(url);
        const r = await pg.evaluate(() => {
          const f = document.querySelector("footer.site");
          if (!f) return { missing: true };
          const links = [...f.querySelectorAll("a")];
          const detail = links.map((a) => {
            const rects = [...a.getClientRects()];
            const cs = getComputedStyle(a);
            return { text: a.textContent, nRects: rects.length, height: a.getBoundingClientRect().height, lineH: parseFloat(cs.lineHeight), nowrap: cs.whiteSpace, tops: rects.map((x) => Math.round(x.top)) };
          });
          const wrap = detail.filter((d) => d.nRects > 1 || (d.tops.length > 1 && new Set(d.tops).size > 1));
          return { n: links.length, wrap, detail, sw: document.documentElement.scrollWidth, iw: innerWidth };
        });
        if (r.missing || (r.wrap && r.wrap.length)) wrapped.push({ pth, r });
        if (firstShot) {
          await pg.evaluate(() => scrollTo(0, document.body.scrollHeight));
          await pg.screenshot({ path: join(REL170, `footer-${pth.replace(/[\\/]/g, "_") || "home"}-390.png`), fullPage: false });
          firstShot = false;
        }
      }
      await pg.goto(BASE + "/about/");
      await pg.evaluate(() => scrollTo(0, document.body.scrollHeight));
      await pg.screenshot({ path: join(REL170, "footer-about-390.png"), fullPage: false });
      await pg.goto(BASE + "/guides/application-problems/");
      await pg.evaluate(() => scrollTo(0, document.body.scrollHeight));
      await pg.screenshot({ path: join(REL170, "footer-application-problems-390.png"), fullPage: false });
      check("t170 #1 (390px): no footer link wraps across lines on any page (cluster layout left unchanged)",
        wrapped.length === 0, JSON.stringify(wrapped));
    }
    await cx.close();
  }
}


// ---- t172: accuracy batch (SAR dates, widow wording, census/tax/eligibility, small fixes) ----
{ const REL172 = join(ROOT, "qa/release-logs/t172"); mkdirSync(REL172, { recursive: true });
  const H = (p) => readFileSync(join(DIST, p, "index.html"), "utf8");
  const text = (p) => H(p).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
  const pages = ["guides/patriotic-service", "guides/lineage-proof-roadmap", "tools/lineage-matrix", "tools/widow-pension-checker", "guides/census-bridge", "guides/substitute-evidence", "guides/application-problems", ""];
  const all = pages.map((p) => text(p)).join("\n");
  check("t172 #1: SAR's service end date is 25 November 1783 from GCP, stated separately from DAR's 26 November, with the Step 1 note",
    text("guides/patriotic-service").includes("SAR accepts patriotic service rendered between 19 April 1775 and 25 November 1783")
    && text("tools/lineage-matrix").includes("SAR accepts patriotic service rendered between 19 April 1775 and 25 November 1783")
    && text("guides/lineage-proof-roadmap").includes("between 19 April 1775 and 25 November 1783")
    && pages.every((p) => !text(p).includes("SAR uses the same period") && !text(p).includes("SAR accepts patriotic service, with some exceptions, for the same period"))
    && text("guides/patriotic-service").includes("SAR's Step 1 page gives 26 November; this site follows SAR's Genealogy Committee Policies.")
    && text("guides/patriotic-service").includes("DAR accepts service performed between 19 April 1775 and 26 November 1783"));
  check("t172 #2a/#2b/#2c/#2d: widow checker wording and 1832 navy sentence; old sentences gone",
    text("tools/widow-pension-checker").includes("This checker starts with the 1836 widow pension law; earlier laws and private acts of Congress are outside its scope.")
    && !text("tools/widow-pension-checker").includes("Widows could apply for pensions beginning in 1836.")
    && text("tools/widow-pension-checker").includes("it doesn't decide anything. DAR or SAR decides whether your evidence meets its membership rules.")
    && !text("tools/widow-pension-checker").includes("it never makes a decision about membership or a pension; your society does that")
    && text("tools/widow-pension-checker").includes("A rejected claim may still have left a file, so search the pension index anyway.")
    && !text("tools/widow-pension-checker").includes("No action is needed for that law unless you typed something wrong.")
    && text("tools/widow-pension-checker").includes("Naval and marine officers and enlisted men were also included."));
  const sarCensus = "SAR's Genealogy Committee Policies accept 1850, 1860 and 1870 census households as proof of a parent-child relationship when nothing argues against it.";
  check("t172 #3: SAR census rule sits next to each NSCDA 1850–1870 statement on Substitute Evidence, Census Bridge and the worksheet",
    text("guides/census-bridge").includes(sarCensus) && text("guides/substitute-evidence").includes(sarCensus) && text("tools/lineage-matrix").includes(sarCensus)
    && text("tools/lineage-matrix").includes("A 1850–1870 census used for parentage gets a caution"));
  check("t172 #4: Patriotic Service quotes GCP §2.4004 and its exclusions; the conflicting 2015 statute and burden points are gone",
    text("guides/patriotic-service").includes("Payment of a tax to a state or a local jurisdiction during the Revolution shall be deemed Patriotic Service")
    && text("guides/patriotic-service").includes("Evidence merely that a person had a legal obligation to pay a tax is not sufficient to establish service.")
    && text("guides/patriotic-service").includes("marriage licenses, writs, and the inspection or storage of commodities")
    && !text("guides/patriotic-service").includes("The statute behind the tax has to address a request of the Continental Congress or support the War.")
    && !text("guides/patriotic-service").includes("the burden is on the applicant to show the tax supported the War."));
  check("t172 #5: every 'any man 18 or older' SAR line carries the junior-membership parenthetical",
    (text("").match(/any man 18 or older who can prove he descends from a patriot of the American Revolution\./g) || []).length >= 1
    && text("").includes("(boys under 18 can apply for junior membership)")
    && text("guides/patriotic-service").includes("(boys under 18 can apply for junior membership)")
    && text("guides/application-problems").includes("(boys under 18 can apply for junior membership)"));
  check("t172 #6: Application Returned signatures and service-source wording; Census Bridge does not drop a man with no child in the bracket",
    text("guides/application-problems").includes("SAR's application guide lists signatures from the applicant, two sponsors, the State Registrar and the State Secretary.")
    && text("guides/application-problems").includes("Service source is an original record, an acceptable published transcription, or a qualifying official record copy; SAR doesn't accept unpublished transcriptions or abstracts of legal documents posted online.") /* t182 #9 wording */
    && text("guides/census-bridge").includes("A man with no child in the right age bracket is less likely, but don't rule him out yet; check other records first.")
    && !text("guides/census-bridge").includes("A man who shows no child in the right bracket drops off your list."));
}

// ---- t174: states outside the 13 (CDC + FamilySearch sentence) and "Still living" (390px and 1280px) ----
{ const REL174 = join(ROOT, "qa/release-logs/t174"); mkdirSync(REL174, { recursive: true });
  const CDC = "https://www.cdc.gov/nchs/w2w/index.htm", FSI = "https://www.familysearch.org/en/wiki/United_States_Online_Genealogy_Records_by_State";
  const SENT = (s) => `For birth, death and marriage records in ${s}, start with the CDC's Where to Write for Vital Records page and the FamilySearch Research Wiki page for that state.`;
  // Saved data from before t174: no "living" field on any generation.
  const oldSaved = { version: 1, updated: "2026-11-01T12:00:00.000Z", patriot: { name: "", state: "VA", unit: "", kind: "militia", start: "1777", end: "1779", gen: "4" },
    generations: [
      { gen: 1, who: "", born: "1950", died: "", state: "VA", cells: [] },
      { gen: 2, who: "", born: "1920", died: "", state: "OH", cells: [] },
      { gen: 3, who: "", born: "1890", died: "", state: "TX", cells: [] },
      { gen: 4, who: "", born: "1755", died: "1830", state: "VA", cells: [] } ] };
  for (const w of [390, 1280]) {
    const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    pg.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`t174 ${w}: ${m.text()}`); });
    await pg.goto(`${BASE}/tools/lineage-matrix/`); await pg.evaluate((d) => localStorage.setItem("pi.toolB.v1", JSON.stringify(d)), oldSaved);
    await pg.goto(`${BASE}/tools/lineage-matrix/`); await openAll(pg);
    const r = await pg.evaluate(() => ({ boxes: [1, 2, 3, 4].map((g) => { const b = document.getElementById(`living-${g}`); return b ? { checked: b.checked, label: b.closest("label").textContent.trim() } : null; }),
      deathAdd: [1, 2, 3].map((g) => !!document.querySelector(`[data-gaps] [data-add-for="${g}:death"]`)),
      fields: [1, 2, 3, 4].map((g) => { const d = document.querySelector(`details.gen[data-gen="${g}"]`); return { born: d.querySelector(`#born-${g}`)?.value ?? null, state: d.querySelector(`#state-${g}`)?.value ?? null }; }),
      main: document.querySelector("main").textContent.replace(/\s+/g, " "),
      links: [...document.querySelectorAll("[data-gaps] [data-where-block] a")].map((a) => [a.getAttribute("href"), a.textContent.replace(/ \(opens in new tab\)$/, "")]) }));
    check(`t174 #2 (${w}px): old saved data loads as before (same people, years and states) and every person defaults to not living`,
      r.boxes.every((b) => b && b.checked === false) && JSON.stringify(r.fields.map((f) => [f.born, f.state])) === JSON.stringify(oldSaved.generations.map((g) => [g.born, g.state])) && r.deathAdd.every(Boolean), JSON.stringify({ boxes: r.boxes, fields: r.fields, deathAdd: r.deathAdd }));
    check(`t174 #2 (${w}px): each person's checkbox label is exactly 'Still living'`, r.boxes.every((b) => b.label === "Still living"), JSON.stringify(r.boxes.map((b) => b.label)));
    check(`t174 #1 (${w}px): Ohio and Texas (outside the 13) show the owner's one sentence, with CDC and FamilySearch plain links; Virginia keeps its own note`,
      r.main.includes(SENT("Ohio")) && r.main.includes(SENT("Texas")) && !r.main.includes(SENT("Virginia")) && !/no verified source yet on when (Ohio|Texas)/.test(r.main)
      && r.links.some(([h, l]) => h === CDC && l === "CDC: Where to Write for Vital Records") && r.links.some(([h, l]) => h === FSI && l === "FamilySearch Research Wiki: United States Online Genealogy Records by State"), JSON.stringify(r.links.filter(([h]) => h === CDC || h === FSI)));
    await pg.screenshot({ path: join(REL174, `worksheet-old-data-${w}.png`), fullPage: false });
    await pg.check("#living-1"); await pg.check("#living-3");
    const after = await pg.evaluate(() => ({ deathAdd: [1, 2, 3].map((g) => !!document.querySelector(`[data-gaps] [data-add-for="${g}:death"]`)),
      gapText: [...document.querySelectorAll("[data-gaps] .gaps > li[data-gap-gen]")].map((li) => [li.dataset.gapGen, li.textContent]) }));
    const g1 = after.gapText.filter(([g]) => g === "1").map(([, x]) => x).join(" "), g3 = after.gapText.filter(([g]) => g === "3").map(([, x]) => x).join(" ");
    check(`t174 #2 (${w}px): ticking 'Still living' removes that person's missing-death gap (only theirs)`, !after.deathAdd[0] && after.deathAdd[1] && !after.deathAdd[2] && !/death/i.test(g1) && !/death/i.test(g3), JSON.stringify(after.deathAdd));
    await pg.locator("#living-1").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL174, `worksheet-still-living-${w}.png`), fullPage: false });
    await pg.goto(`${BASE}/tools/lineage-matrix/report/`);
    const rep = await pg.evaluate(() => ({ lines: [...document.querySelectorAll("[data-living]")].map((p) => [p.dataset.living, p.textContent]), text: document.querySelector("[data-report]").textContent }));
    check(`t174 #2 (${w}px): the printed report shows 'Living: death details not needed.' for each living person and no one else`,
      JSON.stringify(rep.lines) === JSON.stringify([["1", "Living: death details not needed."], ["3", "Living: death details not needed."]]), JSON.stringify(rep.lines));
    check(`t174 #1 (${w}px): the report prints the Ohio and Texas sentences once each`, rep.text.split(SENT("Ohio")).length === 2 && rep.text.split(SENT("Texas")).length === 2);
    await pg.locator("[data-living]").first().scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL174, `report-living-${w}.png`), fullPage: false });
    await cx.close();
  }
  // Old saved data in the report (no 'living' field): nobody is shown as living.
  { const cx = await browser.newContext(); const pg = await cx.newPage();
    await pg.goto(`${BASE}/tools/lineage-matrix/`); await pg.evaluate((d) => localStorage.setItem("pi.toolB.v1", JSON.stringify(d)), oldSaved);
    await pg.goto(`${BASE}/tools/lineage-matrix/report/`);
    const n = await pg.evaluate(() => document.querySelectorAll("[data-living]").length);
    check("t174 #2: old saved data in the report shows no 'Living' line (missing 'living' means not living)", n === 0, String(n));
    await cx.close(); }
  check("t174 #2: no DAR Step by Step quote was attached (pages unreachable this run)", !/leave these fields blank/i.test(readFileSync(join(DIST, "assets/js/tool-b-ui.js"), "utf8") + readFileSync(join(DIST, "tools/lineage-matrix/index.html"), "utf8")));
}

// ---- t178: DAR/SAR line under the gap rules; SAR end date next to the patriot's date check (390px and 1280px) ----
{ const REL178 = join(ROOT, "qa/release-logs/t178"); mkdirSync(REL178, { recursive: true });
  const LINE = "These checks follow DAR's application instructions. SAR's standards differ; ask your SAR registrar.";
  const NOTE = "SAR's end date is 25 November 1783 (DAR's is 26 November).";
  const pat = { name: "", state: "VA", unit: "", kind: "militia", start: "1777", end: "1781", gen: "2" };
  for (const w of [390, 1280]) {
    const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    pg.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`t178 ${w}: ${m.text()}`); });
    await pg.goto(`${BASE}/tools/lineage-matrix/`);
    await pg.evaluate((pt) => localStorage.setItem("pi.toolB.v1", JSON.stringify({ version: 1, patriot: pt, generations: [{ gen: 1, living: true, born: "1950", state: "VA", cells: [] }, { gen: 2, born: "1750", died: "1820", state: "VA", cells: [] }] })), pat);
    await pg.goto(`${BASE}/tools/lineage-matrix/`);
    const r = await pg.evaluate((L) => { const h = [...document.querySelectorAll("main h2")].find((x) => x.textContent.trim() === "The Gap Rules" || x.textContent.trim() === "The gap rules");
      let n = h?.nextElementSibling, sec = ""; while (n && n.tagName !== "H2") { sec += n.textContent + "\n"; n = n.nextElementSibling; }
      const main = document.querySelector("main").textContent.replace(/\s+/g, " ");
      const note = document.querySelector("[data-sar-end]"); const box = note?.closest(".result");
      return { inGap: sec.replace(/\s+/g, " ").includes(L), count: main.split(L).length - 1, note: note?.textContent || "", badge: box?.querySelector(".badge")?.textContent || "", prev: note?.previousElementSibling?.textContent || "" }; }, LINE);
    check(`t178 #a (${w}px): the owner's DAR/SAR line shows once, in 'The gap rules'`, r.inGap && r.count === 1, JSON.stringify({ inGap: r.inGap, count: r.count }));
    check(`t178 #b (${w}px): the patriot's date check shows "${NOTE}" right after 'Period checked', and the DAR period badge is unchanged`, r.note === NOTE && /^Period checked: General Revolutionary War service period \(DAR\)/.test(r.prev) && r.badge === "Dates fit DAR's period for this service (not a ruling)", JSON.stringify(r));
    await pg.locator("[data-sar-end]").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL178, `date-check-sar-end-${w}.png`), fullPage: false });
    await pg.evaluate(() => { const h = [...document.querySelectorAll("main h2")].find((x) => /gap rules/i.test(x.textContent)); h?.scrollIntoView(); }); await pg.screenshot({ path: join(REL178, `gap-rules-line-${w}.png`), fullPage: false });
    // Date logic unchanged: 26 November 1783 still fits DAR's period; 27 November is only partly inside.
    for (const [end, want] of [["1783-11-26", "consistent"], ["1783-11-27", "partial"]]) {
      await pg.evaluate(([pt, e]) => { const s = JSON.parse(localStorage.getItem("pi.toolB.v1")); s.patriot = { ...pt, end: e }; localStorage.setItem("pi.toolB.v1", JSON.stringify(s)); }, [pat, end]);
      await pg.reload(); const cls = await pg.evaluate(() => document.querySelector("[data-sar-end]")?.closest(".result")?.className || "");
      check(`t178 #b (${w}px): end ${end} still checks as '${want}' against DAR's period (no date-logic change), with the SAR note shown`, cls.includes(`r-${want}`), cls);
    }
    await cx.close();
  }
}

// ---- t179: DAR source migration (re-sourced claims, removed six-weeks and $75 fee), GRS link, "Where to look" wording ----
{ const REL179 = join(ROOT, "qa/release-logs/t179"); mkdirSync(REL179, { recursive: true });
  const H = (p) => readFileSync(join(DIST, p, "index.html"), "utf8");
  const text = (p) => H(p).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
  const claims = JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8")).claims; const byId = new Map(claims.map((c) => [c.claim_id, c]));
  const FEE = "DAR requires an application fee plus first-year dues."; // t180: the owner's shorter fee wording
  const ASK = "Ask your chapter registrar for current amounts.";
  const road = text("guides/lineage-proof-roadmap"), probs = text("guides/application-problems"), mat = text("tools/lineage-matrix");
  check("t179 #3: the owner's fee sentence stays on the Roadmap word for word; Round 6 restores the $75 fee and the six-week figure, now that DAR's FAQ page loads again, both tied to that page",
    road.includes(FEE) && road.includes(ASK) && !/\$75|six weeks/i.test(probs) && ["dar-fee", "dar-six-weeks"].every((id) => byId.get(id)?.source_url === "https://membership.dar.org/NSDAR/AppFormz/FAQs.aspx") && byId.get("dar-fee-dues")?.source_url === "https://blog.dar.org/2024/05/16/new-commemorative-america-250-membership-certificates");
  check("t179 #1: dar-gen-1-3 and dar-biological are re-sourced to live DAR pages (Registrar General blog, membership FAQ)",
    byId.get("dar-gen-1-3")?.source_url === "https://blog.dar.org/2022/11/28/be-star-dar-genealogy-updates-registrar-general" && byId.get("dar-gen-1-3").quote_excerpt === "It is a must that the first three generations of the application and supplemental have complete dates and places."
    && byId.get("dar-biological")?.source_url === "https://www.dar.org/national-society/faq/membership" && byId.get("dar-biological").quote_excerpt === "All lineage for DAR membership must be bloodline descent.");
  check("t179 #5: Step 0's 'DAR Ancestor Search' link points to DAR's Research page while services.dar.org is down", /<a href="https:\/\/www\.dar\.org\/research"[^>]*>DAR Ancestor Search/.test(H("guides/lineage-proof-roadmap")) && !H("guides/lineage-proof-roadmap").includes("services.dar.org/Public/DAR_Research/search/?Tab_ID=1"));
  check("t179 #6: the worksheet page no longer says other states fall back to general advice; it names the CDC and FamilySearch pages",
    !mat.includes("falls back to general advice") && mat.includes("For any other state it points you to the CDC's Where to Write for Vital Records page and the FamilySearch Research Wiki page for that state."));
  for (const w of [390, 1280]) {
    const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    pg.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`t179 ${w}: ${m.text()}`); });
    await pg.goto(`${BASE}/guides/lineage-proof-roadmap/`);
    const r = await pg.evaluate((F) => { const p = [...document.querySelectorAll("main p, main li")].find((x) => x.textContent.includes(F)); return { found: !!p, text: p?.textContent.replace(/\s+/g, " ").trim() || "", grs: document.querySelector('main a[href="https://www.dar.org/research"]')?.textContent || "" }; }, FEE);
    check(`t179 (${w}px): Roadmap shows the new fee sentence and the GRS link`, r.found && r.text.includes(ASK) && /DAR Ancestor Search/.test(r.grs), JSON.stringify(r).slice(0, 300));
    await pg.locator('main a[href="https://www.dar.org/research"]').first().scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL179, `roadmap-grs-link-${w}.png`), fullPage: false });
    await pg.getByText(FEE).first().scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL179, `roadmap-fee-${w}.png`), fullPage: false });
    await cx.close();
  }
}

// ---- t180: dar-gen-1-3 wording says "complete dates and places" in all three places; fee sentence is the owner's t180 wording ----
{ const T = (p) => readFileSync(join(DIST, p, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g," ").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const se = T("guides/substitute-evidence"), rd = T("guides/lineage-proof-roadmap"), lm = T("tools/lineage-matrix");
  check("t180 #2: generations 1 to 3 need 'complete dates and places' on Substitute Evidence, the Roadmap table and the worksheet page; 'birth and death' wording gone from those three sentences",
    se.includes("Generations 1 to 3 are different: DAR expects complete dates and places for you, your parents and your grandparents.") && rd.includes("Generations 1–3 Complete dates and places for each person") && lm.includes("Generations 1 to 3 need complete dates and places, since DAR asks for them for those generations.")
    && !/birth and death dates and places|places of birth and death for each person|need birth and death evidence/.test(se + rd + lm));
  check("t180 #1: Roadmap fee sentence is exactly the owner's t180 wording; the t179 'add their own' wording stays out of it", rd.includes("DAR requires an application fee plus first-year dues.") && rd.includes("Ask your chapter registrar for current amounts.") && !/add their own/.test(rd));
}

// ---- t182: accuracy batch 2 (census/enslaved, SAR loyalty, SAR proof, trees, DAR 18+, 1820 act, signatures, service source, bracket wording, Step 0, other societies, SAR print) ----
{ const REL182 = join(ROOT, "qa/release-logs/t182"); mkdirSync(REL182, { recursive: true });
  const T = (p) => readFileSync(join(DIST, p, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<sup[\s\S]*?<\/sup>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").replace(/ ([.,;:)])/g, "$1");
  const claims = new Map(JSON.parse(readFileSync(join(ROOT, "manifest/claims.json"), "utf8")).claims.map((c) => [c.claim_id, c]));
  const CEN = "The 1850 and 1860 free-population schedules name each household member; enslaved people were counted on separate schedules, generally without names.";
  const se = T("guides/substitute-evidence"), cb = T("guides/census-bridge"), pl = T("guides/patriot-or-loyalist"), rd = T("guides/lineage-proof-roadmap"), fq = T("faq"), pf = T("guides/read-pension-file"), ap = T("guides/application-problems");
  const all = ["", "faq", "guides/substitute-evidence", "guides/census-bridge", "guides/lineage-proof-roadmap", "tools/lineage-matrix", "guides/patriotic-service"].map(T).join(" ");
  check("t182 #1: no page says SAR uses 'the same period'; SAR's dates (19 April 1775 to 25 November 1783) and the Step 1 note stay", !/same period/i.test(all) && T("tools/lineage-matrix").includes("SAR accepts patriotic service rendered between 19 April 1775 and 25 November 1783.") && T("tools/lineage-matrix").includes("SAR's Step 1 page gives 26 November"));
  check("t182 #2: Substitute Evidence and Census Bridge use the owner's 1850/1860 sentence; 1870 kept (NARA); 'name everyone' and 'Names every household member' gone", se.includes(CEN) && cb.includes(CEN) && se.includes("The 1870 census names every household member.") && !/censuses name everyone|Names every household member/.test(se + cb)
    && claims.get("nara-1850-free-names")?.source_url === "https://www.archives.gov/research/census/1850" && claims.get("nara-1870-every")?.source_url === "https://www.archives.gov/research/census/1870");
  check("t182 #3: Patriot or Loyalist quotes SAR's GCP §2.5000 next to DAR's last-act rule; the opening no longer implies one rule", pl.includes("SAR's Genealogy Committee Policies say activity disloyal to the American cause of Independence \"disqualifies service prior to the act of disloyalty.\"") && pl.includes("Lineage societies look at which side your ancestor ended up on, not only at one act of service, and DAR and SAR each have their own rule.") && !pl.includes("A lineage society cares"));
  check("t182 #4: Roadmap SAR 'What has to be proven?' uses the APG sentence and keeps family tradition (sourced)", rd.includes("All names, dates and places on the application must be proven; family tradition about service is not proof"));
  check("t182 #5: FAQ separates undocumented trees (SAR GCP §3.5006(4)) from the unchanged DAR genealogy wording", fq.includes("Online or other undocumented family trees are a separate case: SAR doesn't accept undocumented family trees or GEDCOM files as evidence.") && fq.includes("A family genealogy may be acceptable for a particular person or generation if it meets DAR's standards"));
  check("t182 #6: FAQ says DAR is open to women 18 or older", fq.includes("DAR is open to women 18 or older who can prove they descend from an ancestor who aided in achieving American independence."));
  check("t182 #7: pension timeline 1820 row uses the owner's M804 wording; 'Added proof of financial need' gone", pf.includes("Required a certified schedule of estate and income (the 1818 law already limited pensions to veterans in need)") && !pf.includes("Added proof of financial need"));
  check("t182 #8: Application Returned has 'New applications' (full list) and 'Supplementals' (APG sentence)", /New applications: SAR's application guide lists signatures from the applicant, two sponsors, the State Registrar and the State Secretary\./.test(ap) && ap.includes("Supplementals: SAR's application guide says") && ap.includes("\"A supplemental application only requires the signatures of the applicant and the State Registrar.\""));
  check("t182 #9: service-source checklist item uses the owner's wording", ap.includes("Service source is an original record, an acceptable published transcription, or a qualifying official record copy; SAR doesn't accept unpublished transcriptions or abstracts of legal documents posted online."));
  check("t182 #10: Census Bridge drops 'A real father keeps appearing'", cb.includes("A household that keeps showing a child of the right age stays a candidate; matching age brackets don't identify the child or prove the relationship.") && !cb.includes("A real father"));
  check("t182 #11/#12a/#12b: Roadmap Step 0 softened; DAR other-societies sentence; SAR print-and-give sentence", rd.includes("If you don't know your patriot yet, start with yourself and work back one generation at a time; a name found in a patriot database is a lead until your documented line connects to it.") && !rd.includes("Everything else in this guide depends")
    && rd.includes("DAR doesn't accept another hereditary society's application, such as a brother's SAR application, as proof.") && rd.includes("For SAR, completing the online form isn't submitting it: print the application and give it to your chapter registrar."));
  for (const w of [390, 1280]) {
    const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    pg.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`t182 ${w}: ${m.text()}`); });
    for (const [path, txt, name] of [["guides/substitute-evidence", CEN.slice(0, 40), "substitute-census"], ["guides/patriot-or-loyalist", "disqualifies service prior", "loyalist-sar-rule"], ["guides/application-problems", "Supplementals:", "returned-signatures"], ["guides/read-pension-file", "certified schedule of estate", "pension-1820"]]) {
      await pg.goto(`${BASE}/${path}/`); const loc = pg.getByText(txt, { exact: false }).first();
      const ok = await loc.count() > 0; if (ok) { await loc.scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL182, `${name}-${w}.png`) }); }
      const ov = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      check(`t182 (${w}px): ${path} shows the new text without horizontal overflow`, ok && !ov);
    }
    await cx.close();
  }
}

// ---- t184: accuracy batch 3 ----
{ const REL184 = join(ROOT, "qa/release-logs/t184"); mkdirSync(REL184, { recursive: true });
  const T = (p) => readFileSync(join(DIST, p, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<sup[\s\S]*?<\/sup>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").replace(/ ([.,;:)])/g, "$1");
  const rbs = T("guides/records-by-state"), se = T("guides/substitute-evidence"), ap = T("guides/application-problems"), ps = T("guides/patriotic-service"), bl = T("guides/bounty-land-warrants"), wp = T("tools/widow-pension-checker"), lm = T("tools/lineage-matrix");
  check("t184 #1: Records by State says what LVA has online and that certificate files/registers are on microfilm, not online", rbs.includes("The Library of Virginia's online collection consists of images of application files for military bounty land.") && rbs.includes("The certificate files and registers have not been digitized, but they are available on microfilm.") && !rbs.includes("certificate files online"));
  check("t184 #2: Substitute Evidence adds the owner's SAR record-copy sentence after NSCDA's other-societies advice", /Use the documents they cite, not the summary\. For SAR, qualifying official DAR, C\.A\.R\. and SAR record copies can be accepted as evidence\./.test(se));
  check("t184 #3: the no-slashes item is DAR-only and SAR's slashes/nickname rule follows", ap.includes("DAR only: DAR says its fields take no slashes") && ap.includes("SAR's application guide differs: use slashes to show other spellings of a name, and put any nickname you enter in quotation marks."));
  check("t184 #4: Patriotic Service petitions row quotes SAR's GCP §2.3002", ps.includes("SAR: \"Petitions on any subject can be accepted,\" including the relationship between church and state, from petitioners recognizing the authority of revolutionary governments"));
  check("t184 #5: Bounty Land step 4 is the owner's wording; the old 'Log any mismatch' step is gone", bl.includes("Don't assume the family moved to the bounty land; many veterans sold their warrants. Flag a conflict only if records give incompatible residences or identities.") && !bl.includes("Log any mismatch between the land and the family's known home"));
  check("t184 #6: widow checker says 'the major federal widow pension and bounty-land laws from 1836 to 1878' and no longer 'each federal ... law from 1836 to 1878'", wp.includes("the major federal widow pension and bounty-land laws from 1836 to 1878") && !wp.includes("each federal widow pension and bounty-land law from 1836 to 1878"));
  check("t184 #7: worksheet page says Virginia did not systematically record … before 1853; many pre-1853 marriage records survive", lm.includes("Virginia did not systematically record births, marriages and deaths statewide before 1853; many pre-1853 marriage records survive,"));
  check("t184 #8: Application Returned asks to review gaps with the registrar instead of clearing every gap", (ap.match(/Review each gap with your registrar; a blank box isn't automatically a defect\. Resolve real conflicts in writing and keep the conflicting evidence\./g) || []).length === 1 && ap.includes("Then: run the Lineage Evidence Matrix report and review each gap with your registrar.") && !ap.includes("clear every gap and conflict it lists"));
  check("t184 #9: 'Service questioned' (unrecognized source) says the record must name your patriot and show qualifying service", ap.includes("The record must name your patriot and show qualifying service, not just exist; DAR says the source must be found and confirmed as accurate"));
  const links = [];
  for (const f of ["guides/lineage-proof-roadmap", "guides/application-problems", "guides/same-name", "guides/records-by-state", "walkthroughs"]) {
    const h = readFileSync(join(DIST, f, "index.html"), "utf8");
    for (const m of h.matchAll(/<a [^>]*href="(https:\/\/www\.dar\.org\/discover\/become-member\/chapter-locator|https:\/\/www\.sar\.org\/find-your-contact\/)"[^>]*>([^<]*)/g)) links.push([f, m[1], m[2]]);
  }
  check("t184 #10: every chapter-locator / SAR contact link names its destination in the visible text", links.length > 0 && links.every(([, u, x]) => u.includes("chapter-locator") ? /DAR Chapter Locator|DAR — Chapter Locator/.test(x) : /Find Your Local Society Contact/.test(x)), JSON.stringify(links.filter(([, u, x]) => !(u.includes("chapter-locator") ? /DAR Chapter Locator|DAR — Chapter Locator/.test(x) : /Find Your Local Society Contact/.test(x)))));
  for (const w of [390, 1280]) {
    const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage();
    pg.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`t184 ${w}: ${m.text()}`); });
    for (const [path, txt, name] of [["guides/records-by-state", "have not been digitized", "lva-microfilm"], ["guides/application-problems", "DAR only:", "returned-dar-only"], ["guides/patriotic-service", "Petitions on any subject", "petitions-sar"], ["guides/bounty-land-warrants", "many veterans sold their warrants", "bounty-step4"], ["guides/lineage-proof-roadmap", "DAR Chapter Locator", "roadmap-locator"]]) {
      await pg.goto(`${BASE}/${path}/`); const loc = pg.getByText(txt, { exact: false }).first();
      const ok = await loc.count() > 0; if (ok) { await loc.scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL184, `${name}-${w}.png`) }); }
      const ov = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      check(`t184 (${w}px): ${path} shows the new text without horizontal overflow`, ok && !ov);
    }
    await cx.close();
  }
}

// ---- t185: bounty-land In Short line, widow 'major laws' wording, Virginia tool notes ----
{ const T = (p) => readFileSync(join(DIST, p, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<sup[\s\S]*?<\/sup>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/ ([.,;:)])/g, "$1");
  check("t185 #1: Bounty Land In Short 'Then' line matches step 4", T("guides/bounty-land-warrants").includes("Then: if records give incompatible residences or identities, flag the conflict in the Lineage Evidence Matrix.") && !T("guides/bounty-land-warrants").includes("log any mismatch"));
  const wp = T("tools/widow-pension-checker"), home = T("");
  check("t185 #2: widow limits note and home card say 'the major federal widow pension…'; no 'each federal widow' wording left", wp.includes("the date rules in the major federal widow pension and bounty-land laws, as the National Archives describes them") && home.includes("Compare a widow's marriage date and her husband's service with the major federal widow pension laws.") && !/each federal widow/.test(wp + home));
  const pj = readFileSync(join(DIST, "assets/js/places.js"), "utf8");
  check("t185 #3: worksheet Virginia notes say 'did not systematically record … before 1853' and the marriage note says many pre-1853 marriage records survive",
    pj.includes("Virginia did not systematically record births statewide before 1853") && pj.includes("Virginia did not systematically record deaths statewide before 1853") && pj.includes("Virginia did not systematically record marriages statewide before 1853; many pre-1853 marriage records survive.") && !/Virginia (had no statewide recording|did not record (deaths|marriages) statewide)/.test(pj));
}

// ---- t191: analytics disclosure, accurate "nothing is sent" wording, 'based on that person's era', beacon blocked in tests ----
{ const T = (p) => readFileSync(join(DIST, p, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<sup[\s\S]*?<\/sup>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;|&apos;|&rsquo;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
  const priv = T("privacy");
  check("t191 #1a: Privacy has the owner's Web Analytics line (first sentence only; no cookie/cross-site sentence without a word-for-word Cloudflare quote)", priv.includes("The site uses Cloudflare Web Analytics to count page visits.") && !/doesn't track you across other websites/.test(priv));
  const all = ["", "faq", "privacy", "about", "tools/widow-pension-checker", "tools/lineage-matrix", "walkthroughs"].map((p) => [p, T(p)]);
  const bad = all.filter(([, t]) => /Nothing is sent anywhere|nothing is sent anywhere|Free; nothing leaves your browser|nothing uploaded to a server|adds two small features/.test(t)).map(([p]) => p || "/");
  check("t191 #1b: no blanket 'nothing is sent / nothing leaves' wording; the typed-data promises remain", bad.length === 0 && T("tools/widow-pension-checker").includes("Nothing you type is sent anywhere.") && T("tools/lineage-matrix").includes("Nothing you type is sent anywhere.") && T("tools/lineage-matrix").includes("none of it is sent anywhere") && T("faq").includes("so none of it is uploaded to a server.") && T("").includes("What you type into the tools stays in your own browser."), JSON.stringify(bad));
  const walk = (d) => rd0(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".html") ? [join(d, e.name)] : []);
  const files = walk(DIST); const old4 = files.filter((f) => readFileSync(f, "utf8").includes("fitted to that person's era and state") || readFileSync(f, "utf8").includes("fitted to that person&#39;s era and state")).map((f) => f.slice(DIST.length));
  check("t191 #4: 'fitted to that person's era and state' is gone; worksheet page and walkthroughs say 'based on that person's era and state'", old4.length === 0 && T("tools/lineage-matrix").includes("based on that person's era and state") && T("walkthroughs").includes("based on that person's era and state"), JSON.stringify(old4));
  // #3: a page that tries to load the beacon and post to /cdn-cgi/rum gets both requests aborted before they reach the network.
  const cx = await browser.newContext(); const pg = await cx.newPage(); const done = [];
  pg.on("requestfinished", (r) => { if (isBeacon(r.url())) done.push(r.url()); });
  await pg.goto(`${BASE}/`);
  await pg.evaluate(async () => { const s = document.createElement("script"); s.src = "https://static.cloudflareinsights.com/beacon.min.js"; document.body.append(s); try { await fetch("/cdn-cgi/rum?", { method: "POST", body: "{}" }); } catch {} await new Promise((r) => setTimeout(r, 800)); });
  const { blocked } = await import("./lib/block-beacon.mjs"); await cx.close();
  check("t191 #3: the test browser aborts static.cloudflareinsights.com and /cdn-cgi/rum (no beacon request completes)", done.length === 0 && blocked.some((u) => u.includes("static.cloudflareinsights.com")) && blocked.some((u) => u.includes("/cdn-cgi/rum")), JSON.stringify({ done, blocked: blocked.slice(-2) }));
}

// ---- t193 (the owner "t192"): new guide "Should You Hire A Pro?" and the Privacy cookie line ----
{ const REL193 = join(ROOT, "qa/release-logs/t193"); mkdirSync(REL193, { recursive: true });
  const raw = (p) => readFileSync(join(DIST, p, "index.html"), "utf8");
  const T = (p) => raw(p).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<sup[\s\S]*?<\/sup>/g, "").replace(/<span class="sr-only">[^<]*<\/span>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;|&apos;|&rsquo;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").replace(/ ([.,;:])/g, "$1");
  const h = raw("guides/hire-a-pro"), t = T("guides/hire-a-pro");
  check("t193: /guides/hire-a-pro/ is built with the guide layout (h1, Guide 11 of 13, In Short, glossary, What to do next, Sources with Last checked)",
    /<h1[^>]*>Should You Hire A Pro\?<\/h1>/.test(h) && /Guide 11 of 13 · Sources last checked \d{4}-\d{2}-\d{2}/.test(h) && h.includes('data-in-short') && h.includes('<details class="defs"') && /<h2 id="what-to-do-next">/.test(h) && /<h2 id="sources">Sources<\/h2>/.test(h) && (h.match(/Last checked \d{4}-\d{2}-\d{2}/g) || []).length >= 10);
  check("t193: every section heading is the owner's, in Title Case", ["The Short Answer", "Start With The Societies' Own Help", "Signs A Pro Might Be Worth It", "What A Pro Can And Can't Do", "What It Costs", "How To Find A Qualified Pro", "The Smart Order: Free First, Paid When Stuck", "Bring Your Work With You", "Suggestions Welcome"].every((x) => new RegExp(`<h2 id="[^"]+">${x.replace(/[?:.]/g, "\\$&").replace(/'/g, "(?:'|&#39;)")}</h2>`).test(h)));
  check("t193: 'Questions to ask before you hire:' stays a list lead-in paragraph (not a heading), followed by its five questions", /<p>Questions to ask before you hire:<\/p>\s*<ul>/.test(h) && ["Have you worked on DAR or SAR applications?", "Do you know the records in my patriot's state?", "What will it cost, and is there a limit on hours?"].every((q) => t.includes(q)));
  check("t193: the owner's key sentences are on the page word for word, each [S#] rendered as a source marker (no raw [S#] left)", [
    "You may not need to pay anyone.", 'DAR: DAR says, "A member will help guide you through completing and submitting your DAR membership application."',
    "SAR: the chapter registrar is often your local contact, who guides you through the application and can review what you've gathered.",
    'SAR also says: "State SAR Societies have genealogical helpers who assist potential members with application preparation."',
    "About $15: copies from the SAR Library start at a $15 donation for the first 25 pages.", "The DAR Library's search service charges $50 an hour for DAR members and $75 for non-members.",
    "A genealogy accrediting body says many charge between $50 and $200 per hour.", "the Mayflower Society lists $5,000 for research and putting your application together.",
    "Board for Certification of Genealogists (BCG): awards the Certified Genealogist credential; its directory lists Board-Certified Genealogists.",
    "Association of Professional Genealogists (APG): a professional organization representing more than 2,000 members, with a searchable directory. Membership is not the same as a credential.",
    "Three organizations keep directories, and they mean different things:", 'The worksheet\'s best label is "Evidence Entered — Review Required."',
    "the society decides what it will and won't accept as proof, \"so there's never a guarantee.\""].every((x) => t.includes(x)) && !/\[S\d+\]|\[\[claim:/.test(h));
  check("t193: APG's directory is linked, and contact@patriotinlays.com is a mailto link like the Contact page", h.includes('href="https://www.apgen.org/directory"') && /<a href="mailto:contact@patriotinlays\.com">contact@patriotinlays\.com<\/a>/.test(h) && /<a href="mailto:contact@patriotinlays\.com">/.test(raw("contact")));
  check("t193: listed with the other guides (home list, worksheet Related guides, guide 10's Next guide, sitemap); canonical is the apex",
    raw("").includes('<a class="guide-title" href="/guides/hire-a-pro/">Should You Hire A Pro?</a>') && /Related guides:[\s\S]{0,600}href="\/guides\/hire-a-pro\/"/.test(raw("tools/lineage-matrix"))
    && /Next guide: <a href="\/guides\/hire-a-pro\/">/.test(raw("guides/application-problems")) && readFileSync(join(DIST, "sitemap.xml"), "utf8").includes("<loc>https://patriotinlays.com/guides/hire-a-pro/</loc>")
    && h.includes('<link rel="canonical" href="https://patriotinlays.com/guides/hire-a-pro/">') && (raw("").match(/class="guide-title"/g) || []).length === 13);
  const priv = T("privacy"), pH = raw("privacy");
  check("t193 #2: Privacy says 'Cloudflare Web Analytics doesn't use cookies to collect usage metrics.' right after the page-visits line, sourced to Cloudflare's Web Analytics page",
    priv.includes("The site uses Cloudflare Web Analytics to count page visits. Cloudflare Web Analytics doesn't use cookies to collect usage metrics.") && pH.includes('href="https://www.cloudflare.com/web-analytics/"') && !/the site doesn't use cookies/i.test(priv));
  for (const w of [390, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    await pg.goto(`${BASE}/guides/hire-a-pro/`); const ov = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await pg.screenshot({ path: join(REL193, `hire-a-pro-top-${w}.png`) });
    await pg.locator("#what-it-costs").scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL193, `hire-a-pro-costs-${w}.png`) });
    await pg.goto(`${BASE}/privacy/`); await pg.getByText("doesn't use cookies to collect usage metrics").first().scrollIntoViewIfNeeded(); await pg.screenshot({ path: join(REL193, `privacy-cookie-line-${w}.png`) });
    check(`t193 (${w}px): the new guide renders without horizontal overflow or page errors`, !ov && errs.length === 0, errs.join(" | ")); await cx.close(); }
}

// ---- Round 5 (Dec 24, 2026): typography, dates, footnotes, footer, home line, patriot list, one explanation per widow law ----
{ const raw = htmlFiles.map((f) => [f.slice(DIST.length), readRaw(f, "utf8")]);
  const M = "(?:January|February|March|April|May|June|July|August|September|October|November|December)"; const dateRe = new RegExp(`\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b${M} \\d{1,2}, \\d{4}|\\b\\d{1,2} ${M} \\d{4}`);
  const bare = raw.filter(([, h]) => dateRe.test(h.slice(h.indexOf("<body")).replace(/<(script|style|option|textarea|time)\b[\s\S]*?<\/\1>/g, "").replace(/<span class="url">[^<]*<\/span>/g, "").replace(/<[^>]+>/g, "\u0001"))).map(([p]) => p);
  const badTime = raw.flatMap(([p, h]) => [...h.matchAll(/<time datetime="([^"]*)">([^<]*)<\/time>/g)].filter((m) => !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(m[1]) || !m[2].includes(m[1].slice(0, 4))).map((m) => `${p} ${m[0]}`));
  check("Round 5: every full date in page text is wrapped in <time> with a valid datetime, and none is nested inside an attribute", bare.length === 0 && badTime.length === 0 && raw.every(([, h]) => !/="[^"]*<time/.test(h) && !/<title>[^<]*<time/.test(h)), [...bare, ...badTime].slice(0, 4).join(" | "));
  const supBad = raw.filter(([, h]) => /\s<sup>/.test(h) || /<\/sup>\s*<sup>/.test(h)).map(([p]) => p);
  check("Round 5: no space before a footnote marker, and neighboring markers share one <sup>", supBad.length === 0 && raw.some(([, h]) => /\]<\/a><a href="#src-/.test(h)), supBad.slice(0, 4).join(" "));
  check("Round 5: only the FAQ page's <main> has class faq", raw.filter(([, h]) => /<main[^>]*class="faq"/.test(h)).map(([p]) => p).join() === "/faq/index.html");
  check("Round 5: the 1878 act is cited from its first page everywhere (20 Stat. 27); no '20 Stat. 29' or '20 Stat. 28' is left", raw.every(([, h]) => !/20 Stat\. 2[89]/.test(h)) && !/20 Stat\. 2[89]/.test(readRaw(join(ROOT, "src/tools/tool-a.js"), "utf8") + readRaw(join(ROOT, "manifest/claims.json"), "utf8") + readRaw(join(ROOT, "qa/walkthroughs/outputs.json"), "utf8")));
  const lm = readFileSync(join(DIST, "tools/lineage-matrix/index.html"), "utf8").replace(/<sup>[\s\S]*?<\/sup>/g, "").replace(/<[^>]+>/g, "").replace(/&#39;/g, "'"); const n = (x) => lm.split(x).length - 1;
  check("Round 5: the worksheet page gives SAR's census rule once and the 13-state list once, with no spliced '., and' sentence", n("accept 1850, 1860 and 1870 census households") === 1 && n("Connecticut, Delaware, Georgia, Maryland") === 1 && !/\.\s*, and/.test(lm), `${n("accept 1850, 1860 and 1870 census households")} ${n("Connecticut, Delaware, Georgia, Maryland")}`);
  for (const w of [390, 820, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); await pg.goto(`${BASE}/`);
    const h = await pg.evaluate(() => { const mid = (r) => (r.left + r.right) / 2; const lines = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); const m = new Map(); for (const r of rg.getClientRects()) { const k = Math.round(r.top / 4); const o = m.get(k) || { left: 1e9, right: 0 }; m.set(k, { left: Math.min(o.left, r.left), right: Math.max(o.right, r.right) }); } return [...m.values()]; };
      const p = document.querySelector("footer.site p"), d = document.querySelector("[data-diy]"); const pl = lines(p); const rows = new Map(); for (const a of document.querySelectorAll("footer.site a")) { const r = a.getBoundingClientRect(); const k = Math.round(r.top); const o = rows.get(k) || { left: 1e9, right: 0 }; rows.set(k, { left: Math.min(o.left, r.left), right: Math.max(o.right, r.right) }); }
      const cards = [...document.querySelectorAll("[data-start-card]")].map((c) => [c.querySelector("h2"), c.querySelector("p"), c.querySelector("a.button-link")].map((e) => Math.round(e.getBoundingClientRect().top)));
      const bh = [...document.querySelectorAll("[data-start-card] a.button-link")].map((e) => Math.round(e.getBoundingClientRect().height)); const nav = document.querySelector("nav.top").getBoundingClientRect(), logo = document.querySelector("header.site img.logo").getBoundingClientRect();
      return { pOff: Math.max(...pl.map((r) => Math.abs(mid(r) - document.documentElement.clientWidth / 2))), linkOff: Math.max(...[...rows.values()].map((r) => Math.abs(mid(r) - document.documentElement.clientWidth / 2))), last: Math.round(pl.at(-1).right - pl.at(-1).left), first: Math.round(pl[0].right - pl[0].left),
        diy: d.textContent, href: d.querySelector("a").getAttribute("href"), diyPrev: d.previousElementSibling.tagName, diyNext: d.nextElementSibling.matches("[data-independent]"), cards, bh, twoRows: nav.top >= logo.bottom, sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    check(`Round 5 (${w}px): footer links and disclaimer are centered, with no one-word last line`, h.pOff <= 2 && h.linkOff <= 2 && h.last >= h.first * 0.5, JSON.stringify({ pOff: h.pOff, linkOff: h.linkOff, last: h.last, first: h.first }));
    check(`Round 5 (${w}px): the owner's do-it-yourself line sits directly under the home heading and links to the hiring guide`, h.diy === "A free do-it-yourself guide. We don't do research for hire. If you want a pro, here's how to choose one." && h.href === "/guides/hire-a-pro/" && h.diyPrev === "H1" && h.diyNext, JSON.stringify(h.diy));
    check(`Round 5 (${w}px): logo row then menu row${w >= 760 ? "; card titles, text and buttons line up across the row" : ""}; no sideways scroll`, h.twoRows && h.sw <= h.iw && (w < 760 || ([0, 1, 2].every((i) => h.cards.every((c) => Math.abs(c[i] - h.cards[0][i]) <= 1)) && new Set(h.bh).size === 1)), JSON.stringify({ cards: h.cards, bh: h.bh }));
    await cx.close(); }
  { const cx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const pg = await cx.newPage(); await pg.goto(`${BASE}/tools/lineage-matrix/`);
    const opts = (sel) => pg.$$eval(`${sel} option`, (os) => os.map((o) => o.textContent)); await pg.click("[data-load-example]"); const pat = await opts("#pat-state"), gen = await opts("select[id^=state-]"); const val = await pg.$eval("#pat-state", (e) => e.value);
    const want = ["Connecticut", "Delaware", "Georgia", "Maryland", "Massachusetts", "New Hampshire", "New Jersey", "New York", "North Carolina", "Pennsylvania", "Rhode Island", "South Carolina", "Vermont", "Virginia", "Continental / no single state", "France", "Spain (Gálvez, or Louisiana)"];
    check("Round 5: the patriot list shows the 13 states and colonies, Vermont, Continental, France and Spain (no Alaska or Hawaii); the example still loads Virginia; later generations keep 50 states plus DC", JSON.stringify(pat.slice(1)) === JSON.stringify(want) && val === "VA" && ["Alaska", "Hawaii", "District of Columbia", "Texas"].every((x) => gen.includes(x)) && new Set(gen).size === 52, `${pat.length} ${new Set(gen).size} ${val}`);
    const adv = async (state, kind = "") => { await pg.evaluate(([s, k]) => localStorage.setItem("pi.toolB.v1", JSON.stringify({ version: 1, patriot: { name: "", state: s, unit: "", kind: k, start: "1777", end: "1779", gen: "2" }, generations: [{ gen: 1, living: true, cells: [] }, { gen: 2, born: "1750", cells: [] }] })), [state, kind]); await pg.goto(`${BASE}/tools/lineage-matrix/`);
      const v = await pg.$eval("#pat-state", (e) => [e.value, e.selectedOptions[0]?.textContent]); await pg.goto(`${BASE}/tools/lineage-matrix/report/`); return { v, t: await pg.$eval("[data-report]", (e) => e.textContent) }; };
    const tx = await adv("TX"), co = await adv("CONT"), fr = await adv("FRANCE"), sp = await adv("SPAIN", "galvez_troops");
    check("Round 5: a modern state saved earlier stays selected and labelled as the saved answer (nothing is lost)", tx.v[0] === "TX" && tx.v[1] === "Texas (your saved answer)" && /Texas/.test(tx.t), JSON.stringify(tx.v));
    check("Round 5: Continental, France and Spain get matching records advice, never a state-archive note", /M881/.test(co.t) && [fr, sp].every((x) => /French and Spanish records/.test(x.t)) && [co, fr, sp].every((x) => !/no verified (guide|source) yet (for|on when) (Continental|France|Spain)|Vital Records in (Continental|France|Spain)|records in (Continental|France|Spain)/.test(x.t)) && fr.v[0] === "FRANCE" && sp.v[0] === "SPAIN" && co.v[0] === "CONT" && /Continental \/ no single state/.test(co.t), JSON.stringify([co.v, fr.v, sp.v]));
    await pg.goto(`${BASE}/tools/widow-pension-checker/`); await pg.click("[data-load-example]");
    const rows = await pg.$$eval("[data-out=widow] tbody tr", (trs) => trs.map((tr) => ({ law: tr.cells[0].textContent, badge: tr.cells[1].querySelector(".badge").textContent, expl: [...tr.cells[1].querySelectorAll(".small")].map((e) => e.textContent), all: tr.textContent })));
    const pageText = await pg.textContent("main"); const out = rows.filter((x) => /^Ruled out/.test(x.badge));
    check("Round 5: each widow-law row has one explanation, and a ruled-out row never says both 'No action needed' and 'search anyway'", rows.length === 7 && rows.every((x) => x.expl.length <= 1 && !x.expl.some((t) => t.startsWith("Ruled out") || t.startsWith("Still possible"))) && out.length === 3 && out.every((x) => x.expl.length === 1 && /search the pension index anyway/.test(x.all)) && !/No action (is )?needed|Ruled out as you typed it/.test(pageText), JSON.stringify(rows.map((x) => [x.badge, x.expl])).slice(0, 700));
    await cx.close(); } }

// ---- Round 6 (Dec 24, 2026): fees and review times, five FAQ answers, Other Lineage Societies guide, two hiring prices ----
{ const raw6 = (p) => readFileSync(join(DIST, p, "index.html"), "utf8");
  const T6 = (p) => raw6(p).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<h2 id="sources">[\s\S]*$/, "").replace(/<sup[\s\S]*?<\/sup>/g, "").replace(/<span class="sr-only">[^<]*<\/span>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").replace(/ ([.,;:])/g, "$1");
  const fq = T6("faq"), rd = T6("guides/lineage-proof-roadmap"), ol = T6("guides/other-lineage-societies"), hp = T6("guides/hire-a-pro"), all = [fq, rd, ol, hp].join(" ");
  check("Round 6: the FAQ has the five new answers, and the old 'Does this site search records' answer is folded into one of them", ["What Do DAR And SAR Applications And Membership Cost?", "How Long Does Approval Take?", "Should I Join DAR, SAR Or Both, And What About C.A.R.?", "What If My Patriot Isn't In The DAR Or SAR Database Yet?", "Can This Site Do The Research For Me, And Where Should I Go If I Want Help?"].every((q) => fq.includes(q)) && !fq.includes("Does This Site Search Records For Me") && fq.includes("This site also isn't affiliated with DAR, SAR or any lineage society"));
  for (const [n, t] of [["FAQ", fq], ["Roadmap", rd]]) check(`Round 6 cautions (${n}): DAR's six weeks is undated and sits with the outage; $75 (never $150) for DAR; 'DAR chapters list' $52; SAR's 2024 manual matches its FAQ; the C.A.R. waiver with its dates and age`,
    /about six weeks/i.test(t) && /isn't dated/.test(t) && /November 13, 2026/.test(t) && /with no return date/.test(t) && /\$75/.test(t) && /DAR chapters list/.test(t) && /\$52/.test(t) && !/DAR[^.]{0,40}\$150/.test(t.replace(/\| /g, "").replace(/Application fee \$75 \$150/, "")) && /2024/.test(t) && /FAQ gives the same/.test(t) && /August 1, 2026 and June 30, 2027/.test(t) && /22 or younger/.test(t));
  for (const [n, t] of [["FAQ", fq], ["new guide", ol]]) check(`Round 6 cautions (${n}): C.A.R. dues rise January 1, 2027 ($20 to $30), and the $35 starting cost is flagged to recheck`, /\$20 if paid by December 31, 2026,? and \$30 from January 1, 2027/.test(t) && /\$35/.test(t) && /(check the starting cost again|confirm it) before/.test(t));
  check("Round 6: hiring guide prices: Mayflower $5,000, or $125/$150 an hour with a 10-hour minimum; SAR 'about $30–$50 an hour; confirm first'; the old prices are gone from the site", hp.includes("$5,000") && hp.includes("$125 for members and $150 for non-members, with a 10-hour minimum") && hp.includes("SAR is about $30–$50 an hour; confirm first") && !/\$2,500|\$3,250/.test(htmlFiles.map((f) => readFileSync(f, "utf8")).join(" ")) && !/\$35 for non-members/.test(all));
  check("Round 6: the Other Lineage Societies guide covers all five, with the key rules", ["Mayflower Society", "Colonial Dames (NSCDA)", "Society Of The Cincinnati", "Children Of The American Revolution (C.A.R.)", "Sons Of The Revolution (SR)"].every((x) => ol.includes(x)) && /before July 5, 1776/.test(ol) && /By invitation:/.test(ol) && /Usually one member per officer/.test(ol) && /principles of primogeniture/.test(ol) && /up to three members per officer/.test(ol) && /is not the Sons of the American Revolution \(SAR\)/.test(ol) && /are stricter than the SAR\/DAR/.test(ol) && /Guide 12 of 13/.test(ol));
  check("Round 6: the new guide is wired in: home list (13 guides), hiring guide's Next guide, worksheet Related guides, FAQ, sitemap, canonical", (raw6("").match(/class="guide-title"/g) || []).length === 13 && /Next guide: <a href="\/guides\/other-lineage-societies\/">/.test(raw6("guides/hire-a-pro")) && raw6("tools/lineage-matrix").includes('href="/guides/other-lineage-societies/"') && raw6("faq").includes('href="/guides/other-lineage-societies/"') && readFileSync(join(DIST, "sitemap.xml"), "utf8").includes("<loc>https://patriotinlays.com/guides/other-lineage-societies/</loc>") && raw6("guides/other-lineage-societies").includes('<link rel="canonical" href="https://patriotinlays.com/guides/other-lineage-societies/">'));
  check("Rounds 6 and 7: no page still says 11 or 12 guides", htmlFiles.every((f) => !/\b1[12] guides|All 1[12] Guides|of 1[12] ·/i.test(readFileSync(f, "utf8"))));
  const ids6 = new Set([...raw6("faq").matchAll(/ id="([^"]+)"/g), ...raw6("guides/lineage-proof-roadmap").matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  check("Round 6: links to a section of the FAQ or the Roadmap land on a real heading", [...raw6("guides/other-lineage-societies").matchAll(/href="\/faq\/#([^"]+)"/g), ...raw6("faq").matchAll(/href="\/guides\/lineage-proof-roadmap\/#([^"]+)"/g)].every((m) => ids6.has(m[1])));
  for (const w of [390, 820, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); const bad = [];
    for (const u of ["/guides/other-lineage-societies/", "/faq/", "/guides/lineage-proof-roadmap/", "/guides/hire-a-pro/"]) { await pg.goto(BASE + u); if (await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth)) bad.push(u); }
    check(`Round 6 (${w}px): the changed pages have no sideways scroll`, bad.length === 0, bad.join(" ")); await cx.close(); } }

// ---- Round 7 (Dec 24, 2026): brick walls, DNA and held applications guide; DAR's C.A.R. application-fee waiver ----
{ const raw7 = (p) => readFileSync(join(DIST, p, "index.html"), "utf8");
  const T7 = (h) => h.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<h2 id="sources">[\s\S]*$/, "").replace(/<sup[\s\S]*?<\/sup>/g, "").replace(/<span class="sr-only">[^<]*<\/span>/g, "").replace(/<\/(p|li|td|h\d)>/g, "\u0001").replace(/<[^>]+>/g, " ").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").replace(/ ([.,;:?])/g, "$1");
  const bh = raw7("guides/brick-walls"), b7 = T7(bh);
  // Dec 30, 2026: the "If Your Application Is On Hold" section moved to Application Returned (retitled); checks on its text now read both pages.
  const ah = raw7("guides/application-problems"), both7 = b7 + " " + T7(ah), bothH = bh + ah;
  check("Round 7: the guide is built with its sections, in the guide layout (Guide 13 of 13)", ["What Counts As Proved", "Before 1850: Which Records Can Help", "When No Single Record Names The Parent", "Can DNA Prove Your Line?", "No Pension File?", "If Your Application Is On Hold", "What We Couldn't Confirm"].every((x) => b7.includes(x)) && /Guide 13 of 13/.test(b7) && bh.includes("data-in-short") && bh.includes('class="defs"'));
  const older = { "isdar.org": /2006/, "RGG-3003.pdf": /2010/, "2017-State-Newsletter-Summer.pdf": /2017/ };
  const srcOf = (h) => [...h.slice(h.indexOf('<h2 id="sources">')).matchAll(/<li id="src-(\d+)">([\s\S]*?)<\/li>/g)].map((m) => [m[1], m[2]]); 
  const bodyOf = (h) => h.slice(0, h.indexOf('<h2 id="sources">'));
  const oldBad = []; let oldSeen = 0;
  for (const pageH of [bh, ah]) { const srcList = srcOf(pageH), body7 = bodyOf(pageH);
  for (const [key, yr] of Object.entries(older)) { const hit = srcList.find(([, t]) => t.includes(key)); if (!hit) { continue; } if (!/older/i.test(hit[1])) oldBad.push(`${key} not labeled older in Sources`);
    for (const m of body7.matchAll(/<(li|td|p)\b[^>]*>((?:(?!<\/\1>)[\s\S])*?)<\/\1>/g)) if (m[2].includes(`href="#src-${hit[0]}"`)) { oldSeen++; if (!yr.test(m[2].replace(/<sup>[\s\S]*?<\/sup>/g, ""))) oldBad.push(`${key}: no year beside its use`); } }
  }
  for (const key of Object.keys(older)) if (!bothH.includes(key)) oldBad.push(`${key} not listed on either page`);
  check("Round 7: every use of an older DAR document (2006, 2010, 2017) gives its year in the text and is labeled older in Sources", oldBad.length === 0 && oldSeen >= 5, oldBad.join(" | ") || `${oldSeen} uses`);
  check("Round 7: members-only and not-posted warnings are kept", both7.includes("DAR's current Genealogy Guidelines are for members") && (b7.match(/The current rule is members-only\./g) || []).length === 2 && /The current rule isn't posted\. Documents from 2006 and 2010 mention two years/.test(both7) && (both7.match(/Not posted/g) || []).length >= 3 && both7.includes("No public process found") && b7.includes("We found no numbered ranking of record types from either society."));
  check("Round 7: source conflicts are flagged (free patriot switch, DNA 1,500 vs 1,300 cM, DAR DNA generations, petitions and taxes, DAR's old free switch)", /June 2026 preparation guide says twice, but the October 2026 policy manual is newer, so plan on one/.test(both7) && /Plan on 1,500 cM\..*1,300 cM/.test(both7) && /limits autosomal DNA to the first three generations, yet DAR also posts a separate report form for links beyond generation 3/.test(both7) && b7.includes("The two societies differ on petitions and taxes.") && both7.includes("We couldn't confirm that it still applies"));
  for (const p of ["faq", "guides/lineage-proof-roadmap", "guides/other-lineage-societies"]) { const h = raw7(p), t = T7(h);
    check(`Round 7 (${p}): DAR's C.A.R. break covers only the application fee, before the 22nd birthday, and cites DAR's page; SAR's separate waiver is unchanged`, t.includes("DAR says C.A.R. members who have a certificate of good standing and apply before their 22nd birthday can have the DAR application fee waived.") && /(only the application fee, not dues|doesn't mention dues)/.test(t) && h.includes("App_Help_Terminology.aspx") && !/DAR[^.]{0,80}dues waived/.test(t) && /SAR is (also )?waiving its national application fee and dues/.test(t) && /August 1, 2026 and June 30, 2027/.test(t)); }
  check("Round 7: the guide is wired in: home list (13), guide 12's Next guide, FAQ, Application Returned, worksheet Related guides, sitemap; section links land", (raw7("").match(/class="guide-title"/g) || []).length === 13 && /Next guide: <a href="\/guides\/brick-walls\/">/.test(raw7("guides/other-lineage-societies")) && ["faq", "tools/lineage-matrix"].every((p) => raw7(p).includes('href="/guides/brick-walls/')) && bh.includes('href="/guides/application-problems/#what-a-dar-air-letter-or-a-pended-sar-application-means"') && ah.includes('id="what-a-dar-air-letter-or-a-pended-sar-application-means"') && T7(ah).includes("What A DAR AIR Letter Or A Pended SAR Application Means") && !b7.includes("A hold means the society needs more proof") && readFileSync(join(DIST, "sitemap.xml"), "utf8").includes("<loc>https://patriotinlays.com/guides/brick-walls/</loc>")
    && ["faq", "guides/application-problems"].every((p) => [...raw7(p).matchAll(/href="\/guides\/brick-walls\/#([^"]+)"/g)].every((m) => bh.includes(`id="${m[1]}"`)))
    && [...raw7("faq").matchAll(/href="\/guides\/application-problems\/#([^"]+)"/g)].every((m) => ah.includes(`id="${m[1]}"`)) && raw7("faq").includes('href="/guides/application-problems/#what-a-dar-air-letter-or-a-pended-sar-application-means"'));
  for (const w of [390, 820, 1280]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); await pg.goto(`${BASE}/guides/brick-walls/`); const ov = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`Round 7 (${w}px): the new guide has no sideways scroll`, ov <= 0, String(ov)); await cx.close(); } }

// ---- Dec 25, 2026: footer disclaimer on two lines, one sentence each; the three cards exactly as wide as the text column ----
for (const w of [390, 768, 820, 1024, 1180, 1280, 1366, 1440]) { const cx = await browser.newContext({ viewport: { width: w, height: 900 } }); const pg = await cx.newPage(); const bad = [];
  for (const u of ["/", "/faq/", "/guides/brick-walls/"]) { await pg.goto(BASE + u);
    const g = await pg.evaluate(() => { const lines = new Map(); const tw = document.createTreeWalker(document.querySelector("footer.site p"), NodeFilter.SHOW_TEXT);
      while (tw.nextNode()) for (const m of tw.currentNode.data.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(tw.currentNode, m.index); r.setEnd(tw.currentNode, m.index + m[0].length); const k = Math.round(r.getBoundingClientRect().top); lines.set(k, [...(lines.get(k) || []), m[0]]); }
      const box = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }; const cards = [...document.querySelectorAll("[data-start-card]")].map(box);
      return { lines: [...lines.values()].map((x) => x.join(" ")), col: box(document.querySelector("main h1")), row: cards.length ? [Math.min(...cards.map((c) => c[0])), Math.max(...cards.map((c) => c[1]))] : null }; });
    const two = g.lines.length === 2 && g.lines[0] === "Not affiliated with DAR, SAR, NSCDA or the National Archives." && g.lines[1] === "Not legal or professional genealogical advice.";
    const phone = g.lines.length === 3 && g.lines[1].endsWith("Archives.") && g.lines[1].split(" ").length > 1 && g.lines[2] === "Not legal or professional genealogical advice.";
    if (!(w >= 760 ? two : phone)) bad.push(`${u} footer ${JSON.stringify(g.lines)}`);
    if (g.row && (Math.abs(g.row[0] - g.col[0]) > 1 || Math.abs(g.row[1] - g.col[1]) > 1)) bad.push(`${u} cards ${g.row} vs text ${g.col}`); }
  check(`Dec 25 (${w}px): the footer disclaimer breaks between its two sentences, and the card row matches the text column's edges`, bad.length === 0, bad.join(" | ")); await cx.close(); }

// ---- Cache-busting: every script/CSS reference and every module import carries ?v=<hash> that matches the file ----
const { createHash } = await import("node:crypto");
const htmlRefs = pagesToCheck.flatMap((p) => [...readFileSync(join(DIST, p, "index.html"), "utf8").matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css)[^"]*)"/g)].map((m) => m[1]));
const { readdirSync } = await import("node:fs");
const jsImports = readdirSync(join(DIST, "assets/js")).filter((f) => f.endsWith(".js")).flatMap((f) => [...readFileSync(join(DIST, "assets/js", f), "utf8").matchAll(/from\s+"\.\/([^"]+)"/g)].map((m) => `/assets/js/${m[1]}`));
const badRefs = [...htmlRefs, ...jsImports].filter((u) => { const [path, q] = u.split("?v="); if (!q) return true;
  return createHash("sha256").update(readFileSync(join(DIST, path))).digest("hex").slice(0, 10) !== q; });
check("Cache-busting: every page's script/CSS URL and every module import is versioned with the file's content hash", htmlRefs.length > 0 && jsImports.length >= 7 && badRefs.length === 0, badRefs.slice(0, 3).join(" "));
check("No JavaScript errors in the console on any page visited", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
await browser.close(); server.close();
const passed = results.filter((r) => r.ok).length;
writeFileSync(join(ROOT, "qa/e2e-results.json"), JSON.stringify({ ranAt: new Date().toString(), browser: `${CHROME || "playwright Chromium"} (headless) via playwright-core ${require("playwright-core/package.json").version}`, passed, total: results.length, exampleReportPages: globalThis.__reportPages || null, contrastMinByPair: globalThis.__contrast || null, home: globalThis.__home || null, results, requestsTotal: requests.length, externalRequests: external.length, interactionRequests: duringInteraction.length, faviconLate }, null, 2));
console.log(`\nE2E: ${passed}/${results.length} checks passed.`);
process.exit(passed === results.length ? 0 : 1);
