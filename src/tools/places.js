// Era- and state-tailored "Where to look" facts for the Lineage Evidence Matrix.
// Rules: every sentence lists the Source Manifest claims behind it (check-manifest scans `claims: [...]`),
// every link is a manifest source_url (tested), and a state with no verified source gets an honest fallback.
// Nothing here says a record exists; it says what the official source says about that state and period.

export const STATES = [["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"],
  ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"],
  ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"],
  ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"], ["NY", "New York"],
  ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"], ["SC", "South Carolina"],
  ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"], ["WV", "West Virginia"],
  ["WI", "Wisconsin"], ["WY", "Wyoming"]];
export const isUsState = (code) => STATES.some(([c]) => c === code);
// The patriot step's own list: the 13 states and colonies of 1775-1783, Vermont, and service that belonged to no one state.
// The later generations' "State where they lived" keeps the full modern list above.
export const SERVICE_PLACES = Object.freeze([...["CT", "DE", "GA", "MD", "MA", "NH", "NJ", "NY", "NC", "PA", "RI", "SC", "VT", "VA"].map((c) => STATES.find(([k]) => k === c)),
  ["CONT", "Continental / no single state"], ["FRANCE", "France"], ["SPAIN", "Spain (Gálvez, or Louisiana)"]]);
export const stateName = (code) => ([...STATES, ...SERVICE_PLACES].find(([c]) => c === code) || [])[1] || "";

