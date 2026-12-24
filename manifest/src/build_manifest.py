# Regenerates manifest/claims.json from sources.py + claims.py, filling used_on from [[claim:id]] markers and tool code.
import json, re, os, glob, datetime
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(os.path.dirname(here))
exec(open(os.path.join(here, "sources.py")).read()); exec(open(os.path.join(here, "claims.py")).read())
used = {}
for f in glob.glob(os.path.join(root, "src/content/*.md")) + glob.glob(os.path.join(root, "src/pages/*.md")):
    slug = os.path.basename(f)[:-3]
    for cid in re.findall(r"\[\[claim:([a-z0-9-]+)\]\]", open(f).read()): used.setdefault(cid, set()).add(slug)
for f in glob.glob(os.path.join(root, "src/tools/*.js")):
    for cid in re.findall(r'claim\w*:\s*"([a-z0-9-]+)"', open(f).read()): used.setdefault(cid, set()).add("tool:" + os.path.basename(f))
    for arr in re.findall(r'claims:\s*\[([^\]]*)\]', open(f).read()):
        for cid in re.findall(r'"([a-z0-9-]+)"', arr): used.setdefault(cid, set()).add("tool:" + os.path.basename(f))
for f in glob.glob(os.path.join(root, "src/partials/*.md")):
    for cid in re.findall(r"\[\[claim:([a-z0-9-]+)\]\]", open(f).read()): used.setdefault(cid, set()).add("partial:" + os.path.basename(f)[:-3])
# Claims first fetched and matched in the Nov 5, 2026 batch carry that retrieval date.
NOV5 = {"stat-1853-army","stat-1853-after-1800","stat-1853-same-manner","stat-1855feb-navy","stat-1855feb-1800","stat-1855feb-same","nara-natf85-order","nara-natf85-revwar","m805-selected","m805-number"}
# Claims first matched later carry their real first-match date (never a made-up one): nara-amrev-fs-m804 matched in the
# Nov 5, 2026 live check (t111u); the t119u record-copy claims matched their live pages on Nov 9, 2026.
FIRST_MATCHED = {"sar-gcp-window": "2026-11-13", "sar-gcp-34001": "2026-11-13", "sar-gcp-24004": "2026-11-13", "sar-gcp-24004-penalty": "2026-11-13", "sar-gcp-24004-record": "2026-11-13", "sar-gcp-24004-obligation": "2026-11-13", "sar-gcp-24004-license": "2026-11-13", "sar-gcp-24004-examples": "2026-11-13", "sar-gcp-35006-7": "2026-11-13", "sar-apg-junior": "2026-11-13", "sar-apg-signatures": "2026-11-13", "nara-act-1832-navy": "2026-11-13", "nara-m804-1836-class": "2026-11-13", "nara-m804-private-acts": "2026-11-13", "nara-m804-rejected-files": "2026-11-13", "sar-apg-bc-gender": "2026-11-11", "sar-apg-bc-court": "2026-11-12", "sar-apg-bc-shortform": "2026-11-12", "sar-apg-date-format": "2026-11-11", "sar-apg-record-copy": "2026-11-11", "sar-apg-fee-nonrefundable": "2026-11-11", "sar-gcp-replace-once": "2026-11-11", "sar-gcp-replacements-all-once": "2026-11-11", "sar-gcp-pended-two-years": "2026-11-11", "sar-apg-patriot-residence": "2026-11-11", "sar-apg-patriot-age": "2026-11-11", "nara-amrev-fs-m804": "2026-11-05", "dar-lib-record-copy-use": "2026-11-09", "dar-linres-record-copies": "2026-11-09", "dar-linres-little-info": "2026-11-09", "sar-record-copy": "2026-11-09",
    "ct-vital-town-clerk": "2026-11-09", "ct-vital-barbour": "2026-11-09", "ga-vital-1919": "2026-11-09", "ga-vital-marriage-1805": "2026-11-09", "ga-vital-bride-county": "2026-11-09", "ma-vital-1841-1920": "2026-11-09", "sar-checklist-signatures": "2026-11-09",
    # t128u: first matched in the t128 live check, Nov 10, 2026 CT.
    "sar-checklist-supp-sig": "2026-11-10", "sar-sponsor-often-registrar": "2026-11-10",
    # t193: first matched in the t193 live check, Nov 19, 2026 CT.
    # Dec 23, 2026: first matched in the Records By State expansion live check.
    "me-rw-land-service": "2026-12-23", "vt-stevens-rw-rolls": "2026-12-23",
    # Dec 24, 2026: first matched in the Pennsylvania cell live check.
    "pa-rev-abstract-cards": "2026-12-24", "pa-rev-militia-officers": "2026-12-24", "pa-rev-pension-files": "2026-12-24",
    # Dec 24, 2026: first matched in the Records By State portals check.
    **{k: "2026-12-24" for k in ["dar-grs-outage", "dar-grs-pension-index", "nysa-1911-fire", "nysa-a0200-abstracted", "nysa-a0200-what", "nysa-a0447-grants", "nysa-a0447-british", "nysl-digitized", "msa-s1422-what", "msa-s1423-what", "lva-state-pensions", "lva-state-pensions-only", "unh-rev-rolls", "ky-warrants-4748", "ky-warrants-search", "nc-pay-vouchers", "pa-rev-digitized", "nscda-roa"]},
    # Dec 24, 2026: AI section, and every SAR Genealogy Committee Policies claim re-matched against the Oct 3, 2026 manual.
    **{k: "2026-12-24" for k in ["bcg-ai-benefits", "bcg-ai-scope", "bcg-ai-background", "bcg-ai-analysis", "bcg-ai-citations", "ngs-ai-adopted", "ngs-ai-false", "ngs-ai-disclose", "ngs-ai-privacy", "craig-transcribe", "apg-ai-vote", "apg-code-sources", "sar-gcp-24004", "sar-gcp-24004-examples", "sar-gcp-24004-license", "sar-gcp-24004-obligation", "sar-gcp-24004-penalty", "sar-gcp-24004-record", "sar-gcp-32001", "sar-gcp-34001", "sar-gcp-35003-drc", "sar-gcp-35004-sar", "sar-gcp-35006", "sar-gcp-35006-7", "sar-gcp-45003-pub", "sar-gcp-loyalty", "sar-gcp-pended-two-years", "sar-gcp-petitioners-authority", "sar-gcp-petitions-any", "sar-gcp-replace-once", "sar-gcp-replacements-all-once", "sar-gcp-undoc-trees", "sar-gcp-window"]},
    **{k: "2026-11-19" for k in ["sar-rc-helpers", "sar-rc-rate", "darlib-search-member", "darlib-search-nonmember", "sarlib-copies-15", "icapgen-50-200", "mayflower-app-prep", "ll-no-guarantee", "bcg-find", "bcg-award", "apg-professional-org", "apg-2000-members", "icapgen-directory", "cf-wa-no-cookies"]}}
