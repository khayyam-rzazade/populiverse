/* PopuliVerse Library: the page that lists the works.
 *
 * The first works stand in the page itself (scripts/make_library.py writes them
 * at every build), so a reader sees them at once and nothing is fetched for them.
 * Behind them the page fetches one light file, front/rows.json: every work in
 * short. From then on it searches, filters and draws the list by itself. The
 * rest comes only when it is asked for: the abstract, the citation and the
 * BibTeX of a work in a small part of 100 works, and all abstracts when a reader
 * goes to search. It uses no outside library and loads nothing from any other
 * server.
 *
 * What a visitor can do:
 *   - search in titles, authors, journals, abstracts and tags, with AND, OR,
 *     NOT, brackets, phrases and fields (search.js reads the string);
 *   - narrow by the name and the surname of an author or an editor;
 *   - filter by approach, topic, region, country, method, type, year, journal
 *     and open access (inside one group the choices add up; across groups a
 *     work must fit all of them), and take each choice back by its chip;
 *   - open the abstract or the ready-made citation of a work, copy the citation
 *     or the BibTeX, or download the works shown as BibTeX or CSV;
 *   - copy a link that reopens the page with the same search and filters;
 *   - give the address of their own library's link resolver once, and find
 *     each work there (Find It at My Library, ../workspace/findit.js);
 *   - read, under the box, what the words typed also find or miss, and
 *     rewrite the search with one press (The Box Asks, ask.js).
 *
 * The filters live in the page address, for example
 *   library/?approach=ideational&topic=foreign-policy,government&from=2015
 *
 * What moves at the top of the page (the dots, the numbers, the cards) is in
 * library-front.js. This file tells it what the list shows ("pv-lf:view").
 */
