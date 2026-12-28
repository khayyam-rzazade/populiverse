#!/usr/bin/env python3
# PopuliVerse: writes the first view of the pages that a script draws.
#
#   python3 scripts/make_first.py
#
# Quarto runs it by itself before every render, after make_pages.py (the line
# "pre-render" in _quarto.yml), so nobody has to run it by hand. It uses
# Python's standard library only.
#
# Why it is here. Seven kinds of page are drawn by a script in the browser, from
# the site's data files: the five lists (Actors, Countries and Events in Monitor,
# "Who Counts as Populist?", "Populists in Power") and the page of each actor and
# of each country. Until 27 December 2026 such a page arrived with one line,
# "Loading…", or with nothing, and everything under it jumped down when the
# script had read its files. Now the first view stands in the built page: the
# numbers, the search, the filters, the tabs, the legend and the room of what
# follows; and on an actor's or a country's page the whole upper part. A moment
# later the script puts its own in that place, which looks the same.
#
# What it writes: one piece for each page into the folder _front/, which front.lua
# puts into the page (the line {{< front first-... >}}). The pages' own scripts
# read the same files: data/monitor.json (written by make_pages.py just before),
# data/who-counts.json and data/in-power.json.
#
# The words, marks and classes are those the scripts write: data/events.js,
# data/monitor-pages.js, data/who-counts.js and data/in-power.js. If one of them
# changes what stands at the top of its page, change it here too. The test
# scripts/test_first_view.js says so when a word here stands in no script. If it
# is forgotten nothing breaks: the page opens with the old words for a moment.
#
# The marks this file writes, for the scripts and for edition.scss ("the first
# view, which stands in the built page"):
#   data-first    a part the script takes out when it draws its own
#   pv-first-js   a part that needs scripts: not shown to a reader without them
#   pv-first-off  a part a reader can only press: unseen, its room kept
#   inert         a part that shows something and cannot answer yet: a press does
#                 nothing, the keyboard and a screen reader pass it by
# Only the search box can be used at once: what is typed there is kept.

import datetime
import decimal
import html
import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "_front")
MARK = "<!-- Written by scripts/make_first.py at every build. Do not edit: changes are lost. -->"
SITE = "https://populiverse.com/"

MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]
# The 14 event types of the Monitor in their six families, and "Other"
FAMILY = {
    "Election": "Votes", "Referendum": "Votes", "Campaign": "Votes", "Office": "Office and Party", "Party": "Office and Party",
    "Law": "Rules", "Measure": "Rules", "Court": "Justice", "Police and Prosecutors": "Justice",
    "Diplomacy": "Abroad", "Agreement": "Abroad", "Sanctions and Trade": "Abroad", "Armed Forces": "Abroad", "Protest": "Street",
}
FAMILIES = [("Votes", "#111111"), ("Office and Party", "#B08D57"), ("Rules", "#6E8790"), ("Justice", "#8A5A2B"),
            ("Abroad", "#27485A"), ("Street", "#C9B48A"), ("Other", "#BDBBB4")]
POWER = {"leads": ("Leads the government", "is-p3"), "partner": ("Partner in government", "is-p2"),
         "supports": ("Supports from outside", "is-p1")}
POPU = {"Populist": "is-p3", "Borderline": "is-p2", "Not populist": "is-no"}
# The four bands of the Global Populism Database for a term's average
GPD = [("Not populist", "is-no", "an average below 0.5"), ("Somewhat populist", "is-p1", "an average from 0.5 to 0.99"),
       ("Populist", "is-p2", "an average from 1.0 to 1.49"), ("Very populist", "is-p3", "an average of 1.5 or more")]
STEP = 20       # the cards of a list, 20 at a time
PERIOD = 12     # the lists of actors and countries open on the last 12 months
PHONE = 342     # how wide the dots of one actor stand on a phone of 390 pixels
GET_THIS = "Get This in R, Python or Stata"

