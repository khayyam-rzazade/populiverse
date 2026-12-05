// The test of Bring Your Own Library's reading and matching (master plan,
// section 18, stage 2, batch 8, Part C, C1 and C2). It runs with node alone:
//
//   cd ~/populiverse && node scripts/test_bring.js
//
// Part 1. Files as Zotero, EndNote and Mendeley write them, in BibTeX, RIS and
// CSL JSON, each with the works it must give: DOI, title, first author, year,
// journal or book, kind. A file of another kind is refused in words. What is
// read keeps none of the notes, keywords, abstracts or keys of the file.
// Part 2. The matching, on a small Library: by DOI first; without a DOI by the
// same title, year within one and first author; anything less sure apart as
// "Possibly the Same", and the reader's own yes or no.
//
// At the end it prints "All pass", or each failure, and exits with 1 on one.

"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const R = require(path.join(__dirname, "..", "workspace", "bring-read.js"));

const failures = [];
function same(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) failures.push(`${name}\n    got  ${g}\n    want ${w}`);
}
const short = (w) => [w.doi, w.title, w.people.split(";")[0], w.year, w.container, w.kind];

// ------------------------------------------------------------ Part 1: files

const ZOTERO_BIB = String.raw`
@comment{jabref-meta: databaseType:bibtex;}
@string{gao = "Government and Opposition"}
@article{mudde_populist_2004,
	title = {The {Populist} {Zeitgeist}},
	volume = {39},
	doi = {10.1111/j.1477-7053.2004.00135.x},
	journal = gao,
	author = {Mudde, Cas},
	year = {2004},
	note = {SECRET-NOTE read for chapter 2},
	keywords = {SECRET-KEYWORD},
	abstract = {SECRET-ABSTRACT},
	pages = {541--563},
}
@book{mudde_populism_2017,
	address = {New York},
	title = {Populism: {A} {Very} {Short} {Introduction}},
	publisher = {Oxford University Press},
	author = {Mudde, Cas and Rovira Kaltwasser, Crist{\'o}bal},
	year = {2017},
	url = {https://doi.org/10.1093/actrade/9780190234874.001.0001},
}
@incollection{tas_2022,
	title = "The chronopolitics of national populism: {T}urkey",
	booktitle = {Populism and {Time}},
	author = {Ta{\c{s}}, Hakk{\i}},
	date = {2022-03-01},
}
@article{nodoi,
	title = {Der {\"O}sterreichische Rechtspopulismus -- eine {\"U}bersicht},
	author = {M{\"u}ller, Jan-Werner and others},
	journaltitle = {{\"O}sterreichische Zeitschrift f{\"u}r Politikwissenschaft},
	year = 2016,
	month = mar,
}
@misc{empty_entry,
	note = {nothing to read here},
}
@article{corporate,
	title = {Report on populism},
	author = {{European Commission} and Smith, J.},
	year = {2019},
}
`;

const ENDNOTE_RIS = [
  "TY  - JOUR",
  "AU  - Destradi, Sandra",
  "AU  - Plagemann, Johannes",
  "TI  - Populism and International Relations: (Un)predictability, personalisation, and the reinforcement",
  "  of existing trends in world politics",
  "PY  - 2019",
  "JO  - Review of International Studies",
  "DO  - 10.1017/S0260210519000184",
  "N1  - SECRET-NOTE",
  "KW  - SECRET-KEYWORD",
  "AB  - SECRET-ABSTRACT",
  "ER  - ",
  "",
  "TY  - BOOK",
  "AU  - Moffitt, Benjamin",
  "TI  - The Global Rise of Populism",
  "PY  - 2016",
  "PB  - Stanford University Press",
  "ER  - ",
  "",
  "TY  - CHAP",
  "A1  - Wehner, Leslie",
  "T1  - Populist foreign policy",
  "BT  - The Routledge Handbook of Populism and Foreign Policy",
  "Y1  - 2025/01/02/",
  "UR  - https://doi.org/10.4324/9781003000000-3",
  "ER  - ",
  "",
  "TY  - GEN",
  "N1  - no title, no DOI",
  "ER  - "
].join("\r\n");

