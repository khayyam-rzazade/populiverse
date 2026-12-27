// The test of the Library's search box (master plan, section 18, stage 2,
// batch 8, Part A, A4, with the mends of Fable's check of 4 December 2026 and
// the editor's decisions on it). It runs with node alone, nothing to install:
//
//   cd ~/populiverse && node scripts/test_search.js
//   cd ~/populiverse && node scripts/test_search.js --links   (also lists every link)
//
// Part 1. A fixed set of 20 small works and 100 search strings, each with the
// list of works it must give, written out by hand. 14 of the strings cannot be
// read, and must say why.
//
// Part 2. The mends, each with strings that fail without it (M1 to M4, M13 to
// M15), on 12 small works written for them.
//
// Part 3. Every search of the box of before gives the same works or more, and
// exactly the works the old rule gives once the look-alike marks are levelled
// (M13). The old search (the box as it stood at commit 177389d, copied below
// word for word, with its own folding) and the new reader run side by side: on
// the fixed set, and on the whole Library (library/library-list.json and
// library-text.json) with the search words of every link the site makes and
// thousands of words taken from the Library itself.
//
// Part 4. Every title of the Library typed whole finds its own work (M12). Only
// a title that holds a single quotation mark may be refused, in words.
//
// Part 5. Every example of How to Search finds works.
//
// Part 6. Every link the site makes into the Library (M16): Who Counts as
// Populist? and the Monitor's actors. None may be unreadable. The count of
// each, before and after, is summed up; with --links every link is listed.
// And the links of Who Counts as Populist? that find no work (batch 8b, Part
// H): scripts/make_links.py is run, and the file it writes for the build,
// data/library-links.json, must name exactly the links that search.js finds
// nothing for; the page draws none of them.
//
// The mends of Fable's second check that touch the reader: in Part 2, strings
// on the same 12 works (M22 a field after a field, M24 lone stars, M31 the
// bracket of ProQuest's fields); Part 7, on the whole Library, M22 again and
// M24: a first word that begins with a star finds the works of a plain
// pattern, and quickly.
//
// At the end it prints "All pass", or each failure, and exits with 1 on a failure.

"use strict";
const fs = require("fs");
const path = require("path");
const S = require(path.join(__dirname, "..", "library", "search.js"));
const fold = S.fold;
const LIST_LINKS = process.argv.indexOf("--links") >= 0;

// ------------------------------------------------------------ the works

// The words of a name, as library.js gives them for author:"..." (M15).
function personOf(p) {
  if (typeof p === "string") {
    const parts = p.split(" ");
    p = { given: parts.slice(0, -1).join(" "), family: parts[parts.length - 1] };
  }
  return { given: p.given || "", family: p.family || "" };
}

// As library.js prepares them: `text` is everything a plain word is looked
// for in, folded by search.js, and field() gives one field.
function prepare(e) {
  const persons = (e.people || []).map(personOf);
  const people = persons.map((p) => [p.given, p.family].filter(Boolean).join(" ")).join(" ");
  const base = fold([e.title, people, e.container || "", e.publisher || "", e.year === null ? "" : e.year,
    (e.tags || []).join(" "), e.type || "", e.doi || ""].join(" "));
  return { id: e.id, e, persons, people, year: typeof e.year === "number" ? e.year : null, base,
           text: e.abstract ? base + " " + fold(e.abstract) : base };
}
// library.js, fieldText()
function field(w, name) {
  if (name === "year") return w.year;
  if (name === "abstract") return w.text.length > w.base.length ? w.text.slice(w.base.length + 1) : "";
  const f = w.fields || (w.fields = {});
  if (f[name] !== undefined) return f[name];
  const e = w.e;
  f[name] = name === "title" ? fold(e.title)
    : name === "journal" ? fold(e.container)
    : name === "author" ? fold(w.people)
    : name === "doi" ? fold(e.doi)
    : name === "own:title" ? S.foldCase(e.title)
    : name === "own:journal" ? S.foldCase(e.container)
    : name === "own:author" ? S.foldCase(w.people)
    : name === "own:abstract" ? S.foldCase(e.abstract)
    : name === "own" ? S.foldCase([e.title, w.people, e.container, e.abstract].join(" "))
    : name === "persons" ? w.persons.map((p) => ({ given: S.nameWords(fold(p.given)), family: S.nameWords(fold(p.family)) }))
    : "";
  return f[name];
}