export const PLACE_SOURCES = Object.freeze({
  lvaRev: { label: "Library of Virginia: Virginia Revolutionary War service records (research guide)", url: "https://lva-virginia.libguides.com/revolutionary-war/home" },
  lvaBmd: { label: "Library of Virginia: birth, marriage and death records (1853 to present)", url: "https://lva-virginia.libguides.com/bmd" },
  msaMil: { label: "Maryland State Archives: military records guide", url: "https://guide.msa.maryland.gov/pages/viewer.aspx?page=military" },
  msaBirth: { label: "Maryland State Archives: birth records guide", url: "https://guide.msa.maryland.gov/pages/viewer.aspx?page=birth" },
  ncTrpr: { label: "State Archives of North Carolina: Troop Returns Collection (finding aid)", url: "https://appx.archives.ncdcr.gov/findingaids/TRPR_Troop_Returns_Collection.html" },
  ncVr: { label: "North Carolina Vital Records: research (which years they hold)", url: "https://vitalrecords.nc.gov/research.htm" },
  njMil: { label: "New Jersey State Archives: compiled rosters of NJ militia and Continental Line (PDF)", url: "https://nj.gov/state/archives/guides/sdea0003.pdf" },
  njGen: { label: "New Jersey State Archives: search genealogical collections", url: "https://www.nj.gov/state/archives/search-genealogical-collections.shtml" },
  paRev: { label: "Pennsylvania State Archives: Revolutionary War overview", url: "https://www.pa.gov/agencies/phmc/pa-state-archives/research-online/research-guides/revolutionary-war-overview" },
  paDoh: { label: "Pennsylvania Department of Health: vital records for genealogy", url: "https://www.pa.gov/agencies/health/programs/vital-records/genealogy" },
  paArch: { label: "Pennsylvania State Archives: archival birth and death certificates", url: "https://www.pa.gov/services/phmc/request-a-birth-or-death-certificate" },
  ctRev: { label: "Connecticut State Library: Revolutionary War military records", url: "https://libguides.ctstatelibrary.org/hg/militaryrecords/revwar" },
  scRev: { label: "South Carolina Archives: sources for the American Revolution (PDF)", url: "https://scdah.sc.gov/sites/scdah/files/Documents/Research%20and%20Genealogy/Resources/Military%20Records/rvwr.pdf" },
  scBirth: { label: "South Carolina Archives: birth certificates at the Archives", url: "https://scdah.sc.gov/news/2020-03/sc-birth-certificates-archives" },
  scSl: { label: "South Carolina State Library: vital records", url: "https://guides.statelibrary.sc.gov/genealogy/vitalrecords" },
  gaBounty: { label: "Georgia Archives: Revolutionary War bounty land grants", url: "https://www.georgiaarchives.org/research/bounty_land_grants/" },
  nhFam: { label: "New Hampshire State Library: researching your NH family history", url: "https://www.nhsl.dncr.nh.gov/collections/genealogical-resources/researching-your-nh-family-history" },
  riPres: { label: "Rhode Island State Archives Digital Archive: Revolutionary War folder", url: "https://sosri.access.preservica.com/uncategorized/SO_6db31295-6c55-44bb-a5af-83989afb8c81/" },
  riVital: { label: "Rhode Island State Archives: state vital records", url: "https://www.sos.ri.gov/divisions/state-archives/VitalRecords" },
  deOath: { label: "Delaware Public Archives: Revolutionary War oaths of allegiance", url: "https://archives.delaware.gov/digital-archives/military-records-revolutionary-war-oaths-of-allegiance/" },
  nyVital: { label: "New York State Library: vital records", url: "https://nysl.nysed.gov/genealogy/vitrec" },
  deVital: { label: "Delaware Public Archives: guide to vital statistics records", url: "https://archives.delaware.gov/digital-archives/guide-to-vital-statistics-records/" },
  ctVital: { label: "Library of Congress: Connecticut vital records (research guide)", url: "https://guides.loc.gov/connecticut-local-history-genealogy/vital-records" },
  gaVital: { label: "Georgia Archives: vital records", url: "https://georgiaarchives.org/research/vital_records" },
  maVital: { label: "Mass.gov: guide to genealogical resources in the State Library", url: "https://www.mass.gov/guides/guide-to-genealogical-resources-in-the-state-library" },
  maMil: { label: "Mass.gov: researching Massachusetts soldiers and sailors", url: "https://www.mass.gov/info-details/researching-massachusetts-soldiers-and-sailors" },
  naraVital: { label: "National Archives: vital records (where birth, death and marriage records are kept)", url: "https://www.archives.gov/research/vital-records" },
  nypl: { label: "New York Public Library: Revolutionary War records, with state archives listed", url: "https://libguides.nypl.org/military-genealogy/revolutionary-war" },
  // DAR's Genealogical Research System (services.dar.org) is offline; link to DAR's own guide to it until it returns.
  darPrp: { label: "DAR: using the Genealogical Research System (temporarily unavailable)", url: "https://www.dar.org/research/genealogy-resources/using-genealogical-research-system-grs" },
  nyPath: { label: "New York State Archives: military service records guide", url: "https://www.archives.nysed.gov/research/military-service-records-pathfinder" },
  nyA0200: { label: "New York State Archives: accounts and claims index (A0200)", url: "https://www.archives.nysed.gov/research/series-overview-A0200" },
  nyA0447: { label: "New York State Archives: military land grants index (A0447)", url: "https://www.archives.nysed.gov/research/series-overview-A0447" },
  nyBooks: { label: "New York State Library: digitized Revolutionary War books", url: "https://nysl.nysed.gov/scandocs/revolution" },
  msaS1422: { label: "Maryland State Archives: Revolutionary War Papers index (S1422)", url: "https://guide.msa.maryland.gov/pages/series.aspx?ID=S1422" },
  lvaPens: { label: "Library of Virginia: Revolutionary War state pensions", url: "https://lva-virginia.libguides.com/revolutionary-pensions" },
  unhRolls: { label: "University of New Hampshire: Revolutionary Rolls", url: "https://scholars.unh.edu/revolutionary_rolls/" },
});
const S = (...k) => k.map((x) => PLACE_SOURCES[x]);