(function () {
  "use strict";

  // ---------------------------------------------------------------- one work, as a row
  //
  // The words of a row, made from a work. The same as in scripts/make_library.py,
  // function for function: the rows that stand in the page and the rows drawn
  // here are the same, letter for letter (scripts/test_library_front.js). Every
  // word of the Library goes through esc(), so none can ever become markup.

  var ROW_KEYS = ["approach", "topic", "region", "country", "method"];
  var SHORT = { approach: "Approach", topic: "Topic", region: "Region", country: "Country", method: "Method" };

  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // The few codes a citation of Zotero carries, read as signs.
  function unesc(s) {
    return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'")
            .replace(/&nbsp;/g, "\u00a0").replace(/&amp;/g, "&");
  }

  // A citation in plain words, without its marks of italics, for places that
  // show words only.
  function plainWords(marked) {
    return unesc(String(marked || "").replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
  }

  // A work's web address comes from Zotero. Everything the page links to must be
  // an ordinary web address: anything else (a "javascript:" address, say) is shown
  // as plain text instead of as a link, so that a bad entry can never become a
  // link that does something when it is clicked.
  function webAddress(url) {
    if (typeof url !== "string") return "";
    var clean = url.trim();
    return /^https?:\/\//i.test(clean) ? clean : "";
  }

  function outLink(url, shown) { return "<a href=\"" + esc(url) + "\" target=\"_blank\" rel=\"noopener\">" + shown + "</a>"; }

  function linked(text) {
    var re = /https?:\/\/[^\s<>"]+/g, last = 0, out = "", m, url;
    while ((m = re.exec(text))) {
      url = m[0].replace(/[.,;:)]+$/, "");
      out += esc(text.slice(last, m.index)) + outLink(url, esc(url));
      last = m.index + url.length;
    }
    return out + esc(text.slice(last));
  }

  // The Library's ready-made citation. Only italics, bold, superscript and
  // subscript are kept; web addresses become links.
  var KEPT = { i: "i", em: "i", b: "b", strong: "b", sup: "sup", sub: "sub" };
  function citationHTML(e, cite) {
    var marked = cite || esc(e.title), re = /<(\/?)([A-Za-z0-9]+)[^>]*>/g, last = 0, out = "", m, tag, url;
    while ((m = re.exec(marked))) {
      out += linked(unesc(marked.slice(last, m.index)));
      tag = KEPT[m[2].toLowerCase()];
      if (tag) out += "<" + m[1] + tag + ">";
      last = m.index + m[0].length;
    }
    out += linked(unesc(marked.slice(last)));
    if (!/https?:\/\//.test(marked) && e.url) {
      url = webAddress(e.url);
      out += " " + (url ? outLink(url, esc(url)) : esc(e.url));
    }
    return out;
  }

  function citeBox(e, cite) {
    return "<p>" + citationHTML(e, cite) + "</p><p><button type=\"button\" class=\"pv-lf-line\" data-copy-cite=\"" + e.id + "\">Copy Citation</button></p>";
  }

  // The authors in full up to three, then "et al."; editors are marked.
  function peopleLine(e) {
    var own = e.authors && e.authors.length, who = own ? e.authors : e.editors || [];
    var names = who.map(function (p) { return [p.given, p.family].filter(Boolean).join(" "); });
    if (!names.length) return "";
    var line = names.length === 1 ? names[0]
      : names.length <= 3 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1]
      : names.slice(0, 3).join(", ") + " et al.";
    return line + (own ? "" : names.length === 1 ? " (ed.)" : " (eds.)");
  }

  var KEEP_ROOM = "<span class=\"pv-keep\" data-keep-static=\"\" aria-hidden=\"true\"><button type=\"button\" class=\"pv-keep-b\">Save</button>" +
    "<span class=\"pv-keep-dot\">\u00b7</span><button type=\"button\" class=\"pv-keep-b\">Note</button></span>";

  // One work. "year" says whether the year stands large at the left; "more" is
  // what is known of the work beyond the list, its abstract and its citation; "on"
  // says of a tag whether its filter is switched on.
  function rowHTML(e, label, year, more, on) {
    var id = e.id, who = peopleLine(e), facts = who ? [esc(who)] : [], cite = more.citation;
    var nameOf = function (t) { return esc(label[t] || t); };
    if (e.container) {
      facts.push("<i>" + esc(e.container) + "</i>" + (e.volume ? " " + esc(e.volume) : "") + (e.issue ? "\u00a0(" + esc(e.issue) + ")" : ""));
    } else if (e.publisher) facts.push(esc(e.publisher));
    var url = webAddress(e.url) || (e.doi ? "https://doi.org/" + e.doi : "");

    // What "Save" and "Note" keep: the work, under the Library's own id. keep.js
    // reads these marks at the press and puts its two buttons at the right of the
    // row. The line the shelf shows is the citation in plain words; the citation
    // itself, with its marks of italics, goes in a mark of its own, from which
    // Write builds its reference list. "extra" is the short form a cite shows in
    // a draft, "Mudde 2004".
    var out = "<li class=\"pv-lf-row\" id=\"work-" + id + "\" data-keep-kind=\"work\" data-keep-ref=\"" + id + "\"";
    if (cite) out += " data-keep-title=\"" + esc(plainWords(cite).slice(0, 600)) + "\" data-keep-cite=\"" + esc(cite.slice(0, 2000)) + "\"";
    out += " data-keep-url=\"" + esc(url) + "\" data-keep-extra=\"" + esc([e.byline, e.year].filter(Boolean).join(" ").slice(0, 300)) + "\"";
    if (e.year) out += " data-keep-year=\"" + e.year + "\"";
    if (e.has_abstract) out += " data-keep-abstract=\"abs-" + id + "\"";

    out += "><p class=\"pv-lf-when\">" + (year && e.year ? e.year : "") + "</p><div class=\"pv-lf-work\"><h3 class=\"pv-lf-title\">"
      + (url ? outLink(url, esc(e.title)) : esc(e.title))
      + (e.type === "type:article" ? "" : " <span class=\"pv-lf-kind\">" + esc(label[e.type] || "") + "</span>") + "</h3>"
      + "<p class=\"pv-lf-facts\"><span class=\"pv-lf-fy\">" + (e.year || "") + (e.year && facts.length ? " \u00b7 " : "") + "</span>" + facts.join(" \u00b7 ") + "</p>";

    var tags = ROW_KEYS.map(function (k) {
      if (!e[k] || !e[k].length) return "";
      return "<p class=\"is-" + k + "\"><span>" + SHORT[k] + "</span>" + e[k].map(function (t) {
        var is = on ? on(k, t) : false;
        return "<button type=\"button\" data-tag=\"" + esc(t) + "\" aria-pressed=\"" + (is ? "true" : "false") + "\" title=\""
          + (is ? "Remove this filter: " : "Show only: ") + nameOf(t) + "\">" + nameOf(t) + "</button>";
      }).join(", ") + "</p>";
    }).join("");
    if (tags) out += "<div class=\"pv-lf-tags\">" + tags + "</div>";

    var door = function (what, name) {
      return "<button type=\"button\" class=\"pv-lf-quiet\" data-door=\"" + what + "\" aria-expanded=\"false\" aria-controls=\"" + what + "-" + id + "\">" + name + "</button>";
    };
    out += "<p class=\"pv-lf-doors\">" + (e.has_abstract ? door("abs", "Abstract") : "") + door("cite", "Citation")
      + (e.has_bibtex ? "<button type=\"button\" class=\"pv-lf-quiet\" data-bib=\"" + id + "\">Copy BibTeX</button>" : "") + "</p>";
    if (e.has_abstract) out += "<div class=\"pv-lf-open\" id=\"abs-" + id + "\" hidden>" + (more.abstract ? "<p>" + esc(more.abstract) + "</p>" : "") + "</div>";
    out += "<div class=\"pv-lf-open is-cite\" id=\"cite-" + id + "\" hidden>" + (cite ? citeBox(e, cite) : "") + "</div></div>";
    // The room of "Save" and "Note" is kept from the start: the two buttons
    // stand in the row unseen until keep.js puts its own in their place, so
    // that no row grows a moment after it is shown (make_library.py writes the
    // same letters for the first works; library-front.css hides them).
    return out + "<div class=\"pv-lf-acts\" data-keep-tools=\"\">" + (e.oa ? "<span class=\"pv-lf-oa\">Open Access</span>" : "") + KEEP_ROOM + "</div></li>";
  }

  // ---------------------------------------------------------------- the light file
  //
  // front/rows.json holds the works in groups of 1,000, field by field, which is
  // the lightest way to send them. This makes the works of one group whole again,
  // as library-list.json holds them, but for the citation and the address at
  // Zotero (scripts/make_library.py, short_row, says what is left out and when).
  // "place" is the work's place in the author order.

  function unpack(head, group) {
    var col = {}, since = Date.parse(head.since), out = [];
    head.fields.forEach(function (f, i) { col[f] = group[i]; });
    function people(flat) {
      var list = [], i;
      for (i = 0; flat && i < flat.length; i += 2) list.push({ family: flat[i], given: flat[i + 1] });
      return list;
    }
    function shortName(who) {
      return !who.length ? "" : who.length === 1 ? who[0].family : who.length === 2 ? who[0].family + " and " + who[1].family : who[0].family + " et al.";
    }
    for (var i = 0; i < col.id.length; i++) {
      var authors = people(col.authors[i]), editors = people(col.editors[i]), doi = col.doi[i], year = col.year[i], d = col.date[i];
      var tags = col.tags[i], marks = col.marks[i], added = col.added[i];
      var e = {
        id: col.id[i], type: head.names[tags[0]], title: col.title[i], authors: authors, editors: editors,
        byline: col.byline[i] === 0 ? shortName(authors.length ? authors : editors) : col.byline[i],
        year: year, date: d === 0 ? String(year) : typeof d === "string" ? year + "-" + d : d[0],
        container: col.container[i], publisher: col.publisher[i], volume: col.volume[i], issue: col.issue[i], pages: col.pages[i],
        doi: doi, url: col.url[i] === 0 ? (doi ? "https://doi.org/" + doi : "") : col.url[i],
        approach: [], topic: [], region: [], country: [], method: [],
        oa: !!(marks & 1),
        added: typeof added === "number" ? new Date(since + added * 1000).toISOString().replace(".000Z", "Z") : added,
        has_abstract: !!(marks & 2), has_bibtex: !!(marks & 4)
      };
      for (var j = 1; j < tags.length; j++) { var t = head.names[tags[j]]; e[t.slice(0, t.indexOf(":"))].push(t); }
      out.push({ e: e, place: col.place[i] });
    }
    return out;
  }

  // The lines of a light file: its head, and each group as the text it stands in.
  // Each line is read by itself, so that the page never stands still for the
  // whole file.
  function linesOf(text, name) {
    var end = text.indexOf("\n"), first = text.slice(0, end), tail = ",\"" + name + "\":[", lines = text.slice(end + 1).split("\n");
    if (first.slice(0, 8) !== "{\"head\":" || first.slice(-tail.length) !== tail) throw new Error("the file is not laid out as expected");
    return { head: JSON.parse(first.slice(8, -tail.length)),
             groups: lines.filter(function (l) { return l.charAt(0) === "["; }).map(function (l) { return l.charAt(l.length - 1) === "," ? l.slice(0, -1) : l; }) };
  }

  // Newest first, by the full date. A work that gives only its year stands after
  // the dated ones of that year. Then the author order ("order").
  function newestFirst(a, b) {
    var da = a.e.date || "", db = b.e.date || "", fa = da.length === 10, fb = db.length === 10;
    return (b.e.year || -9999) - (a.e.year || -9999) || (fa === fb ? 0 : fa ? -1 : 1) || (fa && da !== db ? (da < db ? 1 : -1) : 0) || a.order - b.order;
  }

  // The orders. "Oldest first" is the mirror of "Newest first"; a work without a
  // year stands last in both.
  var ORDERS = {
    newest: function (a, b) { return a.pos - b.pos; },
    oldest: function (a, b) { return (a.year ? 0 : 1) - (b.year ? 0 : 1) || b.pos - a.pos; },
    author: function (a, b) { return a.order - b.order; },
    added:  function (a, b) { return (b.e.added || "").localeCompare(a.e.added || "") || a.order - b.order; }
  };

  // The test reads the functions above with node alone; the rest needs a page.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { rowHTML: rowHTML, unpack: unpack, linesOf: linesOf, newestFirst: newestFirst, ORDERS: ORDERS, plainWords: plainWords, citationHTML: citationHTML };
    return;
  }

  // ---------------------------------------------------------------- the page

  var root = document.getElementById("library-app");
  var rowsAt = document.getElementById("pv-lf-rows");
  if (!root || !rowsAt) return;

  var html = document.documentElement;
  function byMark(id) { return document.getElementById(id); }
  function say(name) { return root.getAttribute("data-" + name) || ""; }

  // The files, all of this site:
  //   ROWS       every work in short, fetched once the page stands
  //   PARTS      the abstract, citation and BibTeX of 100 works each
  //   ABSTRACTS  every abstract, for the search
  //   SOURCE     the Library's own list with every citation: for the CSV file,
  //              Get This and Screen These Works, fetched at their press, and
  //              the way back if ROWS does not come
  //   TEXT       its abstracts and BibTeX entries: for Download BibTeX, and the
  //              way back for the two files above
  //   FULL       the one complete file, the last way back
  // The first three carry a mark of the build in their address, so that a page
  // never meets a file of another day.
  var MARK = "?v=" + (rowsAt.getAttribute("data-mark") || "");
  var ROWS = say("rows") + MARK, ABSTRACTS = say("abstracts") + MARK, PARTS = say("parts");
  var SOURCE = say("source") || "library.json", TEXT = say("text"), FULL = say("full"), ZOTERO = say("zotero");
  var PAGE_SIZE = 50;               // works drawn for a search or a filter; "Show 50 More" adds as many
  var FIRST = rowsAt.children.length;               // the works that stand in the page itself

  // The filter groups that come from taxonomy.yml.
  //   all: show every tag, even with no work yet
  var GROUPS = [
    { key: "approach", all: true  },
    { key: "topic",    all: true  },
    { key: "region",   all: true  },
    { key: "country",  all: false },
    { key: "method",   all: true  },
    { key: "type",     all: true  }
  ];
  var TAG_KEYS = ["approach", "topic", "region", "country", "method", "type"];
  var SORTS = [
    ["default", "Default"],
    ["newest", "Newest first"],
    ["oldest", "Oldest first"],
    ["author", "Author, A to Z"],
    ["added",  "Recently added"]
  ];

  var meta = {};                    // the Library's own count and date of its last update
  var taxonomy = {};                // from the Library's files
  var label = {};                   // tag -> name shown
  var works = [];                   // the works, prepared for searching, in the author order
  var newest = [];                  // the same works, newest first
  var byId = {};                    // id of a work -> the work
  var known = {};                   // id of a work -> its abstract, citation and BibTeX, once they are here
  var partSize = 100;
  var ready = false, waitingFor = [];               // the works are here; what waits for them
  var failed = false;               // no file of works came
  var textState = "none";           // the abstracts of the search. "none": one file held everything. Else
                                    // "idle" (not asked for yet), then "loading", "ready" or "failed".
  var textWaiters = [];             // what to do as soon as the abstracts are here
  var state = { q: "", typed: "", name: "", surname: "", nameTerm: null, surnameTerm: null,
                sort: null, from: null, to: null, oa: false, sel: {}, asked: false };
  // state.q is the search the list shows; state.typed is what the box holds,
  // which differs only while it holds a string that cannot be read (batch 8, A1).
  // state.asked: the search was typed into the box or written by a press of
  // The Box Asks. Only then does the box ask: a search that comes in a link
  // (the site's own, or one a reader shared) is the choice of whoever made it.
  // state.sort: the order the reader chose; null is the view's own first order.
  var shown = FIRST;
  var view = [];                    // the works that fit, in their order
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

  function nextTurn(go) {
    if (!window.MessageChannel) { window.setTimeout(go, 0); return; }
    var c = new MessageChannel();
    c.port1.onmessage = function () { c.port1.close(); go(); };
    c.port2.postMessage(0);
  }

  // Goes through a long list in small steps, so that the page answers in between.
  function inSteps(n, each) {
    return new Promise(function (done, failed) {
      var i = 0;
      nextTurn(function go() {
        try {
          var until = performance.now() + 20;
          while (i < n && performance.now() < until) each(i++);
        } catch (err) { failed(err); return; }
        nextTurn(i < n ? go : done);
      });
    });
  }

  function get(url) {
    return fetch(url, { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status + " for " + url); return r; });
  }
  function getJSON(url) { return get(url).then(function (r) { return r.json(); }); }

  function complain(err) { if (window.console) console.error("PopuliVerse Library:", err); }

  // A file that is fetched once, when it is first needed. when(cb) runs cb as soon
  // as the file is here, or once it is clear that it will not come.
  function once(fetchIt) {
    var s = { state: "idle", waiting: [] };
    s.when = function (cb) {
      if (s.state === "ready" || s.state === "failed") { cb(); return; }
      s.waiting.push(cb);
      if (s.state === "loading") return;
      s.state = "loading";
      fetchIt().then(function () { s.state = "ready"; }, function (err) { complain(err); s.state = "failed"; })
        .then(function () { var w = s.waiting; s.waiting = []; w.forEach(function (f) { try { f(); } catch (err) { complain(err); } }); });
    };
    return s;
  }

  // ---------------------------------------------------------------- the works

  // One work, prepared for searching. "order" is its place in the author order,
  // "pos" its place in "Newest first".
  function prepare(e, order, pos) {
    var who = (e.authors || []).concat(e.editors || []);
    var people = who.map(function (p) {
      return [p.given, p.family].filter(Boolean).join(" ");
    });
    var tags = [].concat(e.approach || [], e.topic || [], e.region || [], e.country || [], e.method || []);
    var journal = (e.type === "type:article" || e.type === "type:book-review") ? (e.container || "") : "";
    var w = {
      e: e,
      order: order,
      pos: pos,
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
    w.text = e.abstract ? w.base + " " + searchFold(e.abstract) : w.base;
    works[order] = w;
    newest[pos] = w;
    byId[e.id] = w;
  }

  function setHead(head) {
    meta = head.meta || {};
    taxonomy = head.taxonomy || {};
    works = []; newest = []; byId = {}; lists = {};
    Object.keys(taxonomy).forEach(function (k) {
      (taxonomy[k].tags || []).forEach(function (t) { label[t.tag] = t.label; });
    });
  }

  // The light file: every work in short, newest first.
  function loadRows() {
    return get(ROWS).then(function (r) { return r.text(); }).then(function (text) {
      var file = linesOf(text, "groups"), pos = 0;
      setHead(file.head);
      partSize = file.head.part;
      return file.groups.reduce(function (before, line) {
        return before.then(function () {
          var group = unpack(file.head, JSON.parse(line)), from = pos;
          pos += group.length;
          return inSteps(group.length, function (i) { prepare(group[i].e, group[i].place, from + i); });
        });
      }, Promise.resolve()).then(function () {
        if (works.length !== pos || pos !== file.head.meta.count) throw new Error("the list is not whole: " + pos + " works");
      });
    });
  }

  // The Library's own list, or its one complete file: in the author order.
  function loadList(url) {
    return getJSON(url).then(function (data) {
      var list = data.entries || [];
      setHead(data);
      if (!list.length) throw new Error("no works in " + url);
      // the complete file does not say of a work whether it has an abstract; it holds it
      list.forEach(function (e) {
        if (e.has_abstract === undefined) { e.has_abstract = !!e.abstract; e.has_bibtex = !!e.bibtex; }
      });
      var places = list.map(function (e, i) { return { e: e, order: i }; }).sort(newestFirst), pos = [];
      places.forEach(function (p, i) { pos[p.order] = i; });
      return inSteps(list.length, function (i) { prepare(list[i], i, pos[i]); }).then(function () { return list; });
    });
  }

  // Runs cb once the works are here. Until then the page says that it is loading.
  function whenReady(cb) {
    if (ready) { cb(); return; }
    waitingFor.push(cb);
    html.classList.add("pv-lf-busy");
    load();
  }

  // ---------------------------------------------------------------- what comes only when asked for

  // Every citation (for the CSV file and Get This), and every BibTeX entry (for
  // Download BibTeX), from the Library's own files.
  var cites = once(function () {
    return getJSON(SOURCE).then(function (d) { d.entries.forEach(function (e) { if (byId[e.id]) byId[e.id].e.citation = e.citation; }); });
  });
  var texts = null;
  var bibs = once(function () {
    return getJSON(TEXT).then(function (d) {
      texts = d.text || {};
      works.forEach(function (w) { var t = texts[w.e.id]; if (t && t.bibtex) w.e.bibtex = t.bibtex; });
    });
  });

  // The abstract, the citation and the BibTeX of one work: from the page, or with
  // the part of 100 works it stands in. When a part does not come, the Library's
  // own two files answer.
  var parts = {};
  function moreOf(id) {
    var k = known[id] || {}, e = byId[id] ? byId[id].e : {};
    return { abstract: k.abstract || e.abstract || "", citation: k.citation || e.citation || "", bibtex: k.bibtex || e.bibtex || "" };
  }
  function whenMore(id, what, cb) {
    if (moreOf(id)[what]) { cb(); return; }
    whenReady(function () {
      var w = byId[id];
      if (!w || moreOf(id)[what]) { cb(); return; }
      var n = Math.floor(w.pos / partSize);
      if (!parts[n]) {
        parts[n] = once(function () {
          return getJSON(PARTS + ("00" + n).slice(n > 999 ? -4 : -3) + ".json" + MARK).then(function (d) {
            Object.keys(d).forEach(function (i) { known[i] = { abstract: d[i][0], citation: d[i][1], bibtex: d[i][2] }; });
            fillBoxes();
          });
        });
      }
      parts[n].when(function () {
        if (moreOf(id)[what]) { cb(); return; }
        if (what === "citation") { cites.when(cb); return; }
        bibs.when(function () {
          if (texts && texts[id]) known[id] = { abstract: texts[id].abstract, citation: moreOf(id).citation, bibtex: texts[id].bibtex };
          cb();
        });
      });
    });
  }

  // Fills the boxes of the works on the page whose words have come. An empty box
  // stays empty until it is opened. (For a reader of the Workspace a saved work
  // takes its abstract from its box: keep.js.)
  function fillBoxes() {
    Array.prototype.forEach.call(rowsAt.querySelectorAll(".pv-lf-open"), function (box) {
      if (box.firstChild && !box.hasAttribute("data-waits")) return;
      var id = box.id.slice(box.id.indexOf("-") + 1), m = moreOf(id), cite = box.classList.contains("is-cite"), w = byId[id];
      if (!w || !(cite ? m.citation : m.abstract)) return;
      box.removeAttribute("data-waits");
      box.innerHTML = cite ? citeBox(w.e, m.citation) : "<p>" + esc(m.abstract) + "</p>";
      if (!cite) return;
      var row = box.closest(".pv-lf-row");
      row.setAttribute("data-keep-title", plainWords(m.citation).slice(0, 600));
      row.setAttribute("data-keep-cite", m.citation.slice(0, 2000));
    });
  }

  // "Save" and "Note" stand on every row for every reader, and keep.js keeps a
  // work with the title and the citation its row carries. A row drawn from the
  // short list carries neither until the part of 100 works it stands in has
  // been fetched. So keep.js tells the page before it keeps a thing, and for
  // such a row the page asks it to wait until the citation is here and stands
  // on the row (claude/save-note-for-all-plan.md, part 4, point 6).
  document.addEventListener("pv:keep-card", function (ev) {
    var row = ev.target && ev.target.closest ? ev.target.closest(".pv-lf-row") : null;
    if (!row || !ev.detail || row.getAttribute("data-keep-cite")) return;
    var id = row.getAttribute("data-keep-ref");
    if (typeof Promise === "undefined") return;
    ev.detail.wait = new Promise(function (done) {
      whenMore(id, "citation", function () {
        var cite = moreOf(id).citation;
        // the row keep.js started from, and the row standing on the page now
        [row, byMark("work-" + id)].forEach(function (r) {
          if (!r || !cite || r.getAttribute("data-keep-cite")) return;
          r.setAttribute("data-keep-title", plainWords(cite).slice(0, 600));
          r.setAttribute("data-keep-cite", cite.slice(0, 2000));
        });
        done();
      });
    });
  });

  // The abstracts for the search. They come in the order of "Newest first", and
  // only the ones of the same day are taken. The way back is the Library's own
  // file. Someone who opens the Library, reads the list and leaves never
  // downloads them at all.
  function loadAbstracts() {
    return get(ABSTRACTS).then(function (r) { return r.text(); }).then(function (text) {
      var file = linesOf(text, "abstracts"), at = 0;
      if (file.head.count !== works.length || file.head.updated !== meta.updated) throw new Error("the abstracts are of another day");
      return file.groups.reduce(function (before, line) {
        return before.then(function () {
          var group = JSON.parse(line), from = at;
          at += group.length;
          return inSteps(group.length, function (i) { giveAbstract(newest[from + i], group[i]); });
        });
      }, Promise.resolve());
    }).catch(function (err) {
      complain(err);
      return getJSON(TEXT).then(function (d) {
        return inSteps(works.length, function (i) { var t = (d.text || {})[works[i].e.id]; giveAbstract(works[i], t && t.abstract); });
      });
    });
  }
  function giveAbstract(w, abstract) {
    if (!abstract) return;
    w.e.abstract = abstract; w.text = w.base + " " + searchFold(abstract); w.fields = null;
  }

  // The abstracts have arrived: the search covers them from now on.
  function attached() {
    textState = "ready";
    read.q = null;                                 // a search read before keeps no answer of the text before
    askWords(true);                                // the words of the Library now hold the abstracts
    flushWaiters();
    fillBoxes();
    if (state.q) refresh(false);                   // a search is on: its results now count the abstracts too
  }

  // Everything that was waiting for the abstracts and the BibTeX runs once, in order.
  function flushWaiters() {
    var waiting = textWaiters;
    textWaiters = [];
    waiting.forEach(function (cb) { try { cb(); } catch (err) { complain(err); } });
  }

  // Fetched the first time a visitor goes to search (which looks inside
  // abstracts), or arrives on a search.
  function needText() {
    if (!ready) { waitingFor.push(needText); load(); return; }
    if (textState !== "idle") return;
    textState = "loading";
    loadAbstracts().then(attached).catch(function (err) {
      complain(err);
      textState = "failed";
      flushWaiters();
      if (state.q) refresh(false);
    });
  }

  // Runs cb straight away if the text is settled; otherwise asks for the file and
  // runs cb once it has arrived (or once it is clear that it will not).
  function whenText(cb) {
    if (textState === "ready" || textState === "failed" || textState === "none") { cb(); return; }
    textWaiters.push(cb);
    needText();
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
    return el("div", null, [
      el("ul", null, lines.map(function (l) {
        return el("li", null, l.map(function (x) { return typeof x === "string" ? x : el("code", { text: x[0] }); }));
      })),
      el("p", null, [el("a", { href: "search-rules.html", text: "All the Rules" })])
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
    state.sort = SORTS.some(function (s) { return s[0] === p.get("sort"); }) ? p.get("sort") : null;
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
    if (state.sort === ownOrder()) state.sort = null;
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
    // an order is named whenever it is not the one the view has by itself
    if (order() !== ownOrder()) parts.push("sort=" + order());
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

  // The order a view has by itself: with a search or a filter on, newest first;
  // on the view the page opens with, the works that stand in the page and then
  // the newest ("Default").
  function ownOrder() { return activeCount() ? "newest" : "default"; }
  function order() { return state.sort && !(state.sort === "default" && activeCount()) ? state.sort : ownOrder(); }

  // Every work in one order. Each order is made once, when it is first asked for;
  // a view is then what fits of it, and nothing has to be sorted at each letter
  // typed.
  var firstIds = [];                // the works that stand in the page, in their places
  var lists = {};
  function allIn(how) {
    if (lists[how]) return lists[how];
    if (how === "author") return (lists[how] = works);
    if (how === "newest") return (lists[how] = newest);
    if (how !== "default") return (lists[how] = works.slice().sort(ORDERS[how]));
    var first = firstIds.map(function (id) { return byId[id]; }).filter(Boolean), there = new Set(first);
    return (lists[how] = first.concat(newest.filter(function (w) { return !there.has(w); })));
  }

  // ---------------------------------------------------------------- the rows

  function isOn(k, t) { return state.sel[k].has(t); }

  // The rows of the works from one place of the view to another. The year stands
  // large at the left once for each year, in the orders that go by year.
  function rowsHTML(from, to) {
    var byYear = order() !== "author" && order() !== "added", out = [];
    for (var i = from; i < Math.min(to, view.length); i++) {
      out.push(rowHTML(view[i].e, label, byYear && (i === 0 || view[i].e.year !== view[i - 1].e.year), moreOf(view[i].e.id), isOn));
    }
    return out.join("\n");
  }

  function drawRows() {
    rowsAt.classList.toggle("is-plain", order() === "author" || order() === "added");
    rowsAt.innerHTML = rowsHTML(0, shown);
    ownLibrary(0);
  }

  function addRows() {
    var from = Math.min(shown, view.length);
    shown += PAGE_SIZE;
    rowsAt.insertAdjacentHTML("beforeend", rowsHTML(from, shown));
    ownLibrary(from);
    countShown();
  }

  // Find It at My Library and Open Copy, once the reader has given the address of
  // their library's link resolver (batch 8, Part B).
  function ownLibrary(from) {
    if (!window.PVFindIt || !ready) return;
    Array.prototype.slice.call(rowsAt.children, from).forEach(function (row) {
      var doors = row.querySelector(".pv-lf-doors"), w = byId[row.getAttribute("data-keep-ref")];
      Array.prototype.forEach.call(doors.querySelectorAll(".pv-findit-link"), function (a) { doors.removeChild(a); });
      if (findBase && w) window.PVFindIt.links(findBase, w.e).forEach(function (a) { doors.appendChild(a); });
    });
  }

  // A press inside a row: a tag filters, "Abstract" and "Citation" open a box,
  // the rest copies. One box is open at a time, and what the reader pressed stays
  // where it is on the screen when a box above it closes.
  rowsAt.addEventListener("click", function (ev) {
    var b = ev.target.closest ? ev.target.closest("button") : null;
    if (!b || !rowsAt.contains(b)) return;
    var id = b.closest(".pv-lf-row").getAttribute("data-keep-ref"), tag = b.getAttribute("data-tag");
    if (tag) { whenReady(function () { fromList(function () { toggle(tag.slice(0, tag.indexOf(":")), tag); }); }); return; }
    if (b.hasAttribute("data-door")) { openBox(b, id); return; }
    if (b.hasAttribute("data-copy-cite")) { copyCitation(id, b); return; }
    if (b.hasAttribute("data-bib")) copyBibtex(id, b);
  });

  function openBox(door, id) {
    var what = door.getAttribute("data-door"), box = byMark(what + "-" + id), opening = box.hidden, before = door.getBoundingClientRect().top;
    Array.prototype.forEach.call(rowsAt.querySelectorAll("[data-door][aria-expanded=\"true\"]"), function (d) {
      d.setAttribute("aria-expanded", "false");
      byMark(d.getAttribute("aria-controls")).hidden = true;
    });
    if (opening) {
      box.hidden = false;
      door.setAttribute("aria-expanded", "true");
      if (!box.firstChild) {
        var cite = what === "cite";
        box.setAttribute("data-waits", "");
        box.appendChild(el("p", { text: cite ? "Loading\u2026" : "Loading the abstract\u2026" }));
        whenMore(id, cite ? "citation" : "abstract", function () {
          fillBoxes();
          if (box.hasAttribute("data-waits")) {
            box.textContent = "";
            box.appendChild(el("p", { text: cite ? "The Library could not be loaded. Reload the page in a moment."
                                                 : "The abstract could not be loaded. Reload the page in a moment." }));
          }
        });
      }
    }
    var moved = door.getBoundingClientRect().top - before;
    if (moved) window.scrollBy({ top: moved, behavior: "instant" });
  }

  // The citation goes to the clipboard as it stands, with its italics, and as
  // plain words for a place that takes no italics.
  function copyCitation(id, button) {
    var cite = moreOf(id).citation, plain = plainWords(cite);
    if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
      var kinds = { "text/plain": new Blob([plain], { type: "text/plain" }), "text/html": new Blob([cite], { type: "text/html" }) };
      navigator.clipboard.write([new ClipboardItem(kinds)]).then(function () { copied(button, "Copy Citation", "Copied"); },
        function () { copy(plain, button, "Copy Citation", "Copied"); });
      return;
    }
    copy(plain, button, "Copy Citation", "Copied");
  }

  function copyBibtex(id, button) {
    if (button.hasAttribute("data-busy")) return;
    if (!moreOf(id).bibtex) {
      button.disabled = true;
      button.setAttribute("data-busy", "1");
      button.textContent = "Loading\u2026";
    }
    whenMore(id, "bibtex", function () {
      var bib = moreOf(id).bibtex;
      button.removeAttribute("data-busy");
      button.textContent = "Copy BibTeX";
      button.disabled = !bib;                       // off only once the BibTeX is known not to come
      if (bib) copy(bib, button, "Copy BibTeX", "BibTeX copied");
    });
  }

  // ---------------------------------------------------------------- copy and download

  function copied(button, idle, msg) {
    button.textContent = msg;
    ui.status.textContent = msg;
    window.setTimeout(function () { button.textContent = idle; }, 2200);
  }

  function copy(text, button, idle, done) {
    function say(msg) { copied(button, idle, msg); }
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
                 e.type ? nameOf(e.type) : "", e.oa ? "yes" : "", plainWords(e.citation)].map(cell).join(","));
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
    ui.search.value = ""; ui.name.value = ""; ui.surname.value = "";
    sayUnreadable("");
    setPeople("", "");
    state.sel = emptySelection();
    refresh(true);
  }

  // A change made inside the list (the band of filters, a chip, a tag): the band
  // stays where the reader sees it, though the cards above the list come and go.
  // A reader who has gone down the list is brought to the first works of the new
  // view, which begin right under the band.
  function fromList(change) {
    var before = ui.band.getBoundingClientRect(), deep = ui.view.getBoundingClientRect().top < before.bottom - 1;
    change();
    var now = ui.band.getBoundingClientRect();
    var by = deep ? ui.view.getBoundingClientRect().top - now.height : now.top - before.top;
    if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: "instant" });
  }

  // ---------------------------------------------------------------- the filters

  function optionRow(k, value, text) {
    var id = "f-" + k + "-" + String(value).replace(/[^A-Za-z0-9]+/g, "-");
    var box = el("input", { type: "checkbox", id: id, onchange: function () { fromList(function () { toggle(k, value); }); } });
    var count = el("span", { class: "pv-lf-opt-n" });
    var row = el("li", null, [el("label", { for: id }, [box, el("span", { class: "pv-lf-opt-name", text: text }), count])]);
    return { key: k, value: value, text: text, row: row, box: box, count: count };
  }

  // Countries and journals run to hundreds of choices, the journals to well over a
  // thousand. Each of those two lists gets a box to type in, and until a word is typed
  // it shows only the choices with the most works, with "Show all" underneath.
  var NARROW_TOP = 20;

  function narrowed(key, noun, listEl, options) {
    var id = "pv-narrow-" + key;
    var input = el("input", { type: "search", id: id, autocomplete: "off", spellcheck: "false",
                              placeholder: "Type to narrow" });
    var more = el("button", { type: "button", class: "pv-lf-quiet pv-lf-all" });
    var none = el("p", { class: "pv-lf-nomatch", text: "Nothing matches.", hidden: true });
    var n = ui.narrow[key] = { q: "", all: false, input: input, more: more, none: none, options: options,
                               noun: noun, Noun: noun.charAt(0).toUpperCase() + noun.slice(1) };
    var timer = null;
    input.addEventListener("input", function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { n.q = fold(input.value.trim()); narrow(key); }, 150);
    });
    more.addEventListener("click", function () { n.all = !n.all; narrow(key); });
    return el("div", { class: "pv-lf-long" }, [
      el("div", { class: "pv-lf-narrow" }, [
        el("label", { for: id, class: "pv-fp-unseen", text: "Narrow the list of " + noun }), input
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
      n.more.textContent = "Show All " + thousands(n.options.length) + " " + n.Noun;
    }
    n.none.hidden = seen > 0;
  }

  // The choices of a filter are made when its button is first pressed: the
  // journals alone run to well over a thousand.
  function fillPanel(g) {
    var key = g.key, panel = g.panel, spec = GROUPS.filter(function (x) { return x.key === key; })[0];
    g.filled = true;
    panel.textContent = "";
    if (key === "year") {
      ui.years = Array.from(new Set(works.map(function (w) { return w.year; }).filter(Boolean))).sort();
      ui.from = el("select", { id: "pv-lib-from", onchange: function () {
        fromList(function () {
          state.from = parseInt(ui.from.value, 10) || null;
          // "To" never ends before "From" begins: a year that no longer fits goes back to "Any"
          if (state.from && state.to && state.to < state.from) state.to = null;
          refresh(true);
        });
      } });
      ui.to = el("select", { id: "pv-lib-to", onchange: function () { fromList(function () { state.to = parseInt(ui.to.value, 10) || null; refresh(true); }); } });
      panel.appendChild(el("div", { class: "pv-lf-from-to" }, [
        el("div", null, [el("label", { for: "pv-lib-from", text: "From" }), ui.from]),
        el("div", null, [el("label", { for: "pv-lib-to", text: "To" }), ui.to])
      ]));
      return;
    }
    if (key === "oa") {
      ui.oa = el("input", { type: "checkbox", id: "f-oa", onchange: function () { fromList(function () { state.oa = ui.oa.checked; refresh(true); }); } });
      ui.oaCount = el("span", { class: "pv-lf-opt-n" });
      ui.oaRow = el("li", null, [el("label", { for: "f-oa" }, [ui.oa, el("span", { class: "pv-lf-opt-name", text: "Free to read" }), ui.oaCount])]);
      panel.appendChild(el("ul", { class: "pv-lf-options" }, [ui.oaRow]));
      return;
    }
    var inWords = new Intl.Collator().compare, choices;
    if (key === "journal") {
      choices = Array.from(new Set(works.map(function (w) { return w.journal; }).filter(Boolean))).sort(inWords)
        .map(function (j) { return { tag: j, label: j }; });
    } else {
      choices = (taxonomy[key] && taxonomy[key].tags) || [];
      if (!spec.all) {
        var used = new Set();
        works.forEach(function (w) { w.values[key].forEach(function (t) { used.add(t); }); });
        choices = choices.filter(function (t) { return used.has(t.tag); }).sort(function (a, b) { return inWords(a.label, b.label); });
      }
    }
    var list = el("ul", { class: "pv-lf-options" });
    g.options = choices.map(function (t) { var o = optionRow(key, t.tag, t.label); list.appendChild(o.row); return o; });
    panel.appendChild(key === "country" ? narrowed("country", "countries", list, g.options)
                    : key === "journal" ? narrowed("journal", "journals", list, g.options) : list);
  }

  // The count next to each choice: works that fit everything else. The works are
  // gone through once for each filter that is open, and every choice of that
  // filter is counted on the way.
  function countPanel(g) {
    var key = g.key;
    var pool = works.filter(function (w) { return fits(w, key); });
    if (key === "year") { offerYears(pool); return; }
    if (key === "oa") {
      var free = pool.filter(function (w) { return w.e.oa; }).length;
      ui.oa.checked = state.oa;
      ui.oaCount.textContent = thousands(free);
      ui.oa.disabled = free === 0 && !state.oa;
      ui.oaRow.classList.toggle("is-empty", free === 0 && !state.oa);
      return;
    }
    var t = Object.create(null), i, j, v;
    for (i = 0; i < pool.length; i++) {
      v = pool[i].values[key];
      for (j = 0; j < v.length; j++) if (v.indexOf(v[j]) === j) t[v[j]] = (t[v[j]] || 0) + 1;
    }
    g.options.forEach(function (o) {
      var n = t[o.value] || 0;
      var on = state.sel[o.key].has(o.value);
      o.box.checked = on;
      o.box.disabled = n === 0 && !on;
      if (o.shown !== n) { o.shown = n; o.count.textContent = thousands(n); }
      o.row.classList.toggle("is-empty", n === 0 && !on);
    });
    narrow(key);                                   // the two long lists are narrowed after the counts, not before
  }

  // A press on a filter opens its choices and closes any other. Before the works
  // are here it says that they are loading.
  function openPanel(g, on) {
    Object.keys(ui.groups).forEach(function (k) {
      var o = ui.groups[k], is = on && o === g;
      o.open = is;
      o.panel.hidden = !is;
      o.button.setAttribute("aria-expanded", is ? "true" : "false");
    });
    if (!on) return;
    if (!ready) {
      g.panel.textContent = "Loading the Library\u2026";
      waitingFor.push(function () { if (g.open) { fillPanel(g); countPanel(g); placePanel(g); } });
      load();
    } else {
      if (!g.filled) fillPanel(g);
      countPanel(g);
    }
    placePanel(g);
  }

  // The choices stay inside the screen: to the left of the button's right edge
  // where there is no room at the right, and never lower than the window.
  function placePanel(g) {
    g.panel.classList.remove("is-left");
    if (narrowScreen.matches) { g.panel.style.maxHeight = ""; return; }
    if (g.panel.getBoundingClientRect().right > html.clientWidth - 8) g.panel.classList.add("is-left");
    g.panel.style.maxHeight = Math.max(200, window.innerHeight - g.panel.getBoundingClientRect().top - 12) + "px";
  }

  function closePanels() { openPanel(null, false); }

  // ---------------------------------------------------------------- what is picked

  // Each choice as a chip with a cross, in the reader's own words, and "Clear
  // Filters".
  function drawPicked() {
    var box = ui.picked;
    box.textContent = "";
    function chip(words, kind, off) {
      box.appendChild(el("span", { class: "pv-lf-chip" }, [
        kind && SHORT[kind] ? el("i", { class: "pv-lf-dot is-" + kind, "aria-hidden": "true" }) : null, el("span", { text: words }),
        el("button", { type: "button", "aria-label": "Remove this filter: " + words, text: "\u00d7", onclick: function () { fromList(function () { off(); refresh(true); }); } })
      ]));
    }
    if (state.q) chip("Search: " + state.q, "", function () { state.q = state.typed = ui.search.value = ""; state.asked = false; });
    if (state.nameTerm) chip("Name: " + state.name, "", function () { ui.name.value = ""; setPeople("", state.surname); });
    if (state.surnameTerm) chip("Surname: " + state.surname, "", function () { ui.surname.value = ""; setPeople(state.name, ""); });
    TAG_KEYS.forEach(function (k) {
      state.sel[k].forEach(function (t) { chip(nameOf(t), k, function () { state.sel[k].delete(t); }); });
    });
    state.sel.journal.forEach(function (j) { chip(j, "", function () { state.sel.journal.delete(j); }); });
    if (state.from || state.to) {
      chip("Year: " + (state.from && state.to ? (state.from === state.to ? state.from : state.from + " to " + state.to) : state.from ? "from " + state.from : "to " + state.to),
        "", function () { state.from = state.to = null; });
    }
    if (state.oa) chip("Free to read", "", function () { state.oa = false; });
    if (box.firstChild) box.appendChild(ui.clear);
    box.hidden = !box.firstChild;
  }

  // ---------------------------------------------------------------- the parts of the page (once)
  //
  // The search box, the filters, the tools and the first works stand in the page
  // already. Here they come to life.

  var narrowScreen = window.matchMedia("(max-width: 991.98px)");

  function build() {
    ui.narrow = {};
    ui.band = byMark("pv-lf-band");
    ui.view = root.querySelector(".pv-lf-view");
    ui.count = byMark("pv-lf-total");
    ui.count.tabIndex = -1;                          // a press at the top with the keyboard leads here
    ui.picked = byMark("pv-lf-picked");
    ui.tools = byMark("pv-lf-tools");
    ui.more = byMark("pv-lf-more");
    ui.shown = byMark("pv-lf-shown");
    ui.empty = byMark("pv-lf-none");
    ui.wait = byMark("pv-lf-wait");
    ui.status = el("span", { class: "pv-fp-unseen", role: "status", "aria-live": "polite" });
    root.appendChild(ui.status);
    ui.clear = el("button", { type: "button", class: "pv-lf-quiet", text: "Clear Filters", onclick: function () { fromList(clearAll); } });

    // ---- the search box
    ui.search = byMark("pv-lib-q");
    ui.searchSaid = el("p", { class: "pv-lf-unread", id: "pv-lib-q-said", role: "status", "aria-live": "polite", hidden: true });
    // The Box Asks: its lines stand under the box, apart from the line above,
    // since they are not errors. A screen reader hears them politely.
    ui.asks = el("div", { class: "pv-lib-asks", role: "status", "aria-live": "polite" });
    // Shown only while someone searches before the abstracts have arrived, so that a
    // count that grows a moment later does not look like a fault.
    ui.pending = el("p", { class: "pv-lf-pending", hidden: true,
                           text: "Searching titles, authors, journals and tags. Abstracts are still loading\u2026" });
    [ui.searchSaid, ui.asks, ui.pending].forEach(function (n) { byMark("pv-lf-said").appendChild(n); });
    var timer = null;
    ui.search.addEventListener("focus", needText);   // the search looks inside abstracts
    ui.search.addEventListener("input", function () {
      window.clearTimeout(timer);
      dropAsks();                                    // typing on drops the lines at once
      timer = window.setTimeout(function () { whenReady(typedSearch); }, 180);
    });
    function typedSearch() {
      state.typed = ui.search.value.trim();
      if (state.typed) needText();
      var r = reading(state.typed);
      if (state.typed && r.error) { sayUnreadable(r.error); return; }   // the list stays as it was
      sayUnreadable("");
      state.q = state.typed;
      state.asked = true;
      refresh(true);
    }
    // Enter, or the button beside the box, goes to the works found
    function toWorks() {
      window.clearTimeout(timer);
      whenReady(function () { if (state.typed !== ui.search.value.trim()) typedSearch(); if (state.q) goToList(); });
    }
    ui.search.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); toWorks(); } });
    byMark("pv-lf-go").addEventListener("click", function () { if (ui.search.value.trim()) toWorks(); else ui.search.focus(); });

    // ---- "How to Search" and "Search by Name", under the box
    var howDoor = byMark("pv-lf-howto-door"), howBox = null;
    howDoor.setAttribute("role", "button");
    howDoor.setAttribute("aria-expanded", "false");
    howDoor.addEventListener("click", function (ev) {
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
      ev.preventDefault();
      if (!howBox) {
        howBox = howToSearch();
        howBox.className = "pv-lf-howto";
        howBox.hidden = true;
        howDoor.parentNode.parentNode.insertBefore(howBox, howDoor.parentNode.nextSibling);
      }
      howBox.hidden = !howBox.hidden;
      howDoor.setAttribute("aria-expanded", howBox.hidden ? "false" : "true");
    });
    howDoor.addEventListener("keydown", function (ev) { if (ev.key === " ") { ev.preventDefault(); howDoor.click(); } });

    // The Name and the Surname boxes. They need the list only, so they work before
    // the abstracts have arrived. What a box holds is handed over with every letter,
    // and only the redrawing waits. So a filter ticked in the same instant redraws
    // with the name in it, and never empties a box that was just typed in.
    ui.names = byMark("pv-lf-names");
    ui.name = byMark("pv-lib-name");
    ui.surname = byMark("pv-lib-surname");
    ui.namesDoor = byMark("pv-lf-names-door");
    ui.namesDoor.addEventListener("click", function () {
      showNames(ui.names.hidden);
      if (!ui.names.hidden) ui.name.focus();
    });
    var nameTimer = null;
    [ui.name, ui.surname].forEach(function (box) {
      box.addEventListener("input", function () {
        window.clearTimeout(nameTimer);
        if (ready) setPeople(ui.name.value.trim(), ui.surname.value.trim());
        nameTimer = window.setTimeout(function () {
          whenReady(function () { setPeople(ui.name.value.trim(), ui.surname.value.trim()); refresh(true); });
        }, 180);
      });
    });

    // ---- the order: at the head of the list, and beside "Filters" on a phone
    ui.sorts = [byMark("pv-lib-sort"), byMark("pv-lib-sort-2")];
    ui.sorts.forEach(function (s) {
      s.addEventListener("change", function () {
        var chosen = s.value;
        whenReady(function () { fromList(function () { state.sort = chosen === ownOrder() ? null : chosen; refresh(true); }); });
      });
    });

    // ---- the band of filters
    ui.groups = {};
    Array.prototype.forEach.call(ui.band.querySelectorAll(".pv-lf-f"), function (f) {
      var g = { key: f.getAttribute("data-group"), button: f.querySelector("button"), panel: f.querySelector(".pv-lf-panel-f"), options: [] };
      ui.groups[g.key] = g;
      g.button.addEventListener("click", function () { openPanel(g, !g.open); });
    });
    ui.filters = byMark("pv-lf-filters");
    ui.filtersTitle = ui.filters.querySelector("span");
    function showBand(on) {
      ui.band.classList.toggle("is-open", on);
      ui.filters.setAttribute("aria-expanded", on ? "true" : "false");
      if (!on) closePanels();
    }
    ui.filters.addEventListener("click", function () { showBand(!ui.band.classList.contains("is-open")); });
    document.addEventListener("pointerdown", function (ev) { if (!ui.band.contains(ev.target)) showBand(false); });
    ui.band.addEventListener("keydown", function (ev) {
      if (ev.key !== "Escape") return;
      var open = Object.keys(ui.groups).map(function (k) { return ui.groups[k]; }).filter(function (g) { return g.open; })[0];
      if (open) { closePanels(); open.button.focus(); } else { showBand(false); if (narrowScreen.matches) ui.filters.focus(); }
    });
    ui.band.addEventListener("focusout", function (ev) {
      if (ev.relatedTarget && !ui.band.contains(ev.relatedTarget)) showBand(false);
    });

    // ---- the tools of the view
    ui.bib = byMark("pv-lf-bib");
    ui.bib.addEventListener("click", function () {
      whenReady(function () {
        busy(ui.bib, "Download BibTeX", bibs, function () {
          var list = view.filter(function (w) { return w.e.bibtex; });
          if (list.length) {
            download("populiverse-library-" + today() + ".bib", "application/x-bibtex;charset=utf-8",
                     list.map(function (w) { return w.e.bibtex; }).join("\n\n") + "\n");
          }
        });
      });
    });
    ui.csv = byMark("pv-lf-csv");
    ui.csv.addEventListener("click", function () {
      whenReady(function () {
        busy(ui.csv, "Download CSV", cites, function () {
          if (cites.state === "ready") download("populiverse-library-" + today() + ".csv", "text/csv;charset=utf-8", csv(view));
        });
      });
    });
    ui.share = byMark("pv-lf-share");
    ui.share.addEventListener("click", function () { copy(window.location.href, ui.share, "Copy Link to This View", "Link copied"); });
    ui.boxes = el("div", { class: "pv-lf-boxes" });
    findItButton();
    screenButton();
    getButton();
    placeTools();
    if (narrowScreen.addEventListener) narrowScreen.addEventListener("change", placeTools); else narrowScreen.addListener(placeTools);

    ui.more.addEventListener("click", function () {
      if (!ready) ui.more.textContent = "Loading the Library\u2026";
      whenReady(addRows);
    });
    ui.empty.appendChild(el("p", { text: "No work fits this search and these filters. Remove a filter or change the search." }));
    ui.empty.appendChild(el("p", null, [el("button", { type: "button", class: "pv-lf-quiet", text: "Clear Filters", onclick: function () { fromList(clearAll); } })]));
  }

  // On a phone the tools of the view stand under the list, where the reader ends.
  function placeTools() {
    var under = narrowScreen.matches, home = under ? ui.more.parentNode : ui.view;
    if (ui.tools.parentNode !== home) home.appendChild(ui.tools);
    var after = under ? home : ui.view;
    if (ui.boxes.previousSibling !== after) after.parentNode.insertBefore(ui.boxes, after.nextSibling);
    if (!under) ui.band.classList.remove("is-open");
    closePanels();
  }

  function showNames(on) {
    ui.names.hidden = !on;
    html.classList.remove("pv-lf-named");
    ui.namesDoor.setAttribute("aria-expanded", on ? "true" : "false");
  }

  // A button that needs a file says so until the file is here.
  function busy(button, idle, file, go) {
    if (button.hasAttribute("data-busy")) return;
    if (file.state === "ready") { go(); return; }
    button.disabled = true;
    button.setAttribute("data-busy", "1");
    button.textContent = "Loading\u2026";
    file.when(function () {
      button.removeAttribute("data-busy");
      button.textContent = idle;
      button.disabled = false;
      go();
    });
  }

  function goToList() {
    window.scrollBy({ top: ui.count.getBoundingClientRect().top - 24, behavior: calm.matches ? "instant" : "smooth" });
  }
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  // ---------------------------------------------------------------- Find It at My Library

  // The address of the reader's own library's link resolver (batch 8, Part B),
  // from the reader's Workspace account or, with no account, from this browser.
  var findBase = "";
  if (window.PVFindIt) {
    window.PVFindIt.get().then(function (a) {
      findBase = a || "";
      if (findBase) ownLibraryLater();
    });
  }

  // The works on the page take the two links as soon as the works are here.
  function ownLibraryLater() { if (ready) ownLibrary(0); else waitingFor.push(function () { ownLibrary(0); }); }

  function findItButton() {
    ui.find = byMark("pv-lf-find");
    if (!window.PVFindIt) { ui.find.hidden = true; return; }
    ui.findBox = el("div", { class: "pv-lib-findit", hidden: true, role: "region", "aria-label": "Find It at My Library" });
    ui.boxes.appendChild(ui.findBox);
    ui.find.setAttribute("aria-expanded", "false");
    ui.find.addEventListener("click", function () {
      var box = ui.findBox;
      if (!box.hidden) { box.hidden = true; ui.find.setAttribute("aria-expanded", "false"); return; }
      box.textContent = "";
      box.appendChild(window.PVFindIt.setup(findBase, function (a) { findBase = a || ""; ownLibraryLater(); }));
      box.hidden = false;
      ui.find.setAttribute("aria-expanded", "true");
      var input = box.querySelector("input");
      if (input) input.focus();
    });
  }

  // ---------------------------------------------------------------- Screen These Works

  // "Screen These Works" (master plan, section 18, stage 2, batch 6, B1): for a
  // reader the Workspace already marks, and for nobody else, the works this
  // view shows go, in this order, to the screening of a project the reader
  // picks, with the view's own address, the words searched, the filters in
  // words, the day, and the Library's own count and date. The list is sent
  // only once the abstracts are here, since a search looks inside them, so
  // the count sent is the count the reader sees. Each work goes with its
  // citation, and the list of citations is fetched at the press on "Send"
  // (the speed round, 26 December 2026): no reader carries it before.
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
    var there = byMark("pv-lf-get");
    if (!window.PVGet) { there.hidden = true; return; }
    ui.tools.replaceChild(window.PVGet.button(function () {
      return new Promise(function (done) {
        var go = function () { cites.when(function () { done(getSpec()); }); };
        whenReady(function () {
          if (state.q && (textState === "idle" || textState === "loading")) whenText(go); else go();
        });
      });
    }, { className: "pv-lf-quiet", after: ui.boxes }), there);
  }

  function getSpec() {
    var list = view;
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
    ui.screen = byMark("pv-lf-screen");
    if (!WS_API || !marked()) { ui.tools.removeChild(ui.screen); return; }
    ui.screen.addEventListener("click", function () { whenReady(openScreenBox); });
    ui.screenBox = el("div", { class: "pv-lib-screen", hidden: true, role: "region", "aria-label": "Screen these works" });
    ui.boxes.appendChild(ui.screenBox);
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
      var send = el("button", { type: "button", class: "pv-lf-quiet", text: "Send to Screen" });
      var cancel = el("button", { type: "button", class: "pv-lf-quiet", text: "Cancel", onclick: function () { box.hidden = true; } });
      box.insertBefore(el("p", { class: "pv-lib-screen-row" }, [
        el("label", { for: "pv-lib-screen-p", text: "Send the works of this view to the screening of" }), pick, send, cancel]), said);
      send.addEventListener("click", function () {
        if (!pick.value) { said.textContent = "Please pick a project."; pick.focus(); return; }
        send.disabled = true;
        said.textContent = "Loading the abstracts first, so that the count is the one you see\u2026";
        var done = function () { send.disabled = false; };
        var go = function () {
          cites.when(function () {
            // without the citations the works would go with their titles alone
            if (cites.state !== "ready") { said.textContent = "The works could not be sent."; done(); return; }
            sendView(pick.value, limit, guest, said, done);
          });
        };
        if (textState === "idle" || textState === "loading") whenText(go); else go();
      });
    });
  }

  function sendView(projectId, limit, guest, said, done) {
    var list = view;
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
        el("button", { type: "button", class: "pv-lf-quiet pv-lib-askpress", text: "Use This",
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
    }
    state.asked = true;
    refresh(true);
    if (ev && ev.detail === 0) ui.search.focus();    // by keyboard: back to the box
  }

  // ---------------------------------------------------------------- drawing what changes

  function current() { return allIn(order()).filter(function (w) { return fits(w); }); }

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

  function countShown() {
    var n = Math.min(shown, view.length), left = view.length - n;
    ui.more.hidden = left <= 0;
    ui.more.textContent = "Show " + Math.min(PAGE_SIZE, left) + " More";
    ui.shown.textContent = thousands(n) + " of " + plural(view.length, "work", "works") + " shown";
  }

  // "restart": the view has changed, so the list begins again. The view the page
  // opens with begins with its first works, any other with 50.
  function refresh(restart) {
    var list = view = current(), active = activeCount();
    if (restart) shown = order() === "default" ? FIRST : PAGE_SIZE;

    // with a search or a filter on, the list stands right under the search
    html.classList.toggle("pv-lf-asked", active > 0);
    html.classList.remove("pv-lf-waits");

    // the controls show the state
    if (document.activeElement !== ui.search) ui.search.value = state.typed;
    if (document.activeElement !== ui.name) ui.name.value = state.name;
    if (document.activeElement !== ui.surname) ui.surname.value = state.surname;
    if (state.nameTerm || state.surnameTerm) showNames(true);
    ui.sorts.forEach(function (s) {
      var first = s.options[0].value === "default";
      if (active && first) s.remove(0);
      if (!active && !first) s.insertBefore(el("option", { value: "default", text: "Default" }), s.firstChild);
      s.value = order();
    });
    Object.keys(ui.groups).forEach(function (k) {
      var on = k === "year" ? state.from || state.to : k === "oa" ? state.oa : state.sel[k].size;
      ui.groups[k].button.classList.toggle("is-picked", !!on);
      if (ui.groups[k].open && ui.groups[k].filled) countPanel(ui.groups[k]);
    });
    drawPicked();

    // the list
    drawRows();
    countShown();
    ui.more.parentNode.classList.toggle("is-empty", !list.length);
    ui.empty.hidden = list.length > 0;

    // the line above the list
    ui.count.textContent = list.length === works.length
      ? plural(works.length, "work", "works")
      : thousands(list.length) + " of " + plural(works.length, "work", "works");
    ui.tools.hidden = list.length === 0;
    ui.pending.hidden = !(state.q && (textState === "idle" || textState === "loading"));
    if (!ui.bib.hasAttribute("data-busy")) {
      ui.bib.disabled = !list.some(function (w) { return w.e.has_bibtex || w.e.bibtex; });
    }
    var inUse = active - (state.from && state.to ? 1 : 0);      // "Year: 2015 to 2020" is one, as its chip is
    ui.filtersTitle.textContent = inUse ? "Filters (" + inUse + " in use)" : "Filters";

    writeAddress();
    askLater();
    tell();
  }

  // A press on a year, a card or a country at the top of the page (library-front.js)
  // asks for its works: "detail.query" is the address of the view. The browser keeps
  // the view before it, so that "back" leads there. A press that comes before the
  // works are here says "Loading the Library…" in the place of the list.
  document.addEventListener("pv-lf:go", function (ev) {
    if (failed) return;                              // the link is followed as any other, and the page tries again
    ev.preventDefault();                             // the answer: this script takes it on
    var query = ev.detail.query;
    if (!ready) { html.classList.add("pv-lf-asked", "pv-lf-waits"); goToList(); }
    whenReady(function () {
      try { window.history.pushState(null, "", window.location.pathname + (query ? "?" + query : "")); }
      catch (err) { window.location.href = "?" + query; return; }
      readAddress();
      sayUnreadable(state.typed && !state.q ? reading(state.typed).error : "");
      refresh(true);
      if (state.q) needText();                      // a search looks inside abstracts
      goToList();
      if (ev.detail.keyboard) ui.count.focus({ preventScroll: true });
    });
  });

  // Tells the top of the page what the list shows (library-front.js).
  function tell() {
    var ev;
    try { ev = new CustomEvent("pv-lf:view", { detail: { works: view, all: works.length, on: activeCount() > 0 } }); } catch (err) { return; }
    document.dispatchEvent(ev);
  }

  // ---------------------------------------------------------------- start

  // Nothing came. The works that stand in the page stay, and the page says so.
  function fail() {
    failed = true;
    html.classList.remove("pv-lf-waits");
    if (!window.location.search) html.classList.remove("pv-lf-asked");
    html.classList.add("pv-lf-busy");
    ui.wait.textContent = "The Library could not be loaded. Reload the page in a moment.";
    if (ZOTERO) {
      ui.wait.appendChild(document.createTextNode(" The full list is also in the "));
      ui.wait.appendChild(el("a", { href: ZOTERO, target: "_blank", rel: "noopener" }, ["Populi", el("em", { text: "Verse" }), " Library group on Zotero"]));
      ui.wait.appendChild(document.createTextNode("."));
    }
    ui.more.hidden = true;
    closePanels();
  }

  // Everything is here: the address is read, and what waited is done.
  function wake() {
    ready = true;
    html.classList.remove("pv-lf-busy");
    readAddress();
    if (activeCount() || state.sort || state.typed) {
      refresh(true);
      if (state.typed && !state.q) sayUnreadable(reading(state.typed).error);
      if (state.q) needText();                      // a search looks inside abstracts
    } else {
      // the first works stand in the page already
      html.classList.remove("pv-lf-waits", "pv-lf-asked");
      view = current();
      countShown();
      tell();
    }
    if (!state.typed && document.activeElement === ui.search && ui.search.value.trim()) ui.search.dispatchEvent(new Event("input"));
    var waiting = waitingFor;
    waitingFor = [];
    waiting.forEach(function (cb) { try { cb(); } catch (err) { complain(err); } });
    window.addEventListener("popstate", function () {
      readAddress();
      sayUnreadable(state.typed && !state.q ? reading(state.typed).error : "");
      refresh(true);
      if (state.q) needText();                      // a search looks inside abstracts
    });
  }

  // The works: in short for every reader, a reader of the Workspace too (the
  // speed round, 26 December 2026; before it such a reader took the Library's
  // own list, twice the weight). "Save" and "Note" ask the page for a work's
  // citation at the press ("pv:keep-card", above), and "Screen These Works"
  // fetches the citations at its own press. What does not come has a way back.
  var loading = false;
  function load() {
    if (loading) return;
    loading = true;
    var whole = function () { return loadList(SOURCE).then(function () { cites.state = "ready"; textState = TEXT ? "idle" : "none"; }); };
    loadRows().then(function () { textState = TEXT ? "idle" : "none"; }, function (err) { complain(err); return whole(); })
      .catch(function (err) {
        complain(err);
        // the lists did not come: the complete file still holds everything
        return loadList(FULL).then(function () { cites.state = bibs.state = "ready"; textState = "none"; });
      })
      .then(wake)
      .catch(function (err) { complain(err); fail(); });
  }

  // What the first works hold is read from the page, so that their boxes open
  // and their BibTeX is copied before anything is fetched.
  function readFirst() {
    var bib = {};
    try { bib = JSON.parse(byMark("pv-lf-first").textContent); } catch (err) { complain(err); }
    Array.prototype.forEach.call(rowsAt.children, function (row) {
      var id = row.getAttribute("data-keep-ref"), abs = byMark("abs-" + id);
      firstIds.push(id);
      known[id] = { abstract: abs ? abs.textContent : "", citation: row.getAttribute("data-keep-cite") || "", bibtex: bib[id] || "" };
    });
  }

  readFirst();
  build();
  if (html.classList.contains("pv-lf-named")) showNames(true);
  // An address with a search, a filter or an order needs the works at once;
  // otherwise they are fetched once the page stands.
  if (html.classList.contains("pv-lf-waits") || document.readyState === "complete") load();
  else window.addEventListener("load", load);
})();
