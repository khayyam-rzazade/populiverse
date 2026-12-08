/* Get This in R, Python or Stata (master plan, section 18, stage 2, batch 8b,
 * Part F, the Open Exports).
 *
 * Under a view of the Library, a Data page's chart, the shelf, a screening and
 * the count table of the excerpts, one button opens a short script that loads
 * the same rows the reader sees, shown to copy and to download, in R, Python
 * or Stata. Each script names the day, the count on the page, what the rows
 * are, and how to cite them.
 *
 * Where the rows come from:
 *   - The Library's view: R and Python read the Library's own public file and
 *     keep the works of the view, which the script lists itself. The Library's
 *     tags stay out: the works only (reference, DOI, year, journal, type).
 *   - Everything else, and Stata always: the CSV the reader downloads beside
 *     the script, the same rows and columns the page made. Stata reads text
 *     files only, and a Data page works its rows out of nested files, which a
 *     script could only copy again by writing the page's own work out a second
 *     time in three languages.
 *
 * R uses base R, and jsonlite for the Library's file. Python uses pandas and
 * Python's own library. Stata uses import delimited, count and display.
 *
 * A Data page names its own CSV (spec.csvName): the CSV here and the scripts
 * then take that name, so the file of the page's own button and the file of
 * this box are one name, and the scripts read either. The page's own file
 * carries notes at its foot and a mark at its start for spreadsheets (a BOM),
 * so there the scripts read only the rows of the view and pass over the mark
 * (the check of the Data and About sections, 8 December 2026).
 *
 * Nothing from a reader or from the data stands in a script outside a comment,
 * and every comment is one line: no line break, and in Stata nothing that
 * opens or joins a comment. The only strings are the Library's ids, checked
 * one by one, the site's own address and a file name made of plain letters.
 */