const ZOTERO_CSL = JSON.stringify([
  { id: "http://zotero.org/x/1", type: "article-journal", title: "What is populism?", "container-title": "Political Studies",
    author: [{ family: "Canovan", given: "Margaret" }], issued: { "date-parts": [["1999", 2]] }, DOI: "10.1111/1467-9248.00184",
    note: "SECRET-NOTE", abstract: "SECRET-ABSTRACT" },
  { id: 2, type: "book", title: "Populism in Europe and the Americas", editor: [{ family: "Mudde", given: "Cas" }],
    issued: { raw: "2012" }, publisher: "Cambridge University Press" },
  { id: 3, type: "chapter", title: "Populism and the media", "container-title": ["The Oxford Handbook of Populism"],
    author: [{ literal: "Benjamin Moffitt" }], issued: { "date-parts": [[2017]] } },
  { id: 4, type: "webpage", note: "nothing" }
]);

let r = R.read(ZOTERO_BIB);
same("BibTeX: format", r.format, "BibTeX");
same("BibTeX: works", r.works.map(short), [
  ["10.1111/j.1477-7053.2004.00135.x", "The Populist Zeitgeist", "Mudde, Cas", "2004", "Government and Opposition", "article"],
  ["10.1093/actrade/9780190234874.001.0001", "Populism: A Very Short Introduction", "Mudde, Cas", "2017", "", "book"],
  ["", "The chronopolitics of national populism: Turkey", "Taş, Hakkı", "2022", "Populism and Time", "chapter"],
  ["", "Der Österreichische Rechtspopulismus – eine Übersicht", "Müller, Jan-Werner", "2016", "Österreichische Zeitschrift für Politikwissenschaft", "article"],
  ["", "Report on populism", "European Commission", "2019", "", "article"]
]);
same("BibTeX: the second author", r.works[1].people, "Mudde, Cas; Rovira Kaltwasser, Cristóbal");
same("BibTeX: unread", r.unread, 1);
same("BibTeX: nothing of the notes, keywords or abstract", /SECRET/.test(JSON.stringify(r.works)), false);

r = R.read(ENDNOTE_RIS);
same("RIS: format", r.format, "RIS");
same("RIS: works", r.works.map(short), [
  ["10.1017/s0260210519000184",
   "Populism and International Relations: (Un)predictability, personalisation, and the reinforcement of existing trends in world politics",
   "Destradi, Sandra", "2019", "Review of International Studies", "article"],
  ["", "The Global Rise of Populism", "Moffitt, Benjamin", "2016", "", "book"],
  ["10.4324/9781003000000-3", "Populist foreign policy", "Wehner, Leslie", "2025", "The Routledge Handbook of Populism and Foreign Policy", "chapter"]
]);
same("RIS: unread", r.unread, 1);
same("RIS: nothing of the notes, keywords or abstract", /SECRET/.test(JSON.stringify(r.works)), false);

r = R.read(ZOTERO_CSL);
same("CSL JSON: format", r.format, "CSL JSON");
same("CSL JSON: works", r.works.map(short), [
  ["10.1111/1467-9248.00184", "What is populism?", "Canovan, Margaret", "1999", "Political Studies", "article"],
  ["", "Populism in Europe and the Americas", "Mudde, Cas", "2012", "", "book"],
  ["", "Populism and the media", "Benjamin Moffitt", "2017", "The Oxford Handbook of Populism", "chapter"]
]);
same("CSL JSON: unread", r.unread, 1);
same("CSL JSON: nothing of the notes or abstract", /SECRET/.test(JSON.stringify(r.works)), false);

same("another kind of file is refused in words", R.read("Title,Author\nPopulism,Mudde\n").error,
  "This file is not BibTeX, RIS or CSL JSON. Export your library in one of these three, and choose that file.");
same("broken CSL JSON is refused in words", typeof R.read("[{\"title\": ").error, "string");
same("an empty file gives no work", R.read("").error ? "refused" : "read", "refused");

// The bytes of a file: UTF-8, or Windows-1252 as older EndNote writes it.
const latin = Uint8Array.from([0x54, 0x59, 0x20, 0x20, 0x2d, 0x20, 0x4a, 0x4f, 0x55, 0x52, 0x0a, 0x54, 0x49, 0x20, 0x20, 0x2d, 0x20,
  0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72, 0x0a, 0x45, 0x52, 0x20, 0x20, 0x2d, 0x20]);
same("Windows-1252 bytes", R.read(R.decode(latin)).works[0].title, "Müller");
same("UTF-8 with a BOM", R.decode(new TextEncoder().encode("﻿@article{a, title={Über}}")).charAt(0), "@");

