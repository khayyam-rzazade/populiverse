#!/usr/bin/env python3
"""Opens every source link of the Monitor's issues and names those that do not
open. With the word "archive" it also keeps every page: a public copy at the
Internet Archive and a private copy on this computer.

Why: most sources are agency reports in another outlet's copy, and an outlet
may take its copy down when it likes: 12 links of issue 2026/3 were dead four
weeks after it came out. The rule for every new link is in the project note
claude/monitor-source-links-standing-rule.md.

How to run it, in Terminal:

    cd ~/populiverse && python3 scripts/check_links.py
        opens the links of all issues and prints those that need a look

    cd ~/populiverse && python3 scripts/check_links.py 2026-4
        the same for one issue (a draft counts too)

    cd ~/populiverse && python3 scripts/check_links.py 2026-4 archive
        also keeps the pages of that issue. Without a number: of all issues

What "archive" writes:
- monitor/<issue>/archived.json: for every source link the address of its copy
  at the Internet Archive, the day, and the page's headline. issue.lua reads it
  and puts "archived copy" behind the link on the issue's web page. The PDF and
  the text of the issue are never touched.
- drafts/source-pages/<issue>/: the page as it was sent (.html) and its text
  (.txt), for the editor's own proof. The folder drafts/ is never on GitHub.

A link that has its copy already is not saved again, so the script may be
stopped (Control and C) and started again at any time. The Internet Archive
takes about three pages a minute from a visitor without an account, so a whole
issue needs about half an hour. The Mac is kept awake while the script runs.

The script says openly who it is. Where a site does not let a script in, it
does not try another way: it asks the editor to open that page himself.

It needs nothing that a Mac does not have: Python and curl.
"""

import html
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html.parser import HTMLParser
from urllib.parse import unquote, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MONITOR = os.path.join(ROOT, "monitor")
PRIVATE = os.path.join(ROOT, "drafts", "source-pages")
# The address is changed only by the script's own test.
ARCHIVE = os.environ.get("PV_TEST_ARCHIVE", "https://web.archive.org")
WHO = "Mozilla/5.0 (compatible; PopuliVerse-link-check/1.0; +https://populiverse.com)"

# Three saves a minute for a visitor without an account.
PAUSE = float(os.environ.get("PV_TEST_PAUSE", "20"))
# When the Archive says "too many", wait this long (seconds), then try again.
WAITS = [float(x) for x in os.environ.get("PV_TEST_WAITS", "60,180,300").split(",")]

# Not sources: the site's own Library and the references to research.
NOT_SOURCES = re.compile(r"^https?://((www\.)?populiverse\.com|(dx\.)?doi\.org|hdl\.handle\.net)(/|$)")
# A source whose only link is its archived copy, because the page itself is gone.
ONLY_COPY = re.compile(r"^https?://web\.archive\.org/web/\d+")
LINK = re.compile(r"\]\((https?://[^)\s]+)\)")
# Headlines of pages that are no report: the page is gone, or a check stands at
# the door. Only short headlines are looked at, because a report's own headline
# can hold such words too.
GONE = re.compile(r"^\W*(error )?4(04|10)\b|\bpage (is )?(not found|unavailable|doesn.t exist)"
                  r"|^not found\b|\bno longer available\b", re.I)
DOOR = re.compile(r"^just a moment|^attention required|^access denied|^are you (a )?(human|robot)|captcha"
                  r"|^verify(ing)? you|^security check|^request rejected|^blocked$|unavailable in your", re.I)


# ------------------------------------------------------------ the issues

def find_issues(wanted):
    """The folders of the issues: [("2026-3", folder), ...]."""
    found = []
    for name in sorted(os.listdir(MONITOR)):
        m = re.match(r"^(\d{4}-\d+)(-draft)?$", name)
        folder = os.path.join(MONITOR, name)
        if m and os.path.isfile(os.path.join(folder, "index.qmd")):
            if wanted is None or m.group(1) == wanted:
                found.append((m.group(1), folder))
    return sorted(found, key=lambda x: [int(n) for n in x[0].split("-")])


def read_links(folder):
    """Every source link of an issue once, with the item it stands in."""
    with open(os.path.join(folder, "index.qmd"), encoding="utf-8") as f:
        text = f.read()
    parts = re.split(r"^---\s*$", text, maxsplit=2, flags=re.M)
    body = parts[2] if len(parts) == 3 else text
    links, seen, item = [], set(), ""
    for line in body.split("\n"):
        head = re.match(r"^#{2,5}\s+(.*?)\s*(\{.*\})?$", line)
        entry = re.match(r"^- \*\*(.+?)\*\*", line)
        if head:
            item = head.group(1)
        elif entry:
            item = entry.group(1).rstrip(".")
        for url in LINK.findall(line):
            if NOT_SOURCES.match(url) or url in seen:
                continue
            seen.add(url)
            links.append({"url": url, "item": item})
    return links