// Revolutionary War service records held or described by a state's own archives (used by the patriot step).
export const STATE_SERVICE = Object.freeze({
  VA: { text: "Most Virginians who served did so in the county militia, and the Library of Virginia says few records of militia service exist. Militia officer appointments are often in the county court order books, and many federal pensions after 1832 mention militia service. Payrolls and muster rolls exist for most Continental Line soldiers.",
    claims: ["lva-rev-militia", "lva-rev-few", "lva-rev-orderbooks", "lva-rev-pensions", "lva-rev-continental"], links: S("lvaRev", "lvaPens") },
  MD: { text: "Maryland militia was organized by county. The Maryland State Archives' Revolutionary War Papers Index (MSA S1422) is a place to start, and the Archives notes that many Maryland service records are at the National Archives.",
    claims: ["msa-militia", "msa-index", "msa-nara"], links: S("msaS1422", "msaMil") },
  NC: { text: "The State Archives of North Carolina holds 221 rosters, troop returns and muster rolls for militia, volunteers and draftees. Militia records usually name the officers and soldiers and are organized by district or county, and the lists are arranged by year, then by county, commanding officer or unit number, so search by your patriot's county, commander and unit as well as the name.",
    claims: ["nc-trpr-rosters", "nc-trpr-county", "nc-trpr-arranged"], links: S("ncTrpr") },
  NJ: { text: "The New Jersey State Archives holds compiled rosters of New Jersey militia and Continental Line, including a county-by-county list of militiamen.",
    claims: ["nj-mil-rosters", "nj-mil-indents"], links: S("njMil") },
  PA: { text: "Many Pennsylvania militiamen came home unpaid with only a slip signed by a commanding officer. The Pennsylvania State Archives' Revolutionary War overview describes the records.",
    claims: ["pa-rev-slip"], links: S("paRev") },
  CT: { text: "The Connecticut State Library points to Connecticut Archives indexes under Militia and Revolutionary War, and has an index to pensions held in the State Archives.",
    claims: ["ct-archives-indexes", "ct-pension-index"], links: S("ctRev") },
  SC: { text: "The South Carolina Department of Archives and History holds the Accounts Audited of Claims Growing Out of the Revolution and a card index to Revolutionary service.",
    claims: ["sc-rev-audited", "sc-rev-cardindex"], links: S("scRev") },
  GA: { text: "For Georgia, the State Archives' bounty-land-grant guide can be a lead to service. It describes three types of certificate of service, including for the Georgia Line (Continental Army), Minute Battalion and Georgia Militia. The applicant had to submit one of those certificates; the amount of land was based on rank, and the guide says privates received 250 acres.",
    claims: ["ga-bounty-certificates", "ga-bounty-line", "ga-bounty-minute", "ga-bounty-militia", "ga-bounty-submit", "ga-bounty-private-acres"], links: S("gaBounty") },
  NH: { text: "The New Hampshire State Library points to Revolutionary War rolls in the New Hampshire State and Provincial Papers, and says Revolutionary War records can be searched at FamilySearch after creating a free account.",
    claims: ["nh-state-papers-rolls", "nh-rev-familysearch"], links: S("unhRolls", "nhFam") },
  NY: { text: "The New York State Archives says most state records of Continental Line and militia service were damaged or destroyed in the 1911 Capitol fire. The Revolutionary War Accounts and Claims (A0200) were indexed before the fire in New York in the Revolution as Colony and State. A second index (A0447) covers land granted on bounty rights first issued to officers and soldiers of the New York Continental regiments; the person who got the land may not be the soldier.",
    claims: ["nysa-1911-fire", "nysa-a0200-abstracted", "nysa-a0447-grants"], links: S("nyPath", "nyA0200", "nyA0447", "nyBooks") },
  RI: { text: "The Rhode Island State Archives' digital archive has a Revolutionary War folder that includes military records transcripts. It also includes the First Rhode Island Regiment's record book.",
    claims: ["ri-pres-transcripts", "ri-pres-first-regiment"], links: S("riPres") },
  DE: { text: "For Delaware patriotic service, the Public Archives holds oaths of allegiance or declarations of fidelity sworn to the United States or Delaware between 1777 and 1784. The documents show the oath taken and the name of the person who administered it.",
    claims: ["de-oath-series", "de-oath-dates", "de-oath-contents"], links: S("deOath") },
  MA: { text: "The Massachusetts Archives holds the Adjutant General's historical military records, one of the most complete state records of Massachusetts service from 1775 on.",
    claims: ["ma-adjutant", "ma-complete"], links: S("maMil") },
});
export const NO_STATE_SERVICE = (name) => ({ text: `This site has no verified guide yet for ${name}'s Revolutionary War records. The New York Public Library suggests searching for the State Archives or State Historical Society.`,
  claims: ["nypl-search"], links: S("nypl") });

