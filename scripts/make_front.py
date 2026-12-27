#!/usr/bin/env python3
"""The drawings and the bands of the site's front pages, written before every build.

Quarto runs this script before it builds the site, right after
scripts/make_pages.py (see "pre-render" in _quarto.yml). It reads the files the
pages themselves use and writes ready pieces of page into the folder _front/.
Home (index.qmd), the Monitor's front (monitor/index.qmd) and Commentary's page
take them in with a line such as {{< front map >}}, and front.lua puts each
piece in its place:

  _front/world.html        the dots of every country, drawn once for the page
  _front/map.html          the map of Home, with its years
  _front/line.html         the line under the map, with the Library's numbers
  _front/shelf.html        "Latest Issues": the covers and their cards
  _front/talks.html        the band of PopuliVerse Talks
  _front/commentary.html   the band of Commentary
  _front/commentary-top.html, -numbers, -issue, -earlier and -next
                           the parts of Commentary's own page: its front with
                           the authors and the cover, the numbers, the pieces
                           with how to cite, the earlier issues, what comes next
  _front/monitor.html      the band of the Monitor
  _front/figures.html      the Library's line of figures
  _front/topics.html       the Library's topics as bars, each with its count
  _front/works.html        the Library's works, year by year, in dots
  _front/power.html        the countries where populists govern, year by year
  _front/screens.html      three real screens of the Workspace
  _front/monitor-top.html, -world, -months, -regions and -issues
                           the parts of the Monitor's own front page: its front
                           with the Listen bar, the photo and the cover; the map
                           of the chosen month; its numbers, dots and actors;
                           the six regions; every issue as a cover

Nothing is typed by hand in these pieces. A new issue, a new Library sync or a
new version of a dataset changes them by itself at the next build.

What it reads:
  data/world.json                 the shapes of the countries
  data/in-power.json              where populists governed, year by year
  data/monitor.json               who holds power today, by the Monitor
                                  (written by make_pages.py a moment earlier)
  monitor/<issue>/index.qmd       each issue: its header and its text
  monitor/<issue>/...-items.csv   the tags of its items
  monitor/actors.csv              the covered actors
  library/library-list.json       the works of the Library and the names of its topics
  library/_figures.md             its line of figures, as the sync writes it
  workspace/workspace.js          what the Workspace says of its own rooms
  commentary/<issue>/issue.yml    each issue of Commentary: its facts, its
                                  contents and the pitch of each piece
  interviews/, commentary/        the headers of what has come out, and the
                                  note "The first ... comes out in ..." on the
                                  page of each section until something has
  photos/photos.csv               the list of every photo, with its licence
  index.qmd                       Home's own words, at the top of that file

The colours, the sizes and what happens under the mouse are not here: they are
in front.css and front.js.

An issue whose file of tags does not fit its text is left out, with a note, as
make_pages.py does. A photo that is not in photos/photos.csv is not shown.
Only Python's own parts are used, nothing to install. If something goes wrong
the build stops, so that GitHub keeps the live site as it was.
"""

import collections
import csv
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
sys.dont_write_bytecode = True  # no folder __pycache__ beside the scripts
import make_pages as pages  # noqa: E402  (the readers of the issues and their tags)

OUT = os.path.join(ROOT, "_front")
MARK = "<!-- Written by scripts/make_front.py at every build. Do not edit: changes are lost. -->"

# The six regions, in the order of the Monitor: the name in data/countries.csv,
# the words, and the mark that gives the colour (edition.scss, "pv-reg-...").
REGIONS = [
    ("europe", "Europe", "europe"),
    ("north-america", "North America", "north-america"),
    ("latin-america", "Latin America", "latin-america"),
    ("asia-pacific", "Asia-Pacific", "asia-pacific"),
    ("mena", "Middle East and North Africa", "middle-east-and-north-africa"),
    ("sub-saharan-africa", "Sub-Saharan Africa", "sub-saharan-africa"),
]
REGION_NAME = {key: name for key, name, _ in REGIONS}
REGION_MARK = {key: mark for key, _, mark in REGIONS}
REGION_KEY = {name: key for key, name, _ in REGIONS}

SHELF = 6  # the most covers that stand on the shelf at once
SITE = "https://populiverse.com"

# Where the map of Home opens. "now" is the Monitor's own answer, as on Populists
# in Power, which opens on Now too: the datasets end before today, and in their
# last year the United States, India or Turkey are not covered. "last" is the
# last year of the datasets. Play always runs from the first year to the end.
OPENS = "now"


def note(msg):
    print("make_front: " + msg)


# ---------------------------------------------------------------- small helpers

def path(*parts):
    return os.path.join(ROOT, *parts)


def read(name):
    with open(name, encoding="utf-8") as f:
        return f.read()


def load(name):
    with open(name, encoding="utf-8") as f:
        return json.load(f)


def write(name, text):
    """Writes a piece, only when it has changed: a preview watches these files.

    Every link and every picture is written from the top folder of the site
    ("/monitor/2026-3/"). Quarto turns it into the right one for the page that
    takes the piece in, so a piece can stand on Home and on a page in a folder."""
    os.makedirs(OUT, exist_ok=True)
    full = os.path.join(OUT, name)
    text = re.sub(r'\b(href|src)="(?![/#]|[a-z]+:)', r'\1="/', text)
    text = MARK + "\n" + text.strip() + "\n"
    if os.path.exists(full) and read(full) == text:
        return
    with open(full, "w", encoding="utf-8") as f:
        f.write(text)


def esc(s):
    return html.escape(str(s if s is not None else ""), quote=True)


def wordmark(s):
    """A text for the page, with "Verse" in italics in the name PopuliVerse."""
    return esc(s).replace("PopuliVerse", "Populi<em>Verse</em>")


def nice(n):
    return "{:,}".format(n)


def split_page(text):
    """The header of a page and its text, as lines."""
    lines = text.split("\n")
    dashes = [i for i, l in enumerate(lines) if l.strip() == "---"]
    if len(dashes) < 2:
        return [], lines
    return lines[dashes[0] + 1:dashes[1]], lines[dashes[1] + 1:]


def field(header, name):
    """A line of a header: name: "value"."""
    return pages.header_field(header, name)


def pending(page_file):
    """The note a section shows until its first piece is out: the words of the
    box "pv-pending" on its page. Empty when the page has no such box."""
    if not os.path.exists(page_file):
        return ""
    m = re.search(r"^:::+\s*\{\.pv-pending\}\s*\n(.*?)\n:::+\s*$", read(page_file), re.S | re.M)
    return pages.plain(m.group(1)) if m else ""


def commentary_words(name):
    """The two sentences on what comes next, from the header of Commentary's
    page: "first-issue" until the first one is out, "next-issues" from then on."""
    header, _ = split_page(read(path("commentary", "index.qmd")))
    return field(header, name)


MONTH_YEAR = re.compile(r"\b(" + "|".join(pages.MONTHS) + r")\s+(\d{4})\b")


def month_in(text):
    m = MONTH_YEAR.search(text or "")
    return m.group(0) if m else ""


def is_closed(folder):
    """A folder kept back by the line "draft: true" in its settings file."""
    meta = os.path.join(folder, "_metadata.yml")
    return os.path.exists(meta) and re.search(r"^draft:\s*true\s*$", read(meta), re.M) is not None


# ---------------------------------------------------------------- the world in dots

STEP = 20.0            # from one dot to the next, in the units of the drawing
ROW = STEP * 0.866     # from one row to the next (the rows are shifted by half a step)
DEGREES = 2.35         # the same step in degrees of longitude
NORTH, SOUTH = 84.0, -57.0
WIDTH = round(360 / DEGREES * STEP)
HEIGHT = round((NORTH - SOUTH) / DEGREES * STEP)
VIEW = 'viewBox="0 0 %d %d"' % (WIDTH, HEIGHT)


class World:
    """The dots of every country, from data/world.json.

    A dot belongs to the country it falls in. A country that is too small for
    the grid and stands in the data gets the free or shared dot nearest to its
    centre, so that no country the data hold is missing from the map."""

    def __init__(self, places, needed):
        self.places = places
        shapes = self._shapes(load(path("data", "world.json")))
        self.owner = {}
        r, lat = 0, NORTH - DEGREES * 0.866 / 2
        while lat > SOUTH:
            c, lon = 0, -180 + DEGREES / 2 + (DEGREES / 2 if r % 2 else 0)
            while lon < 180:
                land = self._country(shapes, lon, lat)
                if land:
                    self.owner[(r, c)] = land
                lon += DEGREES
                c += 1
            lat -= DEGREES * 0.866
            r += 1
        self._small_ones(needed)
        self.dots = collections.defaultdict(list)
        for key in sorted(self.owner):
            self.dots[self.owner[key]].append(key)

    @staticmethod
    def _shapes(world):
        (sx, sy), (tx, ty) = world["transform"]["scale"], world["transform"]["translate"]
        arcs = []
        for arc in world["arcs"]:
            x = y = 0
            points = []
            for dx, dy in arc:
                x += dx
                y += dy
                points.append((x * sx + tx, y * sy + ty))
            arcs.append(points)

        def ring(ids):
            out = []
            for i in ids:
                points = arcs[i] if i >= 0 else arcs[~i][::-1]
                out += points if not out else points[1:]
            # Where a country crosses the date line (Russia, Fiji) its longitude
            # jumps by 360 degrees. It is carried on instead, or the country
            # would be a band around the whole world.
            flat, shift = [out[0]], 0
            for (x0, _), (x1, y1) in zip(out, out[1:]):
                if x1 - x0 > 180:
                    shift -= 360
                elif x1 - x0 < -180:
                    shift += 360
                flat.append((x1 + shift, y1))
            return flat

        shapes = []
        for g in world["objects"]["countries"]["geometries"]:
            if g.get("id") in ("010", "260"):  # Antarctica, and the French islands near it
                continue
            who = g.get("id") or g.get("properties", {}).get("name")
            for part in ([g["arcs"]] if g["type"] == "Polygon" else g["arcs"]):
                rings = [ring(r) for r in part]
                xs, ys = [p[0] for p in rings[0]], [p[1] for p in rings[0]]
                shapes.append((who, rings, min(xs), max(xs), min(ys), max(ys)))
        return shapes

    def _country(self, shapes, lon, lat):
        def within(x, y, ring):
            inside, j = False, len(ring) - 1
            for i in range(len(ring)):
                (xi, yi), (xj, yj) = ring[i], ring[j]
                if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                    inside = not inside
                j = i
            return inside

        for who, rings, left, right, low, high in shapes:
            if not low <= lat <= high:
                continue
            for x in (lon, lon - 360, lon + 360):
                if left <= x <= right and within(x, lat, rings[0]) and \
                        not any(within(x, lat, hole) for hole in rings[1:]):
                    return self.iso(who)
        return None

    def iso(self, who):
        if not hasattr(self, "_iso"):
            self._iso = {p[1]: iso for iso, p in self.places.items()}
        return self._iso.get(who) or ("XKX" if who == "Kosovo" else "-")

    @staticmethod
    def at(lon, lat):
        """A place on the drawing, in its units."""
        return (lon + 180) / DEGREES * STEP, (NORTH - lat) / DEGREES * STEP

    @staticmethod
    def xy(key):
        r, c = key
        return STEP / 2 + c * STEP + (STEP / 2 if r % 2 else 0), ROW / 2 + r * ROW

    def _small_ones(self, needed):
        count = collections.Counter(self.owner.values())
        rows, columns = int(HEIGHT / ROW) + 1, int(WIDTH / STEP) + 1
        for iso in sorted(needed):
            place = self.places.get(iso)
            if count.get(iso) or not place or place[3] is None:
                continue
            x, y = self.at(place[3], place[4])
            near = sorted(((self.xy((r, c))[0] - x) ** 2 + (self.xy((r, c))[1] - y) ** 2, (r, c))
                          for r in range(max(0, int(y / ROW) - 3), min(rows, int(y / ROW) + 4))
                          for c in range(max(0, int(x / STEP) - 3), min(columns, int(x / STEP) + 4)))
            for _, key in near:
                owner = self.owner.get(key)
                if owner is None or owner == "-" or count[owner] > 1:
                    if owner:
                        count[owner] -= 1
                    self.owner[key] = iso
                    count[iso] = 1
                    break

    def anchor(self, iso):
        """The dot of a country nearest to its centre."""
        x, y = self.at(self.places[iso][3], self.places[iso][4])
        return min((self.xy(k) for k in self.dots[iso]), key=lambda p: (p[0] - x) ** 2 + (p[1] - y) ** 2)

    def drawing(self):
        """Every country as one line of dots, to be used by every map of a page."""
        def line(keys):
            out, at = [], None
            for key in keys:
                x, y = self.xy(key)
                if at is None:
                    out.append("M%g %gh0" % (round(x, 1), round(y, 1)))
                else:
                    out.append("m%g %gh0" % (round(x - at[0], 1), round(y - at[1], 1)))
                    x, y = at[0] + round(x - at[0], 1), at[1] + round(y - at[1], 1)
                at = (x, y)
            return "".join(out)

        names = sorted(self.dots, key=lambda k: (k == "-", k))
        return "\n".join(
            ['<svg class="pv-fp-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs><g id="pv-land">'] +
            ['<path id="d-%s" d="%s"/>' % (("other" if n == "-" else n), line(self.dots[n])) for n in names] +
            ["</g></defs></svg>"])

    def lit(self, countries, coloured=False):
        """The countries of an issue, as they are laid over the land of a map."""
        out = []
        for iso in sorted(countries):
            if iso in self.dots:
                mark = ' class="pv-reg-%s"' % REGION_MARK[self.places[iso][2]] if coloured else ""
                out.append('<use href="#d-%s"%s/>' % (iso, mark))
        return "".join(out)


