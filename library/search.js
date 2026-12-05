/* PopuliVerse Library: the reader of the search box (master plan, section 18,
 * stage 2, batch 8, Part A, with the mends of Fable's check and the editor's
 * decisions of 4 December 2026).
 *
 * A plain word is found as before: a work is found when it holds every word,
 * small letters and accents aside, anywhere in its title, people, journal,
 * publisher, year, tags, DOI or abstract, also inside longer words. Look-alike
 * marks are levelled in the text and in what is typed (every apostrophe is one
 * apostrophe, every hyphen and dash one hyphen, ligatures opened, unseen marks
 * taken out, "&" read as "and"), and a star or a comma, full stop, colon,
 * semicolon, question or exclamation mark at the end of a plain word does not
 * count. These only ever find more.
 *
 * On top of that the box reads
 *   AND, OR, NOT      in capitals only ("and" in small letters is a plain word)
 *   ( )               brackets, to group (with AND, OR, NOT, a field or
 *                     quotation marks; a bracket inside a word, as in CPI(M),
 *                     is part of it)
 *   "radical right"   whole words, side by side. Capitals, accents and the
 *                     kind of apostrophe do not matter. A hyphen typed finds
 *                     the hyphen, a blank or the two parts joined; a blank
 *                     typed finds a blank or a hyphen. A star at the end of a
 *                     word stands for any ending, at its start for any
 *                     beginning; a star alone for any one word, five in one
 *                     pair of quotation marks at most. Otherwise exactly as
 *                     typed.
 *   exact:US          whole words with the capitals as typed, in the work's
 *   exact:"Le Pen"    own text (title, authors, journal or book, abstract),
 *                     not in the tags
 *   title:  author:  journal:  abstract:  doi:   one field only
 *                     (a field name straight after another reads as with
 *                     brackets: title:exact:US is title:(exact:US))
 *   author:"Mudde, Cas"   a name written any usual way: commas and full
 *                     stops do not count, the words in either order, one
 *                     letter for a first name; all words of one person
 *   year:2015  year:2015-2020  year: 2015 - 2020   a year, or a range
 * NOT binds first, then AND (also unwritten, between two words), then OR.
 * A field of another database (ti:, TS=, TITLE-ABS-KEY( and the like) is said
 * in words, with the fields that exist. A search holds 1,500 characters.
 *
 * PVSearch.read(typed, get) gives back either
 *   { test: function (work) { ... } }    when the string can be read, or
 *   { error: "A quotation mark is not closed" }   when it cannot. An error
 *   that is a whole sentence ends with a full stop.
 * A work is what library.js prepares: `text` holds everything, folded by
 * PVSearch.fold, and get(work, name) gives
 *   "title", "author", "journal", "abstract", "doi"   the folded field
 *   "year"                                            the year, a number
 *   "own", "own:title", "own:author", "own:journal", "own:abstract"
 *                     the same text with its capitals (PVSearch.foldCase)
 *   "persons"         [{ given: [words], family: [words] }], folded
 *
 * PVSearch.parts(typed) gives the pieces of a readable string with their
 * places in it, for The Box Asks (library/ask.js).
 *
 * It runs in the browser (window.PVSearch) and in node, for its test
 * (scripts/test_search.js). Its patterns write every letter or mark outside
 * plain ASCII as a code.
 */
