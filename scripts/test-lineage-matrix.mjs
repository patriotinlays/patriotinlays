// Sanity tests for Tool B (not part of the 25-scenario requirement).
import { actionPlan, evaluateCell, gaps, groupGaps, countEntries, filledCells, LABELS, FACTS, genLabel, genTitle, isEmptyCell, WHERE_TO_LOOK, WHERE_SOURCES, GUIDES, whereToLook, MODE_HELP, relationName, ordinal, HAVE_ITEMS, DOC_TYPES, byFactOrder, dateWarnings, NSCDA_TERM, birthSubstitutes, BIRTH_SUBSTITUTES, hasBirthRecord, NAME_CHECKLIST } from "../src/tools/tool-b.js";
import { vitalNote, noVitalText, censusNote } from "../src/tools/places.js";
import { readFileSync, readdirSync } from "node:fs";
const manifest = JSON.parse(readFileSync(new URL("../manifest/claims.json", import.meta.url), "utf8"));
const manifestUrls = new Set(manifest.claims.map((c) => c.source_url));
const verified = new Set(manifest.claims.filter((c) => c.verification_status === "verified").map((c) => c.claim_id));
const slugs = new Set(readdirSync(new URL("../src/content", import.meta.url)).map((f) => (readFileSync(new URL(`../src/content/${f}`, import.meta.url), "utf8").match(/^slug:\s*(.+)$/m) || [])[1]).filter(Boolean).map((s) => `/${s.trim()}/`));
const T = [];
const t = (name, cond) => T.push([name, !!cond]);
const full = { docType: "birth_cert_long", fact: "birth", mode: "direct", conflict: false, citation: "Ohio Dept of Health cert #123, image saved" };
t("complete direct cell => Evidence Entered — Review Required", evaluateCell(full).label === LABELS.entered);
t("same doc type, indirect => same label, adds caution (no grade by category)", evaluateCell({ ...full, mode: "indirect" }).label === LABELS.entered && evaluateCell({ ...full, mode: "indirect" }).cautions.length === 1);
t("conflict flag overrides", evaluateCell({ ...full, conflict: true }).label === LABELS.conflict);
t("1850-70 census + parentage + direct => warning, not upgraded", (() => { const r = evaluateCell({ ...full, docType: "census_1850_1870", fact: "parentage" }); return r.label === LABELS.entered && r.cautions.length === 2; })());
t("1850-70 census + residence => no caution (fact matters)", evaluateCell({ ...full, docType: "census_1850_1870", fact: "residence" }).cautions.length === 0);
t("missing toggle => Needs details", evaluateCell({ ...full, mode: "" }).label === LABELS.incomplete);
t("empty => No Evidence Entered", evaluateCell({}).label === LABELS.none);
t("gaps: gen 2 without death/parentage listed", gaps([{ gen: 1, cells: [full] }, { gen: 2, cells: [full] }]).some((g) => /Generation 2 \(your parent\): no death/.test(g.text)));
// ---- Plain-language rework (Oct 31, 2026) ----
t("generation names: 1 You, 2 Your parent, 3 Your grandparent, 4 Your great-grandparent, 5 Your 2nd-great-grandparent, 6 Your 3rd-great-grandparent",
  [1, 2, 3, 4, 5].map(genLabel).join("|") === "You|Your parent|Your grandparent|Your great-grandparent|Your 2nd-great-grandparent" && genLabel(6) === "Your 3rd-great-grandparent" && genLabel(14) === "Your 11th-great-grandparent" && genTitle(1) === "Generation 1: You");
t("gap text names the generation in plain words", gaps([{ gen: 1, living: true, cells: [] }, { gen: 2, cells: [] }]).some((g) => g.text.startsWith("Generation 1 (you): no birth")));
t('no jargon: "incomplete parentage entry" is gone; missing fields read "Still needed: ..."', (() => { const r = gaps([{ gen: 1, cells: [] }, { gen: 2, cells: [{ fact: "parentage", docType: "probate", mode: "", citation: "" }] }]);
  const all = JSON.stringify(r); return !/incomplete parentage entry/i.test(all) && evaluateCell({ fact: "birth", citation: "x" }).issues.every((i) => i.startsWith("Still needed:")); })());
t("direct/indirect choice has a plain explanation for both options", /in words|names the parents/.test(MODE_HELP.direct) && /census/.test(MODE_HELP.indirect));
t("isEmptyCell: blank cell is empty; any field filled is not (blocks stacking blank rows)", isEmptyCell({ fact: "", docType: "", mode: "", conflict: false, citation: "" }) && !isEmptyCell({ fact: "birth" }) && !isEmptyCell({ citation: "a" }) && !isEmptyCell({ conflict: true }));
t("Where to look: every fact has a recent and an older entry", FACTS.every((f) => WHERE_TO_LOOK[f]?.recent?.text && WHERE_TO_LOOK[f]?.older?.text));
t("Where to look: every source link is a Source Manifest source_url", Object.values(WHERE_SOURCES).every((s) => manifestUrls.has(s.url)));
t("Where to look: every claim behind the text is a verified manifest claim", FACTS.every((f) => ["recent", "older"].every((e) => WHERE_TO_LOOK[f][e].claims.length && WHERE_TO_LOOK[f][e].claims.every((c) => verified.has(c)))));
t("Where to look: every guide link points to a real page on this site", Object.values(GUIDES).every((g) => slugs.has(g.url)));
t("Where to look: every listed gap carries a Where-to-look note with the registrar fallback", (() => {
  const rows = [{ gen: 1, cells: [{ fact: "birth", docType: "birth_cert_long", mode: "direct", citation: "long form certificate", conflict: true }] }, { gen: 2, cells: [{ fact: "parentage", docType: "census_1850_1870", mode: "direct", citation: "1860 census page 4" }] }, { gen: 4, cells: [] }, { gen: 5, cells: [{ fact: "death", docType: "" , citation: "x" }] }];
  const g = gaps(rows); return g.length > 5 && g.every((x) => x.where && /registrar/.test(x.where.registrar) && (x.where.text || x.where.guides.length)) && gaps([]).every((x) => x.where); })());
