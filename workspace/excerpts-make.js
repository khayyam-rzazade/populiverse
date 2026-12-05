/* The files of Your Own Excerpts and of the Write-Up Kit (master plan, section
 * 18, stage 2, batch 8b, Parts D, E and F): the count table, the CSV files,
 * the BibTeX, the README, the blocks of the Word file and the project in the
 * exchange format of REFI-QDA (.qdpx). Plain functions with no page of their
 * own, so that node can test them (scripts/test_excerpts.js); excerpts.js and
 * kit.js draw the pages and call them.
 *
 * Everything a reader typed, and everything read from the Library, goes into
 * a file as text: a CSV cell never starts like a formula, the XML of the
 * .qdpx is escaped and holds no character XML forbids, and the Word file
 * takes text runs only. The Library's tags stay out of every file.
 */
(function (root) {
  "use strict";

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  // The six colours a code can have, as the style sheet draws them.
  var COLOURS = { moss: "#5A6B50", plum: "#5E1A37", slate: "#4A5F66", sand: "#C9B48A", rose: "#D29BB1", stone: "#8E8B83" };
  var COLOUR_NAMES = { moss: "Moss", plum: "Plum", slate: "Slate", sand: "Sand", rose: "Rose", stone: "Stone" };
  var LIBRARY = "https://populiverse.com/library/";
  var WORKSPACE = "https://populiverse.com/workspace/";
  var ROUND = { ta: "Titles and Abstracts", ft: "Full Texts" };
  var WORDS = { include: "Include", maybe: "Maybe", exclude: "Exclude", notfound: "Full Text Not Found" };

  function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function count(n, one, many) { return thousands(n) + " " + (n === 1 ? one : many); }
  function longDay(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    return m ? Number(m[3]) + " " + MONTHS[Number(m[2]) - 1] + " " + m[1] : String(iso || "");
  }
  function chars(s) { return Array.from(String(s)).length; }

  // The Library's own citation, and "How to Cite" of PopuliVerse as every file
  // of the kit carries it (E3).
  function cite(day) { return "Rzazade, Khayyam, ed. 2026–. PopuliVerse Library. " + LIBRARY + ". Accessed " + longDay(day) + "."; }
  function howToCite(day) { return "How to cite PopuliVerse: " + cite(day); }

  // A Library reference, which holds <i> and &amp;, as plain words.
  function plain(html) {
    return String(html || "").replace(/<[^>]*>/g, "")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#0?39;/g, "'").replace(/&amp;/g, "&")
      .replace(/\s+/g, " ").trim();
  }

  // ------------------------------------------------------------ CSV

  function cell(v) {
    var s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  // A CSV of the kit, with "How to Cite" in its last line, as the site's own
  // CSV files carry it.
  function csv(head, rows, day) {
    var lines = [head.map(cell).join(",")];
    rows.forEach(function (r) { lines.push(r.map(cell).join(",")); });
    if (day) lines.push("", cell(howToCite(day)));
    return "﻿" + lines.join("\r\n") + "\r\n";
  }

  // ------------------------------------------------------------ D3. the views

  // The works of a codebook, each once, in the order their first passage came.
  function worksOf(book) {
    var by = {}, list = [];
    (book.excerpts || []).forEach(function (e) {
      var key = e.source + ":" + e.ref;
      if (!by[key]) {
        by[key] = { key: key, source: e.source, ref: e.ref, reference: e.reference, short: e.short, doi: e.doi, year: e.year, excerpts: [] };
        list.push(by[key]);
      }
      by[key].excerpts.push(e);
    });
    return list;
  }

  // Every passage of each code, with its reference and page.
  function byCode(book) {
    var codes = book.codes || [];
    return codes.map(function (c) {
      return { code: c, excerpts: (book.excerpts || []).filter(function (e) { return e.codes.indexOf(c.id) >= 0; }) };
    });
  }

  // The count table: codes by work. A cell is the number of passages of that
  // work that carry that code.
  function countTable(book) {
    var codes = book.codes || [];
    var works = worksOf(book);
    var rows = works.map(function (w) {
      var n = codes.map(function (c) {
        return w.excerpts.filter(function (e) { return e.codes.indexOf(c.id) >= 0; }).length;
      });
      return { work: w, cells: n, passages: w.excerpts.length };
    });
    var totals = codes.map(function (c, i) { return rows.reduce(function (s, r) { return s + r.cells[i]; }, 0); });
    return { codes: codes, rows: rows, totals: totals, passages: (book.excerpts || []).length };
  }

  // The same table as rows for a CSV: one row for each work.
  function countRows(book) {
    var t = countTable(book);
    return {
      head: ["work", "from", "id", "reference"].concat(t.codes.map(function (c) { return c.name; })).concat(["passages"]),
      rows: t.rows.map(function (r) {
        return [r.work.short || r.work.reference, r.work.source === "work" ? "library" : "your library", r.work.ref, r.work.reference]
          .concat(r.cells).concat([r.passages]);
      })
    };
  }

  function codebookRows(book) {
    var works = {};
    (book.excerpts || []).forEach(function (e) {
      e.codes.forEach(function (id) { (works[id] = works[id] || {})[e.source + ":" + e.ref] = true; });
    });
    return {
      head: ["code", "definition", "colour", "passages", "works"],
      rows: (book.codes || []).map(function (c) {
        return [c.name, c.definition || "", COLOUR_NAMES[c.colour] || c.colour, c.n, Object.keys(works[c.id] || {}).length];
      })
    };
  }

  function excerptRows(book) {
    var names = {};
    (book.codes || []).forEach(function (c) { names[c.id] = c.name; });
    return {
      head: ["work", "reference", "doi", "page", "passage", "codes"],
      rows: (book.excerpts || []).map(function (e) {
        return [e.short || "", e.reference || "", e.doi || "", e.page || "", e.passage, e.codes.map(function (id) { return names[id]; }).filter(Boolean).join("; ")];
      })
    };
  }

  // ------------------------------------------------------------ F3. REFI-QDA

  // XML 1.0 takes no control character but tab, line feed and carriage
  // return, no lone surrogate and not U+FFFE or U+FFFF.
  function xmlSafe(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, " ")
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/g, function (m, before) { return (before || "") + "�"; });
  }
  function xmlText(s) {
    return xmlSafe(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function xmlAttr(s) {
    return xmlText(s).replace(/"/g, "&quot;").replace(/'/g, "&apos;").replace(/\t/g, "&#9;").replace(/\n/g, "&#10;").replace(/\r/g, "&#13;");
  }
  function stamp(iso) {
    var m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(String(iso || ""));
    return m ? m[1] + "T" + m[2] + "Z" : null;
  }

  // The project as REFI-QDA 1.0 exchanges it: the works as text sources, each
  // with its reference, its abstract where the Library has one, and the
  // reader's passages with their pages; the codes with their definitions and
  // colours; and each coded passage as a selection of its source with its
  // codes. A selection runs from its first character to the one after its
  // last, counted in Unicode characters from 0, as the exporters of the
  // standard write it. No full text, and none of the Library's tags.
  //   opts: { title, user, day, at, abstracts: {id: text}, guid: function }
  function qdpx(book, opts) {
    var guid = opts.guid;
    var at = stamp(opts.at) || (opts.day + "T00:00:00Z");
    var user = guid();
    var codeGuid = {};
    (book.codes || []).forEach(function (c) { codeGuid[c.id] = guid(); });
    var files = {};
    var out = ['<?xml version="1.0" encoding="utf-8"?>',
      '<Project xmlns="urn:QDA-XML:project:1.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"' +
      ' xsi:schemaLocation="urn:QDA-XML:project:1.0 http://schema.qdasoftware.org/versions/Project/v1.0/Project.xsd"' +
      ' name="' + xmlAttr(opts.title || "Untitled") + '" origin="PopuliVerse Workspace" creatingUserGUID="' + user + '" creationDateTime="' + at + '">',
      '  <Users>', '    <User guid="' + user + '" name="' + xmlAttr(opts.user || "Reader") + '"/>', '  </Users>'];
    if ((book.codes || []).length) {
      out.push("  <CodeBook>", "    <Codes>");
      book.codes.forEach(function (c) {
        var head = '      <Code guid="' + codeGuid[c.id] + '" name="' + xmlAttr(c.name) + '" isCodable="true" color="' + (COLOURS[c.colour] || "#8E8B83") + '"';
        out.push(c.definition ? head + "><Description>" + xmlText(c.definition) + "</Description></Code>" : head + "/>");
      });
      out.push("    </Codes>", "  </CodeBook>");
    }
    var works = worksOf(book);
    var selections = 0;
    if (works.length) {
      out.push("  <Sources>");
      works.forEach(function (w) {
        var sg = guid(), fg = guid();
        var text = "";
        var marks = [];
        function put(s) { text += s; }
        put(xmlSafe(w.reference || w.short || "") + "\n");
        var abs = w.source === "work" && opts.abstracts ? opts.abstracts[w.ref] : "";
        if (abs) put("\nAbstract\n" + xmlSafe(plain(abs)) + "\n");
        put("\nPassages\n");
        w.excerpts.forEach(function (e) {
          put("\n" + (e.page ? "p. " + xmlSafe(e.page) : "No page given") + "\n");
          var start = chars(text);
          put(xmlSafe(e.passage));
          var end = chars(text);
          put("\n");
          if (e.codes.length) marks.push({ e: e, start: start, end: end });
        });
        files["sources/" + fg + ".txt"] = text;
        var name = w.short || w.reference || "Untitled";
        out.push('    <TextSource guid="' + sg + '" name="' + xmlAttr(name) + '" plainTextPath="internal://' + fg + '.txt" creatingUser="' + user + '" creationDateTime="' + at + '">');
        var doiLine = w.doi && String(w.reference || "").indexOf(w.doi) < 0 ? " https://doi.org/" + w.doi : "";
        out.push("      <Description>" + xmlText((w.reference || "") + doiLine) + "</Description>");
        marks.forEach(function (m) {
          selections++;
          var made = stamp(m.e.created_at) || at;
          out.push('      <PlainTextSelection guid="' + guid() + '" name="' + xmlAttr(name + (m.e.page ? ", p. " + m.e.page : "")) +
            '" startPosition="' + m.start + '" endPosition="' + m.end + '" creatingUser="' + user + '" creationDateTime="' + made + '">');
          m.e.codes.forEach(function (id) {
            if (!codeGuid[id]) return;
            out.push('        <Coding guid="' + guid() + '" creatingUser="' + user + '" creationDateTime="' + made + '"><CodeRef targetGUID="' + codeGuid[id] + '"/></Coding>');
          });
          out.push("      </PlainTextSelection>");
        });
        out.push("    </TextSource>");
      });
      out.push("  </Sources>");
    }
    out.push("  <Description>" + xmlText("Made with the Excerpts of the PopuliVerse Workspace on " + longDay(opts.day) + ". " + howToCite(opts.day)) + "</Description>");
    out.push("</Project>");
    files["project.qde"] = out.join("\n") + "\n";
    return { files: files, sources: works.length, selections: selections };
  }

  // ------------------------------------------------------------ E. the kit

  // The search strings as typed, each with the Library's count and date.
  function searchLines(searches) {
    return (searches || []).map(function (s) {
      var day = longDay(s.day || s.created_at);
      if (s.kind === "project") return "Search " + s.n + ", " + day + ": the works of the project (" + count(s.found, "work", "works") + ").";
      if (s.kind === "shelf") return "Search " + s.n + ", " + day + ": the works on the shelf (" + count(s.found, "work", "works") + ").";
      var bits = ["Search " + s.n + ", " + day + ": the PopuliVerse Library" +
        (s.lib_count ? " (" + thousands(s.lib_count) + " works, updated " + longDay(s.lib_updated) + ")" : "") + "."];
      bits.push(s.words ? "Typed in the box: " + s.words : "Nothing typed in the box.");
      if (s.filters) bits.push("Filters: " + s.filters);
      bits.push(count(s.found, "work", "works") + " found.");
      if (s.address) bits.push("The view: " + s.address);
      // Each on a line of its own: what was typed runs to the end of its line
      // and nothing follows it, so that the string can be read off exactly
      // (Fable's check of batch 8b, M8).
      return bits.join("\n");
    });
  }

  function agreementLines(compares) {
    var out = [];
    ["ta", "ft"].forEach(function (r) {
      var x = compares && compares[r];
      if (!x) return;
      var share = x.share === null || x.share === undefined ? "not defined" : (Math.round(x.share * 1000) / 10).toFixed(1) + "%";
      var sc = function (v) { return v === null || v === undefined ? "not defined" : Number(v).toFixed(2); };
      out.push(ROUND[r] + ": " + count(x.works, "work", "works") + ", the same verdict on " + thousands(x.same) + " (" + share + "). Cohen's kappa " +
        sc(x.kappa) + ". Krippendorff's alpha " + sc(x.alpha) + ". " + count(x.differ || 0, "difference", "differences") + ".");
    });
    return out;
  }

  // The blocks of the Word file, made only of what the project holds. A part
  // the project does not have is left out, never filled (E1).
  function kitBlocks(k) {
    var b = [];
    if (k.project.question) b.push({ small: "The question: " + k.project.question });
    if (k.methods) b.push({ heading: "Methods", level: 1 }, { text: k.methods });
    if (k.figure) {
      b.push({ heading: "Review Flow Figure", level: 1 },
        { image: { bytes: k.figure.png, width: k.figure.width, height: k.figure.height } },
        { small: "Figure. " + k.figure.title + ". After the PRISMA 2020 flow diagram (Page et al. 2021, BMJ 372: n71). Every number comes from the decisions kept in the Workspace." });
    }
    var agree = agreementLines(k.compares);
    if (agree.length) {
      b.push({ heading: "Agreement of the Two Screeners", level: 1 });
      agree.forEach(function (l) { b.push({ text: l }); });
    }
    var searches = searchLines(k.searches);
    if (searches.length) {
      b.push({ heading: "The Searches, as Typed", level: 1 });
      searches.forEach(function (l) { b.push({ text: l }); });
    }
    if (k.criteria) b.push({ heading: "The Criteria", level: 1 }, { text: k.criteria });
    if (k.reasons && k.reasons.length) {
      b.push({ heading: "Reasons for Exclusion", level: 1 },
        { table: { head: ["Reason", "Reports excluded"], rows: k.reasons.map(function (r) { return [r[0], thousands(r[1])]; }) } });
    }
    if (k.included && k.included.length) {
      b.push({ heading: "Included Works (" + thousands(k.included.length) + ")", level: 1 });
      k.included.forEach(function (w) { b.push({ text: w.reference + (w.doi && w.reference.indexOf(w.doi) < 0 ? " https://doi.org/" + w.doi : "") }); });
    }
    if (k.book && (k.book.codes || []).length) {
      var cb = codebookRows(k.book);
      b.push({ heading: "Codebook", level: 1 },
        { table: { head: ["Code", "Definition", "Passages", "Works"], rows: cb.rows.map(function (r) { return [r[0], r[1], thousands(r[3]), thousands(r[4])]; }) } });
    }
    if (k.log && (k.log.entries || []).length) {
      b.push({ heading: "Research Log", level: 1 },
        { table: { head: ["Date", "What happened"], rows: k.log.rows } });
    }
    b.push({ heading: "How to Cite", level: 1 }, { text: howToCite(k.day) });
    return b;
  }

  // The included works: the reference, as the Library gives it, and what a
  // spreadsheet needs. Never the Library's tags.
  function includedRows(list) {
    return {
      head: ["library_id", "reference", "doi", "year", "journal", "type"],
      rows: (list || []).map(function (w) { return [w.id, w.reference, w.doi || "", w.year || "", w.journal || "", w.type || ""]; })
    };
  }

  // The Library's own BibTeX of each work, with only the fields of a
  // reference: anything like keywords, notes or tags is left out (F2).
  var BIB_KEEP = /^(author|editor|title|booktitle|journal|year|volume|number|pages|publisher|address|edition|series|isbn|issn|doi|url|month|chapter|school|institution|type|howpublished)$/i;
  function bibtex(list, day) {
    var out = ["@comment{" + howToCite(day).replace(/[{}]/g, "") + "}"];
    (list || []).forEach(function (w) {
      if (!w.bibtex) return;
      var lines = String(w.bibtex).split("\n");
      var kept = [];
      var skipping = false, depth = 0;
      lines.forEach(function (l, i) {
        if (i === 0 || /^\s*}\s*$/.test(l) && i === lines.length - 1) { kept.push(l); return; }
        var m = /^\s*([A-Za-z_-]+)\s*=/.exec(l);
        if (m && depth <= 0) skipping = !BIB_KEEP.test(m[1]);
        depth += (l.match(/{/g) || []).length - (l.match(/}/g) || []).length;
        if (!skipping) kept.push(l);
      });
      out.push(kept.join("\n").replace(/,(\s*\n})$/, "$1"));
    });
    return out.join("\n\n") + "\n";
  }

  function decisionRows(k) {
    return {
      head: ["library_id", "reference", "year", "search", "titles_and_abstracts", "full_text", "reason"],
      rows: (k.decisions || []).map(function (d) {
        return [d.id, d.reference, d.year || "", d.search, d.ta ? WORDS[d.ta] : "", d.ft ? WORDS[d.ft] : "", d.reason || ""];
      })
    };
  }

  // The files of the zip for deposit, but the Word file and the figure, which
  // the page makes. Each holds "How to Cite" (E3). The passages are left out
  // unless the reader ticked for them, since they are other authors' words.
  function kitFiles(k) {
    var day = k.day;
    var files = {};
    var names = [];
    function put(name, text, what) { files[name] = text; names.push([name, what]); }
    names.push(["writeup-kit.docx", "the Word file, with every part this project holds"]);
    if (k.figure) {
      names.push(["review-flow-figure.png", "the Review Flow Figure, as a picture"]);
      names.push(["review-flow-figure.svg", "the same figure, as a drawing that can be enlarged"]);
    }
    if (k.included && k.included.length) {
      var inc = includedRows(k.included);
      put("included-works.csv", csv(inc.head, inc.rows, day), "the " + count(k.included.length, "included work", "included works") + ", with reference, DOI, year, journal and type");
      put("included-works.bib", bibtex(k.included, day), "the same works in BibTeX, as the Library gives them");
    }
    if (k.decisions && k.decisions.length) {
      var dec = decisionRows(k);
      put("decisions.csv", csv(dec.head, dec.rows, day), "every work screened, with the decision that stands in each round and the reason");
    }
    if (k.book && (k.book.codes || []).length) {
      var cb = codebookRows(k.book);
      put("codebook.csv", csv(cb.head, cb.rows, day), "the codes, with their definitions and how many passages and works carry each");
    }
    var searches = searchLines(k.searches);
    if (searches.length) {
      put("search-strings.txt", searches.join("\n\n") + "\n\n" + howToCite(day) + "\n", "the searches of the Library as typed, with the Library's count and date");
    }
    if (k.withExcerpts && k.book && (k.book.excerpts || []).length) {
      var ex = excerptRows(k.book);
      put("excerpts.csv", csv(ex.head, ex.rows, day), "the passages you kept, with their work, page and codes. They are other authors' words: deposit them only where you have the right to");
    }
    var lib = k.library && k.library.count
      ? "The PopuliVerse Library held " + thousands(k.library.count) + " works, updated " + longDay(k.library.updated) + "."
      : "";
    var readme = [
      "Write-Up Kit: " + (k.project.title || "Untitled"),
      "",
      "Made with the PopuliVerse Workspace on " + longDay(day) + ". " + lib,
      "",
      "The Files",
      ""
    ];
    names.forEach(function (n) { readme.push(n[0] + "  " + n[1] + "."); });
    readme.push("README.txt  this file.", "",
      "To Deposit It",
      "",
      "1. Sign in at https://zenodo.org and press New Upload.",
      "2. Add the files of this folder and give your own name as the creator.",
      "3. Describe it, choose a licence, and publish. Zenodo gives it a DOI.",
      "",
      "Nothing was sent anywhere when this kit was made.",
      (k.withExcerpts ? "The passages in excerpts.csv are other authors' words. Deposit them only where you have the right to.\n" : ""),
      howToCite(day));
    files["README.txt"] = readme.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
    return files;
  }

  // ------------------------------------------------------------ the Word file

  // The Word file of the kit, with the same typeface and quiet foot line as
  // the other Word files of the Workspace (tools.js), and the figure.
  var FONT = "Libre Baskerville";
  function wordDocument(docx, opts) {
    var P = docx.Paragraph, T = docx.TextRun;
    var AUTO = docx.LineRuleType ? docx.LineRuleType.AUTO : "auto";
    var kids = [new P({ text: opts.title || "Untitled", heading: docx.HeadingLevel.TITLE })];
    function cellOf(text, bold) {
      return new docx.TableCell({
        children: String(text === null || text === undefined ? "" : text).split("\n").map(function (line, i) {
          return new P({ children: [new T({ text: line, bold: !!bold, size: 19 })], spacing: i ? { before: 40 } : {} });
        }),
        margins: { top: 60, bottom: 60, left: 90, right: 90 }
      });
    }
    (opts.blocks || []).forEach(function (b) {
      if (b.heading) { kids.push(new P({ text: b.heading, heading: b.level === 1 ? docx.HeadingLevel.HEADING_1 : docx.HeadingLevel.HEADING_2 })); return; }
      if (b.image) {
        if (!b.image.bytes) return;
        var wide = Math.min(600, b.image.width || 600);
        var tall = Math.max(1, Math.round((b.image.height || 400) * wide / (b.image.width || 600)));
        kids.push(new P({ children: [new docx.ImageRun({ data: b.image.bytes, type: "png", transformation: { width: wide, height: tall } })], spacing: { before: 120, after: 80 } }));
        return;
      }
      if (b.table) {
        var rows = [new docx.TableRow({ children: b.table.head.map(function (c) { return cellOf(c, true); }), tableHeader: true })];
        b.table.rows.forEach(function (r) { rows.push(new docx.TableRow({ children: r.map(function (c) { return cellOf(c, false); }) })); });
        kids.push(new docx.Table({ rows: rows, width: { size: 100, type: docx.WidthType.PERCENTAGE } }));
        kids.push(new P({ text: "", spacing: { after: 160 } }));
        return;
      }
      if (b.small) { kids.push(new P({ children: [new T({ text: b.small, size: 18, color: "4A4A4A" })], spacing: { after: 160 } })); return; }
      String(b.text || "").split("\n").forEach(function (line) {
        kids.push(new P({ children: [new T({ text: line })], spacing: { after: 120 } }));
      });
    });
    if (opts.foot) kids.push(new P({ children: [new T({ text: opts.foot, size: 18, color: "4A4A4A" })], spacing: { before: 360 } }));
    var heading = function (size) {
      return { run: { font: FONT, color: "000000", bold: true, size: size }, paragraph: { spacing: { before: 240, after: 120, line: 276, lineRule: AUTO } } };
    };
    return new docx.Document({
      creator: "PopuliVerse Workspace",
      title: opts.title || "Untitled",
      styles: {
        default: {
          document: { run: { font: FONT, size: 21, color: "000000" }, paragraph: { spacing: { line: 300, lineRule: AUTO } } },
          title: { run: { font: FONT, color: "000000", size: 36 }, paragraph: { spacing: { after: 240, line: 276, lineRule: AUTO } } },
          heading1: heading(28),
          heading2: heading(24)
        }
      },
      sections: [{ children: kids }]
    });
  }

  var api = {
    COLOURS: COLOURS, COLOUR_NAMES: COLOUR_NAMES, WORKSPACE: WORKSPACE, cite: cite, howToCite: howToCite, longDay: longDay, plain: plain,
    csv: csv, cell: cell, worksOf: worksOf, byCode: byCode, countTable: countTable, countRows: countRows,
    codebookRows: codebookRows, excerptRows: excerptRows, qdpx: qdpx, xmlText: xmlText, xmlAttr: xmlAttr,
    searchLines: searchLines, agreementLines: agreementLines, kitBlocks: kitBlocks, kitFiles: kitFiles, includedRows: includedRows,
    bibtex: bibtex, decisionRows: decisionRows, wordDocument: wordDocument, chars: chars
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PVExcerptsMake = api;
})(typeof window !== "undefined" ? window : this);