const A = "Journal Article", B = "Book";
const WORKS = [
  ["W01", "The Populist Zeitgeist", ["Cas Mudde"], "Government and Opposition", "", 2004, ["Ideational"], A, "10.1111/j.1477-7053.2004.00135.x",
    "Populism is a thin-centred ideology that sets the pure people against the corrupt elite."],
  ["W02", "Populism: A Very Short Introduction", ["Cas Mudde", "Crist\u00f3bal Rovira Kaltwasser"], "", "Oxford University Press", 2017, ["Ideational"], B,
    "10.1093/actrade/9780190234874.001.0001", ""],
  ["W03", "Populism and foreign policy: a research agenda", ["Sandra Destradi", "David Cadier", "Johannes Plagemann"], "Comparative European Politics", "", 2021,
    ["Foreign Policy"], A, "", "We review how populist governments shape foreign policy."],
  ["W04", "The chronopolitics of national populism", ["Hakk\u0131 Ta\u015f"], "Identities", "", 2020, ["Discursive"], A, "", "Turkey under the AKP is read through nostalgia."],
  ["W05", "The radical right turn in Western Europe", ["Jens Rydgren"], "West European Politics", "", 2015, [], A, "", "Radical right parties gained votes in Denmark and Sweden."],
  ["W06", "Right-wing populism and the welfare state", ["Philip Rathgeb"], "Journal of European Public Policy", "", 2018, ["Economy and Welfare"], A, "",
    "Welfare chauvinism of the radical right is compared in Austria and Denmark."],
  ["W07", "Law and order in Latin America", ["Kirk Hawkins"], "Latin American Politics and Society", "", 2012, [], A, "", "Ch\u00e1vez and Morales are compared with the CPI(M) in Kerala."],
  ["W08", "Populist leaders and NATO", ["Marianne Riddervold"], "International Affairs", "", 2019, ["Defence and Security"], A, "", ""],
  ["W09", "Le populisme en France", ["Pierre-Andr\u00e9 Taguieff"], "H\u00e9rodote", "", 2010, [], A, "", "Une \u00e9tude du Front national."],
  ["W10", "Notes on the people", ["Ernesto Laclau"], "", "Verso", null, [], B, "", "The people is an empty signifier."],
  ["W11", "Populism in power: Hungary and Poland", ["Agnieszka St\u0119pi\u0144ska", "G\u00e1bor Halmai"], "Democratization", "", 2023, [], A, "",
    "Fidesz and PiS changed the courts and the media."],
  ["W12", "Brexit, Trump and the politics of anger", ["Pippa Norris", "Ronald Inglehart"], "Perspectives on Politics", "", 2016, [], A, "",
    "Votes for Trump and Brexit follow a cultural backlash."],
  ["W13", "Twenty-first century populism", ["Daniele Albertazzi", "Duncan McDonnell"], "", "Palgrave Macmillan", 2008, [], B, "", ""],
  ["W14", "Populist foreign policy in India", ["Johannes Plagemann", "Sandra Destradi"], "Foreign Policy Analysis", "", 2021, ["Foreign Policy"], A, "",
    "Modi and the BJP are studied."],
  ["W15", "Trust the people! Populism and the two faces of democracy", ["Margaret Canovan"], "Political Studies", "", 1999, [], A, "",
    "Populism is a shadow cast by democracy."],
  ["W16", "What is populism?", ["Jan-Werner M\u00fcller"], "", "Penguin", 2017, [], B, "", "Populists claim that they alone represent the people."],
  ["W17", "Populism and the media", ["Benjamin Moffitt"], "Government and Opposition", "", 2014, ["Media and Communication"], A, "", "Media logic meets a populist style."],
  ["W18", "The \"people\" against \"the elite\"", ["Luca Manucci"], "Swiss Political Science Review", "", 2020, [], A, "",
    "Party manifestos (Switzerland, 1990-2015) are coded."],
  ["W19", "Nationalism and/or populism", ["Paris Aslanidis"], "Nations and Nationalism", "", 2005, [], A, "", ""],
  ["W20", "Leaders who say NO", ["Leslie Wehner", "Cameron Thies"], "International Studies Review", "", 2022, [], A, "",
    "Role theory and populist leaders who reject the liberal order."]
].map(([id, title, people, container, publisher, year, tags, type, doi, abstract]) =>
  prepare({ id, title, people, container, publisher, year, tags, type, doi, abstract }));

// ------------------------------------------------------------ Part 1: the strings

