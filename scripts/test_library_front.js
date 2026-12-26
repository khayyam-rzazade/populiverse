// The test of the Library's front page (the Library's front round, December
// 2026; claude/library-front-round-plan.md, part 9). It runs with node alone,
// nothing to install (Python 3 is used too, as at every build):
//
//   cd ~/populiverse && node scripts/test_library_front.js
//
// It writes the pieces and the light files first (scripts/make_library.py), then
// holds them against the Library's own two files. Run it after a sync that
// brings many works: it says the new weights, and whether a file has grown so
// much that it is time to cut it by years.
//
// Part 1. The light files. Every work made whole again from front/rows.json is
//   the work of library-list.json, but for its citation and its address at
//   Zotero. Every part gives the abstract, the citation and the BibTeX of the
//   Library's two files, letter for letter. front/abstracts.json holds every
//   abstract, in the order of the rows.
// Part 2. The orders, on the whole Library: "Author, A to Z" and "Recently
//   added" as before this round; "Newest first" by the full date, the works with
//   a year only after the dated ones of that year; "Oldest first" its mirror.
// Part 3. A row that Python writes into the page and a row that library.js draws
//   are the same, letter for letter: the first works, and 200 taken at random.
// Part 4. The numbers on the page: works, journals, countries, every year with its
//   three most studied topics, every topic and approach, every country of the map
//   and the ten bars. The years add up to the Library. Every large card: its
//   number, its dots, its meaning in the words of the tagging rules, its three
//   newest works. The dots that library-front.js draws are Python's. The white dots
//   of a round, by the rule, with made-up days.
// Part 5. The first 15 works, by the rule, with made-up people: an author, the
//   Editor, the board, one person in two groups, a namesake, a first name given
//   as a letter, another spelling, more people than places.
// Part 6. The weights against the budget (the plan, part 7).
//
// At the end it prints "All pass", or each failure, and exits with 1 on one.

"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { execFileSync } = require("child_process");
const ROOT = path.join(__dirname, "..");
const LIB = path.join(ROOT, "library");
const P = require(path.join(LIB, "library.js"));
const F = require(path.join(LIB, "library-front.js"));

let failures = 0;
function fail(msg) { failures++; if (failures <= 40) console.log("FAIL " + msg); }
function same(what, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) return true;
  let i = 0;
  while (i < g.length && g[i] === w[i]) i++;
  fail(`${what}\n    got  …${g.slice(Math.max(0, i - 80), i + 160)}\n    want …${w.slice(Math.max(0, i - 80), i + 160)}`);
  return false;
}
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const nice = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const python = (args) => execFileSync("python3", args, { cwd: ROOT, maxBuffer: 1 << 28, encoding: "utf8" });

const said = python([path.join("scripts", "make_library.py")]);
const list = JSON.parse(read(LIB, "library-list.json"));
const text = JSON.parse(read(LIB, "library-text.json")).text;
const label = {};
Object.values(list.taxonomy).forEach((g) => g.tags.forEach((t) => { label[t.tag] = t.label; }));

// ------------------------------------------------------------ Part 1: the light files

const rowsText = read(LIB, "front", "rows.json");
const file = P.linesOf(rowsText, "groups");
JSON.parse(rowsText);                              // the whole file is ordinary JSON as well
same("Part 1: the head of rows.json holds the Library's own facts", file.head.meta, list.meta);
const light = [].concat(...file.groups.map((l) => P.unpack(file.head, JSON.parse(l))));
if (light.length !== list.entries.length) fail(`Part 1: rows.json holds ${light.length} works, the Library ${list.entries.length}`);
light.forEach((r) => {
  const own = Object.assign({}, list.entries[r.place]);
  delete own.citation;
  delete own.zotero;
  same(`Part 1: the work ${r.e.id} of rows.json`, r.e, own);
});
const names = fs.readdirSync(path.join(LIB, "front", "parts")).sort();
const size = file.head.part;
if (names.length !== Math.ceil(light.length / size)) fail(`Part 1: ${names.length} parts for ${light.length} works`);
light.forEach((r, i) => {
  if (i % size === 0) light.part = JSON.parse(read(LIB, "front", "parts", names[i / size]));
  const t = text[r.e.id] || {};
  same(`Part 1: the part of ${r.e.id}`, light.part[r.e.id], [t.abstract || "", list.entries[r.place].citation, t.bibtex || ""]);
});
const abs = P.linesOf(read(LIB, "front", "abstracts.json"), "abstracts");
const abstracts = [].concat(...abs.groups.map((l) => JSON.parse(l)));
if (abs.head.count !== light.length || abs.head.updated !== list.meta.updated || abstracts.length !== light.length) fail("Part 1: abstracts.json is not of this Library");
light.forEach((r, i) => { if (abstracts[i] !== ((text[r.e.id] || {}).abstract || "")) fail(`Part 1: the abstract of ${r.e.id} in abstracts.json`); });
console.log(`Part 1: ${nice(light.length)} works from rows.json are the works of library-list.json; ${names.length} parts and ${nice(abstracts.filter(Boolean).length)} abstracts, letter for letter.`);