def retrieved(cid): return FIRST_MATCHED.get(cid) or ("2026-11-05" if cid in NOV5 else "2026-10-31")
missing_scope = [k for k in SOURCES if k not in SCOPE]
if missing_scope: raise SystemExit("sources without a scope tag (national/state/chapter-local/third-party): " + ", ".join(missing_scope))
assert set(SCOPE.values()) <= {"national", "state", "chapter-local", "third-party"}
out = []; unused = []
for cid, sk, quote, text, page in C:
    if cid not in used: unused.append(cid); continue
    url, title, _ = SOURCES[sk]
    out.append(dict(claim_id=cid, claim_text=text, source_url=url, source_title=title,
        source_type="primary" if sk.startswith("LOC_C") else "official_secondary", archive_identifier=None,
        last_retrieved=retrieved(cid), quote_excerpt=quote, page_ref=page, verification_status="verified",
        verified_by="bot:R3-verify — quote matched in source text fetched " + retrieved(cid) + " CT", used_on=sorted(used.get(cid, [])), notes="", source_scope=SCOPE[sk]))
json.dump({"schema_version": 1, "policy": "Any claim not verifiable against an official primary/secondary source in this manifest is omitted from the site. Build fails on unmanifested claims.", "claims": out},
          open(os.path.join(root, "manifest/claims.json"), "w"), indent=2, ensure_ascii=False)
print(len(out), "claims written (all referenced);", len(unused), "drafted claims dropped as unused:", ", ".join(unused))
