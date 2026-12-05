#!/usr/bin/env python3
"""The links of Who Counts as Populist? into the Library that find no work:
data/library-links.json.

Written again before every build (scripts/make_pages.py runs it at its end,
after scripts/make_names.py), from the Library as it is that day:

  data/who-counts.json        each party and leader of the datasets
  library/library-list.json   the works
  library/library-text.json   their abstracts

The page draws "Works in the Library that name ..." only where the link finds
works (master plan, section 18, stage 2, batch 8b, Part H). Each link is read
here as library/search.js reads it, with the same levelling of letters and
marks: a leader's surname or a party's name as whole words ("Fico", "One
Nation"), a party's short name as whole words with its capitals in the work's
own words, its title, authors, journal or book and abstract (exact:"PiS").
scripts/test_search.js holds the file against search.js itself, link by link.

A link this script cannot read as search.js would (a star in a name) is left
drawn. If anything goes wrong the file is taken away, with a note, and the
page then draws every link, as before.

Only Python's own parts are used, nothing to install.
"""

import bisect
import json
import os
import re
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME = "library-links.json"
OUT = os.path.join(ROOT, "data", NAME)
BUILT = os.path.join(ROOT, "_site", "data", NAME)


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def note(msg):
    sys.stderr.write("make_links.py: %s\n" % msg)


# ---------------------------------------------------------------- as search.js levels

# A letter or a digit of any script, or a mark that belongs to one: what a
# word is made of (search.js, LETTER).
def letter_class():
    ranges, start, prev = [], 0, False
    for cp in range(sys.maxunicode + 1):
        ok = unicodedata.category(chr(cp))[0] in "LNM"
        if ok and not prev:
            start = cp
        elif prev and not ok:
            ranges.append((start, cp - 1))
        prev = ok
    if prev:
        ranges.append((start, sys.maxunicode))
    return "[" + "".join(re.escape(chr(a)) if a == b else re.escape(chr(a)) + "-" + re.escape(chr(b))
                         for a, b in ranges) + "]"


LETTER = letter_class()
LETTERS = re.compile(LETTER + "+")
IS_LETTER = re.compile(LETTER)
# what \s is in a pattern of search.js
WS = "[\t\n\x0b\x0c\r    -     　﻿]"

COMBINING = re.compile("[̀-ͯ]")
APOSTROPHES = re.compile("[‘’‛ʼ´]")
DASHES = re.compile("[‐-―−﹘﹣－]")
UNSEEN = re.compile("[­​‌‍⁠﻿]")
LIGATURES = re.compile("[ﬀ-ﬆ]")
ANY_MARK = re.compile("[‘’‛ʼ´‐-―−﹘﹣－"
                      "­​-‍⁠﻿ﬀ-ﬆ&]")
QUOTES = re.compile("[\"“”„‟″]")


def js(v):
    """A value as JavaScript writes it into a string: nothing for null."""
    if v is None:
        return ""
    if v is True or v is False:
        return "true" if v else "false"
    return str(v)


def marks(s):
    if not ANY_MARK.search(s):
        return s
    s = UNSEEN.sub("", s)
    s = LIGATURES.sub(lambda m: unicodedata.normalize("NFKC", m.group(0)), s)
    s = APOSTROPHES.sub("'", s)
    s = DASHES.sub("-", s)
    return s.replace("&", " and ")


def fold(s):
    s = unicodedata.normalize("NFD", js(s).lower())
    s = COMBINING.sub("", s)
    return marks(s.replace("ı", "i").replace("ß", "ss").replace("ø", "o").replace("ł", "l"))


def fold_case(s):
    s = COMBINING.sub("", unicodedata.normalize("NFD", js(s)))
    return marks(s.replace("ı", "i").replace("ß", "ss").replace("ø", "o").replace("Ø", "O")
                 .replace("ł", "l").replace("Ł", "L"))


# ---------------------------------------------------------------- the works

def works():
    lib = json.loads(read(os.path.join(ROOT, "library", "library-list.json")))
    text = json.loads(read(os.path.join(ROOT, "library", "library-text.json"))).get("text") or {}
    label = {}
    for k in lib.get("taxonomy") or {}:
        for t in lib["taxonomy"][k].get("tags") or []:
            label[t["tag"]] = t.get("label")

    def name_of(tag):
        return label.get(tag) or tag[tag.find(":") + 1:]

    out = []
    for e in lib.get("entries") or []:
        t = text.get(e.get("id")) or {}
        abstract = t.get("abstract") or ""
        who = (e.get("authors") or []) + (e.get("editors") or [])
        people = " ".join(" ".join(js(x) for x in (p.get("given"), p.get("family")) if x) for p in who)
        tags = []
        for k in ("approach", "topic", "region", "country", "method"):
            tags += e.get(k) or []
        base = fold(" ".join(js(x) for x in (e.get("title"), people, e.get("container"), e.get("publisher"), e.get("year"),
                                             " ".join(name_of(x) for x in tags),
                                             name_of(e["type"]) if e.get("type") else "", e.get("doi"))))
        out.append({
            "text": base + " " + fold(abstract) if abstract else base,
            # the work's own words with their capitals, for exact:, made only when asked
            "own": (e.get("title"), people, e.get("container"), abstract),
        })
    return lib.get("meta", {}).get("count"), out


def own(w):
    if isinstance(w["own"], tuple):
        w["own"] = fold_case(" ".join(js(x) for x in w["own"]))
    return w["own"]


ASCII_WORDS = re.compile("[a-z0-9]+")