// Long and odd text stays as text, cut to its length.
r = R.read(`@article{x, title = {<script>alert(1)</script> ${"long ".repeat(200)}}, author={=HYPERLINK("x"), A}, year={2020}}`);
same("text stays as it was typed", r.works[0].title.slice(0, 25), "<script>alert(1)</script>");
same("a title is cut to 500", r.works[0].title.length, 500);
same("a name stays as typed", r.works[0].people, "=HYPERLINK(\"x\"), A");

// ------------------------------------------------------------ Part 2: matching

const LIB = [
  { id: "L1", doi: "10.1111/j.1477-7053.2004.00135.x", title: "The Populist Zeitgeist", year: 2004, authors: [{ family: "Mudde", given: "Cas" }] },
  { id: "L2", doi: "", title: "Populism and Time", year: 2021, authors: [{ family: "Taş", given: "Hakkı" }] },
  { id: "L3", doi: "10.9999/other", title: "The Global Rise of Populism", year: 2016, authors: [{ family: "Moffitt", given: "Benjamin" }] },
  { id: "L4", doi: "", title: "What Is Populism?", year: 2016, authors: [{ family: "Müller", given: "Jan-Werner" }] },
  { id: "L5", doi: "10.5555/l5", title: "Populism and the Media", year: 2017, authors: [{ family: "Somebody", given: "Else" }] },
  { id: "L6", doi: "10.5555/l6", title: "Populism in Europe and Latin America: Threat or Corrective for Democracy?", year: 2012,
    editors: [{ family: "Mudde", given: "Cas" }] },
  { id: "L7", doi: "", title: "Twins", year: 2010, authors: [{ family: "Same", given: "A" }] },
  { id: "L8", doi: "", title: "Twins", year: 2010, authors: [{ family: "Same", given: "B" }] }
];
const idx = R.index(LIB);
const mine = (o) => Object.assign({ doi: "", title: "", people: "", year: "", answer: "", answerRef: "" }, o);
const place = (w) => { const s = R.sortOut(mine(w), idx); return [s.place, s.e ? s.e.id : null, s.how || null]; };
const CASES = [
  ["the same DOI, whatever the title", { doi: "https://doi.org/10.1111/J.1477-7053.2004.00135.X", title: "Another title" }, ["in", "L1", "doi"]],
  ["no DOI: the same title, year and surname", { title: "The populist zeitgeist", people: "Mudde, C.", year: "2004" }, ["in", "L1", "title"]],
  ["the title levelled: marks, case and spaces", { title: "THE  POPULIST—ZEITGEIST!", people: "MUDDE, Cas", year: "2005" }, ["in", "L1", "title"]],
  ["the year within one, and accents levelled", { title: "Populism and time", people: "Tas, H.", year: "2022" }, ["in", "L2", "title"]],
  ["the year two apart: only possibly", { title: "Populism and time", people: "Taş, H.", year: "2023" }, ["maybe", "L2", null]],
  ["another surname: only possibly", { title: "The Populist Zeitgeist", people: "Smith, J.", year: "2004" }, ["maybe", "L1", null]],
  ["no year: only possibly", { title: "The Populist Zeitgeist", people: "Mudde, Cas" }, ["maybe", "L1", null]],
  ["a DOI the Library does not hold, and the Library's own DOI differs: only possibly",
    { doi: "10.1234/moffitt", title: "The Global Rise of Populism", people: "Moffitt, B.", year: "2016" }, ["maybe", "L3", null]],
  ["a DOI the Library does not hold, and the Library work has none: the same",
    { doi: "10.1234/muller", title: "What is populism?", people: "Müller, Jan-Werner", year: "2017" }, ["in", "L4", "title"]],
  ["a title the Library does not hold", { title: "Populism in Ruritania", people: "Nobody, A.", year: "2020" }, ["out", null, null]],
  ["a DOI the Library does not hold and no title near", { doi: "10.1234/new", title: "Something new", year: "2020" }, ["out", null, null]],
  ["two Library works answer the rule: only possibly", { title: "Twins", people: "Same, C.", year: "2010" }, ["maybe", "L7", null]],
  ["the main title of a long title, the same year and author: only possibly",
    { title: "Populism in Europe and Latin America", people: "Mudde, Cas", year: "2012" }, ["maybe", "L6", null]],
  ["a short main title is never enough", { title: "Populism: a new book", people: "Mudde, Cas", year: "2017" }, ["out", null, null]],
  ["the reader said yes", { title: "Populism and time", people: "Taş, H.", year: "2023", answer: "yes", answerRef: "L2" }, ["in", "L2", "yours"]],
  ["the reader said no", { title: "Populism and time", people: "Taş, H.", year: "2023", answer: "no", answerRef: "L2" }, ["out", null, null]],
  ["a yes about another Library work does not count", { title: "Populism and time", people: "Taş, H.", year: "2023", answer: "yes", answerRef: "L9" }, ["maybe", "L2", null]]
];
CASES.forEach(([name, w, want]) => same("match: " + name, place(w), want));

