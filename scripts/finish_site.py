#!/usr/bin/env python3
"""Last touches to the built site, run by Quarto after every render.

1. sitemap.xml: the two newsletter pages, the Workspace's own pages (not its
   front door) and the page
   for an address that does not exist (404.html) are taken out. The newsletter pages only make sense straight after someone signs up,
   and a search result that lands a stranger on "You're Subscribed" helps
   nobody. The Workspace's pages are personal. All of them also carry a noindex
   tag of their own, set in their .qmd files; this keeps them out of the list we
   hand Google in the first place. Every front page is also listed under the
   address the page itself names (".../library/", not ".../library/index.html"),
   as canonical-url in _quarto.yml makes every page say. Quarto writes the
   longer form into the sitemap, and a sitemap that disagrees with the pages
   is a weaker signal to Google.

2. robots.txt: Quarto writes only the line that points to the sitemap. Some
   crawlers expect a "User-agent" line before anything else and ignore a file
   without one, so the file is rewritten with that line in front.

3. library/library-cite.json: a small list of the Library, made from the
   Library's own file, so that typing "@" in Write can look a work up without
   fetching the whole Library. One line per work: its id, its short form, its
   year, the reference the Library holds, and its address. Nothing is written
   here that the Library does not already hold.

4. Every script and style sheet of the site's own gets a fingerprint of its
   content in its address: "keep.js" becomes "keep.js?v=1a2b3c4d5e". GitHub
   Pages keeps a file for ten minutes in a reader's browser and cannot be told
   otherwise, so a page could meet an old script for that long after a push.
   With the fingerprint, a changed file has a new address and is fetched fresh
   at once; an unchanged file keeps its address and stays in the browser (the
   live check before the trial, point 2a). Files of other sites are not
   touched, and neither is any address that already has a "?".

5. The Interviews section, while it is closed. The section is built and sits
   in the folder "interviews", but it opens on a day the editor chooses. Until
   then the line "draft: true" in interviews/_metadata.yml makes Quarto leave
   its pages empty on the live site. Quarto still shows "Interviews" in the
   menu, though, so this script takes it out of the menu of every page, with
   every part of another page that speaks of the section (those parts are
   marked "pv-iv-when-open"), from the pages and from the site search, and
   removes the folder of the section from the built site, so that its
   addresses answer "this page does not exist". On the editor's own computer
   the preview shows everything, since a preview builds the pages in full.
   To open the section: delete the line "draft: true" in
   interviews/_metadata.yml. Nothing here has to change.

6. Every link from a page of the site to another page of the site names the
   short address of a front page: "../library/" in place of
   "../library/index.html". Each front page names the short address as its own
   (canonical-url in _quarto.yml), and Quarto's own script already turns every
   such link into the short form in a reader's browser as the page opens
   (site_libs/quarto-nav/quarto-nav.js). A search engine that does not run
   scripts read the long form and counted two addresses for one page. Now the
   files say what readers have always been given. Only links (<a href>) to the
   site's own pages are changed, never one that starts with "http", "mailto:"
   or "#", and never anything inside a script. What stands after the address
   ("#part", "?topic=...") stays as it is. search.json, the scripts and the
   sitemap are left alone. This runs after points 1 and 5 and after the marking
   of "Workspace" in the masthead, which look for "index.html" in links.

7. A list of issues that has no issue yet. Quarto starts a small script on
   every such list (list.js, for sorting and paging), and that script stops
   with an error in the reader's browser when the list is empty: "The list
   needs to have at least one item on init". Today that is the Commentary list
   on Home and on the Commentary page, before the first issue. Nothing shows,
   but the browser's console reports it. So an empty list is given one empty
   row that is never shown (the mark "hidden"), and the script starts on it
   without an error. Taking the list away from the script instead is not
   enough: on a page whose only list it is, Quarto's script then fails each
   time the reader follows a link inside the page. A list with one issue or
   more is not touched, so nothing has to change when the first issue comes.

8. The count of works in the name of the Library's page and in the line search
   engines show for it ("8,000 Scholarly Works", "More than 8,000 scholarly
   articles"). library/index.qmd holds a number, and this script writes the one
   that is true at the build into the head of the built page: the Library's own
   count, rounded down to the thousand. So it goes on by itself when the
   Library grows.

9. Quarto's scripts no longer stand in the way of the first view (the speed
   round of 26 December 2026, claude/site-speed-round-1-section18.md). Quarto
   puts its own scripts into the head of every page, and a browser shows
   nothing until each has come. Here the ones that only bring tools (WAITS
   below: Bootstrap, the search's two tools, the tooltips, the copying, the
   links to headings) get the word "defer": the browser fetches them beside
   the page and runs them once the page has been read, in the same order as
   before. Three stay as they are (STAYS below), because each of them
   announces work of its own for the moment the page has been read, and that
   work has to keep its turn: quarto-nav.js shortens "/index.html" in every
   link, and Quarto's own block at the foot of the page then puts the links
   that leave the site back as they were. With "defer" the block would run
   first, and such a link would stay changed. A script of Quarto that this
   file does not know is left as it is too, and the script says so. Scripts
   that have "defer" or "async" already, and Quarto's modules, are not touched.

10. The icons of a page are drawn in the page (the same round). The pages use
   a few icons of Quarto's icon font: the three accounts in the masthead and
   the arrow of "Back to top". For them every page fetched a style sheet and
   a font of 176 KB. Now each icon holds its own small drawing, in the same
   place, size and colour, and the line that fetched the font's sheet is taken
   out of the page. The drawings are those of Bootstrap Icons (ICONS below).
   A page with an icon that has no drawing here is left as it was, font and
   all, and the script says so: add the drawing to ICONS. The search draws two
   more icons of the font in the reader's browser; frame.scss draws those.

11. The two sizes of a photo (the same round). A large photo is offered to the
   browser in two files, a small one and the large one (scripts/make_front.py,
   Photos.two_sizes). Quarto turns the address of a picture into the right one
   for each page ("../photos/..."), but only the address it knows, "src". The
   two addresses beside it ("srcset") start at the top folder of the site, so
   here they are given the same way to the folder of the photos as "src" has.
   Every address in a page then leads there by the same way.

12. The main style sheet is asked for first (the same round). A page cannot
   show anything before its main style sheet has come (Quarto's sheet with the
   site's own look in it, by far the heaviest of the five or six). It stands
   low in the head, after a dozen smaller files, and a browser that may fetch
   only six files at a time (an older connection, HTTP/1.1, as behind many
   office and university networks) asked for it last. One line at the very
   top of the head now names it first ("preload"), so it is on its way before
   anything else. The sheet itself stays where it stands, and nothing changes
   in what it does.

13. "Save" and "Note" have their room from the start (the speed round 2, 27
   December 2026). Under each item of the Monitor keep.js draws two buttons
   when the page has been read, and at some widths the line under the item then
   took one line more. Now two buttons that look the same stand there unseen
   (edition.scss hides them), and keep.js puts its own in their place. The
   Library's rows have them from make_library.py, an actor's and a country's
   page from make_first.py. They are written here, and not by the template of
   an issue, so that the site's search never reads the two words.

Nothing else in _site is touched. If a file is missing the script says so and
lets the build carry on: none of these changes is worth failing a deploy over.
"""

