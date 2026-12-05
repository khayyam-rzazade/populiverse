// The test of The Box Asks, the lines under the Library's search box (master
// plan, section 18, stage 2, batch 8a; claude/stage2-batch8a-box-asks-plan.md).
// It runs with node alone, nothing to install:
//
//   cd ~/populiverse && node scripts/test_ask.js
//
// Part 1. A fixed small Library, written below, and for each of the eight
// lines (A to H) ten cases or more, each with the sentence and the number it
// must give. Every line is pressed, and the number it names must be the
// number of works the list then shows.
//
// Part 2. Where no line may show: populism, Trump, a DOI, a title typed whole,
// a string that cannot be read, and what the reader did not type (a word in
// brackets, after NOT, in a field, or written with exact:).
//
// Part 3. The rules of the line: at most two lines, in the order of the plan;
// the filters counted; the words of a line are text, never markup.
//
// Part 4. The page: library.js asks only about what was typed into the box or
// written by a press, never about a search that came in a link (the site's
// own links, or one a reader shared); a press writes an ordinary search into
// the address. The small file of names is written from the site's own files.
//
// Part 5. The whole Library (library/library-list.json and library-text.json):
// every example of the plan, and 500 searches drawn from the Library itself,
// each line pressed and its number compared with the list after the press.
// The searches of Part 2 again; every title typed whole; the time each takes,
// printed (only a search of more than five seconds fails, M35).
//
// Part 6. The mends of Fable's second check (M17 to M31) and of the check of
// the second mends (M32 to M35), on the whole Library and on small Libraries
// written for them. On the whole Library it fails only on what cannot move as
// the Library grows (M34) and prints the lists of 4 December beside today's.
// Part 4 also holds the count of the Library's head, written with its comma
// (batch 8b, Part H).
//
// At the end it prints "All pass", or each failure, and exits with 1 on a failure.

"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const S = require(path.join(ROOT, "library", "search.js"));
const A = require(path.join(ROOT, "library", "ask.js"));
const fold = S.fold;

let failures = 0;
function fail(msg) { failures++; console.log("FAIL " + msg); }

// ------------------------------------------------------------ the works, as library.js prepares them

function prepared(list, label) {
  const nameOf = (tag) => label[tag] || tag.slice(tag.indexOf(":") + 1);
  return list.map((e, i) => {
    const who = (e.authors || []).concat(e.editors || []);
    const people = who.map((p) => [p.given, p.family].filter(Boolean).join(" "));
    const tags = [].concat(e.approach || [], e.topic || [], e.region || [], e.country || [], e.method || []);
    const base = fold([e.title, people.join(" "), e.container, e.publisher, e.year, tags.map(nameOf).join(" "),
      e.type ? nameOf(e.type) : "", e.doi].join(" "));
    return {
      e, order: i, year: typeof e.year === "number" ? e.year : null, base,
      text: e.abstract ? base + " " + fold(e.abstract) : base,
      values: { approach: e.approach || [], topic: e.topic || [], region: e.region || [], country: e.country || [],
        method: e.method || [], type: e.type ? [e.type] : [], journal: [] },
      raw: [e.title, people.join(" "), e.container, e.publisher, tags.map(nameOf).join(" "), e.abstract].join(" ")
    };
  });
}

// library.js, fieldText()
function field(w, name) {
  if (name === "year") return w.year;
  if (name === "abstract") return w.text.length > w.base.length ? w.text.slice(w.base.length + 1) : "";
  const f = w.fields || (w.fields = {});
  if (f[name] !== undefined) return f[name];
  const e = w.e, who = (e.authors || []).concat(e.editors || []);
  const people = who.map((p) => [p.given, p.family].filter(Boolean).join(" ")).join(" ");
  f[name] = name === "title" ? fold(e.title) : name === "journal" ? fold(e.container) : name === "author" ? fold(people)
    : name === "doi" ? fold(e.doi) : name === "own:title" ? S.foldCase(e.title) : name === "own:journal" ? S.foldCase(e.container)
    : name === "own:author" ? S.foldCase(people) : name === "own:abstract" ? S.foldCase(e.abstract)
    : name === "own" ? S.foldCase([e.title, people, e.container, e.abstract].join(" "))
    : name === "persons" ? who.map((p) => ({ given: S.nameWords(fold(p.given)), family: S.nameWords(fold(p.family)) })) : "";
  return f[name];
}

function has(w, tag) { return (w.values[tag.slice(0, tag.indexOf(":"))] || []).indexOf(tag) >= 0; }

function context(works, names, keep, ticked) {
  return { works, field, has, names, cache: {}, words: A.wordsOf(works), raw: (w) => w.raw,
    keep: keep || (() => true), ticked: ticked || (() => false), anyFilter: !!keep };
}

// The number of works of the view a search finds, read by search.js alone.
function count(ctx, q, tag) {
  const r = q.trim() ? S.read(q, field) : { test: null };
  if (r.error) return -1;
  return ctx.works.filter((w) => ctx.keep(w) && (!tag || has(w, tag)) && (!r.test || r.test(w))).length;
}

// Every line pressed: the number it names is the number the list then shows,
// and a line that says "more" keeps every work found now.
function pressAll(ctx, q, lines, where) {
  const now = count(ctx, q);
  for (const l of lines) {
    if (l.now !== now) fail(`${where}: ${JSON.stringify(q)} line ${l.kind} counts ${l.now} works now, the list shows ${now}`);
    const after = count(ctx, l.press.search, l.press.tick);
    if (after < 0) { fail(`${where}: ${JSON.stringify(q)} line ${l.kind} writes a search that cannot be read: ${JSON.stringify(l.press.search)}`); continue; }
    const named = l.more ? now + l.n : l.n;
    if (after !== named) fail(`${where}: ${JSON.stringify(q)} line ${l.kind} says ${l.n}${l.more ? " more" : ""}, the list after the press shows ${after} (named ${named}): ${l.text}`);
    if (!/\d/.test(l.text)) fail(`${where}: ${JSON.stringify(q)} line ${l.kind} names no number: ${l.text}`);
    if (l.press.search === q && !l.press.tick) fail(`${where}: ${JSON.stringify(q)} line ${l.kind} would change nothing`);
    if (l.more) {
      const rn = S.read(q, field), rp = S.read(l.press.search, field);
      const lost = ctx.works.filter((w) => ctx.keep(w) && (!rn.test || rn.test(w)) && !(rp.test ? rp.test(w) : true)).length;
      if (lost) fail(`${where}: ${JSON.stringify(q)} line ${l.kind} says "more" but the press loses ${lost} works`);
    }
    const shown = A.lines(l.press.search, ctx);   // the search written by a press reads again
    pressed++;
    if (shown === null) fail(`${where}: the press of ${l.kind} gives nothing`);
  }
}
let pressed = 0;

// ------------------------------------------------------------ Part 1: a fixed small Library

// Each group: how many works, their abstract, and their tags. Every work also
// names populism, as nearly every work of the Library does.
const LABEL = {
  "country:hungary": "Hungary", "country:poland": "Poland", "country:croatia": "Croatia", "country:germany": "Germany",
  "country:spain": "Spain", "country:united-states": "United States", "country:united-kingdom": "United Kingdom",
  "region:europe": "Europe", "region:north-america": "North America"
};
const GROUPS = [
  // A: EU inside longer words; nation; war
  [4, "The EU and its member states."], [6, "Politics in Europe moves."], [4, "European parties gain votes."],
  [3, "Euroscepticism is strong."],
  [2, "Each nation has a story."], [5, "National elections matter."], [4, "Nationalism returns."], [3, "International order shifts."],
  [2, "The war changed politics."], [6, "A turn towards the right."], [2, "Moving forward together."],
  // B: US and us; VOX and Vox
  [12, "US foreign policy turns inward."], [12, "Leaders tell us who the people are."],
  [10, "VOX entered parliament."], [11, "Vox gained seats.", ["country:spain"]],
  // C: British and American twins
  [4, "Affective polarisation deepens."], [6, "Affective polarization deepens."],
  [3, "Voting behaviour changes."], [4, "Voting behavior changes."],
  [3, "The labour market shrinks."], [5, "The labor market shrinks."],
  [3, "The centre ground holds."], [3, "The center ground holds."],
  [3, "Military defence grows."], [4, "Military defense grows."],
  [1, "A judgement of the court."], [2, "A judgment of the court."],
  // D: plurals that do not hold the singular
  [3, "The party won."], [2, "A crisis came."], [2, "One woman led."], [2, "A phenomenon spread."], [2, "One criterion held."],
  [2, "A populist party rose."], [2, "A referendum was held."],
  [22, "Many parties, crises, women, phenomena, criteria, populist parties and nations.", [], "alternate"],
  [2, "Two referenda were held."],
  // E: hyphen, blank or joined
  [4, "Right-wing actors mobilise."], [3, "Right wing actors mobilise."], [2, "Rightwing actors mobilise."],
  [4, "Far-right voters turn out."], [3, "Far right voters turn out."],
  [3, "Neoliberal reforms spread."], [3, "Neo-liberal reforms spread."], [1, "Neo liberal reforms spread."],
  [3, "Cooperation fails."], [3, "Co-operation fails."],
  [3, "Post-truth politics."], [3, "Post truth politics."],
  // F: countries and regions, tagged or only named
  [5, "Hungary changes its courts.", ["country:hungary", "region:europe"]], [3, "Courts are captured.", ["country:hungary", "region:europe"]],
  [2, "Hungary is named only in passing."],
  [4, "The United States elects.", ["country:united-states", "region:north-america"]], [2, "The U.S. Congress votes.", ["country:united-states", "region:north-america"]],
  [2, "The United States is named in passing."],
  [3, "Britain leaves.", ["country:united-kingdom", "region:europe"]], [2, "England votes.", ["country:united-kingdom", "region:europe"]],
  [2, "The Balkans are studied.", ["region:europe"]],
  [3, "Poland and its courts.", ["country:poland", "region:europe"]],
  // G: the names of a party
  [5, "The AfD won votes.", ["country:germany"]], [3, "Alternative for Germany campaigns.", ["country:germany"]],
  [2, "Alternative für Deutschland grows.", ["country:germany"]],
  [4, "PiS governs.", ["country:poland"]], [3, "Law and Justice governs.", ["country:poland"]], [1, "Law and Justice in a small party.", ["country:croatia"]],
  [2, "Prawo i Sprawiedliwość rules.", ["country:poland"]],
  [3, "Podemos rose.", ["country:spain"]], [6, "We can do better."],
  // H and the lines that must not show
  [4, "Trump won."], [1, "Trumpism spreads."], [2, "Poland or Hungary."]
];