# The outline of the globe, as D3 draws it for a map 1200 by 600 pixels wide
# (geoNaturalEarth1, fitted into the box 4 pixels from its edge)
GLOBE = ("M286.693,4L600,4L913.307,4L939.828,6.69L960.262,11.564L976.855,17.852L991.088,25.051L1015.867,41.044"
         "L1038.338,58.287L1059.431,76.409L1079.054,95.301L1096.904,114.868L1112.757,134.966L1126.524,155.421"
         "L1138.222,176.071L1147.922,196.794L1155.714,217.511L1161.682,238.188L1165.895,258.821L1168.402,279.419"
         "L1169.235,300L1168.402,320.581L1165.895,341.179L1161.682,361.812L1155.714,382.489L1147.922,403.206"
         "L1138.222,423.929L1126.524,444.579L1112.757,465.034L1096.904,485.132L1079.054,504.699L1059.431,523.591"
         "L1038.338,541.713L1015.867,558.956L991.088,574.949L976.855,582.148L960.262,588.436L939.828,593.31"
         "L913.307,596L600,596L286.693,596L260.172,593.31L239.738,588.436L223.145,582.148L208.912,574.949"
         "L184.133,558.956L161.662,541.713L140.569,523.591L120.946,504.699L103.096,485.132L87.243,465.034"
         "L73.476,444.579L61.778,423.929L52.078,403.206L44.286,382.489L38.318,361.812L34.105,341.179L31.598,320.581"
         "L30.765,300L31.598,279.419L34.105,258.821L38.318,238.188L44.286,217.511L52.078,196.794L61.778,176.071"
         "L73.476,155.421L87.243,134.966L103.096,114.868L120.946,95.301L140.569,76.409L161.662,58.287L184.133,41.044"
         "L208.912,25.051L223.145,17.852L239.738,11.564L260.172,6.69L286.693,4Z")


# ---------------------------------------------------------------- small helpers

def load(name):
    with open(os.path.join(ROOT, "data", name), encoding="utf-8") as f:
        return json.load(f)


def esc(s):
    return html.escape(str(s), quote=True)


def half_up(x):
    """A number rounded as a browser's script rounds it."""
    return int(math.floor(x + 0.5))


def fixed2(x):
    """A number with two decimals, as the pages' script writes it (PV.num in
    data/pv-data.js: toFixed(2)), which rounds a half up: 0.625 is 0.63. Python's
    own "%.2f" rounds that half to the even figure and wrote 0.62, so the built
    page showed another number than the script a moment later (found by Fable's
    check of the speed round 2, 27 December 2026)."""
    return str(decimal.Decimal(x).quantize(decimal.Decimal("0.01"), rounding=decimal.ROUND_HALF_UP))


def plural(n, one, many):
    return "%d %s" % (n, one if n == 1 else many)


def thousands(n):
    return "{:,}".format(n)


def month(d):
    return "%s %s" % (MONTHS[int(d[5:7]) - 1], d[:4])


def day_number(d):
    """The day as a number. A date that is only a month counts as its 15th."""
    return datetime.date(int(d[:4]), int(d[5:7]), int(d[8:10]) if len(d) > 7 else 15).toordinal()


def family(kind):
    return FAMILY.get(kind, "Other")


def write(name, text):
    """Writes a piece, only when it has changed: a preview watches these files."""
    os.makedirs(OUT, exist_ok=True)
    full = os.path.join(OUT, name)
    text = MARK + "\n" + text.strip() + "\n"
    if os.path.exists(full):
        with open(full, encoding="utf-8") as f:
            if f.read() == text:
                return full
    with open(full, "w", encoding="utf-8") as f:
        f.write(text)
    return full


# ---------------------------------------------------------------- the Monitor's data, as the scripts read it

class Monitor:
    def __init__(self, data):
        self.issue = data["issue"]
        self.places = data["places"]
        self.actors = data["actors"]
        self.items = sorted(data["items"], key=lambda it: (it["date"], it["n"]))
        months = sorted({it["date"][:7] for it in self.items})
        self.months = []
        if months:
            y, m = int(months[0][:4]), int(months[0][5:7])
            while True:
                self.months.append("%d-%02d" % (y, m))
                if self.months[-1] >= months[-1]:
                    break
                y, m = (y + 1, 1) if m == 12 else (y, m + 1)

    def of_actor(self, a):
        return [it for it in self.items if a["id"] in it["actors"]]

    def of_country(self, iso):
        return [it for it in self.items if iso in it["iso"]]

    def recent(self):
        """The items of the last 12 months, counted back from the month of the latest issue."""
        return [it for it in self.items if it["date"][:7] >= self.months[-PERIOD]] if len(self.months) > PERIOD else self.items

    def span(self):
        if not self.months:
            return ""
        return month(self.months[0]) + (" to " + month(self.months[-1]) if len(self.months) > 1 else "")


