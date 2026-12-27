#!/usr/bin/env python3
"""The Library's front page: its drawings, its first works and its light files,
written before every build.

Quarto runs this script before it builds the site, right after
scripts/make_front.py (see "pre-render" in _quarto.yml), whose readers it uses.
It writes nothing into the Library's own three files. They stay the source for
the Workspace, the Data pages, the downloads and everyone outside the site.

Pieces of page, into the folder _front/. library/index.qmd takes them in with a
line such as {{< front library-top >}}:

  _front/library-top.html     the search box, the three numbers and the works per
                              year in dots
  _front/library-ways.html    the topics and the approaches as cards, each with
                              the large card it opens, and the countries studied
                              as a dotted map with the ten of most works
  _front/library-list.html    the filters, the tools, the first 15 works as
                              finished rows, and the button for more
  _front/library-photo.html   the photo of the reading room with its credit, from
                              photos/photos.csv. Without its line there the piece
                              is empty, and the page stands without a photo

Files that a reader's browser fetches, into the folder library/front/:

  rows.json                   every work as one short entry, newest first: all
                              that the list, the search and the filters need. The
                              page fetches it once it stands
  parts/000.json, 001.json …  the abstract, the citation and the BibTeX of 100
                              works each, in the order of rows.json. One part is
                              fetched when a reader opens one of its works
  abstracts.json              every abstract, for the search

Both folders are written at every build and are not in the repository. Nothing
is typed by hand: a sync of the Library changes the page by itself.

What it reads:
  library/library-list.json, library/library-text.json   the Library
  library/index.qmd            the short words beside the names of the tags
                               ("glosses", at the top of that file)
  library/featured.yml         exceptions for the first works: a namesake to
                               leave out, another spelling of a name
  commentary/<issue>/issue.yml, interviews/talks/        PopuliVerse's authors
  about/editor.qmd, about/advisory-board.qmd             the Editor, the board
  data/world.json, data/in-power.json                    the site's own dotted map
  photos/photos.csv            the photo and where it comes from

THE FIRST 15 WORKS (the editor's decisions of 25 December 2026). First the works
of PopuliVerse's authors, then the Editor's, then those of the Advisory Board
while there is room; one work for each person, the newest; newest first inside
each group. Then the newest works of all, none twice, until there are 15. The
script prints each person with the work it chose. The authors are those of
Commentary's pieces and the guests of PopuliVerse Talks (while Interviews is
closed, the Talks do not count).

THE WHITE DOTS (idea 5 of the same day). After a round the works just added
stand as white dots at the top of their years. A round is the newest day on
which the Library took in 20 works or more, and the days within three days of
it. The page itself takes the white dots away six weeks after that day; no build
is needed for it. The Library's first filling, which was all of it, is no round.

A row that this script writes and a row that library/library.js draws are the
same, letter for letter. scripts/test_library_front.js holds them to it: who
changes one changes the other.

Only Python's own parts are used, nothing to install. If the Library's files do
not fit each other the build stops, so that GitHub keeps the live site as it
was. A weight over the budget never stops a build: it is printed.

  python3 scripts/make_library.py                writes everything
  python3 scripts/make_library.py --rows ID ID   prints the rows of these works
                                                 (for the test)
"""

import collections
import datetime
import gzip
import hashlib
import json
import os
import re
import sys
import unicodedata

sys.dont_write_bytecode = True  # no folder __pycache__ beside the scripts
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_front as front  # noqa: E402  (the readers of the site's files, and the rule of the dots)

esc_all, nice, path = front.esc, front.nice, front.path

OUT = path("library", "front")
FIRST = 15              # works that stand in the page itself
PART = 100              # works in one part
GROUP = 1000            # works in one line of rows.json
LINE = 250              # abstracts in one line of abstracts.json
ROWS_WIDE, ACROSS_WIDE, GAP_WIDE = 30, 3, 6       # the chart on a computer: so many rows at most, three dots across, the space between two years
ROWS_PHONE, ACROSS_PHONE, GAP_PHONE = 20, 1, 0    # and on a phone
CARDS_FROM = 2000       # the first year of the small line on a card
CARD_ROWS = 8           # the rows of dots on a large card, at most
CARD_SIZES = (1, 2, 5) + front.DOT_SIZES
ROUND_WORKS, ROUND_NEAR, ROUND_SHOWN = 20, 3, 42   # a round: works on its day, days around it, days its dots stay white
MAP_STEPS = (10, 50, 200)       # works from which a country is darker on the map
MOST_COUNTRIES = 10     # countries beside the map
PHOTO = "reading-room.jpg"
# How wide the photo is needed on the page, as measured (make_front.py says how,
# at NEEDS_HOME): beside the two panels on a wide screen, where it grows with
# them and is cut at its sides; half the window on a tablet; nearly all of it on
# a phone. A browser then takes the photo's small file where that is enough.
PHOTO_NEEDS = "(min-width: 1366px) max(52.5vw, 740px), (min-width: 992px) 830px, (min-width: 768px) 51vw, 92vw"

KEYS = ("approach", "topic", "region", "country", "method")     # the kinds of tags a row shows, in this order
SHORT = {"approach": "Approach", "topic": "Topic", "region": "Region", "country": "Country", "method": "Method"}
COLOURED = KEYS         # the kinds with a colour of their own

# The budget (claude/library-front-round-plan.md, part 7), as the site serves
# the files, compressed. For each 1,000 works, or for one piece.
BUDGET = {"rows": 120, "abstracts": 340, "part": 80}
# When one of these is passed, that file is to be cut by years in a later round.
MARKS = {"rows": 2500, "abstracts": 6000}


def note(msg):
    print("make_library: " + msg)


def stop(msg):
    sys.exit("make_library: %s, so the build stops here. The live site stays as it is." % msg)