// ------------------------------------------------------------ Part 3: the mends of Fable's check

// M6. A DOI with LaTeX marks, as Zotero and Mendeley write an underscore.
const UNDERSCORE_BIB = String.raw`
@incollection{a, title = {Populism in Latin America}, author = {de la Torre, Carlos}, year = {2015},
  booktitle = {Populism}, doi = {10.1007/978-3-319-17629-1{\_}2}}
@incollection{b, title = {Populism in Asia}, author = {Mizuno, Kosuke}, year = {2015},
  booktitle = {Populism}, doi = {10.1007/978-3-319-17629-1\_3}}
@article{c, title = {Old wiley}, author = {Smith, Ann}, year = {1999}, journal = {J},
  doi = {10.1002/(SICI)1097-0118{\textless}1::AID-JGT1{\textgreater}3.0.CO;2-Z}}
@article{d, title = {An address}, author = {Smith, Ann}, year = {2001}, journal = {J},
  url = {https://doi.org/10.1007/978-3-319-17629-1\_4}}`;
same("M6: the LaTeX marks come off a DOI", R.read(UNDERSCORE_BIB).works.map((w) => w.doi),
  ["10.1007/978-3-319-17629-1_2", "10.1007/978-3-319-17629-1_3", "10.1002/(sici)1097-0118<1::aid-jgt1>3.0.co;2-z", "10.1007/978-3-319-17629-1_4"]);
const UL = R.index([{ id: "U1", doi: "10.1007/978-3-319-17629-1_2", title: "Populism in Latin America", year: 2015 }]);
same("M6: and the work is found by its DOI", R.sortOut(R.read(UNDERSCORE_BIB).works[0], UL).how, "doi");

// M12. RIS: the journal's full name before its short one.
const SHORT_RIS = ["TY  - JOUR", "TI  - The populist zeitgeist", "AU  - Mudde, Cas", "PY  - 2004", "JO  - Gov. Oppos.",
  "JF  - Government and Opposition", "ER  - ", ""].join("\r\n");
same("M12: RIS takes JF before JO", R.read(SHORT_RIS).works[0].container, "Government and Opposition");