# ---------------------------------------------------------------- the parts the lists share

def start(host, words):
    """The host of a page's script, open. The line before it tells the style
    sheet that scripts are on, and that the address asks for something: then
    the first view, which is that of the plain page, is not shown."""
    return ['<script>(function (h) { h.add("pv-js"); if (location.search.length > 1) h.add("pv-asked"); })(document.documentElement.classList);</script>',
            '<div %s aria-busy="true" data-wait="%s">' % (host, esc(words))]


def numbers(rows, wrapped=True):
    inner = '<div class="pv-wc-stats"%s>%s</div>' % ("" if wrapped else ' data-first="" inert=""', "".join(
        '<button type="button" class="pv-wc-stat"><span class="pv-wc-stat-n">%s</span><span class="pv-wc-stat-l">%s</span></button>' % (esc(n), esc(words))
        for n, words in rows))
    return '<div data-first="" inert="">%s</div>' % inner if wrapped else inner


def search(key, words):
    return ('<div class="pv-wc-search" data-first=""><label for="%s-q" class="pv-wc-label">Search</label>'
            '<input type="search" id="%s-q" autocomplete="off" value="" placeholder="%s"></div>' % (key, key, esc(words)))


def field(key, name, words, value, more=""):
    return ('<div class="pv-wc-field%s"><label for="%s" class="pv-wc-label">%s</label><select id="%s"><option value="%s">%s</option></select></div>'
            % (more, key, esc(name), key, esc(value), esc(words)))


def filters(key, rows):
    return '<div class="pv-wc-filters" data-first="" inert="">%s</div>' % "".join(
        field("%s-%s" % (key, k), name, words, value) for k, name, words, value in rows)


def tabs(rows):
    return '<div class="pv-wc-tabs" role="tablist">%s</div>' % "".join(
        '<button type="button" role="tab" class="pv-wc-tab%s" data-view="%s" aria-selected="%s">%s</button>'
        % (" is-on" if i == 0 else "", view, "false" if i else "true", esc(words)) for i, (view, words) in enumerate(rows))


def count_line(words):
    return '<p class="pv-wc-count">%s</p>' % esc(words)


def keep_room(words):
    """"Save" and "Note" as keep.js draws them, unseen: they hold the room of the
    buttons until keep.js puts its own there, as in the Library's rows."""
    return '<span class="pv-keep" data-keep-static="" aria-hidden="true">%s</span>' % '<span class="pv-keep-dot">\u00b7</span>'.join(
        '<button type="button" class="pv-keep-b">%s</button>' % w for w in words)


def tools(words, keep=(), more="", tag="div", alone=True):
    """The row of tools: only things to press, so it is unseen, and holds its
    room. alone: it stands by itself, not inside a part the script takes out."""
    return '<%s class="pv-wc-tools%s pv-first-off"%s aria-hidden="true">%s%s</%s>' % (
        tag, more, ' data-first=""' if alone else "", "".join(
            '<button type="button" class="pv-lib-link">%s</button>' % esc(w) for w in words), keep_room(keep) if keep else "", tag)


def legend(swatch):
    return '<p class="pv-ma-legend" data-first=""><span class="pv-ma-label">Kinds of news</span>%s</p>' % "".join(
        '<span class="pv-key"><span class="%s" style="background:%s"></span>%s</span>' % (swatch, colour, esc(name)) for name, colour in FAMILIES)


def room(words="", kind=""):
    """Where the script draws what follows: the page's own line, and room, so that
    the text under it is never in the window before the script has drawn."""
    return '<div class="pv-wc-view pv-first-room%s" data-first="">%s</div>' % (kind, '<p class="pv-lib-loading">%s</p>' % esc(words) if words else "")


def globe(says):
    return ('<div class="pv-ip-map pv-first-map" data-first=""><svg viewBox="0 0 1200 600" class="pv-ip-svg" role="img" aria-label="%s">'
            '<path d="%s" class="pv-ip-sphere"></path></svg><p class="pv-lib-loading">Loading the map…</p></div>' % (esc(says), GLOBE))