t("Where to look: older parentage points to the National Archives census page; recent birth says to ask the registrar",
  whereToLook("parentage", 5).links.some((l) => l.url.includes("archives.gov/research/census")) && /registrar/.test(whereToLook("birth", 1).registrar));
// ---- "What to do next" action plan (built from the visitor's own gaps) ----
{ const { CHAPTER_LINKS, SITE_LINKS, CONTACT_STEP, APPLY_STEP } = await import("../src/tools/next-steps.js");
  const rows = [{ gen: 1, living: true, cells: [] }, { gen: 2, cells: [{ fact: "birth", docType: "birth_cert_long", mode: "direct", citation: "long form certificate", conflict: true }] }, { gen: 4, cells: [] }];
  const plan = actionPlan(rows); const g = gaps(rows);
  const order = plan.find((s) => s.title === "Records to find or fix, generation by generation");
  const subs = order ? order.items.flatMap((i) => i.sub) : [];
  t("plan: the records step lists every item from the user's own gaps, each missing one with Where to look", order && subs.length === g.filter((x) => x.gen != null).length && subs.filter((x) => !x.conflict).every((i) => i.where && i.where.text));
  t("plan: within a generation, flagged conflicts come first", order.items.find((i) => i.text.startsWith("Generation 2")).sub[0].conflict === true);
  t("plan: ends with 'Contact a local chapter's registrar' then 'Start the application'", plan.at(-2) === CONTACT_STEP && plan.at(-1) === APPLY_STEP && /registrar/.test(CONTACT_STEP.title) && /application/.test(APPLY_STEP.title));
  t("plan: chapter-finder and record links are all Source Manifest source URLs", Object.values(CHAPTER_LINKS).every((l) => manifestUrls.has(l.url)) && CONTACT_STEP.links.some((l) => l.url.includes("chapter-locator")));
  t("plan: site links point to real pages", Object.values(SITE_LINKS).every((l) => slugs.has(l.url)));
  t("plan: every claim behind a step is a verified manifest claim", plan.every((s) => s.claims.every((c) => verified.has(c))));
  t("plan: no fees, prices or timelines are stated", !/\$|\bfee|\bweeks?\b|\bdays to\b|\bmonths? to\b/i.test(JSON.stringify(plan.map((s) => [s.title, s.text]))));
  t("plan: an empty worksheet gets 'Fill in the worksheet' first", actionPlan([])[0].title === "Fill in the worksheet");
  t("plan: nothing missing says so plainly (no false 'proven')", (() => { const full = (f) => ({ fact: f, docType: "other", mode: "direct", citation: "a record citation" });
    const p = actionPlan([{ gen: 1, living: true, cells: [full("birth")] }, { gen: 2, cells: [full("birth"), full("death"), full("parentage")] }]); return p.some((s) => /Nothing is missing/.test(s.text)) && !/proven\b(?! by)/i.test(JSON.stringify(p).replace(/what is proven/g, "")); })());
}
// ---- Regression: audit defects (Oct 31, 2026) ----
{ const blank = { fact: "", docType: "", mode: "", conflict: false, citation: "" };
  const full = { fact: "birth", docType: "birth_cert_long", mode: "direct", citation: "long-form certificate, state office" };
  t("blank row: never labelled 'Evidence Entered — Review Required'", evaluateCell(blank).label !== LABELS.entered && evaluateCell({ ...blank, id: "c1" }).label === LABELS.none);
  t("blank row: not counted (countEntries / filledCells skip it)", countEntries([{ gen: 1, cells: [blank, full, blank] }, { gen: 2, cells: [blank] }]) === 1 && filledCells([blank, full]).length === 1);
  t("blank row: adds no gap items and no labels to the gap list", JSON.stringify(gaps([{ gen: 1, living: true, cells: [full, blank] }, { gen: 2, cells: [blank, blank] }])) === JSON.stringify(gaps([{ gen: 1, living: true, cells: [full] }, { gen: 2, cells: [] }])));
  // Audit case: conflict on gen 2, missing items on gens 2, 3, 4 -> old code listed gen 2 after gen 4 and repeated it.
  const rows = [{ gen: 1, living: true, cells: [full] }, { gen: 2, cells: [{ ...full, fact: "parentage", docType: "census_1850_1870", mode: "indirect", conflict: true }, { ...full, docType: "", citation: "half" }] }, { gen: 3, cells: [] }, { gen: 4, cells: [] }];
  const list = gaps(rows), groups = groupGaps(list);
  t("order: gap list is in generation order (never gen 2 after gen 4)", list.every((x, i) => i === 0 || (x.gen ?? 0) >= (list[i - 1].gen ?? 0)));
  t("order: each generation appears exactly once when grouped, in order", groups.map((x) => x.gen).join(",") === "2,3,4" && new Set(groups.map((x) => x.gen)).size === groups.length);
  t("order: grouped items drop the repeated 'Generation N' prefix", groups.every((grp) => grp.items.every((x) => !/^Generation \d/.test(x.short))));
  t("order: action plan lists each generation once, in order", (() => { const st = actionPlan(rows).find((x) => x.items); return st.items.map((i) => i.text).join("|") === "Generation 2: Your parent|Generation 3: Your grandparent|Generation 4: Your great-grandparent"; })());
}