# ---------------------------------------------------------------- the Library

class Library:
    """The Library's own two files, and its works newest first."""

    def __init__(self, listed=None, text=None):
        self.data = listed or front.load(path("library", "library-list.json"))
        self.text = (text or front.load(path("library", "library-text.json")))["text"]
        self.meta, self.taxonomy = self.data["meta"], self.data["taxonomy"]
        self.works = self.data["entries"]
        if not self.works:
            stop("library-list.json holds no works")
        self.label = {t["tag"]: t["label"] for g in self.taxonomy.values() for t in g["tags"]}
        self.place = {e["id"]: i for i, e in enumerate(self.works)}     # the place in the author order
        if len(self.place) != len(self.works):
            stop("library-list.json holds a work twice")
        for e in self.works:
            t = self.text.get(e["id"], {})
            if bool(t.get("abstract")) != e["has_abstract"] or bool(t.get("bibtex")) != e["has_bibtex"]:
                stop("library-list.json and library-text.json are not of the same day (work %s)" % e["id"])
        self.newest = sorted(self.works, key=self.newest_key)

    def newest_key(self, e):
        """Newest first by the full date. A work that gives only its year stands
        after the dated ones of that year. Then the author order."""
        date = e.get("date") or ""
        full = re.match(r"^(\d{4})-(\d\d)-(\d\d)$", date)
        return (-(e.get("year") or -9999), 0 if full else 1, [-int(x) for x in full.groups()] if full else [], self.place[e["id"]])

    def abstract(self, e):
        return (self.text.get(e["id"]) or {}).get("abstract") or ""

    def bibtex(self, e):
        return (self.text.get(e["id"]) or {}).get("bibtex") or ""


# ---------------------------------------------------------------- the light files
#
# rows.json and abstracts.json are ordinary JSON, laid out line by line: the
# first line is the head, then each line holds a group of works. library.js
# reads them one line at a time, so that the page never stands still.

FIELDS = ("id", "title", "authors", "editors", "byline", "year", "date", "container", "publisher", "volume", "issue",
          "pages", "doi", "url", "tags", "marks", "added", "place")
SINCE = datetime.datetime(2026, 1, 1)


def short_name(e):
    """The short form of the authors, as Zotero makes it: Mudde; Mudde and
    Rovira Kaltwasser; Aalberg et al. A work whose short form is another one
    carries it in full."""
    names = [p["family"] for p in (e["authors"] or e["editors"])]
    return "" if not names else names[0] if len(names) == 1 else " and ".join(names) if len(names) == 2 else names[0] + " et al."


def seconds(stamp):
    """A moment as Zotero writes it (2026-10-02T00:29:48Z), as a number. One that
    is written in another way stays as it is."""
    try:
        t = datetime.datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ")
    except (TypeError, ValueError):
        return stamp or ""
    return int((t - SINCE).total_seconds())


def short_row(lib, e, number):
    """A work in short: every field of the list but the citation, which comes
    with the part, and the address at Zotero, which is always the same start and
    the work's own mark."""
    flat = lambda people: [x for p in people for x in (p.get("family") or "", p.get("given") or "")]
    date, year = e["date"] or "", e["year"]
    usual = "https://doi.org/" + e["doi"] if e["doi"] else ""
    return [
        e["id"], e["title"], flat(e["authors"]), flat(e["editors"]) or 0,
        0 if e["byline"] == short_name(e) else e["byline"], year,
        0 if date == str(year) else date[5:] if re.match(r"^%s-\d\d-\d\d$" % year, date) else [date],
        e["container"], e["publisher"], e["volume"], e["issue"], e["pages"], e["doi"],
        0 if e["url"] == usual else e["url"],
        [number[e["type"]]] + [number[t] for k in KEYS for t in e[k]],
        (1 if e["oa"] else 0) + (2 if e["has_abstract"] else 0) + (4 if e["has_bibtex"] else 0),
        seconds(e["added"]), lib.place[e["id"]]]


def packed(o):
    return json.dumps(o, ensure_ascii=False, separators=(",", ":"))


def in_lines(head, name, groups):
    """A file of one head and many groups, each on a line of its own."""
    return '{"head":%s,"%s":[\n%s\n]}\n' % (packed(head), name, ",\n".join(packed(g) for g in groups))


def light_files(lib):
    """The files of library/front/, name -> text, and the fingerprint they share."""
    names = [t["tag"] for k in ("type",) + KEYS for t in lib.taxonomy[k]["tags"]]
    number = {t: i for i, t in enumerate(names)}
    taxonomy = {k: {"label": g["label"], "tags": [{"tag": t["tag"], "label": t["label"]} for t in g["tags"]]}
                for k, g in lib.taxonomy.items()}
    rows = [short_row(lib, e, number) for e in lib.newest]
    out = collections.OrderedDict()
    parts = [packed({e["id"]: [lib.abstract(e), e["citation"], lib.bibtex(e)] for e in lib.newest[i:i + PART]})
             for i in range(0, len(rows), PART)]
    for i, p in enumerate(parts):
        out["parts/%03d.json" % i] = p + "\n"
    abstracts = [[lib.abstract(e) for e in lib.newest[i:i + LINE]] for i in range(0, len(rows), LINE)]
    out["abstracts.json"] = in_lines({"count": len(rows), "updated": lib.meta.get("updated")}, "abstracts", abstracts)
    groups = [[list(c) for c in zip(*rows[i:i + GROUP])] for i in range(0, len(rows), GROUP)]
    head = {"meta": lib.meta, "taxonomy": taxonomy, "names": names, "fields": FIELDS, "part": PART,
            "since": SINCE.strftime("%Y-%m-%dT%H:%M:%SZ")}
    out["rows.json"] = in_lines(head, "groups", groups)
    mark = hashlib.sha256()
    for name in sorted(out):
        mark.update(out[name].encode("utf-8"))
    return out, mark.hexdigest()[:10]