class Index:
    """Each word of the works' folded text, with the works that hold it, for a
    quick first look. A work found here may still not hold the link; a work
    not found here cannot hold it."""

    def __init__(self, list_):
        self.list = list_
        by = {}
        for i, w in enumerate(list_):
            t = w["text"]
            for tok in set(ASCII_WORDS.findall(t) if t.isascii() else LETTERS.findall(t)):
                by.setdefault(tok, []).append(i)
        self.by = by
        self.words = sorted(by)
        self.memo = {}

    def holding(self, lead, longer):
        """The works with the word `lead`, or with a word that begins with it."""
        key = (lead, longer)
        if key not in self.memo:
            if not longer:
                found = set(self.by.get(lead, ()))
            else:
                found = set()
                at = bisect.bisect_left(self.words, lead)
                while at < len(self.words) and self.words[at].startswith(lead):
                    found.update(self.by[self.words[at]])
                    at += 1
            self.memo[key] = found
        return self.memo[key]


# ---------------------------------------------------------------- a link, as search.js reads it

def word_pattern(word, pieces):
    """One word of a phrase (search.js, wordPattern), for a word without stars:
    a hyphen inside for the hyphen, a blank or nothing."""
    body, run, i = "", "", 0
    while i < len(word):
        c = word[i]
        if c == "-" and i > 0:
            e = i
            while e < len(word) and word[e] == "-":
                e += 1
            if e < len(word):
                body += "(?:-+|" + WS + "+)?"
                if run:
                    pieces.append(run)
                run = ""
                i = e
                continue
        body += re.escape(c)
        run += c
        i += 1
    if run:
        pieces.append(run)
    return body


def lead_of(word):
    """The letters a word of the link begins with, as a word of the folded text
    must hold them: the whole word of the text, or its start where a hyphen
    inside the link may also be written as nothing (n-va, nva)."""
    m = LETTERS.match(fold(word))
    if not m:
        return None
    lead = m.group(0)
    rest = fold(word)[len(lead):]
    return lead, bool(re.match("-+[^-]", rest))


def finds(search, index):
    """Whether a link of the page finds a work: True, False, or None where this
    script cannot tell as search.js would."""
    m = re.match(r'^(exact:)?"([^"]*)"$', search)
    if not m or "*" in m.group(2):
        return None
    exact = bool(m.group(1))
    words = [x for x in re.split(WS + "+", fold_case(m.group(2)) if exact else fold(m.group(2))) if x]
    if not words:
        return None
    pieces = []
    bodies = [word_pattern(x, pieces) for x in words]
    pattern = re.compile(("(?:" + WS + "+|-+)").join(bodies))
    # The edges are looked at for each place found, as search.js looks at the
    # one before: no letter before a word that begins with one, none after a
    # word that ends with one. This is what the edge after, inside the pattern
    # of search.js, does: what the pattern finds at one place, blanks and
    # hyphens aside, is always the same letters, so where it ends with a
    # letter it can end in one place only.
    start = bool(IS_LETTER.match(words[0][0]))
    end = bool(IS_LETTER.match(words[-1][-1]))
    low = [fold(p) for p in pieces]
    # each word that begins with a letter begins a word of the text (the first
    # one has the edge before it, the others a blank or a hyphen)
    candidates = None
    for k, x in enumerate(words):
        if k == 0 and not start:
            continue
        lead = lead_of(x)
        if not lead:
            continue
        found = index.holding(*lead)
        candidates = found if candidates is None else candidates & found
    candidates = sorted(candidates) if candidates is not None else range(len(index.list))
    for i in candidates:
        w = index.list[i]
        if any(p not in w["text"] for p in low):
            continue
        t = own(w) if exact else w["text"]
        if any(p not in t for p in pieces):
            continue
        at = 0
        while True:
            hit = pattern.search(t, at)
            if not hit:
                break
            before = start and hit.start() > 0 and IS_LETTER.match(t[hit.start() - 1])
            after = end and hit.end() < len(t) and IS_LETTER.match(t[hit.end()])
            if not before and not after:
                return True
            at = hit.start() + 1
    return False


def bare(v):
    return re.sub(WS + "+", " ", QUOTES.sub("", js(v))).strip()


def library_search(r):
    """data/who-counts.js, librarySearch(): the words of a row's link."""
    if r.get("k") == "leader":
        return '"' + bare(js(r.get("n")).split(" ")[-1]) + '"'
    if r.get("s") and len(r["s"]) > 2:
        return 'exact:"' + bare(r["s"]) + '"'
    return '"' + bare(r.get("n")) + '"'


# ---------------------------------------------------------------- the file

def main():
    count, list_ = works()
    index = Index(list_)
    rows = json.loads(read(os.path.join(ROOT, "data", "who-counts.json"))).get("rows") or []
    seen, none = {}, []
    for r in rows:
        q = library_search(r)
        if q in seen:
            continue
        seen[q] = finds(q, index)
        if seen[q] is False:
            none.append(q)
    data = {
        "about": "Written by scripts/make_links.py before every build, from data/who-counts.json and the Library. "
                 "The links of Who Counts as Populist? that find no work, which the page does not draw. Do not edit: changes are lost.",
        "works": count,
        "none": sorted(none),
    }
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
    if not os.path.exists(OUT) or read(OUT) != text:
        with open(OUT, "w", encoding="utf-8") as f:
            f.write(text)
    # In a preview Quarto does not copy the file into the built site again.
    if os.path.isdir(os.path.dirname(BUILT)) and (not os.path.exists(BUILT) or read(BUILT) != text):
        with open(BUILT, "w", encoding="utf-8") as f:
            f.write(text)
    note("%d links of Who Counts as Populist?, %d find no work in the Library of %s works." % (len(seen), len(none), count))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # the site is still built; the page then draws every link
        for path in (OUT, BUILT):
            if os.path.exists(path):
                os.remove(path)
        note("data/library-links.json could not be written, so every link is drawn: %s" % e)
    sys.exit(0)