// When each state's own offices say birth, death and marriage records begin. Periods are [from, to] years (inclusive);
// era "state" = the source says the state recorded it then; "none" = the source says it was not recorded statewide
// (look for church, probate and other older records); null = information only.
// noRecord: the source says the state kept no (or almost no) birth records then, so the gap links the substitute-evidence guide.
const P = (from, to, era, text, { claims, noRecord = false }) => ({ from, to, era, text, claims, noRecord });
export const STATE_VITAL = Object.freeze({
  VA: { links: S("lvaBmd"),
    birth: [P(null, 1852, "none", "Virginia did not systematically record births statewide before 1853, so there is no state birth record to find for this person. Birth records from before then are rare.", { claims: ["lva-bmd-pre1853", "lva-bmd-rare"], noRecord: true }),
      P(1853, 1896, "state", "Virginia counties and cities kept birth registers from 1853 to 1896.", { claims: ["lva-bmd-1853"] }),
      P(1897, 1911, "none", "Most Virginia counties and cities did not record births from 1897 to 1911.", { claims: ["lva-bmd-gap"], noRecord: true }),
      P(1912, null, "state", "Virginia resumed recording births in 1912.", { claims: ["lva-bmd-1912"] })],
    death: [P(null, 1852, "none", "Virginia did not systematically record deaths statewide before 1853, and death records from before then are rare.", { claims: ["lva-bmd-pre1853", "lva-bmd-rare"] }),
      P(1853, 1896, "state", "Virginia counties and cities kept death registers from 1853 to 1896.", { claims: ["lva-bmd-1853"] }),
      P(1897, 1911, "none", "Most Virginia counties and cities did not record deaths from 1897 to 1911.", { claims: ["lva-bmd-gap"] }),
      P(1912, null, "state", "Virginia resumed recording deaths in 1912.", { claims: ["lva-bmd-1912"] })],
    marriage: [P(null, 1852, null, "Virginia did not systematically record marriages statewide before 1853; many pre-1853 marriage records survive.", { claims: ["lva-bmd-pre1853", "lva-bmd-rare"] }),
      P(1853, null, "state", "Virginia counties and cities kept marriage registers from 1853.", { claims: ["lva-bmd-1853"] })] },
  NC: { links: S("ncVr"),
    birth: [P(null, 1912, "none", "For North Carolina births before 1913, the state vital records office says to contact the Register of Deeds in the county where the birth happened.", { claims: ["nc-vr-birth"] }),
      P(1913, null, "state", "North Carolina Vital Records has birth certificates from 1913.", { claims: ["nc-vr-have-birth"] })],
    death: [P(null, 1929, null, "For North Carolina death certificates before 1930, the state vital records office says to contact the State Archives.", { claims: ["nc-vr-death"] }),
      P(1930, null, "state", "North Carolina Vital Records has death certificates from 1930.", { claims: ["nc-vr-have-death"] })],
    marriage: [P(null, 1961, null, "For North Carolina marriages before 1962, contact the Register of Deeds in the county where the license was issued.", { claims: ["nc-vr-marriage"] }),
      P(1962, null, "state", "North Carolina Vital Records has marriage certificates from 1962.", { claims: ["nc-vr-have-marriage"] })] },
  PA: { links: S("paDoh", "paArch"),
    birth: [P(null, 1905, "none", "For Pennsylvania births before 1906, the state Department of Health says to contact the county courthouse.", { claims: ["pa-doh-pre1906"] }),
      P(1906, null, "state", "The Pennsylvania State Archives holds state birth certificates for 1906 to 1920, and all certified copies of birth records come from the Department of Health's Division of Vital Records.", { claims: ["pa-arch-1906", "pa-doh-certified"] })],
    death: [P(null, 1905, "none", "For Pennsylvania deaths before 1906, the state Department of Health says to contact the county courthouse.", { claims: ["pa-doh-pre1906"] }),
      P(1906, null, "state", "The Pennsylvania State Archives holds state death certificates for 1906 to 1975, and all certified copies of death records come from the Department of Health's Division of Vital Records.", { claims: ["pa-arch-1906", "pa-doh-certified"] })] },
  NJ: { links: S("njGen"),
    birth: [P(null, 1847, "none", "New Jersey births before 1848 were not filed by any level of government, except records of births of enslaved children.", { claims: ["nj-pre1848-birth"], noRecord: true }),
      P(1848, null, "state", "The New Jersey State Archives holds state birth records from May 1, 1848.", { claims: ["nj-vital-1848"] })],
    death: [P(null, 1847, "none", "New Jersey deaths before 1848 were not filed by any government.", { claims: ["nj-pre1848-death"] }),
      P(1848, null, "state", "The New Jersey State Archives holds state death records from May 1, 1848.", { claims: ["nj-vital-1848"] })],
    marriage: [P(null, 1847, null, "New Jersey marriages before 1848 had to be filed with the County Clerk starting in 1795.", { claims: ["nj-pre1848-marriage"] }),
      P(1848, null, "state", "The New Jersey State Archives holds state marriage records from May 1, 1848.", { claims: ["nj-vital-1848"] })] },
  SC: { links: S("scBirth", "scSl"),
    birth: [P(null, 1914, "none", "South Carolina did not require registration of all births until a 1914 law; the state's birth records begin in 1915.", { claims: ["sc-birth-law", "sc-birth-1915"], noRecord: true }),
      P(1915, null, "state", "South Carolina's state birth records begin in 1915.", { claims: ["sc-birth-1915"] })],
    death: [P(null, 1914, "none", "South Carolina required death certificates from January 1, 1915.", { claims: ["sc-death-1915"] }),
      P(1915, null, "state", "South Carolina required death certificates from January 1, 1915.", { claims: ["sc-death-1915"] })],
    marriage: [P(null, 1910, null, "South Carolina required marriage licenses from July 1, 1911.", { claims: ["sc-marriage-1911"] }),
      P(1911, null, "state", "South Carolina required marriage licenses from July 1, 1911.", { claims: ["sc-marriage-1911"] })] },
  NY: { links: S("nyVital"),
    birth: [P(null, null, null, "New York state birth and marriage records start in 1881 and deaths in 1880. For earlier events, look in local government offices and church or cemetery records; the State Library's collection may also have pre-1881 vital records.", { claims: ["ny-vital-1880-1881", "ny-vital-local-church", "ny-vital-pre1881-library"] })],
    death: [P(null, null, null, "New York state death records start in 1880-81. For earlier deaths, look in local government offices and church or cemetery records; the State Library's collection may also have pre-1881 vital records.", { claims: ["ny-vital-1880-1881", "ny-vital-local-church", "ny-vital-pre1881-library"] })],
    marriage: [P(null, null, null, "New York state marriage records start in 1880-81. For earlier marriages, look in local government offices and church or cemetery records; the State Library's collection may also have pre-1881 vital records.", { claims: ["ny-vital-1880-1881", "ny-vital-local-church", "ny-vital-pre1881-library"] })] },
  NH: { links: S("nhFam"),
    birth: [P(null, null, null, "The New Hampshire State Library says most towns published annual lists of births, marriages and deaths in town reports; after 1937, inclusion was up to the town.", { claims: ["nh-town-reports", "nh-town-after-1937"] })],
    death: [P(null, null, null, "The New Hampshire State Library says most towns published annual lists of births, marriages and deaths in town reports; after 1937, inclusion was up to the town.", { claims: ["nh-town-reports", "nh-town-after-1937"] })],
    marriage: [P(null, null, null, "The New Hampshire State Library says most towns published annual lists of births, marriages and deaths in town reports; after 1937, inclusion was up to the town.", { claims: ["nh-town-reports", "nh-town-after-1937"] })] },
  RI: { links: S("riVital"),
    birth: [P(null, null, null, "The Rhode Island State Archives has microfilm copies of vital records before 1853, and can certify open state birth records from 1853 to 1925. The Department of Health handles requests for closed vital records.", { claims: ["ri-vital-pre1853", "ri-vital-certify", "ri-vital-closed-health"] })],
    death: [P(null, null, null, "The Rhode Island State Archives has microfilm copies of vital records before 1853, and can certify open state death records from 1853 to 1975. The Department of Health handles requests for closed vital records.", { claims: ["ri-vital-pre1853", "ri-vital-deaths", "ri-vital-closed-health"] })],
    marriage: [P(null, null, null, "The Rhode Island State Archives has microfilm copies of vital records before 1853, and can certify open state marriage records from 1853 to 1925. The Department of Health handles requests for closed vital records.", { claims: ["ri-vital-pre1853", "ri-vital-certify", "ri-vital-closed-health"] })] },
  DE: { links: S("deVital"),
    birth: [P(null, null, null, "Delaware has required statewide recording of births, deaths and marriages since 1913; before then, each county recorder of deeds recorded them. The Public Archives holds only vital records that have become public: birth records become public at 72 years old. Some older records may therefore be closed.", { claims: ["de-vital-1913", "de-vital-recorders", "de-vital-public", "de-vital-birth-72"] })],
    death: [P(null, null, null, "Delaware has required statewide recording of births, deaths and marriages since 1913; before then, each county recorder of deeds recorded them. The Public Archives holds only vital records that have become public: death records become public at 40 years old. Some older records may therefore be closed.", { claims: ["de-vital-1913", "de-vital-recorders", "de-vital-public", "de-vital-marriage-death-ages"] })],
    marriage: [P(null, null, null, "Delaware has required statewide recording of births, deaths and marriages since 1913; before then, each county recorder of deeds recorded them. The Public Archives holds only vital records that have become public: marriage records become public at 50 years old. Some older records may therefore be closed.", { claims: ["de-vital-1913", "de-vital-recorders", "de-vital-public", "de-vital-marriage-death-ages"] })] },
  MD: { links: S("msaBirth"),
    birth: [P(null, null, null, "The Maryland State Archives lists birth records for the counties from 1898 and for Baltimore City from 1875.", { claims: ["msa-birth-counties", "msa-birth-baltimore"] })] },
  CT: { links: S("ctVital"),
    birth: [P(null, null, null, "Connecticut's early births, marriages and deaths were recorded by each town's clerk. The Barbour Collection indexes most Connecticut town birth, marriage and death records before 1850.", { claims: ["ct-vital-town-clerk", "ct-vital-barbour"] })],
    death: [P(null, null, null, "Connecticut's early births, marriages and deaths were recorded by each town's clerk. The Barbour Collection indexes most Connecticut town birth, marriage and death records before 1850.", { claims: ["ct-vital-town-clerk", "ct-vital-barbour"] })],
    marriage: [P(null, null, null, "Connecticut's early births, marriages and deaths were recorded by each town's clerk. The Barbour Collection indexes most Connecticut town birth, marriage and death records before 1850.", { claims: ["ct-vital-town-clerk", "ct-vital-barbour"] })] },
  // t124u: Georgia (the owner's site text, verbatim). t125u: Massachusetts from the Mass.gov State Library guide (the owner's site text,
  // verbatim); the t124u Massachusetts Archives sentences stay out (bot-check page / 404 / quote mismatch).
  GA: { links: S("gaVital"),
    birth: [P(null, null, null, "Georgia's statewide birth and death records start in 1919, so Revolutionary-era events need other sources.", { claims: ["ga-vital-1919"] })],
    death: [P(null, null, null, "Georgia's statewide birth and death records start in 1919, so Revolutionary-era events need other sources.", { claims: ["ga-vital-1919"] })],
    marriage: [P(null, null, null, "From 1805, marriages were recorded by each county's Court of Ordinary, now the Probate Court. Look in the county where the bride lived.", { claims: ["ga-vital-marriage-1805", "ga-vital-bride-county"] })] },
  MA: { links: S("maVital"),
    birth: [P(null, null, null, "The Massachusetts Archives holds the state's birth, marriage and death records from 1841 to 1920, so Revolutionary-era events need other sources.", { claims: ["ma-vital-1841-1920"] })],
    death: [P(null, null, null, "The Massachusetts Archives holds the state's birth, marriage and death records from 1841 to 1920, so Revolutionary-era events need other sources.", { claims: ["ma-vital-1841-1920"] })],
    marriage: [P(null, null, null, "The Massachusetts Archives holds the state's birth, marriage and death records from 1841 to 1920, so Revolutionary-era events need other sources.", { claims: ["ma-vital-1841-1920"] })] },
});
// t174 #1: the 13 original states. Every other entry in STATES (37 states plus the District of Columbia) is "outside the 13".
export const ORIGINAL_13 = Object.freeze(["CT", "DE", "GA", "MD", "MA", "NH", "NJ", "NY", "NC", "PA", "RI", "SC", "VA"]);
export const isOutside13 = (code) => !!code && STATES.some(([c]) => c === code) && !ORIGINAL_13.includes(code);
// Plain links (no claims) for states outside the 13. Their URLs are checked live by check-manifest.mjs --links
// (PLAIN_LINK_URLS). FamilySearch per-state wiki pages: only a URL discovered from FamilySearch's own index page AND
// passing the live link check may go here; none could be (t174: familysearch.org answered every automated read,
// including headless Chrome, with HTTP 403 from its Incapsula bot filter), so every state uses the index page.
export const PLAIN_LINKS = Object.freeze({
  cdcW2w: { label: "CDC: Where to Write for Vital Records", url: "https://www.cdc.gov/nchs/w2w/index.htm" },
  fsIndex: { label: "FamilySearch Research Wiki: United States Online Genealogy Records by State", url: "https://www.familysearch.org/en/wiki/United_States_Online_Genealogy_Records_by_State" },
});
export const FS_STATE_PAGES = Object.freeze({});
export const familySearchLink = (code) => FS_STATE_PAGES[code] || PLAIN_LINKS.fsIndex;
export const PLAIN_LINK_URLS = Object.freeze([...new Set([...Object.values(PLAIN_LINKS), ...Object.values(FS_STATE_PAGES)].map((l) => l.url))]);
export const outside13Text = (name) => `For birth, death and marriage records in ${name}, start with the CDC's Where to Write for Vital Records page and the FamilySearch Research Wiki page for that state.`;
const codeOf = (name) => (STATES.find(([, n]) => n === name) || [])[0] || "";
// facts: one fact ("birth") or several (["birth", "death"]) when the report merges a state's notes into one block.
export const noVitalText = (name, facts) => { if (isOutside13(codeOf(name))) return outside13Text(name); const f = [].concat(facts); const list = f.length > 1 ? `${f.slice(0, -1).join(", ")} or ${f.at(-1)}` : f[0];
  return `This site has no verified source yet on when ${name} began keeping ${list} records, so it can't say whether one exists for this person. A census entry that gives the state and approximate year of birth tells you which local office to ask, and the National Archives points to the CDC's National Center for Health Statistics for how to get records from each state's office.`; };