KEEP = ("Save", "Note")
SEND = KEEP + ("Send to Write",)


# ---------------------------------------------------------------- the five lists

def events(mon):
    full = sum(1 for it in mon.items if it["k"] == "full")
    here = sum(1 for it in mon.items if it["issue"] == mon.issue)
    n = len(mon.items)
    return "\n".join(start('id="ev-app" class="pv-wc pv-ev" data-monitor="monitor.json"', "Loading the items…") + [
        numbers([(n, "item" if n == 1 else "items"), (full, "full items"),
                 (sum(1 for it in mon.items if it["k"] == "entry"), "one-line entries"), (here, "in issue " + mon.issue)]),
        '<p class="pv-ev-stamp" data-first="">%s</p>' % esc("PopuliVerse Monitor, issues to %s. %s." % (mon.issue, mon.span())),
        search("ev", "An actor, a country, a type or a heading"),
        filters("ev", [("period", "Period", "All time", ""), ("fam", "Kind of news", "Any", ""), ("type", "Type", "Any", ""),
                       ("region", "Region", "All regions", ""), ("country", "Country", "All countries", ""), ("actor", "Actor", "All actors", ""),
                       ("issue", "Issue", "All issues", ""), ("kind", "Full items or entries", "Both", ""), ("sort", "Order", "Newest first", "new")]),
        '<div class="pv-wc-head" data-first="" inert="">%s%s%s</div>' % (
            tabs([("time", "Over time"), ("kinds", "Kinds and types"), ("table", "Table")]), count_line(plural(n, "item", "items")),
            tools(["Download what you see (CSV)", "The whole dataset (CSV)", "Picture (PNG)", "Picture (SVG)",
                   "Copy the link to this view", "Copy the citation", GET_THIS], SEND, alone=False)),
        legend("pv-key-sw"),
        room("Loading the items…", " is-chart"),
        "<noscript>",
        '<div class="pv-lib-message">',
        '<p>This page needs JavaScript for its filters and charts. The whole dataset is also <a href="events.csv">one file</a>, and every item stands in its <a href="../monitor/index.qmd">issue</a>.</p>',
        "</div>", "</noscript>", "</div>"])


def shown(n, one, many):
    return plural(n, one, many) + (", showing the first %d" % STEP if n > STEP else "")


def actors(mon):
    kinds = [a["kind"] for a in mon.actors]
    recent = len(mon.recent())
    return "\n".join(start('id="ma-app" class="pv-wc pv-ma" data-kind="actors" data-monitor="../data/monitor.json"', "Loading…") + [
        numbers([(len(kinds), "actors"), (kinds.count("party"), "parties"), (kinds.count("leader"), "leaders"),
                 (sum(1 for a in mon.actors if a["power"]), "in power, as of " + mon.issue), (recent, "Monitor item" if recent == 1 else "Monitor items")]),
        search("ma", "An actor or a country"),
        filters("ma", [("period", "Period", "Last 12 months", "12"), ("kind", "Parties or leaders", "Both", ""), ("region", "Region", "All regions", ""),
                       ("country", "Country", "All countries", ""), ("power", "Power", "All", ""), ("src", "On the list by", "Any source", ""),
                       ("fam", "Kind of news", "Any", ""), ("sort", "Order", "Most reported first", "items")]),
        '<div class="pv-wc-head" data-first="" inert="">%s%s%s</div>' % (
            tabs([("cards", "Cards"), ("table", "Table"), ("timeline", "Timeline")]), count_line(shown(len(kinds), "actor", "actors")),
            tools(["Download the list (CSV)", "Their items (CSV)", "Copy the link to this view", GET_THIS], KEEP, alone=False)),
        legend("pv-ma-dotkey"),
        room("Loading…"), "</div>"])