import hashlib
import json
import os
import re
import sys

OUT = os.environ.get("QUARTO_PROJECT_OUTPUT_DIR", "_site")

# Pages kept out of sitemap.xml, as they appear in the built site. The
# Workspace's own pages show nothing without a sign-in; they also carry a
# noindex tag of their own. Its front door, /workspace/, is listed since the
# opening (the wrap-up before the opening, Part D).
HIDE = ("/404.html", "/newsletter/thanks.html", "/newsletter/confirmed.html",
        "/workspace/shelf.html", "/workspace/notes.html",
        "/workspace/notebook.html", "/workspace/write.html", "/workspace/projects.html",
        "/workspace/tools.html", "/workspace/account.html", "/workspace/desk.html")

ROBOTS = """User-agent: *
Allow: /

Sitemap: https://populiverse.com/sitemap.xml
"""

# The "Workspace" link in the masthead, on a page of the Workspace that is not
# its front page. Quarto underlines a masthead word only on the exact page it
# points at, which is right for Monitor or Library, where the link means that
# section's front page and the other pages are separate things. The Workspace
# is one place a reader stays inside for a whole session, so the word is
# underlined on every page of it and the reader is never told they are
# somewhere else (Fable's re-check of the trial build, point 4e).
WS_LINK = re.compile(r'(<a\b[^>]*?\bclass=")nav-link(")([^>]*?\bhref="[^"]*workspace/index\.html")')


def trim_sitemap():
    path = os.path.join(OUT, "sitemap.xml")
    if not os.path.exists(path):
        print("finish_site: no sitemap.xml to tidy, skipping.")
        return
    with open(path, encoding="utf-8") as f:
        xml = f.read()

    kept, dropped, renamed, doubles = {}, [], 0, 0
    # Each <url>…</url> block holds one page.
    for block in re.findall(r"<url>.*?</url>", xml, re.S):
        loc = re.search(r"<loc>(.*?)</loc>", block, re.S)
        address = loc.group(1).strip() if loc else ""
        if any(address.endswith(h) for h in HIDE):
            dropped.append(block)
            continue
        # A front page: the address the page names itself ends in "/".
        official = re.sub(r"/index\.html$", "/", address)
        if loc and official != address:
            block = block.replace(loc.group(0), "<loc>" + official + "</loc>")
            renamed += 1
        # One line per page. When a single page is built again on the editor's
        # computer (a preview does that), Quarto adds the page a second time
        # under its longer address. The newer line takes the older one's place.
        key = official or "no address %d" % len(kept)
        if key in kept:
            doubles += 1
        kept[key] = block
    kept = list(kept.values())

    if not dropped and not renamed and not doubles:
        print("finish_site: sitemap.xml needs no change.")
        return

    head = xml.split("<url>", 1)[0]
    tail = "</urlset>\n"
    with open(path, "w", encoding="utf-8") as f:
        f.write(head + "\n".join(kept) + "\n" + tail)
    print("finish_site: sitemap.xml now lists %d pages (%d hidden page(s) taken out, "
          "%d front page(s) listed under the address the page names)."
          % (len(kept), len(dropped), renamed))