def month_map(world, countries, words="", coloured=False):
    """The dotted map of one issue: the land, and the issue's countries over it."""
    say = ' role="img" aria-label="%s"' % esc(words) if words else ' aria-hidden="true" focusable="false"'
    return ('<svg class="pv-fp-month" %s%s><use class="is-land" href="#pv-land"/><g class="is-lit">%s</g></svg>'
            % (VIEW, say, world.lit(countries, coloured)))


# ---------------------------------------------------------------- populists in power
#
# The rule is the page's own (data/in-power.js), point for point: the place of
# populists in a government on 1 July is the stronger of two views, the parties
# in it and its head; "in power" means that a populist leads (3) or is a partner
# (2); a place that rests on a borderline party alone is marked; a year no
# dataset holds is "not covered", which never means none.

ORDER = {None: -2, 0: -1, -1: 0, 1: 1, 2: 2, 3: 3}
RANK = {"L": 3, "P": 2, "S": 1}


class InPower:
    def __init__(self):
        self.data = load(path("data", "in-power.json"))
        self.places = self.data["places"]
        self.countries = self.data["countries"]
        self.first = self.data["from"]
        self.last = max(int(y) for c in self.countries.values() for k in ("yp", "yl") for y in c[k])
        self.years = list(range(self.first, self.last + 1))
        # Today, from the Monitor: the actors on its list who hold power
        self.issue, self.now = "", {}
        name = path("data", "monitor.json")
        if os.path.exists(name):
            monitor = load(name)
            self.issue = monitor.get("issue", "")
            for a in monitor.get("actors", []):
                v = {"leads": 3, "partner": 2, "supports": 1}.get(a.get("power"))
                if v and a.get("iso") in self.places:
                    self.now.setdefault(a["iso"], []).append((v, a["name"], bool(a.get("bl"))))

    def state(self, iso, year):
        """The place of populists in a year: 3 leads, 2 partner, 1 supports from
        outside, 0 none, -1 not known, None not covered; and whether it rests on
        a borderline party alone."""
        c = self.countries.get(iso)
        if not c:
            return None, False
        party, lead = c["yp"].get(str(year)), c["yl"].get(str(year))
        borderline = bool(c.get("yb") and c["yb"].get(str(year)))
        best = lead if ORDER[lead] > ORDER[party] else party
        return best, borderline and ORDER[party] > ORDER[lead]

    def state_now(self, iso):
        who = self.now.get(iso)
        if not who:
            return None, False
        best = max(v for v, _, _ in who)
        return best, all(bl for v, _, bl in who if v == best)

    def lit(self, year):
        """The countries where populists govern in a year."""
        return [i for i in self.countries if (self.state(i, year)[0] or -9) >= 2]

    def lit_now(self):
        return [i for i in self.now if self.state_now(i)[0] >= 2]

    @staticmethod
    def _within(spans, year):
        return any(a <= year <= b for a, b in (spans or []))

    def who(self, iso, year):
        """Who governs, in the datasets' own names: the head of the government
        and the populist parties in it, by their short names, as the boxes of
        Populists in Power give them."""
        c, day = self.countries[iso], "%d-07-01" % year
        cabinet = lead = None
        for k in c["cab"]:
            if k[0] <= day <= k[1]:
                cabinet = k
        for t in c["lead"]:
            if t[0] <= day <= t[1] and self._within(t[9], year) and (not lead or t[4] > lead[4]):
                lead = t
        parties = []
        for p in (cabinet[4] if cabinet else []):
            if p[0] != "S" and (self._within(p[4], year) or self._within(p[5], year)):
                parties.append(p[2] if p[2] and p[2] != "NA" else p[1])
        head = ""
        if cabinet:
            head = " ".join(reversed([s.strip() for s in cabinet[2].split(",", 1)]))
        elif lead:
            head = lead[2]
        text = "Government of " + head if head else ""
        if parties:
            text += (", with " if text else "") + pages.and_list(parties)
        return text

    def who_now(self, iso):
        best = sorted(self.now[iso], key=lambda a: -a[0])
        return pages.and_list([name for v, name, _ in best if v >= 2])


def spans(years, value):
    """A row of years in short: [first, last, value], one for each run of the
    same value. A value of None leaves the year out."""
    out = []
    for y in years:
        v = value(y)
        if v is None:
            continue
        if out and out[-1][1] == y - 1 and out[-1][2] == v:
            out[-1][1] = y
        else:
            out.append([y, y, v])
    return out


# ---------------------------------------------------------------- the issues of the Monitor

class Issue:
    """One issue of the Monitor, as the front pages show it."""

    def __init__(self, folder, number, items, iso_of, label_of):
        self.folder, self.number, self.items = folder, number, items
        header, body = split_page(read(path("monitor", folder, "index.qmd")))
        self.month = field(header, "subtitle")
        self.description = field(header, "description")
        self.date = field(header, "date")
        self.header = header
        self.brief = self._brief(body)
        self.headed = {REGION_KEY.get(line[4:].strip()) for line in body if line.startswith("### ")}
        regions = self._regions(body)
        same = len(regions) == len(items)
        for i, it in enumerate(items):
            it["lands"] = [(c, iso_of[c]) for c in it["countries"] if c in iso_of]
            it["iso"] = [iso for _, iso in it["lands"]]
            it["places"] = [label_of.get(c, c) for c in it["countries"]]
            it["region"] = regions[i] if same and regions[i] in REGION_NAME else None
        if not same:
            note("issue %s: the regions of its items could not be read from its text." % number)
        self.countries = {i for it in items for i in it["iso"]}
        self.n_countries = len({c for it in items for c in it["countries"]})
        self.n_actors = len({a for it in items for a in it["actors"]})
        self.href = "monitor/%s/index.html" % folder

    @staticmethod
    def _brief(body):
        """The first sentence of "The month in brief"."""
        inside = False
        for line in body:
            if line.startswith("## "):
                inside = line[3:].strip().lower() == "the month in brief"
            elif inside and line.strip():
                return pages.first_sentence(pages.plain(line))
        return ""

    @staticmethod
    def _regions(body):
        """The region each item stands under, in the order make_pages.py counts
        the items: a heading with four signs, or a line under "Also this month"."""
        out, region, in_also = [], None, False
        for line in body:
            if line.startswith("### "):
                region, in_also = REGION_KEY.get(line[4:].strip()), False
            elif line.startswith("## "):
                region, in_also = None, False
            elif line.startswith("#### "):
                out.append(region)
                in_also = False
            elif region and line.strip().lower() == "**also this month**":
                in_also = True
            elif in_also and line.startswith("- "):
                out.append(region)
            elif in_also and line.strip():
                in_also = False
        return out

    def by_region(self):
        return [(key, [it for it in self.items if it["region"] == key]) for key, _, _ in REGIONS]

    @staticmethod
    def _most_first(pairs):
        """Groups the items by what they are about, those with most items first.
        Of two with the same number the one stands first that the issue names first."""
        held = collections.OrderedDict()
        for key, it in pairs:
            held.setdefault(key, []).append(it)
        return sorted(held.items(), key=lambda x: -len(x[1]))

    def by_country(self):
        """[((the country's tag, its code), its items), ...]"""
        return self._most_first((land, it) for it in self.items for land in it["lands"])

    @staticmethod
    def about(tag, items):
        """The item that says most on a country: the first one that names it before
        all others, a full item if there is one, and else the first that names it."""
        return min(items, key=lambda it: (it["countries"][0] != tag, it["kind"] != "full"))

    def by_actor(self):
        """[(the actor's mark in monitor/actors.csv, its items), ...]"""
        return self._most_first((a, it) for it in self.items for a in it["actors"])

    def title_of(self, it):
        """An item in words. The title of a one-line entry is only its place, so
        its own sentence stands with it, as in the events dataset."""
        return it["title"] + (". " + it["sentence"] if it["kind"] == "entry" and it.get("sentence") else "")

    def meta_of(self, it):
        return " · ".join(x for x in (pages.when(it["date"], it["date_end"]), it["type"], ", ".join(it["places"])) if x)

    def link_to(self, it):
        return "%s#item-%d" % (self.href, it["n"])

    def link_to_region(self, key):
        return self.href + ("#" + REGION_MARK[key] if key in self.headed else "")


# ---------------------------------------------------------------- the photos