// ---- Round 5: patriot step, era- and state-tailored "Where to look" ----
{ const { SERVICE_KINDS, patriotDates, serviceWhere, patriotSteps, kindOf, WIDOW_TOOL } = await import("../src/tools/patriot.js");
  const { SERVICE_RULES } = await import("../src/tools/tool-a.js");
  const { STATES, STATE_VITAL, STATE_SERVICE, PLACE_SOURCES, vitalNote, censusNote } = await import("../src/tools/places.js");
  const { patriotGen } = await import("../src/tools/tool-b.js");
  const claimsOk = (cs) => cs.length > 0 && cs.every((c) => verified.has(c));
  const linkOk = (l) => manifestUrls.has(l.url) || slugs.has(l.url) || /^\/tools\/lineage-matrix\//.test(l.url);
  const p = { name: "John", state: "VA", unit: "Culpeper County militia", kind: "militia", start: "1777-05", end: "1779-10" };
  t("patriot: every service type maps to a DAR date window and cites verified claims (or none)", SERVICE_KINDS.every((k) => SERVICE_RULES.some((r) => r.id === k.rule) && k.claims.every((c) => verified.has(c))));
  t("patriot: Virginia militia 1777-05 to 1779-10 fits the period (not a ruling); Virginia Oath in 1778 does not; committee in May 1774 does",
    patriotDates(p).status === "consistent" && /not a ruling/.test(patriotDates(p).plain) && patriotDates({ ...p, kind: "va_oath", start: "1778", end: "" }).status === "inconsistent" && patriotDates({ ...p, kind: "committee", start: "1774-05", end: "" }).status === "consistent");
  t("patriot: militia advice says the National Archives has no militia records and links the Library of Virginia guide", (() => { const w = serviceWhere(p); return /does not hold state militia/.test(w.text) && /Virginia:/.test(w.text) && w.links.some((l) => l.url.includes("lva-virginia.libguides.com/revolutionary-war")) && claimsOk(w.claims); })());
  t("patriot: Continental advice names the National Archives service records (M881)", /M881/.test(serviceWhere({ ...p, kind: "continental" }).text));
  t("patriot: a state with no verified source says so honestly and falls back to the NYPL advice (no invented records)", (() => { const w = serviceWhere({ ...p, state: "TX" }); return /no verified guide yet for Texas/.test(w.text) && w.links.some((l) => l.url.includes("libguides.nypl.org")) && !/Library of Virginia/.test(w.text); })());
  t("patriot: no patriot entered -> first plan step asks for him; date problems get their own step", patriotSteps(null)[0].title === "Tell the worksheet about the patriot" && patriotSteps({ ...p, start: "1775", end: "" }).some((s) => s.title.startsWith("Pin down")) && patriotSteps({ ...p, start: "1790", end: "" }).some((s) => s.title.startsWith("Double-check")));
  t("patriot: military service gets the widow-pension step (linking the checker); civil service does not", patriotSteps(p).some((s) => s.links.some((l) => l.url === WIDOW_TOOL.url)) && !patriotSteps({ ...p, kind: "civil" }).some((s) => /widow/i.test(s.title)));
  t("patriot: the plan leads with his service and drops the old standalone date-check step", (() => { const plan = actionPlan([{ gen: 1, living: true, cells: [] }, { gen: 2, cells: [] }], p); return plan[0].title === "Prove the patriot's service" && !plan.some((s) => /service dates/.test(s.title) && s.links?.some((l) => /service-window/.test(l.url))); })());
  t("patriot: every plan link is a manifest source or a site page, every claim verified", [p, { ...p, kind: "continental", state: "NC" }, { ...p, kind: "civil", state: "TX" }, { ...p, kind: "galvez_troops", state: "" }].every((x) => patriotSteps(x).every((s) => s.links.every(linkOk) && s.claims.every((c) => verified.has(c)))));
  t("patriot: the oldest generation is the patriot unless another is picked; groups label it", (() => { const rows = [{ gen: 1, cells: [] }, { gen: 2, cells: [] }, { gen: 3, cells: [] }];
    return patriotGen(rows, p) === 3 && patriotGen(rows, { ...p, gen: "2" }) === 2 && patriotGen(rows, null) === null && groupGaps(gaps(rows, p), 3).at(-1).title.endsWith("(the patriot)"); })());
  // Era and state
  const w = (fact, gen, ctx) => whereToLook(fact, gen, ctx);
  t("era: an ancestor born 1820 in Virginia gets no birth-certificate advice (Virginia did not systematically record births before 1853)", (() => { const x = w("birth", 2, { born: "1820", state: "VA" }); return x.era === "older" && !/birth certificate/i.test(x.text) && x.notes.some((n) => /before 1853/.test(n.text)) && claimsOk(x.claims); })());
  t("era: Virginia 1880 birth -> county registers 1853-1896; 1900 -> the 1897-1911 gap; 1920 -> recording resumed 1912",
    /1853 to 1896/.test(w("birth", 5, { born: "1880", state: "VA" }).notes[0].text) && w("birth", 5, { born: "1880", state: "VA" }).era === "recent"
    && /1897 to 1911/.test(w("birth", 2, { born: "1900", state: "VA" }).notes[0].text) && w("birth", 2, { born: "1900", state: "VA" }).era === "older" && /1912/.test(w("birth", 2, { born: "1920", state: "VA" }).notes[0].text));
  t("era: New Jersey before 1848 not filed; North Carolina before 1913 -> county Register of Deeds; Pennsylvania before 1906 -> county courthouse",
    /not filed/.test(w("birth", 4, { born: "1840", state: "NJ" }).notes[0].text) && /Register of Deeds/.test(w("birth", 3, { born: "1900", state: "NC" }).notes[0].text) && /county courthouse/.test(w("death", 3, { died: "1890", state: "PA" }).notes[0].text));
  t("era: death with only a birth year lists just the periods it could fall in", (() => { const n = w("death", 3, { born: "1890", state: "VA" }).notes[0].text; return !/before 1853/.test(n) && /1897 to 1911/.test(n) && /1912/.test(n); })());
  t("state: no verified source (one of the 13, e.g. Maryland deaths) -> says so, gives the National Archives fallback, never claims a record exists", (() => { const x = w("death", 3, { died: "1900", state: "MD" }); return /no verified source yet on when Maryland/.test(x.notes[0].text) && x.links.some((l) => l.url.includes("archives.gov/research/vital-records")) && claimsOk(x.notes[0].claims); })());
  t("state: no state picked -> a plain hint, not a guess", /Add the state/.test(w("birth", 3, { born: "1900" }).notes[0].text));
  t("census: only censuses in the lifetime are listed; the patriot alive in 1840 gets the pensioner note",
    (() => { const a = censusNote(1820, 1845).text, b = censusNote(1860, null).text, c = censusNote(1755, 1845, { patriot: true }).text, d = censusNote(1755, 1838, { patriot: true }).text;
      return /1790–1840/.test(a) && !/1850/.test(a) && !/1790/.test(b) && /1850–1870/.test(b) && /1880–1900/.test(b) && /pensioners/.test(c) && !/pensioners/.test(d); })());
  t("sources: every state entry cites verified claims; every link is a Source Manifest URL; every state code is real",
    Object.entries(STATE_VITAL).every(([st, v]) => STATES.some(([c]) => c === st) && v.links.every((l) => manifestUrls.has(l.url)) && ["birth", "death", "marriage"].every((f) => !v[f] || v[f].every((x) => claimsOk(x.claims))))
    && Object.entries(STATE_SERVICE).every(([st, v]) => STATES.some(([c]) => c === st) && claimsOk(v.claims) && v.links.every((l) => manifestUrls.has(l.url)))
    && Object.values(PLACE_SOURCES).every((l) => manifestUrls.has(l.url)));
  t("sources: every vital period is in year order with no overlaps", Object.values(STATE_VITAL).every((v) => ["birth", "death", "marriage"].every((f) => !v[f] || v[f].every((x, i, a) => i === 0 || (a[i - 1].to != null && x.from === a[i - 1].to + 1)))));
  t("gaps: a patriot row with no state of its own uses the patriot's state", gaps([{ gen: 1, living: true, cells: [] }, { gen: 2, born: "1760", cells: [] }], { ...p, state: "NJ" }).filter((g) => g.gen === 2 && g.fact === "birth").every((g) => /New Jersey/.test(g.where.notes[0].text)));
}
// ---- Audit 2 regressions ----
{ const { patriotGen, SUBSTITUTE_GUIDE } = await import("../src/tools/tool-b.js"); const { STATE_VITAL } = await import("../src/tools/places.js");
  const p = { name: "John", state: "VA", kind: "militia", start: "1777", end: "1779" }; const rows = [{ gen: 1, cells: [] }, { gen: 2, cells: [] }, { gen: 3, cells: [] }];
  t("audit 2: Generation 1 can never be the patriot; a saved '1' falls back to the oldest generation", patriotGen(rows, { ...p, gen: "1" }) === 3 && patriotGen(rows, { ...p, gen: "" }) === 3 && patriotGen([{ gen: 1, cells: [] }], p) === null);
  t("audit 2: gaps never label Generation 1 as the patriot", !groupGaps(gaps(rows, { ...p, gen: "1" }), patriotGen(rows, { ...p, gen: "1" })).some((g) => g.gen === 1 && /the patriot/.test(g.title)));
  const vaOld = whereToLook("birth", 4, { born: "1810", state: "VA" }).notes[0];
  t("audit 2: a Virginia birth before 1853 says plainly births were not systematically recorded statewide (t185 wording), and links the substitute-evidence guide at that gap",
    /did not systematically record births statewide before 1853/.test(vaOld.text) && !/no statewide recording/.test(vaOld.text) && vaOld.guide?.url === "/guides/substitute-evidence/" && vaOld.claims.includes("lva-bmd-pre1853") && slugs.has(SUBSTITUTE_GUIDE.url));
  t("audit 2: the same link appears for New Jersey before 1848, South Carolina before 1915 and Virginia 1897-1911 (sourced 'no record' periods)",
    ["NJ:1840", "SC:1900", "VA:1900"].every((x) => { const [st, y] = x.split(":"); return whereToLook("birth", 3, { born: y, state: st }).notes[0].guide?.url === "/guides/substitute-evidence/"; }));
  t("audit 2: no 'no record' claim where the source points to county records or the state has records (NC 1900, PA 1890, VA 1880, MD, Texas), and never on deaths",
    ["NC:1900", "PA:1890", "VA:1880", "MD:1880", "TX:1880"].every((x) => { const [st, y] = x.split(":"); return !whereToLook("birth", 3, { born: y, state: st }).notes[0].guide; }) && !whereToLook("death", 4, { died: "1840", state: "VA" }).notes[0].guide);
  t("audit 2: every 'no record' period cites verified claims", Object.values(STATE_VITAL).flatMap((v) => v.birth || []).filter((x) => x.noRecord).every((x) => x.claims.length && x.claims.every((c) => verified.has(c))));
}
const every = JSON.stringify([evaluateCell(full), evaluateCell({}), gaps([{ gen: 1, cells: [full] }]), LABELS]);
t('the word "Documented" never appears in output', !/documented/i.test(every));
t("plain relationship names map to generations (2 father, 3 grandfather, 4 great-, 5 2nd-great, 6 3rd-great)", relationName(2) === "my father" && relationName(3) === "my grandfather" && relationName(4) === "my great-grandfather" && relationName(5) === "my 2nd-great-grandfather" && relationName(6) === "my 3rd-great-grandfather" && relationName(14) === "my 11th-great-grandfather");
t("ordinals: 1st 2nd 3rd 4th 11th 12th 13th 21st 22nd", [1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal).join(" ") === "1st 2nd 3rd 4th 11th 12th 13th 21st 22nd");
t("'What do you have?' items use real record kinds and facts", HAVE_ITEMS.length >= 8 && HAVE_ITEMS.every((h) => h.label && (h.docType === "" || h.docType in DOC_TYPES) && (h.fact === "" || FACTS.includes(h.fact))));
t("checklist covers birth record, will, census, Bible record and pension file", ["birth_cert", "will", "census", "bible", "pension"].every((id) => HAVE_ITEMS.some((h) => h.id === id)));
t("plan items carry the generation and fact so the report can point to 'Where to look' once", (() => { const st = actionPlan([{ gen: 1, cells: [] }, { gen: 2, cells: [] }]).find((x) => x.items); return st && st.items.every((i) => i.sub.every((s) => /^Gen \d+$/.test(s.who) && "fact" in s)); })());
t("audit 3: a ticked 'Census entry' has a real kind and is 'Needs details' (asks which census), not 'No Evidence Entered'", (() => { const h = HAVE_ITEMS.find((x) => x.id === "census"); const ev = evaluateCell({ fact: h.fact, docType: h.docType }); return h.docType in DOC_TYPES && /Census entry/.test(DOC_TYPES[h.docType]) && ev.label === LABELS.incomplete && ev.needs.includes("which census"); })());
t("audit 3: anything typed or ticked is 'Needs details' until finished, so status and the entry count agree; only a blank record is 'No Evidence Entered'", evaluateCell({ fact: "birth" }).label === LABELS.incomplete && evaluateCell({ mode: "direct" }).label === LABELS.incomplete && evaluateCell({}).label === LABELS.none && countEntries([{ gen: 1, cells: [{ fact: "birth" }, {}] }]) === 1);
t("audit 3: within a generation, the plan lists the person's own records (birth, death) before the link record", (() => { const g = gaps([{ gen: 1, living: true, cells: [full] }, { gen: 2, living: false, cells: [{ fact: "parentage", docType: "probate" }, { fact: "birth", docType: "birth_cert_long" }] }]).filter((x) => x.gen === 2).map((x) => x.fact); return g.join(",") === "birth,death,parentage"; })());
t("audit 3: report records sort birth, death, marriage, residence, then link", byFactOrder([{ fact: "parentage" }, { fact: "death" }, { fact: "birth" }, { fact: "residence" }]).map((c) => c.fact).join(",") === "birth,death,residence,parentage");
t("audit 3: missing records carry an add path; the patriot's generation (4+) asks for birth or death, as DAR's rule says", (() => { const g = gaps([{ gen: 1, living: true, cells: [full] }, { gen: 2, cells: [] }, { gen: 3, cells: [] }, { gen: 4, cells: [] }], { name: "x", state: "VA", kind: "militia", start: "1777", gen: "4" }).filter((x) => x.gen === 4); return g.some((x) => x.add === "birth" && /birth or death/.test(x.short)) && g.find((x) => x.add === "birth").claim === "dar-gen-1-3"; })());
t("audit 3: a state with no verified source gets a 'nosource' note tagged with the state, and the report merges its facts into one sentence", (() => { const n = vitalNote("MD", "death"); return n.noSource && n.place === "Maryland" && noVitalText("Maryland", ["death", "marriage"]).includes("began keeping death or marriage records") && whereToLook("death", 2, { state: "MD" }).notes.some((x) => x.kind === "nosource" && x.key === "ns|Maryland")
  && whereToLook("death", 2, { state: "OH" }).notes.some((x) => x.kind === "nosource" && x.key === "ns|Ohio"); })());
