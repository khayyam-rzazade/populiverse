#!/usr/bin/env python3
"""Publication day of an issue of PopuliVerse Commentary.

Until its day an issue stands in a folder whose name ends in "-draft", for
example commentary/2027-1-draft. Git leaves such a folder out, so nobody can
read the issue on GitHub, and the live site does not name it. The preview on
this computer shows it as it will be.

On the day, in the Terminal:

    cd ~/populiverse && python3 scripts/publish_commentary.py

The script looks at the issue first: the DOI, the PDF, the pages. If something
is missing it says what, and changes nothing. If all is there it asks once, and
on "yes" it takes "-draft" away from the folder's name. That is all it does: it
sends nothing anywhere. The issue goes live with the next push in GitHub
Desktop, and the Commentary page, Home and the other pages change by themselves.

    python3 scripts/publish_commentary.py --check

only looks, at any time.

Only Python's own parts are used, nothing to install.
"""

import datetime
import hashlib
import os
import re
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_front as front  # noqa: E402  (it reads the file issue.yml)

# Copies of an issue's PDF that were made for the tests only: their DOI still
# stands in square brackets. None of them is ever published.
NOT_FINAL = {
    "0516e93331a27b8c5bc227b405608ce5ca39c29be849dabfeadd47f70ba29b21",  # 2027/1, 23 December 2026
}


def main():
    check_only = "--check" in sys.argv[1:]
    base = front.path("commentary")
    drafts = [n for n in sorted(os.listdir(base))
              if re.match(r"^\d{4}-\d+-draft$", n) and os.path.isdir(os.path.join(base, n))]
    if not drafts:
        sys.exit("No issue is in preparation: there is no folder in \"commentary\" whose name ends in \"-draft\".")
    if len(drafts) > 1:
        sys.exit("More than one issue is in preparation: %s. Keep one at a time." % ", ".join(drafts))
    name = drafts[0]
    folder, final = os.path.join(base, name), os.path.join(base, name[:-len("-draft")])

    wrong = []
    if os.path.exists(final):
        wrong.append("There is already a folder commentary/%s. A published issue is frozen." % os.path.basename(final))
    try:
        issue = [i for i in front.commentary_issues() if i["draft"]][0]
    except IndexError:
        sys.exit("The folder commentary/%s has no file issue.yml. Nothing was changed." % name)

    if not re.match(r"^10\.5281/zenodo\.\d+$", issue["doi"]):
        wrong.append("The DOI is not in yet. It goes into commentary/%s/issue.yml, line \"doi\"." % name)
    if not re.match(r"^\d{4}-\d\d-\d\d$", issue["date"]):
        wrong.append("The day of publication is missing in commentary/%s/issue.yml, line \"date\"." % name)
    pdf = os.path.join(folder, issue["pdf"])
    if not os.path.exists(pdf):
        wrong.append("The PDF is missing: commentary/%s/%s." % (name, issue["pdf"]))
    else:
        with open(pdf, "rb") as f:
            data = f.read()
        if not data.startswith(b"%PDF"):
            wrong.append("The file %s is not a PDF." % issue["pdf"])
        elif hashlib.sha256(data).hexdigest() in NOT_FINAL:
            wrong.append("The PDF is still the copy for the tests: it prints [DOI] in square brackets. The final PDF goes in its place.")

    print("PopuliVerse Commentary %s, %s: %d pieces, %s pages." % (issue["number"], issue["month"], len(issue["pieces"]), issue["pdf-pages"]))
    print("Day: %s. DOI: %s." % (issue["date"] or "none", issue["doi"] or "none"))
    if wrong:
        print("\nNot ready. Nothing was changed.")
        for w in wrong:
            print("- " + w)
        sys.exit(1)
    if check_only:
        print("\nAll is there. Nothing was changed.")
        return

    today = datetime.date.today().isoformat()
    if today != issue["date"]:
        print("\nMind: the issue says it is published on %s, and today is %s." % (issue["date"], today))
    if input("\nPublish it? Type yes and press Enter: ").strip().lower() != "yes":
        print("Nothing was changed.")
        return
    os.rename(folder, final)
    print("\nDone: the issue stands in commentary/%s." % os.path.basename(final))
    print("Now commit and push in GitHub Desktop. The site shows the issue a few minutes later.")


if __name__ == "__main__":
    main()