# ------------------------------------------------------------ opening a page

def curl(url, seconds):
    """Opens an address. Returns (answer's number, last address, the page)."""
    handle, path = tempfile.mkstemp(prefix="pv-link-")
    os.close(handle)
    try:
        run = subprocess.run(
            ["curl", "--silent", "--location", "--globoff", "--compressed", "--max-redirs", "10",
             "--cookie", "", "--connect-timeout", "20", "--max-time", str(seconds),
             "--user-agent", WHO, "--header", "Accept-Language: en",
             "--output", path, "--write-out", "%{http_code}\n%{url_effective}", "--url", url],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        lines = run.stdout.decode("utf-8", "replace").split("\n")
        code = int(lines[0]) if lines[0].isdigit() else 0
        last = lines[1].strip() if len(lines) > 1 else url
        with open(path, "rb") as f:
            page = f.read().decode("utf-8", "replace")
        # 6: there is no such site any more
        if run.returncode == 6:
            code = -6
        elif run.returncode != 0 and code == 200:
            code = 0
        return code, last, page
    finally:
        os.remove(path)


def headline(page):
    """The page's own headline."""
    for pattern in (r'<meta[^>]+property=["\']og:title["\'][^>]+content="([^"]*)"',
                    r'<meta[^>]+content="([^"]*)"[^>]+property=["\']og:title["\']',
                    r"<title[^>]*>(.*?)</title>"):
        m = re.search(pattern, page, re.S | re.I)
        if m and m.group(1).strip():
            return re.sub(r"\s+", " ", html.unescape(html.unescape(m.group(1)))).strip()
    return ""


def words(text):
    """The words of a headline, without signs: for comparing two of them."""
    return re.findall(r"[a-z0-9]+", text.lower().replace("\u2019", "").replace("'", ""))


def same_headline(a, b):
    """True when two headlines are the same but for the outlet's name at the end."""
    a, b = words(a), words(b)
    if not a or not b:
        return False
    short, long_ = (a, b) if len(a) <= len(b) else (b, a)
    return long_[:len(short)] == short or len(set(a) & set(b)) >= 0.8 * len(set(short))


def is_gone(title):
    return bool(GONE.search(title)) and len(words(title)) <= 10


def is_door(title):
    return bool(DOOR.search(title)) and len(words(title)) <= 10


def fits_address(title, url):
    """True when half of the longer words of the address stand in the headline:
    the only check there is when the script could not open the page itself."""
    name = [w for w in words(" ".join(steps(url)[-1:]).replace("-", " ")) if len(w) > 3 and not w.isdigit()]
    return bool(name) and sum(w in words(title) for w in name) >= 0.5 * len(name)


def steps(url):
    return [s for s in unquote(urlsplit(url).path).split("/") if s and s != "index.html"]


def judge(url, code, last, page):
    """Says in one word how a link stands, and why.
    open: fine. dead: gone. look: the editor or a Monitor chat must look."""
    title = headline(page)
    if code in (404, 410):
        return "dead", "the page is gone (answer %d)" % code
    if code == -6:
        return "dead", "the site itself is gone"
    if code == 451:
        return "dead", "closed to readers in some countries (answer 451)"
    if code == 0:
        return "look", "no answer in time"
    if code != 200:
        return "look", "the site does not let a script in (answer %d)" % code
    if is_door(title):
        return "look", 'the site shows a check at the door ("%s")' % title[:60]
    old, new = steps(url), steps(last)
    front = not new or (len(new[-1]) < 25 and new[-1].count("-") < 3)
    if len(old) >= 2 and len(new) < len(old) and old[:len(new)] == new and front:
        return "dead", "the address leads to a front page now"
    if is_gone(title):
        return "dead", 'the page says "%s"' % title[:60]
    if old and new and old[-1] != new[-1] and not any(s in new for s in old if len(s) > 12):
        return "look", "the address leads to another one now: " + last
    return "open", ""


_doors = {}
_doors_lock = threading.Lock()


def open_link(link):
    """Opens one link and writes down how it stands. One page at a time of one site."""
    host = urlsplit(link["url"]).netloc
    with _doors_lock:
        door = _doors.setdefault(host, threading.Lock())
    with door:
        code, last, page = curl(link["url"], 60)
        if code in (0, 500, 502, 503, 504):
            time.sleep(2)
            code, last, page = curl(link["url"], 60)
    link["state"], link["why"] = judge(link["url"], code, last, page)
    good = code == 200 and not is_door(headline(page))
    link["page"] = page if good else ""
    link["headline"] = headline(page) if good else ""
    return link


# ------------------------------------------------------------ the kept copies

ABOUT = ("Written by scripts/check_links.py. For every source link of the issue: its copy at the "
         "Internet Archive, the day it was saved, and the page's headline on that day. "
         "_templates/issue.lua reads it for \"archived copy\" on the web page.")


def read_archived(folder):
    try:
        with open(os.path.join(folder, "archived.json"), encoding="utf-8") as f:
            rows = json.load(f)["links"]
        return {r["source"]: r for r in rows}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def write_archived(folder, rows):
    path = os.path.join(folder, "archived.json")
    with open(path + ".new", "w", encoding="utf-8") as f:
        json.dump({"about": ABOUT, "links": list(rows.values())}, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(path + ".new", path)


def save_public(link):
    """Asks the Internet Archive to save a page and compares the copy with the page.
    Returns (address, headline, "") or ("", "", why not)."""
    for turn in range(len(WAITS) + 1):
        code, last, page = curl(ARCHIVE + "/save/" + link["url"], 240)
        m = re.match(re.escape(ARCHIVE) + r"/web/(\d{14})(?:[a-z]{2}_)?/(.+)$", last)
        if code == 200 and m:
            title = headline(page)
            if is_door(title) or is_gone(title):
                return "", "", 'the Archive got no report, only "%s"' % title[:60]
            if link["headline"]:
                fits = same_headline(title, link["headline"])
            else:
                fits = fits_address(title, link["url"])
            if not fits:
                return "", "", 'the Archive\'s copy does not look like the report: "%s"' % title[:80]
            return "%s/web/%s/%s" % (ARCHIVE, m.group(1), m.group(2)), title, ""
        if code in (0, 429, 502, 503, 504, 520, 523) and turn < len(WAITS):
            print("      the Archive is busy, waiting %d seconds" % WAITS[turn], flush=True)
            time.sleep(WAITS[turn])
            continue
        break
    if code in (0, 429, 502, 503, 504, 520, 523):
        return "", "", "the Archive was too busy. Run the same command again later"
    return "", "", "the Archive could not save it (the site may refuse it)"


class Text(HTMLParser):
    """The headings and paragraphs of a page."""
    KEEP = ("h1", "h2", "h3", "p", "li", "blockquote")

    def __init__(self):
        HTMLParser.__init__(self, convert_charrefs=True)
        self.out, self.now, self.depth, self.skip = [], [], 0, 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "nav", "footer"):
            self.skip += 1
        elif tag in self.KEEP:
            self.flush()
            self.depth += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "nav", "footer"):
            self.skip = max(0, self.skip - 1)
        elif tag in self.KEEP:
            self.flush()
            self.depth = max(0, self.depth - 1)

    def handle_data(self, data):
        if self.depth and not self.skip:
            self.now.append(data)

    def flush(self):
        line = re.sub(r"\s+", " ", "".join(self.now)).strip()
        if line and (not self.out or self.out[-1] != line):
            self.out.append(line)
        self.now = []