def save(files):
    """Writes the light files, each only when it has changed (a preview watches
    them), and takes away the ones of a longer Library."""
    os.makedirs(os.path.join(OUT, "parts"), exist_ok=True)
    for name, text in files.items():
        full = os.path.join(OUT, *name.split("/"))
        if os.path.exists(full) and front.read(full) == text:
            continue
        with open(full, "w", encoding="utf-8") as f:
            f.write(text)
    for name in os.listdir(os.path.join(OUT, "parts")):
        if "parts/" + name not in files:
            os.remove(os.path.join(OUT, "parts", name))


def weigh(files, works):
    """The weight of what a browser fetches, against the budget."""
    kb = lambda text: len(gzip.compress(text.encode("utf-8"), 6)) / 1000.0
    rows, abstracts = kb(files["rows.json"]), kb(files["abstracts.json"])
    part = max(kb(t) for n, t in files.items() if n.startswith("parts/"))
    note("weights as the site serves them: the list %d KB, the abstracts %d KB, the largest of %d parts %d KB." % (
        rows, abstracts, len(files) - 2, part))
    thousand = works / 1000.0
    for name, weight in (("rows", rows / thousand), ("abstracts", abstracts / thousand), ("part", part)):
        if weight > BUDGET[name]:
            note("NOTE: over the budget: %s, %d KB, and the budget is %d KB%s." % (
                name, weight, BUDGET[name], "" if name == "part" else " for each 1,000 works"))
    for name, weight in (("rows", rows), ("abstracts", abstracts)):
        if weight > MARKS[name]:
            note("NOTE: %s.json has passed %d KB: it is time to cut it by years (the plan, part 7)." % (name, MARKS[name]))


# ---------------------------------------------------------------- the first works

def fold(s):
    s = "".join(c for c in unicodedata.normalize("NFD", (s or "").lower()) if not unicodedata.combining(c))
    for a, b in (("ı", "i"), ("ß", "ss"), ("ø", "o"), ("ł", "l"), ("đ", "d"), ("æ", "ae"), ("œ", "oe")):
        s = s.replace(a, b)
    return s


def words_of(s):
    return re.findall(r"[0-9a-z]+", fold(s))


def is_person(name, p):
    """Whether an author of a work is the person of that full name: the surname
    whole, and the first name. A first name given as a letter fits its first
    letter."""
    full, family, given = words_of(name), words_of(p.get("family")), words_of(p.get("given"))
    n = len(family)
    if not n or not given or len(full) <= n or full[-n:] != family:
        return False
    a, b = full[0], given[0]
    return a == b or (len(b) == 1 and a[0] == b) or (len(a) == 1 and b[0] == a)


