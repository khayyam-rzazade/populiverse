#!/usr/bin/env python3
"""The small file of names that The Box Asks reads: library/names.json.

Written again before every build (scripts/make_pages.py runs it at its end),
from three files of the site, so that no list is kept by hand:

  library/taxonomy.yml   the name of each country and region of the Library
  library/actors.yml     for a country its other names ("names") and its short
                         forms written exactly so ("exact", such as US and USA);
                         for a region the wordings that name it. The global
                         region is left out: "worldwide" or "Global South" is
                         no place. The leaders and parties of this file are not
                         used.
  data/who-counts.json   each party of the datasets behind Who Counts as
                         Populist?: its short name, its name and its original
                         name, and its country

A name the datasets write as two or more, with " / ", " // " or " | " between
them ("Front National / Rassemblement National"), is that many names.
A party enters only with two names or more that can be told apart, kept by
these rules:
  - a short name of three characters or more (two letters, such as RN or PS,
    belong to many parties);
  - a name of one word only when it is the party's own word, the same as its
    short name or its original name (Fidesz, Chega). An English rendering of
    one word, such as Voice or Enough, is an everyday word, not a name;
  - a name that holds a colon is a note of the dataset ("Spanish:",
    "alliance: Yamina"), and a short name cut off with dots ("United
    Oppos...") is a part of one, not a name;
  - a short name that two parties share is no one's name here.
On the page a name is offered only where the Library has tagged most of the
works that hold it with the party's country (library/ask.js). So a longer name
that two parties share, such as Law and Justice (Poland and Croatia), goes to
the one whose country most of its works are about, or to neither.

Only Python's own parts are used, nothing to install.
"""

import csv
import json
import os
import re
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "library", "names.json")


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def note(msg):
    sys.stderr.write("make_names.py: %s\n" % msg)


def fold(s):
    s = unicodedata.normalize("NFD", str(s or "").lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", s.replace("\u0131", "i").replace("\u00df", "ss")
                  .replace("\u00f8", "o").replace("\u0142", "l")).strip()


def quoted(text):
    """The strings of a list written as ["a", "b"] in the YAML files."""
    return [m.group(1).replace('\\"', '"') for m in re.finditer(r'"((?:[^"\\]|\\.)*)"', text)]


# ---------------------------------------------------------------- places

def labels():
    text = read(os.path.join(ROOT, "library", "taxonomy.yml"))
    country = [(m.group(1), m.group(2)) for m in
               re.finditer(r'\{tag:\s*"(country:[^"]+)",\s*label:\s*"([^"]+)"', text)]
    region = [(m.group(1), m.group(2)) for m in
              re.finditer(r'tag:\s*"(region:[^"]+)"\s*\n\s*label:\s*"([^"]+)"', text)]
    return country, region


def block(text, name):
    """The lines of one top-level key of actors.yml, up to the next one."""
    m = re.search(r"^%s:\s*\n((?:[ \t]+.*\n|\s*\n|#.*\n)*)" % re.escape(name), text, re.M)
    return m.group(1) if m else ""


def entries(body, prefix):
    """'  "country:x": {...}' entries, each perhaps over several lines."""
    out, key, buf = {}, None, []
    for line in body.splitlines():
        m = re.match(r'\s*"(%s:[^"]+)"\s*:\s*(.*)$' % prefix, line)
        if m:
            if key:
                out[key] = " ".join(buf)
            key, buf = m.group(1), [m.group(2)]
        elif key and line.strip() and not line.strip().startswith("#"):
            buf.append(line.strip())
    if key:
        out[key] = " ".join(buf)
    return out


def listed(entry, field):
    m = re.search(r"\b%s:\s*\[([^\]]*)\]" % field, entry)
    return quoted(m.group(1)) if m else []


# English puts "the" before these names: the United States, the Netherlands.
def about(label):
    if re.search(r"\b(United|Republic|Kingdom|Islands|Emirates|States|Middle East|Holy See)\b", label) \
            or label in ("Netherlands", "Philippines", "Bahamas", "Gambia", "Maldives", "Comoros",
                         "Asia-Pacific"):
        return "the " + label
    return label