def write_robots():
    path = os.path.join(OUT, "robots.txt")
    with open(path, "w", encoding="utf-8") as f:
        f.write(ROBOTS)
    print("finish_site: robots.txt written with a User-agent line.")


# A link: the start of an <a> tag up to its address, the address, the closing quote.
# The attribute is href itself, after a space: "data-href" and "xlink:href" are not.
A_HREF = re.compile(r'(<a\b[^>]*?\shref=")([^"]*)(")', re.I)
# A script, which is left as it is: anything in it is code, not a link.
SCRIPT_TAG = re.compile(r"<script\b.*?</script\s*>", re.S | re.I)
# An address with a scheme of its own ("https:", "mailto:", "tel:" ...).
SCHEME = re.compile(r"^[a-z][a-z0-9+.-]*:", re.I)


def short_address(href):
    """"../library/index.html?topic=x" -> "../library/?topic=x". Any other address
    comes back as it was."""
    if not href or href.startswith(("#", "//")) or SCHEME.match(href):
        return href
    cut = min([i for i in (href.find("?"), href.find("#")) if i >= 0] or [len(href)])
    path, rest = href[:cut], href[cut:]
    if path == "index.html":
        path = "./"
    elif path.endswith("/index.html"):
        path = path[:-len("index.html")]
    else:
        return href
    return path + rest


# A list of issues as Quarto writes it, with nothing inside (point 7). Only
# the opening and closing of the list, with nothing but spaces between them.
EMPTY_LIST = re.compile(r'(<div class="list quarto-listing-[^"]*">)\s*(</div>)')
# The one row it is given: empty, and never shown.
EMPTY_ROW = '<div class="pv-list-empty" hidden></div>'