const NAMES = {
  places: [
    { tag: "country:hungary", about: "Hungary", names: ["Hungary"], exact: [] },
    { tag: "country:poland", about: "Poland", names: ["Poland"], exact: [] },
    { tag: "country:united-states", about: "the United States", names: ["United States"], exact: ["US", "USA", "U.S.", "U.S"] },
    { tag: "country:united-kingdom", about: "the United Kingdom", names: ["United Kingdom", "britain", "england"], exact: ["UK", "U.K."] },
    { tag: "region:europe", about: "Europe", names: ["Europe", "european", "balkan*"], exact: [] }
  ],
  parties: [
    { c: "country:germany", short: "AfD", names: ["Alternative for Germany", "Alternative für Deutschland"] },
    { c: "country:poland", short: "PiS", names: ["Law and Justice", "Prawo i Sprawiedliwosc"] },
    { c: "country:croatia", short: "PiP", names: ["Law and Justice", "Pravo i Pravda"] },
    { c: "country:spain", names: ["Podemos", "We Can"] }
  ]
};

// [how many, abstract, tags, years]: the years alternate 2020 and 2021 where
// "alternate" is written, so that a filter of the year halves the group.
function worksOf(groups, prefix) {
  const out = [];
  groups.forEach(([n, abstract, tags, years]) => {
    for (let i = 0; i < n; i++) {
      const id = prefix + String(out.length + 1).padStart(3, "0");
      out.push({ id, title: "Work " + id, authors: [{ given: "Ana", family: "Writer" }], editors: [], container: "A Journal",
        year: years === "alternate" ? 2020 + (i % 2) : 2020, type: "type:article", abstract: abstract + " Populism.",
        country: (tags || []).filter((t) => /^country/.test(t)), region: (tags || []).filter((t) => /^region/.test(t)) });
    }
  });
  return out;
}
const FIX = worksOf(GROUPS, "F");
FIX.push({ id: "F999", title: "The Populist Zeitgeist or Not", authors: [{ given: "Cas", family: "Mudde" }], editors: [],
  container: "A Journal", year: 2004, type: "type:article", doi: "10.1111/abc.123", abstract: "Populism is a thin ideology." });
const FWORKS = prepared(FIX, LABEL);
const FCTX = context(FWORKS, NAMES);

// [typed, [[kind, sentence], ...]] for each line; the sentences hold the numbers.
const CASES = {
  A: [
    ["EU", [["A", "EU also finds Europe, European and Euroscepticism. With only the word EU: 4 works."]]],
    ["eu", [["A", "eu also finds Europe, European and Euroscepticism. With only the word eu: 4 works."]]],
    ["Eu", [["A", "Eu also finds Europe, European and Euroscepticism. With only the word Eu: 4 works."]]],
    ["EU,", [["A", "EU also finds Europe, European and Euroscepticism. With only the word EU: 4 works."]]],
    ["EU*", [["A", "EU also finds Europe, European and Euroscepticism. With only the word EU: 4 works."]]],
    ["populism EU", [["A", "EU also finds Europe, European and Euroscepticism. With only the word EU: 4 works."]]],
    ["EU populism", [["A", "EU also finds Europe, European and Euroscepticism. With only the word EU: 4 works."]]],
    // nation is found mostly as its own family (nations, National, Nationalism): no line A since M18, Part 6
    ["WAR", [["A", "WAR also finds inward, towards and forward. With only the word WAR: 2 works."]]],
    ["war,", [["A", "war also finds inward, towards and forward. With only the word war: 2 works."]]],
    ["war", [["A", "war also finds inward, towards and forward. With only the word war: 2 works."]]],
    ["War", [["A", "War also finds inward, towards and forward. With only the word War: 2 works."]]]
  ],
  B: [
    ["\"US\"", [["B", "US in capitals: 12 works. The other 12 write us."], ["F", "The Library has tagged 6 works as about the United States."]]],
    ["\"us\"", [["B", "US in capitals: 12 works. The other 12 write us."]]],
    ["\"Us\"", [["B", "US in capitals: 12 works. The other 12 write us."]]],
    ["\"uS\"", [["B", "US in capitals: 12 works. The other 12 write us."]]],
    ["\"US\" populism", [["B", "US in capitals: 12 works. The other 12 write us."],
      ["F", "With the rest of this view, the Library has tagged 6 works as about the United States."]]],
    ["populism \"us\"", [["B", "US in capitals: 12 works. The other 12 write us."]]],
    ["\"VOX\"", [["B", "VOX in capitals: 10 works. The other 11 write Vox."]]],
    ["\"Vox\"", [["B", "VOX in capitals: 10 works. The other 11 write Vox."]]],
    ["\"vox\"", [["B", "VOX in capitals: 10 works. The other 11 write Vox."]]],
    ["“Vox”", [["B", "VOX in capitals: 10 works. The other 11 write Vox."]]],
    ["\"VOX\" populism", [["B", "VOX in capitals: 10 works. The other 11 write Vox."]]]
  ],
  C: [
    ["polarisation", [["C", "Also written polarization, in 6 more works."]]],
    ["polarization", [["C", "Also written polarisation, in 4 more works."]]],
    ["Polarisation", [["C", "Also written Polarization, in 6 more works."]]],
    ["\"affective polarisation\"", [["C", "Also written affective polarization, in 6 more works."]]],
    ["behaviour", [["C", "Also written behavior, in 4 more works."]]],
    ["behavior", [["C", "Also written behaviour, in 3 more works."]]],
    ["labour", [["C", "Also written labor, in 5 more works."]]],
    ["Labour", [["C", "Also written Labor, in 5 more works."]]],
    ["centre", [["C", "Also written center, in 3 more works."]]],
    ["center", [["C", "Also written centre, in 3 more works."]]],
    ["defence", [["C", "Also written defense, in 4 more works."]]],
    ["defense", [["C", "Also written defence, in 3 more works."]]],
    // M28: the -or and -our twin from five letters
    ["labor", [["C", "Also written labour, in 3 more works."]]],
    ["Labor", [["C", "Also written Labour, in 3 more works."]]]
  ],
  D: [
    ["party", [["D", "Also parties, in 26 more works."]]],
    ["Party", [["D", "Also Parties, in 26 more works."]]],
    ["PARTY", [["D", "Also PARTIES, in 26 more works."]]],
    ["crisis", [["D", "Also crises, in 22 more works."]]],
    ["woman", [["D", "Also women, in 22 more works."]]],
    ["phenomenon", [["D", "Also phenomena, in 22 more works."]]],
    ["criterion", [["D", "Also criteria, in 22 more works."]]],
    ["\"populist party\"", [["D", "Also populist parties, in 22 more works."]]],
    ["\"nation\"", [["D", "Also nations, in 22 more works."]]],
    ["\"crisis\"", [["D", "Also crises, in 22 more works."]]],
    ["\"woman\"", [["D", "Also women, in 22 more works."]]]
  ],
  E: [
    ["right-wing", [["E", "Also written right wing and rightwing, in 5 more works."]]],
    ["Right-wing", [["E", "Also written Right wing and Rightwing, in 5 more works."]]],
    ["right-wing*", [["E", "Also written right wing and rightwing, in 5 more works."]]],
    ["rightwing", [["E", "Also written right-wing and right wing, in 7 more works."]]],
    ["far-right", [["E", "Also written far right, in 3 more works."]]],
    ["far-right,", [["E", "Also written far right, in 3 more works."]]],
    ["neoliberal", [["E", "Also written neo-liberal and neo liberal, in 4 more works."]]],
    ["neo-liberal", [["E", "Also written neo liberal and neoliberal, in 4 more works."]]],
    ["cooperation", [["E", "Also written co-operation, in 3 more works."]]],
    ["co-operation", [["E", "Also written cooperation, in 3 more works."]]],
    ["post-truth", [["E", "Also written post truth, in 3 more works."]]],
    // M33: an en dash or an em dash inside the word reads as the hyphen
    ["right\u2013wing", [["E", "Also written right wing and rightwing, in 5 more works."]]],
    ["right\u2014wing", [["E", "Also written right wing and rightwing, in 5 more works."]]],
    ["Right\u2013wing", [["E", "Also written Right wing and Rightwing, in 5 more works."]]]
  ],
  F: [
    ["Hungary", [["F", "The Library has tagged 8 works as about Hungary."]]],
    ["hungary", [["F", "The Library has tagged 8 works as about Hungary."]]],
    ["\"Hungary\"", [["F", "The Library has tagged 8 works as about Hungary."]]],
    ["populism Hungary", [["F", "With the rest of this view, the Library has tagged 8 works as about Hungary."]]],
    ["Hungary populism", [["F", "With the rest of this view, the Library has tagged 8 works as about Hungary."]]],
    ["United States", [["F", "The Library has tagged 6 works as about the United States."]]],
    ["U.S.", [["F", "The Library has tagged 6 works as about the United States."]]],
    ["Britain", [["F", "The Library has tagged 5 works as about the United Kingdom."]]],
    ["england", [["F", "The Library has tagged 5 works as about the United Kingdom."]]],
    ["Balkans", [["F", "The Library has tagged 18 works as about Europe."]]],
    ["european", [["F", "The Library has tagged 18 works as about Europe."]]]
  ],
  G: [
    ["AfD", [["G", "AfD is also written Alternative for Germany and Alternative für Deutschland, in 5 more works."]]],
    ["\"AfD\"", [["G", "AfD is also written Alternative for Germany and Alternative für Deutschland, in 5 more works."]]],
    ["populism AfD", [["G", "AfD is also written Alternative for Germany and Alternative für Deutschland, in 5 more works."]]],
    ["AfD populism", [["G", "AfD is also written Alternative for Germany and Alternative für Deutschland, in 5 more works."]]],
    ["Alternative for Germany", [["G", "Alternative for Germany is also written AfD and Alternative für Deutschland, in 7 more works."]]],
    ["\"Alternative for Germany\"", [["G", "Alternative for Germany is also written AfD and Alternative für Deutschland, in 7 more works."]]],
    ["\"Alternative fur Deutschland\"", [["G", "Alternative für Deutschland is also written AfD and Alternative for Germany, in 8 more works."]]],
    ["PiS", [["G", "PiS is also written Law and Justice and Prawo i Sprawiedliwosc. With all three names: 10 works."]]],
    ["\"PiS\"", [["G", "PiS is also written Law and Justice and Prawo i Sprawiedliwosc, in 6 more works."]]],
    ["Law and Justice", [["G", "Law and Justice is also written PiS and Prawo i Sprawiedliwosc, in 6 more works."]]],
    ["\"Law and Justice\"", [["G", "Law and Justice is also written PiS and Prawo i Sprawiedliwosc, in 6 more works."]]]
  ],
  H: [
    ["Hungary or Poland", [["H", "For either word, write OR in capitals. Hungary OR Poland: 24 works."]]],
    // M19: a run of or at one press; M21: a minus of another dash, or before a quotation mark
    ["Hungary or Poland or Spain", [["H", "For any of the words, write OR in capitals. Hungary OR Poland OR Spain: 38 works."]]],
    ["Hungary or Poland or Spain or Germany", [["H", "For any of the words, write OR in capitals. Hungary OR Poland OR Spain OR Germany: 48 works."]]],
    ["populism Hungary or Poland or Spain", [["H", "For any of the words, write OR in capitals. populism (Hungary OR Poland OR Spain): 38 works."]]],
    ["populism –europe", [["H", "To leave a word out, write NOT in capitals. populism NOT europe: 238 works."]]],
    ["populism —europe", [["H", "To leave a word out, write NOT in capitals. populism NOT europe: 238 works."]]],
    ["populism -\"right wing\"", [["H", "To leave a word out, write NOT in capitals. populism NOT \"right wing\": 259 works."]]],
    ["Hungary Or Poland", [["H", "For either word, write OR in capitals. Hungary OR Poland: 24 works."]]],
    ["populism hungary or poland", [["H", "For either word, write OR in capitals. populism (hungary OR poland): 24 works."]]],
    ["populism not europe", [["H", "To leave a word out, write NOT in capitals. populism NOT europe: 238 works."]]],
    ["populism Not europe", [["H", "To leave a word out, write NOT in capitals. populism NOT europe: 238 works."]]],
    ["populism -europe", [["H", "To leave a word out, write NOT in capitals. populism NOT europe: 238 works."]]],
    ["populism NEAR europe", [["H", "The box does not read NEAR. Without it, works that hold both words: 28."]]],
    ["populism NEAR/5 europe", [["H", "The box does not read NEAR/5. Without it, works that hold both words: 28."]]],
    ["populism W/3 europe", [["H", "The box does not read W/3. Without it, works that hold both words: 28."]]],
    ["populism PRE/2 europe", [["H", "The box does not read PRE/2. Without it, works that hold both words: 28."]]],
    ["populism ADJ europe", [["H", "The box does not read ADJ. Without it, works that hold both words: 28."]]]
  ]
};