(function (root) {
  "use strict";

  var MAX_CHARS = 1500;
  var MAX_STARS = 5;                              // lone stars in one pair of quotation marks (M24)

  // ------------------------------------------------------------ levelling

  // Look-alike marks, in the text and in what is typed (M13). Each mark is
  // replaced on its own, wherever it stands, so that a plain search can only
  // find more than before, never less.
  var APOSTROPHES = /[\u2018\u2019\u201b\u02bc\u00b4]/g;           // ‘ ’ ‛ ʼ ´
  var DASHES = /[\u2010\u2011\u2012\u2013\u2014\u2015\u2212\ufe58\ufe63\uff0d]/g;
  var UNSEEN = /[\u00ad\u200b\u200c\u200d\u2060\ufeff]/g;           // soft hyphen, zero widths
  var LIGATURES = /[\ufb00-\ufb06]/g;                               // ﬀ ﬁ ﬂ ﬃ ﬄ ﬅ ﬆ
  var COMBINING = /[\u0300-\u036f]/g;

  var ANY_MARK = /[\u2018\u2019\u201b\u02bc\u00b4\u2010-\u2015\u2212\ufe58\ufe63\uff0d\u00ad\u200b-\u200d\u2060\ufeff\ufb00-\ufb06&]/;

  function marks(s) {
    if (!ANY_MARK.test(s)) return s;              // most texts hold none: one look, no copy
    return s
      .replace(UNSEEN, "")
      .replace(LIGATURES, function (c) { return c.normalize("NFKC"); })
      .replace(APOSTROPHES, "'")
      .replace(DASHES, "-")
      .replace(/&/g, " and ");
  }

  function str(s) { return String(s === null || s === undefined ? "" : s); }

  // Small letters, accents off, look-alike marks levelled: "Taş" is "tas".
  function fold(s) {
    return marks(str(s)
      .toLowerCase()
      .normalize("NFD").replace(COMBINING, "")
      .replace(/\u0131/g, "i").replace(/\u00df/g, "ss").replace(/\u00f8/g, "o").replace(/\u0142/g, "l"));
  }

  // The same with the capitals kept, for exact:.
  function foldCase(s) {
    return marks(str(s)
      .normalize("NFD").replace(COMBINING, "")
      .replace(/\u0131/g, "i").replace(/\u00df/g, "ss")
      .replace(/\u00f8/g, "o").replace(/\u00d8/g, "O").replace(/\u0142/g, "l").replace(/\u0141/g, "L"));
  }

  // A plain word without the marks at its end that do not count, and without
  // a star at either end (M13, M14). A word made only of such marks stays.
  function bare(w) {
    var t = w.replace(/[,.:;?!*]+$/, "").replace(/^\*+/, "");
    return t || w;
  }

  // ------------------------------------------------------------ the pieces

  var QUOTE = /["\u201c\u201d\u201e\u201f\u2033]/;                   // " “ ” „ ‟ ″
  var FIELD = /^(title|author|journal|year|abstract|doi|exact):([\s\S]*)$/i;
  var OPS = { AND: 1, OR: 1, NOT: 1 };
  var FIELDS_SAID = "Its fields are title:, author:, journal:, abstract:, year: and doi:.";

  // Fields of other databases (M14): Google Scholar, Web of Science, Scopus,
  // ProQuest, EBSCO and PubMed. Only these, so that a title typed whole, which
  // may hold a colon, is never refused.
  var FOREIGN = [
    /^(ti|au|ab|kw|py|tiab|tw|intitle|allintitle|inauthor|intext|allintext|srctitle|pubyear)\s*:/i,
    /^(ti|au|ab|ts|so|py|do|ak|kp|su|wc|og|ad|is|ft|tw)\s*=/i,
    /^(title-abs-key|title-abs|author-name|authlastname|authfirst|authkey|srctitle|pubyear|affilorg|affil)\s*[(<>=]/i,
    /^(TITLE|ABS|KEY|AUTH|DOI|REF|ALL|ISSN|ISBN)\s*\(/,
    // ProQuest's ti(populism): only where the bracket closes at the end of a
    // word, so that su(b)altern stays a word (M31)
    /^(ti|ab|au|su|pub|noft)\([^()]*\)(?![\p{L}\p{N}\p{M}])/iu
  ];
  var PUBMED = /\[(ti|tiab|au|ab|mh|majr|tw|all|dp|ta|pt|la|sh)\]$/i;

  function Unreadable(words) { this.words = words; }

  function foreign(name) {
    return new Unreadable(name + " is not a field of this box. " + FIELDS_SAID);
  }

  // A year or a range, also with blanks round the dash (M2), straight after year:
  var YEAR_AHEAD = /^year:\s*(\d{4})(?:\s*[-\u2010-\u2015\u2212]\s*(\d{4}))?(?=$|[\s()])/i;

  function tokens(s) {
    var out = [], i = 0, n = s.length, c, j, m, k;
    while (i < n) {
      c = s.charAt(i);
      if (/\s/.test(c)) { i++; continue; }
      if (c === "(" || c === ")") { out.push({ k: c, s: i, e: i + 1 }); i++; continue; }
      if (QUOTE.test(c)) {
        j = i + 1;
        while (j < n && !QUOTE.test(s.charAt(j))) j++;
        if (j >= n) throw new Unreadable("A quotation mark is not closed");
        out.push({ k: "phrase", v: s.slice(i + 1, j), s: i, e: j + 1 });
        i = j + 1;
        continue;
      }
      if ((m = YEAR_AHEAD.exec(s.slice(i, i + 40)))) {
        out.push({ k: "field", f: "year", v: m[2] ? m[1] + "-" + m[2] : m[1], s: i, e: i + m[0].length });
        i += m[0].length;
        continue;
      }
      for (k = 0; k < FOREIGN.length; k++) {
        if ((m = FOREIGN[k].exec(s.slice(i)))) throw foreign(m[0].replace(/\s+/g, "").replace(/\(.*$/, ""));
      }
      // A word runs to a blank, a quotation mark or a bracket that groups. A
      // bracket inside a word, as in CPI(M), is part of the word, and so is the
      // bracket that closes it. After title: and the like, and after AND, OR
      // or NOT, a bracket groups (M1).
      j = i;
      var depth = 0, ch, head;
      while (j < n) {
        ch = s.charAt(j);
        if (/\s/.test(ch) || QUOTE.test(ch)) break;
        if (ch === "(") {
          head = s.slice(i, j);
          if (OPS[head]) break;
          if (/^[a-z]+:$/i.test(head) && FIELD.test(head)) break;
          depth++;
        } else if (ch === ")") {
          if (!depth) break;
          depth--;
        }
        j++;
      }
      var w = s.slice(i, j);
      if (PUBMED.test(w)) throw foreign(PUBMED.exec(w)[0]);
      if (OPS[w]) out.push({ k: "op", v: w, s: i, e: j });
      else if ((m = FIELD.exec(w)) && m[2] && FIELD.test(m[2])) {
        // a field name straight after another reads as with the brackets
        // (M22): title:exact:US is title:(exact:US)
        out.push({ k: "field", f: m[1].toLowerCase(), v: "", s: i, e: i + m[1].length + 1 });
        i += m[1].length + 1;
        continue;
      }
      else if (m) out.push({ k: "field", f: m[1].toLowerCase(), v: m[2], s: i, e: j });
      else out.push({ k: "word", v: w, s: i, e: j });
      i = j;
    }
    return out;
  }

  function escape(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  // ------------------------------------------------------------ words, whole

  // A letter or a digit of any script, or a mark that belongs to one: what a
  // word is made of. Everything else, ’ and ‐ among them, is an edge.
  var LETTER = "[\\p{L}\\p{N}\\p{M}]";
  var IS_LETTER = /^[\p{L}\p{N}\p{M}]$/u;

  // One word of a phrase as a pattern (M4): a star at its end for any ending,
  // at its start for any beginning; a hyphen inside for the hyphen, a blank or
  // nothing. A word that begins or ends with a letter has an edge there.
  // `pieces` gathers what must stand in the text, for a quick look before the
  // pattern is tried.
  function wordPattern(word, pieces) {
    var lead = /^\*/.test(word), trail = /\*$/.test(word);
    var core = word.replace(/^\*+/, "").replace(/\*+$/, "");
    if (!core) return { body: LETTER + "+", start: true, end: true };
    var body = "", run = "", i = 0, c;
    while (i < core.length) {
      c = core.charAt(i);
      if (c === "-" && i > 0) {
        var e = i;
        while (e < core.length && core.charAt(e) === "-") e++;
        if (e < core.length) {                       // a hyphen inside the word
          body += "(?:-+|\\s+)?";
          if (run) pieces.push(run);
          run = "";
          i = e;
          continue;
        }
      }
      body += escape(c);
      run += c;
      i++;
    }
    if (run) pieces.push(run);
    return {
      body: (lead ? LETTER + "*" : "") + body + (trail ? LETTER + "*" : ""),
      start: lead || IS_LETTER.test(core.charAt(0)),
      end: trail || IS_LETTER.test(core.charAt(core.length - 1)),
      lead: lead,
      first: firstRun(core)
    };
  }

  // The letters a word begins with, up to its first hyphen inside: what the
  // pattern looks for first.
  function firstRun(core) {
    var k = core.indexOf("-", 1);
    return k < 0 ? core : core.slice(0, k);
  }

  // Where the word that holds position i begins (a pair of surrogates is one
  // character).
  function wordStart(t, i) {
    while (letterBefore(t, i)) {
      var c = t.charCodeAt(i - 1);
      i -= c >= 0xdc00 && c <= 0xdfff && i >= 2 ? 2 : 1;
    }
    return i;
  }

  var EDGE_AFTER = "(?![\\p{L}\\p{N}\\p{M}])";

  // Is the character just before position i a letter? (A pair of surrogates
  // is one character.)
  function letterBefore(t, i) {
    if (i <= 0) return false;
    var c = t.charCodeAt(i - 1);
    return IS_LETTER.test(c >= 0xdc00 && c <= 0xdfff && i >= 2 ? t.slice(i - 2, i) : t.charAt(i - 1));
  }

  // Whole words side by side, made once for a search. The pattern begins with
  // the words themselves, so that the browser finds them quickly; the edge
  // before the first word is looked at for each place found. `quick` is a look
  // at the folded text first, for exact:, whose own text is longer to make.
  function phraseTest(words, where, quick) {
    var pieces = [], parts = words.map(function (x) { return wordPattern(x, pieces); });
    var src = parts.map(function (p) { return p.body; }).join("(?:\\s+|-+)") +
      (parts[parts.length - 1].end ? EDGE_AFTER : "");
    var re = new RegExp(src, "gu");
    var start = parts[0].start;
    var low = quick ? pieces.map(fold) : null;
    // A first word that begins with a star (M24): the pattern is tried only at
    // the start of each word that holds its letters, not at every place.
    var anchor = parts[0].lead && parts[0].first ? parts[0].first : null;
    var at = anchor ? new RegExp(src, "yu") : null;
    return function (w) {
      var k, m;
      if (low) for (k = 0; k < low.length; k++) if (w.text.indexOf(low[k]) < 0) return false;
      var t = where(w);
      for (k = 0; k < pieces.length; k++) if (t.indexOf(pieces[k]) < 0) return false;
      if (anchor) {
        var from = 0, i, ws, last = -1;
        while ((i = t.indexOf(anchor, from)) >= 0) {
          ws = wordStart(t, i);
          if (ws !== last) {
            last = ws;
            at.lastIndex = ws;
            if (at.test(t)) return true;
          }
          from = i + 1;
        }
        return false;
      }
      re.lastIndex = 0;
      while ((m = re.exec(t))) {
        if (!start || !letterBefore(t, m.index)) return true;
        re.lastIndex = m.index + 1;
      }
      return false;
    };
  }

  // author:"Mudde, Cas" and the like (M15): every word typed belongs to one
  // and the same person, in any order; one letter stands for a first name.
  function nameWords(s) {
    return s.replace(/[,.]/g, " ").split(/[\s-]+/).filter(Boolean);
  }
  function personTest(value, get) {
    var typed = nameWords(fold(value));
    if (!typed.length) throw new Unreadable("A pair of quotation marks is empty");
    function fits(t, word, given) {
      var star = /\*$/.test(t), core = t.replace(/\*+$/, "");
      if (!core) return true;
      if (core.length === 1 && !star) return given && word.charAt(0) === core;
      return star ? word.indexOf(core) === 0 : word === core;
    }
    function person(p) {
      var all = p.given.map(function (x) { return [x, true]; }).concat(p.family.map(function (x) { return [x, false]; }));
      var used = [];
      function place(k) {
        if (k === typed.length) return true;
        for (var i = 0; i < all.length; i++) {
          if (used[i] || !fits(typed[k], all[i][0], all[i][1])) continue;
          used[i] = true;
          if (place(k + 1)) return true;
          used[i] = false;
        }
        return false;
      }
      return place(0);
    }
    return function (w) {
      var list = get(w, "persons") || [];
      for (var i = 0; i < list.length; i++) if (person(list[i])) return true;
      return false;
    };
  }

  // ------------------------------------------------------------ one term

  function term(value, field, isPhrase, exact, get) {
    if (field === "year") return yearTerm(value);
    if (field === "doi") {
      var d = fold(value).replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:)/, "").trim();
      if (!d) throw new Unreadable(isPhrase ? "A pair of quotation marks is empty" : "doi: needs a word after it");
      return function (w) { return (get(w, "doi") || "").indexOf(d) >= 0; };
    }
    if (field === "author" && isPhrase && !exact) return personTest(value, get);
    if (isPhrase || exact) {
      var words = (exact ? foldCase(value) : fold(value)).split(/\s+/).filter(Boolean);
      if (!words.length) throw new Unreadable(isPhrase ? "A pair of quotation marks is empty" : "exact: needs a word after it");
      // a lone star stands for any one word; five in one pair at most (M24)
      if (words.filter(function (x) { return /^\*+$/.test(x); }).length > MAX_STARS) {
        throw new Unreadable("A pair of quotation marks can hold five lone stars at most.");
      }
      var name = exact ? (field ? "own:" + field : "own") : field;
      return phraseTest(words, name
        ? function (w) { return get(w, name) || ""; }
        : function (w) { return w.text; }, exact);
    }
    var plain = fold(value).split(/\s+/).filter(Boolean).map(bare);
    var where = field
      ? function (w) { return get(w, field) || ""; }
      : function (w) { return w.text; };
    return function (w) {
      var t = where(w);
      for (var i = 0; i < plain.length; i++) if (t.indexOf(plain[i]) < 0) return false;
      return true;
    };
  }

  function yearTerm(value) {
    var v = String(value).trim(), m;
    if ((m = /^(\d{4})$/.exec(v))) {
      var y = +m[1];
      return function (w) { return w.year === y; };
    }
    if ((m = /^(\d{4})\s*[-\u2010-\u2015\u2212]\s*(\d{4})$/.exec(v))) {
      var a = Math.min(+m[1], +m[2]), b = Math.max(+m[1], +m[2]);
      return function (w) { return typeof w.year === "number" && w.year >= a && w.year <= b; };
    }
    throw new Unreadable("year: takes a year or a range such as 2015-2020");
  }

  // ------------------------------------------------------------ the order

  function parse(list, get) {
    var at = 0;
    var fieldNow = null, exactNow = false;
    function peek() { return list[at]; }
    function isOp(t, v) { return t && t.k === "op" && (!v || t.v === v); }
    function nothingAfter(t) { return !t || t.k === ")" || isOp(t, "AND") || isOp(t, "OR"); }

    function anyOr() {
      var left = allAnd();
      while (isOp(peek(), "OR")) {
        at++;
        if (nothingAfter(peek())) throw new Unreadable("OR needs words on both sides");
        left = either(left, allAnd());
      }
      return left;
    }
    function allAnd() {
      var left = notOne();
      for (;;) {
        var t = peek();
        if (!t || t.k === ")" || isOp(t, "OR")) return left;
        if (isOp(t, "AND")) {
          at++;
          if (nothingAfter(peek())) throw new Unreadable("AND needs words on both sides");
        }
        left = both(left, notOne());
      }
    }
    function notOne() {
      if (isOp(peek(), "NOT")) {
        at++;
        if (nothingAfter(peek())) throw new Unreadable("NOT needs words after it");
        var inner = notOne();
        return function (w) { return !inner(w); };
      }
      return one(null, false);
    }
    // `field` and `exact` come from a field name just before (title:, exact:).
    function one(field, exact) {
      var t = peek();
      var named = field || (exact ? "exact" : "");
      if (!t) throw new Unreadable(named ? named + ": needs a word after it" : "A bracket is not closed");
      if (t.k === "op") {
        if (named) throw new Unreadable(named + ": needs a word after it");
        throw new Unreadable(t.v === "NOT" ? "NOT needs words after it" : t.v + " needs words on both sides");
      }
      if (t.k === ")") {
        if (named) throw new Unreadable(named + ": needs a word after it");
        throw new Unreadable("A closing bracket has no opening one");
      }
      at++;
      var f = field || fieldNow, x = exact || exactNow;
      if (t.k === "(") {
        if (peek() && peek().k === ")") throw new Unreadable("A pair of brackets is empty");
        var savedF = fieldNow, savedX = exactNow;
        fieldNow = f;
        exactNow = x;
        var inner = anyOr();
        fieldNow = savedF;
        exactNow = savedX;
        if (!peek() || peek().k !== ")") throw new Unreadable("A bracket is not closed");
        at++;
        return inner;
      }
      if (t.k === "phrase") return term(t.v, f, true, x, get);
      if (t.k === "field") {
        if (t.f === "exact") {
          if (t.v) return term(t.v, f, false, true, get);
          return one(field, true);
        }
        if (t.v) return term(t.v, t.f, false, x, get);
        return one(t.f, exact);
      }
      return term(t.v, f, false, x, get);
    }
    var out = anyOr();
    if (at < list.length) throw new Unreadable("A closing bracket has no opening one");
    return out;
  }

  function both(a, b) { return function (w) { return a(w) && b(w); }; }

  // The page asks about one work several times for one search (the list and
  // the count beside each filter), so the answer is kept for the search. A
  // work whose text changes (the abstracts arriving) needs a new read.
  function remember(test) {
    var seen = typeof WeakMap === "function" ? new WeakMap() : null;
    if (!seen) return test;
    return function (w) {
      var v = seen.get(w);
      if (v === undefined) { v = test(w); seen.set(w, v); }
      return v;
    };
  }
  function either(a, b) { return function (w) { return a(w) || b(w); }; }

  // ------------------------------------------------------------ the reader

  function read(typed, get) {
    var q = str(typed).trim();
    if (!q) return { test: null, plain: true };
    if (q.length > MAX_CHARS) return { error: "A search can hold 1,500 characters at most" };
    var list;
    try { list = tokens(q); } catch (err) { if (err instanceof Unreadable) return { error: err.words }; throw err; }
    // No AND, OR or NOT, no field and no quotation mark: brackets alone group
    // nothing, so the words are read as before, brackets and all, with the
    // marks levelled and a star or a mark at a word's end left out.
    var plain = list.every(function (t) { return t.k === "word" || t.k === "(" || t.k === ")"; });
    if (plain) {
      var words = fold(q).split(/\s+/).filter(Boolean).map(bare);
      return {
        plain: true,
        test: function (w) {
          for (var i = 0; i < words.length; i++) if (w.text.indexOf(words[i]) < 0) return false;
          return true;
        }
      };
    }
    try {
      return { plain: false, test: remember(parse(list, get || function () { return ""; })) };
    } catch (err) {
      if (err instanceof Unreadable) return { error: err.words };
      throw err;
    }
  }

  // The pieces of a string as the box reads them, each with where it stands in
  // the string (s, e), for The Box Asks (library/ask.js), which rewrites one
  // piece and leaves the rest as typed. null for a string that cannot be read.
  function parts(typed) {
    var q = str(typed);
    if (!q.trim() || q.trim().length > MAX_CHARS || !read(q).test) return null;
    try { return tokens(q); } catch (err) { if (err instanceof Unreadable) return null; throw err; }
  }

  var api = { read: read, parts: parts, fold: fold, foldCase: foldCase, nameWords: nameWords, MAX_CHARS: MAX_CHARS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PVSearch = api;
})(typeof window !== "undefined" ? window : this);