def save_private(issue, link):
    """Keeps the page on this computer. Returns True when there is a copy."""
    folder = os.path.join(PRIVATE, issue)
    host = re.sub(r"^www\.", "", urlsplit(link["url"]).netloc)
    last = (steps(link["url"]) or ["page"])[-1]
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", host + "-" + last)[:110].strip("-.")
    path = os.path.join(folder, name)
    if os.path.exists(path + ".html"):
        return True
    if not link["page"]:
        return False
    os.makedirs(folder, exist_ok=True)
    reader = Text()
    try:
        reader.feed(link["page"])
        reader.flush()
    except Exception:  # a broken page still has its .html
        pass
    with open(path + ".html", "w", encoding="utf-8") as f:
        f.write(link["page"])
    with open(path + ".txt", "w", encoding="utf-8") as f:
        f.write("%s\n%s\nItem: %s\nKept on %s by scripts/check_links.py. Private, not for the site.\n\n%s\n"
                % (link["headline"], link["url"], link["item"], date.today().isoformat(),
                   "\n\n".join(reader.out)))
    return True


# ------------------------------------------------------------ the run

def show(title, rows):
    if rows:
        print("\n  " + title)
        for link, why in rows:
            print("  - %s\n      %s\n      %s" % (link["item"], why, link["url"]))