def countries(mon):
    here = {a["iso"] for a in mon.actors}
    power = {a["iso"] for a in mon.actors if a["power"]}
    n, recent = len(mon.places), len(mon.recent())
    key = [("#C5D0D3", "1 item"), ("#8FA3A9", "2 or 3"), ("#4A5F66", "4 to 9"), ("#1D2B30", "10 or more"),
           ("#F1EFEA", "no item yet"), ("#FFFFFF", "not in the Monitor yet")]
    return "\n".join(start('id="ma-app" class="pv-wc pv-ma" data-kind="countries" data-monitor="../data/monitor.json" data-map="../data/world.json"', "Loading…") + [
        numbers([(n, "countries"), (sum(1 for iso in mon.places if iso in here), "with an actor on the list"),
                 (sum(1 for iso in mon.places if iso in power), "with one in power, as of " + mon.issue), (recent, "Monitor item" if recent == 1 else "Monitor items")]),
        '<div class="pv-ma-maphead" data-first="" inert=""><div class="pv-ma-modes"><button type="button" data-mode="items" class="is-on">Monitor items</button>'
        '<button type="button" data-mode="power">Actors in power</button></div><p class="pv-ma-legend">%s</p></div>' % "".join(
            '<span class="pv-key"><span class="pv-key-sw" style="background:%s"></span>%s</span>' % k for k in key),
        globe("World map of the countries in PopuliVerse Monitor, by the number of items"),
        tools(["Map as a picture (PNG)", "Map (SVG)", "Download the list (CSV)", "Their items (CSV)", "Copy the link to this view", GET_THIS], SEND),
        search("ma", "A country or an actor"),
        filters("ma", [("period", "Period", "Last 12 months", "12"), ("region", "Region", "All regions", ""), ("power", "Actors", "All countries", ""),
                       ("fam", "Kind of news", "Any", ""), ("sort", "Order", "Most reported first", "items")]),
        '<div class="pv-wc-head" data-first="">%s</div>' % count_line(shown(n, "country", "countries")),
        legend("pv-ma-dotkey"),
        room("Loading…"), "</div>"])


def who_counts(data):
    rows = data["rows"]
    pop = sum(1 for r in rows if r.get("pop"))
    marks = [r.get("m") for r in rows]
    note = '<span class="pv-wc-legend-note">%s</span>'
    pills = " ".join('<span class="pv-pill %s">%s</span>' % p for p in (
        ("is-p3", "Populist"), ("is-p2", "Borderline"), ("is-no", "Not populist"), ("is-out", "No entry or not covered")))
    return "\n".join(start('id="wc-app" class="pv-wc" data-source="who-counts.json" data-monitor="monitor.json" data-links="library-links.json"', "Loading the datasets…") + [
        numbers([(thousands(len(rows)), "parties and leaders"), (thousands(pop), "classed populist by at least one dataset"),
                 (sum(1 for r in rows if r["k"] == "leader"), "leaders, from their speeches"),
                 (marks.count("agree"), "where the datasets agree"), (marks.count("differ"), "where they differ")], wrapped=False),
        search("wc", "A party, a leader or a country"),
        filters("wc", [("show", "Show", "Classed populist by at least one", "pop"), ("kind", "Parties or leaders", "Both", ""), ("region", "Region", "All regions", ""),
                       ("country", "Country", "All countries", ""), ("mark", "The datasets", "Agree, differ or one only", ""), ("ds", "Held by", "Any dataset", ""),
                       ("mon", "Monitor", "All", ""), ("sort", "Order", "Country, then name", "name")]),
        '<div class="pv-wc-head" data-first="" inert="">%s%s%s</div>' % (
            tabs([("table", "Table"), ("timeline", "Timeline"), ("compare", "Compare")]),
            count_line("%s%s, classed populist by at least one dataset" % (thousands(pop), " party or leader" if pop == 1 else " parties and leaders")),
            tools(["Download the list (CSV)", GET_THIS, "Sources and licences", "Copy the link to this view"], KEEP, alone=False)),
        '<div class="pv-wc-legend" data-first=""><p>%s%s%s%s</p></div>' % (
            pills, note % " Each column is one dataset in its own words. For the speeches, each small box is a term: ",
            "".join('<span class="pv-key"><span class="pv-chip %s"></span>%s</span>' % (cls, words.lower()) for words, cls, _ in reversed(GPD)),
            note % " V-Party gives a score from 0 to 1, shown in grey because it is not a verdict."),
        room("Loading the datasets…"),
        "<noscript>",
        '<div class="pv-lib-message">',
        '<p>This page needs JavaScript. The data are also in <a href="who-counts.json">one file</a>, with <a href="sources.txt">their sources and licences</a>.</p>',
        "</div>", "</noscript>", "</div>"])


