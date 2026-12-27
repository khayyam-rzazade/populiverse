// PopuliVerse: a test of the first view that stands in the built pages of Data.
//
//   node scripts/test_first_view.js
//
// The pages a script draws (the five lists of Data, each actor and each country)
// have their first view in the built page, written by scripts/make_first.py with
// the words and marks of the pages' own scripts, so that nothing jumps when a
// script draws its own in that place. This test reads what make_first.py wrote
// (the folder _front/, so build the site once first) and checks that
//   1. every page has its piece, and every page names its piece;
//   2. every word and every class of a piece stands in the page's script or in
//      the data: a word changed in a script and not in make_first.py shows here;
//   3. the numbers are those of the data, written as the page's script writes them;
//   4. nothing in a piece can be pressed before the script is here, but the
//      search box, "Save" and "Note", and the links to an actor.
// It needs nothing but Node.

"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");
let checks = 0, failed = 0;
function check(ok, words) {
  checks += 1;
  if (!ok) { failed += 1; console.log("FAILED  " + words); }
}

if (!fs.existsSync(path.join(ROOT, "_front", "first-events.html"))) {
  console.log("There is no first view in _front/ yet. Build the site once (quarto render), then run this test.");
  process.exit(1);
}

const M = JSON.parse(read("data", "monitor.json"));
const D = JSON.parse(read("data", "who-counts.json"));
const shared = read("data", "pv-data.js") + read("data", "pv-get.js") + read("keep.js");
const SCRIPT = { events: "events.js", actors: "monitor-pages.js", countries: "monitor-pages.js", "who-counts": "who-counts.js", "in-power": "in-power.js" };
const plain = s => s.replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// What a script holds, with the marks of a character written out (\u00b7)
const source = s => s.replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NAMES = JSON.stringify([M.actors.map(a => [a.name, a.c, a.src]), Object.values(M.places).map(p => p[0]), M.issue]).replace(/\\"/g, "\"");

function piece(name) {
  const file = path.join(ROOT, "_front", "first-" + name + ".html");
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
}

