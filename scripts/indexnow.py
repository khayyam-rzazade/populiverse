#!/usr/bin/env python3
"""Tells the search engines that use IndexNow which pages of the live site are
new or changed. Run by GitHub after every deploy (.github/workflows/publish.yml).

IndexNow is a free, open way for a site to say "this page is new" instead of
waiting for a search engine to come by. Bing takes part, and DuckDuckGo and
other search engines draw on Bing's list. Google does not take part: for Google
there is Search Console.

The proof that the site is ours is one small file in the top folder, named after
the key and holding only the key. The key is not a secret. Anyone may see it.

Only pages whose content really changed are sent. IndexNow asks for that: a
site that keeps announcing pages that did not change is listened to less.

Which pages are sent:
- every page whose .qmd file changed;
- with a new or changed issue of the Monitor or the Commentary: the issue, the
  front page of its section, and the Home page, which shows the newest issue;
- with a Monitor issue also "Actors in Monitor" and "Countries in Monitor",
  which are written from the Monitor at every build;
- when the Library's data changed: the Library page, and the Home page when
  its row of figures changed.
A push that changes no page (a script, the look, the menu) sends nothing.

What "changed" means:
- after a push: everything between the state before the push and now;
- after a run started by hand, or by the nightly Library sync: what the last
  commit changed;
- only when git can say neither: Home, Library, Monitor and Commentary.

Pages that are kept out of the sitemap (the newsletter's thank-you pages, the
Workspace's personal pages, the drafts, and the Interviews while that section is
closed) are never sent. The single actor and country pages are found through
the sitemap.

If anything goes wrong the script says so and ends quietly. The site is already
live by then, and this step must never be the reason a push fails.

To look at what would be sent without sending it:
    python3 scripts/indexnow.py --dry-run --changed "monitor/2026-4/index.qmd,index.qmd"
"""

import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request

HOST = "populiverse.com"
SITE = "https://" + HOST
# The shared address of IndexNow: what is sent here reaches every search engine
# that takes part (indexnow.org, "FAQ").
ENDPOINT = "https://api.indexnow.org/indexnow"
MAIN = ["/", "/library/", "/monitor/", "/commentary/"]

# The pages kept out of the sitemap by scripts/finish_site.py, as .qmd files.
NEVER = ("404.qmd", "newsletter/thanks.qmd", "newsletter/confirmed.qmd")
# Whole folders that are never sent.
NEVER_FOLDERS = ("drafts/", "server/")
# The Library's data, and its own page.
LIBRARY = ("library/index.qmd", "library/library.json", "library/library-list.json",
           "library/library-text.json")
ISSUE = re.compile(r"^(monitor|commentary)/[^/]+/index\.qmd$")
# An issue of Commentary: it has no page of its own, only its PDF and its facts.
COMMENTARY = re.compile(r"^commentary/[^/]+/issue\.yml$")
# What the actor and country pages are written from, besides the issues' text.
MONITOR_TAGS = re.compile(r"^monitor/(actors\.csv|[^/]+/[^/]+-items\.csv)$")


def page_address(path, interviews_open):
    """The address of the page a .qmd file makes, or None if it is not sent."""
    if not path.endswith(".qmd"):
        return None
    if os.path.basename(path).startswith("_") or "-draft/" in path:
        return None
    if path in NEVER or path.startswith(NEVER_FOLDERS):
        return None
    if path.startswith("workspace/") and path != "workspace/index.qmd":
        return None
    if path.startswith("interviews/") and not interviews_open:
        return None
    if path == "index.qmd":
        return "/"
    if path.endswith("/index.qmd"):
        return "/" + path[: -len("index.qmd")]
    return "/" + path[: -len(".qmd")] + ".html"