const POP = [1, 2, 3, 4, 6, 9, 11, 13, 15, 16, 17, 19];
const ALL = Array.from({ length: 20 }, (_, i) => i + 1);
const TITLE_POP = [2, 3, 4, 6, 9, 11, 13, 15, 16, 17, 19];
const Y15_20 = [2, 4, 5, 6, 8, 12, 16, 18];
const CASES = [
  // plain words, as before
  ["populism", POP],
  ["populist", [1, 3, 8, 14, 16, 17, 20]],
  ["Populism Europe", [3, 6]],
  ["mudde", [1, 2]],
  ["kaltwasser", [2]],
  ["tas", [4]],
  ["Ta\u015f", [4]],
  ["st\u0119pi\u0144ska", [11]],
  ["stepinska", [11]],
  ["m\u00fcller", [16]],
  ["jan-werner", [16]],
  ["10.1111/j.1477-7053.2004.00135.x", [1]],
  ["2017", [2, 16]],
  ["1990-2015", [18]],
  ["and/or", [19]],
  ["AND/OR", [19]],
  ["law and order", [7]],
  ["nato", [8]],
  ["NATO", [8]],
  ["nostalgia turkey", [4]],
  ["radical right", [5, 6]],
  ["right", [5, 6]],
  ["ch\u00e1vez", [7]],
  ["\u00e9tude", [9]],
  ["herodote", [9]],
  // the new forms
  ["\"radical right\"", [5, 6]],
  ["\"right radical\"", []],
  ["\"populism and\"", [3, 6, 15, 17]],
  ["populism OR nato", POP.concat([8])],
  ["populism AND europe", [3, 6]],
  ["populism NOT europe", POP.filter((n) => n !== 3 && n !== 6)],
  ["NOT populism", ALL.filter((n) => POP.indexOf(n) < 0)],
  ["(trump OR brexit) AND anger", [12]],
  ["author:mudde", [1, 2]],
  ["author:Destradi", [3, 14]],
  ["title:populism", TITLE_POP],
  ["title:populist", [1, 8, 14]],
  ["abstract:populist", [3, 16, 17, 20]],
  ["journal:\"government and opposition\"", [1, 17]],
  ["journal:politics", [3, 5, 7, 12]],
  ["year:2021", [3, 14]],
  ["year:2015-2020", Y15_20],
  ["year:2020-2015", Y15_20],
  ["year:2015\u20132020", Y15_20],
  ["populism year:2017", [2, 16]],
  ["title:(populism OR populist) year:2021", [3, 14]],
  ["author:(mudde OR moffitt)", [1, 2, 17]],
  ["\"the people\"", [10, 15, 16]],
  ["\u201cradical right\u201d", [5, 6]],
  ["title:\"radical right\"", [5]],
  ["abstract:\"radical right\"", [5, 6]],
  ["(hungary OR poland) NOT fidesz", []],
  ["(hungary OR poland) fidesz", [11]],
  ["denmark AND (sweden OR austria)", [5, 6]],
  ["denmark NOT sweden", [6]],
  ["NOT NOT nato", [8]],
  ["populism OR nato AND nostalgia", POP],
  ["(populism OR nato) AND nostalgia", [4]],
  ["Title:populism", TITLE_POP],
  ["title: populism", TITLE_POP],
  ["author:\"cas mudde\"", [1, 2]],
  ["author:\"mudde cas\"", [1, 2]],                     // M15: either order (was: none)
  ["year:2017 OR year:2004", [1, 2, 16]],
  ["\"law and order\"", [7]],
  ["law AND order", [7]],
  ["law OR order", [7, 20]],
  ["abstract:people", [1, 10, 16]],
  ["title:people NOT abstract:people", [15, 18]],
  ["journal:identities", [4]],
  ["title:chronopolitics journal:identities year:2020", [4]],
  ["abstract:nato", []],
  ["populism)", []],
  ["()", []],
  ["(Mudde)", []],
  ["(Mudde) OR nato", [1, 2, 8]],
  ["cpi(m)", [7]],
  ["CPI(M) OR nato", [7, 8]],
  ["title:law CPI(M)", [7]],
  ["manifestos (switzerland,", [18]],
  ["switzerland OR (nato)", [8, 18]],
  ["title:(people)", [10, 15, 18]],
  ["\"populism\"", POP.filter((n) => n !== 9)],          // M4: a whole word, so not "populisme" (was: with W09)
  ["author:Ta\u015f", [4]],
  ["foreign policy NOT title:india", [3]],
  ["year:2004-2004", [1]],
  ["title:\"the people\" OR author:laclau", [10, 15]],
  // strings that cannot be read
  ["\"radical right", "A quotation mark is not closed"],
  ["(populism OR nato", "A bracket is not closed"],
  ["populism) OR nato", "A closing bracket has no opening one"],
  ["() OR nato", "A pair of brackets is empty"],
  ["\"\"", "A pair of quotation marks is empty"],
  ["populism AND", "AND needs words on both sides"],
  ["OR nato", "OR needs words on both sides"],
  ["populism NOT", "NOT needs words after it"],
  ["title:", "title: needs a word after it"],
  ["year:recent", "year: takes a year or a range such as 2015-2020"],
  ["year:2015-", "year: takes a year or a range such as 2015-2020"],
  ["populism OR OR nato", "OR needs words on both sides"],
  ["AND", "AND needs words on both sides"],
  ["author:(", "A bracket is not closed"]
];

const failures = [];
function fail(msg) { failures.push(msg); }
function run(cases, works, name, label) {
  let read = 0, refused = 0;
  for (const [q, want] of cases) {
    const r = S.read(q, field);
    if (typeof want === "string") {
      refused++;
      if (r.error !== want) fail(`${label}${JSON.stringify(q)}: should say "${want}", says ${r.error ? '"' + r.error + '"' : "nothing"}`);
      continue;
    }
    read++;
    if (r.error) { fail(`${label}${JSON.stringify(q)}: cannot be read ("${r.error}"), should give ${want.map(name).join(" ")}`); continue; }
    const got = works.filter((w) => r.test(w)).map((w) => w.id).join(" ");
    const expect = want.slice().sort((a, b) => a - b).map(name).join(" ");
    if (got !== expect) fail(`${label}${JSON.stringify(q)}: gives [${got}], should give [${expect}]`);
  }
  return [read, refused];
}
const wName = (n) => "W" + String(n).padStart(2, "0");
const p1 = run(CASES, WORKS, wName, "");
console.log(`Part 1: ${CASES.length} strings on 20 works (${p1[0]} read, ${p1[1]} that cannot be read).`);

// ------------------------------------------------------------ Part 2: the mends

// Works written for the mends. The marks are the ones a Library text holds:
// the curly apostrophe, the hyphen of another kind, a ligature, a soft hyphen.
const MW = [
  ["M01", "Fidesz and the courts", [{ given: "G\u00e1bor", family: "Halmai" }], "Democratization", 2012, "Hungary under Fidesz.", ""],
  ["M02", "Poland and the EU\u2019s rule of law", [{ given: "Agnieszka", family: "St\u0119pi\u0144ska" }], "East European Politics", 2018,
    "The European Union and PiS.", ""],
  ["M03", "Europe\u2019s right\u2010wing populist parties", [{ given: "Jens", family: "Rydgren" }], "West European Politics", 2015,
    "Far right parties gained in Europe.", ""],
  ["M04", "The rightwing turn", [{ given: "Philip", family: "Rathgeb" }], "Party Politics", 2016, "A far-right party wins.", ""],
  ["M05", "Nationalism, populism and the US", [{ given: "Cas", family: "Mudde" }], "Government and Opposition", 2020, "The US and us.", ""],
  ["M06", "Law & Order", [{ given: "Kirk", family: "Hawkins" }], "Latin American Politics and Society", 2019,
    "A \ufb01nancial crisis and popu\u00adlocracy.", ""],
  ["M07", "What is populism?", [{ given: "Jan-Werner", family: "M\u00fcller" }], "", 2016, "Populists claim the people.", ""],
  ["M08", "Trump\u2019s America", [{ given: "Pippa", family: "Norris" }], "Perspectives on Politics", 2017, "His voters.", ""],
  ["M09", "Neo-liberal populism", [{ given: "Kurt", family: "Weyland" }], "Studies in Comparative International Development", 2010,
    "Neoliberal reforms.", ""],
  ["M10", "The populist party family", [{ given: "Luke", family: "March" }], "Party Politics", 2014, "Populist parties of the left.", ""],
  ["M11", "Notes on Europe", [{ given: "Ernesto", family: "Laclau" }], "Constellations", 2013, "A note.", "10.1234/abc_def"],
  ["M12", "Wolf in sheep\u2019s clothing", [{ given: "Crist\u00f3bal", family: "Rovira Kaltwasser" }, { given: "Cas", family: "Mudde" }], "Political Studies", 2021,
    "Europe and the Americas.", ""]
].map(([id, title, people, container, year, abstract, doi]) => prepare({ id, title, people, container, year, abstract, doi, type: A, tags: [] }));
const mName = (n) => "M" + String(n).padStart(2, "0");
const longOr = ["Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany", "Greece",
  "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland", "Portugal", "Romania", "Slovakia",
  "Slovenia", "Spain", "Sweden"].join(" OR ");
