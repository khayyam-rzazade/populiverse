/* PopuliVerse Library: The Box Asks (master plan, section 18, stage 2, batch 8a,
 * claude/stage2-batch8a-box-asks-plan.md).
 *
 * Under the search box, a quiet line that says what the typed words also find
 * or miss, with the number of works, and one press that rewrites the search.
 * The list never changes by itself: the reader says yes by pressing and no by
 * doing nothing. This file only works out the lines; library.js draws them.
 *
 * The eight lines, in the order they are given (at most two at a time; the
 * lines are looked for in this order, and within one step the first words
 * of the search come first; a word may carry two lines, but a word that a
 * habit line reads carries no other):
 *   H  habits of other databases: or, not, a minus, NEAR and the like
 *   A  a plain word found inside longer words (EU in Europe)
 *   B  a word in quotation marks written two ways (US and us)
 *   F  a country or a region that the Library has tagged
 *   G  the short and the long names of a party
 *   C  the British or American spelling (polarisation, polarization)
 *   D  a plural that does not hold the singular (party, parties)
 *   E  a hyphen, a blank or the two parts joined (right-wing)
 *
 * The rules of every line:
 *   - The number a line names is counted on the Library as it is, with the
 *     filters as they are ticked. It is the number of works the list shows
 *     after the press ("in N more works": that many more than now).
 *   - No line without a counted number, and none when the press would change
 *     nothing. A press writes an ordinary search (and, for F, ticks a filter).
 *   - A string that cannot be read, a title of four words or more typed
 *     whole and a search of more than 12 words and phrases get no line. (A
 *     DOI gets none either: no line reads a word made of digits and marks.)
 *   - Only what was typed is read: a word inside brackets, after NOT or in a
 *     field, and anything written with exact:, is the reader's own choice.
 *     A, B and F read no search with OR at its top, where their sentence
 *     would not hold.
 *
 * PVAsk.lines(typed, ctx) gives the lines, each
 *   { kind: "A", text: "...", n: 332, more: false, now: 4093,
 *     press: { search: "exact:EU", tick: null }, at: 0 }
 * where ctx holds
 *   works        the works, as library.js prepares them (w.text, w.e, w.values)
 *   field        library.js, fieldText(), for search.js
 *   keep(w)      whether a work fits the filters (everything but the search)
 *   has(w, tag)  whether a work carries a tag
 *   ticked(tag)  whether that filter is ticked already
 *   raw(w)       the work's own words, with their capitals and accents
 *   words        PVAsk.wordsOf(works): the words of the Library
 *   names        library/names.json, or null
 *   cache        an object kept from one call to the next, emptied when the
 *                works' text changes
 *
 * It runs in the browser (window.PVAsk) and in node, for its test
 * (scripts/test_ask.js). Nothing is sent anywhere and nothing is kept about
 * the reader.
 */