// ------------------------------------------------------------ Part 2: the orders

const works = light.map((r, pos) => ({ e: r.e, order: r.place, pos, year: r.e.year }));
const ids = (l) => l.map((w) => w.e.id);
const own = list.entries.map((e) => e.id);
same("Part 2: Author, A to Z", ids(works.slice().sort(P.ORDERS.author)), own);
const oldAdded = list.entries.map((e, i) => ({ e, order: i }))
  .sort((a, b) => (b.e.added || "").localeCompare(a.e.added || "") || a.order - b.order);
same("Part 2: Recently added", ids(works.slice().sort(P.ORDERS.added)), ids(oldAdded));
// "Newest first" said in another way: the full date, or the year with a sign that
// stands before every month
const at = (w) => (w.e.date.length === 10 ? w.e.date : w.e.year + "-00-00");
const want = works.slice().sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : a.order - b.order));
same("Part 2: Newest first", ids(works.slice().sort(P.ORDERS.newest)), ids(want));
same("Part 2: Newest first, as the page sorts the Library's own list", ids(works.slice().sort(P.newestFirst)), ids(want));
same("Part 2: Oldest first", ids(works.slice().sort(P.ORDERS.oldest)), ids(want).reverse());
console.log(`Part 2: the orders hold on ${nice(works.length)} works.`);

// ------------------------------------------------------------ Part 3: the rows

const piece = read(ROOT, "_front", "library-list.html");
const built = piece.match(/<li class="pv-lf-row"[^]*?<\/li>/g) || [];
if (built.length !== Math.min(15, light.length)) fail(`Part 3: ${built.length} works stand in the page, not 15`);
const byId = new Map(list.entries.map((e) => [e.id, e]));
const more = (id) => ({ abstract: (text[id] || {}).abstract || "", citation: byId.get(id).citation });
let last = null;
built.forEach((row) => {
  const id = (row.match(/data-keep-ref="([^"]+)"/) || [])[1], e = byId.get(id);
  same(`Part 3: the row of ${id} in the page`, P.rowHTML(e, label, e.year !== last, more(id)), row);
  last = e.year;
});
let seed = 20261225;
const some = new Set();
while (some.size < Math.min(200, light.length)) { seed = (seed * 48271) % 2147483647; some.add(light[seed % light.length].e.id); }
const theirs = JSON.parse(python([path.join("scripts", "make_library.py"), "--rows", ...some]));
some.forEach((id) => same(`Part 3: the row of ${id}`, P.rowHTML(byId.get(id), label, true, more(id)), theirs[id]));
if (/<script|href="javascript:/i.test(P.rowHTML({ id: "X", type: "type:article", title: "<script>", authors: [], editors: [], byline: "", year: 2020, container: "<b>", url: "javascript:alert(1)", doi: "", approach: [], topic: [], region: [], country: [], method: [] }, {}, true, { citation: "<script>x</script> <i>y</i>" }))) {
  fail("Part 3: a word of the Library can become markup");
}
console.log(`Part 3: ${built.length} rows of the page and ${some.size} at random: Python's and library.js's are the same.`);

// ------------------------------------------------------------ Part 4: the numbers

const count = (f) => { const c = new Map(); list.entries.forEach((e) => [].concat(f(e)).forEach((k) => c.set(k, (c.get(k) || 0) + 1))); return c; };
const top = read(ROOT, "_front", "library-top.html"), ways = read(ROOT, "_front", "library-ways.html");
const journals = new Set(list.entries.filter((e) => e.type === "type:article" && e.container.trim()).map((e) => e.container.trim().toLowerCase()));
same("Part 4: the three numbers", (top.match(/data-count="(\d+)"/g) || []).map((x) => +x.match(/\d+/)[0]),
  [list.entries.length, journals.size, count((e) => e.country).size]);