def quiet_empty_lists():
    """An empty list of issues gets one row that is never shown (point 7)."""
    root = os.path.abspath(OUT)
    pages = lists = 0
    for folder, _dirs, files in os.walk(root):
        for name in files:
            if not name.endswith(".html"):
                continue
            page = os.path.join(folder, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()
            new, n = EMPTY_LIST.subn(lambda m: m.group(1) + EMPTY_ROW + m.group(2), html)
            if n:
                with open(page, "w", encoding="utf-8") as f:
                    f.write(new)
                pages += 1
                lists += n
    print("finish_site: %d empty list(s) of issues, in %d page(s), given a row that is never shown."
          % (lists, pages))


def short_links():
    """Every link to a front page of the site names its short address (point 6)."""
    root = os.path.abspath(OUT)
    pages = links = 0
    for folder, _dirs, files in os.walk(root):
        for name in files:
            if not name.endswith(".html"):
                continue
            page = os.path.join(folder, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()
            count = 0

            def shorten(m):
                nonlocal count
                new = short_address(m.group(2))
                if new == m.group(2):
                    return m.group(0)
                count += 1
                return m.group(1) + new + m.group(3)

            # The parts of the page between its scripts are changed; the scripts not.
            out, at = [], 0
            for s in SCRIPT_TAG.finditer(html):
                out.append(A_HREF.sub(shorten, html[at:s.start()]))
                out.append(s.group(0))
                at = s.end()
            out.append(A_HREF.sub(shorten, html[at:]))
            if count:
                with open(page, "w", encoding="utf-8") as f:
                    f.write("".join(out))
                pages += 1
                links += count
    print("finish_site: %d links in %d pages now name the short address of a front page "
          "(\".../library/\", not \".../library/index.html\")." % (links, pages))


def write_library_cite():
    """The small list of the Library that the "@" in Write looks through."""
    source = os.path.join(OUT, "library", "library-list.json")
    if not os.path.exists(source):
        print("finish_site: no library-list.json, so no library-cite.json.")
        return
    with open(source, encoding="utf-8") as f:
        data = json.load(f)
    works = []
    for e in data.get("entries", []):
        works.append([e.get("id", ""), e.get("byline", "") or "", e.get("year", "") or "",
                      e.get("citation", "") or "", e.get("url", "") or ""])
    out = os.path.join(OUT, "library", "library-cite.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"works": works}, f, ensure_ascii=False, separators=(",", ":"))
    print("finish_site: library-cite.json written with %d works." % len(works))


# The count in the head of the Library's page (point 8): a number with its comma,
# right before "Scholarly Works" or "scholarly articles".
LIBRARY_COUNT = re.compile(r"\b\d{1,3}(?:,\d{3})+(?= (?:Scholarly Works|scholarly articles))")


def library_count():
    """The Library's count, rounded down to the thousand, in the name of its page."""
    page = os.path.join(OUT, "library", "index.html")
    source = os.path.join(OUT, "library", "library-list.json")
    if not os.path.exists(page) or not os.path.exists(source):
        print("finish_site: no Library page or no library-list.json, so its count stays as it is written.")
        return
    with open(source, encoding="utf-8") as f:
        works = len(json.load(f).get("entries", []))
    if works < 1000:
        print("finish_site: the Library holds fewer than 1,000 works, so its count stays as it is written.")
        return
    count = "{:,}".format(works // 1000 * 1000)
    with open(page, encoding="utf-8") as f:
        html = f.read()
    head, end, rest = html.partition("</head>")
    head, n = LIBRARY_COUNT.subn(count, head)
    with open(page, "w", encoding="utf-8") as f:
        f.write(head + end + rest)
    print("finish_site: the Library's page says %s works, in %d places of its head." % (count, n))


# A <script src="..."> or a <link href="..."> of a file on this site, with no
# "?" or "#" in its address yet.
OWN_FILE = re.compile(
    r'(<(?:script|link)\b[^>]*?\b(?:src|href)=")([^"?#:]+\.(?:js|css))(")', re.I)


def stamp_files():
    """Puts each own script's and style sheet's fingerprint in its address."""
    root = os.path.abspath(OUT)
    prints = {}
    missing = set()
    pages = stamped = 0

    def fingerprint(path):
        if path not in prints:
            with open(path, "rb") as f:
                prints[path] = hashlib.sha256(f.read()).hexdigest()[:10]
        return prints[path]

    for folder, _dirs, files in os.walk(root):
        for name in files:
            if not name.endswith(".html"):
                continue
            page = os.path.join(folder, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()

            def stamp(m):
                nonlocal stamped
                address = m.group(2)
                if address.startswith("//"):
                    return m.group(0)
                if address.startswith("/"):
                    target = os.path.normpath(os.path.join(root, address.lstrip("/")))
                else:
                    target = os.path.normpath(os.path.join(folder, address))
                if not target.startswith(root + os.sep) or not os.path.isfile(target):
                    missing.add(address)
                    return m.group(0)
                stamped += 1
                return m.group(1) + address + "?v=" + fingerprint(target) + m.group(3)

            changed = OWN_FILE.sub(stamp, html)
            if changed != html:
                with open(page, "w", encoding="utf-8") as f:
                    f.write(changed)
                pages += 1
    print("finish_site: %d addresses in %d pages now carry the fingerprint of their file." % (stamped, pages))
    if missing:
        print("finish_site: not found, so left as they were: %s" % ", ".join(sorted(missing)))


# ---- Quarto's scripts wait for the page (point 9)

# A <script src="..."> as it stands in a page: what stands before the address,
# the address, what stands after it.
SCRIPT_SRC = re.compile(r'<script\b([^>]*?)\ssrc="([^"]*)"([^>]*)>', re.I)
# Quarto's scripts that only bring tools, used by others once the page has been
# read: these wait for the page.
WAITS = ("/quarto-nav/headroom.min.js", "/clipboard/clipboard.min.js",
         "/quarto-search/autocomplete.umd.js", "/quarto-search/fuse.min.js",
         "/quarto-html/popper.min.js", "/quarto-html/tippy.umd.min.js",
         "/quarto-html/anchor.min.js", "/bootstrap/bootstrap.min.js",
         "/quarto-listing/list.min.js")
# Quarto's scripts that announce work of their own for the moment the page has
# been read: these stay as they are, so that every such piece of work keeps its
# turn (point 9 says why).
STAYS = ("/quarto-nav/quarto-nav.js", "/quarto-search/quarto-search.js",
         "/quarto-listing/quarto-listing.js")


def wait_for_page():
    """Gives "defer" to Quarto's scripts in the head of every page (point 9)."""
    root = os.path.abspath(OUT)
    pages = waiting = 0
    unknown = set()
    for folder, _dirs, files in os.walk(root):
        for name in files:
            if not name.endswith(".html"):
                continue
            page = os.path.join(folder, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()
            head, end, rest = html.partition("</head>")
            if not end:
                continue
            count = 0

            def later(m):
                nonlocal count
                others, address = m.group(1) + " " + m.group(3), m.group(2).split("?")[0]
                if "site_libs/" not in address or address.endswith(STAYS):
                    return m.group(0)
                if re.search(r'(?:^|\s)(?:defer|async)(?:[\s=]|$)', others) or re.search(r'\btype="module"', others, re.I):
                    return m.group(0)
                if not address.endswith(WAITS):
                    unknown.add(address[address.index("site_libs/"):])
                    return m.group(0)
                count += 1
                return m.group(0)[:-1] + ' defer="">'

            new = SCRIPT_SRC.sub(later, head)
            if count:
                with open(page, "w", encoding="utf-8") as f:
                    f.write(new + end + rest)
                pages += 1
                waiting += count
    print("finish_site: %d of Quarto's scripts in %d pages now wait for the page (defer)." % (waiting, pages))
    for address in sorted(unknown):
        print("finish_site: NOTE: %s is a script of Quarto that this file does not know. It is left as it is "
              "and stands in the way of the first view: tell Claude." % address)


# ---- the icons of a page, drawn in the page (point 10)

# The drawings: Bootstrap Icons 1.13.1, https://icons.getbootstrap.com/
# Copyright 2019-2024 The Bootstrap Authors. Licensed under MIT,
# https://github.com/twbs/icons/blob/main/LICENSE
# Each is the inside of the icon's own file (NAME.svg), on its square of 16 by 16.
# It is the version of the font that Quarto 1.9.38 carries, so the drawing and
# the letter of the font are the same shape.
ICONS = {
    "linkedin": '<path d="M0 1.146C0 .513.526 0 1.175 0h13.65C15.474 0 16 .513 16 1.146v13.708c0 .633-.526 1.146-1.175 1.146H1.175C.526 16 0 15.487 0 14.854zm4.943 12.248V6.169H2.542v7.225zm-1.2-8.212c.837 0 1.358-.554 1.358-1.248-.015-.709-.52-1.248-1.342-1.248S2.4 3.226 2.4 3.934c0 .694.521 1.248 1.327 1.248zm4.908 8.212V9.359c0-.216.016-.432.08-.586.173-.431.568-.878 1.232-.878.869 0 1.216.662 1.216 1.634v3.865h2.401V9.25c0-2.22-1.184-3.252-2.764-3.252-1.274 0-1.845.7-2.165 1.193v.025h-.016l.016-.025V6.169h-2.4c.03.678 0 7.225 0 7.225z"/>',
    "bluesky": '<path d="M3.468 1.948C5.303 3.325 7.276 6.118 8 7.616c.725-1.498 2.698-4.29 4.532-5.668C13.855.955 16 .186 16 2.632c0 .489-.28 4.105-.444 4.692-.572 2.04-2.653 2.561-4.504 2.246 3.236.551 4.06 2.375 2.281 4.2-3.376 3.464-4.852-.87-5.23-1.98-.07-.204-.103-.3-.103-.218 0-.081-.033.014-.102.218-.379 1.11-1.855 5.444-5.231 1.98-1.778-1.825-.955-3.65 2.28-4.2-1.85.315-3.932-.205-4.503-2.246C.28 6.737 0 3.12 0 2.632 0 .186 2.145.955 3.468 1.948"/>',
    "instagram": '<path d="M8 0C5.829 0 5.556.01 4.703.048 3.85.088 3.269.222 2.76.42a3.9 3.9 0 0 0-1.417.923A3.9 3.9 0 0 0 .42 2.76C.222 3.268.087 3.85.048 4.7.01 5.555 0 5.827 0 8.001c0 2.172.01 2.444.048 3.297.04.852.174 1.433.372 1.942.205.526.478.972.923 1.417.444.445.89.719 1.416.923.51.198 1.09.333 1.942.372C5.555 15.99 5.827 16 8 16s2.444-.01 3.298-.048c.851-.04 1.434-.174 1.943-.372a3.9 3.9 0 0 0 1.416-.923c.445-.445.718-.891.923-1.417.197-.509.332-1.09.372-1.942C15.99 10.445 16 10.173 16 8s-.01-2.445-.048-3.299c-.04-.851-.175-1.433-.372-1.941a3.9 3.9 0 0 0-.923-1.417A3.9 3.9 0 0 0 13.24.42c-.51-.198-1.092-.333-1.943-.372C10.443.01 10.172 0 7.998 0zm-.717 1.442h.718c2.136 0 2.389.007 3.232.046.78.035 1.204.166 1.486.275.373.145.64.319.92.599s.453.546.598.92c.11.281.24.705.275 1.485.039.843.047 1.096.047 3.231s-.008 2.389-.047 3.232c-.035.78-.166 1.203-.275 1.485a2.5 2.5 0 0 1-.599.919c-.28.28-.546.453-.92.598-.28.11-.704.24-1.485.276-.843.038-1.096.047-3.232.047s-2.39-.009-3.233-.047c-.78-.036-1.203-.166-1.485-.276a2.5 2.5 0 0 1-.92-.598 2.5 2.5 0 0 1-.6-.92c-.109-.281-.24-.705-.275-1.485-.038-.843-.046-1.096-.046-3.233s.008-2.388.046-3.231c.036-.78.166-1.204.276-1.486.145-.373.319-.64.599-.92s.546-.453.92-.598c.282-.11.705-.24 1.485-.276.738-.034 1.024-.044 2.515-.045zm4.988 1.328a.96.96 0 1 0 0 1.92.96.96 0 0 0 0-1.92m-4.27 1.122a4.109 4.109 0 1 0 0 8.217 4.109 4.109 0 0 0 0-8.217m0 1.441a2.667 2.667 0 1 1 0 5.334 2.667 2.667 0 0 1 0-5.334"/>',
    "arrow-up": '<path fill-rule="evenodd" d="M8 15a.5.5 0 0 0 .5-.5V2.707l3.146 3.147a.5.5 0 0 0 .708-.708l-4-4a.5.5 0 0 0-.708 0l-4 4a.5.5 0 1 0 .708.708L7.5 2.707V14.5a.5.5 0 0 0 .5.5"/>',
}

# An element that carries the mark of the icon font ("bi" as a class of its own).
BI_TAG = re.compile(r'<([a-z][a-z0-9]*)\b[^>]*\sclass="(?:[^"]*\s)?bi(?:\s[^"]*)?"[^>]*>', re.I)
# An icon as Quarto writes it: an <i> with nothing in it.
BI_ICON = re.compile(r'(<i\b[^>]*\sclass="((?:[^"]*\s)?bi(?:\s[^"]*)?)"[^>]*>)(\s*</i>)', re.I)
# The line of a page that fetches the font's style sheet.
BI_SHEET = re.compile(r'[ \t]*<link\b[^>]*\bhref="[^"]*site_libs/bootstrap/bootstrap-icons\.css[^"]*"[^>]*>\n?')
# The drawing takes the size of the letters around it, their colour, and the
# place of the font's own letter: one letter square, set down by an eighth.
BI_DRAWN = ('<svg width="1em" height="1em" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" '
            'focusable="false" style="vertical-align:-.125em">%s</svg>')


def draw_icons():
    """Draws the icons of every page in the page and lets the font go (point 10)."""
    root = os.path.abspath(OUT)
    pages = drawn = 0
    unknown = {}
    for folder, _dirs, files in os.walk(root):
        for name in files:
            if not name.endswith(".html"):
                continue
            page = os.path.join(folder, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()
            if not BI_SHEET.search(html):
                continue
            # The scripts of the page are left as they are: anything in them is code.
            spans = [(s.start(), s.end()) for s in SCRIPT_TAG.finditer(html)]
            outside = lambda at: not any(a <= at < b for a, b in spans)
            marked = [m for m in BI_TAG.finditer(html) if outside(m.start())]
            icons = [m for m in BI_ICON.finditer(html) if outside(m.start())]
            names = []
            for m in icons:
                own = [c[3:] for c in m.group(2).split() if c.startswith("bi-")]
                names.append(own[0] if len(own) == 1 else "")
            missing = sorted(set(n or "(no name)" for n in names if n not in ICONS))
            if len(icons) != len(marked):
                missing.append("(an icon that is not an empty <i>)")
            if missing:
                unknown[os.path.relpath(page, root).replace(os.sep, "/")] = missing
                continue
            out, at = [], 0
            for m, icon in zip(icons, names):
                out.append(html[at:m.end(1)])
                out.append(BI_DRAWN % ICONS[icon])
                at = m.end(1)
            out.append(html[at:])
            new = BI_SHEET.sub("", "".join(out))
            with open(page, "w", encoding="utf-8") as f:
                f.write(new)
            pages += 1
            drawn += len(icons)
    print("finish_site: %d icons drawn in %d pages; those pages no longer fetch the icon font." % (drawn, pages))
    for page in sorted(unknown):
        print("finish_site: NOTE: %s keeps the icon font, since ICONS in this script has no drawing for: %s."
              % (page, ", ".join(unknown[page])))


# ---- the two sizes of a photo (point 11)

IMG_TAG = re.compile(r'<img\b[^>]*>', re.I)
IMG_SRC = re.compile(r'\ssrc="([^"]*?)photos/[^"/]+"')
IMG_SET = re.compile(r'(\ssrcset=")([^"]*)(")')


def near_photos():
    """Gives the two sizes of a photo the page's own way to the photos (point 11)."""
    root = os.path.abspath(OUT)
    pages = photos = 0
    for folder, _dirs, files in os.walk(root):
        for name in files:
            if not name.endswith(".html"):
                continue
            page = os.path.join(folder, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()
            if 'srcset="/photos/' not in html:
                continue
            count = 0

            def near(m):
                nonlocal count
                tag = m.group(0)
                src, both = IMG_SRC.search(tag), IMG_SET.search(tag)
                if not src or not both:
                    return tag
                way = src.group(1) + "photos/"
                sizes = [part.strip() for part in both.group(2).split(",")]
                if not all(part.startswith("/photos/") for part in sizes):
                    return tag
                count += 1
                new = ", ".join(way + part[len("/photos/"):] for part in sizes)
                return tag[:both.start()] + both.group(1) + new + both.group(3) + tag[both.end():]

            new = IMG_TAG.sub(near, html)
            if count:
                with open(page, "w", encoding="utf-8") as f:
                    f.write(new)
                pages += 1
                photos += count
    print("finish_site: %d photo(s) in %d page(s) offered in two sizes, each by the page's own way to the photos."
          % (photos, pages))


# ---- "Save" and "Note" have their room from the start (point 13)

# The line under a Monitor item, up to its end: "Report an Error" is its last
# part (_templates/issue.lua, item_tags).
ITEM_LINE = re.compile(r'(<div class="pv-item-tags"[^>]*?\sdata-keep-kind="item".*?<details class="pv-item-report">.*?</details>\s*)(</div>)', re.S)
# As keep.js draws them (make_library.py and make_first.py write the same)
KEEP_ROOM = ('<span class="pv-keep" data-keep-static="" aria-hidden="true"><button type="button" class="pv-keep-b">Save</button>'
             '<span class="pv-keep-dot">\u00b7</span><button type="button" class="pv-keep-b">Note</button></span>')


def keep_room():
    """Gives every item of the Monitor the room of its two buttons (point 13)."""
    root = os.path.abspath(OUT)
    pages = items = marked = 0
    for folder, _dirs, files in os.walk(root):
        for name in files:
            if not name.endswith(".html"):
                continue
            page = os.path.join(folder, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()
            if 'data-keep-kind="item"' not in html or "data-keep-static" in html:
                continue
            marked += html.count('data-keep-kind="item"')
            new, n = ITEM_LINE.subn(lambda m: m.group(1) + KEEP_ROOM + m.group(2), html)
            if n:
                with open(page, "w", encoding="utf-8") as f:
                    f.write(new)
                pages += 1
                items += n
    print("finish_site: %d items of the Monitor in %d issue(s) hold the room of Save and Note." % (items, pages))
    if items != marked:
        print("finish_site: NOTE %d item(s) were left without it: the line under an item has changed (ITEM_LINE)." % (marked - items))


# ---- the main style sheet is asked for first (point 12)

# Quarto's own line for its main style sheet, and the first line of a head.
MAIN_SHEET = re.compile(r'<link\b[^>]*\bhref="([^"]*site_libs/bootstrap/bootstrap-[0-9a-f]+\.min\.css)"[^>]*\bid="quarto-bootstrap"[^>]*>')
CHARSET = re.compile(r'<meta charset="utf-8">', re.I)


def sheet_first():
    """Names the main style sheet at the top of the head of every page (point 12)."""
    root = os.path.abspath(OUT)
    pages = 0
    for folder, _dirs, files in os.walk(root):
        for name in files:
            if not name.endswith(".html"):
                continue
            page = os.path.join(folder, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()
            head, end, rest = html.partition("</head>")
            sheet, first = MAIN_SHEET.search(head), CHARSET.search(head)
            if not end or not sheet or not first or 'rel="preload" as="style"' in head:
                continue
            line = '\n<link rel="preload" as="style" href="%s">' % sheet.group(1)
            with open(page, "w", encoding="utf-8") as f:
                f.write(head[:first.end()] + line + head[first.end():] + end + rest)
            pages += 1
    print("finish_site: %d pages now ask for their main style sheet first." % pages)


def mark_workspace():
    """Underlines "Workspace" in the masthead on every page of the Workspace."""
    root = os.path.abspath(OUT)
    folder = os.path.join(root, "workspace")
    if not os.path.isdir(folder):
        print("finish_site: no workspace folder, so no masthead word to mark.")
        return
    pages = marked = 0
    for here, _dirs, files in os.walk(folder):
        for name in files:
            if not name.endswith(".html"):
                continue
            # Its own front page already has the word underlined, by Quarto.
            if os.path.join(here, name) == os.path.join(folder, "index.html"):
                continue
            page = os.path.join(here, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()
            # A screen reader is told the same thing the underline shows. The
            # word is "true" and not "page", since the link leads to the front
            # page of the Workspace and the reader is on another page of it.
            changed, n = WS_LINK.subn(r'\1nav-link active\2 aria-current="true"\3', html)
            if n:
                with open(page, "w", encoding="utf-8") as f:
                    f.write(changed)
                pages += 1
                marked += n
    print("finish_site: \"Workspace\" marked as the page you are on %d times, in %d pages."
          % (marked, pages))


# "Interviews" in the menu at the top of a page, with the two lines under it.
IV_MENU = re.compile(
    r'<li class="nav-item dropdown\s*">\s*<a class="nav-link dropdown-toggle"[^>]*'
    r'\bid="nav-menu-interviews".*?</ul>\s*</li>\s*', re.S)
# The start of a part of a page that is shown only while the section is open.
IV_PART = re.compile(r'<div\b[^>]*\bclass="[^"]*\bpv-iv-when-open\b[^"]*"[^>]*>')
DIV_TAG = re.compile(r'<(/?)div\b[^>]*>')
# The line of a page that fetches the look of the section.
IV_STYLE = re.compile(r'[ \t]*<link\b[^>]*\bhref="[^"]*interviews/interviews\.css[^"]*"[^>]*>\n?')


def cut_parts(html):
    """Takes every "pv-iv-when-open" part out of a page. Returns the page and the parts."""
    parts = []
    while True:
        start = IV_PART.search(html)
        if not start:
            return html, parts
        depth, end = 0, None
        for tag in DIV_TAG.finditer(html, start.start()):
            depth += -1 if tag.group(1) else 1
            if depth == 0:
                end = tag.end()
                break
        if end is None:  # a part that never closes: leave the page as it is
            return html, parts
        parts.append(html[start.start():end])
        if html[end:end + 1] == "\n":  # the line the part stood on goes with it
            end += 1
        html = html[:start.start()] + html[end:]


def plain_words(piece):
    """The words of a piece of HTML, as the site search keeps them."""
    piece = re.sub(r"<[^>]+>", "", piece)
    for code, sign in (("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", '"'),
                       ("&#39;", "'"), ("&nbsp;", " ")):
        piece = piece.replace(code, sign)
    return re.sub(r"\s+", " ", piece).strip()


def hide_interviews():
    """Keeps the Interviews section out of sight while it is closed."""
    import shutil
    root = os.path.abspath(OUT)
    folder = os.path.join(root, "interviews")
    front = os.path.join(folder, "index.html")
    is_open = False
    if os.path.isfile(front):
        with open(front, encoding="utf-8") as f:
            is_open = "<body" in f.read()
    if is_open:
        print("finish_site: the Interviews section is open, nothing to hide.")
        return

    # Nothing of a closed section is put on the site: not its empty pages, not
    # its drawings, not its style sheet.
    if os.path.isdir(folder):
        shutil.rmtree(folder)

    pages = menus = cut = 0
    hidden_ids = {}    # page -> the ids of the headings that were cut from it
    hidden_words = {}  # page -> the paragraphs and headings that were cut from it
    for here, _dirs, files in os.walk(root):
        for name in files:
            if not name.endswith(".html"):
                continue
            page = os.path.join(here, name)
            with open(page, encoding="utf-8") as f:
                html = f.read()
            changed, n = IV_MENU.subn("", html)
            changed, parts = cut_parts(changed)
            changed = IV_STYLE.sub("", changed)
            if changed != html:
                with open(page, "w", encoding="utf-8") as f:
                    f.write(changed)
                pages += 1
                menus += n
                cut += len(parts)
            if parts:
                rel = os.path.relpath(page, root).replace(os.sep, "/")
                ids, words = set(), []
                for part in parts:
                    ids.update(re.findall(r'<(?:section|h[1-6])\b[^>]*\bid="([^"]+)"', part))
                    for block in re.findall(r"<(p|h[1-6]|li)\b[^>]*>(.*?)</\1>", part, re.S):
                        text = plain_words(block[1])
                        if text:
                            words.append(text)
                hidden_ids[rel] = ids
                hidden_words[rel] = sorted(set(words), key=len, reverse=True)

    # The site search read the pages before the parts were cut, so the same
    # words are taken out of what it holds.
    search = os.path.join(root, "search.json")
    if os.path.isfile(search) and hidden_words:
        with open(search, encoding="utf-8") as f:
            entries = json.load(f)
        kept = []
        for e in entries:
            href = e.get("href", "")
            page, _, anchor = href.partition("#")
            if page in hidden_ids and anchor in hidden_ids[page]:
                continue
            if page in hidden_words:
                text = e.get("text", "")
                for words in hidden_words[page]:
                    text = re.sub(r"\s*" + re.escape(words), "", text)
                e["text"] = text
            kept.append(e)
        with open(search, "w", encoding="utf-8") as f:
            json.dump(kept, f, ensure_ascii=False, indent=2)

    # Quarto's own note of which pages hold a list.
    listings = os.path.join(root, "listings.json")
    if os.path.isfile(listings):
        with open(listings, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, list):
            keep = [d for d in data if not str(d.get("listing", "")).startswith("/interviews/")]
            if len(keep) != len(data):
                with open(listings, "w", encoding="utf-8") as f:
                    json.dump(keep, f, ensure_ascii=False, indent=2)

    print("finish_site: the Interviews section is closed. \"Interviews\" taken out of %d menus "
          "and %d part(s) of other pages, in %d pages."
          % (menus, cut, pages))
    if menus == 0:
        print("finish_site: NOTE: no \"Interviews\" menu was found to take out. If the menu "
              "still shows it on the live site, the section is half open: tell Claude.")


if __name__ == "__main__":
    if not os.path.isdir(OUT):
        print("finish_site: %s is not there, nothing to do." % OUT)
        sys.exit(0)
    trim_sitemap()
    write_robots()
    try:
        mark_workspace()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: the masthead word could not be marked (%s)." % err)
    try:
        hide_interviews()
    except Exception as err:
        # Here the build stops, so that GitHub never publishes a site with the
        # closed section half in sight (the Fable check of 17 December 2026).
        # The site that is live stays as it is until this is looked at.
        print("finish_site: THE INTERVIEWS SECTION COULD NOT BE HIDDEN (%s). "
              "The build stops here and nothing is published: tell Claude." % err)
        sys.exit(1)
    try:
        short_links()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: the links could not be given their short address (%s)." % err)
    try:
        quiet_empty_lists()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: the empty lists could not be given their row (%s)." % err)
    try:
        write_library_cite()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: library-cite.json could not be written (%s)." % err)
    try:
        library_count()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: the count of the Library could not be written (%s)." % err)
    try:
        wait_for_page()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: Quarto's scripts could not be made to wait for the page (%s)." % err)
    try:
        draw_icons()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: the icons could not be drawn in the pages (%s)." % err)
    try:
        near_photos()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: the two sizes of the photos could not be given their way (%s)." % err)
    try:
        keep_room()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: Save and Note could not be given their room (%s)." % err)
    try:
        sheet_first()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: the main style sheet could not be named first (%s)." % err)
    try:
        stamp_files()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: the fingerprints could not be added (%s)." % err)