(function (root) {
  "use strict";

  var S = root.PVSearch || (typeof require === "function" ? require("./search.js") : null);

  var MAX_LINES = 2;
  var MAX_WORDS = 12;                                       // the box asks about a search of up to 12 words and phrases

  // ------------------------------------------------------------ small things

  function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function works(n) { return thousands(n) + (n === 1 ? " work" : " works"); }
  function more(n) { return thousands(n) + " more " + (n === 1 ? "work" : "works"); }
  function and(list) {
    return list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
  }
  // A plain word without the marks at its end that do not count (search.js)
  function bare(v) { var t = v.replace(/[,.:;?!*]+$/, "").replace(/^\*+/, ""); return t || v; }
  function letters(v) { return /^[\p{L}\p{N}\p{M}]+$/u.test(v) && /\p{L}/u.test(v); }
  function allCaps(v) { return v === v.toUpperCase() && v !== v.toLowerCase(); }
  function lowerOne(v) { return v.charAt(0) === v.charAt(0).toLowerCase(); }
  // A name or a word as typed into a search: in quotation marks when it holds
  // a blank or a mark, with any quotation mark inside left out.
  function phrase(v) { return "\"" + String(v).replace(/["\u201c\u201d\u201e\u201f\u2033]/g, "").replace(/\s+/g, " ").trim() + "\""; }
  function exactOf(v) { return /^[\p{L}\p{N}]+$/u.test(v) ? "exact:" + v : "exact:" + phrase(v); }
  // The same case as the word typed: Polarisation gives Polarization.
  function likeTyped(typed, word) {
    if (allCaps(typed) && typed.length > 1) return word.toUpperCase();
    if (!lowerOne(typed)) return word.charAt(0).toUpperCase() + word.slice(1);
    return word;
  }

  // Places and party names are compared folded, with hyphens as blanks.
  function plainName(s) { return S.fold(s).replace(/-/g, " ").replace(/\s+/g, " ").trim(); }

  // ------------------------------------------------------------ the words of the Library

  // Every word of the Library's text (what a plain word is looked for in),
  // with the number of works that hold it; the words written with a hyphen,
  // by the same word joined; and every title, for "a title typed whole".
  // Made once, after the abstracts have arrived. (Like search.js, the patterns
  // of this file write every letter or mark outside plain ASCII as a code.)
  var TOKEN = /[a-z0-9\u00df-\u00f6\u00f8-\u024f\u0370-\u03ff\u0400-\u04ff]+(?:-[a-z0-9\u00df-\u00f6\u00f8-\u024f\u0370-\u03ff\u0400-\u04ff]+)*/g;

  function titleKey(s) { return S.fold(s).replace(/["\u201c\u201d\u201e\u201f\u2033]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim(); }

  // A title of four words or more typed whole asks nothing (M30): the reader
  // is looking for that work. A title of one to three words is also a search
  // anyone might type (Populism in Europe), so it asks as any other.
  var TITLE_WORDS = 4;

  function newWords() { return { vocab: new Map(), hy: new Map(), titles: new Set(), done: 0 }; }

  // Each word keeps one number: the works that hold it times K, plus the
  // last work it was seen in, so that a work counts once (K is far above the
  // number of works the Library will ever hold).
  var K = 1048576;
  function seen(map, key, i) {
    var v = map.get(key);
    if (v === undefined) map.set(key, K + i);
    else if (v % K !== i) map.set(key, v - (v % K) + K + i);
  }
  function worksOf(v) { return v === undefined ? 0 : Math.floor(v / K); }

  function addWork(acc, w, i) {
    var vocab = acc.vocab, hy = acc.hy, t = w.text || "", m, tok, k, parts, h, joined;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(t))) {
      tok = m[0];
      if (tok.indexOf("-") < 0) { seen(vocab, tok, i); continue; }
      joined = tok.replace(/-/g, "");
      h = hy.get(joined);
      if (!h) hy.set(joined, (h = new Map()));
      seen(h, tok, i);
      parts = tok.split("-");
      for (k = 0; k < parts.length; k++) seen(vocab, parts[k], i);
    }
    if (w.e && w.e.title) {
      var tk = titleKey(w.e.title);
      if (tk.split(" ").length >= TITLE_WORDS) acc.titles.add(tk);
    }
    acc.done = i + 1;
  }

  function wordsOf(list) {
    var acc = newWords();
    for (var i = 0; i < list.length; i++) addWork(acc, list[i], i);
    return acc;
  }

  // The same in small steps, so that typing is never held up while it is made.
  function wordsLater(list, done) {
    var acc = newWords(), i = 0, stopped = false;
    function step() {
      if (stopped) return;
      var end = Math.min(list.length, i + 1000);
      for (; i < end; i++) addWork(acc, list[i], i);
      if (i < list.length) setTimeout(step, 0); else done(acc);
    }
    setTimeout(step, 0);
    return { stop: function () { stopped = true; } };
  }

  function held(ctx, word) { return worksOf(ctx.words.vocab.get(word)); }

  // ------------------------------------------------------------ counting

  // The number of works of the view that a search finds: the filters as they
  // are ticked, and a tag when the press ticks one. Each search is read once.
  function counter(ctx) {
    var tests = {}, memo = {};
    function test(q) {
      if (tests[q] !== undefined) return tests[q];
      var r = q.trim() ? S.read(q, ctx.field) : { test: null };
      return (tests[q] = r.error ? false : r.test);
    }
    function count(q, tag) {
      var key = (tag || "") + "\u0000" + q;
      if (memo[key] !== undefined) return memo[key];
      var t = test(q), n = 0, list = ctx.works, i, w;
      if (t === false) return (memo[key] = -1);
      for (i = 0; i < list.length; i++) {
        w = list[i];
        if (!ctx.keep(w) || (tag && !ctx.has(w, tag)) || (t && !t(w))) continue;
        n++;
      }
      return (memo[key] = n);
    }
    // How many works of the view the first search finds and the second does not.
    function lost(a, b, tag) {
      var ta = test(a), tb = test(b), n = 0, list = ctx.works, i, w;
      if (ta === false || tb === false) return -1;
      for (i = 0; i < list.length; i++) {
        w = list[i];
        if (!ctx.keep(w)) continue;
        if (ta && !ta(w)) continue;
        if ((tag && !ctx.has(w, tag)) || (tb && !tb(w))) n++;
      }
      return n;
    }
    // The number of works of the whole Library, filters aside: how the
    // Library itself writes a word.
    function library(q) {
      var memo2 = ctx.cache.library || (ctx.cache.library = {});
      if (memo2[q] !== undefined) return memo2[q];
      var t = test(q), n = 0, list = ctx.works, i;
      if (t === false) return (memo2[q] = -1);
      for (i = 0; i < list.length; i++) if (!t || t(list[i])) n++;
      return (memo2[q] = n);
    }
    return { count: count, lost: lost, test: test, library: library };
  }

  // The written form of a word that the Library uses most (Europe for europe),
  // from up to 200 works that hold it; `only` narrows the works looked at.
  function formOf(ctx, word, only, skip) {
    var seen = {}, best = word, top = 0, looked = 0, list = ctx.works, i, w, m, tok, f;
    var re = /[\p{L}\p{N}\p{M}]+/gu;
    for (i = 0; i < list.length && looked < 200; i++) {
      w = list[i];
      if (w.text.indexOf(word) < 0 || (only && !only(w))) continue;
      looked++;
      var raw = ctx.raw(w);
      re.lastIndex = 0;
      while ((m = re.exec(raw))) {
        tok = m[0];
        if (Math.abs(tok.length - word.length) > 2 || tok === skip) continue;
        f = S.fold(tok);
        if (f !== word) continue;
        seen[tok] = (seen[tok] || 0) + 1;
        if (seen[tok] > top) { top = seen[tok]; best = tok; }
      }
    }
    return best;
  }

  // ------------------------------------------------------------ the pieces of the search

  // A minus as other databases write it (M21 of the second check): any dash
  // that search.js levels to a hyphen, straight before a letter or a digit
  // (-europe, and the same after an en dash), or alone straight before a
  // quotation mark (-"far right"). Such a word is never read as a place.
  var DASH = "[-\u2010-\u2015\u2212\ufe58\ufe63\uff0d]";
  var MINUS_WORD = new RegExp("^" + DASH + "[\\p{L}\\p{N}]", "u");
  var MINUS_ALONE = new RegExp("^" + DASH + "$");

  // What was typed, piece by piece, with what may be asked about each piece.
  function pieces(q) {
    var list = S.parts(q);
    if (!list) return null;
    var depth = 0, i, t, prev, next;
    for (i = 0; i < list.length; i++) {
      t = list[i];
      next = list[i + 1];
      t.minus = t.k === "word" && (MINUS_WORD.test(t.v) ||
        (MINUS_ALONE.test(t.v) && !!next && next.k === "phrase" && next.s === t.e));
    }
    for (i = 0; i < list.length; i++) {
      t = list[i];
      if (t.k === ")") depth--;
      t.depth = depth;
      if (t.k === "(") depth++;
      prev = list[i - 1];
      t.free = t.depth === 0 && (t.k === "word" || t.k === "phrase") &&
        !(prev && prev.k === "op" && prev.v === "NOT") && !(prev && prev.k === "field" && !prev.v) &&
        !(prev && prev.minus && t.k === "phrase" && prev.e === t.s);
      t.at = i;
    }
    return list;
  }

  function swap(q, from, to, text) { return q.slice(0, from) + text + q.slice(to); }

  // The search with a piece taken out: the blanks round it closed up, and an
  // AND left without a word taken out too.
  function without(q, from, to) {
    var left = q.slice(0, from).replace(/\s+$/, ""), right = q.slice(to).replace(/^\s+/, "");
    var out = left && right ? left + " " + right : left + right;
    if (!out.trim() || !S.read(out).error) return out.trim();
    var l2 = left.replace(/\s*\bAND$/, ""), r2 = right.replace(/^AND\b\s*/, "");
    out = (l2 !== left ? (l2 && right ? l2 + " " + right : l2 + right) : (left && r2 ? left + " " + r2 : left + r2)).trim();
    return S.read(out).error ? null : out;
  }

  // ------------------------------------------------------------ H. habits of other databases

  var PROX = /^(NEAR(\/\d+)?|[Ww]\/\d+|PRE\/\d+|ADJ\d*)$/;

  function orWord(x) { return !!x && x.k === "word" && x.depth === 0 && (x.v === "or" || x.v === "Or"); }

  function lineH(q, list, cnt, out) {
    // up to five words, or and not not counted (M19)
    var nWords = list.filter(function (t) { return (t.k === "word" && !/^(or|Or|not|Not)$/.test(t.v)) || t.k === "phrase"; }).length;
    if (nWords > 5) return;
    var now = cnt.count(q), chained = {};
    list.forEach(function (t, i) {
      if (out.length >= MAX_LINES) return;                    // two found: no more is worked out (M35)
      if (t.depth !== 0 || t.k !== "word") return;
      var a = list[i - 1], b = list[i + 1];
      var side = function (x) { return x && (x.k === "word" || x.k === "phrase") && x.depth === 0; };
      var item = function (x) { return side(x) && !orWord(x); };
      var search, n, text;
      if (orWord(t) && side(a) && side(b)) {
        // A run of words joined by or is written at one press (M19): Hungary
        // or Poland or Czechia becomes Hungary OR Poland OR Czechia, in
        // brackets when anything else stands in the search.
        if (chained[i]) return;
        var first = i - 1, last = i + 1, k, items = [];
        while (orWord(list[last + 1]) && item(list[last + 2])) last += 2;
        for (k = first + 1; k < last; k += 2) chained[k] = true;
        for (k = first; k <= last; k += 2) items.push(q.slice(list[k].s, list[k].e));
        var alone = first === 0 && last === list.length - 1;
        search = swap(q, list[first].s, list[last].e, (alone ? "" : "(") + items.join(" OR ") + (alone ? "" : ")"));
        n = cnt.count(search);
        if (n < 0 || n === now) return;
        text = (items.length === 2 ? "For either word" : "For any of the words") + ", write OR in capitals. " + search + ": " + works(n) + ".";
        out.push({ kind: "H", text: text, n: n, more: false, now: now, press: { search: search }, at: i, span: [list[first].at, list[last].at] });
      } else if ((t.v === "not" || t.v === "Not") && side(b)) {
        search = swap(q, t.s, t.e, "NOT");
        n = cnt.count(search);
        if (n < 0 || n === now) return;
        text = "To leave a word out, write NOT in capitals. " + search + ": " + works(n) + ".";
        out.push({ kind: "H", text: text, n: n, more: false, now: now, press: { search: search }, at: i, span: [i, b.at] });
      } else if (t.minus && (!a || a.k !== "op")) {
        // -europe, a minus written with another dash, or -"far right" (M21)
        var alonePhrase = t.v.length === 1;
        search = swap(q, t.s, t.s + 1, "NOT ");
        n = cnt.count(search);
        if (n < 0 || n === now) return;
        text = "To leave a word out, write NOT in capitals. " + search + ": " + works(n) + ".";
        out.push({ kind: "H", text: text, n: n, more: false, now: now, press: { search: search }, at: i, span: [i, alonePhrase ? b.at : i] });
      } else if (PROX.test(t.v) && side(a) && side(b)) {
        search = without(q, t.s, t.e);
        if (search === null) return;
        n = cnt.count(search);
        if (n < 0 || n === now) return;
        text = "The box does not read " + t.v + ". Without it, works that hold both words: " + thousands(n) + ".";
        out.push({ kind: "H", text: text, n: n, more: false, now: now, press: { search: search }, at: i, span: [i, i] });
      }
    });
  }

  // Words that H reads, and so no other line.
  function habit(t) { return t.k === "word" && (/^(or|Or|not|Not)$/.test(t.v) || !!t.minus || PROX.test(t.v)); }

  // ------------------------------------------------------------ A. inside longer words

  // A word that stands alone in more than one work in ten of the Library
  // (it, is, at, an) is an everyday word: everyone knows it sits inside others.
  // A word typed in capitals is pressed with exact: where the Library writes
  // it in capitals in 10 works or more, the floor of line B, or in one work in
  // ten (EU, US, and UN in 13 works since M26 of the second check, not the
  // French and Spanish un), and in quotation marks where it does not (EUROPE,
  // which only titles set in capitals hold).
  //
  // The mends of Fable's second check
  // (claude/stage2-batch8a-mends-and-box-asks-check-section18.md):
  //
  // A word's own family is no other word (M18). For a word of five letters or
  // more, a longer word that begins with it (movements, leadership) is its own
  // family; for a word of two to four letters, its plain plural (EUs, wars).
  // The line shows only where the word is found mostly inside other words
  // (present in representation, EU in Europe), and names only those.
  //
  // A longer word is named only where it stands in the works' own words,
  // title, authors, journal or book and abstract (M27): not a piece of a DOI.
  function family(w, k) {
    return w.length <= 4 ? (k === w + "s" || k === w + "es") : k.indexOf(w) === 0;
  }
  function familySearch(v, w) {
    return w.length <= 4 ? "(" + [w, w + "s", w + "es"].map(phrase).join(" OR ") + ")" : phrase(v + "*");
  }
  function ownHolds(ctx, k) {
    var memo = ctx.cache.own || (ctx.cache.own = {});
    if (memo[k] !== undefined) return memo[k];
    var re = new RegExp("(?:^|[^\\p{L}\\p{N}\\p{M}])" + k + "(?![\\p{L}\\p{N}\\p{M}])", "u");
    var list = ctx.works, i, w, own;
    for (i = 0; i < list.length; i++) {
      w = list[i];
      if (w.text.indexOf(k) < 0) continue;
      own = [ctx.field(w, "title"), ctx.field(w, "author"), ctx.field(w, "journal"), ctx.field(w, "abstract")].join(" ");
      if (re.test(own)) return (memo[k] = true);
    }
    return (memo[k] = false);
  }

  function lineA(ctx, q, t, cnt, out) {
    var v = bare(t.v), w = S.fold(v);
    if (w.length < 2 || !letters(v)) return;
    var whole = cnt.library(phrase(v));
    if (whole * 10 > ctx.works.length) return;
    var now = cnt.count(q);
    var inCaps = allCaps(v) ? cnt.library("exact:" + v) : 0;
    var caps = allCaps(v) && (inCaps >= 10 || inCaps * 10 >= whole);
    var search = swap(q, t.s, t.e, caps ? "exact:" + v : phrase(v));
    var n = cnt.count(search);
    if (n < 1 || n * 2 >= now) return;
    if (cnt.count(swap(q, t.s, t.e, familySearch(v, w))) * 2 >= now) return;
    var longer = [];
    ctx.words.vocab.forEach(function (v, k) {
      if (k.length > w.length && k.indexOf(w) >= 0 && !family(w, k)) longer.push([k, worksOf(v)]);
    });
    longer.sort(function (x, y) { return y[1] - x[1] || (x[0] < y[0] ? -1 : 1); });
    var named = [];
    for (var i = 0; i < longer.length && named.length < 3; i++) {
      if (ownHolds(ctx, longer[i][0])) named.push(formOf(ctx, longer[i][0]));
    }
    if (!named.length) return;
    out.push({ kind: "A", text: v + " also finds " + and(named) + ". With only the word " + v + ": " + works(n) + ".",
      n: n, more: false, now: now, press: { search: search }, at: t.at, span: [t.at, t.at] });
  }

  // ------------------------------------------------------------ B. capitals

  function lineB(ctx, q, t, cnt, out) {
    var v = t.v.trim();
    if (v.length < 2 || !letters(v)) return;
    var caps = v.toUpperCase(), w = S.fold(v);
    var now = cnt.count(q);
    var search = swap(q, t.s, t.e, "exact:" + caps);
    var n = cnt.count(search);
    var others = n < 0 ? -1 : now - n;
    // each way in 10 works or more, and the capitals in one work in ten at
    // least (not THE, which only titles set in capitals hold)
    if (n < 10 || others < 10 || n * 10 < now || cnt.lost(search, q) !== 0) return;
    var pressed = cnt.test(search), typedTest = cnt.test(q);
    var other = formOf(ctx, w, function (x) { return ctx.keep(x) && (!typedTest || typedTest(x)) && !pressed(x); }, caps);
    out.push({ kind: "B", text: caps + " in capitals: " + works(n) + ". The other " + thousands(others) + " write " + other + ".",
      n: n, more: false, now: now, press: { search: search }, at: t.at, span: [t.at, t.at] });
  }

  // ------------------------------------------------------------ F and G. places and parties

  function nameIndex(ctx) {
    var c = ctx.cache.nameIndex;
    if (c && c.of === ctx.names) return c;
    c = { of: ctx.names, place: new Map(), star: [], exact: new Map(), short: new Map(), name: new Map() };
    var names = ctx.names || {};
    (names.places || []).forEach(function (p) {
      (p.names || []).forEach(function (n) {
        if (/\*$/.test(n)) c.star.push([plainName(n.replace(/\*+$/, "")), p]);
        else if (!c.place.has(plainName(n))) c.place.set(plainName(n), p);
      });
      (p.exact || []).forEach(function (x) { c.exact.set(x, p); });
    });
    (names.parties || []).forEach(function (p) {
      if (p.short) c.short.set(p.short, p);
      (p.names || []).forEach(function (n) {
        var k = plainName(n);
        if (!c.name.has(k)) c.name.set(k, []);
        c.name.get(k).push(p);
      });
    });
    ctx.cache.nameIndex = c;
    return c;
  }

  function placeOf(ix, typed, single) {
    if (single && ix.exact.has(typed)) return ix.exact.get(typed);
    if (single && ix.exact.has(bare(typed))) return ix.exact.get(bare(typed));
    var k = plainName(typed);
    if (!k) return null;
    if (ix.place.has(k)) return ix.place.get(k);
    for (var i = 0; i < ix.star.length; i++) {
      var stem = ix.star[i][0];
      if (k.indexOf(stem) === 0 && /^\p{L}*$/u.test(k.slice(stem.length))) return ix.star[i][1];
    }
    return null;
  }

  // The parties a typed word or phrase names: a short name with its capitals
  // as written; a name or an original name, written with a capital.
  function partiesOf(ix, typed, single) {
    var v = single ? bare(typed) : typed;
    if (ix.short.has(v)) return [{ party: ix.short.get(v), short: true }];
    if (lowerOne(v.trim())) return [];
    var list = ix.name.get(plainName(v)) || [];
    return list.map(function (p) { return { party: p, short: false }; });
  }

  // The places and parties of the search: each quoted phrase, and among
  // plain words side by side the longest run that is a name. A single word
  // next to a word written with a capital that is no name itself is read as
  // part of a longer name (European Union, Orbán Hungary) and gives no line.
  function namesIn(ctx, list) {
    if (!ctx.names) return [];
    var ix = nameIndex(ctx), found = [], i, j, L;
    for (i = 0; i < list.length; i++) {
      var t = list[i];
      if (!t.free || habit(t)) continue;
      if (t.k === "phrase") {
        var p = placeOf(ix, t.v, true), g = partiesOf(ix, t.v.trim(), true);
        if (p || g.length) found.push({ from: i, to: i, place: p, parties: g, text: t.v.trim() });
        continue;
      }
      for (L = 8; L >= 1; L--) {
        var run = [];
        for (j = i; j < list.length && run.length < L; j++) {
          if (list[j].k !== "word" || !list[j].free || habit(list[j])) break;
          run.push(list[j].v);
        }
        if (run.length !== L) continue;
        var text = run.join(" ");
        var place = placeOf(ix, text, L === 1), parties = partiesOf(ix, text, L === 1);
        if (place || parties.length) {
          found.push({ from: i, to: i + L - 1, place: place, parties: parties, text: L === 1 ? bare(text) : text });
          i += L - 1;
          break;
        }
      }
    }
    // the guard of the capitals next door
    return found.filter(function (f) {
      if (f.from !== f.to || list[f.from].k !== "word") return true;
      var near = [list[f.from - 1], list[f.to + 1]];
      return near.every(function (x) {
        if (!x || x.k !== "word" || x.depth !== 0) return true;
        if (lowerOne(x.v) || !/^\p{L}/u.test(x.v)) return true;
        return found.some(function (o) { return o !== f && o.from <= x.at && x.at <= o.to; });
      });
    });
  }

  function lineF(ctx, q, list, f, cnt, out) {
    var p = f.place;
    if (!p || ctx.ticked(p.tag)) return;
    if (list.some(function (t) { return t.depth === 0 && t.k === "op" && t.v === "OR"; })) return;   // a tag ticked holds for every word
    var a = list[f.from], b = list[f.to], from = a.s, to = b.e, m;
    // an "and" left at the edge goes with the name, as AND does (M29):
    // Hungary and Poland becomes Poland, not "and Poland"
    if (!q.slice(0, from).trim() && (m = /^\s+(and|And|&)(?=\s|$)/.exec(q.slice(to)))) to += m[0].length;
    else if (!q.slice(to).trim() && (m = /(?:^|\s)(and|And|&)\s+$/.exec(q.slice(0, from)))) from = m.index + m[0].indexOf(m[1]);
    var rest = without(q, from, to);
    if (rest === null) return;
    var now = cnt.count(q), n = cnt.count(rest, p.tag);
    if (n < 1) return;
    if (n === now && cnt.lost(q, rest, p.tag) === 0) return;       // the press would change nothing
    var alone = !rest.trim() && !ctx.anyFilter;
    var text = alone ? "The Library has tagged " + works(n) + " as about " + p.about + "."
      : "With the rest of this view, the Library has tagged " + works(n) + " as about " + p.about + ".";
    out.push({ kind: "F", text: text, n: n, more: false, now: now, press: { search: rest, tick: p.tag }, at: f.from, span: [f.from, f.to] });
  }

  // Does a name belong to a party of this country? Only where the Library has
  // tagged most of the works that hold it with that country (whole Library).
  function belongs(ctx, cnt, search, tag) {
    var memo = ctx.cache.belongs || (ctx.cache.belongs = {});
    var key = tag + "\u0000" + search;
    if (memo[key] !== undefined) return memo[key];
    var t = cnt.test(search), n = 0, k = 0, list = ctx.works, i, w;
    if (t === false) return (memo[key] = 0);
    for (i = 0; i < list.length; i++) {
      w = list[i];
      if (t && !t(w)) continue;
      n++;
      if (ctx.has(w, tag)) k++;
    }
    return (memo[key] = n > 0 && k * 2 > n ? n : 0);
  }

  // A short name is read as a name only where three works or more of the
  // Library write it exactly so, the floor of lines C and E (M32 of the check
  // of the second mends): Rep, written once for Representative, is no
  // Republican Party.
  var SHORT_FLOOR = 3;
  function shortHeld(cnt, party) { return !!party.short && cnt.library(exactOf(party.short)) >= SHORT_FLOOR; }

  function lineG(ctx, q, list, f, cnt, out) {
    if (!f.parties.length) return;
    var a = list[f.from], b = list[f.to];
    var now = cnt.count(q);
    for (var c = 0; c < f.parties.length; c++) {
      var party = f.parties[c].party, isShort = f.parties[c].short;
      if (isShort && !shortHeld(cnt, party)) continue;
      var typedForm = isShort ? exactOf(party.short) : phrase(f.text);
      if (!belongs(ctx, cnt, typedForm, party.c)) continue;
      var shown = isShort ? party.short : (party.names.filter(function (n) { return plainName(n) === plainName(f.text); })[0] || f.text);
      var all = (shortHeld(cnt, party) ? [[party.short, exactOf(party.short)]] : []).concat(party.names.map(function (n) { return [n, phrase(n)]; }));
      var others = all.filter(function (x) { return plainName(x[0]) !== plainName(shown) && belongs(ctx, cnt, x[1], party.c); });
      if (!others.length) continue;
      var search = swap(q, a.s, b.e, "(" + [typedForm].concat(others.map(function (x) { return x[1]; })).join(" OR ") + ")");
      var n = cnt.count(search);
      // the other names must add works to the typed name alone
      if (n <= cnt.count(swap(q, a.s, b.e, typedForm))) continue;
      // and the press must find as many works as the name typed finds as a
      // whole word, in any capitals (M20): exact:SYRIZA would leave out Syriza
      if (n < cnt.count(swap(q, a.s, b.e, phrase(isShort ? party.short : f.text)))) continue;
      var covers = cnt.lost(q, search) === 0;
      if (covers && n <= now) continue;                 // the list would stay as it is
      var named = others.map(function (x) { return x[0]; });
      var text = shown + " is also written " + and(named) + (covers
        ? ", in " + more(n - now) + "."
        : ". With " + (named.length === 1 ? "both names" : "all " + (["three", "four", "five", "six"][named.length - 2] || named.length + 1) + " names") + ": " + works(n) + ".");
      out.push({ kind: "G", text: text, n: covers ? n - now : n, more: covers, now: now, press: { search: search }, at: f.from, span: [f.from, f.to] });
      return;
    }
  }

  // ------------------------------------------------------------ C. another spelling

  // British and American twins by a few fixed rules. A twin is offered only
  // when the Library's text holds it, so no list needs upkeep.
  // "our" and "or" only after two letters at least, so that four, hour, tour,
  // source and journal stay as they are.
  function afterTwo(re, to) {
    return function (w) { return w.replace(re, function (m, i) { return i >= 2 ? to : m; }); };
  }
  // The -or and -our twin is read from five letters (labor, labour; M28), the
  // others from six.
  var OR_OUR = [afterTwo(/our/g, "or"), afterTwo(/or/g, "our")];
  var TWINS = [
    [/is(?=[aei])/g, "iz"], [/iz(?=[aei])/g, "is"],
    [/ys(?=[aei])/g, "yz"], [/yz(?=[aei])/g, "ys"],
    OR_OUR[0], OR_OUR[1],
    [/centre/g, "center"], [/center/g, "centre"],
    [/defence/g, "defense"], [/defense/g, "defence"],
    [/sceptic/g, "skeptic"], [/skeptic/g, "sceptic"],
    [/programme(?=s?$)/g, "program"], [/program(?=s?$)/g, "programme"],
    [/travell(?=ed|ing|ers?$)/g, "travel"], [/travel(?=ed|ing|ers?$)/g, "travell"],
    [/judgement/g, "judgment"], [/judgment/g, "judgement"]
  ];

  function twinsOf(ctx, w) {
    var out = [];
    if (w.length < 5 || !/^[a-z]+$/.test(w)) return out;
    (w.length < 6 ? OR_OUR : TWINS).forEach(function (r) {
      var t = typeof r === "function" ? r(w) : w.replace(r[0], r[1]);
      if (t !== w && out.indexOf(t) < 0 && held(ctx, t)) out.push(t);
    });
    return out;
  }

  function lineC(ctx, q, t, cnt, out) {
    var now = cnt.count(q), best = null;
    if (t.k === "word") {
      var v = bare(t.v), w = S.fold(v);
      twinsOf(ctx, w).forEach(function (tw) {
        var shown = likeTyped(v, tw), search = swap(q, t.s, t.e, "(" + v + " OR " + shown + ")");
        var n = cnt.count(search);
        if (n - now >= 3 && (!best || n > best.n)) best = { n: n, search: search, shown: shown };
      });
    } else {
      var words = t.v.trim().split(/\s+/), changed = false;
      var twin = words.map(function (x) {
        if (/\*/.test(x)) return x;
        var tw = twinsOf(ctx, S.fold(x))[0];
        if (!tw) return x;
        changed = true;
        return likeTyped(x, tw);
      });
      if (changed) {
        var sh = twin.join(" "), s2 = swap(q, t.s, t.e, "(" + phrase(t.v) + " OR " + phrase(sh) + ")");
        var n2 = cnt.count(s2);
        if (n2 - now >= 3) best = { n: n2, search: s2, shown: sh };
      }
    }
    if (!best) return;
    out.push({ kind: "C", text: "Also written " + best.shown + ", in " + more(best.n - now) + ".",
      n: best.n - now, more: true, now: now, press: { search: best.search }, at: t.at, span: [t.at, t.at] });
  }

  // ------------------------------------------------------------ D. plurals

  // The plurals that do not hold the singular: party, parties; crisis, crises;
  // woman, women; referendum, referenda; criterion, criteria. In a phrase the
  // plain plurals too, since a phrase finds whole words: nation, nations (for
  // a word of three letters or more).
  function pluralsOf(w, inPhrase) {
    var out = [];
    if (/[^aeiou]y$/.test(w) && w.length >= 3) out.push(w.slice(0, -1) + "ies");
    if (/is$/.test(w) && w.length >= 6) out.push(w.slice(0, -2) + "es");
    if (/man$/.test(w)) out.push(w.slice(0, -3) + "men");
    if (/(um|on)$/.test(w) && w.length >= 7) out.push(w.slice(0, -2) + "a");
    if (inPhrase && w.length >= 3 && !/[^aeiou]y$/.test(w)) out.push(/(s|x|z|ch|sh)$/.test(w) ? w + "es" : w + "s");
    return out;
  }

  function lineD(ctx, q, t, cnt, out) {
    var now = cnt.count(q), best = null;
    if (t.k === "word") {
      var v = bare(t.v), w = S.fold(v);
      if (!/^[a-z]+$/.test(w)) return;
      pluralsOf(w, false).forEach(function (pl) {
        if (!held(ctx, pl)) return;
        var shown = likeTyped(v, pl), search = swap(q, t.s, t.e, "(" + v + " OR " + shown + ")");
        var n = cnt.count(search);
        if (n - now >= 20 && (!best || n > best.n)) best = { n: n, search: search, shown: shown };
      });
    } else {
      var words = t.v.trim().split(/\s+/), last = words[words.length - 1], lw = S.fold(last);
      if (!/^[a-z]+$/.test(lw)) return;
      pluralsOf(lw, true).forEach(function (pl) {
        if (!held(ctx, pl)) return;
        var shown = words.slice(0, -1).concat([likeTyped(last, pl)]).join(" ");
        var search = swap(q, t.s, t.e, "(" + phrase(t.v) + " OR " + phrase(shown) + ")");
        var n = cnt.count(search);
        if (n - now >= 20 && (!best || n > best.n)) best = { n: n, search: search, shown: shown };
      });
    }
    if (!best) return;
    out.push({ kind: "D", text: "Also " + best.shown + ", in " + more(best.n - now) + ".",
      n: best.n - now, more: true, now: now, press: { search: best.search }, at: t.at, span: [t.at, t.at] });
  }

  // ------------------------------------------------------------ E. hyphen, blank or joined

  // Works that hold two parts with a blank between them, as "right wing".
  function blankHeld(ctx, parts) {
    var re = new RegExp("(?:^|[^\\p{L}\\p{N}\\p{M}-])" + parts.join("\\s+") + "(?![\\p{L}\\p{N}\\p{M}])", "u");
    var last = parts[parts.length - 1], list = ctx.works, i;
    for (i = 0; i < list.length; i++) if (list[i].text.indexOf(last) >= 0 && re.test(list[i].text)) return true;
    return false;
  }

  // Every dash that search.js levels is a hyphen here too (M33 of the check of
  // the second mends): right–wing, pasted with an en dash, is right-wing, and
  // the line names right wing and rightwing, not the word typed.
  var DASHES = new RegExp(DASH, "g");

  function lineE(ctx, q, t, cnt, out) {
    var v = bare(t.v).replace(DASHES, "-"), w = S.fold(v), hyph, parts;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(w)) return;
    if (w.indexOf("-") > 0) hyph = w;
    else {
      var forms = ctx.words.hy.get(w);
      if (!forms) return;
      var top = null;
      forms.forEach(function (v, k) { if (!top || worksOf(v) > top[1]) top = [k, worksOf(v)]; });
      // A hyphen form is read only where the Library writes it so in 1 in 50
      // of the works that hold the joined word at least (M17): not a word
      // broken at a line's end in one abstract (Europe-an, are-as).
      if (top[1] * 50 < held(ctx, w)) return;
      hyph = top[0];
    }
    parts = hyph.split("-");
    if (parts.some(function (p) { return !/[a-z]/.test(p); })) return;
    var joined = parts.join(""), blank = parts.join(" ");
    // a word typed with its hyphen keeps its own letters (vis-à-vis)
    var own = hyph === w ? v : likeTyped(v, hyph);
    var named = [];
    if (hyph !== w) named.push(own);
    if (blankHeld(ctx, parts)) named.push(own.replace(/-+/g, " "));
    if (joined !== w && held(ctx, joined)) named.push(own.replace(/-+/g, ""));
    if (!named.length) return;
    var now = cnt.count(q), best = null;
    [phrase(own), phrase(own + "*")].some(function (form) {
      var search = swap(q, t.s, t.e, form);
      if (cnt.lost(q, search) !== 0) return false;
      best = { search: search, n: cnt.count(search) };
      return true;
    });
    if (!best || best.n - now < 3) return;
    out.push({ kind: "E", text: "Also written " + and(named) + ", in " + more(best.n - now) + ".",
      n: best.n - now, more: true, now: now, press: { search: best.search }, at: t.at, span: [t.at, t.at] });
  }

  // ------------------------------------------------------------ the lines

  function lines(typed, ctx) {
    var q = String(typed || "");
    if (!q.trim() || !ctx.words) return [];
    var list = pieces(q);
    if (!list) return [];                                   // cannot be read: its own line only
    // up to 12 words and phrases (M23): a very long search would hold the page
    if (list.filter(function (t) { return t.k === "word" || t.k === "phrase" || (t.k === "field" && t.v); }).length > MAX_WORDS) return [];
    if (ctx.words.titles.has(titleKey(q))) return [];       // a title of four words or more typed whole
    var cnt = counter(ctx);
    if (cnt.count(q) < 0) return [];
    ctx.anyFilter = !!ctx.anyFilter;
    var found = [];
    var taken = {};                                         // the words a habit line reads
    function enough() { return found.length >= MAX_LINES; }
    function add(group) {
      group.sort(function (x, y) { return x.at - y.at; });   // the first words first
      group.forEach(function (l) { if (!enough()) found.push(l); });
    }
    // The lines stop being worked out once two are found (M35 of the check of
    // the second mends). Within a step the words are taken in the order they
    // were typed and each gives one line at most, so the two found first are
    // the two the reader would see anyway: twelve short words take about as
    // long as two.
    function full(g) { return found.length + g.length >= MAX_LINES; }
    var g = [];
    lineH(q, list, cnt, g);
    g.forEach(function (l) { for (var k = l.span[0]; k <= l.span[1]; k++) taken[k] = true; });
    add(g);
    var free = list.filter(function (t) { return t.free && !habit(t) && !taken[t.at]; });
    var habits = list.some(habit);
    // "With only the word EU: 332 works" and "US in capitals: 281 works" hold
    // only where the words go together: not in a search with OR at its top.
    var either = list.some(function (t) { return t.depth === 0 && t.k === "op" && t.v === "OR"; });
    if (!enough() && !either) {
      g = [];
      free.some(function (t) {
        if (t.k === "word") lineA(ctx, q, t, cnt, g); else lineB(ctx, q, t, cnt, g);
        return full(g);
      });
      add(g);
    }
    if (!enough()) {
      g = [];
      namesIn(ctx, list).some(function (f) {
        for (var k = f.from; k <= f.to; k++) if (taken[k]) return false;
        var before = g.length;
        lineG(ctx, q, list, f, cnt, g);
        if (g.length === before && !habits) lineF(ctx, q, list, f, cnt, g);
        return full(g);
      });
      add(g);
    }
    [lineC, lineD, lineE].forEach(function (fn) {
      if (enough()) return;
      g = [];
      free.some(function (t) {
        if (fn === lineE && t.k !== "word") return false;
        fn(ctx, q, t, cnt, g);
        return full(g);
      });
      add(g);
    });
    return found.map(function (l) {
      return { kind: l.kind, text: l.text, n: l.n, more: l.more, now: l.now, press: { search: l.press.search, tick: l.press.tick || null } };
    });
  }

  var api = { lines: lines, wordsOf: wordsOf, wordsLater: wordsLater, titleKey: titleKey };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PVAsk = api;
})(typeof window !== "undefined" ? window : this);