// M7, M8, M10, M11. A Library with a book and its reviews, an article and a
// book of one name, a title with "and", and a work titled "Constructor".
const LIB2 = [
  { id: "R1", type: "type:book-review", title: "What Is Populism?", year: 2018, authors: [{ family: "Deo", given: "Neil" }] },
  { id: "B1", type: "type:book", title: "What Is Populism?", year: 2016, authors: [{ family: "Müller", given: "Jan-Werner" }] },
  { id: "R2", type: "type:book-review", title: "What Is Populism?", year: 2017, authors: [{ family: "Ostiguy", given: "Pierre" }] },
  { id: "A1", type: "type:article", title: "The Ideational Approach to Populism", year: 2017,
    authors: [{ family: "Hawkins", given: "Kirk A." }, { family: "Rovira Kaltwasser", given: "Cristóbal" }] },
  { id: "B2", type: "type:book", title: "Populism and Development", year: 2015, authors: [{ family: "Hess", given: "Kevin" }] },
  { id: "A2", type: "type:article", title: "Law and Order in Latin America", year: 2012, authors: [{ family: "Hawkins", given: "Kirk" }] },
  { id: "C1", type: "type:article", title: "Constructor", year: 2020, authors: [{ family: "Builder", given: "Bob" }] }
];
let idx2 = null;
try { idx2 = R.index(LIB2); } catch (e) { failures.push("M11: a Library work titled Constructor stops the index: " + e.message); }
const place2 = (w) => {
  try { const s = R.sortOut(mine(w), idx2 || R.index([])); return [s.place, s.e ? s.e.id : null, s.how || null]; }
  catch (e) { return ["stopped", e.message]; }
};
const MULLER = { title: "What Is Populism?", people: "Müller, Jan-Werner", year: "2019", kind: "book" };
const MENDS = [
  ["M7: among works of one title, the one of the same author first", MULLER, ["maybe", "B1", null]],
  ["M7: Mueller is Müller for that", Object.assign({}, MULLER, { people: "Mueller, Jan-Werner" }), ["maybe", "B1", null]],
  ["M7: after Not the Same, the next one, the nearest in year", Object.assign({}, MULLER, { notSame: ["B1"] }), ["maybe", "R1", null]],
  ["M7: and the next", Object.assign({}, MULLER, { notSame: ["B1", "R1"] }), ["maybe", "R2", null]],
  ["M7: after Not the Same to every one, not in the Library", Object.assign({}, MULLER, { notSame: ["B1", "R2", "R1"] }), ["out", null, null]],
  ["M7: Same Work on the second one counts", Object.assign({}, MULLER, { notSame: ["B1"], answer: "yes", answerRef: "R2" }), ["in", "R2", "yours"]],
  ["M8: a book is not the article of its name", { title: "The Ideational Approach to Populism", people: "Hawkins, Kirk A.", year: "2018", kind: "book" },
    ["maybe", "A1", null]],
  ["M8: an article is not the book of its name", { title: "Populism and Development", people: "Hess, Kevin", year: "2014", kind: "article" },
    ["maybe", "B2", null]],
  ["M8: the article of its name is the same", { title: "The Ideational Approach to Populism", people: "Hawkins, K.", year: "2017", kind: "article" },
    ["in", "A1", "title"]],
  ["M10: & is and", { title: "Law & Order in Latin America", people: "Hawkins, Kirk", year: "2012", kind: "article" }, ["in", "A2", "title"]],
  ["M11: a work of yours titled Constructor", { title: "Constructor", people: "Builder, Bob", year: "2020", kind: "article" }, ["in", "C1", "title"]],
  ["M11: and one the Library lacks", { title: "toString", people: "Builder, Bob", year: "2020" }, ["out", null, null]]
];
MENDS.forEach(([name, w, want]) => same(name, place2(w), want));

// M5, M9. What can be suggested, and what the main button sends.
same("M5: a DOI, a title and a year", R.suggestable({ doi: "10.1234/x", title: "A", year: "2020" }), "");
same("M5: no year", R.suggestable({ doi: "10.1234/x", title: "A", year: "" }), "No year, so it cannot be suggested.");
same("M5: a DOI alone", R.suggestable({ doi: "10.1234/x", title: "", year: "2020" }), "No title, so it cannot be suggested.");
same("M5: no DOI", R.suggestable({ doi: "", title: "A", year: "2020" }), "No DOI, so it cannot be suggested.");
same("M9: about populism, by the title", [R.aboutPopulism({ title: "Anti-Populism in Greece" }), R.aboutPopulism({ title: "Party systems" }),
  R.aboutPopulism({ title: "POPULIST leaders" })], [true, false, true]);

// M12. Find It with a DOI sends the title, journal, year and surname as well.
const box = { location: { hostname: "example.org" }, window: {}, URL };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "workspace", "findit.js"), "utf8"), box);
const F = box.window.PVFindIt;
const open = (e) => { const u = new URL(F.url("https://resolver.example.edu/openurl?sid=x", e)); return ["rft_id", "rft.genre", "rft.atitle", "rft.jtitle", "rft.btitle", "rft.date", "rft.aulast"].map((k) => u.searchParams.get(k)); };
same("M12: Find It with a DOI sends the rest too", open({ doi: "10.1111/j.1477-7053.2004.00135.x", title: "The Populist Zeitgeist",
  container: "Government and Opposition", year: 2004, authors: [{ family: "Mudde", given: "Cas" }], type: "type:article" }),
  ["info:doi/10.1111/j.1477-7053.2004.00135.x", "article", "The Populist Zeitgeist", "Government and Opposition", null, "2004", "Mudde"]);
same("M12: and a book without a DOI as before", open({ title: "What Is Populism?", year: 2016, authors: [{ family: "Müller" }], type: "type:book" }),
  [null, "book", null, null, "What Is Populism?", "2016", "Müller"]);

console.log(`Part 1: 3 files (BibTeX, RIS, CSL JSON) and 6 checks of odd input. Part 2: ${CASES.length} cases of matching. ` +
  `Part 3: ${MENDS.length + 11} checks of the mends.`);
if (failures.length) {
  console.log("");
  console.log("FAILED: " + failures.length);
  failures.forEach((f) => console.log("  " + f));
  process.exit(1);
}
console.log("All pass");