const NO_VITAL = (name, fact) => ({ era: null, noSource: true, place: name, fact, text: `This site has no verified source yet on when ${name} began keeping ${fact} records, so it can't say whether one exists for this person. A census entry that gives the state and approximate year of birth tells you which local office to ask, and the National Archives points to the CDC's National Center for Health Statistics for how to get records from each state's office.`,
  claims: ["nara-vital-census", "nara-vital-states"], links: S("naraVital") });

const inP = (p, y) => (p.from == null || y >= p.from) && (p.to == null || y <= p.to);
// The vital-records note for one fact. year = the event year if known; lower = earliest possible year (e.g. birth year
// for a death or marriage). With no single matching period, every period is listed so the visitor sees the whole picture.
export function vitalNote(state, fact, { year = null, lower = null } = {}) {
  if (!state || !["birth", "death", "marriage"].includes(fact)) return null;
  if (isOutside13(state)) return { era: null, noSource: true, outside13: true, place: stateName(state), fact, text: outside13Text(stateName(state)), claims: [], links: [PLAIN_LINKS.cdcW2w, familySearchLink(state)] };
  const v = STATE_VITAL[state];
  if (!v || !v[fact]) return NO_VITAL(stateName(state), fact);
  const ps = v[fact];
  let hit = year != null ? ps.filter((p) => inP(p, year)) : lower != null ? ps.filter((p) => p.to == null || p.to >= lower) : ps;
  if (!hit.length) hit = ps;
  return { era: hit.length === 1 ? hit[0].era : null, text: hit.map((p) => p.text).join(" "), claims: [...new Set(hit.flatMap((p) => p.claims))], links: v.links,
    noRecord: hit.length === 1 && hit[0].noRecord };
}