(function (root) {
  "use strict";

  var LIBRARY_FILE = "https://populiverse.com/library/library-list.json";
  var ID = /^[A-Za-z0-9]{1,40}$/;
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function whole(n) { n = Math.floor(Number(n)); return n > 0 && isFinite(n) ? n : 0; }
  function count(n, unit) { return thousands(n) + " " + (n === 1 ? unit[0] : unit[1]); }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function longDay(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    return m ? Number(m[3]) + " " + MONTHS[Number(m[2]) - 1] + " " + m[1] : String(iso || "");
  }

  // The name of the page's own CSV, where the page gives one: plain small
  // letters, digits and dashes, then ".csv". Anything else is not used.
  function ownCsv(spec) {
    var n = String(spec.csvName || "");
    return /^[a-z0-9]+(?:-[a-z0-9]+)*\.csv$/.test(n) && n.length <= 104 ? n : "";
  }

  // A file name of plain letters, digits and dashes.
  function slug(s) {
    var t = String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
    return t || "populiverse";
  }

  // One line of a comment: every line break and control character becomes a
  // space. In Stata, a comment line must not open or close a block comment
  // (/* and */), nor join the next line to itself (///).
  function oneLine(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
  }
  function stataLine(s) {
    return oneLine(s).replace(/\/\*/g, "/ *").replace(/\*\//g, "* /")
      .replace(/\/{3,}/g, function (m) { return m.split("").join(" "); });
  }

  // A cell that starts like a formula is kept as text in a spreadsheet.
  function csvCell(v) {
    var s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csvText(head, rows) {
    var lines = [head.map(csvCell).join(",")];
    (rows || []).forEach(function (r) { lines.push(r.map(csvCell).join(",")); });
    return lines.join("\r\n") + "\r\n";
  }

  // The head of every script: what the rows are, the day, the count, the
  // view's own words, and how to cite.
  // The words for one row and for many: plain letters only, since they stand
  // in a string of the script.
  function units(spec) {
    var u = spec.unit || ["row", "rows"];
    return [String(u[0]).replace(/[^A-Za-z ]/g, "") || "row", String(u[1]).replace(/[^A-Za-z ]/g, "") || "rows"];
  }

  // The first two lines are always the site's own words: Python reads an
  // encoding from a comment on either of them, so nothing typed stands there.
  function headLines(spec, day) {
    var out = [
      "PopuliVerse: Get This in R, Python or Stata",
      "Made on " + longDay(day) + ". The page showed " + count(whole(spec.count), units(spec)) + ".",
      spec.what
    ];
    (spec.lines || []).forEach(function (l) { if (oneLine(l)) out.push(l); });
    if (spec.cite) out.push("How to cite: " + spec.cite);
    return out;
  }

  // A comment of the script on lines of at most 90 signs, each line marked
  // as a comment. A web address or a long word is never cut.
  function wrapped(text, mark, clean) {
    var words = clean(text).split(" "), out = [], line = "";
    words.forEach(function (w) {
      if (line && (line + " " + w).length > 90) { out.push(mark + line); line = w; }
      else line = line ? line + " " + w : w;
    });
    out.push(mark + line);
    return out;
  }

  // The Library's ids, each checked, written eight to a line.
  function idLines(ids, open, sep, close, indent) {
    var rows = [];
    for (var i = 0; i < ids.length; i += 8) rows.push(indent + ids.slice(i, i + 8).map(function (x) { return open + x + close; }).join(sep));
    return rows.join(sep.trim() + "\n");
  }

  function scripts(spec) {
    var day = /^\d{4}-\d{2}-\d{2}$/.test(String(spec.day || "")) ? spec.day : today();
    var own = ownCsv(spec);
    var base = own ? own.slice(0, -4) : slug(spec.file || spec.what) + "-" + day;
    var csvName = base + ".csv";
    var head = headLines(spec, day);
    var unitMany = units(spec)[1];
    // The count stands in a string of the script: a whole number, whatever
    // the page gives (Fable's check of 8b, M4).
    var shown = thousands(whole(spec.count));
    // With the page's own CSV, the scripts read this many rows and no more.
    var upTo = own ? whole(spec.count) : 0;
    var ownLine = "It reads the " + thousands(upTo) + " " + (upTo === 1 ? units(spec)[0] : unitMany) +
      " of the view. The page's own CSV has the same name, and the notes at its foot are not read." +
      // One name for every view of a page: a file of another view, saved earlier
      // in the same folder, would be read in its place, and the count below
      // would not tell (the Fable check of 8 December 2026).
      " Keep only this view's file in the folder. A file of the same name from another view would be read instead.";
    var ids = null;
    if (spec.library) ids = spec.library === "all" ? "all" : spec.library.filter(function (x) { return ID.test(String(x)); });

    // R
    var r = [].concat.apply([], head.map(function (l) { return wrapped(l, "# ", oneLine); }));
    if (ids) {
      r.push("#", "# Base R and jsonlite. The works come from the Library's own file, as the", "# page reads it. The Library's tags stay out.", "");
      // The file is read and the works kept in one statement, so that nothing
      // in the script holds the file with its tags (Fable's check of 8b, M2).
      r.push("library(jsonlite)", "", 'works <- fromJSON("' + LIBRARY_FILE + '")$entries[, c("id", "citation", "doi", "year", "container", "type")]');
      if (ids !== "all") {
        r.push("", "# The works of the view, in the order the page showed them.", "ids <- c(", idLines(ids, '"', ", ", '"', "  "), ")");
        r.push("works <- works[match(ids, works$id, nomatch = 0), ]");
      }
      r.push(
        'works$citation <- gsub("<[^>]+>", "", works$citation)',
        'works$citation <- gsub("&lt;", "<", gsub("&gt;", ">", works$citation, fixed = TRUE), fixed = TRUE)',
        'works$citation <- gsub("&amp;", "&", works$citation, fixed = TRUE)',
        'works$type <- sub("^type:", "", works$type)',
        'names(works) <- c("id", "reference", "doi", "year", "journal", "type")',
        "rownames(works) <- NULL",
        "",
        'cat(nrow(works), "' + unitMany + '. The page showed ' + shown + '.\\n")'
      );
    } else {
      r.push("#");
      r = r.concat(wrapped("Base R. Put this script and " + csvName + " in one folder, and run it there.", "# ", oneLine));
      if (own) r = r.concat(wrapped(ownLine, "# ", oneLine));
      r.push("");
      r.push('rows <- read.csv("' + csvName + '", encoding = "UTF-8", check.names = FALSE' + (own ? ", nrows = " + upTo : "") + ")");
      // Where R does not read the file as UTF-8 by itself (a computer set to
      // another language), the spreadsheet mark stays on the first column's
      // name. The line below takes it off, byte by byte, in any setting.
      if (own) r.push('names(rows)[1] <- sub("^\\xef\\xbb\\xbf", "", names(rows)[1], useBytes = TRUE)');
      r.push("", 'cat(nrow(rows), "' + unitMany + '. The page showed ' + shown + '.\\n")');
    }

    // Python
    var py = [].concat.apply([], head.map(function (l) { return wrapped(l, "# ", oneLine); }));
    if (ids) {
      py.push("#", "# pandas and Python's own library. The works come from the Library's own", "# file, as the page reads it. The Library's tags stay out.", "");
      py.push("import html", "import json", "import urllib.request", "", "import pandas as pd", "");
      py.push('with urllib.request.urlopen("' + LIBRARY_FILE + '") as f:',
        '    works = pd.DataFrame(json.load(f)["entries"])[["id", "citation", "doi", "year", "container", "type"]]', "");
      if (ids !== "all") {
        py.push("# The works of the view, in the order the page showed them.", "ids = [", idLines(ids, '"', ", ", '"', "    ") + ",", "]");
        py.push('works = pd.DataFrame({"id": ids}).merge(works, on="id", how="inner")');
      }
      py.push(
        'works["citation"] = works["citation"].str.replace(r"<[^>]+>", "", regex=True).map(html.unescape)',
        'works["type"] = works["type"].str.replace("type:", "", regex=False)',
        'works["year"] = works["year"].astype("Int64")',
        'works.columns = ["id", "reference", "doi", "year", "journal", "type"]',
        "",
        'print(len(works), "' + unitMany + '. The page showed ' + shown + '.")'
      );
    } else {
      py.push("#");
      py = py.concat(wrapped("pandas. Put this script and " + csvName + " in one folder, and run it there.", "# ", oneLine));
      if (own) py = py.concat(wrapped(ownLine, "# ", oneLine));
      py.push("");
      py.push("import pandas as pd", "", own
        ? 'rows = pd.read_csv("' + csvName + '", encoding="utf-8-sig", nrows=' + upTo + ')'
        : 'rows = pd.read_csv("' + csvName + '", encoding="utf-8")', "",
        'print(len(rows), "' + unitMany + '. The page showed ' + shown + '.")');
    }

    // Stata
    var st = [].concat.apply([], head.map(function (l) { return wrapped(l, "* ", stataLine); }));
    st.push("*");
    st = st.concat(wrapped("Put this do-file and " + csvName + " in one folder, and run it there.", "* ", stataLine));
    if (own) st = st.concat(wrapped(ownLine, "* ", stataLine));
    st.push("");
    st.push('import delimited using "' + csvName + '", clear varnames(1) encoding("utf-8") bindquotes(strict)');
    if (own) st.push("drop if _n > " + upTo);
    st.push("count", 'display "The page showed ' + shown + ' ' + unitMany + '."');

    return {
      r: r.join("\n") + "\n",
      python: py.join("\n") + "\n",
      stata: st.join("\n") + "\n",
      csv: csvText(spec.head || [], spec.rows || []),
      names: { r: base + ".R", python: base + ".py", stata: base + ".do", csv: csvName },
      fromLibrary: !!ids
    };
  }

  var api = { scripts: scripts, csvText: csvText, csvCell: csvCell, slug: slug, ownCsv: ownCsv, oneLine: oneLine, stataLine: stataLine, LIBRARY_FILE: LIBRARY_FILE };
  if (typeof module === "object" && module.exports) { module.exports = api; return; }

  // ------------------------------------------------------------ the panel

  var doc = root.document;
  function el(tag, attrs, kids) {
    var n = doc.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "onclick") n.addEventListener("click", attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (k) { if (k) n.appendChild(typeof k === "string" ? doc.createTextNode(k) : k); });
    return n;
  }
  function save(text, name, type) {
    var a = el("a", { href: URL.createObjectURL(new Blob([text], { type: type })), download: name });
    doc.body.appendChild(a);
    a.click();
    root.setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function copy(text, button, idle, done) {
    var after = function (ok) {
      button.textContent = ok ? done : "Select the script and copy it";
      root.setTimeout(function () { button.textContent = idle; }, 2000);
    };
    if (root.navigator.clipboard && root.navigator.clipboard.writeText) {
      root.navigator.clipboard.writeText(text).then(function () { after(true); }, function () { after(false); });
    } else after(false);
  }

  var LANGS = [["r", "R"], ["python", "Python"], ["stata", "Stata"]];
  var NOTES = {
    library: { r: "Base R and jsonlite. It reads the Library's own file itself.", python: "pandas and Python's own library. It reads the Library's own file itself." },
    csv: { r: "Base R. Download the CSV and keep it beside the script.", python: "pandas. Download the CSV and keep it beside the script." },
    stata: "Stata reads the CSV beside the do-file. Download the CSV and keep it beside it."
  };

  // The box under a row of buttons. `make` gives the spec (or a promise of it)
  // when the reader presses, so that it is the view of that moment.
  function panel(box, make, said) {
    box.textContent = "";
    box.appendChild(el("p", { class: "pv-get-said", role: "status", "aria-live": "polite", text: "Making the scripts…" }));
    Promise.resolve().then(make).then(function (spec) {
      box.textContent = "";
      if (!spec || !spec.count) {
        box.appendChild(el("p", { class: "pv-get-said", text: "This view holds nothing to load." }));
        return;
      }
      var made = scripts(spec);
      var lang = "r";
      var pre = el("pre", { class: "pv-get-code", tabindex: "0", "aria-label": "The script" });
      var note = el("p", { class: "pv-get-note" });
      var tabs = el("p", { class: "pv-get-tabs", role: "group", "aria-label": "Language" });
      var copyBtn = el("button", { type: "button", class: "pv-get-btn", text: "Copy the Script" });
      var saveBtn = el("button", { type: "button", class: "pv-get-btn", text: "Download the Script" });
      var csvBtn = el("button", { type: "button", class: "pv-get-btn", text: "Download the CSV" });
      function draw() {
        pre.textContent = made[lang];
        note.textContent = lang === "stata" ? NOTES.stata : NOTES[made.fromLibrary ? "library" : "csv"][lang];
        Array.prototype.forEach.call(tabs.children, function (b) {
          var on = b.getAttribute("data-lang") === lang;
          b.className = "pv-get-tab" + (on ? " is-on" : "");
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
      }
      LANGS.forEach(function (l) {
        tabs.appendChild(el("button", { type: "button", "data-lang": l[0], text: l[1], onclick: function () { lang = l[0]; draw(); } }));
      });
      copyBtn.addEventListener("click", function () { copy(made[lang], copyBtn, "Copy the Script", "Copied"); });
      saveBtn.addEventListener("click", function () { save(made[lang], made.names[lang], "text/plain;charset=utf-8"); });
      csvBtn.addEventListener("click", function () { save(made.csv, made.names.csv, "text/csv;charset=utf-8"); });
      box.appendChild(tabs);
      box.appendChild(pre);
      box.appendChild(note);
      box.appendChild(el("p", { class: "pv-get-row" }, [copyBtn, saveBtn, csvBtn]));
      draw();
    }, function () {
      box.textContent = "";
      box.appendChild(el("p", { class: "pv-get-said", text: "The scripts could not be made just now. Please try again." }));
    });
  }

  // One button that opens and closes the box. `place` is where the box goes:
  // after the row the button stands in, unless the page gives another place.
  function button(make, opts) {
    opts = opts || {};
    var box = el("div", { class: "pv-get", hidden: "", role: "region", "aria-label": "Get This in R, Python or Stata" });
    var b = el("button", { type: "button", class: opts.className || "pv-lib-link", text: "Get This in R, Python or Stata", "aria-expanded": "false" });
    b.addEventListener("click", function () {
      if (!box.parentNode) {
        var row = opts.after || b.parentNode;
        if (row && row.parentNode) row.parentNode.insertBefore(box, row.nextSibling);
      }
      var opening = box.hidden;
      box.hidden = !opening;
      b.setAttribute("aria-expanded", opening ? "true" : "false");
      if (opening) panel(box, make);
    });
    b.pvGetBox = box;
    return b;
  }

  root.PVGet = { scripts: scripts, button: button, panel: panel, csvText: csvText };

  // The Data pages: a chart's own row of tools takes the button.
  if (root.PVData) {
    root.PVData.getThis = function (tools, make) {
      if (!tools || tools.querySelector(".pv-get-open")) return tools;
      // A row drawn again for a new view: the box of the old view goes.
      var old = tools.nextElementSibling;
      if (old && old.classList.contains("pv-get")) old.remove();
      var b = button(make, { className: "pv-lib-link pv-get-open", after: tools });
      tools.appendChild(b);
      return tools;
    };
  }
})(typeof window !== "undefined" ? window : this);