const PRINT = process.argv.indexOf("--print") >= 0;
let cases = 0;
Object.keys(CASES).forEach((kind) => {
  let shown = 0;
  CASES[kind].forEach(([q, want]) => {
    cases++;
    const got = A.lines(q, FCTX);
    if (PRINT) console.log(JSON.stringify(q), JSON.stringify(got.map((l) => [l.kind, l.text, l.press])));
    pressAll(FCTX, q, got, "Part 1");
    if (got.length !== want.length) { fail(`Part 1, ${kind}: ${JSON.stringify(q)} gives ${got.length} lines, not ${want.length}: ${got.map((l) => l.kind + " " + l.text).join(" | ")}`); return; }
    want.forEach(([k, text], i) => {
      if (got[i].kind !== k) fail(`Part 1, ${kind}: ${JSON.stringify(q)} line ${i + 1} is ${got[i].kind}, not ${k}`);
      else if (text !== null && got[i].text !== text) fail(`Part 1, ${kind}: ${JSON.stringify(q)} says\n     ${JSON.stringify(got[i].text)}, not\n     ${JSON.stringify(text)}`);
      if (got[i].kind === kind) shown++;
    });
  });
  if (shown < 10) fail(`Part 1: line ${kind} shows in only ${shown} cases, not 10`);
});
console.log(`Part 1: ${cases} cases on a small Library of ${FWORKS.length} works, ten or more for each of the eight lines, each with its sentence; every line pressed and its number the number of the list after the press.`);

// ------------------------------------------------------------ Part 2: where no line may show

const NONE = [
  "populism", "Populism", "Trump", "trump", "\"Trump\"", "10.1111/abc.123", "doi:10.1111/abc.123", "https://doi.org/10.1111/abc.123",
  "The Populist Zeitgeist or Not", "the populist zeitgeist or not", "\"The Populist Zeitgeist or Not\"",
  "\"abc", "title:", "(populism", "populism)", "a OR", "NOT", "AND populism", "year:20x",
  "exact:US", "exact:EU", "exact:\"VOX\"", "exact:AfD", "title:EU", "title:\"US\"", "abstract:party", "(EU)", "(party)", "NOT EU", "NOT \"US\"",
  "(Hungary OR Poland) NOT Fidesz", "judgement", "referendum", "medium", "day", "Podemos", "\"We Can\"", "We Can",
  "alternative for germany", "\"law and justice\"", "populism or", "or populism", "-", "Writer", "A Journal", "",
  "Hungary Populism", "\"US\" OR \"vox\"", "EU OR Hungary", "the", "THE", "\"the\""
];
for (const q of NONE) {
  const got = A.lines(q, FCTX);
  if (got.length) fail(`Part 2: ${JSON.stringify(q)} gives a line: ${got.map((l) => l.kind + " " + l.text).join(" | ")}`);
}
console.log(`Part 2: ${NONE.length} searches where no line may show give none (populism, Trump, a DOI, a title typed whole, strings that cannot be read, words in brackets, after NOT, in a field or with exact:, and names that are not the party's).`);

// ------------------------------------------------------------ Part 3: the rules of the line

// At most two lines, in the order H, A or B, F or G, C, D, E, the first words
// first, on a small Library of its own where the words meet.
const OGROUPS = [
  [6, "US actors."], [3, "US actors in power.", ["country:united-states"]], [10, "Focus thus on industry."],
  [3, "EU war."], [8, "Europe towards."],
  [3, "party war"], [8, "party towards"], [22, "parties towards"],
  [4, "hungary war", ["country:hungary"]], [8, "hungary towards"],
  [3, "hungary or poland polarisation"], [4, "hungary or poland polarization"], [5, "poland polarisation"],
  [3, "polarisation party right-wing"], [4, "polarization party right-wing"], [22, "polarisation parties right-wing"],
  [4, "polarisation party right wing"], [2, "hungary or poland tagged", ["country:hungary"]]
];
const OWORKS = prepared(worksOf(OGROUPS, "O"), LABEL);
const OCTX = context(OWORKS, NAMES);
[
  ["US", ["A", "F"]],                                 // A before F
  ["EU war", ["A", "A"]],                             // the first words first
  ["party war", ["A", "D"]],                          // A before D, though party was typed first
  ["hungary war", ["A", "F"]],
  ["Hungary or Poland polarisation", ["H", "C"]],     // H first
  ["polarisation party right-wing", ["C", "D"]],      // C, D and E: two lines only
  ["right-wing polarisation", ["C", "E"]]             // C before E, though right-wing was typed first
].forEach(([q, kinds]) => {
  const got = A.lines(q, OCTX);
  pressAll(OCTX, q, got, "Part 3");
  if (got.map((l) => l.kind).join() !== kinds.join()) fail(`Part 3: ${JSON.stringify(q)} gives the lines ${got.map((l) => l.kind).join(", ") || "none"}, not ${kinds.join(", ")}`);
});
// within one step the first words come first: EU before war
const ew = A.lines("EU war", OCTX);
if (!ew.length || ew[0].text.indexOf("EU also finds") !== 0) fail(`Part 3: "EU war" does not give the line of EU first: ${ew.map((l) => l.text).join(" | ")}`);

