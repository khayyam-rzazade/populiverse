#!/usr/bin/env python3
"""The actor pages and the country pages, written before every build.

Quarto runs this script before it builds the site (see "pre-render" in
_quarto.yml). It reads what the Monitor already holds and writes one page for
each actor and one for each country, plus a list of each:

  actors/index.qmd, actors/<actor>.qmd
  countries/index.qmd, countries/<country>.qmd

What it reads:
  monitor/actors.csv             the covered actors, with the dataset behind each
  monitor/<issue>/index.qmd      the text of each published issue
  monitor/<issue>/...-items.csv  the tags of its items (written by Claude)
  library/taxonomy.yml           the names of countries and regions
  data/countries.csv             the country codes the data pages use

It also writes two data files:
  data/monitor.json              the Monitor's part of the data pages: the actors,
                                 who of them is in power today, and every item
                                 with its countries
  data/events.csv                the whole events dataset, one row per item, for
                                 "Events in Monitor" (data/events.qmd)

It also writes "What Is Populism?" and the six reviews of the research on each
region, from the texts in data/reviews/ (see "What Is Populism?" below):

  data/what-is-populism.qmd, data/populism-in-<region>.qmd

At its end it runs scripts/make_links.py, which writes data/library-links.json,
the links of Who Counts as Populist? that find no work in the Library, and
scripts/make_names.py, which writes library/names.json, the small file of
names of The Box Asks on the Library page.

Each page also gets its name for search engines and the line shown under that
name (pagetitle and description-meta), in the words people search with: "Is
Javier Milei a Populist? What Research Says", "Populism in Argentina: Leaders,
News and Research". Only the heading and the line under it are seen on the
page, and they stay as they are. The build's report prints every name.

Each actor's and each country's page carries the mark of its region, which
gives it the region's colour, as on the six reviews: the bar above the title and
the rule under the headings. In the two lists from A to Z each name has the small
square of its region beside it. The six colours stand in edition.scss.

Nothing has to be done by hand. When a new issue is published with its file
of tags, its items appear on these pages at the next build. The pages are not
kept in the repository (see .gitignore): they are written again every time.

An issue whose file of tags does not fit its text (another number of items, or
another title) is left out, with a note, as on the issue's own page. An issue
in preparation (a folder ending in "-draft") is never read.

Nothing else is touched. Only Python's own parts are used, nothing to install.
"""

import csv
import os
import re
import sys
import unicodedata
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MARK = "<!-- Written by scripts/make_pages.py at every build. Do not edit: changes are lost. -->"
MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]
EDITOR = "editor@populiverse.com"


# The 14 event types in their six families, and "Other". The same table stands
# on monitor/tagging.qmd and in data/events.js and data/monitor-pages.js.
FAMILIES = {
    "Election": "Votes", "Referendum": "Votes", "Campaign": "Votes",
    "Office": "Office and Party", "Party": "Office and Party",
    "Law": "Rules", "Measure": "Rules",
    "Court": "Justice", "Police and Prosecutors": "Justice",
    "Diplomacy": "Abroad", "Agreement": "Abroad", "Sanctions and Trade": "Abroad",
    "Armed Forces": "Abroad", "Protest": "Street",
}


def family(kind):
    return FAMILIES.get(kind, "Other")


_WORKS = None