t("audit 3: census notes carry their separate facts so the report prints each once", censusNote(1800, 1870).parts.length === 2);
// ---- Audit 4: date sanity ----
{ const line = (pb, ...born) => born.map((b, i) => ({ gen: i + 1, living: i === 0, born: String(b), died: "", cells: [] })).concat([{ gen: born.length + 1, born: String(pb), died: "", cells: [] }]);
  const pat = { name: "x", state: "VA", kind: "militia", start: "1777", end: "1779" };
  const W = (rows, p = pat) => dateWarnings(rows, p);
  t("audit 4: a patriot born in 1850 with 1777-79 service gets an 'impossible' warning (he wasn't born yet)", W(line(1850, 1950, 1920, 1890)).some((w) => w.patriot && w.kind === "impossible" && /wasn't born yet/.test(w.text)));
  t("audit 4: the plan opens with 'Check these dates first' when years don't add up, and has no such step when they do", actionPlan(line(1850, 1950, 1920, 1890), pat)[0].title === "Check these dates first" && !actionPlan(line(1745, 1950, 1915, 1878, 1810, 1775), pat).some((x) => x.title === "Check these dates first"));
  t("audit 4: a patriot aged about 5 at his service start is flagged as unlikely; aged 22 is not", W(line(1772, 1950, 1920, 1880, 1840, 1800)).some((w) => w.patriot && w.kind === "unlikely" && /about 5/.test(w.text)) && !W(line(1755, 1950, 1920, 1880, 1840, 1800)).some((w) => w.patriot));
  t("audit 4: a patriot who died before the service began is flagged", W([{ gen: 1, living: true, born: "1950", cells: [] }, { gen: 2, born: "1740", died: "1770", cells: [] }]).some((w) => w.patriot && /dying about 1770, before the patriot's service began/.test(w.text)));
  t("audit 4: a child born before or the same year as the parent is 'impossible'; 8 years after is 'unlikely'; 75 years after is 'unusually old'", (() => {
    const a = W([{ gen: 1, living: true, born: "1950", cells: [] }, { gen: 2, born: "1960", cells: [] }], null), b = W([{ gen: 1, living: true, born: "1950", cells: [] }, { gen: 2, born: "1950", cells: [] }], null);
    const c = W([{ gen: 1, living: true, born: "1950", cells: [] }, { gen: 2, born: "1942", cells: [] }], null), d = W([{ gen: 1, living: true, born: "1950", cells: [] }, { gen: 2, born: "1875", cells: [] }], null);
    return a.some((w) => w.kind === "impossible" && /before their parent/.test(w.text)) && b.some((w) => w.kind === "impossible" && /same year as/.test(w.text)) && c.some((w) => w.kind === "unlikely" && /only about 8/.test(w.text)) && d.some((w) => w.kind === "unlikely" && /unusually old/.test(w.text)); })());
  t("audit 4: a death year before the birth year, or a parent dying more than a year before the child's birth, is flagged", W([{ gen: 1, living: true, born: "1950", cells: [] }, { gen: 2, born: "1920", died: "1910", cells: [] }], null).some((w) => /death year \(about 1910\) is before the birth year/.test(w.text))
    && W([{ gen: 1, living: false, born: "1950", died: "2000", cells: [] }, { gen: 2, born: "1920", died: "1945", cells: [] }], null).some((w) => /dying about 1945, more than a year before this birth/.test(w.text)));
  t("audit 4: sensible years (the worksheet's own example line) raise no warnings; blank years never warn", W(line(1755, 1948, 1915, 1878, 1810), { ...pat, start: "1777", end: "1781" }).length === 0 && W([{ gen: 1, living: true, born: "", cells: [] }, { gen: 2, born: "", cells: [] }], pat).length === 0);
  t("Nov 5: age ceiling: a lifespan over 110 years, or a 'still living' person born over 110 years ago, is flagged as unlikely", W([{ gen: 1, living: true, born: "1900", cells: [] }, { gen: 2, born: "1850", died: "1975", cells: [] }], null).filter((w) => w.kind === "unlikely").length === 2);
  t("Nov 5: the patriot dying after his service began but before it ended is 'unlikely' (he may have died in service), not 'impossible'", (() => { const rows = [{ gen: 1, living: true, born: "1950", cells: [] }, { gen: 2, born: "1750", died: "1779", cells: [] }]; const w = W(rows, { ...pat, start: "~1777", end: "1781", gen: "2" }).filter((x) => x.patriot);
    return w.length === 1 && w[0].kind === "unlikely" && /died in service/.test(w[0].text); })());
  t("Nov 5: an 'unlikely'-only plan step is worded softly", (() => { const st = actionPlan([{ gen: 1, living: true, born: "1900", cells: [] }, { gen: 2, born: "1860", cells: [] }], null).find((x) => x.title === "Check these dates first"); return !!st && /second look/.test(st.text); })());
  t("audit 4: warnings never say 'fits' or 'proven'", !/fits|proven/i.test(JSON.stringify(W(line(1850, 1950, 1960, 1890)))));
}
t("audit 4: the NSCDA plain term names the society and rests on verified claims", /National Society of the Colonial Dames of America/.test(NSCDA_TERM.text) && NSCDA_TERM.claims.length >= 2 && NSCDA_TERM.claims.every((c) => verified.has(c)));
// Audit 4 proposals (approved): "Needs details" label, birth-substitute panel, "Don't know his name yet?" checklist.
t("audit 4: the unfinished-record label is 'Needs details' (renamed from 'Entry Incomplete') and the old name is gone from the tool code", LABELS.incomplete === "Needs details" && !/Entry Incomplete/i.test(readFileSync(new URL("../src/tools/tool-b.js", import.meta.url), "utf8") + readFileSync(new URL("../src/tools/tool-b-ui.js", import.meta.url), "utf8")));
t("audit 4: the substitutes panel appears only at a generation with no birth record; a blank record doesn't count as one", birthSubstitutes({ gen: 2, cells: [] }) && birthSubstitutes({ gen: 2, cells: [{}] }) && !birthSubstitutes({ gen: 2, cells: [{ fact: "birth", docType: "church" }] }) && hasBirthRecord({ cells: [{ fact: "birth" }] }) && !hasBirthRecord({ cells: [{ fact: "death", docType: "death_cert" }] }));
t("audit 4: substitutes are listed in order (baptism, Bible, then estimates and affidavits); the pension-file step is offered only to generation 4 and older", (() => { const r = birthSubstitutes({ gen: 2, cells: [] }).steps.map((x) => x.id), o = birthSubstitutes({ gen: 5, cells: [] }).steps.map((x) => x.id);
  return r.join() === "baptism,bible,age,affidavit" && o.join() === "baptism,bible,pension,age,affidavit" && birthSubstitutes({ gen: 2, cells: [] }).title === "No birth certificate? Try these substitutes, in order"; })());
t("audit 4: every substitute step, and the 'use two or more' note, rests on verified manifest claims; links are manifest URLs and the guide is a real page", (() => { const b = birthSubstitutes({ gen: 6, cells: [] });
  return [...BIRTH_SUBSTITUTES.steps, BIRTH_SUBSTITUTES.combine].every((x) => x.claims.length && x.claims.every((c) => verified.has(c))) && b.links.every((l) => manifestUrls.has(l.url)) && slugs.has(b.guide.url); })());
t("audit 4: the 'Don't know your patriot's name yet?' checklist has 4 plain to-dos; any fact it states (DAR's free database) carries a verified claim", NAME_CHECKLIST.length === 4 && NAME_CHECKLIST.every((x) => x.text.length > 20 && (x.claims || []).every((c) => verified.has(c))) && NAME_CHECKLIST.find((x) => /free/.test(x.text)).claims.includes("dar-join-grs"));
// ---- t124u #13 / t125u #4: Connecticut, Georgia and Massachusetts birth, marriage and death guidance ----
{ const { STATE_VITAL, STATE_SERVICE, STATES } = await import("../src/tools/places.js");
  const claimText = new Map(manifest.claims.map((c) => [c.claim_id, c.claim_text]));
  const ct = vitalNote("CT", "birth"), ga = vitalNote("GA", "death"), gaM = vitalNote("GA", "marriage"), ma = vitalNote("MA", "marriage");
  t("t124u/t125u: CT, GA and MA have birth, death and marriage notes (13 states with vital guidance)", ["CT", "GA", "MA"].every((st) => ["birth", "death", "marriage"].every((f) => STATE_VITAL[st]?.[f]?.length)) && Object.keys(STATE_VITAL).length === 13);
  t("t124u: each new note is exactly the owner's site text, and every sentence is a verified claim's own text", ct.text === `${claimText.get("ct-vital-town-clerk")} ${claimText.get("ct-vital-barbour")}` && ga.text === claimText.get("ga-vital-1919")
    && gaM.text === `${claimText.get("ga-vital-marriage-1805")} ${claimText.get("ga-vital-bride-county")}` && ma.text === claimText.get("ma-vital-1841-1920")
    && [ct, ga, gaM, ma].every((n) => !n.noSource && n.claims.every((c) => verified.has(c)) && n.links.every((l) => manifestUrls.has(l.url))));
  t("t125u: Massachusetts uses only the owner's Mass.gov sentence (no 'no verified source yet' note); the failed t124u MA sentences stay out", !ma.noSource && ["birth", "death", "marriage"].every((f) => !vitalNote("MA", f).noSource) && !/city or town where the event happened|Vital Records to 1850|statewide birth, marriage and death records start in 1841/.test(JSON.stringify(STATE_VITAL)));
  const page = readFileSync(new URL("../src/content/lineage-matrix.md", import.meta.url), "utf8");
  const names = (o) => Object.keys(o).map((c) => STATES.find(([k]) => k === c)[1]).sort();
  const m = /verified sources for (\d+) states, covering both birth, death and marriage records and Revolutionary War service records: ([^.]+)\./.exec(page);
  const list = (x) => x.replace(/ and /, ", ").split(", ").map((y) => y.trim()).sort();
  t("t124u: the worksheet page's state sentence matches the tool exactly (one list, printed once: names and count match both the vital and the service data)", m && +m[1] === Object.keys(STATE_VITAL).length && +m[1] === Object.keys(STATE_SERVICE).length
    && JSON.stringify(list(m[2])) === JSON.stringify(names(STATE_VITAL)) && JSON.stringify(list(m[2])) === JSON.stringify(names(STATE_SERVICE))); }
// ---- t124u #9: the worksheet's patriot step says "your patriot", not "he/his" ----
{ const ui = readFileSync(new URL("../src/tools/tool-b-ui.js", import.meta.url), "utf8"), pat = readFileSync(new URL("../src/tools/patriot.js", import.meta.url), "utf8");
  const strings = (src) => [...src.replace(/^\s*\/\/.*$/gm, "").matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]);
  const bad = [...strings(ui), ...strings(pat)].filter((x) => /\b(he|his|him|he's|he'll|soldier's)\b/i.test(x) && !/names his son|husband|veteran|militiaman/.test(x));
  t("t124u: no 'he/his/him' or 'soldier's' left in the patriot step's own text (made-up example, husbands and veterans excepted)", bad.length === 0); }
// ---- t174 #1: states outside the 13 original states (37 states plus DC): the owner's one sentence, two plain links ----
{ const P = await import("../src/tools/places.js"); const B = await import("../src/tools/tool-b.js");
  const SENT = (s) => `For birth, death and marriage records in ${s}, start with the CDC's Where to Write for Vital Records page and the FamilySearch Research Wiki page for that state.`;
  const CDC = "https://www.cdc.gov/nchs/w2w/index.htm", FSI = "https://www.familysearch.org/en/wiki/United_States_Online_Genealogy_Records_by_State";
  const outside = P.STATES.filter(([c]) => !P.ORIGINAL_13.includes(c));
  t("t174 #1: 'outside the 13' is every STATES entry except CT DE GA MD MA NH NJ NY NC PA RI SC VA: 37 states plus DC (38)", P.ORIGINAL_13.length === 13 && outside.length === 38 && outside.some(([c]) => c === "DC") && outside.every(([c]) => P.isOutside13(c)) && P.ORIGINAL_13.every((c) => !P.isOutside13(c) && P.STATES.some(([x]) => x === c)));
  t("t174 #1: for every state outside the 13, each record type shows exactly the owner's sentence (no claims) with the CDC and FamilySearch links",
    outside.every(([c, n]) => ["birth", "death", "marriage"].every((f) => { const v = P.vitalNote(c, f); return v.text === SENT(n) && v.claims.length === 0 && v.links.length === 2 && v.links[0].url === CDC && v.links[1].url === FSI; })));
  t("t174 #1: no FamilySearch state URL is guessed: FS_STATE_PAGES is empty, so every state uses the index page", Object.keys(P.FS_STATE_PAGES).length === 0 && outside.every(([c]) => P.familySearchLink(c).url === FSI));
  t("t174 #1: plain link labels only", P.PLAIN_LINKS.cdcW2w.label === "CDC: Where to Write for Vital Records" && P.PLAIN_LINKS.fsIndex.label === "FamilySearch Research Wiki: United States Online Genealogy Records by State");
  t("t174 #1: both new links are in the live link check list (check-manifest --links)", P.PLAIN_LINK_URLS.includes(CDC) && P.PLAIN_LINK_URLS.includes(FSI) && /PLAIN_LINK_URLS/.test(readFileSync(new URL("./check-manifest.mjs", import.meta.url), "utf8")));
  t("t174 #1: the worksheet's Texas note is the one sentence and links CDC + FamilySearch; the report's merged Texas block is the same one sentence",
    (() => { const x = whereToLook("birth", 3, { born: "1900", state: "TX" }); const n = x.notes.find((y) => y.kind === "nosource"); return n.text === SENT("Texas") && x.links.some((l) => l.url === CDC) && x.links.some((l) => l.url === FSI) && P.noVitalText("Texas", ["birth", "death"]) === SENT("Texas") && !/no verified source yet/.test(JSON.stringify(x.notes)); })());
  t("t174 #1: the 13 original states keep their verified notes and links (no CDC/FamilySearch sentence)",
    P.ORIGINAL_13.every((c) => ["birth", "death", "marriage"].every((f) => { const v = P.vitalNote(c, f, { year: 1900 }); return !v.outside13 && !/Where to Write/.test(v.text || "") && !(v.links || []).some((l) => l.url === CDC || l.url === FSI); })));
  // ---- t174 #2: Still living ----
  const old = [{ gen: 1, born: "1950", cells: [] }, { gen: 2, born: "1920", cells: [] }, { gen: 3, cells: [] }, { gen: 4, cells: [] }];
  t("t174 #2: old saved data (no 'living' field) loads unchanged except living defaults to false", (() => { const n = B.normalizeLiving(JSON.parse(JSON.stringify(old))); return n.every((g, i) => g.living === false && JSON.stringify({ ...g, living: undefined }) === JSON.stringify({ ...old[i], living: undefined })) && B.normalizeLiving([{ gen: 1, living: true, cells: [] }])[0].living === true; })());
  t("t174 #2: old saved data treated as not living still asks for missing deaths", (() => { const g = gaps(B.normalizeLiving(old)); return g.some((x) => x.gen === 1 && x.fact === "death") && g.some((x) => x.gen === 2 && x.fact === "death"); })());
  t("t174 #2: a person marked living never gets a missing-death gap, in any generation (1-3 and 4+)", (() => { const rows = [1, 2, 3, 4, 5].map((gen) => ({ gen, living: true, cells: [] })); const g = gaps(rows); return !g.some((x) => x.fact === "death") && !g.some((x) => x.anyOf) && [1, 2, 3, 4, 5].every((n) => g.some((x) => x.gen === n && x.fact === "birth")); })());
  t("t174 #2: not-living generation 4+ still asks for 'birth or death'", B.rowRequirements(4, { living: false }).anyOf?.join() === "birth,death" && B.rowRequirements(4, { living: true }).need.join() === "birth" && B.rowRequirements(2, { living: true }).need.join() === "birth");
  t("t174 #2: the owner's exact wording: checkbox 'Still living', report line 'Living: death details not needed.'", B.LIVING_LABEL === "Still living" && B.LIVING_REPORT === "Living: death details not needed." && /` \$\{LIVING_LABEL\}`/.test(readFileSync(new URL("../src/tools/tool-b-ui.js", import.meta.url), "utf8")));
  t("t174 #2: no DAR Step by Step quote was attached (the pages were unreachable this run)", !/leave these fields blank/i.test(readFileSync(new URL("../src/tools/tool-b-ui.js", import.meta.url), "utf8") + readFileSync(new URL("../src/tools/tool-b.js", import.meta.url), "utf8") + readFileSync(new URL("../manifest/src/claims.py", import.meta.url), "utf8")));
}
// ---- t178: DAR/SAR line under the gap rules; SAR end date next to the patriot's date check ----
{ const B = await import("../src/tools/tool-b.js"); const { patriotDates } = await import("../src/tools/patriot.js");
  const md = readFileSync(new URL("../src/content/lineage-matrix.md", import.meta.url), "utf8"); const ui = readFileSync(new URL("../src/tools/tool-b-ui.js", import.meta.url), "utf8");
  const LINE = "These checks follow DAR's application instructions. SAR's standards differ; ask your SAR registrar.";
  const gapSec = md.slice(md.indexOf("## The gap rules"), md.indexOf("Related guides:", md.indexOf("## The gap rules")));
  t("t178 #a: the owner's DAR/SAR line appears exactly once on the page, in 'The gap rules' right after the three generation rules", md.split(LINE).length === 2 && gapSec.trim().endsWith(LINE) && /\[\[claim:dar-each-relationship\]\]\n/.test(gapSec));
  t("t178 #a: the line carries no claim marker (no new use of a DAR claim whose page is on fallback)", !new RegExp(LINE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\[\\[claim").test(md));
  const byId = new Map(manifest.claims.map((c) => [c.claim_id, c]));
  t("t178 #b: SAR end-date note is the owner's exact wording, cites GCP §2.0000 (sar-gcp-window: '25 November 1783') and DAR's window (dar-window-core: '26 November 1783'), both verified",
    B.SAR_END_NOTE.text === "SAR's end date is 25 November 1783 (DAR's is 26 November)." && B.SAR_END_NOTE.claims.join() === "sar-gcp-window,dar-window-core"
    && byId.get("sar-gcp-window")?.quote_excerpt.includes("25 November 1783") && byId.get("dar-window-core")?.quote_excerpt.includes("26 November 1783") && B.SAR_END_NOTE.claims.every((c) => verified.has(c)));
  t("t178 #b: the note is rendered in the patriot's date-check result, right after 'Period checked'", /Period checked: \$\{d\.rule \|\| ""\}` \}\),\n\s*el\("p", \{ class: "small", "data-sar-end": "", text: SAR_END_NOTE\.text \}\)/.test(ui));
  const p = { name: "x", state: "VA", kind: "militia", start: "1777" };
  t("t178 #b: date logic unchanged: DAR's period still ends 26 November 1783 (25 and 26 Nov fit, 27 Nov is partial)", ["1783-11-25", "1783-11-26"].every((e) => patriotDates({ ...p, end: e }).status === "consistent") && patriotDates({ ...p, end: "1783-11-27" }).status === "partial" && /\(DAR\)/.test(patriotDates({ ...p, end: "1783-11-26" }).rule));
}
let p = 0; for (const [n, ok] of T) { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); if (ok) p++; }
console.log(`\nLineage Evidence Matrix: ${p}/${T.length} sanity checks passed.`); process.exit(p === T.length ? 0 : 1);