def in_power(data, mon):
    # The last step of the slider, "Now": the year data/in-power.js names
    with open(os.path.join(ROOT, "data", "in-power.js"), encoding="utf-8") as f:
        now = int(re.search(r"var NOW = (\d+);", f.read()).group(1))
    keys = [(' style="background:#5E1A37"', "", "An actor on the Monitor's list leads the government"),
            (' style="background:#9C4E6E"', "", "An actor on the Monitor's list is a partner in government"),
            (' style="background:#D29BB1"', "", "An actor on the Monitor's list supports the government from outside"),
            ("", " is-bl3", "Striped: the actor is on the list as a borderline case"),
            ("", " is-hatch", "No actor on the Monitor's list in government")]
    return "\n".join(start('id="ip-app" class="pv-ip" data-source="in-power.json" data-monitor="monitor.json" data-map="world.json"', "Loading the map…") + [
        '<div class="pv-ip-controls" data-first="" inert=""><div class="pv-ip-fields">%s%s</div>' % (
            field("ip-lens", "Who decides", "Either dataset", "either", " pv-ip-lens"),
            field("ip-country", "Open a country", "Choose a country", "", " pv-ip-lens")),
        '<div class="pv-ip-time"><p class="pv-ip-year"><strong>Now</strong> <span>as reported by PopuliVerse Monitor %s</span></p>'
        '<div class="pv-ip-slide"><button type="button" class="pv-ip-step" aria-label="One year back">‹</button>'
        '<input type="range" id="ip-year" min="%d" max="%d" step="1" value="%d" aria-label="Year">'
        '<button type="button" class="pv-ip-step" aria-label="One year on">›</button>'
        '<button type="button" class="pv-ip-play" aria-label="Play the years">Play</button></div></div></div>' % (esc(mon.issue), data["from"], now, now),
        '<p class="pv-ip-note" data-first="">%s</p>' % esc(
            "Now shows only the actors on the Monitor's list, and whether they hold power as of its latest issue. An actor is on the list because "
            "a dataset or a study classed it at some time, so Now is not a new grading. A country without one is not a country without populists in power."),
        '<div class="pv-ip-legend" data-first="">%s</div>' % "".join(
            '<span class="pv-key"><span class="pv-key-sw%s"%s></span>%s</span>' % (cls, style, esc(words)) for style, cls, words in keys),
        globe("World map of populists in power, now"),
        tools(["Map as a picture (PNG)", "Map (SVG)", "Every country and year (CSV)", "Sources and licences", "Copy the link to this view", GET_THIS],
              SEND, " pv-ip-tools"),
        room(),
        "<noscript>",
        '<div class="pv-lib-message">',
        '<p>This page needs JavaScript. The data are also in <a href="in-power.json">one file</a>, with <a href="sources.txt">their sources and licences</a>.</p>',
        "</div>", "</noscript>", "</div>"])


# ---------------------------------------------------------------- one actor, one country

def label(words):
    return '<span class="pv-ma-label">%s</span>' % esc(words)


def pill(words, cls, title=""):
    return '<span class="pv-pill %s"%s>%s</span>' % (cls, ' title="%s"' % esc(title) if title else "", esc(words))


def power_pill(power, mon):
    if not power:
        return pill("Not in government", "is-out")
    return pill(POWER[power][0], POWER[power][1], "As of PopuliVerse Monitor " + mon.issue)


def datasets(a, wide):
    """What the datasets say, in short: each in its own words."""
    d, rows, leader = a.get("ds") or {}, [], a["kind"] == "leader"
    dim = '<span class="pv-ma-dim">%s</span>'
    if d.get("pl"):
        rows.append(label("The PopuList") + pill(d["pl"], POPU.get(d["pl"], "is-p1")) + (
            dim % ("for the party, as of 2026" if leader else "as of 2026") if wide else ""))
    if d.get("gd"):
        g = d["gd"]
        words, cls, long = GPD[g[3]]
        rows.append(label("Speeches") + pill(words, cls, long) + dim % esc("%s \u00b7 %s%s%s" % (
            fixed2(g[2]), g[0], " on" if len(g) > 4 and g[4] else " to %s" % g[1], ", the last term the Global Populism Database graded" if wide else "")))
    if d.get("vp"):
        v = d["vp"]
        rows.append(label("V-Party") + '<span class="pv-ma-meter" title="A score from 0 to 1, not a verdict"><span style="width:%d%%"></span></span>' % half_up(v[1] * 100)
                    + dim % esc("%s in %s%s" % (fixed2(v[1]), v[0], (", for the party" if leader else "") + ". A score, not a verdict" if wide else "")))
    if not rows:
        return '<div class="pv-ma-dsbox"><p class="pv-ma-dim">%s</p></div>' % (
            "The datasets hold no verdict to show." if a.get("data") else "Not in the four datasets. On the list by a study.")
    return '<div class="pv-ma-dsbox">%s</div>' % "".join('<div class="pv-ma-ds">%s</div>' % r for r in rows)