def places():
    text = read(os.path.join(ROOT, "library", "actors.yml"))
    countries = entries(block(text, "countries"), "country")
    regions = entries(block(text, "regions"), "region")
    country_labels, region_labels = labels()
    out = []
    for tag, label in country_labels:
        e = countries.get(tag, "")
        names = [label] + [n for n in listed(e, "names") if fold(n) != fold(label)]
        out.append({"tag": tag, "about": about(label), "names": names, "exact": listed(e, "exact")})
    for tag, label in region_labels:
        if tag == "region:global":
            continue
        e = regions.get(tag, "")
        names = [label] + [n for n in quoted(e) if fold(n) != fold(label)]
        out.append({"tag": tag, "about": about(label), "names": names, "exact": []})
    return out


# ---------------------------------------------------------------- parties

SEPARATOR = re.compile(r" / | // | \| ")


def split(name):
    """The names one entry of the datasets holds: two or more where they are
    written with " / ", " // " or " | " between them."""
    return [p.strip() for p in SEPARATOR.split(name) if p.strip()] if name else []


def countries_by_iso():
    with open(os.path.join(ROOT, "data", "countries.csv"), encoding="utf-8", newline="") as f:
        return {r["iso3"]: "country:" + r["tag"] for r in csv.DictReader(f)}


def parties():
    rows = json.loads(read(os.path.join(ROOT, "data", "who-counts.json"))).get("rows", [])
    iso = countries_by_iso()
    found = []
    for r in rows:
        if r.get("k") != "party" or r.get("c") not in iso:
            continue
        short = str(r.get("s") or "").strip()
        name = re.sub(r"\s+", " ", str(r.get("n") or "")).strip()
        orig = re.sub(r"\s+", " ", str(r.get("o") or "")).strip()
        if len(short) < 3 or "/" in short or len(short.split()) > 2 or not re.search(r"[^\W\d_]", short) \
                or ":" in short or short.endswith("...") or short.endswith("\u2026"):
            short = ""
        if ":" in orig:
            orig = ""
        if ":" in name:
            name = ""
        # a name written as two or more, "Front National / Rassemblement
        # National", "PDS / Die Linke", is that many names, each by the same rules
        names_said = split(name)
        origs = split(orig)
        own = ({fold(short)} | {fold(o) for o in origs}) - {""}
        names = []
        for n in names_said + origs:
            if not n or not re.search(r"[^\W\d_]", n):
                continue
            if len(n.split()) == 1 and fold(n) not in own:
                continue
            if fold(n) in [fold(x) for x in names] or (short and fold(n) == fold(short)):
                continue
            names.append(n)
        found.append({"c": iso[r["c"]], "short": short, "names": names})
    # a short name two parties share is no one's name here
    shorts = {}
    for p in found:
        if p["short"]:
            shorts[p["short"]] = shorts.get(p["short"], 0) + 1
    out = []
    for p in found:
        short = p["short"] if p["short"] and shorts[p["short"]] == 1 else ""
        names = p["names"]
        if (1 if short else 0) + len(names) < 2:
            continue
        entry = {"c": p["c"]}
        if short:
            entry["short"] = short
        entry["names"] = names
        out.append(entry)
    out.sort(key=lambda p: (p["c"], p.get("short", ""), p["names"]))
    return out


def main():
    data = {
        "about": "Written by scripts/make_names.py before every build, from library/taxonomy.yml, "
                 "library/actors.yml and data/who-counts.json. Do not edit: changes are lost.",
        "places": places(),
        "parties": parties(),
    }
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
    if not os.path.exists(OUT) or read(OUT) != text:
        with open(OUT, "w", encoding="utf-8") as f:
            f.write(text)
    # In a preview Quarto does not copy the file into the built site again.
    built = os.path.join(ROOT, "_site", "library", "names.json")
    if os.path.isdir(os.path.dirname(built)) and (not os.path.exists(built) or read(built) != text):
        with open(built, "w", encoding="utf-8") as f:
            f.write(text)
    note("%d places, %d parties." % (len(data["places"]), len(data["parties"])))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # the site is still built; the box then asks nothing about names
        note("library/names.json could not be written: %s" % e)
        sys.exit(0)