def library_works():
    """How many works of the Library carry each country tag, from library/library-list.json.

    Counted again at every build, so the numbers follow the Library's last sync.
    A country with no work is simply missing here and counts as 0."""
    global _WORKS
    if _WORKS is None:
        import json
        _WORKS = {}
        path = os.path.join(ROOT, "library", "library-list.json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                for e in json.load(f).get("entries", []):
                    for tag in e.get("country", []):
                        if tag.startswith("country:"):
                            _WORKS[tag[8:]] = _WORKS.get(tag[8:], 0) + 1
    return _WORKS


def note(msg):
    print("make_pages: " + msg)


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def rows(path):
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


# ---------------------------------------------------------------- names

def taxonomy_names():
    """The labels of countries and regions in library/taxonomy.yml."""
    text = read(os.path.join(ROOT, "library", "taxonomy.yml"))
    country, region_of = {}, {}
    for m in re.finditer(r'\{tag:\s*"country:([^"]+)",\s*label:\s*"([^"]+)",\s*region:\s*"region:([^"]+)"\}', text):
        country[m.group(1)] = m.group(2)
        region_of[m.group(1)] = m.group(3)
    region = {}
    for m in re.finditer(r'tag:\s*"region:([^"]+)"\s*\n\s*label:\s*"([^"]+)"', text):
        region[m.group(1)] = m.group(2)
    return country, region_of, region


def region_marks(region_of, region):
    """The mark of each country's region, as edition.scss writes it: the region's
    name in small letters, with hyphens ("middle-east-and-north-africa"). An actor
    takes the mark of its country. A page without a mark keeps Data's colour."""
    return {c: region[r].lower().replace(" ", "-") for c, r in region_of.items() if r in region}


def region_link(name, address, mark):
    """A name in one of the two lists from A to Z, with the small square of its
    region beside it."""
    return "[%s](%s.qmd)" % (name, address) + ("{.pv-reg-mark .pv-reg-%s}" % mark if mark else "")


# ---------------------------------------------------------------- the issues

def header_field(lines, name):
    for line in lines:
        m = re.match(r"^" + name + r":\s*(.*)$", line)
        if m:
            value = m.group(1).strip()
            q = re.match(r'^"([^"]*)"', value)
            return q.group(1) if q else re.sub(r"\s+#.*$", "", value).strip()
    return ""


def plain(md):
    """Markdown to plain words: links keep their words, emphasis marks go."""
    md = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", md)
    md = re.sub(r"[*_]{1,2}", "", md)
    return re.sub(r"\s+", " ", md).strip()


def first_sentence(text):
    # A sentence ends at a full stop followed by a capital, by an opening bracket
    # (where the source credits of a one-line entry begin) or by the end of the text
    m = re.match(r"^(.+?[.!?])(?=\s+[A-ZÀ-ɏ(]|\s*$)", text)
    return m.group(1) if m else text


def issue_items(lines):
    """The items of an issue in the order of its text, as the template counts them."""
    items = []
    in_region = in_also = False
    for line in lines:
        if line.startswith("### "):
            in_region, in_also = True, False
        elif line.startswith("## "):
            in_region = in_also = False
        elif line.startswith("#### "):
            items.append({"kind": "full", "title": line[5:].strip()})
            in_also = False
        elif in_region and line.strip().lower() == "**also this month**":
            in_also = True
        elif in_also and line.startswith("- "):
            m = re.match(r"^- \*\*(.+?)\.?\*\*\s*(.*)$", line)
            if m:
                body = plain(m.group(2))
                items.append({"kind": "entry", "title": m.group(1).strip(), "sentence": first_sentence(body)})
            else:
                items.append({"kind": "entry", "title": plain(line[2:]), "sentence": ""})
        elif in_also and line.strip():
            in_also = False
    return items


def title_key(s):
    """A title as it is compared with the file of tags: no signs, small letters."""
    s = re.sub("[‐-‟]", "", s or "")
    s = re.sub(r"[!-/:-@\[-`{-~]", "", s)
    return re.sub(r"\s+", " ", s).strip().lower()


def published_issues():
    base = os.path.join(ROOT, "monitor")
    out = []
    for name in sorted(os.listdir(base)):
        folder = os.path.join(base, name)
        if not (re.match(r"^\d{4}-\d+$", name) and os.path.isdir(folder)):
            continue
        text_file = os.path.join(folder, "index.qmd")
        tags_file = os.path.join(folder, "populiverse-monitor-" + name + "-items.csv")
        if not (os.path.exists(text_file) and os.path.exists(tags_file)):
            continue
        lines = read(text_file).split("\n")
        dashes = [i for i, l in enumerate(lines) if l.strip() == "---"]
        if len(dashes) < 2:
            continue
        header, body = lines[dashes[0] + 1:dashes[1]], lines[dashes[1] + 1:]
        items = issue_items(body)
        tags = rows(tags_file)
        problem = None
        if len(tags) != len(items):
            problem = "%d lines in the file of tags, %d items in the text" % (len(tags), len(items))
        else:
            for i, (it, t) in enumerate(zip(items, tags), 1):
                if title_key(t.get("title")) != title_key(it["title"]):
                    problem = 'item %d is "%s" in the text and "%s" in the file' % (i, it["title"], t.get("title"))
                    break
        if problem:
            note("issue %s left out: the file of tags does not fit the text (%s)." % (name, problem))
            continue
        number = header_field(header, "issue") or name.replace("-", "/")
        for i, (it, t) in enumerate(zip(items, tags), 1):
            it.update({
                "n": i, "issue": number, "folder": name,
                "type": t["type"].strip(), "date": t["date"].strip(), "date_end": (t.get("date_end") or "").strip(),
                "countries": [c.strip() for c in (t.get("countries") or "").split(";") if c.strip()],
                "actors": [a.strip() for a in (t.get("actors") or "").split(";") if a.strip()],
            })
        out.append({"folder": name, "number": number, "items": items})
    return out


# ---------------------------------------------------------------- writing

def when(first, last):
    m = re.match(r"^(\d{4})-(\d{2})(?:-(\d{2}))?$", first or "")
    if not m:
        return ""
    y, mo, d = int(m.group(1)), int(m.group(2)), m.group(3)
    if not d:
        return "%s %d" % (MONTHS[mo - 1], y)
    d = int(d)
    m2 = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", last or "")
    if not m2:
        return "%d %s %d" % (d, MONTHS[mo - 1], y)
    y2, mo2, d2 = int(m2.group(1)), int(m2.group(2)), int(m2.group(3))
    if (y2, mo2) == (y, mo):
        return "%d to %d %s %d" % (d, d2, MONTHS[mo - 1], y)
    if y2 == y:
        return "%d %s to %d %s %d" % (d, MONTHS[mo - 1], d2, MONTHS[mo2 - 1], y)
    return "%d %s %d to %d %s %d" % (d, MONTHS[mo - 1], y, d2, MONTHS[mo2 - 1], y2)


def sort_key(it):
    d = it["date"] if len(it["date"]) == 10 else it["date"] + "-00"
    return (d, it["issue"], it["n"])


def yaml_text(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def md_text(s):
    return s.replace("[", "\\[").replace("]", "\\]")


def item_line(it):
    link = "../monitor/%s/index.qmd#item-%d" % (it["folder"], it["n"])
    if it["kind"] == "full":
        what = "[%s](%s)" % (md_text(it["title"]), link)
    else:
        what = "[%s](%s). %s" % (md_text(it["title"]), link, md_text(it["sentence"]))
    return "- %s · %s · %s *(%s, item %d)*" % (when(it["date"], it["date_end"]), it["type"], what, it["issue"], it["n"])


def page(title, description, body, wide=False, pagetitle="", description_meta="", note_line="", region="", parts=False):
    """A page. title and description are what a reader sees: the heading, the
    line under it and the share card. pagetitle and description_meta are what a
    search engine reads: the name in the browser tab and in search results, and
    the line shown under that name (findability, Stage 2). note_line is a small
    line above "Found an error?", such as "Reviewed December 2026". Every page
    written here is a page of Data and carries its mark, pv-sec-data, which gives
    it Data's colour; a review of a region, a country's page and an actor's page
    also carry their region's mark, pv-reg-<region> (the colour round,
    edition.scss). With parts, the list of the page's parts stands at its right
    on a wide screen only (the wide-screen round, edition.scss); the two marks
    keep a tablet and a phone as they were without it."""
    return "\n".join([
        "---",
        "title: " + yaml_text(title),
        "description: " + yaml_text(description),
    ] + (["pagetitle: " + yaml_text(pagetitle)] if pagetitle else []) + (
        ["description-meta: " + yaml_text(description_meta)] if description_meta else []) + [
        "google-scholar: false",
        "citation: false",
    ] + (["shortcodes:", "  - ../front.lua"] if any(line.startswith("{{< front ") for line in body) else []) + [
        "toc: true" if parts else "toc: false",
    ] + (["page-layout: full"] if wide else []) + [
        "body-classes: " + " ".join((["pv-data"] if wide else []) + (["fullcontent", "pv-list-wide"] if parts else [])
                                    + ["pv-sec-data"] + (["pv-reg-" + region] if region else [])),
    ] + [
        "---",
        "",
        MARK,
        "",
    ] + body + ["", "::: {.pv-page-report}"] + ([note_line, ""] if note_line else []) + [
        "Found an error? Write to " + EDITOR + ".", ":::", ""])


def items_part(items):
    if not items:
        return ["No item yet."]
    n = len(items)
    out = ["%d %s, newest first." % (n, "item" if n == 1 else "items"), ""]
    out += [item_line(it) for it in sorted(items, key=sort_key, reverse=True)]
    return out


def write_all(written, folder, files):
    os.makedirs(folder, exist_ok=True)
    for name, text in files.items():
        path = os.path.join(folder, name)
        old = read(path) if os.path.exists(path) else None
        if old != text:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
        written.add(path)


def remove_old(folder, written):
    """Takes away a page this script wrote earlier and no longer writes. Only its own pages."""
    if not os.path.isdir(folder):
        return
    for name in os.listdir(folder):
        path = os.path.join(folder, name)
        if name.endswith(".qmd") and path not in written and MARK in read(path):
            os.remove(path)


def app(kind, key="", world=False):
    """The box that data/monitor-pages.js fills: on a list, the cards with search,
    filters and views; on one actor's or one country's page, the datasets, the
    items over time and the tools. Its first view is written into _front/ by
    scripts/make_first.py, which runs after this script, and front.lua puts it
    here. Without JavaScript the plain page stays."""
    out = ["{{< front first-%s >}}" % (kind + "-" + key if key else kind), "", "```{=html}"]
    if world:
        out += ['<script src="../data/vendor/d3.min.js" defer></script>',
                '<script src="../data/vendor/topojson-client.min.js" defer></script>']
    out += ['<script src="../data/pv-data.js" defer></script>',
            '<script src="../data/pv-get.js" defer></script>',
            '<script src="../data/monitor-pages.js" defer></script>', "```", ""]
    return out


# The actor's place, as its page says it: "Leads the government, as of PopuliVerse
# Monitor 2026/3." Without "today": between two issues a government can change,
# and the line has to stay true (28 December 2026).
POWER_WORDS = {
    "leads": "Leads the government",
    "partner": "A partner in the government",
    "supports": "Supports the government from outside",
}


# ---------------------------------------------------------------- names for search engines
#
# Every page has two names. "title" is the heading on the page. "pagetitle" is
# the name in the browser tab and in a search result, in the words people type
# (claude/findability-stage2-plan.md). Nothing a reader sees on the page changes.

LIMIT = 70  # the longest name, before " – PopuliVerse"

# The countries whose name takes "the" in a sentence ("Populism in the United
# States"). The names as library/taxonomy.yml writes them.
THE_COUNTRIES = {
    "United States", "United Kingdom", "Philippines", "Czech Republic", "Netherlands",
    "United Arab Emirates", "Dominican Republic", "Central African Republic", "Gambia",
    "Bahamas", "Maldives", "Marshall Islands", "Solomon Islands", "Comoros", "Seychelles",
    "Holy See",
}

# The parties whose name takes "the" in a sentence ("Is the Swiss People's Party
# (SVP) a Populist Party?"), by their id in monitor/actors.csv. A party added to
# that file later and not named here goes without "the"; every name is printed
# in the build's report, so a missing one shows there.
THE_PARTIES = {
    "sweden-democrats", "league-italy", "swiss-peoples-party", "national-rally",
    "slovenian-democratic-party", "aur", "economic-freedom-fighters",
    "homeland-movement",
}
# The parties whose name is plural, so the question is "Are ... ?" ("Are the
# Sweden Democrats (SD) a Populist Party?"). Also by their id.
PLURAL_PARTIES = {"sweden-democrats", "economic-freedom-fighters"}


def and_list(parts, comma=False):
    """"a", "a and b", "a, b and c" (with comma=True: "a, b, and c")."""
    if len(parts) < 2:
        return "".join(parts)
    return ", ".join(parts[:-1]) + ("," if comma and len(parts) > 2 else "") + " and " + parts[-1]


def country_in_sentence(label):
    return "the " + label if label in THE_COUNTRIES else label


def actor_in_sentence(a):
    """The actor's own name as a sentence takes it: "Donald Trump", "the Sweden
    Democrats". The same lists as in actor_short_name, without the short form."""
    return ("the " + a["name"]) if a["id"] in THE_PARTIES else a["name"]


def actor_short_name(a):
    """The actor as people name it: a leader without the party ("Nayib Bukele",
    not "Nayib Bukele, with Nuevas Ideas"); a party with its common short form
    where monitor/actors.csv gives one ("Alternative for Germany (AfD)")."""
    if a["kind"] == "leader":
        return a["name"].split(",")[0].strip()
    name = a["name"]
    if (a.get("short") or "").strip():
        name += " (%s)" % a["short"].strip()
    return ("the " + name) if a["id"] in THE_PARTIES else name


def actor_search(a, has_items):
    """The name in search results and the line under it, for an actor's page.
    People ask "is ... a populist": the page gives research's answer (who
    classifies the actor, and what the datasets say), not PopuliVerse's own."""
    who = actor_short_name(a)
    if a["kind"] == "leader":
        question = "Is %s a Populist?" % who
        asked = "Is %s a populist?" % who
    else:
        verb = "Are" if a["id"] in PLURAL_PARTIES else "Is"
        question = "%s %s a Populist Party?" % (verb, who)
        asked = "%s %s a populist party?" % (verb, who)
    name = question + " What Research Says"
    if len(name) > LIMIT:
        name = question
    parts = ["What research and the datasets say" if a.get("data_id") else "What research says",
             "why PopuliVerse follows this actor"]
    if has_items:
        parts.append("the news the Monitor reported, month by month")
    return name, asked + " " + and_list(parts, comma=True) + "."


# Where no actor is followed in a country, the page is called "Populism in ..."
# only if the Library holds at least this many works on it (6 December 2026).
# Below that the page holds too little research for the name to promise a page
# on populism there.
WORKS_FOR_NAME = 10


def country_search(label, here, has_items, works):
    """The name in search results and the line under it, for a country's page.
    Each part only where the page holds it. A country with no actor followed
    and fewer than WORKS_FOR_NAME works in the Library is not called "Populism
    in ...": the name must not claim more than the page holds. Such a page keeps
    its present line."""
    leaders = sum(1 for a in here if a["kind"] == "leader")
    parties = sum(1 for a in here if a["kind"] != "leader")
    if not here and works < WORKS_FOR_NAME:
        lead = ("The " + label) if label in THE_COUNTRIES else label
        return lead + " in PopuliVerse Monitor", ""
    place = "Populism in " + country_in_sentence(label)
    kinds = (["Leaders"] if leaders else []) + (["Parties"] if parties else []) + \
            (["News"] if has_items else []) + (["Research"] if works else [])
    name = place + ": " + and_list(kinds)
    if len(name) > LIMIT:
        name = place
    parts = []
    if here:
        nouns = ([("leader" if leaders == 1 else "leaders")] if leaders else []) + \
                ([("party" if parties == 1 else "parties")] if parties else [])
        parts.append("the populist %s PopuliVerse follows" % " and ".join(nouns))
        if any(a.get("in_power") in POWER_WORDS for a in here):
            parts.append("who holds power today")
    if has_items:
        parts.append("the news the Monitor reported")
    if works:
        parts.append("%d scholarly %s in the Library" % (works, "work" if works == 1 else "works"))
    return name, place + ": " + and_list(parts, comma=True) + "."


def dataset_words(actors):
    """What the datasets say about each actor, in short, for the cards: read from
    data/who-counts.json (written by scripts/make_data.py). Every verdict is the
    dataset's own. Without that file the cards show none."""
    import json
    path = os.path.join(ROOT, "data", "who-counts.json")
    if not os.path.exists(path):
        return {}
    by = {r["id"]: r for r in json.loads(read(path))["rows"]}
    out = {}
    for a in actors:
        r = by.get(a.get("data_id", ""))
        if not r:
            continue
        party = r
        if r["k"] == "leader":
            party = by.get(r["parties"][-1]) if r.get("parties") else None
        d = {}
        if party and party.get("pl"):
            best = "Not populist"
            for e in party["pl"]:
                p = e["sets"].get("p")
                if not (p and p["y"]):
                    continue
                if p["y"][1] < 2026:
                    word = "Populist until %d" % p["y"][1]
                else:
                    nb = p.get("nb")
                    word = "Populist" if nb and nb[0] <= 2026 <= nb[1] else "Borderline"
                if best == "Not populist" or word == "Populist" or (word == "Borderline" and best != "Populist"):
                    best = word
            d["pl"] = best
        if r["k"] == "leader" and r.get("gd"):
            t = r["gd"][-1]
            d["gd"] = [t[3][:4] if t[3] else t[1], t[4][:4] if t[4] else None, t[5], t[6], t[10]]
        last = None
        for v in (party or {}).get("vp", []):
            for e in v["el"]:
                if e[1] is not None and (not last or e[0] >= last[0]):
                    last = e
        if last:
            d["vp"] = [last[0], last[1]]
        out[a["id"]] = d
    return out


def write_monitor_json(issues, items, actors, iso_of, country=None, places=None):
    """The Monitor's part of the data pages. Written again at every build."""
    import json
    last = issues[-1] if issues else None
    words = dataset_words(actors)
    country = country or {}
    data = {
        "issue": last["number"] if last else "",
        "folder": last["folder"] if last else "",
        "actors": [{
            "id": a["id"], "name": a["name"], "kind": a["kind"], "iso": iso_of.get(a["country"], ""),
            "data": a.get("data_id", ""), "power": a.get("in_power", ""), "why": a.get("in_power_source", ""),
            # The source that classes the actor, shown beside "in power today" on the data pages
            "src": a.get("source", ""), "bl": 1 if a.get("borderline", "") == "yes" else 0,
            # For the cards of "Actors in Monitor": the country in words, and the datasets in short
            "tag": a["country"], "c": country.get(a["country"], a["country"]), "ds": words.get(a["id"], {}),
            "items": sum(1 for it in items if a["id"] in it["actors"]),
        } for a in actors],
        # An item: its issue and number, title, type, date (and end date where the
        # tags give one), countries, actors, and whether it is a full item or a
        # one-line entry
        "items": [dict({
            "issue": it["issue"], "folder": it["folder"], "n": it["n"], "title": it["title"],
            "type": it["type"], "date": it["date"], "iso": [iso_of[c] for c in it["countries"] if c in iso_of],
            "actors": it["actors"], "k": it["kind"],
        }, **({"de": it["date_end"]} if it["date_end"] else {}),
            **({"s": it["sentence"]} if it.get("sentence") else {})) for it in items],
        # The countries of the Monitor, for the map and the cards: name, number on the map,
        # region, place, whether it is too small for the map, and the name of its page
        "places": {r["iso3"]: [r["label"], r["num"], r["region"], float(r["lon"]) if r["lon"] else None,
                               float(r["lat"]) if r["lat"] else None, 1 if r["dot"] == "1" else 0, r["tag"]]
                   for r in (places or [])},
        # The number of Library works on each country, for the cards and their order
        "works": {r["iso3"]: library_works().get(r["tag"], 0) for r in (places or [])},
    }
    write_data("monitor.json", json.dumps(data, ensure_ascii=False, separators=(",", ":")))


def write_data(name, text):
    """A file in data/, written again at every build, and its copy in a built site.

    In a preview Quarto does not copy such a file into the built site again, so
    the pages there would read the copy of the last full build. Where a built
    site exists, its copy is brought up to date here."""
    path = os.path.join(ROOT, "data", name)
    if not os.path.exists(path) or read(path) != text:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
    built = os.path.join(ROOT, "_site", "data", name)
    if os.path.isdir(os.path.dirname(built)) and (not os.path.exists(built) or read(built) != text):
        with open(built, "w", encoding="utf-8") as f:
            f.write(text)


def write_events_csv(items, by_id, country, iso_of):
    """The whole events dataset, one row per item of the Monitor.

    Nothing but its rows, so that it opens straight in R, Python, Stata or a
    spreadsheet. The date is the day of the action that gives the type; where an
    item carries a month and no day, date_precision says so."""
    import io
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\r\n")
    w.writerow(["issue", "item", "date", "date_end", "date_precision", "type", "family",
                "countries", "country_codes", "actors", "item_kind", "heading", "link"])
    for it in sorted(items, key=sort_key):
        # A full item's heading is its title. A one-line entry's title is only the
        # place, so its own sentence stands with it.
        heading = it["title"]
        if it["kind"] == "entry" and it.get("sentence"):
            heading += ". " + it["sentence"]
        w.writerow([
            it["issue"], it["n"], it["date"], it["date_end"],
            "month" if len(it["date"]) == 7 else "day",
            it["type"], family(it["type"]),
            "; ".join(country.get(c, c) for c in it["countries"]),
            "; ".join(iso_of[c] for c in it["countries"] if c in iso_of),
            "; ".join(by_id[a]["name"] if a in by_id else a for a in it["actors"]),
            "one-line entry" if it["kind"] == "entry" else "full item",
            heading,
            "https://populiverse.com/monitor/%s/#item-%d" % (it["folder"], it["n"]),
        ])
    write_data("events.csv", out.getvalue())


# ---------------------------------------------------------------- What Is Populism?
#
# "What Is Populism?", first in the Data menu, and one short review of the
# research on each of the six regions (claude/what-is-populism-plan.md). The
# texts are written by hand: data/reviews/, one file per page, with its
# heading, the line under it, its name in search results and its address at
# the top. Everything else is written here at every build: the definitions of
# the six approaches, read from library/taxonomy.yml; every number, counted
# from the Library; "Start with", by one rule; the link to each work named; the
# countries of the region that have a page; the other reviews; how to cite.

REVIEWS = os.path.join(ROOT, "data", "reviews")
NOT_A_DEFINITION = {"measurement", "other"}  # approach tags that are not one of the six
# The year in "How to Cite This Page" of "What Is Populism?" and the six reviews:
# the year these texts were last reviewed. It never changes by itself. When the
# editor reviews the texts again, the new year goes here.
CITE_YEAR = 2026
# A space that does not break, so that on a phone a number stays on the line of
# the word after it ("927 works"), and the dot between two countries ends a
# line and never starts one.
NBSP = "\u00a0"


def text_file(path):
    """A file of data/reviews/: the lines up to the first empty line name the
    page ("heading: ..."), the rest is its text. Lines starting with # are notes."""
    lines = read(path).split("\n")
    head, i = {}, 0
    while i < len(lines) and lines[i].strip():
        if not lines[i].startswith("#") and ":" in lines[i]:
            key, _, value = lines[i].partition(":")
            head[key.strip().lower()] = value.strip()
        i += 1
    return head, "\n".join(lines[i:]).strip()


def region_reviews(region):
    """The heading and address of each region's review, read from its file in
    data/reviews/, for the line under "In the Library" on each country page. A
    file that is missing or cannot be read gives no line; the country pages
    are written all the same."""
    out = {}
    for r in region:
        path = os.path.join(REVIEWS, r + ".md")
        try:
            head = text_file(path)[0] if os.path.exists(path) else {}
        except Exception:
            head = {}
        if head.get("heading") and head.get("address"):
            out[r] = head
    return out


def library_entries():
    """The works of the Library, from library/library-list.json, the file the Library page reads."""
    import json
    with open(os.path.join(ROOT, "library", "library-list.json"), encoding="utf-8") as f:
        return json.load(f).get("entries", [])


def fold(s):
    """Small letters, accents off, look-alike marks levelled, as the Library's
    search box reads a word (library/search.js, fold)."""
    s = unicodedata.normalize("NFD", (s or "").lower())
    s = re.sub("[̀-ͯ]", "", s)
    s = s.replace("ı", "i").replace("ß", "ss").replace("ø", "o").replace("ł", "l")
    s = re.sub("[­​-‍⁠﻿]", "", s)
    s = re.sub("[ﬀ-ﬆ]", lambda m: unicodedata.normalize("NFKC", m.group(0)), s)
    s = re.sub("[‘’‛ʼ´]", "'", s)
    s = re.sub("[‐-―−﹘﹣－]", "-", s)
    return s.replace("&", " and ")


def name_words(s):
    """The words of a name, as author:"..." reads them (library/search.js, nameWords)."""
    return [w for w in re.split(r"[\s-]+", re.sub(r"[,.]", " ", s)) if w]


def approach_definitions():
    """The six approaches of library/taxonomy.yml, in its order: tag, label, the
    definition without the names in brackets, and the names."""
    text = read(os.path.join(ROOT, "library", "taxonomy.yml"))
    out = []
    for m in re.finditer(r'- tag:\s*"approach:([^"]+)"\s*\n\s*label:\s*"([^"]+)"\s*\n\s*definition:\s*"([^"]+)"', text):
        if m.group(1) in NOT_A_DEFINITION:
            continue
        brackets = re.findall(r"\s*\(([^()]+)\)", m.group(3))
        if len(brackets) != 1:
            note("NOTE: the definition of approach:%s holds %d brackets, 1 expected." % (m.group(1), len(brackets)))
        names = brackets[0] if brackets else ""
        sentence = re.sub(r"\s*\(" + re.escape(names) + r"\)", "", m.group(3), count=1) if names else m.group(3)
        out.append({"tag": "approach:" + m.group(1), "id": m.group(1), "label": m.group(2),
                    "sentence": sentence, "names": names})
    return out


class Works:
    """The Library's works, for the counts and the links of these pages."""

    def __init__(self, entries):
        self.list = entries
        self.by_id = {e["id"]: e for e in entries}
        for e in entries:
            e["_persons"] = [name_words(fold(p.get("given", ""))) + name_words(fold(p.get("family", "")))
                             for p in (e.get("authors") or []) + (e.get("editors") or [])]
            e["_title"] = fold(e.get("title"))

    def count(self, **tags):
        """How many works carry every tag given: count(region="europe", country="canada")."""
        return sum(1 for e in self.list if all(k + ":" + v in (e.get(k) or []) for k, v in tags.items()))

    def surnames(self, e):
        """The surnames a link names: one or two people as the work has them, the first of three or more."""
        people = e.get("authors") or e.get("editors") or []
        return [n for n in ((p.get("family") or "").replace('"', "").strip()
                            for p in (people if len(people) <= 2 else people[:1])) if n]

    def search(self, e):
        """The search that shows this one work in the Library: author:"..." for
        its surnames and year:, and title: with a word of its title where these
        show more than one work. None where nothing shows it alone."""
        names = self.surnames(e)
        typed = [name_words(fold(n)) for n in names]

        def person(p, words):
            return all(p.count(w) >= words.count(w) for w in words)

        hits = [w for w in self.list if w.get("year") == e.get("year") and
                all(any(person(p, t) for p in w["_persons"]) for t in typed)]
        terms = ['author:"%s"' % n for n in names] + ["year:%d" % e["year"]]
        if [w["id"] for w in hits] == [e["id"]]:
            return " ".join(terms)
        # Of the words of its title that leave this work alone, the one fewest
        # titles of the Library hold ("unites", not "what"); on a tie, the first.
        words = [x for x in dict.fromkeys(re.findall(r"[^\W\d_]{4,}", e["_title"]))
                 if [w["id"] for w in hits if x in w["_title"]] == [e["id"]]]
        if not words:
            return None
        rare = min(words, key=lambda x: (sum(1 for w in self.list if x in w["_title"]), words.index(x)))
        return " ".join(terms + ["title:" + rare])


def nice(n):
    return "{:,}".format(n)


def region_key(head):
    """The region of a review, as its address names it: "populism-in-europe"
    gives "europe". The colour round marks a review and every link to it with
    the region, so that the region's colour stands beside its name."""
    return head["address"].replace("populism-in-", "", 1)


def populism_pages(country, region_of, region, places, written):
    """Writes "What Is Populism?" and the six reviews into data/. Gives back
    their names in search results, for the report."""
    works = Works(library_entries())
    reviews = []  # (region id, head, text), in the order of the taxonomy
    for r in region:
        path = os.path.join(REVIEWS, r + ".md")
        if os.path.exists(path):
            head, text = text_file(path)
            reviews.append((r, head, text))
    address = {r: head["address"] for r, head, _ in reviews}
    links = {"works": 0, "missing": []}

    def library_link(query):
        return "../library/index.html?" + query

    def resolve(text, r=None):
        """The links and numbers of a text: work:ID, library:QUERY, page:REGION,
        {works}, {works:COUNTRY}."""
        def link(m):
            words, kind, value = m.group(1), m.group(2), m.group(3)
            if kind == "library":
                return "[%s](%s)" % (words, library_link(value))
            if kind == "page":
                return "[%s](%s.qmd)" % (words, address[value])
            e = works.by_id.get(value)
            if not e:
                links["missing"].append(value)
                return words
            search = works.search(e)
            if not search:
                links["missing"].append(value + " (shows more than one work)")
                return words
            # the words of the link and the record should agree: year and surname
            if str(e["year"]) not in words or not any(fold(n) in fold(words) for n in works.surnames(e)[:1]):
                note("NOTE: \"%s\" links to %s, %s %s." % (words, value, e.get("byline"), e.get("year")))
            links["works"] += 1
            return "[%s](%s)" % (words, library_link("search=" + urllib.parse.quote(search, safe="")))

        text = re.sub(r"\[([^\]]+)\]\((work|library|page):([^)\s]+)\)", link, text)
        if r:
            text = re.sub(r"(\{works(?::[a-z-]+)?\}) ", r"\1" + NBSP, text)
            text = text.replace("{works}", nice(works.count(region=r)))
            text = re.sub(r"\{works:([a-z-]+)\}",
                          lambda m: nice(works.count(region=r, country=m.group(1))) if m.group(1) in country
                          else m.group(0), text)
        return text

    def cite(heading, addr):
        end = "" if heading.endswith("?") else "."
        return ["## How to Cite This Page {#cite}", "",
                'Rzazade, Khayyam, ed. %d. "%s%s" PopuliVerse. https://populiverse.com/data/%s.html.' % (CITE_YEAR, heading, end, addr)]

    def most_are_on(r, text):
        """The countries a review names first should still be the ones with the
        most works. Said in the report only; the text is the editor's."""
        m = re.search(r"Most are on (.+?)\.", text)
        if not m:
            return
        label_to = {v: k for k, v in country.items()}
        named = [label_to.get(re.sub(r"^the ", "", x.strip())) for x in re.split(r",\s*|\s+and\s+", m.group(1))]
        counts = sorted((works.count(region=r, country=c) for c in country if region_of.get(c) == r), reverse=True)
        if None in named or not counts:
            note("NOTE: the review of %s names a country the taxonomy does not know." % r)
            return
        least = min(works.count(region=r, country=c) for c in named)
        if least < counts[len(named) - 1]:
            note("NOTE: the review of %s names %s first; by the Library's counts today they are not the %d with the most works."
                 % (r, m.group(1), len(named)))

    files, names = {}, []

    # ---- the six reviews
    for r, head, text in reviews:
        most_are_on(r, text)
        # The headings stand in the page itself, not inside a box: a heading in
        # a box is left out of the list of the page's parts.
        body = [resolve(text, r), ""]
        mine = [c for c in places if region_of.get(c) == r]
        if mine:
            body += ["## In PopuliVerse Monitor", "",
                     (NBSP + "· ").join("[%s](../countries/%s.qmd)" % (country[c], c) for c in sorted(mine, key=lambda c: country[c])), ""]
        body += ["## Other Regions", "", "::: {.pv-reglist}"]
        body += ["- [%s](%s.qmd){.pv-reg-mark .pv-reg-%s}" % (h["heading"], h["address"], region_key(h)) for o, h, _ in reviews if o != r]
        body += [":::", ""] + cite(head["heading"], head["address"])
        files[head["address"] + ".qmd"] = page(head["heading"], head["under the heading"], body,
                                               pagetitle=head["name in search"],
                                               note_line=("Reviewed " + head["reviewed"]) if head.get("reviewed") else "",
                                               region=region_key(head), parts=True)
        names.append(head["name in search"])

    # ---- What Is Populism?
    head, text = text_file(os.path.join(REVIEWS, "what-is-populism.md"))
    six = []
    for a in approach_definitions():
        scholar = re.split(r",|\s+and\s+", a["names"])[0].strip()
        # "Start with": the earliest work in the Library by the scholar the
        # taxonomy names first, that carries the approach's tag. None where the
        # Library holds no such work.
        theirs = [e for e in works.list if a["tag"] in (e.get("approach") or []) and e.get("type") != "type:book-review"
                  and any(fold(p.get("family")) == fold(scholar) for p in e.get("authors") or [])]
        line = "- **%s.** %s %s." % (a["label"], a["sentence"], a["names"])
        if theirs:
            first = min(theirs, key=lambda e: (e["year"], e.get("date") or "", e["id"]))
            line += " Start with [%s %d](work:%s)." % (first["byline"], first["year"], first["id"])
        n = works.count(approach=a["id"])
        line += " [%s%s%s](library:approach=%s) name it." % (nice(n), NBSP, "work" if n == 1 else "works", a["id"])
        six.append(line)
    # The list stands in a box that Quarto's own mark puts into the site search:
    # of a page with headings the search reads the paragraphs and the parts
    # under a heading, but no list that stands above the first heading. Without
    # the mark the six definitions could not be found by the search box.
    text = text.replace("{approaches}", "\n".join(["::: {.quarto-include-in-search-index}"] + six + [":::"]))
    text = text.replace("{regions}", "\n".join(["::: {.pv-reglist}"] + [
        ("- [%s](%s.qmd){.pv-reg-mark .pv-reg-%s}" + NBSP + "· %s" + NBSP + "works")
        % (h["heading"], h["address"], region_key(h), nice(works.count(region=r))) for r, h, _ in reviews] + [":::"]))
    body = [resolve(text), ""] + cite(head["heading"], head["address"])
    files[head["address"] + ".qmd"] = page(head["heading"], head["under the heading"], body, pagetitle=head["name in search"], parts=True)
    names.insert(0, head["name in search"])

    write_all(written, os.path.join(ROOT, "data"), files)
    if links["missing"]:
        note("NOTE: works named that have no link: " + ", ".join(links["missing"]))
    note("What Is Populism? and %d reviews, with %d links to a work." % (len(reviews), links["works"]))
    return names


def main():
    country, region_of, region = taxonomy_names()
    actors = rows(os.path.join(ROOT, "monitor", "actors.csv"))
    by_id = {a["id"]: a for a in actors}
    issues = published_issues()
    items = [it for iss in issues for it in iss["items"]]
    places = os.path.join(ROOT, "data", "countries.csv")
    iso_of = {r["tag"]: r["iso3"] for r in rows(places)} if os.path.exists(places) else {}
    latest = "PopuliVerse Monitor " + issues[-1]["number"] if issues else "the Monitor"

    unknown = sorted({a for it in items for a in it["actors"] if a not in by_id})
    if unknown:
        note("actors in the tags that are not in monitor/actors.csv, left out: " + ", ".join(unknown))
    bad = sorted({c for it in items for c in it["countries"] if c not in country})
    if bad:
        note("countries in the tags that the Library does not know, left out: " + ", ".join(bad))

    mark_of = region_marks(region_of, region)
    no_mark = [a["name"] for a in actors if a["country"] not in mark_of]
    if no_mark:
        note("NOTE: no region colour for " + ", ".join(no_mark) + ": monitor/actors.csv gives no single country that the Library knows.")

    written = set()
    search_names = []  # the name of every page written here, for the report

    # ---- the actors
    files = {}
    listing = []
    for a in sorted(actors, key=lambda a: a["name"].lower()):
        mine = [it for it in items if a["id"] in it["actors"]]
        land = country.get(a["country"], a["country"])
        source = a["source"]
        if a.get("reference"):
            source = "[%s](%s)" % (md_text(source), a["reference"])
        elif source.startswith("The PopuList"):
            source = "[%s](https://popu-list.org)" % source
        elif source.startswith("Global Populism Database"):
            source = "[%s](https://doi.org/10.7910/DVN/LFTQEZ)" % source
        if a.get("borderline") == "yes":
            source += ", borderline"
        if a.get("library_search"):
            # The name in quotation marks, so that the Library finds it as
            # whole words and not inside other words (batch 8a, M16).
            lib = "[Works that name %s](../library/index.html?search=%s)" % (
                a["library_search"], urllib.parse.quote('"%s"' % a["library_search"].replace('"', ""), safe=""))
        else:
            lib = "[Research on parties in %s](../library/index.html?topic=parties&country=%s)" % (country_in_sentence(land), a["country"])
        body = [
            "::: {.pv-label}",
            "[%s](../countries/%s.qmd) · %s" % (land, a["country"], source),
            ":::",
            "",
        ]
        if a.get("in_power") in POWER_WORDS:
            body += [POWER_WORDS[a["in_power"]] + ", as of " + latest + ".", ""]
        body += app("actor", a["id"])
        body += ["## In the Monitor", ""] + items_part(mine) + [
            "",
            "## In the Library",
            "",
            lib,
            "",
            "## In the Data",
            "",
        ]
        if a.get("data_id"):
            body += ["- [What the datasets say](../data/who-counts.html#%s)" % a["data_id"]]
        else:
            body += ["- No dataset holds this actor yet. See [Who Counts as Populist?](../data/who-counts.qmd)"]
        if a["country"] in iso_of:
            body += ["- [%s in Populists in Power](../data/in-power.html#%s)" % (land, iso_of[a["country"]])]
        search_name, search_line = actor_search(a, bool(mine))
        search_names.append(search_name)
        reg = mark_of.get(a["country"], "")
        files[a["id"] + ".qmd"] = page(a["name"], "What PopuliVerse Monitor reported on %s." % actor_in_sentence(a), body,
                                       pagetitle=search_name, description_meta=search_line, region=reg)
        listing.append("- %s, %s. %d %s." % (region_link(a["name"], a["id"], reg), land, len(mine), "item" if len(mine) == 1 else "items"))
    search_names.append("Populist Leaders and Parties Around the World: Actors in the Monitor")
    files["index.qmd"] = page("Actors in Monitor", "The populist actors in PopuliVerse Monitor: why each is on the list, what the datasets say and what the Monitor reported.", [
        "::: {.pv-prose .pv-data-lede}",
        "Every actor that has stood in an issue of Populi*Verse* Monitor, with why it is on the list, what the datasets say about it and what the Monitor reported. "
        "The Monitor covers an actor when a dataset or a publication classifies it as populist. "
        "See [the rules](../monitor/rules.qmd#who).",
        ":::",
        "",
    ] + app("actors") + ["## All Actors, A to Z {#all}", "", "::: {.pv-reglist}"] + listing + [":::"], wide=True,
        pagetitle=search_names[-1])
    write_all(written, os.path.join(ROOT, "actors"), files)

    # ---- the countries
    files = {}
    listing = []
    review_of = region_reviews(region)
    places = sorted({c for it in items for c in it["countries"] if c in country} |
                    {a["country"] for a in actors if a["country"] in country}, key=lambda c: country[c])
    for c in places:
        mine = [it for it in items if c in it["countries"]]
        here = [a for a in actors if a["country"] == c]
        body = ["::: {.pv-label}", region.get(region_of.get(c, ""), ""), ":::", ""]
        if c in iso_of:
            body += app("country", iso_of[c])
        if here:
            body += ["## Covered Actors", ""]
            body += ["- [%s](../actors/%s.qmd)" % (a["name"], a["id"]) for a in sorted(here, key=lambda a: a["name"].lower())]
            body += [""]
        n = library_works().get(c, 0)
        body += ["## In the Monitor", ""] + items_part(mine) + [
            "",
            "## In the Library",
            "",
            ("[%d %s on %s](../library/index.html?country=%s)" % (n, "work" if n == 1 else "works", country_in_sentence(country[c]), c))
            if n else "The Library holds no work on %s yet." % country_in_sentence(country[c]),
        ]
        h = review_of.get(region_of.get(c, ""))
        if h:
            # "A short review of the research on populism in Latin America"
            body += ["", "[A short review of the research on %s](../data/%s.qmd)"
                     % (h["heading"][:1].lower() + h["heading"][1:], h["address"])]
        search_name, search_line = country_search(country[c], here, bool(mine), n)
        search_names.append(search_name)
        reg = mark_of.get(c, "")
        files[c + ".qmd"] = page(country[c], "What PopuliVerse Monitor reported on %s." % country_in_sentence(country[c]), body,
                                 pagetitle=search_name, description_meta=search_line, region=reg)
        listing.append("- %s. %d %s." % (region_link(country[c], c, reg), len(mine), "item" if len(mine) == 1 else "items"))
    search_names.append("Populism by Country: Where Populists Are Active and in Power")
    files["index.qmd"] = page("Countries in Monitor", "The countries in PopuliVerse Monitor: the actors followed in each, who holds power today and what the Monitor reported.", [
        "::: {.pv-prose .pv-data-lede}",
        "Every country that has stood in an issue of Populi*Verse* Monitor, with the actors followed there, who of them holds power today and what the Monitor reported.",
        ":::",
        "",
    ] + app("countries", world=True) + ["## All Countries, A to Z {#all}", "", "::: {.pv-reglist}"] + listing + [":::"], wide=True,
        pagetitle=search_names[-1])
    write_all(written, os.path.join(ROOT, "countries"), files)

    # ---- What Is Populism? and the six reviews. Whatever goes wrong there, the
    # rest is still written, and the pages of the last build stay. Where there
    # are none (GitHub builds from a clean copy), the build stops: GitHub then
    # keeps the live site as it was and sends its email, and no link of the
    # Data menu leads nowhere.
    try:
        search_names += populism_pages(country, region_of, region, places, written)
        remove_old(os.path.join(ROOT, "data"), written)
    except Exception as e:
        note("What Is Populism? and the six reviews could not be written: %s" % e)
        if not os.path.exists(os.path.join(ROOT, "data", "what-is-populism.qmd")):
            sys.exit("make_pages: no page of an earlier build to keep, so the build stops here.")

    remove_old(os.path.join(ROOT, "actors"), written)
    remove_old(os.path.join(ROOT, "countries"), written)
    place_rows = [r for r in (rows(os.path.join(ROOT, "data", "countries.csv")) if iso_of else []) if r["tag"] in places]
    write_monitor_json(issues, items, actors, iso_of, country, place_rows)
    write_events_csv(items, by_id, country, iso_of)
    note("%d issues, %d items, %d actor pages, %d country pages." % (len(issues), len(items), len(actors), len(places)))
    report_names(search_names)


def report_names(names):
    """Every name for search engines written here, for the check: a name over the
    limit or a name twice is said first. Nothing stops the build."""
    too_long = [s for s in names if len(s) > LIMIT]
    twice = sorted({s for s in names if names.count(s) > 1})
    if too_long:
        note("NOTE: names over %d characters: %s" % (LIMIT, "; ".join(too_long)))
    if twice:
        note("NOTE: names used twice: %s" % "; ".join(twice))
    note("the names in search results of the %d pages written here:" % len(names))
    for s in names:
        print("  " + s)


def names():
    """library/names.json, for The Box Asks: scripts/make_names.py."""
    import runpy
    runpy.run_path(os.path.join(ROOT, "scripts", "make_names.py"), run_name="__main__")


def library_links():
    """data/library-links.json, for Who Counts as Populist?: scripts/make_links.py.
    Whatever goes wrong there, the site is still built and the page then draws
    every link."""
    import runpy
    try:
        runpy.run_path(os.path.join(ROOT, "scripts", "make_links.py"), run_name="__main__")
    except SystemExit:
        pass
    except Exception as e:
        for path in (os.path.join(ROOT, "data", "library-links.json"), os.path.join(ROOT, "_site", "data", "library-links.json")):
            if os.path.exists(path):
                os.remove(path)
        note("data/library-links.json could not be written, so every link is drawn: %s" % e)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # the site is still built; the note says what went wrong
        note("the actor and country pages could not be written: %s" % e)
    library_links()
    names()
    sys.exit(0)