// Which censuses fall in this person's lifetime (by the years typed), and what the sources say about each.
export const CENSUS_ERAS = Object.freeze([
  { from: 1790, to: 1840, text: "The 1790–1840 censuses named only the head of household and counted everyone else by age group.", claims: ["nara-census-head"] },
  { from: 1850, to: 1870, text: "NSCDA's South Carolina society's standards say the 1850–1870 censuses do not state relationships. SAR's Genealogy Committee Policies accept 1850, 1860 and 1870 census households as proof of a parent-child relationship when nothing argues against it.", claims: ["nscda-census-1850-1870", "sar-gcp-34001"] },
  { from: 1880, to: 1900, text: "NSCDA's South Carolina society's standards list the 1880–1900 censuses as primary sources.", claims: ["nscda-census-1880"] },
]);
export const PENSIONER_1840 = Object.freeze({ text: "The 1840 census named Revolutionary War pensioners with their exact ages; pensioners included veterans and widows.", claims: ["nara-census-1840", "nara-census-widows"] });
export function censusNote(born, died, { patriot = false } = {}) {
  if (born == null) return null;
  const hi = died ?? Infinity;
  const eras = CENSUS_ERAS.filter((e) => e.to >= born && e.from <= hi);
  const parts = eras.map((e) => ({ text: e.text, claims: e.claims }));
  if (patriot && born <= 1840 && hi >= 1840) parts.push(PENSIONER_1840);
  if (!parts.length) return null;
  return { text: `Censuses in their lifetime (by the years you typed): ${parts.map((p) => p.text).join(" ")}`, claims: [...new Set(parts.flatMap((p) => p.claims))], links: [], parts: parts.map((p) => p.text) };
}
