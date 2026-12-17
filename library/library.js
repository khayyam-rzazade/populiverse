/* PopuliVerse Library: the page that lists the works.
 *
 * It reads the light list of works (written by the nightly sync), then draws the
 * search box, the filters with their counts and the list of works. The abstracts
 * and the BibTeX entries are a second, much larger file, fetched only when a
 * visitor first searches, opens an abstract or asks for BibTeX. It uses no
 * outside library and loads nothing from any other server.
 *
 * What a visitor can do:
 *   - search in titles, authors, journals, abstracts and tags, with AND, OR,
 *     NOT, brackets, phrases and fields (search.js reads the string);
 *   - narrow by the name and the surname of an author or an editor;
 *   - filter by approach, topic, region, country, method, type, year, journal
 *     and open access (inside one group the choices add up; across groups a
 *     work must fit all of them);
 *   - copy the BibTeX of one work, or download the works shown as BibTeX or CSV;
 *   - copy a link that reopens the page with the same search and filters;
 *   - give the address of their own library's link resolver once, and find
 *     each work there (Find It at My Library, ../workspace/findit.js);
 *   - read, under the box, what the words typed also find or miss, and
 *     rewrite the search with one press (The Box Asks, ask.js).
 *
 * The filters live in the page address, for example
 *   library/?approach=ideational&topic=foreign-policy,government&from=2015
 */