function words(name, html, script) {
  const from = source(read("data", script)) + source(shared) + NAMES;
  const body = html.replace(/<!--[\s\S]*?-->|<script>[\s\S]*?<\/script>|<noscript>[\s\S]*?<\/noscript>/g, "");
  const said = body.replace(/<[^>]+>/g, "\n").split("\n").concat([...body.matchAll(/ (?:placeholder|aria-label|title)="([^"]*)"/g)].map(m => m[1]));
  said.map(plain).forEach(line => {
    let rest = line;
    MONTHS.concat(MONTHS.map(m => m.slice(0, 3))).forEach(m => { rest = rest.split(m + " 20").join(" 20"); });
    // a name of the data may hold a number; the other lines are cut at theirs
    if (!line.trim() || NAMES.includes(line.trim()) || /^Loading( the [a-z]+)?…$/.test(line)) return;
    rest.split(/[\d,.\/]+(?=\s|$|[.)])|(?<=\s|^|\()[\d,.\/]+/).map(s => s.trim()).filter(s => /[A-Za-z]{2}/.test(s) && !MONTHS.some(m => m.slice(0, 3) === s)).forEach(s => {
      const whole = from.includes(s) || from.toLowerCase().includes(s.toLowerCase());
      // "On the Monitor's list by " and a source, "Party · " and a country: the words of the script, then of the data
      const parts = whole || s.split(/(?<=\bby )|(?<= · )|(?<=, )|(?<=: )|(?<=Monitor)|(?<=\bitems? )/).map(x => x.trim()).filter(x => /[A-Za-z]{2}/.test(x)).every(x => from.includes(x));
      check(whole || parts, name + ": the words \"" + s + "\" stand in no script of the page and not in the data");
    });
  });
  const classes = new Set([...body.matchAll(/ class="([^"]*)"/g)].flatMap(m => m[1].split(/\s+/)));
  // (three belong to the room of what follows, which is make_first.py's own;
  // "no-anchor" keeps Quarto's link mark off a heading of the built page)
  classes.forEach(c => check(!c || /^pv-first|^(pv-lib-loading|pv-wc-view|is-chart|no-anchor)$/.test(c) || from.includes(c), name + ": the class \"" + c + "\" stands in no script of the page"));
  // A heading without "no-anchor" gets Quarto's link mark as the page opens, which
  // takes room in its line: the built part is then taller than the drawn one.
  check(!/<h[2-6](?![^>]*\bno-anchor\b)[\s>]/.test(body), name + ": a heading of the piece is without the class \"no-anchor\"");
}

// Nothing can be pressed: every button and menu stands in a part that is inert or unseen
function quiet(name, html) {
  const stack = [], VOID = /^(input|br|img|link|meta|hr)$/;
  const body = html.replace(/<!--[\s\S]*?-->|<script>[\s\S]*?<\/script>/g, "");
  for (const m of body.matchAll(/<(\/?)([a-z0-9]+)((?:\s+[a-z:-]+(?:="[^"]*")?)*)\s*\/?>/gi)) {
    const tag = m[2].toLowerCase();
    if (m[1]) { while (stack.length && stack.pop().tag !== tag) { /* closed with its parent */ } continue; }
    const still = / inert=/.test(m[3]) || /pv-first-off|data-keep-static/.test(m[3]);
    if (/^(button|select|input)$/.test(tag) && !/type="search"/.test(m[3])) check(still || stack.some(s => s.still), name + ": a " + tag + " could be pressed before the script is here");
    if (!VOID.test(tag)) stack.push({ tag: tag, still: still });
  }
  check(stack.length === 0, name + ": every part of the piece is closed");
}

const numbers = html => [...html.matchAll(/pv-wc-stat-n">([^<]*)</g)].map(m => +m[1].replace(/,/g, ""));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- the five lists
const pieces = {};
Object.keys(SCRIPT).forEach(name => {
  const html = pieces[name] = piece(name);
  check(!!html, "the page \"" + name + "\" has no first view");
  if (!html) return;
  words(name, html, SCRIPT[name]);
  quiet(name, html);
  const page = /^(actors|countries)$/.test(name) ? [name, "index.qmd"] : ["data", name + ".qmd"];
  check(read(...page).includes("{{< front first-" + name + " >}}"), page.join("/") + " does not name its first view");
});

const months = [...new Set(M.items.map(it => it.date.slice(0, 7)))].sort(), last = months[months.length - 1];
const back = n => { const y = +last.slice(0, 4), m = +last.slice(5, 7) - (n - 1), d = new Date(Date.UTC(y, m - 1, 1)); return d.toISOString().slice(0, 7); };
const recent = M.items.filter(it => it.date.slice(0, 7) >= back(12)).length;
const lands = Object.keys(M.places), count = (list, f) => list.filter(f).length;
check(same(numbers(pieces.events), [M.items.length, count(M.items, i => i.k === "full"), count(M.items, i => i.k === "entry"), count(M.items, i => i.issue === M.issue)]), "the numbers of Events in Monitor");
check(same(numbers(pieces.actors), [M.actors.length, count(M.actors, a => a.kind === "party"), count(M.actors, a => a.kind === "leader"), count(M.actors, a => a.power), recent]), "the numbers of Actors in Monitor");
check(same(numbers(pieces.countries), [lands.length, count(lands, i => M.actors.some(a => a.iso === i)), count(lands, i => M.actors.some(a => a.iso === i && a.power)), recent]), "the numbers of Countries in Monitor");
check(same(numbers(pieces["who-counts"]), [D.rows.length, count(D.rows, r => r.pop), count(D.rows, r => r.k === "leader"), count(D.rows, r => r.m === "agree"), count(D.rows, r => r.m === "differ")]), "the numbers of Who Counts as Populist?");
check(pieces["in-power"].includes("Monitor " + M.issue) && pieces["in-power"].includes('max="' + (/var NOW = (\d+)/.exec(read("data", "in-power.js")) || [])[1] + '"'), "the issue and the last year of Populists in Power");

// ---- each actor and each country
const ones = M.actors.map(a => ["actor-" + a.id, "actors/" + a.id, M.items.filter(it => it.actors.includes(a.id)).length, [a]])
  .concat(lands.map(iso => ["country-" + iso, "countries/" + M.places[iso][6], M.items.filter(it => it.iso.includes(iso)).length, M.actors.filter(a => a.iso === iso)]));
ones.forEach(([name, page, n, shown]) => {
  const html = piece(name);
  check(!!html, page + " has no first view");
  if (!html) return;
  words(name, html, "monitor-pages.js");
  quiet(name, html);
  check((html.match(/<circle /g) || []).length === n, page + ": as many dots as items (" + n + ")");
  // The two numbers of the datasets, as the page's script writes them (PV.num:
  // two decimals, a half rounded up). Python's own way rounds 0.625 to 0.62.
  shown.forEach(x => {
    const d = x.ds || {};
    if (d.gd) check(html.includes(Number(d.gd[2]).toFixed(2) + " \u00b7 " + d.gd[0]), page + ": the average of the speeches of " + x.name + " is not the script's, " + Number(d.gd[2]).toFixed(2));
    if (d.vp) check(html.includes(Number(d.vp[1]).toFixed(2) + " in " + d.vp[0]), page + ": the V-Party score of " + x.name + " is not the script's, " + Number(d.vp[1]).toFixed(2));
  });
  check(read(page + ".qmd").includes("{{< front first-" + name + " >}}"), page + ".qmd does not name its first view");
});

console.log("first view: " + checks + " checks, " + failed + " failed (" + Object.keys(SCRIPT).length + " lists, " + M.actors.length + " actors, " + lands.length + " countries).");
process.exit(failed ? 1 : 0);
