/* Bring Your Own Library: reading a file and matching it with the Library
 * (master plan, section 18, stage 2, batch 8, Part C, C1 and C2).
 *
 * Everything here runs in the reader's browser. A file is read from the disk
 * into the page and never sent anywhere: what leaves it, for the reader's
 * account, is each work's DOI, title, authors, year, journal or book and kind.
 * Its notes, keywords, abstracts and keys stay in the file.
 *
 *   read(text)            a BibTeX, RIS or CSL JSON file, as Zotero, EndNote
 *                         and Mendeley write them, into works
 *   decode(bytes)         the file's bytes as text (UTF-8, or Windows-1252)
 *   index(entries)        the Library's own list, ready for matching
 *   sortOut(work, index)  In the Library, Possibly the Same, or Not in the
 *                         Library. By DOI first. Without a DOI: the same title
 *                         once small letters, marks and spaces are levelled
 *                         ("&" is "and"), the same year within one, the same
 *                         first author's surname, and not a book against an
 *                         article or a review. Anything less sure is
 *                         "Possibly the Same", for the reader to say yes or
 *                         no; nothing is guessed. Among several, the one of
 *                         the same author comes first, then the same kind,
 *                         then the nearest year; after "Not the Same" the
 *                         next one is offered (the mends of batch 8a, M7, M8).
 *
 * No DOM here, so that node can test it (scripts/test_bring.js).
 */