const years = count((e) => e.year);
for (const chart of [top.match(/<div class="pv-lf-years"[^]*?<\/ul>/)[0], top.match(/<div class="pv-lf-years is-phone"[^]*?<\/ul>/)[0]]) {
  const shown = [...chart.matchAll(/from=(\d+)&amp;to=(\d+)" data-y="(\d+)" data-n="(\d+)"[^>]*>.*?<path d="([^"]*)"/g)];
  const [dot, across, high] = ["size", "across", "high"].map((k) => +chart.match(new RegExp(`data-${k}="(\\d+)"`))[1]);
  let sum = 0;
  shown.forEach(([, from, to, y, n, d]) => {
    if (from !== y || to !== y || +n !== (years.get(+y) || 0)) fail(`Part 4: the year ${y} says ${n}, the Library ${years.get(+y)}`);
    const dots = (d.match(/h0/g) || []).length;
    if (dots !== (+n ? Math.max(1, Math.floor(+n / dot + 0.5)) : 0)) fail(`Part 4: the year ${y} has ${dots} dots for ${n} works`);
    if (dots !== F.dotsOf(+n, dot) || d !== F.dotsPath(0, dots, across, high)) fail(`Part 4: library-front.js draws the year ${y} in another way`);
    sum += +n;
  });
  // the two numbers library-front.css lays the chart out by: how high the dots stand, as a share of the chart's width, and how many years there are
  const rise = chart.match(/--pv-lf-rise:([\d.]+)/), wide = +(chart.match(/viewBox="0 0 (\d+) /) || [])[1], n = chart.match(/--pv-lf-n:(\d+)/);
  if (!rise || Math.abs(+rise[1] - high / (shown.length * wide)) > 0.0002) fail(`Part 4: the chart says its dots stand ${rise && rise[1]} of its width high, and they stand ${(high / (shown.length * wide)).toFixed(4)}`);
  if (!n || +n[1] !== shown.length) fail(`Part 4: the chart says it has ${n && n[1]} years, and it has ${shown.length}`);
  let rest = 0;
  years.forEach((n, y) => { if (y < 1990 || y > +shown[shown.length - 1][3]) rest += n; });
  if (sum + rest !== list.entries.length) fail(`Part 4: the years add up to ${sum + rest}, not ${list.entries.length}`);
}
for (const k of ["topic", "approach"]) {
  const c = count((e) => e[k]);
  const cards = [...ways.matchAll(new RegExp(`href="/library/index\\.html\\?${k}=([a-z-]+)".*?pv-lf-card-n">([\\d,]+)<`, "g"))];
  if (cards.length !== c.size) fail(`Part 4: ${cards.length} cards for ${c.size} tags of ${k}`);
  cards.forEach(([, t, n]) => { if (n !== nice(c.get(k + ":" + t))) fail(`Part 4: the card ${t} says ${n}, the Library ${c.get(k + ":" + t)}`); });
}
// the three most studied topics of a year, the largest first, in the order of the rules when equal
const order = list.taxonomy.topic.tags.map((t) => t.tag);
const plain = (h) => h.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
for (const [, y, w] of top.matchAll(/data-y="(\d+)"[^>]*? data-studied="([^"]*)"/g)) {
  const c = new Map();
  list.entries.forEach((e) => { if (e.year === +y) e.topic.forEach((t) => c.set(t, (c.get(t) || 0) + 1)); });
  same(`Part 4: the most studied topics of ${y}`, plain(w).split("|"),
    [...c.keys()].sort((a, b) => c.get(b) - c.get(a) || order.indexOf(a) - order.indexOf(b)).slice(0, 3).map((t) => label[t]));
}
// the large cards
const first = P.newestFirst, sorted = works.slice().sort(first).map((w) => w.e);
let large = 0;
for (const k of ["topic", "approach"]) {
  for (const [, t, card] of ways.matchAll(new RegExp(`href="/library/index\\.html\\?${k}=([a-z-]+)".*?<div class="pv-lf-fw">(.*?</ul></div></div>)</li>`, "g"))) {
    const tag = `${k}:${t}`, mine = sorted.filter((e) => e[k].includes(tag)), rule = list.taxonomy[k].tags.find((x) => x.tag === tag);
    same(`Part 4: the large card ${t}, its number`, card.match(/pv-lf-fw-n">([\d,]+) /)[1], nice(mine.length));
    same(`Part 4: the large card ${t}, its meaning`, plain(card.match(/pv-lf-fw-means">(.*?)<\/p>/)[1]), rule.definition);
    same(`Part 4: the large card ${t}, its newest works`, [...card.matchAll(/<li><span>(\d*)<\/span> (.*?)<\/li>/g)].map((m) => [+m[1], plain(m[2])]), mine.slice(0, 3).map((e) => [e.year, e.title]));
    const size = +card.match(/One dot is (\d+) work/)[1], from = +card.match(/axis"><span>(\d+)/)[1], to = +card.match(/<span>(\d+)<\/span><\/p>/)[1];
    let want = 0;
    for (let y = from; y <= to; y++) want += F.dotsOf(mine.filter((e) => e.year === y).length, size);
    if ((card.match(/h0/g) || []).length !== want) fail(`Part 4: the large card ${t} has not the dots of its years`);
    large++;
  }
}
if (large !== count((e) => e.topic).size + count((e) => e.approach).size) fail(`Part 4: ${large} large cards`);
// the map and the bars
const studied = count((e) => e.country), map = [...ways.matchAll(/data-c="([a-z-]+)" data-name="([^"]+)" data-n="(\d+)" d="([^"]+)"/g)];
map.forEach(([, c, name, n, d]) => { if (studied.get("country:" + c) !== +n || label["country:" + c] !== plain(name) || !/^M/.test(d)) fail(`Part 4: ${c} on the map says ${n}, the Library ${studied.get("country:" + c)}`); });
if (map.length !== studied.size) fail(`Part 4: ${map.length} countries on the map, ${studied.size} in the Library`);
const bars = [...ways.match(/<ol class="pv-lf-bars">(.*?)<\/ol>/)[1].matchAll(/country=([a-z-]+)"><span>[^<]+<\/span> <span class="is-n">([\d,]+)</g)].map((m) => [m[1], m[2]]);
same("Part 4: the bars beside the map", bars, [...studied.keys()].sort((a, b) => studied.get(b) - studied.get(a) || (label[a] < label[b] ? -1 : 1)).slice(0, 10).map((c) => [c.slice(8), nice(studied.get(c))]));
// the dots from any place to any other, and a round
const drawn = JSON.parse(python(["-c", `
import json, sys
sys.dont_write_bytecode = True
sys.path.insert(0, "scripts")
import make_library as m
def lib(days):
    W = [{"id": "%s-%d" % (d, i), "year": 2000 + i % 3, "added": d + "T10:00:00Z", "date": "2020", "has_abstract": False, "has_bibtex": False} for d, n in days for i in range(n)]
    return m.Library({"meta": {}, "taxonomy": {}, "entries": W}, {"text": {}})
def said(days):
    r = m.newest_round(lib(days))
    return r and [r["works"], r["until"], r["says"], sum(r["years"].values())]
print(json.dumps({"paths": [[a, b, c, m.dots_path(a, b, c, 260)] for c in (1, 3) for a in range(0, 9) for b in range(a, 27)],
  "one": said([("2026-10-02", 90), ("2027-01-18", 40), ("2027-02-20", 19)]), "days": said([("2026-10-02", 90), ("2027-01-31", 5), ("2027-02-01", 40), ("2027-02-03", 20)]),
  "near": said([("2026-10-02", 90), ("2027-01-18", 30), ("2027-01-20", 21)]), "all": said([("2026-10-01", 50), ("2026-10-02", 90)]), "none": said([("2026-10-02", 9)])}))`]));
drawn.paths.forEach(([a, b, c, d]) => { if (F.dotsPath(a, b, c, 260) !== d) fail(`Part 4: the dots ${a} to ${b}, ${c} across, are not drawn alike`); });
same("Part 4: a round of one day", drawn.one, [40, "2027-03-01", "The white dots are the 40 works added on 18 January 2027.", 40]);
same("Part 4: a round over two months", drawn.days, [65, "2027-03-17", "The white dots are the 65 works added from 31 January to 3 February 2027.", 65]);
same("Part 4: a round of some days", drawn.near, [51, "2027-03-03", "The white dots are the 51 works added from 18 to 20 January 2027.", 51]);
same("Part 4: the Library's first filling is no round, and a few works are none", [drawn.all, drawn.none], [null, null]);
console.log(`Part 4: the three numbers, ${years.size} years, every card, ${large} large cards and ${map.length} countries are the Library's.`);

// ------------------------------------------------------------ Part 5: the first works

const rule = `
import json, sys
sys.dont_write_bytecode = True
sys.path.insert(0, "scripts")
import make_library as m
def work(i, date, people, editors=()):
    p = lambda l: [{"family": f, "given": g} for g, f in l]
    return {"id": i, "type": "type:article", "title": i, "authors": p(people), "editors": p(editors), "byline": "", "year": int(date[:4]), "date": date,
            "has_abstract": False, "has_bibtex": False}
W = [work("ann-old", "2020-01-01", [("Ann", "Lee")]), work("ann-new", "2024", [("Ann", "Lee")]), work("lee-other", "2026-05-01", [("Bea", "Lee")]),
     work("both", "2025-06-01", [("Carl", "Moe"), ("Dora", "Noor")]), work("ed", "2021", [("K.", "Rzazade")]), work("edits", "2023-02-02", [], [("Zoë", "Pető-Sas")]),
     work("spelt", "2022-01-01", [("Hakki", "Tas")]), work("wrong", "2026-07-01", [("Hakki", "Tas")]), work("n1", "2026-09-09", [("X", "Y")]), work("n2", "2026", [("X", "Y")])] + \\
    [work("p%02d" % i, "2019-01-%02d" % (i + 1), [("Pat", "Q%s" % "abcdefghijklmnopqrst"[i])]) for i in range(20)]
lib = m.Library({"meta": {}, "taxonomy": {}, "entries": W}, {"text": {}})
ids = lambda r: [e["id"] for e in r[0]]
no = {"leave-out": {"Hakkı Taş": {"wrong"}}, "also-written": {}}
out = {}
out["groups"] = ids(m.first_works(lib, [("a", ["Ann Lee", "Carl Moe", "Dora Noor"]), ("e", ["Khayyam RZAZADE"]), ("b", ["Zoe Peto Sas", "Ann Lee", "Hakkı Taş", "Nobody Here"])], no, 8))
out["many"] = ids(m.first_works(lib, [("a", ["Pat Q%s" % c for c in "abcdefghijklmnopqrst"]), ("e", ["Khayyam Rzazade"])], None, 15))
out["none"] = ids(m.first_works(lib, [("a", []), ("e", []), ("b", [])], None, 3))
out["spelling"] = ids(m.first_works(lib, [("a", ["Hakan Toz"])], {"leave-out": {}, "also-written": {"Hakan Toz": ["Hakkı Taş"]}}, 1))
out["author"] = m.is_person("Daniel F. Wajner", {"given": "Daniel", "family": "Wajner"}) and not m.is_person("Daniel F. Wajner", {"given": "David", "family": "Wajner"})
print(json.dumps(out))`;
const got = JSON.parse(python(["-c", rule]));
same("Part 5: authors, then the Editor, then the board, newest first inside each, one work each, then the newest", got.groups,
  ["both", "ann-new", "ed", "edits", "spelt", "n1", "wrong", "lee-other"]);
same("Part 5: more people than places", got.many, Array.from({ length: 15 }, (_, i) => "p" + String(14 - i).padStart(2, "0")));
same("Part 5: nobody yet", got.none, ["n1", "wrong", "lee-other"]);
same("Part 5: another spelling", got.spelling, ["wrong"]);
if (!got.author) fail("Part 5: a person is matched by the surname and the first name");
console.log("Part 5: the first works follow the rule.");

// ------------------------------------------------------------ Part 6: the weights

const kb = (s) => zlib.gzipSync(s, { level: 6 }).length / 1000;
const thousand = light.length / 1000;
const w = { rows: kb(rowsText), abstracts: kb(read(LIB, "front", "abstracts.json")), part: Math.max(...names.map((n) => kb(read(LIB, "front", "parts", n)))) };
const pieces = kb(piece + top + ways);
if (w.rows / thousand > 120) fail(`Part 6: the list is ${Math.round(w.rows / thousand)} KB for each 1,000 works, over 120`);
if (w.abstracts / thousand > 340) fail(`Part 6: the abstracts are ${Math.round(w.abstracts / thousand)} KB for each 1,000 works, over 340`);
if (w.part > 80) fail(`Part 6: the largest part is ${Math.round(w.part)} KB, over 80`);
if (pieces > 60) fail(`Part 6: the pieces of the page are ${Math.round(pieces)} KB, over 60 (the whole page may have 80)`);
console.log(`Part 6: compressed, the list ${Math.round(w.rows)} KB, the abstracts ${Math.round(w.abstracts)} KB, the largest part ${Math.round(w.part)} KB, the pieces of the page ${Math.round(pieces)} KB: ${
  w.rows > 2500 || w.abstracts > 6000 ? "IT IS TIME to cut " + (w.rows > 2500 ? "the list" : "the abstracts") + " by years (the plan, part 7)" : "no file has to be cut by years yet"}.`);
said.split("\n").filter((l) => /NOTE/.test(l)).forEach((l) => console.log("      " + l));

console.log(failures ? `${failures} failure${failures === 1 ? "" : "s"}.` : "All pass.");
process.exit(failures ? 1 : 0);
