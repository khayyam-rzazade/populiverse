// The test of Your Own Excerpts, the Write-Up Kit and the Open Exports (master
// plan, section 18, stage 2, batch 8b, Parts D, E and F). It runs with node:
//
//   cd ~/populiverse && node scripts/test_excerpts.js
//
// Part 1 (D3). The views: works by their first passage, every passage of a
//   code, the count table of codes by work, the codebook and the passages.
// Part 2 (F1, F2). Get This in R, Python or Stata: what each script reads and
//   says; nothing typed stands outside a comment; a comment is one line and,
//   in Stata, opens or joins nothing; only checked ids stand in strings; the
//   Library's tags stay out. Where R (with jsonlite) and Python (with pandas)
//   are on this computer, the scripts are truly run: on the Library's own
//   file and on a CSV beside them, they load the same rows, the same count.
// Part 3 (F3). The project for MAXQDA, NVivo and ATLAS.ti (.qdpx): held
//   against the standard's own schema (scripts/refi-qda-project.xsd, the
//   REFI-QDA project schema 1.0 of 18 March 2019, MIT licence, with xmllint);
//   every selection holds exactly its passage, counted in Unicode characters;
//   text typed stays text; no tag of the Library.
// Part 4 (E). The Write-Up Kit: only what the project holds, never filled; the
//   README names each file, the Library's count and date, the day and the
//   citation; every file says how to cite PopuliVerse; the passages only with
//   the tick; the BibTeX without anything but the reference; the Word file
//   made with the site's own copy of docx, its text escaped.
// Part 5. The pages: each place of Get This, and each page, loads what it needs.
// Part 7. The full check of the live Workspace (7 December 2026): each mend
//         with a check that fails without it. The server's one (the reading
//         bar follows the search) is in server/test/full-check.test.js.
// Part 6. The Workspace's look: two errors the editor saw in Safari on
//         6 December 2026, each with a check that fails without its mend. A
//         passage marked in an abstract had the name of the round dot of a
//         kind and was drawn as that dot. The first line of a page in the
//         Notebook's list ran straight on over the editor.
//
// At the end it prints "All pass", or each failure, and exits with 1 on one.

"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { execFileSync, spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const G = require(path.join(ROOT, "data", "pv-get.js"));
const M = require(path.join(ROOT, "workspace", "excerpts-make.js"));
const failures = [];
const notes = [];
function same(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) {
    let i = 0;
    while (i < g.length && g[i] === w[i]) i++;
    const cut = (t) => (t.length > 600 ? "…" + t.slice(Math.max(0, i - 200), i + 300) + "…" : t);
    failures.push(`${name}\n    got  ${cut(g)}\n    want ${cut(w)}`);
  }
}
function ok(name, cond, extra) { if (!cond) failures.push(name + (extra ? "\n    " + extra : "")); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), "utf8"); }

// fflate: the site's own copy (workspace/vendor/fflate.js), as a browser loads it.
const zipCtx = {};
zipCtx.self = zipCtx;
vm.createContext(zipCtx);
vm.runInContext(read("workspace/vendor/fflate.js"), zipCtx);
const Z = zipCtx.fflate;

// A codebook as the server gives it (server/src/excerpts.js).
const NASTY = '=HYPERLINK("http://evil","x") </Code><script>alert(1)</script> ]]> "quoted" & \'q\' ${x} \\ end';
const book = {
  codes: [
    { id: "c1", name: "Sovereignty", definition: "Claims to take back control", colour: "plum", n: 3 },
    { id: "c2", name: "+" + NASTY.slice(0, 40), definition: "@" + NASTY, colour: "rose", n: 2 },
    { id: "c3", name: "Unused", definition: "", colour: "moss", n: 0 }
  ],
  excerpts: [
    { id: "e1", source: "work", ref: "SKWRU256", reference: "Aalberg, Toril, et al., eds. 2016. Populist Political Communication in Europe. Routledge.", short: "Aalberg et al. 2016", doi: "10.4324/9781315623016", year: "2016", passage: "The people against the elite.", page: "12", codes: ["c1"], created_at: "2026-12-05T10:00:00.000Z" },
    { id: "e2", source: "own", ref: "b-1", reference: "Mudde, Cas. (2004). The Populist Zeitgeist. Government and Opposition", short: "Mudde 2004", doi: "10.1111/j.1477-7053.2004.00135.x", year: "2004", passage: NASTY + "\nsecond line 😀 ok", page: "-541–543", codes: ["c1", "c2"], created_at: "2026-12-05T10:01:00.000Z" },
    { id: "e3", source: "work", ref: "SKWRU256", reference: "Aalberg, Toril, et al., eds. 2016. Populist Political Communication in Europe. Routledge.", short: "Aalberg et al. 2016", doi: "10.4324/9781315623016", year: "2016", passage: "Second passage, 😀😀 with signs from beyond the first plane.", page: "", codes: ["c1", "c2"], created_at: "2026-12-05T10:02:00.000Z" },
    { id: "e4", source: "own", ref: "b-2", reference: "No codes. (2020). A work", short: "Nobody 2020", doi: "", year: "2020", passage: "Uncoded passage.", page: "3", codes: [], created_at: "2026-12-05T10:03:00.000Z" }
  ]
};

// ------------------------------------------------------------ Part 1: the views

same("1. works in the order of their first passage", M.worksOf(book).map((w) => [w.key, w.excerpts.length]),
  [["work:SKWRU256", 2], ["own:b-1", 1], ["own:b-2", 1]]);