(function () {
  "use strict";

  var root = document.getElementById("library-app");
  if (!root) return;

  // The data comes in two steps, so that the list shows quickly:
  //   SOURCE  the list itself (titles, authors, journals, tags, citations)
  //   TEXT    the abstracts and the BibTeX entries, fetched only when first needed
  //   FULL    the one complete file: the way back if the light list cannot be loaded
  // scripts/split_library.py makes SOURCE and TEXT from FULL every night.
  var SOURCE = root.getAttribute("data-source") || "library.json";
  var TEXT = root.getAttribute("data-text") || "";
  var FULL = root.getAttribute("data-full") || "";
  var textState = "none";           // "none": one file held everything. When there is a TEXT file:
                                    // "idle" (not asked for yet), then "loading", "ready" or "failed".
  var textWaiters = [];             // what to do as soon as the abstracts and BibTeX are here
  var byId = {};                    // id of a work -> the work
  var ZOTERO = root.getAttribute("data-zotero") || "";
  var PAGE_SIZE = 50;               // works drawn at first; "Show more" adds as many again

  // The filter groups that come from taxonomy.yml, in the order shown.
  //   open: unfolded when the page opens;  all: show every tag, even with no work yet
  var GROUPS = [
    { key: "approach", open: true,  all: true  },
    { key: "topic",    open: true,  all: true  },
    { key: "region",   open: true,  all: true  },
    { key: "country",  open: false, all: false },
    { key: "method",   open: false, all: true  },
    { key: "type",     open: false, all: true  }
  ];
  var TAG_KEYS = ["approach", "topic", "region", "country", "method", "type"];
  var SHORT = { approach: "Approach", topic: "Topic", region: "Region", country: "Country", method: "Method" };
  var SORTS = [
    ["author", "Author, A to Z"],
    ["newest", "Newest first"],
    ["oldest", "Oldest first"],
    ["added",  "Recently added"]
  ];

  var meta = {};                    // the Library's own count and date of its last update
  var taxonomy = {};                // from library.json
  var label = {};                   // tag -> name shown
  var works = [];                   // the works, prepared for searching
  var state = { q: "", typed: "", name: "", surname: "", nameTerm: null, surnameTerm: null,
                sort: "author", from: null, to: null, oa: false, sel: {}, asked: false };
  // state.q is the search the list shows; state.typed is what the box holds,
  // which differs only while it holds a string that cannot be read (batch 8, A1).
  // state.asked: the search was typed into the box or written by a press of
  // The Box Asks. Only then does the box ask: a search that comes in a link
  // (the site's own, or one a reader shared) is the choice of whoever made it.
  var shown = PAGE_SIZE;
  var ui = {};                      // the parts of the page that get updated

  // ---------------------------------------------------------------- helpers

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "text") node.textContent = v;
        else if (k === "class") node.className = v;
        else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? "" : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  // Lower case, accents removed: "Taş" is found by typing "tas".
  function fold(s) {
    return String(s === null || s === undefined ? "" : s)
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\u0131/g, "i").replace(/\u00df/g, "ss").replace(/\u00f8/g, "o").replace(/\u0142/g, "l");
  }

  // Runs of blanks become one blank, and letters and digits only. Both are for
  // the Name and the Surname boxes, so that "de  Vreese" and "De Vreese" are one
  // and the same, and a dot or a hyphen inside a name does not stand in the way.
  function spacedOut(s) { return s.replace(/\s+/g, " ").trim(); }

  function tightened(s) { return s.replace(/[^0-9a-z]+/g, ""); }

  // The first word of a name: "Jean-Marie" and "J.-M." both begin at "jean" and "j".
  function firstWord(s) {
    var parts = s.split(/[^0-9a-z]+/);
    for (var i = 0; i < parts.length; i++) if (parts[i]) return parts[i];
    return "";
  }

  function idOf(tag) { return tag.slice(tag.indexOf(":") + 1); }

  function nameOf(tag) { return label[tag] || idOf(tag); }

  // A number of works is written with its comma, 8,032 (batch 8b, Part H).
  function plural(n, one, many) { return thousands(n) + " " + (n === 1 ? one : many); }

  // The folding of what the search box looks in: fold() with the look-alike
  // marks levelled (search.js, M13), so that a mark typed one way finds it
  // written another. fold() alone stays for everything else on the page.
  function searchFold(s) { return window.PVSearch ? window.PVSearch.fold(s) : fold(s); }

  // ---------------------------------------------------------------- the data

  function prepare(data) {
    meta = data.meta || {};
    taxonomy = data.taxonomy || {};
    Object.keys(taxonomy).forEach(function (k) {
      (taxonomy[k].tags || []).forEach(function (t) { label[t.tag] = t.label; });
    });
    works = (data.entries || []).map(function (e, i) {
      var who = (e.authors || []).concat(e.editors || []);
      var people = who.map(function (p) {
        return [p.given, p.family].filter(Boolean).join(" ");
      });
      var tags = [].concat(e.approach || [], e.topic || [], e.region || [], e.country || [], e.method || []);
      var journal = (e.type === "type:article" || e.type === "type:book-review") ? (e.container || "") : "";
      return {
        e: e,
        order: i,                                   // library.json is sorted by author, then year
        names: who.map(onePerson),                  // for the Name and Surname boxes
        year: typeof e.year === "number" ? e.year : null,
        journal: journal,
        values: {
          approach: e.approach || [], topic: e.topic || [], region: e.region || [],
          country: e.country || [], method: e.method || [],
          type: e.type ? [e.type] : [], journal: journal ? [journal] : []
        },
        base: searchFold([e.title, people.join(" "), e.container, e.publisher, e.year,
                    tags.map(nameOf).join(" "), e.type ? nameOf(e.type) : "", e.doi].join(" ")),
        text: ""
      };
    });
    works.forEach(function (w) {
      w.text = w.e.abstract ? w.base + " " + searchFold(w.e.abstract) : w.base;
      byId[w.e.id] = w;
    });
  }

  // The abstracts and the BibTeX entries have arrived: each work gets its own,
  // the search covers the abstracts from now on, and what is on the page is filled in.
  function attachText(data) {
    var map = (data && data.text) || {};
    works.forEach(function (w) {
      var t = map[w.e.id];
      if (!t) return;
      if (t.abstract) { w.e.abstract = t.abstract; w.text = w.base + " " + searchFold(t.abstract); w.fields = null; }
      if (t.bibtex) w.e.bibtex = t.bibtex;
    });
    textState = "ready";
    read.q = null;                                 // a search read before keeps no answer of the text before
    askWords(true);                                // the words of the Library now hold the abstracts
    flushWaiters();
    if (state.q) { refresh(false); return; }       // a search is on: its results now count the abstracts too
    fillText();
  }

  // Everything that was waiting for the abstracts and the BibTeX runs once, in order.
  function flushWaiters() {
    var waiting = textWaiters;
    textWaiters = [];
    waiting.forEach(function (cb) { try { cb(); } catch (err) { complain(err); } });
  }

  // The abstracts and the BibTeX entries sit in a separate file, several times the
  // size of the list itself. It is fetched the first time a visitor actually needs
  // it: a search (which looks inside abstracts), an "Abstract" button, or any
  // BibTeX. Someone who opens the Library, reads the list and leaves never
  // downloads it at all.
  function needText() {
    if (textState !== "idle") return;
    textState = "loading";
    fillText();
    getJSON(TEXT).then(attachText).catch(function (err) {
      complain(err);
      textState = "failed";
      flushWaiters();
      fillText();
    });
  }

  // Runs cb straight away if the text is settled; otherwise asks for the file and
  // runs cb once it has arrived (or once it is clear that it will not).
  function whenText(cb) {
    if (textState === "ready" || textState === "failed" || textState === "none") { cb(); return; }
    textWaiters.push(cb);
    needText();
  }

  // Whether a work has BibTeX at all, and whether its button should be live.
  function bibPossible(e) { return !!(e.bibtex || e.has_bibtex === true); }
  function bibLive(e) { return bibPossible(e) && textState !== "failed"; }

  function waitingText() {
    return textState === "failed" ? "The abstract could not be loaded. Reload the page in a moment."
                                  : "Loading the abstract\u2026";
  }

  // Fills in the abstracts and switches on the BibTeX buttons of the works that are on the page.
  function fillText() {
    if (!ui.list) return;
    Array.prototype.forEach.call(ui.list.querySelectorAll(".pv-lib-abstract"), function (p) {
      var w = byId[p.id.slice(4)];
      p.textContent = (w && w.e.abstract) || waitingText();
    });
    Array.prototype.forEach.call(ui.list.querySelectorAll("button[data-bib]"), function (b) {
      if (b.hasAttribute("data-busy")) return;     // it is fetching: leave it as it is
      var w = byId[b.getAttribute("data-bib")];
      b.disabled = !(w && bibLive(w.e));
    });
    if (ui.bib && !ui.bib.hasAttribute("data-busy")) {
      ui.bib.disabled = !current().some(function (w) { return bibLive(w.e); });
    }
  }

  // ------------------------------------------------ the Name and Surname boxes
  //
  // The search box above looks everywhere. These two look at the people of a work
  // only, its authors and its editors.
  //   Surname  what was typed starts the surname, or starts any word of it, so
  //            that "Kaltwasser" finds Rovira Kaltwasser, "Kessel" finds Van Kessel
  //            and "Pose" finds Rodríguez-Pose. Zotero holds the same person now
  //            under the whole surname and now under its last word.
  //   Name     the first name starts with what was typed, and a first name and
  //            its initial count as the same, because Zotero holds some people by
  //            an initial alone ("S. Destradi" beside "Sandra Destradi"). When a
  //            name opens with initials, the first full word after them is a first
  //            name too: "Erdem" finds S. Erdem Aytaç.
  // With both boxes filled, one and the same person has to answer both: a work by
  // Sandra Smith and John Destradi is not a work of Sandra Destradi.

  // The folding of the search box, and three things more that names need: the
  // letters that carry no accent to take off (Đ, æ, œ), and the marks nobody sees
  // or types (a soft hyphen, a blank of no width) that sit inside a few names.
  // Kept apart from fold(), so that the search box stays exactly as it was.
  function foldName(s) {
    return fold(String(s === null || s === undefined ? "" : s).replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, ""))
      .replace(/\u0111/g, "d").replace(/\u00e6/g, "ae").replace(/\u0153/g, "oe");
  }

  // One author or editor, folded once when the page loads, so that a letter typed
  // in either box costs no more than a comparison.
  //   tails  the surname from each of its words on: "van kessel" and "kessel".
  //          The first is always the surname whole, as it stands.
  //   given  the first word of the given name
  //   also   the first full word after opening initials, when there is one
  function onePerson(p) {
    var family = foldName(p.family), given = foldName(p.given);
    var tails = [{ spaced: spacedOut(family), tight: tightened(family) }];
    var re = /[0-9a-z]+/g, m, first = true, rest;
    while ((m = re.exec(family))) {
      if (first) { first = false; continue; }             // the whole surname is there already
      rest = family.slice(m.index);
      tails.push({ spaced: spacedOut(rest), tight: tightened(rest) });
    }
    var words = given.split(/[^0-9a-z]+/).filter(Boolean), also = "", i;
    if (words.length > 1 && words[0].length === 1) {
      for (i = 1; i < words.length; i++) if (words[i].length > 1) { also = words[i]; break; }
    }
    return { tails: tails, given: words.length ? words[0] : "", also: also };
  }

  // What was typed, ready to be matched with. A box with no letter and no digit
  // in it (a stray dot, a blank) narrows nothing and is left out.
  function term(typed) {
    var f = foldName(typed);
    if (!tightened(f)) return null;
    return { word: firstWord(f), spaced: spacedOut(f), tight: tightened(f) };
  }

  // The second try, on letters and digits alone, is what lets an ordinary hyphen
  // find the hyphen of another kind that many surnames carry in Zotero.
  function surnameHit(p, t) {
    var i, tail;
    for (i = 0; i < p.tails.length; i++) {
      tail = p.tails[i];
      if (tail.spaced.indexOf(t.spaced) === 0) return true;
      if (tail.tight && tail.tight.indexOf(t.tight) === 0) return true;
    }
    return false;
  }

  function nameHit(p, t) {
    if (!p.given) return false;
    if (p.given.indexOf(t.word) === 0) return true;
    if (p.given.length === 1 && t.word.indexOf(p.given) === 0) return true;
    return !!p.also && p.also.indexOf(t.word) === 0;
  }

  // Does one and the same person of this work answer both boxes?
  function peopleFit(w, name, surname) {
    var list = w.names, i, p;
    for (i = 0; i < list.length; i++) {
      p = list[i];
      if (name && !nameHit(p, name)) continue;
      if (surname && !surnameHit(p, surname)) continue;
      return true;
    }
    return false;
  }

  // What the two boxes hold, kept beside the words themselves so that the works
  // are gone through once a change, not once a work.
  function setPeople(name, surname) {
    state.name = name;
    state.surname = surname;
    state.nameTerm = term(name);
    state.surnameTerm = term(surname);
  }

  // ------------------------------------------------------------ reading the search
  //
  // search.js reads the string (batch 8, Part A). Plain words are found as they
  // always were; AND, OR, NOT, brackets, phrases and fields are read on top.
  // A string that cannot be read leaves the list as it was and says why.

  var read = { q: null, r: null };
  function reading(q) {
    if (read.q !== q) {
      read.q = q;
      read.r = window.PVSearch ? window.PVSearch.read(q, fieldText) : { plain: true, test: oldTest(q) };
    }
    return read.r;
  }
  function readable(q) { return !q || !reading(q).error; }
  function matcher() { return reading(state.q).test || function () { return true; }; }

  // Only if search.js could not be loaded: the search of before.
  function oldTest(q) {
    var terms = fold(q).split(/\s+/).filter(Boolean);
    return function (w) {
      for (var i = 0; i < terms.length; i++) if (w.text.indexOf(terms[i]) < 0) return false;
      return true;
    };
  }

  // The text of one field of a work, folded once when first asked for. "own"
  // is the work's own text with its capitals, for exact: (title, authors,
  // journal or book, abstract; not the tags), and "persons" each author or
  // editor in words, for author:"Mudde, Cas" (the mends of batch 8a, M4, M15).
  function fieldText(w, name) {
    if (name === "year") return w.year;
    if (name === "abstract") return w.text.length > w.base.length ? w.text.slice(w.base.length + 1) : "";
    var f = w.fields || (w.fields = {});
    if (f[name] === undefined) {
      var e = w.e, S = window.PVSearch;
      var who = (e.authors || []).concat(e.editors || []);
      var people = who.map(function (p) { return [p.given, p.family].filter(Boolean).join(" "); }).join(" ");
      var own = function (v) { return S ? S.foldCase(v) : String(v || ""); };
      f[name] = name === "title" ? searchFold(e.title)
        : name === "journal" ? searchFold(e.container)
        : name === "author" ? searchFold(people)
        : name === "doi" ? searchFold(e.doi)
        : name === "own:title" ? own(e.title)
        : name === "own:journal" ? own(e.container)
        : name === "own:author" ? own(people)
        : name === "own:abstract" ? own(e.abstract)
        : name === "own" ? own([e.title, people, e.container, e.abstract].join(" "))
        : name === "persons" ? who.map(function (p) {
            var words = function (v) { return S ? S.nameWords(searchFold(v)) : []; };
            return { given: words(p.given), family: words(p.family) };
          })
        : "";
    }
    return f[name];
  }

  function sayUnreadable(why) {
    if (!ui.searchSaid) return;
    ui.searchSaid.textContent = !why ? ""
      : /\.$/.test(why) ? why + " The list has not changed."
      : why + ", so this search cannot be read yet. The list has not changed.";
    ui.searchSaid.hidden = !why;
    if (why) ui.search.setAttribute("aria-invalid", "true"); else ui.search.removeAttribute("aria-invalid");
  }

  // "How to Search": five lines, each with an example first (batch 8, A2, and
  // the editor's decisions on Fable's check). Every example finds works
  // (scripts/test_search.js).
  function howToSearch() {
    var lines = [
      [["populism Europe"], " finds works that hold every word, in the title, authors, journal, abstract or the Library's tags."],
      [["\"EU\""], " finds the whole word only, so not Europe. ", ["\"far right\""], " finds the words side by side, far-right too."],
      [["\"populist part*\""], " finds populist party and populist parties. A star stands for any ending."],
      [["exact:US"], " keeps the capitals, so US and not us."],
      [["(Hungary OR Poland) NOT Fidesz"], " uses AND, OR and NOT in capitals. The fields are title:, author:, journal:, abstract:, year: and doi:, as in ",
        ["author:\"Mudde, Cas\""], " or ", ["year:2015-2020"], "."]
    ];
    return el("details", { class: "pv-lib-howto" }, [
      el("summary", { text: "How to Search" }),
      el("ul", null, lines.map(function (l) {
        return el("li", null, l.map(function (x) { return typeof x === "string" ? x : el("code", { text: x[0] }); }));
      })),
      el("p", { class: "pv-lib-howto-all" }, [el("a", { href: "search-rules.html", text: "All the Rules" })])
    ]);
  }

  // ---------------------------------------------------------------- the page address

  function emptySelection() {
    var sel = {};
    TAG_KEYS.concat(["journal"]).forEach(function (k) { sel[k] = new Set(); });
    return sel;
  }

  function readAddress() {
    var p = new URLSearchParams(window.location.search);
    var years = works.map(function (w) { return w.year; }).filter(Boolean);
    // The search travels as "search=": Quarto's own site search uses "q=" and removes it.
    state.typed = (p.get("search") || "").trim();
    state.q = readable(state.typed) ? state.typed : "";
    state.asked = false;
    setPeople((p.get("name") || "").trim(), (p.get("surname") || "").trim());
    state.sort = SORTS.some(function (s) { return s[0] === p.get("sort"); }) ? p.get("sort") : "author";
    state.oa = p.get("oa") === "1";
    var from = parseInt(p.get("from"), 10), to = parseInt(p.get("to"), 10);
    state.from = years.indexOf(from) >= 0 || (from > 1000 && from < 3000) ? from : null;
    state.to = years.indexOf(to) >= 0 || (to > 1000 && to < 3000) ? to : null;
    state.sel = emptySelection();
    TAG_KEYS.forEach(function (k) {
      (p.get(k) || "").split(",").forEach(function (id) {
        var tag = k + ":" + id.trim();
        if (id && label[tag]) state.sel[k].add(tag);       // unknown tags in a link are ignored
      });
    });
    var journals = new Set(works.map(function (w) { return w.journal; }).filter(Boolean));
    p.getAll("journal").forEach(function (j) { if (journals.has(j)) state.sel.journal.add(j); });
  }

  function addressQuery() {
    var parts = [];
    if (state.q) parts.push("search=" + encodeURIComponent(state.q));
    // a box that narrows nothing (a lone dot) is not a filter and stays out of the link
    if (state.nameTerm) parts.push("name=" + encodeURIComponent(state.name));
    if (state.surnameTerm) parts.push("surname=" + encodeURIComponent(state.surname));
    TAG_KEYS.forEach(function (k) {
      if (state.sel[k].size) {
        parts.push(k + "=" + Array.from(state.sel[k]).map(function (t) { return encodeURIComponent(idOf(t)); }).join(","));
      }
    });
    Array.from(state.sel.journal).forEach(function (j) { parts.push("journal=" + encodeURIComponent(j)); });
    if (state.from) parts.push("from=" + state.from);
    if (state.to) parts.push("to=" + state.to);
    if (state.oa) parts.push("oa=1");
    if (state.sort !== "author") parts.push("sort=" + state.sort);
    return parts.join("&");
  }

  function writeAddress() {
    var q = addressQuery();
    var url = window.location.pathname + (q ? "?" + q : "") + window.location.hash;
    try { window.history.replaceState(null, "", url); } catch (err) { /* opened as a file: ignore */ }
  }

  function activeCount() {
    var n = 0;
    Object.keys(state.sel).forEach(function (k) { n += state.sel[k].size; });
    return n + (state.from ? 1 : 0) + (state.to ? 1 : 0) + (state.oa ? 1 : 0) + (state.q ? 1 : 0)
             + (state.nameTerm ? 1 : 0) + (state.surnameTerm ? 1 : 0);
  }

  // ---------------------------------------------------------------- filtering

  // Does a work fit the search and the filters? "skip" leaves one group out:
  // that is how the count next to each choice is worked out.
  function fits(w, skip) {
    var k, set, vals, i, hit;
    if (skip !== "search" && state.q && !matcher()(w)) return false;
    if ((state.nameTerm || state.surnameTerm) && !peopleFit(w, state.nameTerm, state.surnameTerm)) return false;
    for (k in state.sel) {
      set = state.sel[k];
      if (k === skip || !set.size) continue;
      vals = w.values[k]; hit = false;
      for (i = 0; i < vals.length; i++) if (set.has(vals[i])) { hit = true; break; }
      if (!hit) return false;
    }
    if (skip !== "year") {
      if (state.from && (!w.year || w.year < state.from)) return false;
      if (state.to && (!w.year || w.year > state.to)) return false;
    }
    if (skip !== "oa" && state.oa && !w.e.oa) return false;
    return true;
  }

  function sorted(list) {
    var by = {
      author: function (a, b) { return a.order - b.order; },
      newest: function (a, b) { return (b.year || 0) - (a.year || 0) || a.order - b.order; },
      oldest: function (a, b) { return (a.year || 9999) - (b.year || 9999) || a.order - b.order; },
      added:  function (a, b) { return (b.e.added || "").localeCompare(a.e.added || "") || a.order - b.order; }
    };
    return list.slice().sort(by[state.sort] || by.author);
  }

  // ---------------------------------------------------------------- one work

  // The formatted reference arrives as text with italics. Only italics, bold,
  // superscript and subscript are kept; web addresses become links.
  function citation(html) {
    var box = document.createElement("template");
    box.innerHTML = html || "";
    var out = document.createDocumentFragment();
    var keep = { I: "i", EM: "i", B: "b", STRONG: "b", SUP: "sup", SUB: "sub" };
    (function walk(from, to) {
      Array.prototype.forEach.call(from.childNodes, function (n) {
        if (n.nodeType === 3) {
          linkify(n.nodeValue, to);
        } else if (n.nodeType === 1) {
          if (keep[n.nodeName]) { var c = document.createElement(keep[n.nodeName]); walk(n, c); to.appendChild(c); }
          else if (n.nodeName !== "SCRIPT" && n.nodeName !== "STYLE") walk(n, to);
        }
      });
    })(box.content, out);
    return out;
  }

  // The same reference with its marks taken off, for places that show words
  // only. The text is read, never put back into the page.
  function plainWords(html) {
    var box = document.createElement("template");
    box.innerHTML = html || "";
    return (box.content.textContent || "").replace(/\s+/g, " ").trim();
  }

  // A work's web address comes from Zotero. Everything the page links to must be
  // an ordinary web address: anything else (a "javascript:" address, say) is shown
  // as plain text instead of as a link, so that a bad entry can never become a
  // link that does something when it is clicked.
  function webAddress(url) {
    if (typeof url !== "string") return null;
    var clean = url.trim();
    return /^https?:\/\//i.test(clean) ? clean : null;
  }

  function linkify(text, to) {
    var re = /https?:\/\/[^\s<>"]+/g, last = 0, m;
    while ((m = re.exec(text))) {
      var url = m[0].replace(/[.,;:)]+$/, "");
      var link = webAddress(url);
      to.appendChild(document.createTextNode(text.slice(last, m.index)));
      to.appendChild(link ? el("a", { href: link, target: "_blank", rel: "noopener", text: link })
                          : document.createTextNode(url));
      last = m.index + url.length;
    }
    to.appendChild(document.createTextNode(text.slice(last)));
  }

  function drawWork(w) {
    var e = w.e;
    var cite = el("p", { class: "pv-lib-cite" });
    cite.appendChild(citation(e.citation || e.title));
    if (!/https?:\/\//.test(e.citation || "") && e.url) {
      var link = webAddress(e.url);
      cite.appendChild(document.createTextNode(" "));
      cite.appendChild(link ? el("a", { href: link, target: "_blank", rel: "noopener", text: link })
                            : el("span", { class: "pv-lib-oa", text: String(e.url) }));
    }
    // a review of a book carries the book's title: the entry says that it is a review
    if (e.type === "type:book-review") { cite.appendChild(document.createTextNode(" ")); cite.appendChild(el("span", { class: "pv-lib-oa", text: nameOf(e.type) })); }
    if (e.oa) { cite.appendChild(document.createTextNode(" ")); cite.appendChild(el("span", { class: "pv-lib-oa", text: "Open Access" })); }

    var tags = el("p", { class: "pv-lib-tags" });
    ["approach", "topic", "region", "country", "method"].forEach(function (k) {
      var list = e[k] || [];
      if (!list.length) return;
      // The group says its kind ("is-topic" and so on), which gives the tags
      // their colour; the tags are chips, so no comma stands between them.
      var group = el("span", { class: "pv-lib-taggroup is-" + k }, [el("span", { class: "pv-lib-tagkey", text: SHORT[k] })]);
      list.forEach(function (t) {
        group.appendChild(el("button", {
          type: "button", class: "pv-lib-tag", text: nameOf(t), "data-tag": t,
          "aria-pressed": state.sel[k].has(t) ? "true" : "false",
          title: (state.sel[k].has(t) ? "Remove this filter: " : "Show only: ") + nameOf(t),
          onclick: function () { toggle(k, t); }
        }));
      });
      tags.appendChild(group);
      tags.appendChild(document.createTextNode(" "));
    });

    var actions = el("p", { class: "pv-lib-actions" });
    var abstract = null;
    if (e.abstract || e.has_abstract === true) {
      abstract = el("p", { class: "pv-lib-abstract", id: "abs-" + e.id, hidden: true, text: e.abstract || waitingText() });
      actions.appendChild(el("button", {
        type: "button", class: "pv-lib-link", text: "Abstract", "aria-expanded": "false", "aria-controls": "abs-" + e.id,
        onclick: function (ev) {
          var open = abstract.hidden;
          abstract.hidden = !open;
          ev.currentTarget.setAttribute("aria-expanded", open ? "true" : "false");
          ev.currentTarget.textContent = open ? "Hide Abstract" : "Abstract";
          if (!open) return;                         // it was just closed
          if (e.abstract) { abstract.textContent = e.abstract; return; }
          abstract.textContent = waitingText();
          whenText(function () { abstract.textContent = e.abstract || waitingText(); });
        }
      }));
    }
    if (e.bibtex || e.has_bibtex === true) {
      var bib = el("button", {
        type: "button", class: "pv-lib-link", text: "Copy BibTeX", "data-bib": e.id,
        onclick: function (ev) {
          var button = ev.currentTarget;
          if (e.bibtex) { copy(e.bibtex, button, "Copy BibTeX", "BibTeX copied"); return; }
          button.disabled = true;
          button.setAttribute("data-busy", "1");
          button.textContent = "Loading\u2026";
          whenText(function () {
            button.removeAttribute("data-busy");
            button.textContent = "Copy BibTeX";
            button.disabled = !bibLive(e);
            if (e.bibtex) copy(e.bibtex, button, "Copy BibTeX", "BibTeX copied");
          });
        }
      });
      bib.disabled = !bibLive(e);                   // off only once the BibTeX is known not to come
      actions.appendChild(bib);
    }
    // Find It at My Library and Open Copy, once the reader has given the
    // address of their library's link resolver (batch 8, Part B).
    if (findBase && window.PVFindIt) {
      window.PVFindIt.links(findBase, e).forEach(function (a) { actions.appendChild(a); });
    }
    // What "Save" and "Note" keep: the work, under the Library's own id
    // (master plan, section 18, stage 2, batch 2). keep.js reads these marks
    // and puts its two buttons into the line of actions.
    if (!actions.childNodes.length) actions = el("p", { class: "pv-lib-actions" });
    actions.setAttribute("data-keep-tools", "");
    var entry = el("li", { class: "pv-lib-entry", id: "work-" + e.id }, [cite, tags.childNodes.length ? tags : null,
                                                                        actions, abstract]);
    entry.setAttribute("data-keep-kind", "work");
    entry.setAttribute("data-keep-ref", String(e.id));
    // The line the shelf shows is the reference in plain words: the marks that
    // set a journal or a book title in italics are not words and must not show
    // up as any. The reference itself, with those marks, goes in its own mark,
    // from which Write builds its reference list (batch 3).
    entry.setAttribute("data-keep-title", plainWords(e.citation || e.title || "").slice(0, 600));
    entry.setAttribute("data-keep-cite", String(e.citation || e.title || "").slice(0, 2000));
    entry.setAttribute("data-keep-url", webAddress(e.url || "") || (e.doi ? "https://doi.org/" + e.doi : ""));
    // The short form a cite shows in a draft, "Mudde 2004": the author's short
    // form and the year, as the list behind "@" in Write holds them (Fable's
    // check of batches 2 and 3, point 5).
    entry.setAttribute("data-keep-extra", [e.byline || "", e.year || ""].join(" ").trim().slice(0, 300));
    if (typeof e.year === "number") entry.setAttribute("data-keep-year", String(e.year));
    if (abstract) entry.setAttribute("data-keep-abstract", "abs-" + e.id);
    return entry;
  }

  // ---------------------------------------------------------------- copy and download

  function copy(text, button, idle, done) {
    function say(msg) {
      button.textContent = msg;
      ui.status.textContent = msg;
      window.setTimeout(function () { button.textContent = idle; }, 2200);
    }
    function oldWay() {
      var area = el("textarea", { class: "pv-lib-offscreen", readonly: true });
      area.value = text;
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      document.body.removeChild(area);
      say(ok ? done : "Copying is blocked by the browser");
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { say(done); }, oldWay);
    } else {
      oldWay();
    }
  }

  function download(name, type, text) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = el("a", { href: url, download: name, class: "pv-lib-offscreen" });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function today() {
    var d = new Date();
    function two(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
  }

  function plainCitation(html) {
    var box = document.createElement("template");
    box.innerHTML = html || "";
    return box.content.textContent.replace(/\s+/g, " ").trim();
  }

  function csv(list) {
    // The file holds the works and their citations. The Library's tags (approach, topic,
    // region, country, method) are the editor's own classification and are not in it.
    var cols = ["authors", "year", "title", "journal_or_book", "publisher", "volume", "issue", "pages", "doi", "url",
                "type", "open_access", "citation"];
    function cell(v) {
      v = String(v === null || v === undefined ? "" : v);
      return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }
    var rows = [cols.join(",")];
    list.forEach(function (w) {
      var e = w.e;
      var people = (e.authors && e.authors.length ? e.authors : e.editors || []).map(function (p) {
        return p.given ? p.family + ", " + p.given : p.family;
      }).join("; ");
      rows.push([people, e.year, e.title, e.container, e.publisher, e.volume, e.issue, e.pages, e.doi, e.url,
                 e.type ? nameOf(e.type) : "", e.oa ? "yes" : "", plainCitation(e.citation)].map(cell).join(","));
    });
    return "\ufeff" + rows.join("\r\n") + "\r\n";     // the first character lets Excel read accents
  }

  // ---------------------------------------------------------------- changing the filters

  function toggle(k, value) {
    if (state.sel[k].has(value)) state.sel[k].delete(value); else state.sel[k].add(value);
    refresh(true);
  }

  function clearAll() {
    state.q = ""; state.typed = ""; state.from = null; state.to = null; state.oa = false; state.asked = false;
    sayUnreadable("");
    setPeople("", "");
    state.sel = emptySelection();
    refresh(true);
  }

  // ---------------------------------------------------------------- drawing the frame (once)

  function optionRow(k, value, text) {
    var id = "f-" + k + "-" + String(value).replace(/[^A-Za-z0-9]+/g, "-");
    var box = el("input", { type: "checkbox", id: id, onchange: function () { toggle(k, value); } });
    var count = el("span", { class: "pv-lib-n" });
    var row = el("li", { class: "pv-lib-option" }, [el("label", { for: id }, [box, el("span", { class: "pv-lib-optname", text: text }), count])]);
    return { key: k, value: value, text: text, row: row, box: box, count: count };
  }

  function group(title, key, open, inner) {
    var g = el("details", { class: "pv-lib-group", "data-group": key }, [el("summary", null, [el("span", { text: title })]), inner]);
    g.open = open;
    return g;
  }

  // ---------------------------------------------------------------- the two long lists

  // Countries and journals run to hundreds of choices, the journals to well over a
  // thousand. Each of those two lists gets a box to type in, and until a word is typed
  // it shows only the choices with the most works, with "Show all" underneath.
  var NARROW_TOP = 20;

  function narrowed(key, noun, listEl, options) {
    var id = "pv-narrow-" + key;
    var input = el("input", { type: "search", id: id, autocomplete: "off", spellcheck: "false",
                              placeholder: "Type to narrow" });
    var more = el("button", { type: "button", class: "pv-lib-link pv-lib-showall" });
    var none = el("p", { class: "pv-lib-nomatch", text: "Nothing matches.", hidden: true });
    var n = ui.narrow[key] = { q: "", all: false, input: input, more: more, none: none, options: options,
                               noun: noun, Noun: noun.charAt(0).toUpperCase() + noun.slice(1) };
    var timer = null;
    input.addEventListener("input", function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { n.q = fold(input.value.trim()); narrow(key); }, 150);
    });
    more.addEventListener("click", function () { n.all = !n.all; narrow(key); });
    return el("div", { class: "pv-lib-long" }, [
      el("div", { class: "pv-lib-narrow" }, [
        el("label", { for: id, class: "pv-lib-offscreen", text: "Narrow the list of " + noun }), input
      ]),
      listEl, more, none
    ]);
  }

  // How many works the NARROW_TOP-th commonest choice has: the line a choice has to
  // reach to be shown before "Show all" is clicked.
  function cutoff(options, k) {
    var counts = [], i, n;
    for (i = 0; i < options.length; i++) { n = options[i].shown || 0; if (n > 0) counts.push(n); }
    if (counts.length <= k) return 1;
    counts.sort(function (a, b) { return b - a; });
    return counts[k - 1];
  }

  // Decides which rows of one long list are seen. Called after the counts are written,
  // because with nothing typed the choices shown are the ones with the most works.
  function narrow(key) {
    var n = ui.narrow[key];
    if (!n) return;
    var seen = 0, i, o, show;
    if (n.q) {
      for (i = 0; i < n.options.length; i++) {
        o = n.options[i];
        show = fold(o.text).indexOf(n.q) >= 0;
        o.row.hidden = !show;
        if (show) seen++;
      }
      n.more.hidden = true;
    } else if (n.all) {
      for (i = 0; i < n.options.length; i++) n.options[i].row.hidden = false;
      seen = n.options.length;
      n.more.hidden = false;
      n.more.textContent = "Show Fewer";
    } else {
      var line = cutoff(n.options, NARROW_TOP), room = NARROW_TOP;
      for (i = 0; i < n.options.length; i++) {
        o = n.options[i];
        // anything already ticked stays in sight, whatever its place in the order
        show = o.box.checked || (room > 0 && (o.shown || 0) >= line);
        if (show && !o.box.checked) room--;
        o.row.hidden = !show;
        if (show) seen++;
      }
      n.more.hidden = n.options.length <= NARROW_TOP;
      n.more.textContent = "Show All " + n.options.length + " " + n.Noun;
    }
    n.none.hidden = seen > 0;
  }

  function build() {
    ui.options = [];
    ui.groups = {};
    ui.narrow = {};

    // search and order
    ui.search = el("input", { type: "search", id: "pv-lib-q", autocomplete: "off", spellcheck: "false",
                              placeholder: "Title, author, journal, abstract", "aria-describedby": "pv-lib-q-said" });
    ui.searchSaid = el("p", { class: "pv-lib-searchsaid", id: "pv-lib-q-said", role: "status", "aria-live": "polite", hidden: true });
    // The Box Asks: its lines stand under the box, apart from the line above,
    // since they are not errors. A screen reader hears them politely.
    ui.asks = el("div", { class: "pv-lib-asks", role: "status", "aria-live": "polite" });
    var timer = null;
    ui.search.addEventListener("input", function () {
      window.clearTimeout(timer);
      dropAsks();                                    // typing on drops the lines at once
      if (ui.search.value.trim()) needText();        // the search looks inside abstracts
      timer = window.setTimeout(function () {
        state.typed = ui.search.value.trim();
        var r = reading(state.typed);
        if (state.typed && r.error) { sayUnreadable(r.error); return; }   // the list stays as it was
        sayUnreadable("");
        state.q = state.typed;
        state.asked = true;
        refresh(true);
      }, 180);
    });
    ui.sort = el("select", { id: "pv-lib-sort", onchange: function () { state.sort = ui.sort.value; refresh(true); } },
                 SORTS.map(function (s) { return el("option", { value: s[0], text: s[1] }); }));

    // The Name and the Surname boxes. They need the light list only, so they work
    // before the abstracts have arrived, and nothing is fetched when one is used.
    // What a box holds is handed over with every letter, and only the redrawing
    // waits. So a filter ticked in the same instant redraws with the name in it,
    // and never empties a box that was just typed in.
    var nameTimer = null;
    function nameTyped() {
      setPeople(ui.name.value.trim(), ui.surname.value.trim());
      window.clearTimeout(nameTimer);
      nameTimer = window.setTimeout(function () { refresh(true); }, 180);
    }
    ui.hint = el("p", { class: "pv-lib-hint", id: "pv-lib-names-hint",
                        text: "These look at authors and editors only, and a first name also finds works that give just the initial." });
    function personBox(id, labelText) {
      var box = el("input", { type: "search", id: id, autocomplete: "off", spellcheck: "false",
                              "aria-describedby": "pv-lib-names-hint" });
      box.addEventListener("input", nameTyped);
      return { box: box, field: el("div", { class: "pv-lib-field" }, [el("label", { for: id, text: labelText }), box]) };
    }
    var nameBox = personBox("pv-lib-name", "Name");
    var surnameBox = personBox("pv-lib-surname", "Surname");
    ui.name = nameBox.box;
    ui.surname = surnameBox.box;
    ui.names = el("div", { class: "pv-lib-names" }, [nameBox.field, surnameBox.field, ui.hint]);

    var bar = el("div", { class: "pv-lib-bar" }, [
      el("div", { class: "pv-lib-field pv-lib-searchfield" }, [el("label", { for: "pv-lib-q", text: "Search the Library" }), ui.search,
        ui.searchSaid, ui.asks, howToSearch()]),
      ui.names,
      el("div", { class: "pv-lib-field pv-lib-orderfield" }, [el("label", { for: "pv-lib-sort", text: "Order" }), ui.sort])
    ]);

    // the filter groups
    var groups = [];
    GROUPS.forEach(function (g) {
      var tags = (taxonomy[g.key] && taxonomy[g.key].tags) || [];
      if (!g.all) {
        var used = new Set();
        works.forEach(function (w) { w.values[g.key].forEach(function (t) { used.add(t); }); });
        tags = tags.filter(function (t) { return used.has(t.tag); })
                   .sort(function (a, b) { return a.label.localeCompare(b.label); });
      }
      if (!tags.length) return;
      var list = el("ul", { class: "pv-lib-options" });
      var rows = [];
      tags.forEach(function (t) { var o = optionRow(g.key, t.tag, t.label); ui.options.push(o); rows.push(o); list.appendChild(o.row); });
      var title = (taxonomy[g.key] && taxonomy[g.key].label) || g.key;
      var inner = g.key === "country" ? narrowed("country", "countries", list, rows) : list;
      ui.groups[g.key] = group(title, g.key, g.open || state.sel[g.key].size > 0, inner);
      groups.push(ui.groups[g.key]);
    });

    // year: from ... to ...
    var years = Array.from(new Set(works.map(function (w) { return w.year; }).filter(Boolean))).sort();
    if (years.length) {
      ui.years = years;
      ui.from = el("select", { id: "pv-lib-from", onchange: function () {
        state.from = parseInt(ui.from.value, 10) || null;
        // "To" never ends before "From" begins: a year that no longer fits goes back to "Any"
        if (state.from && state.to && state.to < state.from) state.to = null;
        refresh(true);
      } });
      ui.to = el("select", { id: "pv-lib-to", onchange: function () { state.to = parseInt(ui.to.value, 10) || null; refresh(true); } });
      ui.groups.year = group("Year", "year", !!(state.from || state.to), el("div", { class: "pv-lib-years" }, [
        el("div", { class: "pv-lib-field" }, [el("label", { for: "pv-lib-from", text: "From" }), ui.from]),
        el("div", { class: "pv-lib-field" }, [el("label", { for: "pv-lib-to", text: "To" }), ui.to])
      ]));
      groups.push(ui.groups.year);
    }

    // journal: the journals that are in the Library
    var journals = Array.from(new Set(works.map(function (w) { return w.journal; }).filter(Boolean)))
      .sort(function (a, b) { return a.localeCompare(b); });
    if (journals.length) {
      var jl = el("ul", { class: "pv-lib-options" });
      var jrows = [];
      journals.forEach(function (j) { var o = optionRow("journal", j, j); ui.options.push(o); jrows.push(o); jl.appendChild(o.row); });
      ui.groups.journal = group("Journal", "journal", state.sel.journal.size > 0,
                                narrowed("journal", "journals", jl, jrows));
      groups.push(ui.groups.journal);
    }

    // open access: one box
    ui.oa = el("input", { type: "checkbox", id: "f-oa", onchange: function () { state.oa = ui.oa.checked; refresh(true); } });
    ui.oaCount = el("span", { class: "pv-lib-n" });
    ui.oaRow = el("li", { class: "pv-lib-option" }, [el("label", { for: "f-oa" }, [ui.oa, el("span", { class: "pv-lib-optname", text: "Free to read" }), ui.oaCount])]);
    ui.groups.oa = group("Open Access", "oa", state.oa, el("ul", { class: "pv-lib-options" }, [ui.oaRow]));
    groups.push(ui.groups.oa);

    // On phones the filters fold away behind one line; on wide screens they are always open.
    ui.filtersTitle = el("span", { text: "Filters" });
    ui.filters = el("details", { class: "pv-lib-filters" }, [el("summary", null, [ui.filtersTitle])].concat(groups));
    var wide = window.matchMedia("(min-width: 992px)");
    var fit = function () { ui.filters.open = wide.matches || ui.filters.dataset.user === "open"; };
    ui.filters.querySelector("summary").addEventListener("click", function () {
      ui.filters.dataset.user = ui.filters.open ? "closed" : "open";
    });
    if (wide.addEventListener) wide.addEventListener("change", fit); else if (wide.addListener) wide.addListener(fit);
    fit();

    // the line above the list: how many, and what can be done with them
    ui.count = el("p", { class: "pv-lib-count", role: "status", "aria-live": "polite" });
    // Shown only while someone searches before the abstracts have arrived, so that a
    // count that grows a moment later does not look like a fault.
    ui.pending = el("p", { class: "pv-lib-pending", hidden: true,
                           text: "Searching titles, authors, journals and tags. Abstracts are still loading\u2026" });
    ui.clear = el("button", { type: "button", class: "pv-lib-link", text: "Clear Filters", onclick: clearAll });
    ui.bib = el("button", { type: "button", class: "pv-lib-link", text: "Download BibTeX", onclick: function (ev) {
      var button = ev.currentTarget;
      var give = function () {
        var list = current().filter(function (w) { return w.e.bibtex; });
        download("populiverse-library-" + today() + ".bib", "application/x-bibtex;charset=utf-8",
                 list.map(function (w) { return w.e.bibtex; }).join("\n\n") + "\n");
      };
      if (textState === "ready" || textState === "none") { give(); return; }
      button.disabled = true;
      button.setAttribute("data-busy", "1");
      button.textContent = "Loading\u2026";
      whenText(function () {
        button.removeAttribute("data-busy");
        button.textContent = "Download BibTeX";
        button.disabled = !current().some(function (w) { return bibLive(w.e); });
        if (textState !== "failed") give();
      });
    } });
    ui.csv = el("button", { type: "button", class: "pv-lib-link", text: "Download CSV", onclick: function () {
      download("populiverse-library-" + today() + ".csv", "text/csv;charset=utf-8", csv(current()));
    } });
    ui.share = el("button", { type: "button", class: "pv-lib-link", text: "Copy Link to This View", onclick: function (ev) {
      copy(window.location.href, ev.currentTarget, "Copy Link to This View", "Link copied");
    } });
    ui.tools = el("div", { class: "pv-lib-tools" }, [ui.bib, ui.csv, ui.share]);
    findItButton();
    screenButton();
    getButton();
    ui.status = el("span", { class: "pv-lib-offscreen", role: "status", "aria-live": "polite" });
    ui.list = el("ol", { class: "pv-lib-list" });
    ui.more = el("button", { type: "button", class: "pv-lib-more", onclick: function () { shown += PAGE_SIZE; refresh(false); } });
    ui.empty = el("div", { class: "pv-lib-message", hidden: true }, [
      el("p", { text: "No work fits this search and these filters. Remove a filter or change the search." }),
      el("p", null, [el("button", { type: "button", class: "pv-lib-link", text: "Clear Filters", onclick: clearAll })])
    ]);

    var results = el("section", { class: "pv-lib-results", "aria-label": "Works in the Library" }, [
      el("div", { class: "pv-lib-head" }, [el("div", { class: "pv-lib-headleft" }, [ui.count, ui.clear]), ui.tools]),
      ui.findBox || null,
      ui.screenBox || null,
      ui.pending,
      ui.status, ui.list, ui.empty, ui.more
    ]);

    root.textContent = "";
    root.appendChild(bar);
    root.appendChild(el("div", { class: "pv-lib-body" }, [ui.filters, results]));
  }

  // ---------------------------------------------------------------- Find It at My Library

  // The address of the reader's own library's link resolver (batch 8, Part B),
  // from the reader's Workspace account or, with no account, from this browser.
  var findBase = "";
  if (window.PVFindIt) {
    window.PVFindIt.get().then(function (a) {
      findBase = a || "";
      if (findBase && ui.list) refresh(false);
    });
  }

  function findItButton() {
    if (!window.PVFindIt) return;
    ui.findBox = el("div", { class: "pv-lib-findit", hidden: true, role: "region", "aria-label": "Find It at My Library" });
    ui.find = el("button", { type: "button", class: "pv-lib-link", text: "Find It at My Library", "aria-expanded": "false",
      onclick: function () {
        var box = ui.findBox;
        if (!box.hidden) { box.hidden = true; ui.find.setAttribute("aria-expanded", "false"); return; }
        box.textContent = "";
        box.appendChild(window.PVFindIt.setup(findBase, function (a) { findBase = a || ""; refresh(false); }));
        box.hidden = false;
        ui.find.setAttribute("aria-expanded", "true");
        var input = box.querySelector("input");
        if (input) input.focus();
      } });
    ui.tools.appendChild(ui.find);
  }

  // ---------------------------------------------------------------- Screen These Works

  // "Screen These Works" (master plan, section 18, stage 2, batch 6, B1): for a
  // reader the Workspace already marks, and for nobody else, the works this
  // view shows go, in this order, to the screening of a project the reader
  // picks, with the view's own address, the words searched, the filters in
  // words, the day, and the Library's own count and date. The list is sent
  // only once the abstracts are here, since a search looks inside them, so
  // the count sent is the count the reader sees.
  var WS_MARK = "pv-workspace";
  var WS_API = location.hostname === "populiverse.com" ? "https://api.populiverse.com"
    : /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://localhost:8787" : null;
  function marked() {
    try { return window.localStorage.getItem(WS_MARK) === "in"; } catch (err) { return false; }
  }
  function ask(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || "GET", credentials: "include", headers: {} };
    if (opts.body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
    return fetch(WS_API + path, init).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (err) { d = null; }
        return { ok: r.ok, status: r.status, data: d || {} };
      });
    }, function () { return { ok: false, status: 0, data: { error: "The Workspace could not be reached. Please try again." } }; });
  }
  function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  // The filters of this view in words, as a methods section would give them.
  function filtersInWords() {
    var out = [];
    TAG_KEYS.forEach(function (k) {
      if (!state.sel[k].size) return;
      var title = (taxonomy[k] && taxonomy[k].label) || k;
      out.push(title + ": " + Array.from(state.sel[k]).map(nameOf).join(", "));
    });
    if (state.sel.journal.size) out.push("Journal: " + Array.from(state.sel.journal).join(", "));
    if (state.from || state.to) out.push("Year: " + (state.from && state.to ? state.from + " to " + state.to : state.from ? "from " + state.from : "to " + state.to));
    if (state.oa) out.push("Open Access: free to read only");
    if (state.nameTerm) out.push("Name: " + state.name);
    if (state.surnameTerm) out.push("Surname: " + state.surname);
    return out.join("; ");
  }

  // Get This in R, Python or Stata (batch 8b, Parts F1 and F2): a script that
  // reads the Library's own file and keeps the works of this view, which it
  // lists itself, with their reference, DOI, year, journal and type. The
  // Library's tags stay out of the script and of its CSV. With a search on,
  // the abstracts are loaded first, so that the count is the one the reader
  // sees.
  function getButton() {
    if (!window.PVGet) return;
    ui.tools.appendChild(window.PVGet.button(function () {
      return new Promise(function (done) {
        var go = function () { done(getSpec()); };
        if (state.q && (textState === "idle" || textState === "loading")) { whenText(go); needText(); } else go();
      });
    }, { after: ui.tools }));
  }

  function getSpec() {
    var list = current();
    var all = list.length === works.length && !activeCount();
    var lines = [];
    if (state.q) lines.push("Typed in the box: " + state.q);
    var f = filtersInWords();
    if (f) lines.push("Filters: " + f);
    lines.push("The view: " + window.location.href.split("#")[0]);
    if (typeof meta.count === "number") lines.push("The Library held " + thousands(meta.count) + " works, updated " + longDate(meta.updated) + ".");
    return {
      what: all ? "The whole PopuliVerse Library." : "A view of the PopuliVerse Library.",
      count: list.length, unit: ["work", "works"], file: "populiverse-library",
      lines: lines,
      cite: "Rzazade, Khayyam, ed. 2026–. PopuliVerse Library. https://populiverse.com/library/. Accessed " + longDate(today()) + ".",
      library: all ? "all" : list.map(function (w) { return String(w.e.id); }),
      head: ["id", "reference", "doi", "year", "journal", "type"],
      rows: list.map(function (w) {
        return [String(w.e.id), scriptWords(w.e.citation), w.e.doi || "", w.e.year || "", w.e.container || "", String(w.e.type || "").replace(/^type:/, "")];
      })
    };
  }

  // A reference as the R and Python scripts of Get This make it from the
  // Library's own file: the marks of italics taken out and its three codes
  // read, nothing else touched. So the CSV beside the Stata script holds the
  // same words, sign for sign, as R and Python load (Fable's check of 8b, M3).
  function scriptWords(html) {
    return String(html || "").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  }

  function longDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    var months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return m ? Number(m[3]) + " " + months[Number(m[2]) - 1] + " " + m[1] : "";
  }

  function screenButton() {
    if (!WS_API || !marked()) return;
    ui.screen = el("button", { type: "button", class: "pv-lib-link", text: "Screen These Works", onclick: openScreenBox });
    ui.tools.appendChild(ui.screen);
    ui.screenBox = el("div", { class: "pv-lib-screen", hidden: true, role: "region", "aria-label": "Screen these works" });
  }

  function openScreenBox() {
    var box = ui.screenBox;
    if (!box.hidden) { box.hidden = true; return; }
    box.hidden = false;
    box.textContent = "";
    var said = el("p", { class: "pv-lib-screen-said", role: "status", "aria-live": "polite", text: "Loading your projects\u2026" });
    box.appendChild(said);
    Promise.all([ask("/api/projects"), ask("/api/screens")]).then(function (r) {
      if (r[0].status === 401 || r[0].status === 403) { said.textContent = "Please sign in to the Workspace first."; return; }
      if (!r[0].ok) { said.textContent = r[0].data.error || "Your projects could not be loaded."; return; }
      var list = r[0].data.projects || [];
      var limit = r[1].data.worksLimit || 5000;
      var guest = !!r[1].data.guest;
      if (!list.length) {
        said.textContent = "";
        box.appendChild(el("p", null, ["A screening belongs to a project. ",
          el("a", { href: "../workspace/projects.html?new=1", text: "Make a project first" }), "."]));
        return;
      }
      said.textContent = "";
      var pick = el("select", { id: "pv-lib-screen-p", class: "pv-lib-screen-pick" },
        [el("option", { value: "", text: "Pick a project" })].concat(list.map(function (p) { return el("option", { value: p.id, text: p.title }); })));
      var send = el("button", { type: "button", class: "pv-lib-link", text: "Send to Screen" });
      var cancel = el("button", { type: "button", class: "pv-lib-link", text: "Cancel", onclick: function () { box.hidden = true; } });
      box.insertBefore(el("p", { class: "pv-lib-screen-row" }, [
        el("label", { for: "pv-lib-screen-p", text: "Send the works of this view to the screening of" }), pick, send, cancel]), said);
      send.addEventListener("click", function () {
        if (!pick.value) { said.textContent = "Please pick a project."; pick.focus(); return; }
        send.disabled = true;
        said.textContent = "Loading the abstracts first, so that the count is the one you see\u2026";
        var go = function () { sendView(pick.value, limit, guest, said, function () { send.disabled = false; }); };
        if (textState === "idle" || textState === "loading") { whenText(go); needText(); } else go();
      });
    });
  }

  function sendView(projectId, limit, guest, said, done) {
    var list = current();
    if (!list.length) { said.textContent = "This view holds no work."; done(); return; }
    if (list.length > limit) {
      said.textContent = "This view holds " + thousands(list.length) + " works. A screening holds " + thousands(limit) + ". Narrow the view first."
        + (guest ? " As a guest you screen " + thousands(limit) + " works at most. Sign up to screen up to 5,000." : "");
      done();
      return;
    }
    said.textContent = "Sending " + plural(list.length, "work", "works") + "\u2026";
    var now = new Date();
    var day = now.getFullYear() + "-" + ("0" + (now.getMonth() + 1)).slice(-2) + "-" + ("0" + now.getDate()).slice(-2);
    ask("/api/screens", { method: "POST", body: { project: projectId } }).then(function (made) {
      if (!made.ok) { said.textContent = made.data.error || "The screening could not be made."; done(); return; }
      var id = made.data.id;
      return ask("/api/screens/" + encodeURIComponent(id) + "/works", { method: "POST", body: {
        source: {
          kind: "library",
          address: window.location.href.split("#")[0],
          words: state.q,
          filters: filtersInWords(),
          libCount: typeof meta.count === "number" ? meta.count : null,
          libUpdated: meta.updated || null,
          day: day
        },
        works: list.map(function (w) {
          return { id: String(w.e.id), title: plainWords(w.e.citation || w.e.title || "").slice(0, 300), year: w.year || "" };
        })
      } }).then(function (r) {
        done();
        if (!r.ok) { said.textContent = r.data.error || "The works could not be sent."; return; }
        said.textContent = "";
        said.appendChild(document.createTextNode(r.data.added
          ? plural(r.data.added, "work", "works") + " added to the screening"
            + (r.data.duplicates ? ", " + r.data.duplicates + (r.data.duplicates === 1 ? " was" : " were") + " already in it" : "") + ". "
          : "Nothing new: every work of this view is in the screening already. "));
        said.appendChild(el("a", { href: "../workspace/tools.html?tool=screen&s=" + encodeURIComponent(id), text: "Open Screen" }));
      });
    });
  }

  // ---------------------------------------------------------------- The Box Asks
  //
  // Under the box, at most two quiet lines on what the typed words also find
  // or miss, each with the number of works and one press that rewrites the
  // search (ask.js works them out). They come a moment after the list is
  // drawn, once the abstracts are here, and go as soon as the reader types on. Nothing is
  // sent and nothing is kept about the reader: the words of the Library and
  // the small file of names (names.json) are read in this page only.

  var NAMES = root.getAttribute("data-names") || "";
  var ASK_AFTER = 200;                               // ms after the list is drawn: a reader still typing is not held up
  var asks = { words: null, making: null, names: undefined, cache: {}, key: null, round: 0, timer: null };

  // The words of the Library, made in small steps once the abstracts are here
  // (or made again when they arrive), so that typing is never held up.
  function askWords(again) {
    if (!window.PVAsk) return;
    if (again) {
      if (asks.making) asks.making.stop();
      asks.making = null; asks.words = null; asks.cache = {}; asks.key = null;
    }
    if (asks.words || asks.making || !(textState === "ready" || textState === "none" || textState === "failed")) return;
    asks.making = window.PVAsk.wordsLater(works, function (made) {
      asks.making = null;
      asks.words = made;
      askLater(0);                                   // the reader has waited for the words already
    });
  }

  function askNames() {
    if (asks.names !== undefined) return;
    asks.names = null;                               // asked for once; null until it comes, or if it never does
    if (!NAMES) return;
    getJSON(NAMES).then(function (d) { asks.names = d; asks.cache = {}; asks.key = null; askLater(); })
      .catch(function (err) { complain(err); });
  }

  function dropAsks() {
    asks.round++;
    window.clearTimeout(asks.timer);
    asks.key = null;
    if (ui.asks && ui.asks.firstChild) ui.asks.textContent = "";
  }

  // What a work is in its own words, with capitals and accents, for the
  // written form of a word a line names (Europe, not europe).
  function rawText(w) {
    var e = w.e, who = (e.authors || []).concat(e.editors || []);
    var tags = [].concat(e.approach || [], e.topic || [], e.region || [], e.country || [], e.method || []);
    return [e.title, who.map(function (p) { return [p.given, p.family].filter(Boolean).join(" "); }).join(" "),
            e.container, e.publisher, tags.map(nameOf).join(" "), e.abstract].join(" ");
  }

  function askLater(wait) {
    if (!ui.asks || !window.PVAsk) return;
    if (!state.q || !state.asked || (state.typed && state.typed !== state.q)) { dropAsks(); return; }
    var key = state.q + "\u0000" + addressQuery();
    if (key === asks.key) return;                    // the same view: the lines stand
    dropAsks();
    if (!(textState === "ready" || textState === "none" || textState === "failed")) return;   // attachText comes back here
    askNames();
    if (!asks.words) { askWords(false); return; }   // comes back here when made
    var round = asks.round;
    asks.timer = window.setTimeout(function () {
      if (round !== asks.round) return;
      var found = [];
      try {
        found = window.PVAsk.lines(state.q, {
          works: works, field: fieldText, words: asks.words, names: asks.names, cache: asks.cache,
          keep: function (w) { return fits(w, "search"); },
          has: function (w, tag) { return (w.values[tag.slice(0, tag.indexOf(":"))] || []).indexOf(tag) >= 0; },
          ticked: function (tag) { var k = tag.slice(0, tag.indexOf(":")); return !!(state.sel[k] && state.sel[k].has(tag)); },
          raw: rawText,
          anyFilter: activeCount() - (state.q ? 1 : 0) > 0
        });
      } catch (err) { complain(err); }
      if (round !== asks.round) return;
      asks.key = key;
      drawAsks(found);
    }, wait === undefined ? ASK_AFTER : wait);
  }

  // Each line in words, and its press: a quiet button. The words are put in as
  // text, never as markup, whatever the Library or the names hold.
  function drawAsks(found) {
    ui.asks.textContent = "";
    found.forEach(function (l) {
      var what = l.press.tick
        ? "show the works tagged " + nameOf(l.press.tick) + (l.press.search ? ", searching " + l.press.search : "")
        : "search " + l.press.search;
      ui.asks.appendChild(el("p", { class: "pv-lib-ask", "data-kind": l.kind }, [
        l.text + " ",
        el("button", { type: "button", class: "pv-lib-link pv-lib-askpress", text: "Use This",
          title: what.charAt(0).toUpperCase() + what.slice(1),
          "aria-label": "Use this: " + what, onclick: function (ev) { press(l.press, ev); } })
      ]));
    });
  }

  // A press writes an ordinary search (and may tick a filter), so that Copy
  // Link to This View, Screen These Works and the Research Log hold exactly
  // what is searched.
  function press(p, ev) {
    state.typed = state.q = p.search;
    ui.search.value = p.search;
    sayUnreadable("");
    if (p.tick) {
      var k = p.tick.slice(0, p.tick.indexOf(":"));
      if (state.sel[k]) state.sel[k].add(p.tick);
      if (ui.groups[k]) ui.groups[k].open = true;
    }
    state.asked = true;
    refresh(true);
    if (ev && ev.detail === 0) ui.search.focus();    // by keyboard: back to the box
  }

  // ---------------------------------------------------------------- drawing what changes

  function current() { return sorted(works.filter(function (w) { return fits(w); })); }

  // "From" and "To" hold the years from the first to the last work that fits
  // everything else, and "To" begins at the year chosen in "From", so that no
  // two years leave nothing. What is chosen always stands in its list. A list is
  // written again only where its years changed.
  function offerYears(pool) {
    var first = Infinity, last = 0;
    pool.forEach(function (w) {
      if (w.year && w.year < first) first = w.year;
      if (w.year && w.year > last) last = w.year;
    });
    [[ui.from, first, state.from], [ui.to, Math.max(first, state.from || 0), state.to]].forEach(function (o) {
      var list = ui.years.filter(function (y) { return (y >= o[1] && y <= last) || y === o[2]; });
      if (o[2] && list.indexOf(o[2]) < 0) list = list.concat(o[2]).sort();
      if (o[0].dataset.years !== list.join()) {
        o[0].dataset.years = list.join();
        o[0].textContent = "";
        o[0].appendChild(el("option", { value: "", text: "Any" }));
        list.forEach(function (y) { o[0].appendChild(el("option", { value: y, text: y })); });
      }
      o[0].value = o[2] || "";
    });
  }

  function refresh(restart) {
    if (restart) shown = PAGE_SIZE;
    var list = current();

    // the controls show the state
    if (document.activeElement !== ui.search) ui.search.value = state.typed;
    if (document.activeElement !== ui.name) ui.name.value = state.name;
    if (document.activeElement !== ui.surname) ui.surname.value = state.surname;
    ui.sort.value = state.sort;
    ui.oa.checked = state.oa;

    // the count next to each choice: works that fit everything else
    var pools = {};
    function pool(k) { return pools[k] || (pools[k] = works.filter(function (w) { return fits(w, k); })); }
    // The works are gone through once for each filter, and every choice of that filter
    // is counted on the way. (Going through them once for each choice took half a
    // second with thousands of journals in the list, at every click and every letter typed.)
    var tallies = {};
    function tally(k) {
      if (tallies[k]) return tallies[k];
      var t = Object.create(null), p = pool(k), i, j, v;
      for (i = 0; i < p.length; i++) {
        v = p[i].values[k];
        for (j = 0; j < v.length; j++) if (v.indexOf(v[j]) === j) t[v[j]] = (t[v[j]] || 0) + 1;
      }
      return (tallies[k] = t);
    }
    ui.options.forEach(function (o) {
      var n = tally(o.key)[o.value] || 0;
      var on = state.sel[o.key].has(o.value);
      o.box.checked = on;
      o.box.disabled = n === 0 && !on;
      if (o.shown !== n) { o.shown = n; o.count.textContent = thousands(n); }
      o.row.classList.toggle("is-empty", n === 0 && !on);
    });
    // the two long lists are narrowed after the counts, not before
    Object.keys(ui.narrow).forEach(narrow);
    if (ui.from) offerYears(state.from || state.to ? pool("year") : list);
    var free = pool("oa").filter(function (w) { return w.e.oa; }).length;
    ui.oaCount.textContent = free;
    ui.oa.disabled = free === 0 && !state.oa;
    ui.oaRow.classList.toggle("is-empty", free === 0 && !state.oa);

    // the list
    ui.list.textContent = "";
    list.slice(0, shown).forEach(function (w) { ui.list.appendChild(drawWork(w)); });
    var left = list.length - Math.min(shown, list.length);
    ui.more.hidden = left <= 0;
    ui.more.textContent = "Show " + Math.min(PAGE_SIZE, left) + " More";
    ui.empty.hidden = list.length > 0;

    // the line above the list
    var active = activeCount();
    ui.count.textContent = list.length === works.length
      ? plural(works.length, "work", "works")
      : thousands(list.length) + " of " + plural(works.length, "work", "works");
    ui.clear.hidden = active === 0;
    ui.tools.hidden = list.length === 0;
    ui.pending.hidden = !(state.q && (textState === "idle" || textState === "loading"));
    if (!ui.bib.hasAttribute("data-busy")) {
      ui.bib.disabled = !list.some(function (w) { return bibLive(w.e); });
    }
    ui.filtersTitle.textContent = active ? "Filters (" + active + " in use)" : "Filters";

    writeAddress();
    askLater();
  }

  // ---------------------------------------------------------------- start

  function fail() {
    root.textContent = "";
    var p = el("p", null, ["The Library could not be loaded. Reload the page in a moment."]);
    if (ZOTERO) {
      p.appendChild(document.createTextNode(" The full list is also in the "));
      p.appendChild(el("a", { href: ZOTERO, target: "_blank", rel: "noopener" }, ["Populi", el("em", { text: "Verse" }), " Library group on Zotero"]));
      p.appendChild(document.createTextNode("."));
    }
    root.appendChild(el("div", { class: "pv-lib-message" }, [p]));
  }

  root.appendChild(el("p", { class: "pv-lib-loading", text: "Loading the Library\u2026" }));

  function getJSON(url) {
    return fetch(url, { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status + " for " + url); return r.json(); });
  }

  function start(data) {
    prepare(data);
    readAddress();
    build();
    refresh(true);
    if (state.typed && !state.q) sayUnreadable(reading(state.typed).error);
    window.addEventListener("popstate", function () {
      readAddress();
      sayUnreadable(state.typed && !state.q ? reading(state.typed).error : "");
      refresh(true);
    });
  }

  function complain(err) { if (window.console) console.error("PopuliVerse Library:", err); }

  getJSON(SOURCE)
    .then(function (data) {
      if (TEXT) textState = "idle";                 // fetched when a visitor first needs it
      start(data);
      // A visitor who arrives on a search or filter link is about to search, so the
      // text is worth having right away; otherwise nothing is downloaded until asked.
      if (TEXT && state.q) needText();
    })
    .catch(function (err) {
      complain(err);
      if (!FULL || FULL === SOURCE) { fail(); return; }
      // the light list did not come: the complete file still holds everything
      textState = "none";
      root.textContent = "";
      root.appendChild(el("p", { class: "pv-lib-loading", text: "Loading the Library\u2026" }));
      getJSON(FULL).then(start).catch(function (err2) { complain(err2); fail(); });
    });
})();
