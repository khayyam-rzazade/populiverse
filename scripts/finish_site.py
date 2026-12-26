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
        stamp_files()
    except Exception as err:  # a build is not worth failing over this
        print("finish_site: the fingerprints could not be added (%s)." % err)