same("1. every passage of each code", M.byCode(book).map((g) => [g.code.id, g.excerpts.map((e) => e.id)]),
  [["c1", ["e1", "e2", "e3"]], ["c2", ["e2", "e3"]], ["c3", []]]);
const table = M.countTable(book);
same("1. the count table: codes by work", table.rows.map((r) => [r.work.ref, r.cells, r.passages]),
  [["SKWRU256", [2, 1, 0], 2], ["b-1", [1, 1, 0], 1], ["b-2", [0, 0, 0], 1]]);
same("1. the count table's totals", [table.totals, table.passages], [[3, 2, 0], 4]);
same("1. the count table as rows", M.countRows(book).head.slice(0, 5).concat(M.countRows(book).head.slice(-1)),
  ["work", "from", "id", "reference", "Sovereignty", "passages"]);
same("1. the codebook: passages and works of each code", M.codebookRows(book).rows.map((r) => [r[0], r[2], r[3], r[4]]),
  [["Sovereignty", "Plum", 3, 2], ["+" + NASTY.slice(0, 40), "Rose", 2, 2], ["Unused", "Moss", 0, 0]]);
same("1. the passages: their codes by name", M.excerptRows(book).rows.map((r) => r[5]), ["Sovereignty", "Sovereignty; +" + NASTY.slice(0, 40), "Sovereignty; +" + NASTY.slice(0, 40), ""]);

// ------------------------------------------------------------ Part 2: Get This