def run(issue, folder, archive):
    links = read_links(folder)
    kept = read_archived(folder)
    print("\nMonitor %s%s: %d source links" % (issue.replace("-", "/"),
          " (draft)" if folder.endswith("-draft") else "", len(links)), flush=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(open_link, links))

    dead = [(l, l["why"]) for l in links if l["state"] == "dead"]
    look = [(l, l["why"]) for l in links if l["state"] == "look"]
    changed = []
    for l in links:
        before = kept.get(l["url"], {}).get("headline", "")
        if l["state"] == "open" and before and l["headline"] and not same_headline(before, l["headline"]):
            l["changed"] = True
            changed.append((l, 'the headline was "%s" and is now "%s"' % (before[:90], l["headline"][:90])))
    print("  %d open, %d dead, %d to look at" % (len(links) - len(dead) - len(look), len(dead), len(look) + len(changed)))
    show("DEAD: needs another copy of the same report", dead)
    show("THE HEADLINE HAS CHANGED: read the page against the item again", changed)
    show("PLEASE OPEN THESE YOURSELF: the script cannot tell", look)
    for l, _ in dead + changed:
        if l["url"] in kept:
            print("  The archived copy of \"%s\" is there: %s" % (l["item"], kept[l["url"]]["archived"]))

    failed, no_private, new = [], [], 0
    if archive:
        todo = [l for l in links if l["url"] not in kept and l["state"] != "dead"
                and not ONLY_COPY.match(l["url"])]
        if todo:
            print("\n  Saving %d pages at the Internet Archive. You can leave the Mac alone." % len(todo), flush=True)
        for n, l in enumerate(todo, 1):
            start = time.time()
            address, title, why = save_public(l)
            if address:
                new += 1
                kept[l["url"]] = {"source": l["url"], "archived": address,
                                  "saved": date.today().isoformat(), "headline": l["headline"] or title}
                write_archived(folder, kept)
            else:
                failed.append((l, why))
            print("    %d of %d  %s  %s" % (n, len(todo), "saved    " if address else "NOT SAVED",
                                            urlsplit(l["url"]).netloc), flush=True)
            if n < len(todo):
                time.sleep(max(0.0, PAUSE - (time.time() - start)))
        for l in links:
            if l["state"] != "dead" and not l.get("changed") and not save_private(issue, l):
                no_private.append((l, l["why"] or "the page came without text"))
        show("NO ARCHIVED COPY", failed)
        show("NO PRIVATE COPY: open the page in Safari and save it with Command and S", no_private)
    have = sum(1 for l in links if l["url"] in kept or ONLY_COPY.match(l["url"]))
    return {"issue": issue, "links": len(links), "dead": len(dead), "changed": len(changed),
            "look": len(look), "archived": have, "new": new}


def main(args):
    archive, wanted = False, None
    for a in args:
        if a.lower() == "archive":
            archive = True
        elif re.match(r"^\d{4}[-/]\d+(-draft)?$", a):
            wanted = a.replace("/", "-").replace("-draft", "")
        else:
            print('I do not know "%s". Use the number of an issue (2026-4), the word archive, or both.' % a)
            return
    issues = find_issues(wanted)
    if not issues:
        print("There is no issue %s in the folder monitor." % (wanted or ""))
        return
    if archive and sys.platform == "darwin":
        try:  # keep the Mac awake until this script ends
            subprocess.Popen(["caffeinate", "-i", "-w", str(os.getpid())])
        except OSError:
            pass
    results = []
    try:
        for issue, folder in issues:
            results.append(run(issue, folder, archive))
    except KeyboardInterrupt:
        print("\n\nStopped. What was saved stays. The same command goes on from here.")
        return
    print("\n" + "=" * 62)
    for r in results:
        print("%s: %d links, %d dead, %d with a new headline, %d to open yourself, %d with an archived copy"
              % (r["issue"].replace("-", "/"), r["links"], r["dead"], r["changed"], r["look"], r["archived"]))
    if archive:
        print("The private copies are in drafts/source-pages.")
    print("If anything above says DEAD, HEADLINE HAS CHANGED or NOT SAVED, copy this whole text into the chat.")


if __name__ == "__main__":
    main(sys.argv[1:])