const MENDS = [
  // M1. A bracket straight after AND, OR or NOT opens a group.
  ["NOT(Fidesz)", [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  ["populist AND(europe)", [3]],
  ["(Hungary OR Poland) NOT(Fidesz)", [2]],
  ["Europe OR(Fidesz)", [1, 2, 3, 11, 12]],
  // M2. A year range with blanks.
  ["year: 2015 - 2020", [2, 3, 4, 5, 6, 7, 8]],
  ["year:2015 - 2020", [2, 3, 4, 5, 6, 7, 8]],
  ["year:2015 -2020", [2, 3, 4, 5, 6, 7, 8]],
  ["year: 2020", [5]],
  // M3. A long search is read; past 1,500 characters it is said in words.
  ["(" + longOr + ") populism", []],
  ["(" + longOr + ") law", [2]],
  ["x".repeat(1501), "A search can hold 1,500 characters at most"],
  ["(".repeat(2600) + "x" + ")".repeat(2600), "A search can hold 1,500 characters at most"],
  ["(".repeat(740) + "europe OR fidesz" + ")".repeat(740), [1, 2, 3, 11, 12]],
  // M4. In quotation marks, whole words.
  ["\"EU\"", [2]],
  ["EU", [2, 3, 11, 12]],
  ["\"US\"", [5]],
  ["\"far right\"", [3, 4]],
  ["\"right wing\"", [3]],
  ["\"right-wing\"", [3, 4]],
  ["\"neo-liberal\"", [9]],
  ["\"populist part*\"", [3, 10]],
  ["\"*wing\"", [3, 4]],
  ["\"Trump\u2019s\"", [8]],
  ["\"trump\"", [8]],
  ["\"wolf in sheep's clothing\"", [12]],
  ["title:\"populist part*\"", [3, 10]],
  // M4. exact: keeps the capitals, in the work's own text, not in the tags.
  ["exact:US", [5]],
  ["exact:us", [5]],
  ["exact:\"The US\"", [5]],
  ["exact:EU", [2]],
  ["exact:eu", []],
  ["exact:Journal", []],
  ["exact:PiS OR exact:Fidesz", [1, 2]],
  ["title:exact:\"Fidesz\"", [1]],                    // nothing before M22 of the second check
  ["title:(exact:Fidesz)", [1]],
  ["exact:", "exact: needs a word after it"],
  // M13. Look-alike marks are levelled; a star or a mark at a word's end does not count.
  ["trump's", [8]],
  ["trump\u2019s", [8]],
  ["right-wing", [3]],
  ["right\u2010wing", [3]],
  ["europe's", [3]],
  ["populism, nationalism", [5]],
  ["nationalism; populism?", [5]],
  ["populism!", [5, 7, 9]],
  ["\"law and order\"", [6]],
  ["\"law & order\"", [6]],
  ["financial", [6]],
  ["populocracy", [6]],
  ["populis*", [3, 5, 7, 9, 10]],
  ["*populis*", [3, 5, 7, 9, 10]],
  // M14. Fields of other databases are said in words; doi: is a field.
  ["ti:populism", "ti: is not a field of this box. Its fields are title:, author:, journal:, abstract:, year: and doi:."],
  ["au:mudde", "au: is not a field of this box. Its fields are title:, author:, journal:, abstract:, year: and doi:."],
  ["intitle:populism", "intitle: is not a field of this box. Its fields are title:, author:, journal:, abstract:, year: and doi:."],
  ["TS=(populism)", "TS= is not a field of this box. Its fields are title:, author:, journal:, abstract:, year: and doi:."],
  ["TS = populism", "TS= is not a field of this box. Its fields are title:, author:, journal:, abstract:, year: and doi:."],
  ["TITLE-ABS-KEY(populism)", "TITLE-ABS-KEY is not a field of this box. Its fields are title:, author:, journal:, abstract:, year: and doi:."],
  ["populism[tiab]", "[tiab] is not a field of this box. Its fields are title:, author:, journal:, abstract:, year: and doi:."],
  ["doi:10.1234/abc_def", [11]],
  ["doi:https://doi.org/10.1234/ABC_DEF", [11]],
  ["doi:10.1234", [11]],
  // M15. An author's name written any usual way; all its words of one person.
  ["author:\"Mudde, Cas\"", [5, 12]],
  ["author:\"Mudde, C.\"", [5, 12]],
  ["author:\"C. Mudde\"", [5, 12]],
  ["author:\"Cas Mudde\"", [5, 12]],
  ["author:\"Mudde C\"", [5, 12]],
  ["author:\"Rovira Kaltwasser, C.\"", [12]],
  ["author:\"Kaltwasser\"", [12]],
  ["author:\"Mudde, Crist\u00f3bal\"", []],
  ["author:\"M. Cas\"", []],
  ["author:\"J.-W. M\u00fcller\"", [7]],
  ["author:\"Mueller\"", []],
  ["author:\"M\u00fcll*\"", [7]]
];
const p2 = run(MENDS, MW, mName, "mends: ");
console.log(`Part 2: ${MENDS.length} strings for the mends on 12 works (${p2[0]} read, ${p2[1]} that cannot be read).`);

// The mends of Fable's second check (claude/stage2-batch8a-mends-and-box-asks-check-section18.md)
// that touch the reader, on the same 12 works. Each string fails without its mend.
const LONE = "A pair of quotation marks can hold five lone stars at most.";
const NOT_A_FIELD = " is not a field of this box. Its fields are title:, author:, journal:, abstract:, year: and doi:.";
const MENDS2 = [
  // M22. A field name straight after another reads as with the brackets.
  ["title:exact:Fidesz", [1]],
  ["exact:title:Fidesz", [1]],
  ["exact:title:fidesz", []],
  ["title:exact:US", [5]],
  ["exact:title:US", [5]],
  ["abstract:exact:us", [5]],
  ["exact:abstract:US", [5]],
  ["title:exact:(US OR EU)", [2, 5]],
  ["title:exact:", "title: needs a word after it"],
  // M24. A first word that begins with a star is tried at the start of words
  // (the same works, see Part 7 for the time); five lone stars in a pair at most.
  ["\"*wing populist\"", [3]],
  ["\"*liberal populism\"", [9]],
  ["\"*ism\" nationalism", [5]],
  ["\"* * * * *\"", ALL.slice(0, 12)],
  ["\"* * * * * *\"", LONE],
  ["exact:\"* * * * * *\"", LONE],
  ["\"*\" \"*\" \"*\" \"*\" \"*\" \"*\"", ALL.slice(0, 12)],
  // M31. A field of ProQuest only where its bracket closes at the end of a word.
  ["su(b)altern", []],
  ["su(b)altern OR Fidesz", [1]],
  ["ti(populism)", "ti" + NOT_A_FIELD],
  ["ti(radical right)", "ti" + NOT_A_FIELD],
  ["au(Mudde) populism", "au" + NOT_A_FIELD],
  ["pub(lic)", "pub" + NOT_A_FIELD]
];
const p2b = run(MENDS2, MW, mName, "second mends: ");
console.log(`Part 2, the second mends (M22, M24, M31): ${MENDS2.length} strings on the same 12 works (${p2b[0]} read, ${p2b[1]} that cannot be read).`);

// ------------------------------------------------------------ the box of before

// library.js at commit 177389d: fold() and fits(), the search part, word for word.
function oldFold(s) {
  return String(s === null || s === undefined ? "" : s)
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0131/g, "i").replace(/\u00df/g, "ss").replace(/\u00f8/g, "o").replace(/\u0142/g, "l");
}
function oldFits(q, text) {
  var terms = oldFold(q).split(/\s+/).filter(Boolean), i;
  for (i = 0; i < terms.length; i++) if (text.indexOf(terms[i]) < 0) return false;
  return true;
}
// The levelling of M13, written here a second time, apart from search.js: each
// mark on its own, in the text and in what is typed; then, in what is typed,
// a star or a mark at a word's end left out.
const LEVEL = [
  [/[\u00ad\u200b\u200c\u200d\u2060\ufeff]/g, ""],
  [/\ufb00/g, "ff"], [/\ufb01/g, "fi"], [/\ufb02/g, "fl"], [/\ufb03/g, "ffi"], [/\ufb04/g, "ffl"], [/[\ufb05\ufb06]/g, "st"],
  [/[\u2018\u2019\u201b\u02bc\u00b4]/g, "'"],
  [/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212\ufe58\ufe63\uff0d]/g, "-"],
  [/&/g, " and "]
];
function level(s) { return LEVEL.reduce((t, [re, to]) => t.replace(re, to), s); }
function levelledFits(q, text) {
  const terms = level(oldFold(q)).split(/\s+/).filter(Boolean)
    .map((t) => t.replace(/[,.:;?!*]+$/, "").replace(/^\*+/, "") || t);
  for (const t of terms) if (text.indexOf(t) < 0) return false;
  return true;
}