def exceptions():
    """library/featured.yml: a list of works that are a namesake's, and a list of
    other spellings of a name. Each line is "Name: value"."""
    out, inside = {"leave-out": collections.defaultdict(set), "also-written": collections.defaultdict(list)}, None
    name = path("library", "featured.yml")
    if not os.path.exists(name):
        return out
    for n, line in enumerate(front.read(name).split("\n"), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        m = re.match(r"^([a-z-]+):\s*(\[\])?\s*$", line)
        if m and m.group(1) in out:
            inside = m.group(1)
            continue
        m = re.match(r'^\s+- "([^":]+):\s*([^"]+)"\s*$', line)
        if not m or not inside:
            stop("line %d of library/featured.yml cannot be read: %s" % (n, line.strip()[:80]))
        if inside == "leave-out":
            out[inside][m.group(1).strip()].add(m.group(2).strip())
        else:
            out[inside][m.group(1).strip()].append(m.group(2).strip())
    return out


def editor():
    """The Editor's name, as the Editor page writes it."""
    m = re.search(r"^(\S[^\n.\"]*?) founded Populi", front.read(path("about", "editor.qmd")), re.M)
    return [m.group(1)] if m else []


def board():
    """The Advisory Board, in the order of its page."""
    text = front.read(path("about", "advisory-board.qmd"))
    return ["%s %s" % m for m in re.findall(
        r"\[\[([^\]]+)\]\{\.pv-member-first\} \[([^\]]+)\]\{\.pv-member-last\}\]", text)]


def authors():
    """PopuliVerse's authors: who wrote in Commentary, and the guests of the
    Talks once Interviews is open. The newest issue or Talk comes first, an
    issue's authors in the order of its contents."""
    sources = [(i["date"], [n for c in i["contents"] for n in c["names"]]) for i in front.commentary_issues()]
    if not front.is_closed(path("interviews")):
        sources += [(t["date"], [t["guest"]]) for t in front.talks() if t["guest"]]
    out = []
    for _, names in sorted(sources, key=lambda s: s[0], reverse=True):
        out += [n for n in names if n not in out]
    return out


def first_works(lib, groups, but=None, n=FIRST):
    """The works the page opens with, and who stands behind them. "groups" are
    the names, group by group; a name that stands in an earlier group is not
    asked for again."""
    but = but or {"leave-out": {}, "also-written": {}}
    at = {e["id"]: i for i, e in enumerate(lib.newest)}
    chosen, seen, asked, people = [], set(), set(), []
    for what, names in groups:
        mine = []
        for name in names:
            mark = " ".join(words_of(name))
            if mark in asked or len(chosen) + len(mine) >= n:
                continue
            asked.add(mark)
            spellings = [name] + list(but["also-written"].get(name, []))
            not_theirs = but["leave-out"].get(name, ())
            work = next((e for e in lib.newest if e["id"] not in not_theirs and any(
                is_person(s, p) for s in spellings for p in e["authors"] + e["editors"])), None)
            if work is None:
                people.append((what, name, None))
            elif work["id"] in seen:
                people.append((what, name, "with"))         # stands there already, written with another
            else:
                seen.add(work["id"])
                mine.append(work)
                people.append((what, name, work))
        chosen += sorted(mine, key=lambda e: at[e["id"]])
    rest = [e for e in lib.newest if e["id"] not in seen]
    return chosen + rest[:n - len(chosen)], people


# ---------------------------------------------------------------- one work, as a row
#
# The same as in library/library.js, function for function.

SPACE = re.compile("[\\s\ufeff]+")


def esc(s):
    return str(s if s is not None else "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def unesc(s):
    """The few codes a citation of Zotero carries, read as signs."""
    return s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"').replace("&#39;", "'").replace("&nbsp;", "\u00a0").replace("&amp;", "&")


def cut(s, n):
    """The first n signs, counted as a browser counts them."""
    b = s.encode("utf-16-le")
    return s if len(b) <= 2 * n else b[:2 * n].decode("utf-16-le", "ignore")


def plain_words(marked):
    """A citation in plain words, without its marks of italics."""
    return SPACE.sub(" ", unesc(re.sub(r"<[^>]*>", "", marked or ""))).strip(" ")


def web_address(url):
    clean = (url or "").strip()
    return clean if re.match(r"^https?://", clean, re.I) else ""


def out_link(url, shown):
    return '<a href="%s" target="_blank" rel="noopener">%s</a>' % (esc(url), shown)


def linked(text):
    """Plain text, ready for the page, with its web addresses as links."""
    out, last = [], 0
    for m in re.finditer(r"https?://[^\s<>\"]+", text):
        url = re.sub(r"[.,;:)]+$", "", m.group(0))
        out += [esc(text[last:m.start()]), out_link(url, esc(url))]
        last = m.start() + len(url)
    return "".join(out) + esc(text[last:])


KEPT = {"i": "i", "em": "i", "b": "b", "strong": "b", "sup": "sup", "sub": "sub"}


def citation_html(e):
    """The Library's ready-made citation: its italics kept, its address a link."""
    marked, out, last = e.get("citation") or esc(e["title"]), [], 0
    for m in re.finditer(r"<(/?)([A-Za-z0-9]+)[^>]*>", marked):
        out.append(linked(unesc(marked[last:m.start()])))
        tag = KEPT.get(m.group(2).lower())
        if tag:
            out.append("<%s%s>" % (m.group(1), tag))
        last = m.end()
    out.append(linked(unesc(marked[last:])))
    if not re.search(r"https?://", marked) and e.get("url"):
        url = web_address(e["url"])
        out.append(" " + (out_link(url, esc(url)) if url else esc(e["url"])))
    return "".join(out)


def people_line(e):
    """The authors in full up to three, then "et al."; editors are marked."""
    who = e["authors"] or e["editors"]
    names = [" ".join(x for x in (p.get("given"), p.get("family")) if x) for p in who]
    if not names:
        return ""
    line = names[0] if len(names) == 1 else \
        ", ".join(names[:-1]) + " and " + names[-1] if len(names) <= 3 else ", ".join(names[:3]) + " et al."
    return line + ("" if e["authors"] else " (ed.)" if len(names) == 1 else " (eds.)")


# "Save" and "Note" as keep.js draws them, unseen: they keep the room of the
# two buttons in a row until keep.js puts its own there (library-front.css
# hides them; library.js writes the same letters).
KEEP_ROOM = ('<span class="pv-keep" data-keep-static="" aria-hidden="true"><button type="button" class="pv-keep-b">Save</button>'
             '<span class="pv-keep-dot">\u00b7</span><button type="button" class="pv-keep-b">Note</button></span>')


def row_html(e, label, year, abstract):
    """One work. "year" says whether the year stands large at the left. What is
    known of the work goes into its two boxes; a box that is still empty is
    filled when it is opened."""
    who, i = people_line(e), e["id"]
    facts = [esc(who)] if who else []
    if e["container"]:
        facts.append("<i>%s</i>%s%s" % (esc(e["container"]), " " + esc(e["volume"]) if e["volume"] else "",
                                        "\u00a0(%s)" % esc(e["issue"]) if e["issue"] else ""))
    elif e["publisher"]:
        facts.append(esc(e["publisher"]))
    url = web_address(e["url"]) or ("https://doi.org/" + e["doi"] if e["doi"] else "")
    cite = e.get("citation")
    out = ['<li class="pv-lf-row" id="work-%s" data-keep-kind="work" data-keep-ref="%s"' % (i, i)]
    if cite:
        out.append(' data-keep-title="%s" data-keep-cite="%s"' % (esc(cut(plain_words(cite), 600)), esc(cut(cite, 2000))))
    out.append(' data-keep-url="%s" data-keep-extra="%s"' % (
        esc(url), esc(cut(" ".join(str(x) for x in (e["byline"], e["year"]) if x), 300))))
    if e["year"]:
        out.append(' data-keep-year="%d"' % e["year"])
    if e["has_abstract"]:
        out.append(' data-keep-abstract="abs-%s"' % i)
    out.append('><p class="pv-lf-when">%s</p><div class="pv-lf-work"><h3 class="pv-lf-title">%s%s</h3>' % (
        e["year"] if year and e["year"] else "",
        out_link(url, esc(e["title"])) if url else esc(e["title"]),
        "" if e["type"] == "type:article" else ' <span class="pv-lf-kind">%s</span>' % esc(label.get(e["type"], ""))))
    out.append('<p class="pv-lf-facts"><span class="pv-lf-fy">%s%s</span>%s</p>' % (
        e["year"] or "", " · " if e["year"] and facts else "", " · ".join(facts)))
    tags = "".join('<p class="is-%s"><span>%s</span>%s</p>' % (k, SHORT[k], ", ".join(
        '<button type="button" data-tag="%s" aria-pressed="false" title="Show only: %s">%s</button>' % (
            esc(t), esc(label.get(t, t)), esc(label.get(t, t))) for t in e[k])) for k in KEYS if e[k])
    if tags:
        out.append('<div class="pv-lf-tags">%s</div>' % tags)
    door = '<button type="button" class="pv-lf-quiet" data-door="%s" aria-expanded="false" aria-controls="%s-%s">%s</button>'
    out.append('<p class="pv-lf-doors">%s%s%s</p>' % (
        door % ("abs", "abs", i, "Abstract") if e["has_abstract"] else "", door % ("cite", "cite", i, "Citation"),
        '<button type="button" class="pv-lf-quiet" data-bib="%s">Copy BibTeX</button>' % i if e["has_bibtex"] else ""))
    if e["has_abstract"]:
        out.append('<div class="pv-lf-open" id="abs-%s" hidden>%s</div>' % (i, "<p>%s</p>" % esc(abstract) if abstract else ""))
    out.append('<div class="pv-lf-open is-cite" id="cite-%s" hidden>%s</div></div>' % (i, cite_box(e) if cite else ""))
    # The room of "Save" and "Note" is kept from the start: the two buttons stand
    # in the row unseen until keep.js puts its own in their place, so that no row
    # grows a moment after it is shown (claude/save-note-for-all-plan.md, part 4,
    # point 7). library.js writes the same for the rows it draws.
    out.append('<div class="pv-lf-acts" data-keep-tools="">%s%s</div></li>' % (
        '<span class="pv-lf-oa">Open Access</span>' if e["oa"] else "", KEEP_ROOM))
    return "".join(out)


def cite_box(e):
    return '<p>%s</p><p><button type="button" class="pv-lf-line" data-copy-cite="%s">Copy Citation</button></p>' % (citation_html(e), e["id"])


# ---------------------------------------------------------------- the pieces: the top

ICON = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" '
        'focusable="false"><circle cx="10.5" cy="10.5" r="7"></circle><path d="M16 16l5 5"></path></svg>')


def dots_path(first, last, across, high):
    """The dots of one year, from the foot up and from left to right, as one line
    of a drawing: the first to the last, counted from 0."""
    out = []
    for c in range(across):
        rows = [k // across for k in range(first, last) if k % across == c]
        if rows:
            out.append("M%d %dh0%s" % (5 + c * 10, high - 5 - rows[0] * 10, "m0-10h0" * (len(rows) - 1)))
    return "".join(out)


def day(d, year=True):
    return "%d %s" % (d.day, d.strftime("%B %Y" if year else "%B"))


def newest_round(lib):
    """The works of the newest round, or None: how many the Library took in, how
    many of each year, the last day their dots stay white, and the line that says
    so."""
    days = collections.Counter((e.get("added") or "")[:10] for e in lib.works)
    big = sorted(d for d, n in days.items() if n >= ROUND_WORKS and re.match(r"^\d{4}-\d\d-\d\d$", d))
    if not big:
        return None
    read = lambda d: datetime.date(*map(int, d.split("-")))
    last = read(big[-1])
    near = sorted(d for d in days if re.match(r"^\d{4}-\d\d-\d\d$", d) and abs((read(d) - last).days) <= ROUND_NEAR)
    mine = [e for e in lib.works if (e.get("added") or "")[:10] in near]
    if len(mine) == len(lib.works):
        return None
    a, b = read(near[0]), read(near[-1])
    when = "on %s" % day(a) if a == b else "from %s to %s" % (
        a.day if (a.year, a.month) == (b.year, b.month) else day(a, a.year != b.year), day(b))
    return {"works": len(mine), "years": collections.Counter(e["year"] for e in mine),
            "until": (last + datetime.timedelta(days=ROUND_SHOWN)).isoformat(),
            "says": "The white dots are the %s works added %s." % (nice(len(mine)), when)}


def most_studied(lib, n=3):
    """The topics of most works in each year, the largest first."""
    count = collections.defaultdict(collections.Counter)
    for e in lib.works:
        count[e["year"]].update(e["topic"])
    order = {t["tag"]: i for i, t in enumerate(lib.taxonomy["topic"]["tags"])}
    return {y: [lib.label[t] for t in sorted(c, key=lambda t: (-c[t], order[t]))[:n]] for y, c in count.items()}


def years_chart(lib, phone):
    """The works of every year as dots, each year a link to its works. What a
    year says under the mouse, and the dots that answer a search, are drawn by
    library-front.js from the numbers that stand here."""
    count = collections.Counter(e["year"] for e in lib.works)
    last = max(y for y in count if y and y <= int((lib.meta.get("updated") or "9999")[:4]))
    years = list(range(front.WORKS_FROM, last + 1))
    across, gap, rows = (ACROSS_PHONE, GAP_PHONE, ROWS_PHONE) if phone else (ACROSS_WIDE, GAP_WIDE, ROWS_WIDE)
    size = front.works_a_dot(max(count[y] for y in years), across, rows)
    dots = {y: front.dots_of(count[y], size) for y in years}
    high = 10 * max(-(-d // across) for d in dots.values())
    n = len(years)
    new, studied = newest_round(lib), {} if phone else most_studied(lib)
    columns = "".join(
        '<li style="--i:%d"><a class="pv-lf-yr" href="library/index.html?from=%d&amp;to=%d" data-y="%d" data-n="%d"%s%s aria-label="%d: %s"%s>'
        '<svg viewBox="0 0 %d %d" aria-hidden="true" focusable="false"><path d="%s"/></svg></a></li>' % (
            i, y, y, y, count[y], ' data-added="%d"' % new["years"][y] if new and new["years"][y] else "",
            ' data-studied="%s"' % esc("|".join(studied[y])) if studied.get(y) else "",
            y, "%s %s" % (nice(count[y]), "work" if count[y] == 1 else "works"), ' tabindex="-1"' if i else "",
            across * 10 + gap, high, dots_path(0, dots[y], across, high))
        for i, y in enumerate(years))
    named = [i for i, y in enumerate(years) if i in (0, n - 1) or (y % 10 == 0 and 3 < i < n - 4)]
    axis = "".join('<span%s style="left:%.2f%%">%d</span>' % (
        ' class="is-first"' if i == 0 else ' class="is-last"' if i == n - 1 else "", 100.0 * (i + .5) / n, years[i]) for i in named)
    # Two numbers for library-front.css. How high the dots stand, as a share of the
    # chart's width: a chart whose tallest year is short comes up less far beside
    # the words, so that its line "Works per Year" keeps its room under the links.
    # And how many years there are: each year has its share of the width from the
    # first moment, so nothing moves if a slow line shows the page before all of
    # its years have arrived.
    rise = high / float(n * (across * 10 + gap))
    return ('<div class="pv-lf-years%s" data-size="%d" data-across="%d" data-high="%d" style="--pv-lf-rise:%.4f;--pv-lf-n:%d"%s>'
            '<p class="pv-lf-years-say"><em>Works per Year, %d to %d</em> <span>One dot is %d works.</span></p>'
            '<ul class="pv-lf-years-cols">%s</ul><p class="pv-lf-axis" aria-hidden="true">%s</p></div>' % (
                " is-phone" if phone else "", size, across, high, rise, n,
                ' data-until="%s" data-new="%s"' % (new["until"], esc(new["says"])) if new else "", years[0], years[-1], size, columns, axis))


def piece_top(lib):
    works, journals, countries = front.library_figures(lib.works)
    return "\n".join([
        '<div class="pv-lf-top">',
        '<div class="pv-lf-words">',
        '<div class="pv-lf-search" role="search"><label class="pv-fp-unseen" for="pv-lib-q">Search the Library</label>'
        '<input type="search" id="pv-lib-q" autocomplete="off" spellcheck="false" placeholder="Title, author, journal, abstract" '
        'aria-describedby="pv-lib-q-said"><button type="button" id="pv-lf-go" aria-label="Search the Library">' + ICON + '</button></div>',
        '<div class="pv-lf-said" id="pv-lf-said"></div>',
        '<p class="pv-lf-under"><a href="library/search-rules.html" id="pv-lf-howto-door">How to Search</a>'
        '<button type="button" id="pv-lf-names-door" aria-expanded="false" aria-controls="pv-lf-names">Search by Name</button>'
        '<a class="pv-lf-ghost" href="#how-to-cite">How to Cite</a></p>',
        '<div class="pv-lf-names" id="pv-lf-names" hidden>'
        '<div><label for="pv-lib-name">Name</label><input type="search" id="pv-lib-name" autocomplete="off" spellcheck="false" aria-describedby="pv-lib-names-hint"></div>'
        '<div><label for="pv-lib-surname">Surname</label><input type="search" id="pv-lib-surname" autocomplete="off" spellcheck="false" aria-describedby="pv-lib-names-hint"></div>'
        '<p id="pv-lib-names-hint">These look at authors and editors only, and a first name also finds works that give just the initial.</p></div>',
        '</div>',
        '<div class="pv-lf-count">' + "".join(
            '<a href="#library-app"><b data-count="%d">%s</b><span>%s</span></a>' % (n, nice(n), w)
            for n, w in ((works, "Works"), (journals, "Journals"), (countries, "Countries"))) + '</div>',
        years_chart(lib, False),
        years_chart(lib, True),
        '</div>',
    ])


# ---------------------------------------------------------------- the pieces: the ways in

def glosses():
    """The short words beside the names of the tags, from the top of
    library/index.qmd: the lines under "glosses:", kind by kind."""
    header, _ = front.split_page(front.read(path("library", "index.qmd")))
    out, inside, kind = {}, False, ""
    for line in header:
        if re.match(r"^glosses:\s*$", line):
            inside = True
        elif inside and line.strip() and not line.lstrip().startswith("#"):
            head, words = re.match(r"^  ([a-z]+):\s*$", line), re.match(r'^    ([a-z-]+): "([^"]*)"\s*$', line)
            if head:
                kind = head.group(1)
            elif words and kind:
                out["%s:%s" % (kind, words.group(1))] = words.group(2)
            else:
                inside = False
    return out


def small_line(years, count):
    """The works of a tag year by year, as a thin line without numbers."""
    top = max(count[y] for y in years) or 1
    return '<svg viewBox="0 0 104 28" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="%s" vector-effect="non-scaling-stroke"/></svg>' % "".join(
        "%s%.1f %.1f" % ("M" if i == 0 else "L", 2 + i * 100.0 / (len(years) - 1), 26 - 24.0 * count[y] / top) for i, y in enumerate(years))


def large_card(lib, key, tag, mine, years, by_year, gloss):
    """What a card opens: its number, its years as dots, its meaning in the words
    of the tagging rules, and its three newest works."""
    most = max(by_year[y] for y in years)
    size = next((z for z in CARD_SIZES if front.dots_of(most, z) <= CARD_ROWS), CARD_SIZES[-1])
    high = CARD_ROWS * 10
    dots = "".join("M%d %dh0%s" % (5 + i * 10, high - 5, "m0-10h0" * (front.dots_of(by_year[y], size) - 1))
                   for i, y in enumerate(years) if by_year[y])
    means = next((t.get("definition") or "" for t in lib.taxonomy[key]["tags"] if t["tag"] == tag), "")
    return ('<div class="pv-lf-fw"><div class="pv-lf-fw-top"><p class="pv-lf-fw-name">%s%s</p><p class="pv-lf-fw-n">%s <small>%s</small></p>'
            '<svg viewBox="0 0 %d %d" aria-hidden="true" focusable="false"><path d="%s"/></svg>'
            '<p class="pv-lf-fw-axis"><span>%d</span><span>One dot is %d %s.</span><span>%d</span></p></div>'
            '<div class="pv-lf-fw-low">%s<p class="pv-lf-fw-key">Newest</p><ul>%s</ul></div></div>' % (
                esc(lib.label[tag]), gloss, nice(len(mine)), "work" if len(mine) == 1 else "works",
                len(years) * 10, high, dots, years[0], size, "work" if size == 1 else "works", years[-1],
                '<p class="pv-lf-fw-means">%s</p>' % esc(means) if means else "",
                "".join("<li><span>%s</span> %s</li>" % (e["year"] or "", esc(e["title"])) for e in mine[:3])))


def cards(lib, key, said, name, shown):
    count = collections.Counter(t for e in lib.works for t in e[key])
    tags = sorted((t["tag"] for t in lib.taxonomy[key]["tags"] if count[t["tag"]]), key=lambda t: -count[t])
    years = list(range(CARDS_FROM, int((lib.meta.get("updated") or "2026")[:4]) + 1))
    out = []
    for t in tags:
        mine = [e for e in lib.newest if t in e[key]]
        by_year = collections.Counter(e["year"] for e in mine)
        gloss = '<small>%s</small>' % esc(said[t]) if said.get(t) else ""
        out.append('<li><a class="pv-lf-card" href="library/index.html?%s=%s"><span class="pv-lf-card-name">%s%s</span>'
                   '<span class="pv-lf-card-foot"><span class="pv-lf-card-n">%s</span>%s</span></a>%s</li>' % (
                       key, esc(t.split(":", 1)[1]), esc(lib.label[t]), gloss, nice(count[t]), small_line(years, by_year),
                       large_card(lib, key, t, mine, years, by_year, gloss)))
    return '<ul class="pv-lf-cards%s" id="%s" data-way="%s"%s>%s</ul>' % (
        " is-8" if len(tags) == 8 else "", name, key, "" if shown else " hidden", "".join(out))


def countries(lib, name):
    """The countries studied, on the site's own dotted map: the more works, the
    darker. Beside it the countries of most works, as bars."""
    count = collections.Counter(t for e in lib.works for t in e["country"])
    places = front.load(path("data", "in-power.json"))["places"]
    iso_of = {"country:" + p[6]: iso for iso, p in places.items() if len(p) > 6 and p[6]}
    for t in sorted(count):
        if t not in iso_of:
            note("NOTE: %s has no place on the map (data/in-power.json). It stands in the filter Country." % lib.label[t])
    world = front.World(places, {iso_of[t] for t in count if t in iso_of})

    def line(keys):
        out, at = [], None
        for x, y in ((round(a, 1), round(b, 1)) for a, b in map(world.xy, keys)):
            out.append("M%g %gh0" % (x, y) if at is None else "m%g %gh0" % (round(x - at[0], 1), round(y - at[1], 1)))
            at = (x, y)
        return "".join(out)

    studied = {iso_of[t] for t in count if t in iso_of}
    land = line([k for iso in sorted(world.dots) if iso not in studied for k in world.dots[iso]])
    # (No links inside the drawing: Quarto's own script stumbles over them. A press on
    # a country is library-front.js; without scripts the bars and the text remain.)
    lit = "".join('<path class="is-%d" data-c="%s" data-name="%s" data-n="%d" d="%s"/>' % (
        1 + sum(count[t] >= s for s in MAP_STEPS), esc(t.split(":", 1)[1]), esc(lib.label[t]), count[t], line(world.dots[iso_of[t]]))
        for t in sorted(count, key=lambda t: lib.label[t]) if t in iso_of and iso_of[t] in world.dots)
    first = sorted(count, key=lambda t: (-count[t], lib.label[t]))[:MOST_COUNTRIES]
    bars = "".join('<li><a href="library/index.html?country=%s"><span>%s</span> <span class="is-n">%s</span><i aria-hidden="true"><b style="width:%.1f%%"></b></i></a></li>' % (
        esc(t.split(":", 1)[1]), esc(lib.label[t]), nice(count[t]), 100.0 * count[t] / count[first[0]]) for t in first)
    return ('<div class="pv-lf-where" id="%s" data-way="country" hidden><div class="pv-lf-world"><svg %s aria-hidden="true" focusable="false">'
            '<path class="is-land" d="%s"/>%s</svg></div><ol class="pv-lf-bars">%s</ol>'
            '<p class="pv-lf-where-say"><b>%s.</b> %s The darker a country, the more works study it.</p></div>' % (
                name, front.VIEW, land, lit, bars, esc(lib.taxonomy["country"]["label"]), esc(lib.taxonomy["country"].get("about") or "")))


WAYS = (("topic", "populism-and"), ("approach", "approaches-to-populism"), ("country", "countries-studied"))


def piece_ways(lib):
    said = glosses()
    unknown = [t for t in said if t not in lib.label]
    if unknown:
        note("NOTE: library/index.qmd has words for %s, which the Library does not know." % ", ".join(unknown))
    return "\n".join(
        ['<div class="pv-lf-chips" role="group" aria-label="%s">%s</div>' % (
            "How It Is Organised", "".join('<button type="button" data-way="%s" aria-pressed="%s">%s</button>' % (
                key, "true" if i == 0 else "false", esc(lib.taxonomy[key]["label"])) for i, (key, _) in enumerate(WAYS)))] +
        [countries(lib, name) if key == "country" else cards(lib, key, said, name, i == 0) for i, (key, name) in enumerate(WAYS)])


# ---------------------------------------------------------------- the pieces: the photo

def piece_photo():
    """The reading room, in the house style, with its credit. A photo that has no
    line in photos/photos.csv is not shown, and nothing looks missing."""
    photos = front.Photos()
    row = photos.get(PHOTO, "the Library's page")
    if not row:
        return ""
    return ('<figure class="pv-lf-photo"><img src="photos/%s"%s width="1520" height="880" alt="%s" loading="lazy" decoding="async">'
            '<figcaption>%s</figcaption></figure>' % (PHOTO, photos.two_sizes(row, PHOTO_NEEDS), esc(row.get("shows", "")), front.credit(row)))


# ---------------------------------------------------------------- the pieces: the list

FILTERS = ("topic", "approach", "region", "country", "method", "type", "year", "journal", "oa")
ORDERS = (("default", "Default"), ("newest", "Newest first"), ("oldest", "Oldest first"), ("author", "Author, A to Z"), ("added", "Recently added"))


def piece_list(lib, first, mark):
    orders = "".join('<option value="%s">%s</option>' % o for o in ORDERS)
    name = lambda key: "Year" if key == "year" else "Journal" if key == "journal" else lib.taxonomy[key]["label"]
    band = "".join(
        '<div class="pv-lf-f is-%s" data-group="%s"><button type="button" aria-expanded="false" aria-controls="pv-lf-p-%s">%s%s</button>'
        '<div class="pv-lf-panel-f" id="pv-lf-p-%s" hidden></div></div>' % (
            key, key, key, '<i class="pv-lf-dot" aria-hidden="true"></i>' if key in COLOURED else "", esc(name(key)), key) for key in FILTERS)
    quiet = '<button type="button" class="pv-lf-quiet" id="pv-lf-%s">%s</button>'
    rows, last = [], None
    for e in first:
        rows.append(row_html(e, lib.label, e["year"] != last, lib.abstract(e)))
        last = e["year"]
    works = len(lib.works)
    bibtex = packed({e["id"]: lib.bibtex(e) for e in first if lib.bibtex(e)}).replace("</", "<\\/")
    return "\n".join([
        '<div class="pv-lf-head"><p class="pv-lf-total" id="pv-lf-total" role="status" aria-live="polite">%s works</p>'
        '<label class="pv-lf-order"><span>Order</span><select id="pv-lib-sort">%s</select></label></div>' % (nice(works), orders),
        '<div class="pv-lf-band" id="pv-lf-band"><div class="pv-lf-band-phone"><button type="button" id="pv-lf-filters" aria-expanded="false" '
        'aria-controls="pv-lf-bar"><span>Filters</span></button><select id="pv-lib-sort-2" aria-label="Order">%s</select></div>'
        '<div class="pv-lf-bar" id="pv-lf-bar" role="group" aria-label="Filters"><p class="pv-lf-bar-name" aria-hidden="true">Filters</p>%s</div></div>' % (orders, band),
        '<div class="pv-lf-view"><p class="pv-lf-picked" id="pv-lf-picked" hidden></p><div class="pv-lf-tools" id="pv-lf-tools">%s</div></div>' % "".join(
            quiet % t for t in (("bib", "Download BibTeX"), ("csv", "Download CSV"), ("share", "Copy Link to This View"),
                                ("find", "Find It at My Library"), ("screen", "Screen These Works"), ("get", "Get This in R, Python or Stata"))),
        '<p class="pv-lf-wait" id="pv-lf-wait">Loading the Library…</p>',
        '<ol class="pv-lf-rows" id="pv-lf-rows" data-mark="%s" data-count="%d">%s</ol>' % (mark, works, "\n".join(rows)),
        '<div class="pv-lf-none" id="pv-lf-none" hidden></div>',
        '<div class="pv-lf-more"><button type="button" class="pv-fp-button is-solid" id="pv-lf-more">Show 50 More</button>'
        '<span id="pv-lf-shown">%d of %s works shown</span></div>' % (len(first), nice(works)),
        '<script type="application/json" id="pv-lf-first">%s</script>' % bibtex,
    ])


# ---------------------------------------------------------------- all of it

def said_of(e, lib):
    return "%s, \"%s\"" % (e["date"] or e["year"], e["title"] if len(e["title"]) < 90 else e["title"][:88] + "…")


def main(args):
    lib = Library()
    if args[:1] == ["--rows"]:
        by = {e["id"]: e for e in lib.works}
        print(packed({i: row_html(by[i], lib.label, True, lib.abstract(by[i])) for i in args[1:]}))
        return
    files, mark = light_files(lib)
    save(files)
    own = authors()
    head = editor()
    groups = [("author", [n for n in own if not any(words_of(n) == words_of(h) for h in head)]), ("editor", head), ("board", board())]
    first, people = first_works(lib, groups, exceptions())
    front.write("library-top.html", piece_top(lib))
    front.write("library-ways.html", piece_ways(lib))
    front.write("library-list.html", piece_list(lib, first, mark))
    front.write("library-photo.html", piece_photo())

    note("%s works. The first %d in the page:" % (nice(len(lib.works)), len(first)))
    for what, name, work in people:
        note("  %s: %s: %s" % (what, name, "no work in the Library" if work is None else "in a work that stands there already"
                               if work == "with" else said_of(work, lib)))
    chosen = [w["id"] for _, _, w in people if isinstance(w, dict)]
    for e in first:
        if e["id"] not in chosen:
            note("  newest: %s" % said_of(e, lib))
    weigh(files, len(lib.works))


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except SystemExit:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        sys.exit("make_library: the Library's front page could not be written (%s), so the build stops here." % e)