def addresses_for(changed, interviews_open):
    """The addresses to send, each once, in the order they were found."""
    if changed is None:
        return list(MAIN)
    found = []
    for path in changed:
        if "-draft/" in path:
            continue
        address = page_address(path, interviews_open)
        if address:
            found.append(address)
        issue = ISSUE.match(path)
        if issue and address:
            # The section's front page lists the issue, and Home shows the newest.
            found += ["/%s/" % issue.group(1), "/"]
        if COMMENTARY.match(path):
            # The Commentary page and Home show it.
            found += ["/commentary/", "/"]
        if (issue and address and issue.group(1) == "monitor") or MONITOR_TAGS.match(path):
            found += ["/actors/", "/countries/"]
        if path in LIBRARY:
            found.append("/library/")
        if path == "library/_figures.md":
            found.append("/")  # the row of figures on the Home page
    unique = []
    for address in found:
        if address not in unique:
            unique.append(address)
    return unique[:10000]  # the most IndexNow takes at once


def git(*args):
    return subprocess.run(["git", "-c", "core.quotepath=off"] + list(args), check=True,
                          capture_output=True, text=True, timeout=120).stdout


def changed_files(before):
    """The files that changed, or None if git cannot say."""
    # After a push: GitHub gives the commit the branch stood at before it.
    if before and set(before) != {"0"}:
        try:
            git("fetch", "--no-tags", "--depth=1", "origin", before)
            out = git("diff", "--name-only", before, "HEAD")
            return [line.strip() for line in out.splitlines() if line.strip()]
        except Exception as err:
            print("indexnow: could not compare with the state before the push (%s)." % err)
    # A run started by hand or by the nightly Library sync: the last commit.
    try:
        head = git("rev-parse", "HEAD").strip()
        git("fetch", "--no-tags", "--depth=2", "origin", head)
        out = git("diff", "--name-only", "HEAD~1", "HEAD")
        return [line.strip() for line in out.splitlines() if line.strip()]
    except Exception as err:
        print("indexnow: could not tell what changed (%s), sending the main pages." % err)
        return None


def find_key():
    """The key: the name of the one file in the top folder that is 32 letters and digits plus .txt."""
    names = [n for n in os.listdir(".") if re.fullmatch(r"[0-9a-f]{32}\.txt", n)]
    if len(names) != 1:
        return None
    with open(names[0], encoding="utf-8") as f:
        key = f.read().strip()
    return key if key == names[0][:-4] else None


def interviews_are_open():
    path = os.path.join("interviews", "_metadata.yml")
    if not os.path.exists(path):
        return True
    with open(path, encoding="utf-8") as f:
        return not re.search(r"^\s*draft:\s*true\b", f.read(), re.M)


def main():
    args = sys.argv[1:]
    dry = "--dry-run" in args
    if "--changed" in args:
        changed = [p for p in args[args.index("--changed") + 1].split(",") if p]
    else:
        changed = changed_files(os.environ.get("BEFORE", ""))

    key = find_key()
    if not key:
        print("indexnow: the key file is missing or does not match its name, nothing sent.")
        return
    urls = addresses_for(changed, interviews_are_open())
    if not urls:
        print("indexnow: no page changed, nothing to tell the search engines.")
        return
    payload = {
        "host": HOST,
        "key": key,
        "keyLocation": "%s/%s.txt" % (SITE, key),
        "urlList": [SITE + u for u in urls],
    }
    print("indexnow: %d page(s):" % len(urls))
    for u in urls:
        print("  " + SITE + u)
    if dry:
        return
    request = urllib.request.Request(
        ENDPOINT, data=json.dumps(payload).encode("utf-8"), method="POST",
        headers={"Content-Type": "application/json; charset=utf-8",
                 "User-Agent": "PopuliVerse-indexnow/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=60) as answer:
            print("indexnow: the search engines answered %s (200 or 202 means received)." % answer.status)
    except urllib.error.HTTPError as err:
        print("indexnow: the search engines answered %s %s. The site itself is fine." % (err.code, err.reason))
    except Exception as err:
        print("indexnow: could not reach the search engines (%s). The site itself is fine." % err)


if __name__ == "__main__":
    try:
        main()
    except Exception as err:  # never the reason a push fails
        print("indexnow: stopped (%s). The site itself is fine." % err)
    sys.exit(0)