// One string of before, on a list of works: the old box on the old text, the
// new reader on the new text, and the old rule on the levelled text.
let compared = 0, more = 0, moreSeen = [];
const newForms = [];
function compare(list, works, where) {
  for (const q0 of list) {
    const q = q0.trim();
    if (!q) continue;
    const r = S.read(q, field);
    if (r.error || !r.plain) { newForms.push(q); continue; }
    compared++;
    let gained = 0;
    for (const w of works) {
      const before = oldFits(q, w.oldText), now = r.test(w);
      if (before && !now) { fail(`${where}: ${JSON.stringify(q)} no longer finds ${w.id}`); break; }
      if (now !== levelledFits(q, w.text)) { fail(`${where}: ${JSON.stringify(q)} on ${w.id} is not the old rule on the levelled text`); break; }
      if (now && !before) gained++;
    }
    if (gained) { more++; if (moreSeen.length < 12) moreSeen.push(`${JSON.stringify(q)} +${gained}`); }
  }
}
function withOld(works, raw) { works.forEach((w, i) => { w.oldText = oldFold(raw(w, i)); }); return works; }
const rawOf = (w) => {
  const e = w.e;
  const base = [e.title, w.people, e.container || "", e.publisher || "", e.year === null ? "" : e.year, (e.tags || []).join(" "), e.type || "", e.doi || ""].join(" ");
  return e.abstract ? base + " " + e.abstract : base;
};
withOld(WORKS, rawOf);
compare(CASES.slice(0, 25).map((c) => c[0]).concat(["  populism  ", "and", "or", "not", "And", "Or", "Not", "pop-ulism", "o'donnell",
  "populism: a", "title", "author", "year", "[x]", "x*", "-europe", "50%", "#populism"]), WORKS, "fixed set");