def dots(items, mon):
    """The items over time, one dot each. The script draws them for the exact width
    of their box; here each stands at its share of the width, so that the line is
    right on every screen. Dots of nearby days stand one over the other, as many
    as on a phone."""
    r, gap, letters = 6, 13, 12
    first = day_number(mon.months[0] + "-01")
    y, m = int(mon.months[-1][:4]), int(mon.months[-1][5:7])
    last = datetime.date(y + 1 if m == 12 else y, 1 if m == 12 else m + 1, 1).toordinal()

    def share(day):
        return (day - first) / (last - first)

    def at(f, more=0.0):
        """Where the script puts it: 8 pixels from each end of the line, and between them by the share."""
        return "%.3f%%" % (100 * f), 'transform="translate(%.2f 0)"' % (8 - 16 * f + more)
    placed, top = [], 0
    for it in items:
        f = share(day_number(it["date"]))
        x, level = 8 + (PHONE - 16) * f, 0
        while any(p[2] == level and abs(p[1] - x) < gap for p in placed):
            level += 1
        placed.append((f, x, level, it))
        top = max(top, level)
    line = max(32, top * gap + 8)
    height = line + 8 + letters + 4
    wide = (PHONE - 16) / len(mon.months)
    every = max(1, math.ceil(letters * 4.6 / wide))
    out = ['<line x1="0" x2="100%%" y1="%d" y2="%d" stroke="#D9D9D6"></line>' % (line, line)]
    for i, key in enumerate(mon.months):
        f = share(day_number(key + "-01"))
        if i:
            x, move = at(f)
            out.append('<line x1="%s" x2="%s" y1="1" y2="%d" stroke="#D9D9D6" %s></line>' % (x, x, line + 7, move))
        if i % every == 0:
            x, move = at(f, 2)
            out.append('<text x="%s" y="%d" font-size="%d" fill="#6B6B66" %s>%s</text>' % (
                x, height - 3, letters, move, MONTHS[int(key[5:7]) - 1][:3] + (" " + key[:4] if i == 0 or key[5:7] == "01" else "")))
    colour = dict(FAMILIES)
    for f, _, level, it in placed:
        x, move = at(f)
        out.append('<circle cx="%s" cy="%d" r="%d" fill="%s" stroke="#FCFCFB" %s></circle>' % (x, line - level * gap, r, colour[family(it["type"])], move))
    return '<div class="pv-ma-strip"><svg width="100%%" height="%d" style="height:%dpx" role="group" aria-label="%s">%s</svg></div>' % (
        height, height, esc("%s, %s" % (plural(len(items), "Monitor item", "Monitor items"), mon.span())), "".join(out))