const LIB = JSON.parse(read("library/library-list.json"));
const TAG_FIELDS = ["approach", "topic", "region", "country", "method"];
const evil = "ZQXa\nZQXb = 1\r\nZQXc\u2028ZQXd\u0085ZQXe /* ZQXf ///\n* /// ZQXg */ coding: utf-7 ZQXh";
const base = {
  what: "A view " + evil, count: 2, unit: ["work", "works"], file: "library view",
  lines: ["Typed in the box: " + evil, "Filters: Topic: Foreign Policy"], cite: "How " + evil, day: "2026-12-05",
  library: ["SKWRU256", "bad id!", 'X"); system("rm', "AB12CD34"], head: ["id", "reference"], rows: [["SKWRU256", "=1+1"], ["AB12CD34", "a\nb"]]
};
const made = G.scripts(base);
function codeLines(text, comment) { return text.split("\n").filter((l) => l && !l.startsWith(comment)); }
for (const [lang, comment] of [["r", "#"], ["python", "#"], ["stata", "*"]]) {
  const code = codeLines(made[lang], comment).join("\n");
  ok(`2. ${lang}: nothing typed stands outside a comment`, !/ZQX|utf-7/.test(code), code);
  for (const l of made[lang].split("\n")) {
    if (l.startsWith(comment)) ok(`2. ${lang}: a comment is one line with no control sign`, !/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/.test(l), JSON.stringify(l));
  }
}
for (const l of made.stata.split("\n").filter((x) => x.startsWith("*"))) {
  ok("2. stata: a comment opens, closes or joins nothing", !/\/\*|\*\/|\/\/\//.test(l.slice(1)), l);
}
const pyHead = made.python.split("\n").slice(0, 2);
same("2. python: the first two lines are the site's own", pyHead, ["# PopuliVerse: Get This in R, Python or Stata", "# Made on 5 December 2026. The page showed 2 works."]);
ok("2. only checked ids stand in strings", made.r.includes('"SKWRU256", "AB12CD34"') && !made.r.includes("bad id") && !made.r.includes("system("), made.r);
ok("2. python lists the same ids", made.python.includes('"SKWRU256", "AB12CD34",') && !made.python.includes("system("));
same("2. the file names are plain", made.names, { r: "library-view-2026-12-05.R", python: "library-view-2026-12-05.py", stata: "library-view-2026-12-05.do", csv: "library-view-2026-12-05.csv" });
same("2. the units stand in a string as plain letters", G.scripts({ ...base, library: null, unit: ['a"', 'b"); x("'] }).r.split("\n").slice(-2)[0],
  'cat(nrow(rows), "b x. The page showed 2.\\n")');
same("2. a CSV cell never starts like a formula, and a line break stays in its cell", made.csv, 'id,reference\r\nSKWRU256,\'=1+1\r\nAB12CD34,"a\nb"\r\n');
for (const lang of ["r", "python"]) {
  const sel = made[lang].split("\n").find((l) => /"citation", "doi", "year", "container", "type"/.test(l));
  ok(`2. ${lang}: the Library's works only, no tag (F2)`, !!sel && !TAG_FIELDS.some((t) => made[lang].includes('"' + t + '"')), sel);
  // The file is read and the works kept in one statement: nothing in the
  // script holds the Library's file with its tags (Fable's check of 8b, M2).
  ok(`2. ${lang}: nothing in the script holds the Library's whole file (M2)`,
    !!sel && sel.includes(G.LIBRARY_FILE) === (lang === "r") && /^\s*works (<-|=) /.test(sel) && !/library_file/.test(made[lang]) &&
    codeLines(made[lang], "#").filter((l) => /fromJSON\(|json\.load\(/.test(l)).length === 1, sel);
}
// The count and the day stand in the script outside a comment: a whole number
// and a date, whatever a page gives (Fable's check of 8b, M4).
const odd = G.scripts({ ...base, library: null, count: '7"); system("ZQXcount', day: '2026-12-05"); system("ZQXday' });
for (const lang of ["r", "python", "stata"]) {
  ok(`2. ${lang}: a count or a day that is not one stands nowhere`, !/ZQX|system\(/.test(codeLines(odd[lang], lang === "stata" ? "*" : "#").join("\n")) && !/ZQX/.test(Object.values(odd.names).join(" ")), odd[lang]);
}
ok("2. stata reads the CSV beside it with the three commands", /^import delimited using "library-view-2026-12-05\.csv", clear varnames\(1\) encoding\("utf-8"\) bindquotes\(strict\)\ncount\ndisplay "The page showed 2 works\."\n$/m.test(made.stata));
same("2. stata: nothing but comments and the three commands", made.stata.split("\n").filter((l) => l && !l.startsWith("*")).map((l) => l.split(" ")[0]), ["import", "count", "display"]);
const whole = G.scripts({ ...base, library: "all" });
ok("2. the whole Library: no list of ids", !/ids <- c\(/.test(whole.r) && !/^ids = \[/m.test(whole.python));
const csvOnly = G.scripts({ ...base, library: null });
ok("2. elsewhere R and Python read the CSV beside them", csvOnly.r.includes('read.csv("library-view-2026-12-05.csv", encoding = "UTF-8", check.names = FALSE)') &&
  csvOnly.python.includes('pd.read_csv("library-view-2026-12-05.csv", encoding="utf-8")') && !csvOnly.r.includes("jsonlite"));
ok("2. every script names the day, the count and the citation", ["r", "python", "stata"].every((l) =>
  made[l].includes("Made on 5 December 2026. The page showed 2 works.") && made[l].includes("How to cite: How ")));

// Run them where R and Python are here.
function have(cmd, args) { const r = spawnSync(cmd, args, { encoding: "utf8" }); return r.status === 0; }
const R_OK = have("Rscript", ["-e", "library(jsonlite)"]);
const PY_OK = have("python3", ["-c", "import pandas"]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pv-get-"));
for (const f of ["back.csv"]) { try { fs.unlinkSync(path.join(tmp, f)); } catch (e) { /* none */ } }
// The reference as library.js itself writes it into the CSV of Get This: its
// own small function, run as it is (Fable's check of batch 8b, M3). The view
// is every work of the Library, each id listed, so that R, Python and the CSV
// beside the Stata script are held to the same words on all of them: 59
// references hold a narrow space that a levelled reference would lose.
const libJs = read("library/library.js");
const swSrc = (libJs.match(/\n  function scriptWords\(html\) \{[\s\S]*?\n  \}/) || [""])[0];
let scriptWords = null;
try { scriptWords = new Function(swSrc + "\nreturn scriptWords;")(); } catch (e) { scriptWords = null; }
ok("2. library.js writes the reference of Get This as the R and Python scripts make it (M3)",
  !!scriptWords && /\[String\(w\.e\.id\), scriptWords\(w\.e\.citation\),/.test(libJs));
function plainRef(html) { return scriptWords ? scriptWords(html) : M.plain(html); }
const view = LIB.entries;
const viewSpec = {
  what: "A view of the PopuliVerse Library.", count: view.length, unit: ["work", "works"], file: "populiverse-library", day: "2026-12-05",
  lines: ["Typed in the box: Europe"], cite: "Rzazade 2026–.",
  library: view.map((e) => e.id),
  head: ["id", "reference", "doi", "year", "journal", "type"],
  rows: view.map((e) => [e.id, plainRef(e.citation), e.doi || "", e.year || "", e.container || "", String(e.type).replace(/^type:/, "")])
};
const vs = G.scripts(viewSpec);
const libFile = path.join(ROOT, "library", "library-list.json");
function lastLine(out) { return out.trim().split("\n").pop(); }
// R runs in a UTF-8 locale, as it does on a Mac.
// A script that stops with an error is a failure, with its last words.
function run(cmd, args, cwd, env) {
  try {
    return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env });
  } catch (e) {
    failures.push(`2. the ${cmd === "Rscript" ? "R" : "Python"} script stopped with an error\n    ${String(e.stderr || e.message).trim().split("\n").slice(-3).join("\n    ")}`);
    return "";
  }
}
function runR(script, cwd, extra) {
  fs.writeFileSync(path.join(cwd, "s.R"), script + (extra || ""));
  return run("Rscript", ["s.R"], cwd, { ...process.env, LANG: "C.UTF-8", LC_ALL: "C.UTF-8" });
}
function runPy(script, cwd, extra) {
  fs.writeFileSync(path.join(cwd, "s.py"), script + (extra || ""));
  return run("python3", ["-I", "s.py"], cwd, process.env);
}
function readBack(file) {
  // The CSV R or Python wrote back: one row of cells for each line.
  const text = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; } else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; } else if (c !== "\r") cell += c;
  }
  return rows;
}
if (R_OK) {
  const local = vs.r.replace(G.LIBRARY_FILE, libFile);
  const out = runR(local, tmp, '\nwrite.csv(works, "back.csv", row.names = FALSE, na = "", fileEncoding = "UTF-8")\n');
  same("2. R on the Library's file: the count on the page", lastLine(out), `${view.length} works. The page showed ${view.length.toLocaleString("en-US")}.`);
  same("2. R on the Library's file: the same rows", out ? readBack(path.join(tmp, "back.csv")).slice(1).map((r) => r.map(String)) : null, viewSpec.rows.map((r) => r.map(String)));
  fs.writeFileSync(path.join(tmp, csvOnly.names.csv), csvOnly.csv);
  same("2. R on the CSV beside it: the count on the page", lastLine(runR(csvOnly.r, tmp)), "2 rows. The page showed 2.".replace("rows", "works"));
} else notes.push("R with jsonlite is not on this computer: the R scripts were checked, not run.");
if (PY_OK) {
  const local = vs.python.replace(G.LIBRARY_FILE, "file://" + libFile);
  const out = runPy(local, tmp, '\nworks.to_csv("back.csv", index=False)\n');
  same("2. Python on the Library's file: the count on the page", lastLine(out), `${view.length} works. The page showed ${view.length.toLocaleString("en-US")}.`);
  same("2. Python on the Library's file: the same rows", out ? readBack(path.join(tmp, "back.csv")).slice(1).map((r) => r.map(String)) : null, viewSpec.rows.map((r) => r.map(String)));
  fs.writeFileSync(path.join(tmp, csvOnly.names.csv), csvOnly.csv);
  same("2. Python on the CSV beside it: the count on the page", lastLine(runPy(csvOnly.python, tmp)), "2 works. The page showed 2.");
} else notes.push("Python with pandas is not on this computer: the Python scripts were checked, not run.");
// The count table of the excerpts, beside its scripts: the same rows, a
// passage's line break and a formula guard kept.
const ct = M.countRows(book);
const cts = G.scripts({ what: "Count table", count: ct.rows.length, unit: ["work", "works"], file: "excerpts-count-table", day: "2026-12-05", cite: "c", head: ct.head, rows: ct.rows });
fs.writeFileSync(path.join(tmp, cts.names.csv), cts.csv);
if (R_OK) same("2. R reads the count table: the count on the page", lastLine(runR(cts.r, tmp)), "3 works. The page showed 3.");
if (PY_OK) {
  same("2. Python reads the count table: the count on the page", lastLine(runPy(cts.python, tmp)), "3 works. The page showed 3.");
  const x = G.scripts({ what: "p", count: 4, unit: ["passage", "passages"], file: "passages", day: "2026-12-05", head: M.excerptRows(book).head, rows: M.excerptRows(book).rows });
  fs.writeFileSync(path.join(tmp, x.names.csv), x.csv);
  const got = runPy(x.python, tmp, '\nimport json\nprint(json.dumps(rows["passage"][1], ensure_ascii=False))\nprint(json.dumps(rows["page"][1], ensure_ascii=False))\n').trim().split("\n");
  // The cell that starts like a formula, and the page that starts with a
  // dash, come back with the one mark that keeps a spreadsheet from reading
  // them as a formula, and otherwise whole.
  same("2. a passage comes back whole, line break and all", got.slice(-3),
    ["4 passages. The page showed 4.", JSON.stringify("'" + NASTY + "\nsecond line 😀 ok"), JSON.stringify("'-541–543")]);
}

// ------------------------------------------------------------ Part 3: .qdpx

let n = 0;
const guid = () => "00000000-0000-4000-8000-" + String(++n).padStart(12, "0");
const q = M.qdpx(book, { title: "Project " + NASTY, user: "Reader <x>", day: "2026-12-05", at: "2026-12-05T11:00:00.000Z",
  abstracts: { SKWRU256: "An <i>abstract</i> &amp; more." }, guid });
same("3. one source for each work, a selection for each coded passage", [q.sources, q.selections], [3, 3]);
same("3. the files: the project and one text for each work", Object.keys(q.files).map((k) => k.replace(/[0-9a-f-]{36}/, "G")).sort(),
  ["project.qde", "sources/G.txt", "sources/G.txt", "sources/G.txt"]);
const aalberg = Object.keys(q.files).find((k) => q.files[k].startsWith("Aalberg"));
const qde = q.files["project.qde"];
const xsd = path.join(ROOT, "scripts", "refi-qda-project.xsd");
const qdir = fs.mkdtempSync(path.join(os.tmpdir(), "pv-qdpx-"));
fs.writeFileSync(path.join(qdir, "project.qde"), qde);
const lint = spawnSync("xmllint", ["--noout", "--schema", xsd, path.join(qdir, "project.qde")], { encoding: "utf8" });
if (lint.error) notes.push("xmllint is not on this computer: the .qdpx was not held against the schema.");
else ok("3. the project is valid against the REFI-QDA schema", lint.status === 0, lint.stderr);
// An empty codebook and a codebook with no passages are valid too.
for (const [name, b] of [["no code", { codes: [], excerpts: book.excerpts.map((e) => ({ ...e, codes: [] })) }], ["no passage", { codes: book.codes, excerpts: [] }]]) {
  fs.writeFileSync(path.join(qdir, "p2.qde"), M.qdpx(b, { title: "x", day: "2026-12-05", guid }).files["project.qde"]);
  const l2 = spawnSync("xmllint", ["--noout", "--schema", xsd, path.join(qdir, "p2.qde")], { encoding: "utf8" });
  if (!l2.error) ok("3. valid with " + name, l2.status === 0, l2.stderr);
}
// Each selection holds exactly its passage, counted in Unicode characters.
const sel = [...qde.matchAll(/<TextSource guid="[^"]+" name="([^"]+)" plainTextPath="internal:\/\/([^"]+)"[\s\S]*?<\/TextSource>/g)];
let checked = 0;
for (const s of sel) {
  const text = Array.from(q.files["sources/" + s[2]]);
  for (const p of s[0].matchAll(/startPosition="(\d+)" endPosition="(\d+)"/g)) {
    const piece = text.slice(Number(p[1]), Number(p[2])).join("");
    ok("3. a selection holds exactly one passage", book.excerpts.some((e) => e.passage === piece), JSON.stringify(piece));
    checked++;
  }
}
same("3. every selection checked", checked, 3);
ok("3. the abstract stands in the work's text, as plain words", q.files[aalberg].includes("\nAbstract\nAn abstract & more.\n") && !Object.keys(q.files).some((k) => k !== aalberg && q.files[k].includes("Abstract")));
ok("3. text typed stays text in the XML", !qde.includes("<script>") && qde.includes("&lt;/Code&gt;&lt;script&gt;") && !/name="[^"]*<[^"]*"/.test(qde));
ok("3. the colours of the codes", qde.includes('name="Sovereignty" isCodable="true" color="#5E1A37"'));
ok("3. no tag of the Library", !/topic:|region:|approach:|method:|country:/.test(JSON.stringify(q.files)));
const zipped = Z.unzipSync(Z.zipSync(Object.fromEntries(Object.entries(q.files).map(([k, v]) => [k, Z.strToU8(v)]))));
same("3. the .qdpx zip: project.qde and the sources folder only", Object.keys(zipped).every((k) => k === "project.qde" || /^sources\/[0-9a-f-]{36}\.txt$/.test(k)), true);

// ------------------------------------------------------------ Part 4: the kit

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const full = {
  day: "2026-12-05",
  project: { title: "Populist foreign policy", question: "How do populists " + NASTY },
  library: { count: 8032, updated: "2026-10-05T21:49:32Z" },
  methods: "We searched the PopuliVerse Library (Rzazade 2026–) on 3 December 2026.",
  figure: { png: PNG, svg: "<svg/>", width: 1200, height: 900, title: "Flow of Records" },
  compares: { ta: { works: 40, same: 36, share: 0.9, kappa: 0.79, alpha: 0.78, differ: 4 }, ft: null },
  searches: [{ n: 1, kind: "library", day: "2026-12-03", words: "populis* AND " + NASTY, filters: "Topic: Foreign Policy", address: "https://populiverse.com/library/?search=x", lib_count: 8032, lib_updated: "2026-10-05T21:49:32Z", found: 40, added: 40 }],
  criteria: "Peer reviewed.\n" + NASTY,
  reasons: [["Not about foreign policy", 3], ["=Wrong period", 1]],
  included: [{ id: "SKWRU256", reference: "Aalberg 2016. Populist Political Communication.", doi: "10.4324/9781315623016", year: 2016, journal: "", type: "book",
    bibtex: "@book{aalberg_2016,\n  title = {Populist {Political} Communication},\n  keywords = {topic:media, region:europe},\n  year = {2016},\n  abstract = {SECRET {nested} abstract},\n  note = {SECRET-NOTE}\n}" }],
  decisions: [{ id: "SKWRU256", reference: "Aalberg 2016", year: 2016, search: 1, ta: "include", ft: "include", reason: "" }, { id: "W2", reference: "@Other", year: 2019, search: 1, ta: "exclude", ft: "", reason: "" }],
  book,
  log: { entries: [{}], rows: [["3 December 2026, 10:00 UTC", "The screening was started."]] }
};
const blocks = M.kitBlocks(full);
same("4. every part the project holds, in order", blocks.filter((b) => b.heading).map((b) => b.heading),
  ["Methods", "Review Flow Figure", "Agreement of the Two Screeners", "The Searches, as Typed", "The Criteria", "Reasons for Exclusion", "Included Works (1)", "Codebook", "Research Log", "How to Cite"]);
const bare = M.kitBlocks({ day: "2026-12-05", project: { title: "Empty", question: "" }, library: {} });
same("4. a part the project does not have is left out, never filled", bare.filter((b) => b.heading).map((b) => b.heading), ["How to Cite"]);
const codesOnly = M.kitBlocks({ day: "2026-12-05", project: { title: "Codes", question: "" }, library: {}, book });
same("4. a project with codes only", codesOnly.filter((b) => b.heading).map((b) => b.heading), ["Codebook", "How to Cite"]);
const files = M.kitFiles(full);
same("4. the files of the kit, the Word file and the figure made by the page", Object.keys(files).sort(),
  ["README.txt", "codebook.csv", "decisions.csv", "included-works.bib", "included-works.csv", "search-strings.txt"]);
const readme = files["README.txt"];
for (const f of ["writeup-kit.docx", "review-flow-figure.png", "review-flow-figure.svg", "included-works.csv", "included-works.bib", "decisions.csv", "codebook.csv", "search-strings.txt"]) {
  ok("4. the README names " + f, readme.includes(f + "  "));
}
ok("4. the README gives the Library's count and date, the day and the citation",
  readme.includes("The PopuliVerse Library held 8,032 works, updated 5 October 2026.") && readme.includes("Made with the PopuliVerse Workspace on 5 December 2026.") &&
  readme.includes("How to cite PopuliVerse: Rzazade, Khayyam, ed. 2026–. PopuliVerse Library. https://populiverse.com/library/. Accessed 5 December 2026."));
ok("4. the README says how to deposit, in three lines", /1\. Sign in at https:\/\/zenodo\.org[^\n]*\n2\. [^\n]*own name[^\n]*\n3\. [^\n]*DOI/.test(readme));
// Its two headings announce something, so every word has its capital (the
// editor's rule for headings; Fable's check of 8b, M5).
ok("4. the README's headings are written as headings", readme.includes("\nThe Files\n") && readme.includes("\nTo Deposit It\n"));
// On a phone the count table stands as cards, one for each work, as the
// other tables of the Workspace do: as a table it made the page wider than
// the screen from three codes on (Fable's check of 8b, M7; seen in Chrome).
const scss = read("edition.scss");
const phone = (scss.match(/\/\/ On a phone the count table stands[\s\S]*?\n@include media-breakpoint-down\(md\) \{[\s\S]*?\n\}\n/) || [""])[0];
ok("4. the count table is cards on a phone, with the code's name beside each count",
  /\.pv-ex-count thead \{\s*display: none;/.test(phone) && /\.pv-ex-count td::before \{\s*content: attr\(data-label\);/.test(phone) &&
  /\.pv-ex-count td:empty \{\s*display: none;/.test(phone) && /"data-label": t\.codes\[i\]\.name/.test(read("workspace/excerpts.js")));
// The kit loads the Library's large text file only where the screening has
// included works, which alone need its BibTeX (M5).
const kitJs = read("workspace/kit.js");
ok("4. the kit loads the Library's texts only for included works",
  /included\.length \? libraryText\(\) : Promise\.resolve\(\{\}\)/.test(kitJs) && (kitJs.match(/libraryText\(\)/g) || []).length === 2);
for (const [name, text] of Object.entries(files)) ok("4. every file says how to cite PopuliVerse: " + name, text.includes("How to cite PopuliVerse: Rzazade"));
ok("4. the passages stay out without the tick", !("excerpts.csv" in files) && !JSON.stringify(files).includes("The people against the elite"));
const ticked = M.kitFiles({ ...full, withExcerpts: true });
ok("4. one tick adds them, with a line on rights", "excerpts.csv" in ticked && ticked["README.txt"].includes("Deposit them only where you have the right to."));
ok("4. a CSV cell never starts like a formula", files["decisions.csv"].includes(",'@Other,") && !/(^|,)=Wrong/m.test(M.csv(["r"], [["=Wrong period"]])) && files["codebook.csv"].includes('"\'+=HYPERLINK'));
const bib = files["included-works.bib"];
ok("4. the BibTeX holds the reference only: no keywords, abstract or note", bib.includes("title = {Populist {Political} Communication},") && bib.includes("year = {2016}\n}") && !/keywords|SECRET|topic:|region:/.test(bib), bib);
ok("4. no tag of the Library in any file", !/topic:|region:|approach:|method:/.test(JSON.stringify(files).replace(/Topic: Foreign Policy/g, "")));
ok("4. the searches as typed", files["search-strings.txt"].includes("Typed in the box: populis* AND " + NASTY) && files["search-strings.txt"].includes("8,032 works, updated 5 October 2026"));
// What was typed stands alone on its line, to the line's end (M8): joined to
// the filters and the count in one line, nobody could say where it ended.
ok("4. a search as typed stands on a line of its own", files["search-strings.txt"].split("\n").includes("Typed in the box: populis* AND " + NASTY));

// The Word file, made with the site's own copy of docx, as the page makes it.
const ctx = vm.createContext({ console, Uint8Array, ArrayBuffer, DataView, TextEncoder, TextDecoder, Blob, Buffer, setTimeout, clearTimeout, Promise, Date, Math, JSON, atob, btoa, URL });
vm.runInContext(read("workspace/vendor/docx.js") + "\n;this.docx = docx;", ctx);
const wordJob = ctx.docx.Packer.toBuffer(M.wordDocument(ctx.docx, { title: "Write-Up Kit: " + full.project.title, blocks, foot: "Made with the Write-Up Kit." }))
  .then((buf) => {
    const z = Z.unzipSync(new Uint8Array(buf));
    const xml = Buffer.from(z["word/document.xml"]).toString("utf8");
    ok("4. the Word file holds its parts", ["Methods", "Review Flow Figure", "Codebook", "Research Log", "How to Cite", "Cohen&apos;s kappa 0.79", "Not about foreign policy"]
      .every((t) => xml.includes(t) || xml.includes(t.replace("&apos;", "'"))), xml.slice(0, 400));
    ok("4. the Word file keeps typed text as text", !xml.includes("<script>") && xml.includes("&lt;/Code&gt;&lt;script&gt;"));
    ok("4. the figure is in the Word file", Object.keys(z).some((k) => /^word\/media\/.+\.png$/.test(k)));
  })
  .catch((e) => failures.push("4. the Word file could not be made: " + e.message));

// ------------------------------------------------------------ Part 5: the pages

const pages = {
  "data/who-counts.js": /PV\.getThis\(ui\.tools, getSpec\)/,
  "data/in-power.js": /PV\.getThis\(ui\.tools, getSpec\); PV\.getThis\(ui\.countTools, getSpec\)/,
  "data/events.js": /PV\.getThis\(ui\.tools, getSpec\)/,
  "data/monitor-pages.js": /getSpec\(TITLE \+ ", the list as the page shows it\.", \["actor"/,
  "library/library.js": /window\.PVGet\.button\(/,
  "workspace/workspace.js": /window\.PVGet\.button\(shelfSpec/,
  "workspace/screen.js": /window\.PVGet\.button\(/,
  "workspace/excerpts.js": /window\.PVGet\.button\(/
};
for (const [file, re] of Object.entries(pages)) ok("5. Get This stands in " + file, re.test(read(file)));
// The function itself, run on a small list: the column goes.
const mp = read("data/monitor-pages.js");
const getRowsSrc = (mp.match(/\n    function getRows\(\) \{[\s\S]*?\n    \}/) || [""])[0];
let dropped = null;
try { dropped = new Function("listRows", getRowsSrc + "\nreturn getRows();")(() => [["country", "library_works", "page"], ["Italy", 120, "p"]]); } catch (e) { dropped = null; }
same("5. Countries in Monitor: the count of the Library's tagged works stays out (F2)", dropped, [["country", "page"], ["Italy", "p"]]);
ok("5. Countries in Monitor: Get This takes those rows", /"populiverse-countries-in-monitor", getRows\(\)/.test(mp));
for (const q of ["data/who-counts.qmd", "data/in-power.qmd", "data/events.qmd"]) ok("5. " + q + " loads pv-get.js", /- pv-get\.js/.test(read(q)) && read(q).includes('<script src="pv-get.js" defer></script>'));
ok("5. the Library loads pv-get.js", read("library/index.qmd").includes('<script src="../data/pv-get.js" defer></script>'));
ok("5. the actor and country pages load pv-get.js", read("scripts/make_pages.py").includes("'<script src=\"../data/pv-get.js\" defer></script>'"));
ok("5. the shelf loads pv-get.js", read("workspace/shelf.qmd").includes('<script src="../data/pv-get.js" defer></script>'));
for (const q of ["workspace/tools.qmd", "workspace/projects.qmd"]) {
  ok("5. " + q + " loads the new tools", ["excerpts-make.js", "excerpts.js", "kit.js", "../data/pv-get.js"].every((f) => read(q).includes(`<script src="${f}" defer></script>`)) && /- vendor\/fflate\.js/.test(read(q)));
}
ok("5. the guide has a page for each new tool", ["guide-excerpts.qmd", "guide-kit.qmd", "guide-get.qmd"].every((f) => read("workspace/guide.qmd").includes(`(${f})`)));
const privacy = read("legal/privacy.qmd");
const lines = privacy.split("\n").filter((l) => /^\*\*(Excerpts|The Write-Up Kit)/.test(l));
ok("5. the Privacy page has its sentences, with no colon, semicolon or dash", lines.length === 2 && lines.every((l) => !/[:;–—]| - /.test(l.replace(/^\*\*[^*]+\*\*/, ""))), lines.join("\n"));

// ------------------------------------------------------------ Part 6: the look
// (the mends of 6 December 2026; seen in Safari by the editor, held in Chrome
// with Safari's own rule for buttons put in)
{
  const css = read("edition.scss");
  const wsJs = read("workspace/workspace.js");
  // every plain rule, ".name { ... }", with its body
  const plain = {};
  css.replace(/(?:^|\n)\.([\w-]+) \{\n([^{}]*)\}/g, (m, name, body) => { (plain[name] = plain[name] || []).push(body); return m; });
  // (a) A marked passage has a name of its own. "pv-ws-mark" is the dot of a
  // kind: nine pixels wide and round, which is what a passage became.
  ok("6. a marked passage is drawn under its own name, as a mark that is pressed like a button",
    /h\("mark", \{ class: "pv-ws-marked", role: "button", tabindex: "0", title: "Unmark this passage", text: r\.text,/.test(wsJs) &&
    !/class: "pv-ws-mark",[^\n]*text:/.test(wsJs));
  ok("6. the passage's style gives it no size and no round corner, and the dot's name has one rule only",
    (plain["pv-ws-marked"] || []).length === 1 && /background: \$pv-marked;/.test(plain["pv-ws-marked"][0]) &&
    !/(^|\n)\s*(width|height|border-radius|display):/.test(plain["pv-ws-marked"][0]) &&
    (plain["pv-ws-mark"] || []).length === 1 && /border-radius: 50%;/.test(plain["pv-ws-mark"][0]));
  ok("6. Enter and the space bar unmark a passage, and a click that ends a selection does not",
    /e\.key === "Enter" \|\| e\.key === " "/.test(wsJs) && /if \(sel && !sel\.isCollapsed\) return;\n\s*unmark\(\);/.test(wsJs));
  ok("6. what is marked already is not marked again", /if \(from >= r\.at && from < r\.end\) from = r\.end;\n\s*if \(to > r\.at && to <= r\.end\) to = r\.at;/.test(wsJs));
  // (b) A dot or a key (a small fixed size with a round or cut corner) keeps
  // its name to itself: no second plain rule under the same name. This is the
  // error of (a) as a rule. One name is known and waits for the editor's
  // word: "pv-ws-key" is both the key of the desk's charts and the key of the
  // dots in Write.
  const small = (body) => {
    const w = (body.match(/(?:^|\n)\s*width: ([\d.]+)(rem|px);/) || []), hgt = (body.match(/(?:^|\n)\s*height: ([\d.]+)(rem|px);/) || []);
    const px = (m) => (m.length ? Number(m[1]) * (m[2] === "rem" ? 16 : 1) : Infinity);
    return px(w) <= 16 && px(hgt) <= 16 && /border-radius:/.test(body);
  };
  const shared = Object.keys(plain).filter((n) => plain[n].length > 1 && plain[n].some(small)).sort();
  ok("6. no dot shares its name with something else", shared.join(" ") === "pv-ws-key", shared.join(" "));
  // (c) A page in the Notebook's list is a button, and Safari sets a button's
  // lines to their own width unless the page says otherwise.
  ok("6. the lines of a page in the Notebook's list are as wide as the button, in Safari too",
    (plain["pv-ws-item"] || []).some((b) => /flex-direction: column;\n\s*align-items: stretch;/.test(b)) &&
    (plain["pv-ws-item-s"] || []).some((b) => /min-width: 0;/.test(b) && /text-overflow: ellipsis;/.test(b)));
  // every other button the scripts lay out as a column says how its lines stand
  const onButtons = new Set();
  for (const f of fs.readdirSync(path.join(ROOT, "workspace")).filter((f) => /\.js$/.test(f))) {
    read("workspace/" + f).replace(/h\("button",\s*\{[^}]{0,400}?class:\s*"([^"]+)"/g, (m, c) => { c.split(/\s+/).forEach((x) => onButtons.add(x)); return m; });
  }
  const silent = [...onButtons].filter((c) => (plain[c] || []).some((b) => /flex-direction: column;/.test(b)) && !(plain[c] || []).some((b) => /align-items:/.test(b)));
  ok("6. no button laid out as a column leaves the width of its lines to the browser", silent.length === 0, silent.join(" "));
}

// ------------------------------------------------- Part 7: the full check
// (the live Workspace, checked as a reader would on 7 December 2026)
{
  const css = read("edition.scss");
  const wsJs = read("workspace/workspace.js");
  const toolsJs = read("workspace/tools.js");
  const screenJs = read("workspace/screen.js");
  const exJs = read("workspace/excerpts.js");
  const bringJs = read("workspace/bring.js");
  const writeJs = read("workspace/write.js");
  const keepJs = read("keep.js");
  const colour = (name) => ((css.match(new RegExp("^\\$" + name + ":\\s*(#[0-9A-Fa-f]{6});", "m")) || [])[1] || "").toUpperCase();
  // (a) The two colours of the keys, the reading bar, the cites, the errors
  // and the buttons that delete were made white with the covers on 3 December.
  ok("7. the Monitor's and the Commentary's colours are not white, and the covers have colours of their own",
    !["", "#FFFFFF"].includes(colour("pv-monitor")) && !["", "#FFFFFF"].includes(colour("pv-commentary")) &&
    /\.pv-cover-monitor \{\n\s*background: \$pv-cover-monitor;/.test(css) && /\.pv-cover-commentary \{\n\s*background: \$pv-cover-commentary;/.test(css),
    colour("pv-monitor") + " " + colour("pv-commentary"));
  // (b) A project's panel opens every tool of its screening.
  ok("7. a project opens the Review Flow Figure and the Research Log",
    /\?tool=flow&p=" \+ encodeURIComponent\(projectId\)/.test(toolsJs) && /\?tool=log&p=" \+ encodeURIComponent\(projectId\)/.test(toolsJs));
  ok("7. a tool opened from a project finds the project's screening, or says it has none",
    /if \(state\.p\) \{\n\s*var hit = \(r\.data\.own \|\| \[\]\)\.filter\(function \(s\) \{ return s\.project_id === state\.p; \}\)\[0\];/.test(screenJs) &&
    screenJs.includes("This project has no screening yet. A screening starts in Screen."));
  // (c) The Research Log keeps the reader's place when a note is added.
  const addNote = (screenJs.match(/\/notes", \{ method: "POST"[\s\S]{0,900}?\}, "Add the Note"\)/) || [""])[0];
  ok("7. adding a note to the Research Log draws the log again in place, with no reload",
    addNote && !/location\.reload\(\);\n\s*\}\);\n\s*\} \}, "Add the Note"/.test(addNote) && /window\.scrollTo\(0, y\)/.test(addNote));
  ok("7. 'Pick a reason to exclude first' stands beside the box too",
    /id: "pv-scr-reason-said", role: "status"/.test(screenJs) && /near\.textContent = said\.textContent/.test(screenJs));
  ok("7. a methods paragraph mid-screening says how many are decided so far", /decided so far, /.test(screenJs));
  // (d) Excerpts asks on the page, never in a box of the browser.
  ok("7. Excerpts asks no question with window.confirm", !/\bconfirm\(/.test(exJs) && (exJs.match(/askHere\(/g) || []).length >= 5);
  // (e) Bring Your Own Library marks what is saved already.
  ok("7. Bring asks which works of the In the Library view are on the shelf", /\/api\/keep\/mine/.test(bringJs) && /"On your shelf/.test(bringJs));
  // (f) The @ of Write puts an author's own works first.
  ok("7. the @ ranks an author's name that begins with the letters first",
    /by: fold\(w\[1\]\)/.test(writeJs) && /w\.by\.indexOf\(find\) === 0 \? 0/.test(writeJs) && /ranked\.sort\(/.test(writeJs));
  // (g) The shelf: a chart saved without an address still opens; the BibTeX
  // button says what it did under the row; the guest's lines follow.
  ok("7. a chart saved without an address opens its Data page", /function chartAddress\(ref\)/.test(wsJs) && /t\.kind === "chart" \? chartAddress\(t\.ref\)/.test(wsJs));
  ok("7. a chart saved from now on keeps its address", /data-keep-url"\) \|\| \(t\.kind === "chart" \? location\.href\.split\("#"\)\[0\]/.test(keepJs));
  ok("7. what the BibTeX button says stands on a line of its own", /bibtexButton\(bibSaid\)/.test(wsJs) && /\.pv-ws-shelf-said \{/.test(css));
  ok("7. the guest's line at the top follows the Notebook's count", /class: "pv-ws-guest-n"/.test(wsJs) && /querySelector\("\.pv-ws-guest-n"\)/.test(wsJs));
  ok("7. a note on a work names the work once, and its page by the short name",
    /function noteWhere\(n\)/.test(wsJs) && /"Note on " \+ \(n\.kind === "work" && n\.extra \? n\.extra/.test(wsJs));
  // (h) The case tools say where the datasets end: under the place in the
  // table, and in the Case File by the country's first and last year (the
  // Fable check of 7 December 2026; what the pages do is tried in the browser
  // test of that round, claude/before-push-round-browser-test.py).
  ok("7. the case tools say where the datasets end", /"The datasets reach "/.test(toolsJs) && /"The first year the datasets cover " \+ land/.test(toolsJs) && !/the last year the datasets cover"/.test(toolsJs));
  // (i) No dot before what follows an open box in a Monitor item's row.
  ok("7. an open box in an item's row takes the dot from what follows", /\.pv-item-tags > details\[open\] \+ details::before,/.test(css));
}

wordJob.then(() => {
  for (const n of notes) console.log("Note: " + n);
  if (failures.length) {
    console.log(failures.length + " failure(s):\n");
    for (const f of failures) console.log("- " + f + "\n");
    process.exit(1);
  }
  console.log("All pass");
});
