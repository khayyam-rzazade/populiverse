/* The Write-Up Kit (master plan, section 18, stage 2, batch 8b, Part E).
 *
 * One button in a project, "Make the Write-Up Kit". It makes, in the browser,
 * a Word file of only what the Workspace holds for the project: the methods
 * paragraph and the Research Log, the Review Flow Figure, the agreement
 * scores where two screened, the searches as typed, the criteria, the reasons
 * for exclusion with their counts, the included works and the codebook. A
 * part the project does not have is left out, never filled. And a zip "for
 * deposit" with the Word file, the figure as PNG and SVG, the included works
 * as CSV and BibTeX, the decisions and the codebook as CSV, the searches as
 * text and a README. Nothing is sent anywhere: the reader deposits the zip at
 * Zenodo under their own name. The passages stay out unless the reader ticks
 * for them, since they are other authors' words.
 *
 * The words, the counts and the figure are those of the Screen tools
 * (screen.js), so that the kit says exactly what they say.
 */
(function () {
  "use strict";

  var W = window.PVW, T = window.PVTools, M = window.PVExcerptsMake;
  if (!W || !T || !T.kit || !T.register || !M) return;
  var api = W.api, h = W.h, add = W.add, clear = W.clear, message = W.message;
  var PAGES = W.PAGES, BASE = W.BASE;
  var K = T.kit;

  var NAME = "Write-Up Kit";
  var LEDE = "A Word file of what your project holds, and a folder ready to deposit at Zenodo.";

  function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function count(n, one, many) { return thousands(n) + " " + (n === 1 ? one : many); }

  function kitTool(me, state) {
    var body = K.toolPage(me, NAME, LEDE);
    K.waiting(body);
    if (!state.p) {
      W.projects().then(function (list) {
        clear(body);
        if (!list.length) {
          add(body, message("A kit is made from a project. Make one first.", null),
            h("p", null, h("a", { class: "pv-ws-btn is-main", href: PAGES.projects + "?new=1", text: "Make a Project" })));
          return;
        }
        add(body, h("section", { class: "pv-ws-section" }, h("h3", { class: "pv-ws-h", text: "Which Project?" }),
          h("ul", { class: "pv-ws-scr-list" }, list.map(function (p) {
            return h("li", { class: "pv-ws-scr-item" }, h("a", { class: "pv-ws-scr-item-t", href: PAGES.tools + "?tool=kit&p=" + encodeURIComponent(p.id), text: p.title }));
          }))));
      });
      return;
    }
    gather(me, state.p).then(function (k) { draw(me, body, k); }, function (r) {
      clear(body);
      add(body, message(r && r.status === 404 ? "That project is not there, or it is not yours to open." : "The kit could not be gathered just now. Please try again.", "error"));
    });
  }

  // ------------------------------------------------------------ what the project holds

  var listJob = null, textJob = null;
  function libraryList() {
    if (!listJob) {
      listJob = fetch(BASE + "../library/library-list.json", { credentials: "same-origin" })
        .then(function (r) { if (!r.ok) throw new Error("list"); return r.json(); })
        .catch(function () { listJob = null; return { meta: {}, entries: [] }; });
    }
    return listJob;
  }
  function libraryText() {
    if (!textJob) {
      textJob = fetch(BASE + "../library/library-text.json", { credentials: "same-origin" })
        .then(function (r) { if (!r.ok) throw new Error("text"); return r.json(); })
        .then(function (d) { return (d && d.text) || {}; })
        .catch(function () { textJob = null; return {}; });
    }
    return textJob;
  }

  function fail(r) { var e = new Error("kit"); e.status = r && r.status; throw e; }

  function gather(me, pid) {
    var S = window.PVScreen;
    return Promise.all([api("/api/projects/" + encodeURIComponent(pid)), api("/api/screens"), api("/api/codebooks"), libraryList()])
      .then(function (r) {
        if (!r[0].ok) fail(r[0]);
        var project = r[0].data.project;
        var lib = r[3];
        var by = {};
        (lib.entries || []).forEach(function (e) { by[e.id] = e; });
        var s = r[1].ok ? (r[1].data.own || []).filter(function (x) { return x.project_id === pid; })[0] : null;
        var b = r[2].ok ? (r[2].data.codebooks || []).filter(function (x) { return x.project_id === pid; })[0] : null;
        var jobs = [
          s && S ? api("/api/screens/" + encodeURIComponent(s.id)) : Promise.resolve(null),
          s && S ? api("/api/screens/" + encodeURIComponent(s.id) + "/log") : Promise.resolve(null),
          b ? api("/api/codebooks/" + encodeURIComponent(b.id)) : Promise.resolve(null)
        ];
        return Promise.all(jobs).then(function (x) {
          var d = x[0] && x[0].ok && x[0].data.role === "owner" ? x[0].data : null;
          // The Library's texts, a large file, hold the BibTeX of each work.
          // They are loaded only where the screening has included works, the
          // one part of the kit that needs them (Fable's check of 8b, M5).
          var included = d ? (d.inFullText || []).filter(function (id) { return d.final.ft[id] && d.final.ft[id].verdict === "include"; }) : [];
          return (included.length ? libraryText() : Promise.resolve({})).then(function (text) { return [x, d, included, text]; });
        }).then(function (got) {
          var x = got[0], d = got[1], included = got[2], text = got[3];
          var k = { day: K.today(), project: { id: project.id, title: project.title, question: project.question }, library: lib.meta || {} };
          var log = d && x[1] && x[1].ok ? x[1].data : null;
          if (d) {
            var entries = (log && log.entries) || [];
            var c = S.flowCounts(d);
            var joined = entries.filter(function (e) { return e.kind === "joined"; }).slice(-1)[0];
            var names = { owner: me.name || "The owner", second: joined ? joined.data.name : (d.second ? d.second.name : "") };
            k.screening = d;
            k.counts = c;
            k.methods = S.methodsWords(d, entries, me);
            k.log = { entries: entries, rows: entries.map(function (e) { return [K.dayWords(String(e.at).slice(0, 10)) + ", " + String(e.at).slice(11, 16) + " UTC", S.entryWords(e, names)]; }) };
            var compares = { ta: null, ft: null };
            entries.forEach(function (e) { if (e.kind === "compare") compares[e.data.round] = e.data; });
            k.compares = compares;
            k.searches = d.sources || [];
            k.criteria = d.screening.criteria || "";
            k.reasons = Object.keys(c.reasons).sort(function (a, b) { return c.reasons[b] - c.reasons[a] || (a < b ? -1 : 1); })
              .map(function (why) { return [why, c.reasons[why]]; });
            var titles = {};
            d.works.forEach(function (w) { titles[w[0]] = w; });
            k.included = included.map(function (id) {
              var e = by[id];
              return e
                ? { id: id, reference: M.plain(e.citation), doi: e.doi || "", year: e.year || "", journal: e.container || "", type: String(e.type || "").replace(/^type:/, ""), bibtex: (text[id] || {}).bibtex || "" }
                : { id: id, reference: (titles[id] || [])[1] || id, doi: "", year: (titles[id] || [])[2] || "", journal: "", type: "", bibtex: "" };
            });
            k.decisions = d.works.map(function (w) {
              var ta = d.final.ta[w[0]], ft = d.final.ft[w[0]];
              return { id: w[0], reference: w[1], year: w[2], search: w[3], ta: ta ? ta.verdict : "", ft: ft ? ft.verdict : "", reason: (ft && ft.reason) || "" };
            });
          }
          if (x[2] && x[2].ok) k.book = { codes: x[2].data.codes || [], excerpts: x[2].data.excerpts || [] };
          return k;
        });
      });
  }

  // ------------------------------------------------------------ the page

  function draw(me, body, k) {
    clear(body);
    var parts = [
      [!!k.methods, "The methods paragraph and the Research Log"],
      [!!k.screening, "The Review Flow Figure"],
      [!!(k.compares && (k.compares.ta || k.compares.ft)), "The agreement scores of the two screeners"],
      [!!(k.searches && k.searches.length), "The searches, as typed"],
      [!!k.criteria, "The criteria"],
      [!!(k.reasons && k.reasons.length), "The reasons for exclusion, with their counts"],
      [!!(k.included && k.included.length), k.included && k.included.length ? "The " + count(k.included.length, "included work", "included works") : "The included works"],
      [!!(k.book && k.book.codes.length), "The codebook"]
    ];
    var has = parts.filter(function (p) { return p[0]; });
    var tick = h("input", { type: "checkbox", id: "pv-kit-ex" });
    var passages = k.book ? k.book.excerpts.length : 0;
    var said = K.says();
    var word = h("button", { class: "pv-ws-btn", type: "button", onclick: function () { make(false); } }, "Download the Word File");
    var zip = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () { make(true); } }, "Download the Kit for Deposit");

    function make(whole) {
      word.disabled = zip.disabled = true;
      said.textContent = whole ? "Making the kit…" : "Making the Word file…";
      k.withExcerpts = tick.checked;
      build(k).then(function (files) {
        word.disabled = zip.disabled = false;
        var name = K.fileName("writeup-kit-" + (k.project.title || ""), whole ? ".zip" : ".docx");
        if (whole) {
          return window.PVExcerpts.withZip().then(function (z) {
            var bytes = {};
            Object.keys(files).forEach(function (f) { bytes[f] = typeof files[f] === "string" ? z.strToU8(files[f]) : files[f]; });
            K.saveBlob(new Blob([z.zipSync(bytes, { level: 6 })], { type: "application/zip" }), name);
            K.saying(said, "Downloaded: " + count(Object.keys(files).length, "file", "files"));
          });
        }
        K.saveBlob(new Blob([files["writeup-kit.docx"]], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), name);
        K.saying(said, "Downloaded");
      }).catch(function () {
        word.disabled = zip.disabled = false;
        said.textContent = "The kit could not be made just now. Please try again.";
      });
    }

    add(body,
      h("p", { class: "pv-ws-small pv-ws-noprint" }, h("a", { href: PAGES.projects + "?p=" + encodeURIComponent(k.project.id), text: "Back to the Project" })),
      h("h2", { class: "pv-ws-scr-title", text: k.project.title || "Untitled" }),
      h("section", { class: "pv-ws-section pv-kit" },
        h("h3", { class: "pv-ws-h", text: "What the Kit Holds" }),
        has.length
          ? h("ul", { class: "pv-kit-parts" }, has.map(function (p) { return h("li", { text: p[1] }); }))
          : h("p", null, "This project holds nothing to write up yet. Screen its works or keep passages first."),
        has.length < parts.length ? h("p", { class: "pv-ws-small", text: "What the project does not have is left out, never filled." }) : null,
        passages ? h("p", { class: "pv-kit-tick" }, h("label", { for: "pv-kit-ex" }, tick,
          " Add your " + count(passages, "passage", "passages") + " to the kit"),
          h("span", { class: "pv-ws-small", text: " Passages are other authors' words. Deposit them only where you have the right to." })) : null,
        has.length ? h("p", { class: "pv-ws-tool-row" }, zip, word, said) : null),
      h("section", { class: "pv-ws-section pv-kit-zenodo" },
        h("h3", { class: "pv-ws-h", text: "To Deposit It at Zenodo" }),
        h("ol", null,
          h("li", null, "Sign in at zenodo.org and press New Upload."),
          h("li", null, "Add the files of the kit and give your own name as the creator."),
          h("li", null, "Describe it, choose a licence, and publish. Zenodo gives it a DOI.")),
        h("p", { class: "pv-ws-small", text: "The kit is made in your browser. Nothing is sent anywhere." })));
  }

  // The files of the kit: the Word file and the figure are made here, the
  // rest by excerpts-make.js.
  function build(k) {
    var figure = k.screening ? drawFigure(k) : Promise.resolve(null);
    return figure.then(function (fig) {
      k.figure = fig;
      var files = M.kitFiles(k);
      return withDocx().then(function (docx) {
        var doc = M.wordDocument(docx, {
          title: "Write-Up Kit: " + (k.project.title || "Untitled"),
          blocks: M.kitBlocks(k),
          foot: "Made with the Write-Up Kit of the PopuliVerse Workspace on " + K.longDay() + ". " + M.WORKSPACE
        });
        return docx.Packer.toBlob(doc).then(function (blob) { return blob.arrayBuffer(); }).then(function (buf) {
          files["writeup-kit.docx"] = new Uint8Array(buf);
          if (fig) {
            files["review-flow-figure.png"] = fig.png;
            files["review-flow-figure.svg"] = fig.svg;
          }
          return files;
        });
      });
    });
  }

  // The Review Flow Figure, as the Review Flow Figure tool draws it, with its
  // title, source line, day and the Library's How to Cite on itself.
  function drawFigure(k) {
    var PV = window.PVData, S = window.PVScreen;
    if (!PV || !PV.figure || !PV.figurePng || !S) return Promise.resolve(null);
    var d = k.screening, c = k.counts;
    var holder = h("div", { class: "pv-ws-scr-figure", style: "position:absolute;left:-20000px;top:0;width:1120px", "aria-hidden": "true" });
    document.body.appendChild(holder);
    var desc = S.flowDescription(d, c);
    var make = function () {
      return { title: desc.title, lines: desc.lines, notes: desc.notes, sources: desc.sources, cite: desc.cite, host: holder,
        chart: function (box, inner) { return S.diagram(box, inner, d, c); } };
    };
    return PV.figure(make()).then(function (svg) {
      return PV.figurePng(make).then(function (png) {
        holder.remove();
        var raw = atob(png.picture.split(",")[1]);
        var bytes = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        return { svg: '<?xml version="1.0" encoding="UTF-8"?>\n' + svg.text, png: bytes, width: png.width, height: png.height, title: desc.title };
      });
    }).catch(function () { holder.remove(); return null; });
  }

  var docxJob = null;
  function withDocx() {
    if (window.docx) return Promise.resolve(window.docx);
    if (!docxJob) {
      docxJob = new Promise(function (done, failed) {
        var s = document.createElement("script");
        s.src = BASE + "vendor/docx.js";
        s.onload = function () { window.docx ? done(window.docx) : failed(new Error("docx")); };
        s.onerror = function () { docxJob = null; failed(new Error("docx")); };
        document.head.appendChild(s);
      });
    }
    return docxJob;
  }

  T.register([
    { id: "kit", name: NAME, icon: "kit", group: "review",
      line: "A Word file of your project, and a folder ready to deposit at Zenodo.", open: kitTool }
  ]);
})();