// A search of more than five words gets no habit line; and a country is not
// taken out of a search that holds a habit (or, not, a minus, NEAR), since
// the rest would read differently.
const long = A.lines("populism populism populism populism hungary or poland", OCTX);
if (long.length) fail(`Part 3: a long search with "or" gives ${long.map((l) => l.kind + " " + l.text).join(" | ")}`);

// The filters are counted: with the year 2020 alone half of the plurals go,
// and the line of party or crisis no longer reaches its 20 works.
const Y20 = context(FWORKS, NAMES, (w) => w.year === 2020);
[["party", 15], ["crisis", 11]].forEach(([q, k]) => {
  const got = A.lines(q, Y20);
  if (got.length) fail(`Part 3: ${q} with the year 2020 alone adds ${k} works, under 20, yet a line shows: ${got.map((l) => l.text).join(" | ")}`);
  const all = A.lines(q, FCTX);
  if (!all.length || all[0].kind !== "D") fail(`Part 3: ${q} without the filter gives no line D`);
});
const SCTX = context(FWORKS, NAMES, (w) => has(w, "country:spain"));
const sv = A.lines("\"VOX\"", SCTX);
if (sv.length) fail(`Part 3: with the filter Spain ticked, VOX in capitals stands in no work, yet a line shows: ${sv.map((l) => l.text).join(" | ")}`);
const hu = A.lines("Hungary", context(FWORKS, NAMES, null, (t) => t === "country:hungary"));
if (hu.length) fail(`Part 3: with the filter Hungary ticked already, Hungary still offers it: ${hu.map((l) => l.text).join(" | ")}`);
const nu = A.lines("party", context(FWORKS, NAMES, (w) => !has(w, "country:spain")));
if (!nu.length || nu[0].text !== "Also parties, in 26 more works.") fail(`Part 3: party with another filter ticked: ${nu.map((l) => l.text).join(" | ")}`);

// The rules taken by the editor's principles, on a Library of their own with
// 600 works of filler, so that one work in ten is 60 or more:
//   - a word that stands alone in more than one work in ten is an everyday word
//     and gets no line A (it, is, at);
//   - a word typed in capitals is pressed with exact: only where the Library
//     writes it in capitals in one work in ten at least (EU, not EUROPE);
//   - line B needs the capitals in one work in ten (not THE);
//   - a word typed with its hyphen keeps its own letters (vis-à-vis).
const RULES = [
  [600, "Filler text."], [200, "Blip blap."], [300, "Blipping goes on."],
  [1, "ZORP rises."], [12, "Zorp rises."], [40, "Zorpish ways."],
  [3, "QUUX rises."], [10, "Quux rises."], [40, "Quuxish ways."],
  [10, "THE END."], [100, "the end"],
  [12, "FLOB came."], [80, "flob came"],
  [3, "Vis-\u00e0-vis the state."], [3, "Vis \u00e0 vis the state."]
];
const RWORKS = prepared(worksOf(RULES, "R"), LABEL);
const RCTX = context(RWORKS, NAMES);
[
  ["blip", []],
  ["ZORP", [["A", "ZORP also finds Zorpish. With only the word ZORP: 13 works."]]],
  ["QUUX", [["A", "QUUX also finds Quuxish. With only the word QUUX: 3 works."]]],
  ["\"the\"", []],
  ["\"flob\"", [["B", "FLOB in capitals: 12 works. The other 80 write flob."]]],
  ["vis-\u00e0-vis", [["E", "Also written vis \u00e0 vis, in 3 more works."]]]
].forEach(([q, want]) => {
  const got = A.lines(q, RCTX);
  pressAll(RCTX, q, got, "Part 3");
  const said = got.map((l) => [l.kind, l.text]);
  if (JSON.stringify(said) !== JSON.stringify(want)) fail(`Part 3: ${JSON.stringify(q)} gives ${JSON.stringify(said)}, not ${JSON.stringify(want)}`);
});
const vis = A.lines("vis-\u00e0-vis", RCTX)[0];
if (!vis || vis.press.search !== "\"vis-\u00e0-vis\"") fail(`Part 3: vis-\u00e0-vis is pressed as ${vis && vis.press.search}, not with its own letters`);

// A title of four words or more typed whole gets no line, though its words
// would give one: here "or" between words. A title of three words or fewer
// asks as any search does (M30 of the second check).
const TITLED = prepared(worksOf([[600, "Filler text."], [10, "Blip."], [30, "Blop."], [5, "Blip again."], [5, "Blop again."]], "T")
  .concat([{ id: "T999", title: "Blip or Blop Again", authors: [], editors: [], container: "", year: 2020, type: "type:article",
    abstract: "", country: [], region: [] },
  { id: "T998", title: "Blip or Blop", authors: [], editors: [], container: "", year: 2020, type: "type:article",
    abstract: "", country: [], region: [] }]), LABEL);
const TCTX = context(TITLED, NAMES);
if (A.lines("Blip or Blop Again", TCTX).length) fail("Part 3: a title of four words typed whole (Blip or Blop Again) gives a line");
if (!A.lines("Blop or Blip Again", TCTX).length) fail("Part 3: Blop or Blip Again, which is not the title, gives no habit line");
if (A.lines("blip OR blop again", TCTX).length !== 0 || A.lines("\"Blip or Blop Again\"", TCTX).length) fail("Part 3: the title in other forms gives a line");
const short3 = A.lines("Blip or Blop", TCTX);
if (short3.length !== 1 || short3[0].kind !== "H") fail(`Part 3: a title of three words (Blip or Blop) typed whole does not ask as any search: ${short3.map((l) => l.kind + " " + l.text).join(" | ")}`);
pressAll(TCTX, "Blip or Blop", short3, "Part 3");

// The words of a line are text: a name that holds the marks of a page comes
// back as the same words, and library.js puts it in as text (Part 4).
const ODDNAMES = { places: [], parties: [{ c: "country:spain", short: "VXQ", names: ["<b>Zed</b> & Co"] }] };
const ODD = prepared(worksOf([[3, "VXQ rose.", ["country:spain"]], [2, "The <b>Zed</b> & Co rose.", ["country:spain"]]], "X"), LABEL);
const odd = A.lines("VXQ", context(ODD, ODDNAMES));
pressAll(context(ODD, ODDNAMES), "VXQ", odd, "Part 3");
if (!odd.length || odd[0].text !== "VXQ is also written <b>Zed</b> & Co, in 2 more works.") fail(`Part 3: a name with the marks of a page does not come back as its own words: ${odd.map((l) => l.text).join(" | ")}`);
// and a name that adds nothing to the list gives no line ("in 0 more works"):
// the plain word finds VXQ and Vxqish, exact:VXQ only the first, and the other
// name brings back exactly the second
const SAME = prepared(worksOf([[3, "VXQ rose.", ["country:spain"]], [2, "Vxqish ways of Zed and Co.", ["country:spain"]]], "Y"), LABEL);
const same = A.lines("VXQ", context(SAME, { places: [], parties: [{ c: "country:spain", short: "VXQ", names: ["Zed and Co"] }] }));
if (same.length) fail(`Part 3: a name that adds nothing to the list still gives a line: ${same.map((l) => l.text).join(" | ")}`);
console.log("Part 3: at most two lines, in the order of the plan and the first words first; the filters counted; everyday words, capitals and hyphens by the rules of the note; a name with the marks of a page comes back as plain words; a name that adds nothing gives no line.");

// ------------------------------------------------------------ Part 4: the page and the file of names