class Photos:
    """The list photos/photos.csv: every photo of the site, where it comes from
    and under which licence. A photo that is not in it is not shown."""

    def __init__(self):
        name = path("photos", "photos.csv")
        self.rows = {}
        self.told = set()       # the photos whose missing small file has been said once
        if os.path.exists(name):
            for r in pages.rows(name):
                self.rows[r["file"].strip()] = {k: (v or "").strip() for k, v in r.items() if k}

    def get(self, file, whose, says=None):
        """The line of a photo in the list. "says" is what the header that names
        the photo says of it; where the two differ the list holds, with a note."""
        if not file:
            return None
        file = os.path.basename(file)
        row = self.rows.get(file)
        if not row:
            note("NOTE: %s names the photo %s, which is not in photos/photos.csv. It is not shown." % (whose, file))
            return None
        if not os.path.exists(path("photos", file)):
            note("NOTE: %s names the photo %s, which is not in photos/. It is not shown." % (whose, file))
            return None
        for key, value in (says or {}).items():
            if value and value != row.get(key):
                note("NOTE: %s says \"%s\" of the photo %s, photos/photos.csv says \"%s\". The list holds." % (
                    whose, value, file, row.get(key)))
        return row

    def two_sizes(self, row, needs):
        """What the <img> of a large photo says beside its address: the photo's
        small file and its large one, each with its width, and how wide the
        picture is needed on the page ("needs", in the words of the "sizes" of
        an <img>). A browser then fetches the small file wherever it is enough,
        and the large one on a sharp or a large screen.

        A photo wider than SMALL_FROM pixels has a second file at half its
        width and height, NAME-s.jpg, which scripts/photo_style.py makes with
        it. Without that file the photo is shown in its one size, and the build
        says so. The addresses start at the top folder of the site: Quarto
        turns the address in "src" into the right one for each page, but leaves
        these as they are. scripts/finish_site.py then gives them the same way
        as "src" has (its point 11)."""
        file = row["file"]
        large = jpeg_size(path("photos", file))
        if not large or large[0] <= SMALL_FROM or not file.endswith(".jpg"):
            return ""
        little = file[:-len(".jpg")] + "-s.jpg"
        small = jpeg_size(path("photos", little))
        if not small or (small[0] * 2, small[1] * 2) != large:
            if file not in self.told:
                self.told.add(file)
                note("NOTE: the photo %s has no small file at half its size (photos/%s). It is shown in its one size." % (file, little))
            return ""
        return ' srcset="/photos/%s %dw, /photos/%s %dw" sizes="%s"' % (esc(little), small[0], esc(file), large[0], esc(needs))


# A photo wider than this has a second, small file (see Photos.two_sizes).
SMALL_FROM = 1000

# How wide each large photo is needed on its page, measured at 37 widths of the
# window (claude/site-speed-round-1-section18.md). A photo fills its box and is
# cut, so a box that is higher than the photo's shape needs more width of
# picture than the box is wide. Each line says a little more than was measured,
# never less: no screen gets a picture less sharp than it needs.
NEEDS_HOME = "(min-width: 992px) max(53vw, 1100px), max(92vw, 606px)"     # the Monitor's band on Home
NEEDS_MONITOR = "(min-width: 992px) max(54vw, 800px), 100vw"             # the top of the Monitor's front


def jpeg_size(name):
    """The width and the height of a JPEG file, read from the file's own head.
    None if the file is not there or is no JPEG."""
    try:
        with open(name, "rb") as f:
            data = f.read()
    except OSError:
        return None
    at = 2
    while data[:2] == b"\xff\xd8" and at + 9 <= len(data) and data[at] == 0xFF:
        kind, size = data[at + 1], int.from_bytes(data[at + 2:at + 4], "big")
        if kind in (0xC0, 0xC1, 0xC2):      # the line of a JPEG that gives its size
            return int.from_bytes(data[at + 7:at + 9], "big"), int.from_bytes(data[at + 5:at + 7], "big")
        if kind == 0xDA:                    # the picture itself begins: no size was given
            return None
        at += 2 + size
    return None


def licence(name):
    """The name of a licence, with the link to its text at Creative Commons."""
    m = re.match(r"^CC (BY|BY-SA) (\d\.\d)$", name)
    if m:
        where = "https://creativecommons.org/licenses/%s/%s/" % (m.group(1).lower(), m.group(2))
    elif name == "CC0":
        where = "https://creativecommons.org/publicdomain/zero/1.0/"
    else:
        return esc(name)
    return '<a href="%s">%s</a>' % (where, esc(name))


def credit(row):
    """The line under a photo: what it shows, the author with the link to the
    file's own page, the licence, and "tinted". Some authors say how they want
    to be named: the column "credit" of the list holds their own words."""
    shows = esc(row.get("shows", "")).rstrip(".")
    line = 'Photo: <a href="%s">%s</a>, %s, tinted.' % (
        esc(row["address"]), esc(row.get("credit") or row["author"]), licence(row["licence"]))
    return (shows + ". " if shows else "") + line


# ---------------------------------------------------------------- Interviews and Commentary

def talks():
    """The Talks that have come out, newest first."""
    base, out = path("interviews", "talks"), []
    for name in sorted(os.listdir(base)) if os.path.isdir(base) else []:
        file = os.path.join(base, name, "index.qmd")
        if not os.path.exists(file):
            continue
        header, _ = split_page(read(file))
        if not field(header, "talk"):
            continue
        out.append({
            "href": "interviews/talks/%s/index.html" % name, "number": field(header, "talk"),
            "title": field(header, "title"), "line": field(header, "description"),
            "guest": field(header, "guest"), "guest_line": field(header, "guest-line"),
            "date": field(header, "date"),
            # The two lines of the look round, which may be missing or empty: one
            # sentence of the guest's, and the file of the guest's photo.
            "sentence": field(header, "sentence"), "photo": field(header, "photo"),
            "audio": field(header, "audio-full") or field(header, "audio-overview"),
        })
    return sorted(out, key=lambda t: (t["date"], t["number"]), reverse=True)


def field_interviews():
    """The Field Interviews that have come out, newest first."""
    base, out = path("interviews", "field"), []
    for name in sorted(os.listdir(base)) if os.path.isdir(base) else []:
        file = os.path.join(base, name, "index.qmd")
        if not os.path.exists(file):
            continue
        header, _ = split_page(read(file))
        if not field(header, "field-interview"):
            continue
        out.append({
            "href": "interviews/field/%s/index.html" % name, "number": field(header, "field-interview"),
            "title": field(header, "title"), "by": field(header, "interviewer"),
            "with": field(header, "interviewee"), "paper": field(header, "paper"), "date": field(header, "date"),
        })
    return sorted(out, key=lambda t: (t["date"], t["number"]), reverse=True)


COMMENTARY_FOLDER = re.compile(r"^(\d{4}-\d+)(-draft)?$")
COMMENTARY_FACTS = ("number", "month", "editor", "licence", "pdf", "pdf-pages", "date", "doi")
COMMENTARY_PARTS = ("piece", "title", "authors", "pages", "pitch")