def one(mon, a=None, iso=""):
    """The upper part of an actor's or a country's page, as "one" in data/monitor-pages.js draws it.
    Each heading carries the class "no-anchor": without it Quarto treats a heading
    of the built page as one of its own and its script hangs a link mark on it as
    the page opens. The mark takes room in the line, so a long name in a card
    went into a second line, and the card stood 25 to 32 pixels taller than the
    one the script draws a moment later, on most countries' pages on a small
    phone (found by Fable's check of the speed round 2, 27 December 2026)."""
    place = mon.places.get(iso) if iso else None
    name = a["name"] if a else place[0]
    items = mon.of_actor(a) if a else mon.of_country(iso)
    marks = [("kind", "actor" if a else "country"), ("ref", a["id"] if a else iso), ("title", name),
             ("url", SITE + ("actors/" + a["id"] if a else "countries/" + place[6]) + ".html"), ("tools", "")]
    if a:
        marks.append(("extra", ("Leader" if a["kind"] == "leader" else "Party") + (" \u00b7 " + a["c"] if a["c"] else "")))
    if not a or a["iso"]:
        marks.append(("country", a["iso"] if a else iso))
    out = ['<div class="pv-ma-one is-on" data-%s="%s" data-monitor="../data/monitor.json">' % (("actor", a["id"]) if a else ("country", iso)),
           # The line that tells the style sheet that scripts are on stands inside the
           # box, not before it. A browser may show the page at such a line, before it
           # reads on. Standing before the box, it let the page be shown without the
           # box for a moment: on a wide screen the title is then narrower (the two
           # columns come with the box, edition.scss), a long one took two lines, and
           # the lines under it jumped up when the box came (Fable's check of the
           # speed round 2, 27 December 2026).
           '<script>document.documentElement.classList.add("pv-js");</script>',
           # keep.js draws "Save" and "Note" here at once, and the script leaves this row where it is
           '<p class="pv-keep-row pv-first-js" %s>%s</p>' % (" ".join('data-keep-%s="%s"' % (k, esc(v)) for k, v in marks), keep_room(KEEP))]
    if a:
        out.append('<section data-first=""><h2 class="no-anchor">In the Datasets</h2>%s%s</section>' % (
            "<p>%s</p>" % pill("On the list as a borderline case", "is-out") if a["bl"] else "", datasets(a, True)))
    else:
        followed = [x for x in mon.actors if x["iso"] == iso]
        if followed:
            out.append('<section data-first=""><h2 class="no-anchor">Actors Followed Here</h2><div class="pv-ma-grid">%s</div></section>' % "".join(
                '<article class="pv-ma-card"><div class="pv-ma-row">%s%s</div><h3 class="no-anchor"><a href="../actors/%s.html">%s</a></h3>'
                '<p class="pv-ma-why">%s</p>%s</article>' % (
                    label("Leader" if x["kind"] == "leader" else "Party"), power_pill(x["power"], mon), x["id"], esc(x["name"]),
                    esc("On the Monitor's list by " + x["src"] + (", as a borderline case" if x["bl"] else "")), datasets(x, False)) for x in followed))
    if items:
        n = {}
        for it in items:
            n[family(it["type"])] = n.get(family(it["type"]), 0) + 1
        most = max(n.values())
        out.append('<section data-first=""><h2 class="no-anchor">Over Time</h2><p class="pv-ma-dim">%s in the Monitor, %s. Each dot is one item. '
                   'Point at it for its heading and click it to read the item.</p>%s<div class="pv-ma-kinds">%s</div></section>' % (
                       plural(len(items), "item", "items"), mon.span(), dots(items, mon), "".join(
                           '<div><span>%s</span><span class="pv-ma-kbar"><span style="width:%d%%;background:%s"></span></span><span class="pv-ma-dim">%d</span></div>'
                           % (esc(k), half_up(100 * n[k] / most), colour, n[k]) for k, colour in FAMILIES if n.get(k))))
    out.append(tools((["Download the %s (CSV)" % plural(len(items), "item", "items")] if items else [])
                     + ["Copy the citation", "Copy the link", "All actors" if a else "All countries"] + ([GET_THIS] if items else []), tag="p"))
    out.append("</div>")
    return "".join(out)      # no line between the parts, as the script leaves none


# ---------------------------------------------------------------- the work

def main():
    mon = Monitor(load("monitor.json"))
    written = {write("first-events.html", events(mon)), write("first-actors.html", actors(mon)),
               write("first-countries.html", countries(mon)), write("first-who-counts.html", who_counts(load("who-counts.json"))),
               write("first-in-power.html", in_power(load("in-power.json"), mon))}
    for a in mon.actors:
        written.add(write("first-actor-%s.html" % a["id"], one(mon, a=a)))
    for iso in mon.places:
        written.add(write("first-country-%s.html" % iso, one(mon, iso=iso)))
    # A piece of a page that is no longer written goes too
    for name in os.listdir(OUT):
        full = os.path.join(OUT, name)
        if name.startswith("first-") and full not in written:
            os.remove(full)
    print("make_first: the first view of %d pages written: 5 lists, %d actors, %d countries." % (len(written), len(mon.actors), len(mon.places)))


if __name__ == "__main__":
    sys.exit(main())