const lib = fs.readFileSync(path.join(ROOT, "library", "library.js"), "utf8");
const page = fs.readFileSync(path.join(ROOT, "library", "index.qmd"), "utf8");
[
  ["readAddress() sets the search as not asked", /state\.q = readable\(state\.typed\) \? state\.typed : "";\s*state\.asked = false;/],
  ["the box asks only about a search typed or pressed", /if \(!state\.q \|\| !state\.asked \|\|/],
  ["typing sets the search as asked", /state\.q = state\.typed;\s*state\.asked = true;\s*refresh\(true\);/],
  ["typing on drops the lines at once", /window\.clearTimeout\(timer\);\s*dropAsks\(\);/],
  ["Clear Filters ends the asking", /state\.oa = false; state\.asked = false;/],
  ["a line is drawn as text", /el\("p", \{ class: "pv-lib-ask", "data-kind": l\.kind \}, \[\s*l\.text \+ " ",/],
  ["a press writes an ordinary search", /state\.typed = state\.q = p\.search;\s*ui\.search\.value = p\.search;/],
  ["the counts leave the search out and keep the filters", /keep: function \(w\) \{ return fits\(w, "search"\); \}/],
  ["fits() can leave the search out", /if \(skip !== "search" && state\.q && !matcher\(\)\(w\)\) return false;/],
  ["the lines are polite, apart from the line of a string that cannot be read", /ui\.asks = el\("div", \{ class: "pv-lib-asks", role: "status", "aria-live": "polite" \}\);/],
  ["How to Search links to All the Rules", /el\("a", \{ href: "search-rules\.html", text: "All the Rules" \}\)/]
].forEach(([what, re]) => { if (!re.test(lib)) fail(`Part 4: library.js: ${what}`); });
// The count in the Library's head is written with its comma, 8,032 (batch 8b,
// Part H): the two small functions of library.js, run as they are.
const plSrc = (lib.match(/\n  function plural\(n, one, many\) \{[^\n]*\}/) || [""])[0];
const thSrc = (lib.match(/\n  function thousands\(n\) \{[^\n]*\}/) || [""])[0];
let plural8 = null;
try { plural8 = new Function(thSrc + plSrc + "\nreturn plural;")(); } catch (err) { plural8 = null; }
if (!plural8 || plural8(8032, "work", "works") !== "8,032 works" || plural8(1, "work", "works") !== "1 work") {
  fail(`Part 4: library.js writes the count of 8032 works as ${plural8 ? JSON.stringify(plural8(8032, "work", "works")) : "nothing"}, not "8,032 works"`);
}
if (!/: thousands\(list\.length\) \+ " of " \+ plural\(works\.length, "work", "works"\);/.test(lib)) fail("Part 4: library.js writes the count of a view without its comma");
if (!/o\.count\.textContent = thousands\(n\);/.test(lib)) fail("Part 4: library.js writes the count beside a filter without its comma");
if (!/<script src="ask\.js" defer><\/script>\s*\n<script src="\.\.\/workspace\/findit\.js" defer><\/script>\s*\n<script src="library\.js" defer>/.test(page)) fail("Part 4: the Library page no longer loads ask.js before library.js");
if (!/data-names="names\.json"/.test(page) || !/\n  - ask\.js\n  - names\.json\n/.test(page)) fail("Part 4: the Library page does not carry ask.js and names.json");
if (!fs.existsSync(path.join(ROOT, "library", "search-rules.qmd"))) fail("Part 4: the page of rules, library/search-rules.qmd, is missing");
else {
  const rules = fs.readFileSync(path.join(ROOT, "library", "search-rules.qmd"), "utf8");
  if (!/title: "How the Search Reads Your Words"/.test(rules)) fail("Part 4: the page of rules has another title");
  if (/\b\d[\d,]* (works?|more)\b/.test(rules)) fail("Part 4: the page of rules holds counts");
  // every example of the page reads
  (rules.match(/^\| `([^`]+)`/gm) || []).map((x) => x.replace(/^\| `|`$/g, "")).forEach((q) => {
    if (S.read(q, field).error) fail(`Part 4: the page of rules shows ${JSON.stringify(q)}, which the box cannot read`);
  });
}
const mp = fs.readFileSync(path.join(ROOT, "scripts", "make_pages.py"), "utf8");
if (!/runpy\.run_path\(os\.path\.join\(ROOT, "scripts", "make_names\.py"\), run_name="__main__"\)/.test(mp) || !/\n    names\(\)\n    sys\.exit\(0\)/.test(mp)) {
  fail("Part 4: scripts/make_pages.py no longer writes the file of names before every build");
}
if (!/\n\/library\/names\.json\n/.test(fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8"))) fail("Part 4: .gitignore does not keep library/names.json, written at every build, out of the repository");
const namesFile = path.join(ROOT, "library", "names.json");
if (!fs.existsSync(namesFile)) fail("Part 4: library/names.json is missing (run python3 scripts/make_names.py)");
else {
  const nm = JSON.parse(fs.readFileSync(namesFile, "utf8"));
  const us = (nm.places || []).filter((p) => p.tag === "country:united-states")[0];
  if (!us || us.exact.join() !== "US,USA,U.S.,U.S" || us.names[0] !== "United States") fail("Part 4: names.json does not hold the United States as actors.yml writes it");
  if ((nm.places || []).some((p) => p.tag === "region:global")) fail("Part 4: names.json holds the global region");
  const eu = (nm.places || []).filter((p) => p.tag === "region:europe")[0];
  if (!eu || eu.names.indexOf("european") < 0 || eu.names.indexOf("EU") >= 0 || eu.exact.length) fail("Part 4: names.json: Europe by its names, never by EU");
  const afd = (nm.parties || []).filter((p) => p.short === "AfD")[0];
  if (!afd || afd.c !== "country:germany" || afd.names.join() !== "Alternative for Germany,Alternative für Deutschland") fail("Part 4: names.json does not hold the AfD with its names and country");
  if ((nm.parties || []).some((p) => (p.short || "").length < 3 && p.short)) fail("Part 4: names.json holds a short name of fewer than three characters");
  if ((nm.parties || []).some((p) => p.short === "SNS")) fail("Part 4: names.json holds a short name that four parties share (SNS)");
  if ((nm.parties || []).some((p) => p.names.some((n) => n === "Voice" || n === "Enough" || /:/.test(n)))) fail("Part 4: names.json holds a one-word English rendering or a dataset's note as a name");
  const vox = (nm.parties || []).filter((p) => p.c === "country:spain" && p.short === "Vox")[0];
  if (vox) fail("Part 4: names.json holds Vox, whose only other name is Voice");
  console.log(`Part 4: library.js asks only about what was typed or pressed, never about a search in a link; a press writes an ordinary search; the count is written with its comma (${plural8 ? plural8(8032, "work", "works") : "?"}); the page loads ask.js and names.json; the page of rules reads; names.json holds ${nm.places.length} places and ${nm.parties.length} parties, by its rules.`);
}

// ------------------------------------------------------------ Part 5: the whole Library

const LIB = path.join(ROOT, "library");
if (fs.existsSync(path.join(LIB, "library-list.json")) && fs.existsSync(path.join(LIB, "library-text.json")) && fs.existsSync(namesFile)) {
  const list = JSON.parse(fs.readFileSync(path.join(LIB, "library-list.json"), "utf8"));
  const text = JSON.parse(fs.readFileSync(path.join(LIB, "library-text.json"), "utf8")).text || {};
  const label = {};
  Object.keys(list.taxonomy || {}).forEach((k) => (list.taxonomy[k].tags || []).forEach((t) => { label[t.tag] = t.label; }));
  const entries = list.entries.map((e) => Object.assign({}, e, { abstract: (text[e.id] && text[e.id].abstract) || "" }));
  const works = prepared(entries, label);
  let t0 = Date.now();
  const ctx = context(works, JSON.parse(fs.readFileSync(namesFile, "utf8")));
  const made = Date.now() - t0;
  const times = [];
  function run(q, where) {
    const t = Date.now();
    const got = A.lines(q, ctx);
    times.push(Date.now() - t);
    pressAll(ctx, q, got, where);
    return got;
  }

  // every example of the plan, with the line it must give
  const PLAN = [
    ["EU", "A", /^EU also finds Europe, European and Euroscepticism\. With only the word EU: [\d,]+ works\.$/],
    ["\"US\"", "B", /^US in capitals: [\d,]+ works\. The other [\d,]+ write us\.$/],
    ["polarisation", "C", /^Also written polarization, in [\d,]+ more works\.$/],
    ["party", "D", /^Also parties, in [\d,]+ more works\.$/],
    ["\"populist party\"", "D", /^Also populist parties, in [\d,]+ more works\.$/],
    ["right-wing", "E", /^Also written right wing and rightwing, in [\d,]+ more works\.$/],
    ["United States", "F", /^The Library has tagged [\d,]+ works as about the United States\.$/],
    ["US", "F", /^The Library has tagged [\d,]+ works as about the United States\.$/],
    ["AfD", "G", /^AfD is also written Alternative for Germany and Alternative für Deutschland, in [\d,]+ more works\.$/],
    ["Hungary or Poland", "H", /^For either word, write OR in capitals\. Hungary OR Poland: [\d,]+ works\.$/],
    ["populism not europe", "H", /^To leave a word out, write NOT in capitals\. populism NOT europe: [\d,]+ works\.$/],
    ["populism -europe", "H", /^To leave a word out, write NOT in capitals\. populism NOT europe: [\d,]+ works\.$/],
    ["populism NEAR europe", "H", /^The box does not read NEAR\. Without it, works that hold both words: [\d,]+\.$/],
    ["populism W/3 europe", "H", /^The box does not read W\/3\. Without it, works that hold both words: [\d,]+\.$/],
    ["populism PRE/3 europe", "H", /^The box does not read PRE\/3\. Without it, works that hold both words: [\d,]+\.$/],
    ["populism ADJ europe", "H", /^The box does not read ADJ\. Without it, works that hold both words: [\d,]+\.$/]
  ];
  const planSaid = [];
  for (const [q, kind, re] of PLAN) {
    const got = run(q, "Part 5, the plan");
    const l = got.filter((x) => x.kind === kind)[0];
    if (!l) { fail(`Part 5: the plan's example ${JSON.stringify(q)} gives no line ${kind}: ${got.map((x) => x.kind + " " + x.text).join(" | ")}`); continue; }
    if (!re.test(l.text)) fail(`Part 5: the plan's example ${JSON.stringify(q)} says ${JSON.stringify(l.text)}`);
    planSaid.push(`${q} ${l.kind} ${l.more ? "+" : ""}${l.n}`);
  }

  // 500 searches drawn from the Library: one, two and three words of titles
  // and abstracts (some in quotation marks, some in capitals), surnames,
  // words with a hyphen, and habits of other databases
  let seed = 11;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const drawn = [];
  while (drawn.length < 500) {
    const w = works[rand(works.length)];
    const pool = (w.e.title + " " + (w.e.abstract || "")).split(/\s+/).map((x) => x.replace(/^[^\p{L}\p{N}"-]+|[^\p{L}\p{N}-]+$/gu, "")).filter(Boolean);
    if (!pool.length) continue;
    const k = 1 + rand(3), from = rand(Math.max(1, pool.length - k));
    const pick = pool.slice(from, from + k).join(" ");
    const i = drawn.length % 10;
    if (i === 0) drawn.push(((w.e.authors[0] || w.e.editors[0] || {}).family) || pick);
    else if (i === 1) drawn.push("\"" + pick.replace(/"/g, "") + "\"");
    else if (i === 2) drawn.push(pool[from]);
    else if (i === 3) drawn.push(pool[from].toUpperCase());
    else if (i === 4) { const hy = pool.filter((x) => /\p{L}-\p{L}/u.test(x)); drawn.push(hy.length ? hy[rand(hy.length)] : pick); }
    else if (i === 5 && pool.length > 2) drawn.push(pool[from] + [" or ", " not ", " -", " NEAR "][rand(4)] + pool[(from + 1) % pool.length]);
    else drawn.push(pick);
  }
  const kinds = {};
  let withLine = 0;
  for (const q of drawn) {
    const got = run(q, "Part 5, drawn");
    if (got.length) withLine++;
    if (got.length > 2) fail(`Part 5: ${JSON.stringify(q)} gives ${got.length} lines`);
    got.forEach((l) => { kinds[l.kind] = (kinds[l.kind] || 0) + 1; });
  }

  // where no line may show, on the whole Library
  const quiet = ["populism", "Populism", "populist", "Trump", "trump", "\"Trump\"", "\"abc", "title:", "(populism", "a OR", "exact:US", "exact:EU"];
  works.slice(0, 400).forEach((w) => { if (w.e.doi) quiet.push(w.e.doi, "https://doi.org/" + w.e.doi); });
  for (const q of quiet) {
    const got = run(q, "Part 5, no line");
    if (got.length) fail(`Part 5: ${JSON.stringify(q)} gives a line on the Library: ${got.map((l) => l.kind + " " + l.text).join(" | ")}`);
  }
  // A title of four words or more typed whole gives none; one of one to three
  // words asks as any search (M30): 18 of 90 such titles give a line today.
  let titled = 0, shortTitles = 0, shortAsk = [];
  for (const w of works) {
    if (!w.e.title) continue;
    const got = A.lines(w.e.title, ctx);
    if (A.titleKey(w.e.title).split(" ").length < 4) {
      shortTitles++;
      if (got.length) { shortAsk.push(w.e.title); pressAll(ctx, w.e.title, got, "Part 5, a short title"); }
      continue;
    }
    titled++;
    if (got.length) fail(`Part 5: the title of ${w.e.id} typed whole gives a line: ${got.map((l) => l.kind + " " + l.text).join(" | ")}`);
  }
  ["Populism in Europe", "Democracy and Populism", "Populist Mobilization"].forEach((t) => {
    if (shortAsk.indexOf(t) < 0) fail(`Part 5: the short title ${JSON.stringify(t)} typed whole gives no line (M30)`);
  });
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)], slowest = times[times.length - 1];
  // The time is printed. Only a search slower than five seconds fails, which
  // no busy machine alone makes (M35 of the check of the second mends; the
  // slowest was 168 ms here on 4 December, alone).
  if (slowest > 5000) fail(`Part 5: the slowest search took ${slowest} ms, more than five seconds`);
  console.log(`Part 5: on all ${works.length} works: the ${PLAN.length} examples of the plan each give their line (${planSaid.join("; ")}). ` +
    `${drawn.length} searches drawn from the Library: ${withLine} give a line (${Object.keys(kinds).sort().map((k) => k + " " + kinds[k]).join(", ")}). ` +
    `${pressed} lines pressed in all, each number the number of the list after the press. ${quiet.length} searches where no line may show ` +
    `(${quiet.length - 12} of them DOIs) and all ${titled} titles of four words or more typed whole give none; ` +
    `of the ${shortTitles} titles of one to three words, ${shortAsk.length} ask as any search. The words of the Library made in ${made} ms; ` +
    `a search takes ${median} ms (median), ${slowest} ms at most.`);

  // ---- Part 6, on the whole Library: the mends of Fable's second check
  // (claude/stage2-batch8a-mends-and-box-asks-check-section18.md) and of the
  // check of the second mends, M32 to M35
  // (claude/stage2-batch8a-second-mends-check-section18.md).
  //
  // The Library grows every quarter, so this part fails only on what cannot
  // move with it (M34): European and areas give no line E; movement gives no
  // line A; EU, US, UK, far, Lega, PiS, NATO, labor and Rally keep theirs;
  // SYRIZA gives no line G; Rep and Republican Party give none while AfD, PiS,
  // FPÖ and AKP keep theirs (M32); and the reading of words, which no count
  // decides (M19, M21, M29, M33, M35). UKIP is watched, not failed: its line
  // rests on one work of the Library (Fable's check of batch 8b, M6), so it
  // can go with that work though nothing is broken. The lists of 4 December 2026
  // (8,032 works) are printed beside today's counts, and a list that has moved
  // is named, never failed.
  const said6 = [], moved = [];
  const kindsOf = (q) => A.lines(q, ctx);
  const one = (q, kind) => kindsOf(q).filter((l) => l.kind === kind)[0];
  // the list of today beside the list of 4 December, and the words that left
  // it or joined it
  function beside(what, now, then) {
    const gone = then.filter((x) => now.indexOf(x) < 0), came = now.filter((x) => then.indexOf(x) < 0);
    if (gone.length) moved.push(`${what}: no longer ${gone.join(", ")}`);
    if (came.length) moved.push(`${what}: now also ${came.join(", ")}`);
    return `${now.length} (${then.length} on 4 December)`;
  }

  // M17: no line E from a word broken at a line's end
  ["European", "areas"].forEach((q) => { if (one(q, "E")) fail(`Part 6: ${q} gives line E: ${one(q, "E").text} (M17)`); });
  const KEEP_E = ("abovementioned anamaria annamaria anticolonial anticommunism anticorporate anticorruption antidemocratic " +
    "antidiscrimination antielite antielitism antielitist antiestablishment antifederalist antifeminism antifeminist antigender " +
    "antigenderism antiglobalist antiglobalization antigovernment antiimmigrant antiimmigration antiinstitutional antiliberal antimedia " +
    "antimigrant antineoliberal antipluralism antipluralist antipolitical antipolitics antipopulism antipopulist antipopulists antiracist " +
    "antisemitic antisemitism antisocial antisystem antivaccine audiovisual authoritarianpopulism bestselling breakup byproduct claimmaking " +
    "coexist coexistence commonsense cooperation cooptation coopted counterelite counterhegemonic counterhegemony countermajoritarian " +
    "countermovement countermovements counternarrative counternarratives counterstrategies crossnational decentring decisionmaking " +
    "depoliticization ecopopulism ethnocultural ethnonationalism ethnonationalist ethnonationalistic ethnoracial ethnoreligious extremeright " +
    "faultlines fearmongering fightback grassroots groundbreaking hardline hardworking healthcare ingroup ingroups intergroup interparty " +
    "interrelated intraparty lawmaking leftand leftwing longstanding longtime macrolevel makeup marketoriented microlevel multidimensional " +
    "multidimensionality multifaceted multilayered multilevel multimethod multiparty nationalistpopulist neoconservative neofascism neofascist " +
    "neoliberalism neonationalism neonationalist neopopulism neopopulist nondemocratic noneconomic nonelite nonexistent nongovernmental " +
    "nonideological nonmainstream nonpartisan nonpolitical nonpopulist nonsupporters nontraditional nonverbal nonvoters nonwhite onesided " +
    "onetime outgroup outgroups overtime policymakers policymaking populisma postapartheid postcolonial postcommunist postdemocracy " +
    "postdemocratic postelection postelectoral postfoundational postliberal postmaterialist postmodern postnational postneoliberal " +
    "postpeasant postpolitical postrevolutionary postsocialist poststructural poststructuralist postwar preelection preexisting premodern " +
    "preregistered prodemocratic pushback reassert redirect reemergence reestablish reexamine reinterpret reinvention reorient " +
    "repoliticization rightwing semiperipheral semistructured setup sociocultural sociodemographic socioecological socioeconomic " +
    "socioeconomically sociolegal sociopolitical sociospatial sociostructural softpower southeast statebuilding subdimensions subfield " +
    "subfields subnational substate subtext takeover technopopulism timepoints tradeoff twofold ultraconservative ultranationalist " +
    "underexamined underexplored understudied undertheorized voteshare wellbeing wideranging worldmaking worldview worldwide yearlong").split(" ");
  const noNames = Object.assign({}, ctx, { names: null });
  const keptE = KEEP_E.filter((q) => A.lines(q, noNames).some((l) => l.kind === "E"));
  said6.push(`M17 European and areas give no line E; of the joined words with line E on 4 December, ${beside("line E", keptE, KEEP_E)} keep it`);

  // M18: line A only where a word is found mostly inside other words
  if (one("movement", "A")) fail(`Part 6: movement gives line A: ${one("movement", "A").text} (M18)`);
  const lostA = ["EU", "US", "UK", "far", "Lega", "PiS", "NATO", "labor", "Rally"].filter((q) => !one(q, "A"));
  if (lostA.length) fail(`Part 6: ${lostA.join(", ")} lost line A (M18)`);
  const vocab = [...ctx.words.vocab.entries()].map(([k, v]) => [k, Math.floor(v / 1048576)])
    .filter(([k]) => /^[a-z]+$/.test(k)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const withA = (list) => list.filter((q) => A.lines(q, ctx).some((l) => l.kind === "A"));
  const longA = withA(vocab.filter(([k]) => k.length >= 5).slice(0, 600).map((x) => x[0]));
  const shortA = withA(vocab.filter(([k]) => k.length <= 4 && k.length >= 2).slice(0, 250).map((x) => x[0]));
  const NINE = "present cross light position logic views special action though".split(" ");
  // a line A never names the word's own family (wherever present has one)
  const pr = one("present", "A");
  const prNamed = pr ? pr.text.slice("present also finds ".length, pr.text.indexOf(". With")).split(/, | and /) : [];
  if (prNamed.some((x) => /^present/i.test(x))) fail(`Part 6: present's line A names its own family: ${pr.text} (M18)`);
  said6.push(`M18 movement gives no line A; EU, US, UK, far, Lega, PiS, NATO, labor and Rally keep theirs. Line A on the 600 commonest words ` +
    `of five letters or more: ${beside("line A of five letters or more", longA, NINE)} (${longA.join(", ")}); on the 250 commonest of two to four: ` +
    `${shortA.length} (111 on 4 December)`);

  // M19: a run of or at one press
  const h3 = kindsOf("Hungary or Poland or Czechia"), h4 = kindsOf("Hungary or Poland or Czechia or Slovakia");
  [[h3, "Hungary OR Poland OR Czechia"], [h4, "Hungary OR Poland OR Czechia OR Slovakia"]].forEach(([got, press]) => {
    if (got.length !== 1 || got[0].kind !== "H" || got[0].press.search !== press) fail(`Part 6: ${press} is not offered at one press: ${got.map((l) => l.text).join(" | ")} (M19)`);
    else if (/\bor\b/.test(got[0].press.search)) fail(`Part 6: a small or is left after the press: ${got[0].press.search} (M19)`);
  });
  said6.push(`M19 ${h3.map((l) => l.text).join("")} ${h4.map((l) => l.text).join("")}`);

  // M20: line G never offers fewer works than the name typed finds
  if (one("SYRIZA", "G")) fail(`Part 6: SYRIZA gives line G: ${one("SYRIZA", "G").text} (M20)`);
  if (one("ANEL", "G")) moved.push(`ANEL now gives line G: ${one("ANEL", "G").text}`);
  const KEEP_G = "AKP APG AfD EKRE FPÖ FdI LDD LPF M5S MCG N-VA OVP PVV PiS Rep SVP UKIP".split(" ");
  const keptG = KEEP_G.filter((q) => one(q, "G"));
  // (APG, LDD, LPF, MCG, N-VA and Rep went on 5 December, by M32)
  const lostG = KEEP_G.filter((q) => keptG.indexOf(q) < 0);
  said6.push(`M20 SYRIZA gives no line G; of the ${KEEP_G.length} short names with line G on 4 December, ${keptG.length} keep it` +
    (lostG.length ? ` (not ${lostG.join(", ")})` : ""));

  // M21: a minus of another dash, or before a quotation mark
  [["populism –europe", "populism NOT europe"], ["populism -\"far right\"", "populism NOT \"far right\""]].forEach(([q, press]) => {
    const got = kindsOf(q);
    if (!got.length || got[0].kind !== "H" || got[0].press.search !== press) fail(`Part 6: ${q} gives no NOT line: ${got.map((l) => l.text).join(" | ")} (M21)`);
    if (got.some((l) => l.kind === "F")) fail(`Part 6: ${q} reads the word after the minus as a place (M21)`);
    if (got.length) said6.push(`M21 ${q}: ${got[0].text}`);
  });

  // M25: a name written as two (printed: it rests on counts)
  const fn = one("Front National", "G");
  said6.push(`M25 ${fn ? fn.text : "Front National gives no line G"}`);
  if (!fn || !/^Front National is also written National Front and Rassemblement National\. With all three names: [\d,]+ works\.$/.test(fn.text)) {
    moved.push(`Front National: ${fn ? fn.text : "no line G"}`);
  }
  ["Democratic Party", "Centre Party", "Green Party"].forEach((q) => { if (one(q, "G")) moved.push(`${q} now gives line G: ${one(q, "G").text}`); });

  // M26: UN, in capitals in 13 works on 4 December, pressed with exact:
  const un = one("UN", "A"), eur = A.lines("EUROPE", ctx).filter((l) => l.kind === "A")[0];
  if (!un || un.press.search !== "exact:UN") moved.push(`UN is pressed as ${un ? un.press.search : "no line A"}, not exact:UN`);
  if (eur && eur.press.search !== "\"EUROPE\"") moved.push(`EUROPE is pressed as ${eur.press.search}`);
  if (un) said6.push(`M26 ${un.text}`);

  // M28: labor asks about labour; the five-letter words that ask
  const lab = one("labor", "C");
  if (!lab || !/^Also written labour, in [\d,]+ more works\.$/.test(lab.text)) moved.push(`labor gives ${lab ? lab.text : "no line C"}`);
  const fiveC = vocab.filter(([k]) => k.length === 5 && /or|our/.test(k)).map((x) => x[0])
    .filter((q) => A.lines(q, noNames).some((l) => l.kind === "C")).sort();
  said6.push(`M28 ${lab ? lab.text : ""} Five-letter words with line C: ${beside("line C of five letters", fiveC, "color favor humor labor rigor".split(" "))} (${fiveC.join(", ")})`);

  // M29: Hungary and Poland
  const hp = kindsOf("Hungary and Poland");
  if (!hp.length || hp[0].kind !== "F" || hp[0].press.search !== "Poland") fail(`Part 6: Hungary and Poland is pressed as ${hp.length && JSON.stringify(hp[0].press.search)} (M29)`);

  // M32: a short name needs three works that write it exactly so
  ["Republican Party", "Rep"].forEach((q) => { if (one(q, "G")) fail(`Part 6: ${q} gives line G: ${one(q, "G").text} (M32)`); });
  // AfD, PiS, FPÖ and AKP rest on 23 works or more each and cannot go by the
  // Library's own movement. UKIP is written United Kingdom Independence Party
  // "in 1 more work": with one work in twenty taken out by chance its line
  // went, and the test failed though nothing was broken (Fable's check of
  // batch 8b, M6). It is named when it moves, with the list of M20 above.
  const lostG32 = ["AfD", "PiS", "FPÖ", "AKP"].filter((q) => !one(q, "G"));
  if (lostG32.length) fail(`Part 6: ${lostG32.join(", ")} lost line G (M32)`);
  const ukip = one("UKIP", "G");
  if (!ukip) moved.push("line G: no longer UKIP, which rested on one work");
  said6.push("M32 Republican Party and Rep give no line G; AfD, PiS, FPÖ and AKP keep theirs" + (ukip ? "; UKIP keeps its line (" + ukip.text + ")" : ""));

  // M33: a dash inside a word reads as the hyphen
  const rw = one("right-wing", "E");
  ["right–wing", "right—wing", "right‑wing"].forEach((q) => {
    const l = one(q, "E");
    if (!rw || !l || l.text !== rw.text || l.press.search !== rw.press.search) {
      fail(`Part 6: ${q} gives ${l ? JSON.stringify(l.text) + ", pressed as " + l.press.search : "no line E"}, not the line of right-wing, ${rw && rw.text} (M33)`);
    }
  });
  if (rw) said6.push(`M33 right–wing, right—wing and right‑wing: ${rw.text}`);

  // M35: the lines stop being worked out once two are found. Counted by the
  // searches read, which no busy machine changes; the times are printed.
  let reads = 0;
  const read0 = S.read;
  S.read = function () { reads++; return read0.apply(this, arguments); };
  const measure = (q) => {
    reads = 0;
    const c = Object.assign({}, ctx, { cache: {} }), t = Date.now(), got = A.lines(q, c);
    return { got, ms: Date.now() - t, reads };
  };
  const two = measure("EU US"), twelve = measure("EU US UK far de re al he en le la se");
  S.read = read0;
  if (twelve.got.length !== 2 || twelve.reads > two.reads + 2) {
    fail(`Part 6: twelve short words read ${twelve.reads} searches, two words ${two.reads} (M35): ${twelve.got.map((l) => l.kind + " " + l.text).join(" | ")}`);
  }
  said6.push(`M35 EU US: ${two.reads} searches read, ${two.ms} ms; EU US UK far de re al he en le la se: ${twelve.reads} searches read, ${twelve.ms} ms`);

  console.log(`Part 6, on the whole Library: ${said6.map((x) => x.replace(/\.$/, "")).join(". ")}.`);
  console.log(moved.length ? `Part 6, moved since 4 December (printed, not failed): ${moved.join("; ")}.` : "Part 6: no list has moved since 4 December.");
} else {
  console.log("Part 5: the Library's files or names.json are not here, so not on the whole Library.");
}

// ------------------------------------------------------------ Part 6: the second mends on small Libraries

// A Library of its own, with 900 works of filler so that one work in ten is
// 90 or more. Each group is written for one mend, and each check below fails
// without it.
const SECOND = [
  [900, "Filler text."],
  // M17: a hyphen form in 1 of 60 works is a broken line; in 2 of 60 it is read
  [60, "Glorpan states."], [1, "Glorp-an states."], [2, "Glorp an states."],
  [60, "Blorpan states."], [2, "Blorp-an states."], [2, "Blorp an states."],
  // M18: a word's own family
  [3, "Globb stays."], [30, "Globbings rise."],
  [3, "Trosk stays."], [20, "Trosks rise."], [30, "Atrosk moves."],
  [3, "Vrel stays."], [30, "Vrels rise."],
  [3, "Drem stays."], [10, "Drems rise."], [30, "Adremish ways."],
  // M20: a short name that its press would cut
  [3, "QZR won.", ["country:spain"]], [6, "Qzr won.", ["country:spain"]], [2, "Quiz Rally Party won.", ["country:spain"]],
  [4, "WQX won.", ["country:spain"]], [3, "Wide Quiet Union won.", ["country:spain"]],
  // M26: capitals in 10 works, under one in ten
  [10, "YOND rises."], [120, "yond stays."], [200, "Beyondish ways."],
  [9, "WEMB rises."], [120, "wemb stays."], [200, "Awembish ways."],
  // M27: a word that stands only in DOIs
  [3, "KVO rises."], [20, "Akvorn ways."],
  // M32: a short name written exactly so in 2 works is no name; in 3 it is
  [2, "ZVQ won.", ["country:spain"]], [3, "Zany Velvet Quorum won.", ["country:spain"]],
  [3, "YVQ won.", ["country:spain"]], [3, "Yellow Velvet Quorum won.", ["country:spain"]],
  // M35: twelve words held together in 43 works, two of them alone in 3
  [40, "Zqa zqb zqc zqd zqe zqf zqg zqh zqi zqj zqk zql."], [3, "Qa qb zqc zqd zqe zqf zqg zqh zqi zqj zqk zql."]
];
const SW = worksOf(SECOND, "S");
for (let i = 0; i < 60; i++) {
  SW.push({ id: "SD" + i, title: "Work SD" + i, authors: [{ given: "Ana", family: "Writer" }], editors: [], container: "A Journal",
    year: 2020, type: "type:article", doi: "10.9999/kvoxa.2023." + i, abstract: "Filler text. Populism.", country: [], region: [] });
}
const SWORKS = prepared(SW, LABEL);
const SNAMES = { places: [], parties: [
  { c: "country:spain", short: "QZR", names: ["Quiz Rally Party"] }, { c: "country:spain", short: "WQX", names: ["Wide Quiet Union"] },
  { c: "country:spain", short: "ZVQ", names: ["Zany Velvet Quorum"] }, { c: "country:spain", short: "YVQ", names: ["Yellow Velvet Quorum"] }] };
const S2 = context(SWORKS, SNAMES);
const SMALL = [
  ["glorpan", [], "M17"],
  ["blorpan", [["E", "Also written blorp-an and blorp an, in 4 more works."]], "M17"],
  ["globb", [], "M18"],
  ["trosk", [["A", "trosk also finds Atrosk. With only the word trosk: 3 works."]], "M18"],
  ["vrel", [], "M18"],
  ["drem", [["A", "drem also finds Adremish. With only the word drem: 3 works."]], "M18"],
  ["QZR", [], "M20"],
  ["WQX", [["G", "WQX is also written Wide Quiet Union, in 3 more works."]], "M20"],
  ["YOND", [["A", "YOND also finds Beyondish. With only the word YOND: 10 works."]], "M26"],
  ["WEMB", [["A", "WEMB also finds Awembish. With only the word WEMB: 129 works."]], "M26"],
  ["KVO", [["A", "KVO also finds Akvorn. With only the word KVO: 3 works."]], "M27"],
  ["ZVQ", [], "M32"],
  ["Zany Velvet Quorum", [], "M32"],
  ["YVQ", [["G", "YVQ is also written Yellow Velvet Quorum, in 3 more works."]], "M32"],
  ["Yellow Velvet Quorum", [["G", "Yellow Velvet Quorum is also written YVQ, in 3 more works."]], "M32"]
];
for (const [q, want, mend] of SMALL) {
  const got = A.lines(q, S2);
  pressAll(S2, q, got, "Part 6");
  const said = got.map((l) => [l.kind, l.text]);
  if (JSON.stringify(said) !== JSON.stringify(want)) fail(`Part 6: ${JSON.stringify(q)} gives ${JSON.stringify(said)}, not ${JSON.stringify(want)} (${mend})`);
}
const yond = A.lines("YOND", S2)[0], wemb = A.lines("WEMB", S2)[0];
if (!yond || yond.press.search !== "exact:YOND") fail(`Part 6: YOND, in capitals in 10 works, is pressed as ${yond && yond.press.search} (M26)`);
if (!wemb || wemb.press.search !== "\"WEMB\"") fail(`Part 6: WEMB, in capitals in 9 works, is pressed as ${wemb && wemb.press.search} (M26)`);

// M19 and M21 on the small Library of Part 1: after the press no small or is
// left, and the word after a minus is never a place
["Hungary or Poland or Spain", "Hungary or Poland or Spain or Germany", "populism Hungary or Poland or Spain"].forEach((q) => {
  const l = A.lines(q, FCTX)[0];
  if (!l || /\bor\b/.test(l.press.search)) fail(`Part 6: ${q} leaves a small or after the press: ${l && l.press.search} (M19)`);
});
["populism –europe", "populism —hungary", "populism −europe", "Hungary –Poland"].forEach((q) => {
  const got = A.lines(q, FCTX);
  if (!got.length || got[0].kind !== "H") fail(`Part 6: ${q} gives no NOT line (M21)`);
  if (got.some((l) => l.kind === "F")) fail(`Part 6: ${q} reads a word with a minus as a place (M21)`);
});

// M33: the press of a word typed with an en dash is the press of the hyphen
const rwEn = A.lines("right\u2013wing", FCTX)[0], rwHy = A.lines("right-wing", FCTX)[0];
if (!rwEn || !rwHy || rwEn.press.search !== rwHy.press.search) fail(`Part 6: right\u2013wing is pressed as ${rwEn && rwEn.press.search}, right-wing as ${rwHy && rwHy.press.search} (M33)`);

// M35: the lines stop being worked out once two are found. Counted by the
// searches that search.js reads, which no busy machine changes.
let reads6 = 0;
const read6 = S.read;
S.read = function () { reads6++; return read6.apply(this, arguments); };
const readsOf = (q) => { reads6 = 0; const got = A.lines(q, Object.assign({}, S2, { cache: {} })); return { got, reads: reads6 }; };
const q2 = readsOf("qa qb"), q12 = readsOf("qa qb qc qd qe qf qg qh qi qj qk ql");
S.read = read6;
const said2 = q2.got.map((l) => l.kind + " " + l.text).join(" | "), said12 = q12.got.map((l) => l.kind + " " + l.text).join(" | ");
if (said2 !== "A qa also finds Zqa. With only the word qa: 3 works. | A qb also finds zqb. With only the word qb: 3 works." || said12 !== said2) {
  fail(`Part 6: qa qb gives ${said2}; the twelve words give ${said12} (M35)`);
}
if (q12.reads > q2.reads + 2) fail(`Part 6: twelve words read ${q12.reads} searches, two words ${q2.reads}: the lines are still worked out after two are found (M35)`);

// M23: up to 12 words and phrases
const words12 = ["EU"].concat(Array(11).fill("populism")).join(" "), words13 = words12 + " populism";
if (!A.lines(words12, FCTX).some((l) => l.kind === "A")) fail("Part 6: a search of 12 words gives no line (M23)");
if (A.lines(words13, FCTX).length) fail("Part 6: a search of 13 words still asks (M23)");

// M18 on the small Library of Part 1: nation is found mostly as its own family
if (A.lines("nation", FCTX).length) fail(`Part 6: nation still gives a line on the Library of Part 1: ${A.lines("nation", FCTX).map((l) => l.text).join(" | ")} (M18)`);

// M29: the press of line F takes an "and" at the edge with the name (on the
// Library of the order, where two works tagged Hungary name Poland)
const hp6 = A.lines("Hungary and Poland", OCTX), ph6 = A.lines("Poland and Hungary", OCTX);
pressAll(OCTX, "Hungary and Poland", hp6, "Part 6");
pressAll(OCTX, "Poland and Hungary", ph6, "Part 6");
if (!hp6.length || hp6[0].press.search !== "Poland") fail(`Part 6: Hungary and Poland is pressed as ${hp6.length && JSON.stringify(hp6[0].press.search)}, not Poland (M29)`);
if (!ph6.length || ph6[0].press.search !== "Poland" || ph6[0].press.tick !== "country:hungary") fail(`Part 6: Poland and Hungary is pressed as ${ph6.length && JSON.stringify(ph6[0].press)}, not Poland with Hungary ticked (M29)`);
if (!hp6.length || hp6[0].press.tick !== "country:hungary") fail("Part 6: Hungary and Poland does not tick Hungary (M29)");
const mid = A.lines("populism Hungary and Poland", OCTX).filter((l) => l.kind === "F")[0];
if (mid && mid.press.search !== "populism and Poland") fail(`Part 6: an "and" not at the edge is taken out too: ${mid.press.search} (M29)`);

// M31: the patterns of ask.js write every letter or mark outside plain ASCII as a code
const askSrc = fs.readFileSync(path.join(ROOT, "library", "ask.js"), "utf8");
const codeLines = askSrc.split("\n").filter((x) => !/^\s*(\/\/|\*|\/\*)/.test(x)).map((x) => x.replace(/\/\/.*$/, ""));
const oddLines = codeLines.filter((x) => /[^\x00-\x7f]/.test(x));
if (oddLines.length) fail(`Part 6: ask.js writes letters outside plain ASCII as they are in ${oddLines.length} lines: ${oddLines.map((x) => x.trim().slice(0, 60)).join(" | ")} (M31)`);

console.log(`Part 6, on small Libraries: ${SMALL.length} searches for M17, M18, M20, M26, M27 and M32, each with its line or none; M19, M21 and M33 on the Library of Part 1; ` +
  "a search of 13 words asks nothing (M23); an \"and\" at the edge goes with the name (M29); ask.js writes codes in its patterns (M31); " +
  `twelve words held together read ${q12.reads} searches and two read ${q2.reads}, with the same two lines (M35).`);

if (failures) { console.log(`${failures} failure${failures === 1 ? "" : "s"}.`); process.exit(1); }
console.log("All pass.");