// ------------------------------------------------------------ the whole Library

const LIB = path.join(__dirname, "..", "library");
if (fs.existsSync(path.join(LIB, "library-list.json")) && fs.existsSync(path.join(LIB, "library-text.json"))) {
  const list = JSON.parse(fs.readFileSync(path.join(LIB, "library-list.json"), "utf8"));
  const text = JSON.parse(fs.readFileSync(path.join(LIB, "library-text.json"), "utf8")).text || {};
  const label = {};
  Object.keys(list.taxonomy || {}).forEach((k) => (list.taxonomy[k].tags || []).forEach((t) => { label[t.tag] = t.label; }));
  const nameOf = (tag) => label[tag] || tag.slice(tag.indexOf(":") + 1);
  // library.js, prepare() and attachText(), as they make the text of a work
  const works = (list.entries || []).map((e) => {
    const who = (e.authors || []).concat(e.editors || []);
    const people = who.map((p) => [p.given, p.family].filter(Boolean).join(" "));
    const tags = [].concat(e.approach || [], e.topic || [], e.region || [], e.country || [], e.method || []);
    const raw = [e.title, people.join(" "), e.container, e.publisher, e.year, tags.map(nameOf).join(" "),
      e.type ? nameOf(e.type) : "", e.doi].join(" ");
    const base = fold(raw);
    const t = text[e.id];
    const abstract = t && t.abstract ? t.abstract : "";
    return { id: e.id, e: Object.assign({}, e, { abstract }), persons: who.map(personOf), people: people.join(" "),
      year: typeof e.year === "number" ? e.year : null, base,
      text: abstract ? base + " " + fold(abstract) : base, oldText: oldFold(abstract ? raw + " " + abstract : raw) };
  });

  // the words of every link the site makes into the Library, as made at
  // commit 177389d: an actor's page (monitor/actors.csv, library_search) and
  // Who Counts as Populist? (a leader's last name, a party's short name or its name)
  const links = [];
  const csv = fs.readFileSync(path.join(__dirname, "..", "monitor", "actors.csv"), "utf8").split(/\r?\n/);
  const head = csv[0].split(",");
  const at = head.indexOf("library_search");
  for (const lineOf of csv.slice(1)) {
    const cells = lineOf.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || [];
    const v = (cells[at] || "").replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"');
    if (v) links.push({ before: v, after: '"' + v.replace(/"/g, "") + '"', from: "actor" });
  }
  // data/who-counts.js, librarySearch(): the same rule (M16)
  const bare = (v) => String(v || "").replace(/["\u201c\u201d\u201e\u201f\u2033]/g, "").replace(/\s+/g, " ").trim();
  const wc = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "who-counts.json"), "utf8"));
  for (const r of wc.rows || []) {
    const q = r.k === "leader" ? String(r.n || "").split(" ").slice(-1)[0] : (r.s && r.s.length > 2 ? r.s : r.n);
    const after = r.k === "leader" ? '"' + bare(String(r.n).split(" ").slice(-1)[0]) + '"'
      : r.s && r.s.length > 2 ? 'exact:"' + bare(r.s) + '"' : '"' + bare(r.n) + '"';
    if (q) links.push({ before: q, after, from: r.k === "leader" ? "leader" : r.s && r.s.length > 2 ? "short name" : "party name" });
  }
  // the two builders must hold the rule written here
  const wcSrc = fs.readFileSync(path.join(__dirname, "..", "data", "who-counts.js"), "utf8");
  if (wcSrc.indexOf('return "exact:\\"" + bare(r.s) + "\\"";') < 0) fail("data/who-counts.js no longer makes the links by the rule of this test");
  const mpSrc = fs.readFileSync(path.join(__dirname, "..", "scripts", "make_pages.py"), "utf8");
  if (mpSrc.indexOf("urllib.parse.quote('\"%s\"' % a[\"library_search\"].replace('\"', \"\"), safe=\"\")") < 0) {
    fail("scripts/make_pages.py no longer makes the actors' links by the rule of this test");
  }

  // words from the Library itself: one, two and three words of titles,
  // surnames, journals and abstracts, a part of a word, and a DOI's start
  let seed = 7;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const drawn = [];
  for (let i = 0; i < 3000; i++) {
    const w = works[rand(works.length)];
    const pool = (w.e.title + " " + (text[w.e.id] && text[w.e.id].abstract || "")).split(/\s+/).filter(Boolean);
    const k = 1 + rand(3), from = rand(Math.max(1, pool.length - k));
    const pick = pool.slice(from, from + k).join(" ");
    if (i % 10 === 0) drawn.push(((w.e.authors[0] || w.e.editors[0] || {}).family) || "x");
    else if (i % 10 === 1) drawn.push(w.e.container || w.e.publisher || "x");
    else if (i % 10 === 2) drawn.push(pick.slice(0, 1 + rand(Math.max(1, pick.length))));
    else if (i % 10 === 3 && w.e.doi) drawn.push(w.e.doi.slice(0, 8 + rand(10)));
    else drawn.push(pick);
  }

  // ---- Part 3
  const t0 = Date.now();
  compare(links.map((l) => l.before), works, "a link of the site, as before");
  compare(drawn, works, "the Library");
  console.log(`Part 3: ${compared} searches of before compared on the fixed set and on all ${works.length} works ` +
    `(${links.length} of them the words of the site's links as they were), in ${((Date.now() - t0) / 1000).toFixed(1)} s. ` +
    `None finds fewer works; each finds what the old rule finds on the levelled text; ${more} find more` +
    (moreSeen.length ? `, such as ${moreSeen.join(", ")}.` : "."));

  // ---- Part 4: every title typed whole finds its own work (M12)
  let asBefore = 0, newWay = 0, quoteMark = [];
  for (const w of works) {
    const q = w.e.title;
    const r = S.read(q, field);
    if (r.error) {
      const marks = (q.match(/["\u201c\u201d\u201e\u201f\u2033]/g) || []).length;
      if (marks % 2 === 1) { quoteMark.push(w.id); continue; }
      fail(`a title typed whole cannot be read ("${r.error}"): ${w.id} ${JSON.stringify(q)}`);
      continue;
    }
    if (r.plain) asBefore++; else newWay++;
    if (!r.test(w)) fail(`a title typed whole does not find its own work: ${w.id} ${JSON.stringify(q)}`);
  }
  console.log(`Part 4: all ${works.length} titles typed whole: ${asBefore} read as plain words, ${newWay} in a new form, ` +
    `each finding its own work; ${quoteMark.length} refused in words for a single quotation mark (${quoteMark.join(", ")}).`);
  if (quoteMark.length > 3) fail(`more titles than the three known hold a single quotation mark: ${quoteMark.length}`);

  // ---- Part 5: every example of How to Search finds works
  const HOWTO = ["populism Europe", "\"EU\"", "\"far right\"", "\"populist part*\"", "exact:US", "(Hungary OR Poland) NOT Fidesz",
    "author:\"Mudde, Cas\"", "year:2015-2020"];
  const libSrc = fs.readFileSync(path.join(LIB, "library.js"), "utf8");
  const said = [];
  for (const q of HOWTO) {
    if (libSrc.indexOf("[" + JSON.stringify(q) + "]") < 0) fail(`How to Search in library.js no longer shows ${JSON.stringify(q)}`);
    const r = S.read(q, field);
    const n = r.error ? 0 : works.filter((w) => r.test(w)).length;
    if (!n) fail(`How to Search: ${JSON.stringify(q)} finds no work${r.error ? " (" + r.error + ")" : ""}`);
    said.push(`${q} ${n}`);
  }
  console.log(`Part 5: the ${HOWTO.length} examples of How to Search each find works: ${said.join(", ")}.`);

  // ---- Part 6: the site's links, before and after (M16)
  let up = 0, down = 0, same = 0, zero = [], unread = 0;
  const rows = [], found = new Map();
  for (const l of links) {
    const before = works.filter((w) => oldFits(l.before, w.oldText)).length;
    const r = S.read(l.after, field);
    if (r.error) { unread++; fail(`the link ${JSON.stringify(l.after)} cannot be read ("${r.error}")`); continue; }
    const after = works.filter((w) => r.test(w)).length;
    if (l.from !== "actor") found.set(l.after, after);
    if (after > before) up++; else if (after < before) down++; else same++;
    if (before && !after) zero.push(`${l.after} (${before})`);
    rows.push(`${l.from}\t${l.before}\t${before}\t${l.after}\t${after}`);
  }
  console.log(`Part 6: ${links.length} links of the site into the Library, as the site now makes them: none unreadable; ` +
    `${down} find fewer works than before, ${same} the same, ${up} more; ${zero.length} that found works before find none now.` +
    (LIST_LINKS ? "" : " Run with --links to list every link."));
  if (LIST_LINKS) {
    console.log("from\tbefore, as typed\tworks\tafter, as typed\tworks");
    rows.forEach((x) => console.log(x));
  }

  // Part H of batch 8b: a link of Who Counts as Populist? is drawn only where
  // it finds works. The file of the build is made here again, from the same
  // Library, and held against search.js link by link.
  const ROOT = path.join(__dirname, "..");
  const LINKS_FILE = path.join(ROOT, "data", "library-links.json");
  let made = null;
  try {
    require("child_process").execFileSync("python3", [path.join(ROOT, "scripts", "make_links.py")], { stdio: "pipe" });
    made = JSON.parse(fs.readFileSync(LINKS_FILE, "utf8"));
  } catch (err) {
    fail(`Part 6: scripts/make_links.py did not write data/library-links.json (${err.message.split("\n")[0]})`);
  }
  if (made) {
    const none = new Set(made.none || []);
    if (made.works !== works.length) fail(`Part 6: data/library-links.json was made on ${made.works} works, the Library holds ${works.length}`);
    const drawnEmpty = [], hidden = [];
    let empty = 0;
    found.forEach((n, q) => {
      if (!n) empty++;
      if (!n && !none.has(q)) drawnEmpty.push(q);
      if (n && none.has(q)) hidden.push(`${q} (${n})`);
    });
    const strange = [...none].filter((q) => !found.has(q));
    if (drawnEmpty.length) fail(`Part 6: ${drawnEmpty.length} links of Who Counts as Populist? find no work yet are drawn: ${drawnEmpty.slice(0, 10).join(" ")}`);
    if (hidden.length) fail(`Part 6: ${hidden.length} links of Who Counts as Populist? find works yet are not drawn: ${hidden.slice(0, 10).join(" ")}`);
    if (strange.length) fail(`Part 6: data/library-links.json names ${strange.length} searches that are no link of the page: ${strange.slice(0, 10).join(" ")}`);
    console.log(`Part 6, the links of Who Counts as Populist?: ${found.size} different links, ${empty} of them find no work; ` +
      `scripts/make_links.py names exactly those ${none.size}, so the page draws ${found.size - none.size} links and none that opens an empty list.`);
  }
  const wcPage = fs.readFileSync(path.join(ROOT, "data", "who-counts.js"), "utf8");
  const wcQmd = fs.readFileSync(path.join(ROOT, "data", "who-counts.qmd"), "utf8");
  const pages = fs.readFileSync(path.join(ROOT, "scripts", "make_pages.py"), "utf8");
  [
    ["who-counts.js draws a link only where it is not in the file",
      /var search = librarySearch\(r\);\s*if \(!EMPTY \|\| !EMPTY\[search\]\) \{\s*kids\.push\(el\("p", \{\}, \[el\("a", \{ href: "\.\.\/library\/(?:index\.html)?\?search=" \+ encodeURIComponent\(search\)/, wcPage],
    ["who-counts.js reads the file, and without it draws every link",
      /PV\.load\(app\.getAttribute\("data-links"\)\)\.catch\(function \(\) \{ return null; \}\)/, wcPage],
    // the page's box is written by make_first.py since 27 December 2026
    ["the page's first view (make_first.py) names the file", /data-links="library-links\.json"/, fs.readFileSync(path.join(ROOT, "scripts", "make_first.py"), "utf8")],
    ["who-counts.qmd carries the file into the site", /\n  - library-links\.json\n/, wcQmd],
    ["make_pages.py runs make_links.py before every build",
      /runpy\.run_path\(os\.path\.join\(ROOT, "scripts", "make_links\.py"\), run_name="__main__"\)[\s\S]*\n    library_links\(\)\n    names\(\)\n/, pages],
    [".gitignore keeps the file, made at every build, out of the repository",
      /\n\/data\/library-links\.json\n/, fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8")]
  ].forEach(([what, re, src]) => { if (!re.test(src)) fail(`Part 6: ${what}: not so`); });

  // ---- Part 7: the second mends on the whole Library (M22, M24)
  const countOf = (q) => { const r = S.read(q, field); return r.error ? r.error : works.filter((w) => r.test(w)).length; };
  const inBrackets = countOf("title:(exact:US)");
  ["title:exact:US", "exact:title:US"].forEach((q) => {
    if (countOf(q) !== inBrackets) fail(`Part 7: ${q} finds ${countOf(q)} works, title:(exact:US) finds ${inBrackets} (M22)`);
  });
  // A first word with a star at its start finds the works a plain pattern
  // finds, written here a second time with a look behind (node reads it):
  // the word's start, any letters, the letters typed, and so on.
  const L = "[\\p{L}\\p{N}\\p{M}]";
  function reference(q) {
    const words = fold(q.replace(/"/g, "")).split(/\s+/);
    const src = words.map((x) => (/^\*/.test(x) ? L + "*" : "") + x.replace(/^\*+|\*+$/g, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/(.)-(?=.)/g, "$1(?:-+|\\s+)?") + (/\*$/.test(x) ? L + "*" : "")).join("(?:\\s+|-+)");
    const re = new RegExp("(?<!" + L + ")" + src + "(?!" + L + ")", "u");
    return works.filter((w) => re.test(w.text)).length;
  }
  const STARRED = ["\"*populis* part*\"", "\"*ism *ist\"", "\"*populism\"", "\"*wing\"", "\"*right-wing\"", "\"*cratic party\"",
    "\"*isation\"", "\"*pop* *ism\"", "\"*e* *a*\""];
  const timed = [];
  for (const q of STARRED) {
    const t = Date.now(), n = countOf(q), ms = Date.now() - t;
    timed.push(`${q} ${n} in ${ms} ms`);
    if (n !== reference(q)) fail(`Part 7: ${q} finds ${n} works, the plain pattern ${reference(q)} (M24)`);
    if (ms > 200) fail(`Part 7: ${q} takes ${ms} ms on the whole Library, more than 200 (M24)`);
  }
  const many = Array(150).fill("\"*e* *a*\"").join(" ");
  let t1 = Date.now();
  const nMany = countOf(many), msMany = Date.now() - t1;
  if (msMany > 5000) fail(`Part 7: 150 phrases of "*e* *a*" take ${msMany} ms on the whole Library, more than 5 seconds (M24)`);
  const stars = "\"" + Array(20).fill("*").join(" ") + "\"";
  if (countOf(stars) !== LONE) fail(`Part 7: 20 lone stars in one pair of quotation marks are not said in words (M24)`);
  console.log(`Part 7: title:exact:US and exact:title:US find what title:(exact:US) finds, ${inBrackets} works. ` +
    `A first word with a star at its start, each the works of the plain pattern and quick: ${timed.join("; ")}. ` +
    `150 phrases of "*e* *a*" (${many.length} characters): ${nMany} works in ${msMany} ms. 20 lone stars in one pair are said in words.`);
} else {
  console.log(`Part 3: ${compared} searches of before compared on the fixed set. The Library's files are not here, so not on the whole Library, and Parts 4 to 6 are not run.`);
}

if (failures.length) {
  console.log("");
  console.log("FAILED: " + failures.length);
  failures.forEach((f) => console.log("  " + f));
  process.exit(1);
}
console.log("All pass");