def read_commentary_issue(file):
    """The file issue.yml of an issue of Commentary: the facts, then the
    contents. Every line is a name and a value between quotation marks. A line
    that cannot be read stops the build, with its number: better no new page
    than a page with a part missing."""
    facts, contents, inside = {}, [], False
    where = os.path.relpath(file, ROOT)
    for n, line in enumerate(read(file).split("\n"), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if line.rstrip() == "contents:":
            inside = True
            continue
        m = re.match(r'^(  - |    |)([a-z-]+): "([^"]*)"\s*$', line)
        if not m or bool(m.group(1)) != inside or m.group(2) not in (COMMENTARY_PARTS if inside else COMMENTARY_FACTS):
            sys.exit("make_front: line %d of %s cannot be read, so the build stops here: %s" % (n, where, line.strip()[:80]))
        lead, name, value = m.group(1), m.group(2), m.group(3).strip()
        if not inside:
            facts[name] = value
            continue
        if lead == "  - ":
            contents.append({})
        if not contents or name in contents[-1]:
            sys.exit("make_front: line %d of %s belongs to no entry, so the build stops here." % (n, where))
        contents[-1][name] = value
    missing = [k for k in COMMENTARY_FACTS if k not in facts] + \
        ["%s of entry %d" % (k, i) for i, c in enumerate(contents, 1) for k in ("title", "authors", "pages") if not c.get(k)] + \
        ["pitch of piece %s" % c["piece"] for c in contents if c.get("piece") and not c.get("pitch")]
    if missing or not any(c.get("piece") for c in contents):
        sys.exit("make_front: %s has no %s, so the build stops here." % (where, ", ".join(missing) or "piece"))
    facts["contents"] = contents
    return facts


def commentary_issues():
    """The issues of Commentary, newest first, each with its contents in the
    order of their pages.

    An issue is a folder named after its number, commentary/2027-1/, with two
    files in it: the PDF, and issue.yml with the facts. It has no web page of
    its own and neither has a piece: a click opens the PDF.

    A folder whose name still ends in "-draft" is read as well. Git leaves such
    a folder out, so GitHub never has one: on the editor's own computer the
    preview shows the issue as it will be, and the live site knows nothing of
    it. What has come out must be complete: without its PDF or its DOI the
    build stops, and GitHub keeps the live site as it was."""
    base, out = path("commentary"), []
    for name in sorted(os.listdir(base)):
        folder, m = os.path.join(base, name), COMMENTARY_FOLDER.match(name)
        file = os.path.join(folder, "issue.yml")
        if not (m and os.path.exists(file)):
            continue
        issue = read_commentary_issue(file)
        if issue["number"] != m.group(1).replace("-", "/"):
            sys.exit("make_front: the folder commentary/%s holds issue %s, so the build stops here." % (name, issue["number"]))
        if any(i["number"] == issue["number"] for i in out):
            sys.exit("make_front: issue %s of Commentary stands in two folders, so the build stops here." % issue["number"])
        draft = bool(m.group(2))
        has_pdf = os.path.exists(os.path.join(folder, issue["pdf"]))
        if not draft and not (has_pdf and re.match(r"^10\.\d{4,}/\S+$", issue["doi"]) and re.match(r"^\d{4}-\d\d-\d\d$", issue["date"])):
            sys.exit("make_front: issue %s of Commentary has no PDF, no day or no DOI, so the build stops here. "
                     "The live site stays as it is." % issue["number"])
        if not has_pdf:
            note("NOTE: the PDF of Commentary %s is not in its folder yet." % issue["number"])
        issue["slug"], issue["draft"] = m.group(1), draft
        issue["file"] = "commentary/%s/%s" % (name, issue["pdf"])
        # Home leads to Commentary's page, which opens with the newest issue
        issue["href"] = "commentary/index.html"
        for c in issue["contents"]:
            c["first"] = int(re.match(r"\d+", c["pages"]).group(0))
            c["href"] = "%s#page=%d" % (issue["file"], c["first"])
            c["names"] = [n for n in re.split(r", | and ", c["authors"]) if n]
            c["sentence"] = pages.first_sentence(c.get("pitch", ""))
        issue["pieces"] = [c for c in issue["contents"] if c.get("piece")]
        out.append(issue)
    return sorted(out, key=lambda i: [int(x) for x in i["number"].split("/")], reverse=True)


# ---------------------------------------------------------------- the covers and their cards
#
# One cover for Home's shelf and for the front page of the Monitor. A cover is
# a link; the card stands beside it in the page and comes forward over it under
# the mouse, with the keyboard or on a tap (front.css, front.js).

SERIES = {
    "commentary": ("Commentary", "pv-sec-commentary"),
    "talks": ("Talks", "pv-sec-talks"),
    "field": ("Field Interviews", "pv-sec-field"),
    "monitor": ("Monitor", "pv-sec-monitor"),
}
# The six colours of the regions, at the foot of a cover of the Monitor
STRIP = '<span class="pv-fp-strip" aria-hidden="true">%s</span>' % "".join('<i class="pv-reg-%s"></i>' % m for _, _, m in REGIONS)
# The sound wave on the cover of a Talk without a photo: twenty bars.
WAVE = (18, 34, 56, 30, 64, 90, 46, 72, 100, 58, 36, 78, 94, 54, 28, 62, 84, 40, 22, 48)


def wave():
    return '<span class="pv-fp-wave">' + "".join('<i style="height:%d%%"></i>' % h for h in WAVE) + "</span>"


def cover_face(series, href, when, art, number=""):
    """The cover alone: a link with the name of the series, the line under it
    ("when", a number and a month, or a guest) and its picture. The words of
    "when" and the name are also what the link is called."""
    name, _ = SERIES[series]
    called = "PopuliVerse " + name + (" " + number if number else "") + (", " + when if when else "")
    line = ""
    if number or when:
        line = '<span class="pv-fp-when">%s%s%s</span>' % (
            "<b>%s</b>" % esc(number) if number else "", " · " if number and when else "",
            "<span>%s</span>" % esc(when) if number and when else esc(when))
    return "\n".join([
        '<a class="pv-fp-cover" href="%s" aria-label="%s">' % (esc(href), esc(called)),
        '<span class="pv-fp-name"><span class="pv-fp-series">Populi<em>Verse</em></span>'
        '<span class="pv-fp-title">%s</span>%s</span>' % (esc(name), line),
        '<span class="pv-fp-art" aria-hidden="true">%s</span>' % art,
        STRIP if series == "monitor" else "",
        "</a>",
    ]).replace("\n\n", "\n")


def cover(series, href, when, art, upper, lower, number="", attrs=""):
    """A cover with its card: "upper" and "lower" are the two parts of the card."""
    name, mark = SERIES[series]
    return "\n".join([
        '<div class="pv-fp-issue %s" data-series="%s"%s>' % (mark, series, attrs),
        '<div class="pv-fp-stand">',
        cover_face(series, href, when, art, number),
        '<div class="pv-fp-card">',
        '<div class="pv-fp-card-top"><p class="pv-fp-card-head"><span>Populi<em>Verse</em> %s</span><span>%s</span></p>%s%s</div>'
        % (esc(name), esc(number), upper, STRIP if series == "monitor" else ""),
        '<div class="pv-fp-card-low">%s</div>' % lower,
        "</div>",
        "</div>",
        "</div>",
    ]).replace("\n\n", "\n")


def numbers(pairs, tag="p"):
    """Large numbers, each with its small label under it."""
    return '<div class="pv-fp-numbers">' + "".join(
        '<%s class="pv-fp-number"><b>%s</b><span>%s</span></%s>' % (tag, esc(n), esc(label), tag) for n, label in pairs) + "</div>"


def go(href, words, main=True):
    """A button of a card. The main one covers the whole card, so that a click
    anywhere on it leads there. It leads where the cover leads, so the keyboard
    does not stop at it a second time."""
    return '<a class="pv-fp-button%s" href="%s"%s>%s</a>' % (
        " is-main" if main else " is-line", esc(href), ' tabindex="-1"' if main else "", esc(words))


def cover_monitor(issue, world, attrs=""):
    first = []
    for key, items in issue.by_region():
        if items and len(first) < 2:
            first.append('<li class="pv-reg-%s"><span>%s</span></li>' % (REGION_MARK[key], esc(issue.title_of(items[0]))))
    upper = '<p class="pv-fp-card-title">%s</p>%s' % (
        esc(issue.month), month_map(world, issue.countries, "Dotted world map of the countries in this issue"))
    lower = numbers([(len(issue.items), "Items"), (issue.n_countries, "Countries"), (issue.n_actors, "Actors")]) + \
        '<div class="pv-fp-inside"><p>In This Issue</p><ul>%s</ul></div>' % "".join(first) + \
        go(issue.href, "Read the Monitor")
    return cover("monitor", issue.href, issue.month, month_map(world, issue.countries), upper, lower, issue.number, attrs)


def big(sign):
    """One very large sign, tone on tone. The eye reads it as a picture; a
    screen reader finds the number in the words beside it."""
    return '<span class="pv-fp-big" aria-hidden="true">%s</span>' % esc(sign)


def cover_commentary(issue, attrs="", button="Read Commentary"):
    count = issue["number"].split("/")[-1]
    upper = '<p class="pv-fp-card-title">%s</p>%s' % (esc(issue["month"]), big(count))
    pieces = "".join('<li><span>%s</span><small>%s</small></li>' % (esc(p["title"]), esc(p["authors"]))
                     for p in issue["pieces"][:2])
    lower = '<div class="pv-fp-inside"><p>In This Issue</p><ul>%s</ul></div>' % pieces + go(issue["href"], button)
    return cover("commentary", issue["href"], issue["month"], big(count), upper, lower, issue["number"], attrs)


def cover_commentary_next(says, about, attrs=""):
    """Before the first issue: its number and month, as the Commentary page
    announces them (the line "first-issue" in its header)."""
    m = re.search(r"\b\d{4}/\d+\b", says)
    number = m.group(0) if m else ""
    month = month_in(says)
    count = number.split("/")[-1] if number else ""
    upper = ('<p class="pv-fp-card-title">%s</p>' % esc(month) if month else "") + (big(count) if count else "")
    lower = "<p>%s</p>" % wordmark(says) + ('<p class="is-quiet">%s</p>' % wordmark(about) if about else "") + \
        go("commentary/index.html", "Read Commentary")
    return cover("commentary", "commentary/index.html", month, big(count) if count else "", upper, lower, number, attrs)


def portrait(row, where):
    return '<img class="pv-fp-face" src="photos/%s" alt="%s" loading="lazy" decoding="async">' % (esc(row["file"]), esc(where))


def cover_talk(t, photos, attrs=""):
    row = photos.get(t["photo"], "Talk No. " + t["number"])
    art = portrait(row, "") if row else wave()
    upper = '<p class="pv-fp-card-title">%s</p><p class="pv-fp-card-who">%s</p>%s' % (
        esc(t["guest"]), esc(t["guest_line"]), portrait(row, t["guest"]) if row else wave())
    says = '<p class="is-said">%s</p>' % esc(t["sentence"]) if t["sentence"] else \
        "<p>%s</p>" % esc(t["title"]) + ('<p class="is-quiet">%s</p>' % esc(t["line"]) if t["line"] else "")
    lower = says + '<div class="pv-fp-two">%s%s</div>' % (
        go(t["href"], "Read the Talk"), go(t["audio"], "Listen", main=False) if t["audio"] else "")
    return cover("talks", t["href"], t["guest"], art, upper, lower, "", attrs)


def cover_talk_next(says, about, attrs=""):
    month = month_in(says)
    upper = ('<p class="pv-fp-card-title">%s</p>' % esc(month) if month else "") + wave()
    lower = "<p>%s</p>" % wordmark(says) + ('<p class="is-quiet">%s</p>' % wordmark(about) if about else "") + \
        go("interviews/talks/index.html", "Read the Talks")
    return cover("talks", "interviews/talks/index.html", month, wave(), upper, lower, "", attrs)


def cover_field(t, attrs=""):
    upper = '<p class="pv-fp-card-title">%s</p>%s' % (esc(t["title"]), big("“"))
    who = "by " + t["by"] + (", with " + t["with"] if t["with"] else "") if t["by"] else ""
    lower = ("<p>%s</p>" % esc(t["paper"]) if t["paper"] else "") + \
        ('<p class="is-quiet">%s</p>' % esc(who) if who else "") + go(t["href"], "Read the interview")
    return cover("field", t["href"], t["by"], big("“"), upper, lower, "", attrs)


def cover_field_next(says, about, attrs=""):
    lower = "<p>%s</p>" % wordmark(says) + ('<p class="is-quiet">%s</p>' % wordmark(about) if about else "") + \
        go("interviews/field/index.html", "Open Field Interviews")
    return cover("field", "interviews/field/index.html", "", big("“"), big("“"), lower, "", attrs)


# ---------------------------------------------------------------- the pieces of Home

def home_words():
    """Home's own words, from the header of index.qmd (the lines "home-...")."""
    header, _ = split_page(read(path("index.qmd")))
    return {k: field(header, "home-" + k) for k in ("commentary", "talks", "field", "note")}


def first_of(text):
    return pages.first_sentence(text) if text else ""


def piece_map(world, power):
    """The map of Home: the land, every country that was ever lit, the years."""
    years = power.years
    ever = sorted({i for y in years for i in power.lit(y)} | set(power.lit_now()))
    held = sorted(set(power.countries) | set(ever))
    now = years[-1] + 1  # "Now", the Monitor's own answer, stands after the last year
    opens = now if OPENS == "now" and power.now else years[-1]
    data = {"first": years[0], "last": years[-1], "issue": power.issue, "c": {}, "held": {}}

    def state(iso, y):
        return power.state_now(iso) if y == now else power.state(iso, y)

    def who(iso, y):
        return power.who_now(iso) if y == now else power.who(iso, y)

    def told(iso):
        def value(y):
            v, bl = state(iso, y)
            return [1 if bl else 0, who(iso, y)] if v and v >= 2 else None
        return value

    def word(y):
        return "Now" if y == now else str(y)

    for iso in ever:
        x, y = world.anchor(iso)
        data["c"][iso] = {"n": power.places[iso][0], "r": REGION_MARK[power.places[iso][2]],
                          "x": round(x / WIDTH * 100, 2), "y": round(y / HEIGHT * 100, 2),
                          "s": spans(years + [now], told(iso))}
    for iso in held:
        data["held"][iso] = [s[:2] for s in spans(years, lambda y: 1 if power.state(iso, y)[0] is not None else None)]

    lit = [i for i in ever if (state(i, opens)[0] or -9) >= 2]
    lit.sort(key=lambda i: power.places[i][0])
    covered = opens != now
    land = ['<use href="#d-other"/>'] + [
        '<use href="#d-%s" data-c="%s"%s/>' % (
            iso, iso, ' class="is-held"' if covered and power.state(iso, opens)[0] is not None else "")
        for iso in sorted(world.dots) if iso != "-"]
    over = ['<g class="pv-reg-%s%s%s" data-c="%s"><use href="#d-%s"/><use class="is-hole" href="#d-%s"/></g>' % (
        REGION_MARK[power.places[iso][2]], " is-on" if iso in lit else "",
        " is-borderline" if iso in lit and state(iso, opens)[1] else "", iso, iso, iso) for iso in ever]
    buttons = []
    for y in years + ([now] if power.now else []):
        # Every fifth year is written out; front.css shows the others as strokes
        marks = " ".join(m for m, yes in (("is-mark", y % 5 == 0 or y in (years[-1], now)), ("is-now", y == now)) if yes)
        buttons.append('<button type="button" role="radio" aria-checked="%s" tabindex="%s" data-y="%d" data-word="%s"%s><span>%s</span></button>' % (
            "true" if y == opens else "false", "0" if y == opens else "-1", y, word(y), ' class="%s"' % marks if marks else "", word(y)))
    # The words beside the number are those of Populists in Power
    since = "on 1 July" if covered else "as reported by PopuliVerse Monitor " + power.issue
    return "\n".join([
        '<section class="pv-fp-map" aria-label="Populists in Power">',
        '<div class="pv-fp-world">',
        '<svg class="pv-fp-land" %s role="img" aria-label="Dotted world map. The countries where populists govern are in the colour of their region. %s: %s.">'
        % (VIEW, word(opens), esc(pages.and_list([power.places[i][0] for i in lit]))),
        '<g class="is-land">%s</g>' % "".join(land),
        '<g class="is-lit">%s</g>' % "".join(over),
        "</svg>",
        '<div class="pv-fp-place" hidden><span class="pv-fp-pulse" aria-hidden="true"></span>'
        '<div class="pv-fp-box"><p class="pv-fp-box-name"></p><p class="pv-fp-box-who"></p>'
        '<a class="pv-fp-box-go" href="data/in-power.html" tabindex="-1">Open the country page</a></div></div>',
        "</div>",
        '<div class="pv-fp-time">',
        '<p class="pv-fp-year"><b>%s</b><span><span class="is-n">%d countries</span>, <span class="is-since">%s</span></span></p>' % (
            word(opens), len(lit), wordmark(since)),
        '<div class="pv-fp-bar" hidden><button type="button" class="pv-fp-play" aria-label="Play the map from %d to today">'
        '<svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true"><path d="M0 0l12 7-12 7z" fill="currentColor"/></svg><span>Play</span></button>'
        % years[0],
        '<div class="pv-fp-years" role="radiogroup" aria-label="Year">%s</div></div>' % "".join(buttons),
        # What the dots mean that are not lit, in the words of Populists in Power
        '<p class="pv-fp-key"%s><span class="is-none">No populist in government</span><span class="is-uncovered">Not covered by the datasets</span>'
        '<span class="is-borderline">The party is a borderline case in The PopuList</span></p>' % ("" if covered else " hidden"),
        "</div>",
        '<ul class="pv-fp-lit" aria-label="Where populists govern">%s</ul>' % "".join(
            '<li><a href="data/in-power.html%s#%s" data-c="%s">%s, %s. %s</a></li>' % (
                "?year=%d" % opens if covered else "", iso, iso, esc(power.places[iso][0]), word(opens), esc(who(iso, opens)))
            for iso in lit),
        '<script type="application/json" class="pv-fp-data">%s</script>' % json.dumps(
            data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/"),
        "</section>",
    ])


def library_figures(entries):
    """The Library's three numbers, counted as scripts/split_library.py counts
    them for the row of figures on Home."""
    works = len(entries)
    journals = len({(e.get("container") or "").strip().lower() for e in entries
                    if e.get("type") == "type:article" and (e.get("container") or "").strip()})
    countries = len({c for e in entries for c in (e.get("country") or [])})
    return works, journals, countries


def piece_line(entries):
    works, journals, countries = library_figures(entries)
    return "\n".join([
        '<div class="pv-fp-line">',
        '<div class="pv-fp-ask"><p>Where do populists govern, and since when?</p>'
        '<a href="data/in-power.html">Open Populists in Power</a></div>',
        '<div class="pv-fp-count">' + "".join(
            '<a href="library/index.html" aria-label="%s %s in the Library"><b data-count="%d">%s</b><span>%s</span></a>' % (
                nice(n), w.lower(), n, nice(n), w)
            for n, w in ((works, "Works"), (journals, "Journals"), (countries, "Countries"))) + "</div>",
        "</div>",
    ])


def piece_shelf(issues, world, photos, words, closed):
    """The covers, in the order of the shelf. Every series gives its newest
    ones, up to six, so that each of the four buttons has a full shelf to show.
    With "All" stand the newest of Commentary, of Talks and of Field Interviews,
    then the newest issues of the Monitor. front.js chooses in the same way;
    what is marked "hidden" here is right for a reader without scripts."""
    comments = commentary_issues()
    says = first_of(commentary_words("first-issue"))
    first = [("commentary", lambda a, i=i: cover_commentary(i, a)) for i in comments[:SHELF]] or \
            ([("commentary", lambda a: cover_commentary_next(says, words["commentary"], a))] if says else [])
    said = pending(path("interviews", "talks", "index.qmd"))
    spoken = [("talks", lambda a, t=t: cover_talk(t, photos, a)) for t in talks()[:SHELF]] or \
             ([("talks", lambda a: cover_talk_next(said, first_of(words["talks"]), a))] if said else [])
    wait = pending(path("interviews", "field", "index.qmd"))
    from_field = [("field", lambda a, t=t: cover_field(t, a)) for t in field_interviews()[:SHELF]] or \
                 ([("field", lambda a: cover_field_next(wait, first_of(words["field"]), a))] if wait else [])
    monitor = [("monitor", lambda a, i=i: cover_monitor(i, world, a)) for i in issues[:SHELF]]

    # How many stand on the shelf with "All", on the live site as it is today
    lead = min(1, len(first)) + (0 if closed else min(1, len(spoken)) + min(1, len(from_field)))
    of_monitor = min(len(monitor), SHELF - lead)
    count = lead + of_monitor

    def place(group, shown):
        return "\n".join(make("" if i < shown else " hidden") for i, (_, make) in enumerate(group))

    parts = [place(first, 1)]
    if spoken or from_field:
        # The live site leaves this part out while the Interviews are closed
        # (scripts/finish_site.py, point 5).
        parts.append('<div class="pv-iv-when-open">\n%s\n</div>' % "\n".join(
            x for x in (place(spoken, 1), place(from_field, 1)) if x))
    parts.append(place(monitor, of_monitor))
    chips = [("all", "All", False), ("commentary", "Commentary", False), ("interviews", "Interviews", True), ("monitor", "Monitor", False)]
    buttons = []
    for key, word, iv in chips:
        b = '<button type="button" aria-pressed="%s" data-show="%s">%s</button>' % ("true" if key == "all" else "false", key, word)
        buttons.append('<div class="pv-iv-when-open">%s</div>' % b if iv else b)
    return "\n".join([
        '<section class="pv-fp-shelf-part" id="latest-issues">',
        '<div class="pv-fp-head"><h2>Latest Issues</h2><div class="pv-fp-chips" role="group" aria-label="Latest Issues" hidden>%s</div></div>' % "".join(buttons),
        '<div class="pv-fp-shelf" style="--n:%d">' % count,
        "\n".join(p for p in parts if p),
        "</div>",
        "</section>",
    ])


def piece_talks(photos, words):
    """The band of Talks, only while the Interviews section is open."""
    said = talks()
    if said:
        t = said[0]
        row = photos.get(t["photo"], "Talk No. " + t["number"])
        face = ""
        if row:
            face = '<figure class="pv-fp-guest"><img src="photos/%s" alt="%s" loading="lazy" decoding="async">%s</figure>' % (
                esc(row["file"]), esc(t["guest"]),
                '<figcaption>%s</figcaption>' % credit(row) if row.get("address") else "")
        big_words = '<p class="pv-fp-say">%s</p>' % esc(t["sentence"]) if t["sentence"] else \
            '<p class="pv-fp-say">%s</p>%s' % (esc(t["title"]), '<p class="pv-fp-sub">%s</p>' % esc(t["line"]) if t["line"] else "")
        who = '<p class="pv-fp-who">%s</p>' % " · ".join(esc(x) for x in (t["guest"], t["guest_line"]) if x)
        doors = '<a class="pv-fp-button is-paper" href="%s">Read the Talk</a>' % esc(t["href"])
        if t["audio"]:
            doors += '<a class="pv-fp-button is-frame" href="%s">Listen</a>' % esc(t["audio"])
    else:
        face, who = "", '<p class="pv-fp-who">%s</p>' % wordmark(pending(path("interviews", "talks", "index.qmd")))
        big_words = '<p class="pv-fp-say">%s</p>' % wordmark(first_of(words["talks"]))
        doors = '<a class="pv-fp-button is-paper" href="interviews/talks/index.html">Read the Talks</a>'
    doors += '<a class="pv-fp-link" href="interviews/field/index.html">Field Interviews</a>'
    return "\n".join([
        '<div class="pv-iv-when-open">',
        '<section class="pv-fp-talks pv-sec-talks%s" id="interviews">' % (" has-guest" if face else ""),
        face,
        '<div class="pv-fp-talks-words">',
        '<h2 class="pv-fp-over">Populi<em>Verse</em> Talks</h2>',
        big_words, who,
        '<p class="pv-fp-doors">%s</p>' % doors,
        "</div>",
        "</section>",
        "</div>",
    ]).replace("\n\n", "\n")


def piece_commentary(words):
    issues = commentary_issues()
    if issues:
        issue = issues[0]
        lead = issue["pieces"][0]
        rows = "".join(
            '<li><a class="pv-fp-row%s" href="%s" data-say="%s" data-author="%s"><span><b>%s</b><small>%s</small></span>'
            '<i aria-hidden="true">→</i></a></li>' % (
                " is-on" if i == 0 else "", esc(p["href"]), esc(p["sentence"]), esc(p["authors"]),
                esc(p["title"]), esc(p["authors"]))
            for i, p in enumerate(issue["pieces"]))
        left = '<p class="pv-fp-say">%s</p><p class="pv-fp-by"><b>%s</b><span>%s</span></p>' % (
            esc(lead["sentence"]), esc(lead["authors"]), esc(lead["title"]))
        right = '<p class="pv-fp-inhead">In This Issue</p><ul class="pv-fp-pieces">%s</ul><p class="pv-fp-pending">%s · %s</p>' % (
            rows, esc(issue["number"]), esc(issue["month"]))
        button = '<a class="pv-fp-button is-solid" href="%s">Read Commentary</a>' % esc(issue["href"])
    else:
        left = '<p class="pv-fp-say">%s</p>' % wordmark(words["commentary"])
        says = first_of(commentary_words("first-issue"))
        m = re.search(r"\b\d{4}/(\d+)\b", says)
        right = (big(m.group(1)) if m else "") + '<p class="pv-fp-pending">%s</p>' % wordmark(says)
        button = '<a class="pv-fp-button is-solid" href="commentary/index.html">All issues, and how to write for Commentary</a>'
    return "\n".join([
        '<section class="pv-fp-band pv-fp-commentary pv-sec-commentary%s" id="populiverse-commentary">' % ("" if issues else " is-before"),
        '<div class="pv-fp-left"><h2 class="pv-fp-over">Populi<em>Verse</em> Commentary</h2>%s<p class="pv-fp-doors">%s</p></div>' % (left, button),
        '<div class="pv-fp-right">%s</div>' % right,
        "</section>",
    ])


def day_in_words(date):
    y, m, d = (int(x) for x in date.split("-"))
    return "%d %s %d" % (d, pages.MONTHS[m - 1], y)


def pages_in_words(text):
    """ "5–9" -> "pp. 5–9", "4" -> "p. 4" """
    return ("p. " if text.isdigit() else "pp. ") + text


def inverted(name):
    first, _, last = name.rpartition(" ")
    return "%s, %s" % (last, first) if first else last


def commentary_cite(issue):
    """How to cite the issue, in the form its PDF prints, and as BibTeX in the
    form the Monitor's issues give."""
    where = "https://doi.org/" + issue["doi"] if issue["doi"] else SITE + "/commentary/"
    year, who = issue["date"][:4], inverted(issue["editor"])
    words = "%s (ed.) (%s), %%sPopuliVerse Commentary%%s %s, %s." % (who, year, issue["number"], where)
    bib = "\n".join([
        "@misc{populiverse_commentary_%s," % issue["slug"].replace("-", "_"),
        "  editor = {%s}," % who,
        "  title = {{PopuliVerse} Commentary %s}," % issue["number"],
        "  year = {%s}," % year,
        "  howpublished = {{PopuliVerse} Commentary, no. %s}," % issue["number"],
        "  pagetotal = {%s}," % issue["pdf-pages"]]
        + (["  doi = {%s}," % issue["doi"]] if issue["doi"] else [])
        + ["  url = {%s/commentary/}" % SITE, "}", ""])
    return "\n".join([
        '<div class="pv-cm-panel" id="how-to-cite">',
        "<h3>How to Cite</h3>",
        '<p>%s</p>' % (esc(words) % ("<em>", "</em>")),
        '<p class="pv-cm-copy"><button type="button" class="pv-lib-link" data-copy="%s" hidden>Copy Citation</button> '
        '<button type="button" class="pv-lib-link" data-copy="%s" hidden>Copy BibTeX</button></p>' % (
            esc(words % ("", "")), esc(bib).replace("\n", "&#10;")),
        '<p class="is-quiet">To cite one piece, use the citation printed at the end of that piece.</p>',
        "</div>",
    ])


def commentary_data(issue):
    """What search engines are told about an issue, in the form they read
    (schema.org), as the Monitor's issues tell them: the issue, and in it each
    piece with its authors and its pages. Readers do not see it."""
    pdf = "%s/%s" % (SITE, issue["file"])
    data = {
        "@context": "https://schema.org", "@type": "PublicationIssue",
        "name": "PopuliVerse Commentary " + issue["number"], "issueNumber": issue["number"],
        "datePublished": issue["date"], "url": SITE + "/commentary/", "sameAs": "https://doi.org/" + issue["doi"],
        "inLanguage": "en-GB", "license": "https://creativecommons.org/licenses/by/4.0/",
        "editor": {"@type": "Person", "name": issue["editor"], "url": SITE + "/about/editor.html"},
        "isPartOf": {"@type": "Periodical", "name": "PopuliVerse Commentary", "url": SITE + "/commentary/"},
        "hasPart": [{
            "@type": "Article", "headline": c["title"], "author": [{"@type": "Person", "name": n} for n in c["names"]],
            "abstract": c["pitch"], "pagination": c["pages"], "datePublished": issue["date"], "url": "%s#page=%d" % (pdf, c["first"]),
        } for c in issue["contents"] if c.get("pitch")],
    }
    return '<script type="application/ld+json">%s</script>' % json.dumps(data, ensure_ascii=False).replace("</", "<\\/")


def commentary_top(issues):
    """The front of Commentary's page, beside its title. Before the first issue:
    when it comes, over its number. From then on: the authors of the newest
    issue, each a link to the piece, and the cover, which crosses the edge."""
    if not issues:
        says = commentary_words("first-issue")
        m = re.search(r"\b\d{4}/(\d+)\b", says)
        return '<div class="pv-cm-front is-before">%s<h2 id="issues" class="pv-fp-over">Issues</h2><p class="pv-fp-say">%s</p></div>' % (
            big(m.group(1)) if m else "", wordmark(says))
    issue = issues[0]
    names = "".join('<li><a href="%s"><b>%s</b><span>%s</span></a></li>' % (esc(p["href"]), esc(p["authors"]), esc(p["title"]))
                    for p in issue["pieces"])
    return "\n".join([
        '<p class="pv-cm-doors pv-fp-doors"><a class="pv-fp-button is-paper" href="%s">Open the PDF</a>'
        '<a class="pv-fp-button is-frame" href="#how-to-cite">How to Cite</a></p>' % esc(issue["file"]),
        '<div class="pv-cm-front">',
        '<ul class="pv-cm-names">%s</ul>' % names,
        '<div class="pv-cm-cover"><div class="pv-fp-stand"><a class="pv-fp-cover" href="%s" aria-label="PopuliVerse Commentary %s, the PDF">'
        '<span class="pv-fp-name"><span class="pv-fp-series">Populi<em>Verse</em></span><span class="pv-fp-title">Commentary</span>'
        '<span class="pv-fp-when"><b>%s</b> · <span>%s</span></span></span><span class="pv-fp-art" aria-hidden="true">%s</span></a></div></div>' % (
            esc(issue["file"]), esc(issue["number"]), esc(issue["number"]), esc(issue["month"]), big(issue["number"].split("/")[-1])),
        "</div>",
    ])


def commentary_numbers(issues):
    if not issues:
        return ""
    pieces = issues[0]["pieces"]
    return numbers([(len(pieces), "Pieces"), (len({n for p in pieces for n in p["names"]}), "Authors"), (issues[0]["pdf-pages"], "Pages")])


def commentary_issue(issues):
    """The newest issue: a cover for every piece, whose card comes forward with
    the pitch, and under them how to cite and the facts. The covers and their
    cards are those of Home's shelf (front.css, front.js)."""
    if not issues:
        return ""
    issue, covers, frame = issues[0], [], []
    for c in issue["contents"]:
        piece = c.get("piece")
        if not c.get("pitch"):       # the short opening text: a line over the covers
            frame.append('<a href="%s"><i>%s</i>, %s, %s</a>' % (esc(c["href"]), esc(c["title"]), esc(c["authors"]), esc(pages_in_words(c["pages"]))))
            continue
        sign = big(piece) if piece else ""
        covers.append("\n".join([
            '<div class="pv-fp-issue pv-sec-commentary%s" data-series="commentary">' % ("" if piece else " is-frame"),
            '<div class="pv-fp-stand">',
            '<a class="pv-fp-cover" href="%s"><span class="pv-fp-name"><span class="pv-fp-title">%s</span>'
            '<span class="pv-cm-by">%s</span></span><span class="pv-cm-pages">%s</span><span class="pv-fp-art" aria-hidden="true">%s</span></a>' % (
                esc(c["href"]), esc(c["title"]), esc(c["authors"]), esc(pages_in_words(c["pages"])), sign),
            '<div class="pv-fp-card"><div class="pv-fp-card-top"><p class="pv-fp-card-title">%s</p><p class="pv-fp-card-who">%s</p>%s</div>' % (
                esc(c["title"]), esc(c["authors"]), sign),
            '<div class="pv-fp-card-low"><p class="pv-cm-pitch">%s</p>%s</div></div>' % (
                esc(c["pitch"]), go(c["href"], "Open the PDF, " + pages_in_words(c["pages"]))),
            "</div>",
            "</div>"]))
    facts = [("Published", esc(day_in_words(issue["date"]))),
             ("Editor", '<a href="about/editor.html">%s</a>' % esc(issue["editor"])),
             ("DOI", '<a href="https://doi.org/%s">%s</a>' % (esc(issue["doi"]), esc(issue["doi"])) if issue["doi"] else "<em>not yet</em>"),
             ("Licence", '<a href="legal/licence.html">%s</a>' % esc(issue["licence"]))]
    return "\n".join(x for x in [
        '<section class="pv-cm-issue" id="issues">',
        '<div class="pv-fp-head"><h2>Issue %s <span>%s</span></h2>%s</div>' % (
            esc(issue["number"]), esc(issue["month"]), '<p class="pv-cm-opening">%s</p>' % " ".join(frame) if frame else ""),
        '<div class="pv-fp-shelf pv-cm-wall" style="--n:4">',
        "\n".join(covers),
        "</div>",
        '<div class="pv-cm-panels">',
        commentary_cite(issue),
        '<div class="pv-cm-panel"><h3>About This Issue</h3><dl>%s</dl></div>' % "".join("<div><dt>%s</dt><dd>%s</dd></div>" % f for f in facts),
        "</div>",
        commentary_data(issue) if issue["doi"] else "",
        "</section>",
        '<script src="/commentary/commentary.js" defer></script>',
    ] if x)


def commentary_earlier(issues):
    """The issues before the newest one, as covers. A click opens the PDF."""
    if len(issues) < 2:
        return ""
    covers = "\n".join(cover_commentary(dict(i, href=i["file"]), button="Open the PDF") for i in issues[1:])
    return '<section class="pv-cm-earlier" id="earlier-issues"><div class="pv-fp-head"><h2>Earlier Issues</h2></div>' \
           '<div class="pv-fp-shelf" style="--n:%d">\n%s\n</div></section>' % (max(4, min(SHELF, len(issues) - 1)), covers)


def commentary_next(issues):
    return '<p class="pv-fp-say">%s</p>' % wordmark(commentary_words("next-issues")) if issues else ""


def month_dots(issue):
    """One dot for each item of an issue, in six rows by region. Each dot is a
    link to its item and holds the item's words: a screen reader reads them, and
    on a narrow screen they stand beside the dots as a list."""
    rows = []
    for key, items in issue.by_region():
        dots = "".join(
            '<li><a href="%s"><i aria-hidden="true"></i><span class="pv-fp-item"><small>%s</small> <span>%s</span></span></a></li>'
            % (esc(issue.link_to(it)), esc(issue.meta_of(it)), esc(issue.title_of(it))) for it in items)
        rows.append('<div class="pv-fp-region pv-reg-%s"><p class="pv-fp-region-name">%s</p>%s<p class="pv-fp-region-n">%d</p></div>' % (
            REGION_MARK[key], esc(REGION_NAME[key]),
            "<ul>%s</ul>" % dots if items else '<p class="pv-fp-none">No item this month</p>', len(items)))
    return '<div class="pv-fp-regions">%s</div>' % "".join(rows)


def reading_box(issue):
    first = next((items[0] for _, items in issue.by_region() if items), None)
    if not first:
        return ""
    return '<div class="pv-fp-reading pv-reg-%s" aria-hidden="true"><p class="is-meta">%s</p><p class="is-title">%s</p></div>' % (
        REGION_MARK[first["region"]], esc(issue.meta_of(first)), esc(issue.title_of(first)))


def photo_of(issue, photos):
    """The photo of the month, named in the issue's own header: photo (the file
    in photos/), photo-shows, photo-author, photo-licence, photo-address."""
    return photos.get(field(issue.header, "photo"), "issue " + issue.number, {
        k: field(issue.header, "photo-" + k) for k in ("shows", "author", "licence", "address")})


def piece_monitor(issue, world, photos):
    row = photo_of(issue, photos)
    if row:
        picture = '<img src="photos/%s"%s alt="%s" loading="lazy" decoding="async">' % (
            esc(row["file"]), photos.two_sizes(row, NEEDS_HOME), esc(row.get("shows", "")))
        label, under = "Photo of the Month", '<p class="pv-fp-credit">%s</p>' % credit(row)
    else:
        # An issue without a photo: the slate block stands alone, on the issue's
        # own map in white dots.
        picture, label, under = month_map(world, issue.countries), "The Month in Brief", ""
    return "\n".join([
        '<section class="pv-fp-band pv-fp-monitor pv-sec-monitor" id="populiverse-monitor">',
        '<div class="pv-fp-left">',
        '<a class="pv-fp-lead%s" href="%s">%s<span class="pv-fp-lead-words"><small>%s</small><span>%s</span></span></a>' % (
            "" if row else " is-alone", esc(issue.href), picture, label, esc(issue.brief)),
        under,
        "</div>",
        '<div class="pv-fp-right">',
        "<h2>Populi<em>Verse</em> Monitor</h2>",
        '<p class="pv-fp-which"><b>%s</b> · %s</p>' % (esc(issue.number), esc(issue.month)),
        numbers([(len(issue.items), "Items"), (issue.n_countries, "Countries"), (issue.n_actors, "Actors")]),
        month_dots(issue),
        reading_box(issue),
        '<p class="pv-fp-doors"><a class="pv-fp-button is-solid" href="monitor/index.html">Read the Monitor</a></p>',
        "</div>",
        "</section>",
    ]).replace("\n\n", "\n")


# ---------------------------------------------------------------- the Monitor's own front page
#
# The page opens on the newest issue. Each of the newest months has a button
# there. Everything that belongs to one month carries the month's mark, for
# example data-month="2026-3": a button shows the parts of its month and puts
# those of the others away ("is-off", front.js). So the page holds them all from
# the start, and a reader without scripts sees the newest month whole.

MONTHS_SHOWN = 6       # so many of the newest months have a button
ACTORS_SHOWN = 6       # so many actors stand in the list of a month
RINGED, NAMED = 5, 2   # so many countries carry a ring on the map, and so many of them their name


def of_month(issue, issues, mark=""):
    """The marks of a part that belongs to one month."""
    marks = " ".join(m for m in (mark, "" if issue is issues[0] else "is-off") if m)
    return '%sdata-month="%s"' % ('class="%s" ' % marks if marks else "", issue.folder)


def count_words(n, one, more):
    return "%d %s" % (n, one if n == 1 else more)


def piece_monitor_top(issues, world, photos):
    """The front of the page, beside its title: the two buttons, the overview of
    the newest issue to listen to, its photo of the month, and the cover, which
    crosses the lower edge and changes with the month."""
    newest, months = issues[0], issues[:MONTHS_SHOWN]
    audio, length = field(newest.header, "audio-overview"), field(newest.header, "audio-overview-length")
    listen = ""
    if audio:
        listen = "\n".join([
            '<div class="pv-mo-listen">',
            '<a class="pv-mo-play" href="%s" aria-label="Listen to the overview of the issue">'
            '<svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true"><path d="M0 0l12 7-12 7z" fill="currentColor"/></svg></a>' % esc(audio),
            '<span class="is-word">Listen</span>',
            '<span class="pv-mo-wave" aria-hidden="true">%s</span>' % "".join('<i style="height:%d%%"></i>' % h for h in WAVE),
            '<span class="is-long">Overview%s</span>' % (", " + esc(length) if length else ""),
            "</div>"])
    row = photo_of(newest, photos)
    if row:
        picture = '<figure class="pv-mo-photo"><img src="photos/%s"%s alt="%s" fetchpriority="high" decoding="async"><figcaption>%s</figcaption></figure>' % (
            esc(row["file"]), photos.two_sizes(row, NEEDS_MONITOR), esc(row.get("shows", "")), credit(row))
    else:
        # An issue without a photo: the slate block stands alone, on the issue's
        # own map in white dots, as in the Monitor's band on Home.
        picture = month_map(world, newest.countries)
    return "\n".join(x for x in [
        '<div class="pv-mo-doors">',
        '<p class="pv-fp-doors"><a class="pv-fp-button is-paper" href="%s">Read the Monitor</a>'
        '<a class="pv-fp-button is-frame" href="#how-to-cite">How to Cite</a></p>' % esc(newest.href),
        listen,
        "</div>",
        '<div class="pv-mo-front%s">' % ("" if row else " is-alone"),
        picture,
        '<div class="pv-mo-cover">',
        "\n".join('<div %s>\n%s\n</div>' % (
            of_month(i, issues, "pv-fp-stand"), cover_face("monitor", i.href, i.month, month_map(world, i.countries), i.number)) for i in months),
        "</div>",
        "</div>",
    ] if x)


def place_of(world, iso):
    """Where a country stands on a map, in hundredths of its width and height."""
    x, y = world.anchor(iso)
    return round(100.0 * x / WIDTH, 2), round(100.0 * y / HEIGHT, 2)


def piece_monitor_world(issues, world, label_of):
    """ "Around the World": the map of the chosen month across the screen. The
    countries of the month are lit, those with most items carry a ring, and two
    of them their name and their number."""
    months = issues[:MONTHS_SHOWN]
    lit, marks, lists = [], [], []
    for i in months:
        held = [(tag, iso, items) for (tag, iso), items in i.by_country() if iso in world.dots]
        lit.append('<g %s>%s</g>' % (of_month(i, issues, "pv-mo-lit"), world.lit(i.countries, coloured=True)))
        rings = []
        for k, (tag, iso, items) in enumerate(held[:RINGED]):
            x, y = place_of(world, iso)
            rings.append('<div class="pv-mo-mark pv-reg-%s%s" data-land="%s" style="left:%s%%;top:%s%%"><i></i>%s</div>' % (
                REGION_MARK[world.places[iso][2]], " to-left" if x > 72 else "", iso, x, y,
                '<p><b>%s</b> · %d</p>' % (esc(label_of.get(tag, tag)), len(items)) if k < NAMED else ""))
        marks.append('<div %s aria-hidden="true">%s</div>' % (of_month(i, issues, "pv-mo-marks"), "".join(rings)))
        # The same countries as links, from A to Z, for the keyboard, for a screen
        # reader and for the box that opens on the map
        links = []
        for tag, iso, items in sorted(held, key=lambda h: label_of.get(h[0], h[0])):
            links.append('<li><a href="countries/%s.html" data-c="%s" data-r="%s" data-x="%s" data-y="%s"><b>%s</b>, <span>%s</span>. <span>%s</span></a></li>' % (
                (esc(tag), iso, REGION_MARK[world.places[iso][2]]) + place_of(world, iso) +
                (esc(label_of.get(tag, tag)), count_words(len(items), "item", "items"), esc(i.title_of(i.about(tag, items))))))
        lists.append('<ul %s aria-label="Countries in this issue">%s</ul>' % (of_month(i, issues, "pv-fp-lit"), "".join(links)))
    buttons = "".join('<button type="button" aria-pressed="%s" data-show="%s">%s</button>' % (
        "true" if i is issues[0] else "false", i.folder, esc(i.month)) for i in reversed(months))
    return "\n".join([
        '<section class="pv-mo-around" id="around-the-world">',
        '<div class="pv-mo-head"><div><h2>Around the World</h2><p class="pv-mo-says" aria-live="polite">%s</p></div>' % "".join(
            '<span %s>%s</span>' % (of_month(i, issues), wordmark(i.description)) for i in months),
        '<div class="pv-mo-pick" role="group" aria-label="Month" hidden>%s</div></div>' % buttons,
        '<div class="pv-mo-map">',
        '<div class="pv-fp-world pv-mo-world">',
        '<svg class="pv-fp-land" %s role="img" aria-label="Dotted world map. The countries with an item in this issue are in the colour of their region.">' % VIEW,
        '<use class="is-land" href="#pv-land"/>',
        "\n".join(lit),
        "</svg>",
        "\n".join(marks),
        '<div class="pv-fp-place" hidden><span class="pv-fp-pulse" aria-hidden="true"></span>'
        '<div class="pv-fp-box"><p class="pv-fp-box-name"></p><p class="pv-fp-box-who"></p><p class="pv-fp-box-says"></p>'
        '<a class="pv-fp-box-go" href="countries/index.html" tabindex="-1">Open the country page</a></div></div>',
        "</div>",
        "\n".join(lists),
        '<p class="pv-mo-when">%s</p>' % "".join('<a %s href="%s">%s</a>' % (of_month(i, issues), esc(i.href), esc(i.month)) for i in months),
        "</div>",
        "</section>",
    ])


def piece_monitor_months(issues, names):
    """The numbers of a month, one dot for each of its items with the reading box,
    and the actors with most items, each a row that leads to the actor's page."""
    out = []
    for i in issues[:MONTHS_SHOWN]:
        rows = "".join('<li><a class="pv-mo-row" href="actors/%s.html"><span>%s</span><b>%d<span class="pv-fp-unseen"> %s</span></b></a></li>' % (
            esc(a), esc(names[a]), len(items), "item" if len(items) == 1 else "items")
            for a, items in [x for x in i.by_actor() if x[0] in names][:ACTORS_SHOWN])
        out.append("\n".join([
            '<div %s>' % of_month(i, issues, "pv-mo-month"),
            '<div class="pv-mo-items">',
            numbers([(len(i.items), "Items"), (i.n_countries, "Countries"), (i.n_actors, "Actors")]),
            month_dots(i),
            reading_box(i),
            "</div>",
            '<div class="pv-mo-actors"><h3>Actors of the Month</h3><ul>%s</ul></div>' % rows,
            "</div>"]))
    return '<div class="pv-mo-months pv-sec-monitor">\n%s\n</div>' % "\n".join(out)


def piece_monitor_regions(issues, photos):
    """The six regions as tiles, each with its standing photo. A tile leads to
    its region in the issue of the chosen month; under the mouse it comes forward
    and the first item of the region rises over the photo."""
    months, tiles = issues[:MONTHS_SHOWN], []
    for key, name, mark in REGIONS:
        row = photos.get(mark + ".jpg", "the region " + name)
        first, links, counts = [], [], []
        for i in months:
            items = dict(i.by_region())[key]
            says = esc(i.title_of(items[0])) if items else "No item this month"
            first.append('<p %s id="first-%s-%s">%s</p>' % (of_month(i, issues), mark, i.folder, says))
            links.append('<a %s href="%s" aria-describedby="first-%s-%s">%s</a>' % (
                of_month(i, issues, "pv-mo-go"), esc(i.link_to_region(key)), mark, i.folder, esc(name)))
            counts.append('<span %s>%d</span>' % (of_month(i, issues), len(items)))
        tiles.append("\n".join([
            '<div class="pv-mo-tile pv-reg-%s"><div class="pv-mo-face">' % mark,
            '<div class="pv-mo-pic">%s<div class="pv-mo-first">%s</div></div>' % (
                '<img src="photos/%s" alt="%s" loading="lazy" decoding="async">' % (esc(row["file"]), esc(row.get("shows", ""))) if row else "",
                "".join(first)),
            '<div class="pv-mo-words"><h3>%s</h3><p class="pv-mo-n">Items: %s</p>%s</div>' % (
                "".join(links), "".join(counts), '<p class="pv-fp-credit">%s</p>' % credit(row) if row else ""),
            "</div></div>"]))
    return "\n".join([
        '<section class="pv-mo-regions" id="the-six-regions">',
        '<h2>The Six Regions</h2>',
        '<div class="pv-mo-tiles">',
        "\n".join(tiles),
        "</div>",
        "</section>",
    ])


def cover_monitor_plain(folder, world, attrs=""):
    """The cover of an issue that has no numbers here, since its file of tags does
    not fit its text (make_pages.py says so in its report). It is an issue all the
    same, so it stands among the others, without the numbers and the countries."""
    header, _ = split_page(read(path("monitor", folder, "index.qmd")))
    month, href = field(header, "subtitle"), "monitor/%s/index.html" % folder
    upper = '<p class="pv-fp-card-title">%s</p>%s' % (esc(month), month_map(world, ()))
    lower = "<p>%s</p>" % wordmark(field(header, "description")) + go(href, "Read the Monitor")
    return cover("monitor", href, month, month_map(world, ()), upper, lower,
                 field(header, "issue") or folder.replace("-", "/"), attrs)


def piece_monitor_issues(issues, world):
    """Every issue as a cover, newest first, with the cards of Home's shelf, and a
    place for the next one. The covers stand in up to six columns. While there are
    three issues or fewer they keep to four of the six, and the page's opening
    paragraph stands beside them (monitor/monitor.css, "is-short")."""
    read_whole = {i.folder: i for i in issues}
    folders = sorted((name for name in os.listdir(path("monitor"))
                      if re.match(r"^\d{4}-\d+$", name) and os.path.exists(path("monitor", name, "index.qmd"))),
                     key=lambda name: [int(x) for x in name.split("-")], reverse=True)
    places = len(folders) + 1
    short = places <= 4
    columns = 4 if short else min(SHELF, places)

    def spread(at):
        return ' style="--k:%.3f"' % (float(at % columns) / (columns - 1))

    covers = [cover_monitor(read_whole[name], world, spread(at)) if name in read_whole else cover_monitor_plain(name, world, spread(at))
              for at, name in enumerate(folders)]
    return "\n".join([
        '<h2 id="issues">All Issues of the Monitor</h2>',
        '<div class="pv-fp-shelf pv-mo-wall%s" style="--n:%d">' % (" is-short" if short else "", columns),
        "\n".join(covers),
        '<div class="pv-mo-next"%s><p class="pv-fp-stand">Next issue</p></div>' % spread(len(folders)),
        "</div>",
    ])


# ---------------------------------------------------------------- the Library, Data and the Workspace

WORKS_FROM = 1990      # the first year of the Library's chart
WORKS_ROWS = 32        # the chart is never higher than so many dots
DOT_SIZES = (10, 20, 25, 50, 100, 200, 250, 500)   # what one dot can stand for, in works


def dots_of(works, size):
    """The dots of a year. A year that has any work has one dot at least."""
    return max(1, int(works / float(size) + .5)) if works else 0


def works_a_dot(most, across, rows):
    """How many works one dot is: the smallest size that keeps the largest year
    at so many rows of dots. So a chart keeps its height as the Library grows."""
    return next((s for s in DOT_SIZES if -(-dots_of(most, s) // across) <= rows), DOT_SIZES[-1])


def piece_figures():
    """The Library's line of figures, as scripts/split_library.py wrote it after
    the last sync: the first line of library/_figures.md."""
    text = read(path("library", "_figures.md"))
    m = re.search(r"^:::+\s*\{\.pv-figures\}\s*\n(.+)$", text, re.M)
    if not m:
        sys.exit("make_front: library/_figures.md holds no line of figures, so the build stops here.")
    return '<p class="pv-fp-figures">%s</p>' % esc(m.group(1).strip())


def piece_topics(library):
    """The topics of the Library as bars, the largest first. A bar is as long as
    its share of the largest topic. A work can carry more than one topic."""
    count = collections.Counter(t for e in library["entries"] for t in (e.get("topic") or []))
    tags = [(t["tag"], t["label"]) for t in library["taxonomy"]["topic"]["tags"]]
    tags = sorted((t for t in tags if count[t[0]]), key=lambda t: -count[t[0]])
    most = count[tags[0][0]]
    return '<ul class="pv-fp-bars">%s</ul>' % "".join(
        '<li><a href="library/index.html?topic=%s"><span class="is-name">%s</span>'
        '<span class="is-bar" aria-hidden="true"><i style="width:%.1f%%"></i></span>'
        '<span class="is-n">%s</span><span class="is-go" aria-hidden="true">→</span></a></li>' % (
            esc(tag.split(":", 1)[1]), esc(label), 100.0 * count[tag] / most, nice(count[tag]))
        for tag, label in tags)


def dot_chart(mark, columns, says, under):
    """A chart of dots, one column for each year. "columns" holds for each year
    the dots of its column from the foot up, as (colour, how many), the words of
    its label and where it leads. The dots are one drawing; over each column
    lies a link that holds the words."""
    n, high = len(columns), max(sum(k for _, k in c["dots"]) for c in columns)
    paths = collections.OrderedDict()
    for i, c in enumerate(columns):
        up = 0
        for colour, k in c["dots"]:
            if k:
                paths.setdefault(colour, []).append(
                    "M%d %dh0" % (i * 10 + 5, (high - up) * 10 - 5) + "m0 -10h0" * (k - 1))
                up += k
    drawing = "".join('<path%s d="%s"/>' % (' class="pv-reg-%s"' % colour if colour else "", "".join(d)) for colour, d in paths.items())
    links = "".join(
        '<li style="left:%.3f%%;width:%.3f%%;--k:%.3f"><a href="%s"%s><span class="pv-fp-tip">%s</span></a></li>' % (
            100.0 * i / n, 100.0 / n, float(i) / (n - 1), esc(c["href"]), ' tabindex="-1"' if i else "", esc(c["label"]))
        for i, c in enumerate(columns))
    years = [c["year"] for c in columns]
    named = [i for i, y in enumerate(years) if i in (0, n - 1) or (y % 10 == 0 and 3 < i < n - 4)]
    axis = "".join('<span%s style="left:%.3f%%">%d</span>' % (
        ' class="is-first"' if i == 0 else ' class="is-last"' if i == n - 1 else "", 100.0 * (i + .5) / n, years[i]) for i in named)
    return "\n".join([
        '<div class="pv-fp-chart %s">' % mark,
        '<div class="pv-fp-plot"><svg viewBox="0 0 %d %d" role="img" aria-label="%s">%s</svg>' % (n * 10, high * 10, esc(says), drawing),
        '<ul class="pv-fp-cols">%s</ul></div>' % links,
        '<p class="pv-fp-axis" aria-hidden="true">%s</p>' % axis,
        '<p class="pv-fp-under">%s</p>' % esc(under),
        "</div>",
    ])


def piece_works(library):
    """The works of the Library by the year they came out. How many works one dot
    is follows the largest year (works_a_dot)."""
    entries = library["entries"]
    count = collections.Counter(e.get("year") for e in entries)
    last = max(y for y in count if y and y <= int((library["meta"].get("updated") or "9999")[:4]))
    years = list(range(WORKS_FROM, last + 1))
    shown = sum(count[y] for y in years)
    before = sum(k for y, k in count.items() if y and y < WORKS_FROM)
    later = sum(k for y, k in count.items() if y and y > last)
    if shown + before + later + count[None] != len(entries):
        sys.exit("make_front: the works of the years do not add up to the Library, so the build stops here.")
    note("the Library: %s works, of them %s from %d to %d, %d before, %d dated later, %d without a year." % (
        nice(len(entries)), nice(shown), WORKS_FROM, last, before, later, count[None]))
    size = works_a_dot(max(count[y] for y in years), 1, WORKS_ROWS)
    columns = [{"year": y, "dots": [("", dots_of(count[y], size))],
                "label": "%d · %s %s" % (y, nice(count[y]), "work" if count[y] == 1 else "works"),
                "href": "library/index.html?from=%d&to=%d" % (y, y)} for y in years]
    title = "Works per Year, %d to %d" % (WORKS_FROM, last)
    return '<h3 class="pv-fp-inhead">%s</h3>\n' % title + dot_chart(
        "is-works", columns, "Dot chart of the Library's works per year from %d to %d. The largest year is %d, with %s works." % (
            WORKS_FROM, last, max(years, key=lambda y: count[y]), nice(max(count[y] for y in years))),
        "One dot is %d works." % size)


def piece_power(power):
    """The countries where populists govern, year by year, by the rule of the
    map: one dot is one country, in the colour of its region."""
    columns = []
    for y in power.years:
        lit = collections.Counter(power.places[i][2] for i in power.lit(y))
        total = sum(lit.values())
        columns.append({"year": y, "dots": [(m, lit[key]) for key, _, m in REGIONS],
                        "label": "%d · %d %s" % (y, total, "country" if total == 1 else "countries"),
                        "href": "data/in-power.html?year=%d" % y})
    return dot_chart("is-power", columns, "Dot chart of the countries where populists govern, year by year from %d to %d, in the colours of their regions." % (
        power.first, power.last),
        "One dot is one country where populists govern. Years a dataset does not cover are marked on the page.")


def piece_screens(words):
    """Three real screens of the Workspace, the pictures of its guide. Two say
    what they are in the words the Workspace itself has for the room."""
    script = read(path("workspace", "workspace.js"))

    def room(key):
        m = re.search(r"^\s*%s: \[\"([^\"]+)\", \"([^\"]+)\"\]" % key, script, re.M)
        return "%s. %s." % m.groups() if m else ""

    screens = [
        ("is-project", "step-3-project.webp", 1800, 2831, "The Workspace: a project with its question, its saved works and its Monitor items", room("projects")),
        ("is-note", "step-2-note.webp", 1671, 894, "The Workspace: a note being written on a saved work", words["note"]),
        ("is-draft", "flow-still.webp", 1120, 700, "The Workspace: a draft that cites saved works, with a chart", room("write")),
    ]
    out = []
    for mark, file, w, h, shows, says in screens:
        if not os.path.exists(path("workspace", "guide", file)):
            note("NOTE: the picture workspace/guide/%s is not there. The page goes without it." % file)
            continue
        out.append('<a class="pv-fp-screen %s" href="workspace/guide.html"><img src="workspace/guide/%s" width="%d" height="%d" alt="%s" loading="lazy" decoding="async">%s</a>' % (
            mark, file, w, h, esc(shows), '<span class="pv-fp-says">%s</span>' % esc(says) if says else ""))
    return '<div class="pv-fp-screens">%s</div>' % "\n".join(out)


def main():
    country, _, _ = pages.taxonomy_names()
    iso_of = {r["tag"]: r["iso3"] for r in pages.rows(path("data", "countries.csv"))}
    issues = [Issue(i["folder"], i["number"], i["items"], iso_of, country) for i in pages.published_issues()]
    issues.sort(key=lambda i: [int(x) for x in i.number.split("/")], reverse=True)
    if not issues:
        sys.exit("make_front: no issue of the Monitor could be read, so the build stops here.")
    power = InPower()
    needed = set(power.countries) | set(power.now) | {c for i in issues for c in i.countries}
    world = World(power.places, needed)
    photos = Photos()
    words = home_words()
    library = load(path("library", "library-list.json"))
    closed = is_closed(path("interviews"))

    write("world.html", world.drawing())
    write("map.html", piece_map(world, power))
    write("line.html", piece_line(library["entries"]))
    write("shelf.html", piece_shelf(issues, world, photos, words, closed))
    write("talks.html", piece_talks(photos, words))
    write("commentary.html", piece_commentary(words))
    comments = commentary_issues()
    write("commentary-top.html", commentary_top(comments))
    write("commentary-numbers.html", commentary_numbers(comments))
    write("commentary-issue.html", commentary_issue(comments))
    write("commentary-earlier.html", commentary_earlier(comments))
    write("commentary-next.html", commentary_next(comments))
    write("monitor.html", piece_monitor(issues[0], world, photos))
    names = {a["id"]: a["name"] for a in pages.rows(path("monitor", "actors.csv"))}
    write("monitor-top.html", piece_monitor_top(issues, world, photos))
    write("monitor-world.html", piece_monitor_world(issues, world, country))
    write("monitor-months.html", piece_monitor_months(issues, names))
    write("monitor-regions.html", piece_monitor_regions(issues, photos))
    write("monitor-issues.html", piece_monitor_issues(issues, world))
    write("figures.html", piece_figures())
    write("topics.html", piece_topics(library))
    write("works.html", piece_works(library))
    write("power.html", piece_power(power))
    write("screens.html", piece_screens(words))

    note("%d dots on the map, %d years, %d countries in power in %d and %d now." % (
        sum(len(d) for d in world.dots.values()), len(power.years), len(power.lit(power.last)), power.last, len(power.lit_now())))
    for i in issues:
        note("issue %s: %d items, %d countries, %d actors; by region %s." % (
            i.number, len(i.items), i.n_countries, i.n_actors, ", ".join("%s %d" % (REGION_NAME[k], len(v)) for k, v in i.by_region())))
    for i in comments:
        note("Commentary %s: %d pieces, %s pages%s." % (i["number"], len(i["pieces"]), i["pdf-pages"],
                                                       ". In preparation: only this computer shows it" if i["draft"] else ""))


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        sys.exit("make_front: the front pages could not be written (%s), so the build stops here." % e)