(function (root) {
  "use strict";

  var DOI = /^10\.\d{4,9}\/\S+$/;

  function cleanDoi(v) {
    var t = String(v || "").trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, "").trim().toLowerCase();
    return DOI.test(t) && t.length <= 200 ? t : "";
  }

  // Small letters, marks off, letters and digits only, "&" read as "and": how
  // two titles or two surnames are found to be the same (the server keys works
  // the same way, and scripts/find_works.R reads "&" so too).
  function level(s) {
    return String(s || "")
      .replace(/&amp;/g, " and ").replace(/&/g, " and ")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\u0131/g, "i").replace(/\u00df/g, "ss").replace(/\u00f8/g, "o").replace(/\u0142/g, "l")
      .replace(/[^0-9a-z]+/g, "");
  }

  function oneLine(s, max) {
    return String(s === null || s === undefined ? "" : s).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  }

  function yearOf(s) {
    var m = /(1[5-9]\d\d|20\d\d)/.exec(String(s || ""));
    return m ? m[1] : "";
  }

  // The authors as one line, surname first: "Mudde, Cas; Rovira Kaltwasser, Cristóbal".
  function peopleLine(list) {
    var shown = list.slice(0, 6).map(function (p) { return p.given ? p.family + ", " + p.given : p.family; });
    return oneLine(shown.join("; ") + (list.length > 6 ? "; et al." : ""), 500);
  }

  function work(f) {
    var w = {
      doi: cleanDoi(f.doi),
      title: oneLine(f.title, 500),
      people: peopleLine((f.people || []).filter(function (p) { return p && p.family; })),
      year: yearOf(f.year),
      container: oneLine(f.container, 300),
      kind: f.kind || "other"
    };
    return w.doi || level(w.title) ? w : null;
  }

  // ------------------------------------------------------------ the text of a file

  function decode(bytes) {
    var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var text;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(u8); }
    catch (e) { text = new TextDecoder("windows-1252").decode(u8); }
    return text.replace(/^\ufeff/, "");
  }

  function read(text) {
    var t = String(text || "").replace(/^\ufeff/, "");
    var start = t.replace(/^\s+/, "").charAt(0);
    if (start === "[" || start === "{") return csl(t);
    if (/^\s*TY\s{1,2}-/m.test(t)) return ris(t);
    if (/@\s*[A-Za-z]+\s*[{(]/.test(t)) return bibtex(t);
    return { error: "This file is not BibTeX, RIS or CSL JSON. Export your library in one of these three, and choose that file." };
  }

  // ------------------------------------------------------------ CSL JSON

  function csl(t) {
    var data;
    try { data = JSON.parse(t); } catch (e) { return { error: "This file looks like CSL JSON but cannot be read. Export it again and choose the new file." }; }
    var items = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : data && typeof data === "object" ? [data] : [];
    var out = [], unread = 0;
    items.forEach(function (it) {
      if (!it || typeof it !== "object") { unread++; return; }
      var type = String(it.type || "");
      var kind = /^article/.test(type) ? "article" : type === "book" ? "book" : type === "chapter" ? "chapter" : "other";
      var people = (Array.isArray(it.author) && it.author.length ? it.author : Array.isArray(it.editor) ? it.editor : []).map(function (p) {
        if (!p || typeof p !== "object") return null;
        if (p.family) return { family: oneLine(p.family, 120), given: oneLine(p.given, 120) };
        if (p.literal) return { family: oneLine(p.literal, 120), given: "" };
        return null;
      });
      var issued = it.issued || {};
      var year = issued["date-parts"] && issued["date-parts"][0] ? issued["date-parts"][0][0] : issued.raw || issued.literal || issued.year || "";
      var container = it["container-title"];
      if (Array.isArray(container)) container = container[0];
      var title = Array.isArray(it.title) ? it.title[0] : it.title;
      var w = work({ doi: it.DOI || it.doi || doiFromUrl(it.URL), title: title, people: people, year: year, container: container, kind: kind });
      if (w) out.push(w); else unread++;
    });
    return { format: "CSL JSON", works: out, unread: unread };
  }

  function doiFromUrl(u) {
    var m = /doi\.org\/(10\.[^\s?#]+)/i.exec(String(u || ""));
    return m ? decodeURIComponentSafe(m[1]) : "";
  }
  function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }

  // ------------------------------------------------------------ RIS

  var RIS_KIND = { JOUR: "article", JFULL: "article", MGZN: "article", NEWS: "article", EJOUR: "article",
    BOOK: "book", EBOOK: "book", EDBOOK: "book", CHAP: "chapter", ECHAP: "chapter" };

  function ris(t) {
    var out = [], unread = 0, rec = null, last = null;
    function done() {
      if (!rec) return;
      var g = function () { for (var i = 0; i < arguments.length; i++) if (rec[arguments[i]] && rec[arguments[i]][0]) return rec[arguments[i]][0]; return ""; };
      var kind = RIS_KIND[(g("TY") || "").trim().toUpperCase()] || "other";
      var names = (rec.AU || rec.A1 || []).length ? (rec.AU || []).concat(rec.A1 || []) : (rec.A2 || []).concat(rec.ED || []);
      var people = names.map(function (n) {
        var parts = n.split(",");
        return parts.length > 1 ? { family: oneLine(parts[0], 120), given: oneLine(parts.slice(1).join(","), 120) }
          : { family: oneLine(n.trim().split(/\s+/).slice(-1)[0], 120), given: oneLine(n.trim().split(/\s+/).slice(0, -1).join(" "), 120) };
      });
      var title = g("TI", "T1") || (kind === "book" ? g("BT") : "") || g("CT");
      // the journal's full name before its short one (JO is often "Gov. Oppos.")
      var container = g("JF", "T2", "JO", "J2", "JA") || (kind === "chapter" ? g("BT") : "");
      var doi = cleanDoi(g("DO")) || doiFromUrl(g("UR")) || cleanDoi(g("M3"));
      var w = work({ doi: doi, title: title, people: people, year: g("PY", "Y1", "DA"), container: container, kind: kind });
      if (w) out.push(w); else unread++;
      rec = null;
    }
    t.split(/\r\n?|\n/).forEach(function (line) {
      var m = /^([A-Z][A-Z0-9])\s{1,2}-\s?(.*)$/.exec(line);
      if (!m) {
        if (rec && last && line.trim()) rec[last][rec[last].length - 1] += " " + line.trim();   // a line that runs on
        return;
      }
      var tag = m[1], val = m[2].trim();
      if (tag === "TY") { done(); rec = {}; }
      if (!rec) return;
      if (tag === "ER") { done(); last = null; return; }
      (rec[tag] = rec[tag] || []).push(val);
      last = tag;
    });
    done();
    return { format: "RIS", works: out, unread: unread };
  }

  // ------------------------------------------------------------ BibTeX

  var MONTHS = { jan: "January", feb: "February", mar: "March", apr: "April", may: "May", jun: "June", jul: "July",
    aug: "August", sep: "September", oct: "October", nov: "November", dec: "December" };
  var BIB_KIND = { article: "article", book: "book", mvbook: "book", collection: "book", mvcollection: "book",
    proceedings: "book", incollection: "chapter", inbook: "chapter", bookinbook: "chapter" };

  function bibtex(t) {
    var out = [], unread = 0, strings = {}, i = 0, n = t.length;
    for (;;) {
      var at = t.indexOf("@", i);
      if (at < 0) break;
      var m = /^@\s*([A-Za-z]+)\s*([{(])/.exec(t.slice(at, at + 80));
      if (!m) { i = at + 1; continue; }
      var type = m[1].toLowerCase(), paren = m[2] === "(";
      var j = at + m[0].length, depth = 1;
      while (j < n && depth > 0) {
        var c = t.charAt(j);
        if (c === "\\") { j += 2; continue; }
        if (c === "{") depth++;
        else if (c === "}") depth--;
        else if (paren && c === ")" && depth === 1) depth = 0;
        j++;
      }
      var body = t.slice(at + m[0].length, j - 1);
      i = j;
      if (type === "comment" || type === "preamble") continue;
      if (type === "string") {
        var f = pairs(body, strings, false);
        Object.keys(f).forEach(function (k) { strings[k] = f[k]; });
        continue;
      }
      var fields = pairs(body, strings, true);
      if (!fields) { unread++; continue; }
      var names = splitNames(fields.author || fields.editor || "");
      var w = work({
        doi: texDoi(fields.doi) || doiFromUrl(texDoi(fields.url)),
        title: tex(fields.title || ""),
        people: names,
        year: fields.year || fields.date || "",
        container: tex(fields.journal || fields.journaltitle || fields.booktitle || ""),
        kind: BIB_KIND[type] || "other"
      });
      if (w) out.push(w); else unread++;
    }
    return { format: "BibTeX", works: out, unread: unread };
  }

  // The fields of an entry: name = {value}, "value", a number or a @string,
  // joined by #. `keyed` skips the entry's key before the first comma.
  function pairs(body, strings, keyed) {
    var k = 0, n = body.length, f = {};
    if (keyed) {
      var depth = 0;
      for (; k < n; k++) {
        var c0 = body.charAt(k);
        if (c0 === "{") depth++;
        else if (c0 === "}") depth--;
        else if (c0 === "," && depth === 0) break;
        else if (c0 === "=" && depth === 0) { k = -1; break; }    // no key at all: fields from the start
      }
      if (k === -1) k = 0;
      else if (k >= n) return {};
      else k++;
    }
    while (k < n) {
      while (k < n && /[\s,]/.test(body.charAt(k))) k++;
      var nm = /^[A-Za-z0-9_\-:.+]+/.exec(body.slice(k, k + 64));
      if (!nm) break;
      var name = nm[0].toLowerCase();
      k += nm[0].length;
      while (k < n && /\s/.test(body.charAt(k))) k++;
      if (body.charAt(k) !== "=") break;
      k++;
      var parts = [];
      for (;;) {
        while (k < n && /\s/.test(body.charAt(k))) k++;
        var c = body.charAt(k);
        if (c === "{" || c === "\"") {
          var closeQ = c === "\"", d = 0, s = k + 1, e = s;
          for (; e < n; e++) {
            var ch = body.charAt(e);
            if (ch === "\\") { e++; continue; }
            if (ch === "{") d++;
            else if (ch === "}") { if (d === 0 && !closeQ) break; d--; }
            else if (ch === "\"" && closeQ && d === 0) break;
          }
          parts.push(body.slice(s, e));
          k = e + 1;
        } else {
          var word = /^[^,#\s}]+/.exec(body.slice(k));
          if (!word) break;
          var wv = word[0], low = wv.toLowerCase();
          parts.push(/^\d+$/.test(wv) ? wv : strings[low] !== undefined ? strings[low] : MONTHS[low] || wv);
          k += wv.length;
        }
        while (k < n && /\s/.test(body.charAt(k))) k++;
        if (body.charAt(k) === "#") { k++; continue; }
        break;
      }
      f[name] = parts.join("");
    }
    return f;
  }

  var ACCENT = { "'": "\u0301", "`": "\u0300", "^": "\u0302", "\"": "\u0308", "~": "\u0303", "=": "\u0304", ".": "\u0307",
    u: "\u0306", v: "\u030c", H: "\u030b", c: "\u0327", k: "\u0328", r: "\u030a", d: "\u0323", b: "\u0331" };
  var LETTER = { ss: "\u00df", o: "\u00f8", O: "\u00d8", l: "\u0142", L: "\u0141", ae: "\u00e6", AE: "\u00c6",
    oe: "\u0153", OE: "\u0152", aa: "\u00e5", AA: "\u00c5", i: "\u0131", j: "\u0237" };

  // LaTeX of a BibTeX value made plain text: accents, special letters, escaped
  // marks, dashes, and braces and commands taken away.
  function tex(s) {
    var t = String(s || "");
    t = t.replace(/\\url\s*\{([^{}]*)\}/g, "$1");
    t = t.replace(/\{?\\([`'^"~=.])\s*\{?\s*(\\[ij]|[A-Za-z])\s*\}?\}?/g, function (all, mark, letter) {
      var base = letter === "\\i" ? "i" : letter === "\\j" ? "j" : letter;
      return (base + ACCENT[mark]).normalize("NFC");
    });
    t = t.replace(/\{?\\([uvHckrdb])\s*\{\s*(\\[ij]|[A-Za-z])\s*\}\}?/g, function (all, mark, letter) {
      var base = letter === "\\i" ? "i" : letter === "\\j" ? "j" : letter;
      return (base + ACCENT[mark]).normalize("NFC");
    });
    t = t.replace(/\{?\\([uvHckrdb]) ([A-Za-z])\}?/g, function (all, mark, letter) { return (letter + ACCENT[mark]).normalize("NFC"); });
    t = t.replace(/\\(ss|ae|AE|oe|OE|aa|AA|o|O|l|L|i|j)(?![A-Za-z])\s?/g, function (all, l) { return LETTER[l]; });
    t = t.replace(/\\([&%$#_{}])/g, "$1");
    for (var k = 0; k < 4; k++) t = t.replace(/\\[A-Za-z]+\s*\{([^{}]*)\}/g, "$1");
    t = t.replace(/\\[A-Za-z]+/g, "").replace(/---/g, "\u2014").replace(/--/g, "\u2013").replace(/~/g, " ");
    t = t.replace(/[{}]/g, "");
    return oneLine(t, 1000);
  }

  // A DOI or an address as BibTeX writes it: Zotero and Mendeley put LaTeX
  // marks into it (10.1007/978-3-319-17629-1{\_}2), which come off here (M6).
  function texDoi(s) {
    return String(s || "")
      .replace(/\{?\\textunderscore\}?(\{\})?/g, "_")
      .replace(/\{?\\textless\}?(\{\})?/g, "<").replace(/\{?\\textgreater\}?(\{\})?/g, ">")
      .replace(/\{\$<\$\}/g, "<").replace(/\{\$>\$\}/g, ">")
      .replace(/\\([_%#&$])/g, "$1")
      .replace(/[{}]/g, "")
      .trim();
  }

  // "Last, First and First Last and {Corporate Name}" into family and given.
  function splitNames(s) {
    var list = [], depth = 0, cur = "", txt = String(s || "");
    for (var i = 0; i < txt.length; i++) {
      var c = txt.charAt(i);
      if (c === "{") depth++;
      if (c === "}") depth--;
      if (depth === 0 && /\s/.test(c) && /^and\s/i.test(txt.slice(i + 1, i + 5)) && /\s/.test(txt.charAt(i + 4))) {
        list.push(cur); cur = ""; i += 4; continue;
      }
      cur += c;
    }
    list.push(cur);
    return list.map(function (one) {
      var raw = one.trim();
      if (!raw || /^others$/i.test(raw)) return null;
      if (/^\{.*\}$/.test(raw) && raw.indexOf(",") < 0) return { family: tex(raw), given: "" };
      var parts = [], d = 0, piece = "";
      for (var k = 0; k < raw.length; k++) {
        var ch = raw.charAt(k);
        if (ch === "{") d++;
        if (ch === "}") d--;
        if (ch === "," && d === 0) { parts.push(piece); piece = ""; continue; }
        piece += ch;
      }
      parts.push(piece);
      if (parts.length > 1) return { family: tex(parts[0]), given: tex(parts[parts.length - 1]) };
      var words = raw.split(/\s+/);
      return { family: tex(words[words.length - 1]), given: tex(words.slice(0, -1).join(" ")) };
    }).filter(Boolean);
  }

  // ------------------------------------------------------------ matching (C2)

  function mainTitle(s) { return String(s || "").split(/[:?!.]/)[0]; }
  function surnameOf(e) {
    var p = (e.authors && e.authors[0]) || (e.editors && e.editors[0]);
    return p ? p.family : "";
  }
  function firstSurname(people) { return String(people || "").split(";")[0].split(",")[0]; }

  // A surname for ordering only: "Mueller" and "Müller" are one (M7).
  function loose(s) { return level(s).replace(/([aou])e/g, "$1"); }

  // A book against an article or a review of the same name is never the same
  // for sure (M8). The Library's kinds: type:article, type:book-review, type:book.
  function sameKind(kind, type) {
    var t = String(type || "");
    if (kind === "book") return !/article|review/.test(t);
    if (kind === "article") return !/:book$/.test(t);
    return true;
  }

  // Maps with no inherited names, so that a work titled "Constructor" is a
  // title like any other (M11).
  function map() { return Object.create(null); }

  function index(entries) {
    var idx = { byDoi: map(), byTitle: map(), byMain: map() };
    (entries || []).forEach(function (e) {
      if (e.doi) idx.byDoi[String(e.doi).toLowerCase()] = e;
      var t = level(e.title);
      if (t) (idx.byTitle[t] = idx.byTitle[t] || []).push(e);
      var m = level(mainTitle(e.title));
      if (m && m !== t && m.length >= 20) (idx.byMain[m] = idx.byMain[m] || []).push(e);
    });
    return idx;
  }

  function near(a, b) {
    var x = parseInt(a, 10), y = parseInt(b, 10);
    return x > 0 && y > 0 && Math.abs(x - y) <= 1;
  }

  // The Library works close to one of the reader's, best first: the same first
  // surname, then the same kind, then the nearest year (M7).
  function ranked(list, w) {
    var s = loose(firstSurname(w.people)), y = parseInt(w.year, 10);
    return list.map(function (e, i) {
      var ey = parseInt(e.year, 10);
      return { e: e, i: i,
        a: s && s === loose(surnameOf(e)) ? 0 : 1,
        k: sameKind(w.kind, e.type) ? 0 : 1,
        y: y > 0 && ey > 0 ? Math.abs(y - ey) : 9999 };
    }).sort(function (p, q) { return p.a - q.a || p.k - q.k || p.y - q.y || p.i - q.i; })
      .map(function (x) { return x.e; });
  }

  // Where one work of the reader stands: { place: "in", e, how } with how
  // "doi", "title" or "yours" (the reader said so); { place: "maybe", e }; or
  // { place: "out" }. The reader's own answers ride on the work: `answer` and
  // `answerRef` for "Same Work", `notSame` for every "Not the Same".
  function sortOut(w, idx) {
    var doi = cleanDoi(w.doi);
    if (doi && idx.byDoi[doi]) return { place: "in", e: idx.byDoi[doi], how: "doi" };
    var t = level(w.title), s = level(firstSurname(w.people));
    var same = idx.byTitle[t] || [];
    var sure = same.filter(function (e) {
      return near(e.year, w.year) && s && s === level(surnameOf(e)) && sameKind(w.kind, e.type) &&
        !(doi && e.doi && String(e.doi).toLowerCase() !== doi);
    });
    if (sure.length === 1) return { place: "in", e: sure[0], how: "title" };
    var close;
    if (sure.length > 1) close = sure;
    else if (same.length) close = same;
    else {
      var m = level(mainTitle(w.title));
      close = (idx.byMain[t] || []).concat(m.length >= 20 && m !== t ? (idx.byTitle[m] || []).concat(idx.byMain[m] || []) : [])
        .filter(function (e) { return near(e.year, w.year) && s && s === level(surnameOf(e)); });
    }
    if (!close.length) return { place: "out" };
    return answered(w, ranked(close, w));
  }

  // The reader's own answers count only for the very Library work they were
  // said about. After "Not the Same", the next work is offered, if there is one.
  function answered(w, list) {
    var no = (w.notSame || []).concat(w.answer === "no" && w.answerRef ? [w.answerRef] : []);
    if (w.answer === "yes") {
      for (var i = 0; i < list.length; i++) if (list[i].id === w.answerRef) return { place: "in", e: list[i], how: "yours" };
    }
    var left = list.filter(function (e) { return no.indexOf(e.id) < 0; });
    if (left.length) return { place: "maybe", e: left[0] };
    return { place: "out", was: list[0] };
  }

  // ------------------------------------------------------------ suggesting (C4)

  // Only a work with a DOI, a title and a year can be suggested, so that
  // scripts/find_works.R can look it up (M5); the server holds the same rule.
  // What is missing is said in words.
  function suggestable(w) {
    if (!cleanDoi(w.doi)) return "No DOI, so it cannot be suggested.";
    if (!level(w.title)) return "No title, so it cannot be suggested.";
    if (!/^\d{4}$/.test(String(w.year || ""))) return "No year, so it cannot be suggested.";
    return "";
  }

  // The works of the main button, "Suggest All N About Populism" (M9): the
  // title holds "populis".
  function aboutPopulism(w) { return level(w.title).indexOf("populis") >= 0; }

  var api = { read: read, decode: decode, index: index, sortOut: sortOut, level: level, cleanDoi: cleanDoi, tex: tex, texDoi: texDoi,
    suggestable: suggestable, aboutPopulism: aboutPopulism };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PVBringRead = api;
})(typeof window !== "undefined" ? window : this);
