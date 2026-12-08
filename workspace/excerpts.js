/* Your Own Excerpts (master plan, section 18, stage 2, batch 8b, Part D), with
 * its two exports of Part F: the count table in R, Python or Stata, and the
 * project for MAXQDA, NVivo and ATLAS.ti (.qdpx).
 *
 * The reader picks a work (from the project, the shelf or the imported
 * library), pastes a short passage, gives its page and ticks codes of their
 * own. No PDF is ever taken or kept. Three views: by work, by code, and the
 * count table of codes by work. A passage goes to Write as a quotation with
 * its citation (write.js, Insert an Excerpt).
 *
 * Everything a person typed is put on the page as text, never as HTML.
 */
(function () {
  "use strict";

  var W = window.PVW, T = window.PVTools, M = window.PVExcerptsMake;
  if (!W || !T || !T.kit || !T.register || !M) return;
  var api = W.api, h = W.h, add = W.add, clear = W.clear, message = W.message;
  var PAGES = W.PAGES, plural = W.plural;
  var K = T.kit;

  var NAME = "Excerpts";
  var LEDE = "Keep short passages of the works you read, with their page, and code them with codes of your own.";
  var RIGHTS = "For short quotations you are entitled to use. No PDF is ever taken or kept.";
  var MAX = 2000;
  var COLOURS = [["moss", "Moss"], ["plum", "Plum"], ["slate", "Slate"], ["sand", "Sand"], ["rose", "Rose"], ["stone", "Stone"]];

  function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function count(n, one, many) { return thousands(n) + " " + (n === 1 ? one : many); }
  function chars(s) { return Array.from(String(s)).length; }
  function fold(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function doiOf(url) { var m = /^https?:\/\/(dx\.)?doi\.org\/(10\.\S+)$/i.exec(String(url || "")); return m ? decodeURIComponent(m[2]) : ""; }
  function chip(c) {
    return h("span", { class: "pv-ex-chip is-" + c.colour }, h("span", { class: "pv-ex-dot", "aria-hidden": "true" }), c.name);
  }
  function errorOf(r, words) { return (r && r.data && r.data.error) || words; }

  // ------------------------------------------------------------ the tool

  function excerptsTool(me, state) {
    var body = K.toolPage(me, NAME, LEDE);
    K.waiting(body);
    if (state.b) return openBook(me, body, state.b, state);
    api("/api/codebooks").then(function (r) {
      if (!r.ok) return trouble(body, r);
      if (state.p) {
        var hit = (r.data.codebooks || []).filter(function (b) { return b.project_id === state.p; })[0];
        if (hit) return openBook(me, body, hit.id, state);
        return start(me, body, state.p);
      }
      chooser(me, body, r.data);
    });
  }

  function trouble(body, r) {
    clear(body);
    add(body, message(r && r.status === 404 ? "That is not there, or it is not yours to open." : errorOf(r, "This could not be loaded. Please try again a little later."), "error"),
      h("p", null, h("a", { href: PAGES.tools + "?tool=excerpts", text: "All Your Excerpts" })));
  }

  // The codebook of a project: made the first time it is opened.
  function start(me, body, projectId) {
    api("/api/codebooks", { method: "POST", body: { project: projectId } }).then(function (r) {
      if (!r.ok) return trouble(body, r);
      location.replace(PAGES.tools + "?tool=excerpts&b=" + encodeURIComponent(r.data.id));
    });
  }

  function chooser(me, body, data) {
    clear(body);
    var books = data.codebooks || [];
    if (books.length) {
      var list = h("ul", { class: "pv-ws-scr-list" });
      books.forEach(function (b) {
        add(list, h("li", { class: "pv-ws-scr-item" },
          h("a", { class: "pv-ws-scr-item-t", href: PAGES.tools + "?tool=excerpts&b=" + encodeURIComponent(b.id), text: b.title || "Untitled" }),
          h("span", { class: "pv-ws-small", text: count(b.excerpts, "passage", "passages") + " · " + count(b.codes, "code", "codes")
            + (b.project_id ? "" : " · its project was deleted") })));
      });
      add(body, h("section", { class: "pv-ws-section" }, h("h3", { class: "pv-ws-h", text: "Your Excerpts, by Project" }), list));
    }
    var box = h("section", { class: "pv-ws-section pv-ws-scr-start" },
      h("h3", { class: "pv-ws-h", text: books.length ? "Excerpts for Another Project" : "Start for a Project" }),
      h("p", null, "Your codes belong to a project, so that each project keeps its own. Pick one."));
    add(body, box);
    W.projects().then(function (list) {
      var taken = {};
      books.forEach(function (b) { if (b.project_id) taken[b.project_id] = true; });
      list = list.filter(function (p) { return !taken[p.id]; });
      if (!list.length) {
        add(box, h("p", null, h("a", { class: "pv-ws-btn is-main", href: PAGES.projects + "?new=1", text: "Make a Project" })));
        return;
      }
      var pick = h("select", { class: "pv-ws-pick-s", id: "pv-ex-new", "aria-label": "The project" },
        h("option", { value: "", text: "Pick a project" }), list.map(function (p) { return h("option", { value: p.id, text: p.title }); }));
      var said = K.says();
      var go = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
        if (!pick.value) { said.textContent = "Please pick a project."; return; }
        go.disabled = true;
        start(me, body, pick.value);
      } }, "Start");
      add(box, h("p", { class: "pv-ws-tool-row" }, pick, go, said));
    });
  }

  function openBook(me, body, id, state) {
    api("/api/codebooks/" + encodeURIComponent(id)).then(function (r) {
      if (!r.ok) return trouble(body, r);
      var d = r.data;
      var project = d.codebook.projectId ? api("/api/projects/" + encodeURIComponent(d.codebook.projectId)) : Promise.resolve(null);
      project.then(function (p) {
        draw(me, body, d, p && p.ok ? p.data : null, state);
      });
    });
  }

  // ------------------------------------------------------------ one codebook

  // A question asked inside the page, as everywhere else in the Workspace (the
  // full check of 7 December 2026: Excerpts used the browser's own pop-up).
  // The control steps aside while it is asked; Keep It puts it back. The
  // keyboard stands on Keep It, so that Enter held a moment too long keeps
  // the passage (the Fable check of 7 December 2026).
  function askHere(el, words, yes, then, keep) {
    var row = el.parentNode;
    if (!row) return;
    var keepIt = h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { if (q.parentNode) row.replaceChild(el, q); if (keep) keep(); el.focus(); } }, "Keep It");
    var q = h("span", { class: "pv-ws-ask" }, words + " ",
      h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { if (q.parentNode) row.replaceChild(el, q); then(); } }, yes), " \u00b7 ",
      keepIt);
    row.replaceChild(q, el);
    keepIt.focus();
  }

  function draw(me, body, d, project, state) {
    var S = { view: ["code", "table"].indexOf(state.v) >= 0 ? state.v : "work", work: null, editing: null };
    var book = { codes: d.codes || [], excerpts: d.excerpts || [] };
    var codeBy = {};
    book.codes.forEach(function (c) { codeBy[c.id] = c; });
    var bookId = d.codebook.id;
    // After a change to the codes, their section stays open, so that the
    // next code can be added at once.
    // A redraw keeps the reader where they were on the page (the full check
    // of 7 December 2026: the views and the codes jumped back to the top).
    var reload = function (codesOpen) {
      api("/api/codebooks/" + encodeURIComponent(bookId)).then(function (r) {
        if (!r.ok) return;
        var y = window.scrollY;
        d = r.data;
        draw(me, body, d, project, { v: S.view, codes: !!codesOpen });
        window.scrollTo(0, y);
      });
    };
    try { history.replaceState(null, "", PAGES.tools + "?tool=excerpts&b=" + encodeURIComponent(bookId) + (S.view !== "work" ? "&v=" + S.view : "")); } catch (e) { /* ignore */ }

    clear(body);
    add(body,
      h("p", { class: "pv-ws-small pv-ws-noprint" },
        d.codebook.projectId ? h("a", { href: PAGES.projects + "?p=" + encodeURIComponent(d.codebook.projectId), text: "Back to the Project" }) : null),
      h("h2", { class: "pv-ws-scr-title", text: d.codebook.title || "Untitled" }),
      h("p", { class: "pv-ex-total" }, h("strong", { text: count(book.excerpts.length, "passage", "passages") }),
        " · " + count(book.codes.length, "code", "codes") + " · " + thousands(d.count) + " of " + thousands(d.limit) + " passages in your account"),
      keepBox(),
      codesBox(),
      viewsBox(),
      exportsBox(),
      h("p", { class: "pv-ws-project-foot" }, deleteBook()));

    // ---------------------------------------------------------- keep a passage

    function keepBox() {
      var sec = h("section", { class: "pv-ws-section pv-ex-keep" }, h("h3", { class: "pv-ws-h", text: "Keep a Passage" }));
      var chosen = h("div", { class: "pv-ex-work" });
      var find = h("input", { class: "pv-ws-in", type: "search", id: "pv-ex-find", placeholder: "An author or a few words of the title", autocomplete: "off" });
      var hits = h("ul", { class: "pv-ex-hits", "aria-live": "polite" });
      var passage = h("textarea", { class: "pv-ws-in pv-ex-passage", id: "pv-ex-passage", rows: "5", maxlength: String(MAX * 2) });
      var left = h("span", { class: "pv-ws-small", "aria-live": "polite" });
      var page = h("input", { class: "pv-ws-in pv-ex-page", id: "pv-ex-page", type: "text", maxlength: "40", placeholder: "12 or 12–14" });
      var ticks = h("div", { class: "pv-ex-ticks", role: "group", "aria-label": "Codes" });
      var said = K.says();
      var keep = h("button", { class: "pv-ws-btn is-main", type: "button" }, "Keep the Passage");

      function counter() {
        var n = chars(passage.value.trim());
        left.textContent = thousands(n) + " of " + thousands(MAX) + " characters";
        left.className = "pv-ws-small" + (n > MAX ? " is-over" : "");
      }
      passage.addEventListener("input", counter);
      counter();
      book.codes.forEach(function (c) {
        var box = h("input", { type: "checkbox", id: "pv-ex-t-" + c.id, value: c.id });
        add(ticks, h("label", { class: "pv-ex-tick", for: "pv-ex-t-" + c.id }, box, chip(c)));
      });
      if (!book.codes.length) add(ticks, h("span", { class: "pv-ws-small", text: "No code yet. Add codes below, then tick them here." }));

      function showWork() {
        clear(chosen);
        if (!S.work) {
          add(chosen, h("label", { for: "pv-ex-find", class: "pv-wc-label", text: "The work" }), find, hits);
          return;
        }
        add(chosen, h("p", { class: "pv-ex-chosen" }, h("span", { class: "pv-wc-label", text: "The work" }),
          h("span", { class: "pv-ex-chosen-t", text: S.work.reference }),
          h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { S.work = null; showWork(); find.focus(); } }, "Change")));
      }
      var timer = null;
      find.addEventListener("input", function () {
        window.clearTimeout(timer);
        timer = window.setTimeout(function () { look(find.value); }, 250);
      });
      function look(q) {
        clear(hits);
        var words = fold(q).trim();
        if (words.length < 2) return;
        worksMatching(project, words).then(function (groups) {
          clear(hits);
          var any = false;
          groups.forEach(function (g) {
            if (!g.items.length) return;
            any = true;
            add(hits, h("li", { class: "pv-ex-hits-g", text: g.name }));
            g.items.forEach(function (w) {
              add(hits, h("li", null, h("button", { class: "pv-ex-hit", type: "button", onclick: function () {
                S.work = w; find.value = ""; clear(hits); showWork(); passage.focus();
              } }, w.reference)));
            });
          });
          if (!any) add(hits, h("li", { class: "pv-ws-small", text: "No work of the project, the shelf or your imported library has these words." }));
        });
      }
      showWork();

      keep.addEventListener("click", function () {
        if (!S.work) { said.textContent = "Please pick the work first."; find.focus(); return; }
        if (!passage.value.trim()) { said.textContent = "Please paste the passage."; passage.focus(); return; }
        if (chars(passage.value.trim()) > MAX) { said.textContent = "A passage holds 2,000 characters at most."; return; }
        var codes = Array.prototype.filter.call(ticks.querySelectorAll("input"), function (b) { return b.checked; }).map(function (b) { return b.value; });
        keep.disabled = true;
        var w = S.work;
        api("/api/codebooks/" + encodeURIComponent(bookId) + "/excerpts", { method: "POST", body: {
          source: w.source, ref: w.ref, reference: w.reference, short: w.short, doi: w.doi, year: w.year,
          passage: passage.value, page: page.value, codes: codes
        } }).then(function (r) {
          keep.disabled = false;
          if (!r.ok) { said.textContent = errorOf(r, "The passage could not be kept."); return; }
          reload();
        });
      });

      add(sec, chosen,
        h("label", { for: "pv-ex-passage", class: "pv-wc-label", text: "The passage" }), passage,
        h("p", { class: "pv-ex-under" }, left, h("span", { class: "pv-ws-small pv-ex-rights", text: RIGHTS })),
        h("div", { class: "pv-ex-pagecodes" },
          h("div", null, h("label", { for: "pv-ex-page", class: "pv-wc-label", text: "Page" }), page),
          h("div", null, h("span", { class: "pv-wc-label", text: "Codes" }), ticks)),
        h("p", { class: "pv-ws-tool-row" }, keep, said));
      return sec;
    }

    // ---------------------------------------------------------- the codes

    function codesBox() {
      var sec = h("details", { class: "pv-ws-scr-sec pv-ex-codes" }, h("summary", null, h("span", { class: "pv-ws-scr-sec-t", text: "Your Codes (" + book.codes.length + " of " + d.codesLimit + ")" })));
      if (!book.codes.length || state.codes) sec.open = true;
      var list = h("ul", { class: "pv-ex-codelist" });
      book.codes.forEach(function (c) { add(list, codeRow(c)); });
      add(sec, list, newCode());
      return sec;
    }

    function colourPick(id, value) {
      var s = h("select", { id: id, class: "pv-ws-pick-s" });
      COLOURS.forEach(function (c) { add(s, h("option", { value: c[0], text: c[1], selected: c[0] === value })); });
      return s;
    }

    function newCode() {
      var name = h("input", { class: "pv-ws-in", id: "pv-ex-cname", maxlength: "80" });
      var def = h("input", { class: "pv-ws-in", id: "pv-ex-cdef", maxlength: "300" });
      var colour = colourPick("pv-ex-ccol", COLOURS[book.codes.length % COLOURS.length][0]);
      var said = K.says();
      var go = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
        if (!name.value.trim()) { said.textContent = "Please give the code a name."; name.focus(); return; }
        go.disabled = true;
        api("/api/codebooks/" + encodeURIComponent(bookId) + "/codes", { method: "POST", body: { name: name.value, definition: def.value, colour: colour.value } }).then(function (r) {
          go.disabled = false;
          if (!r.ok) { said.textContent = errorOf(r, "The code could not be added."); return; }
          reload(true);
        });
      } }, "Add the Code");
      return h("div", { class: "pv-ex-newcode" },
        h("h4", { class: "pv-ex-h4", text: "Add a Code" }),
        h("div", { class: "pv-ex-fields" },
          h("div", null, h("label", { for: "pv-ex-cname", class: "pv-wc-label", text: "Name" }), name),
          h("div", { class: "is-wide" }, h("label", { for: "pv-ex-cdef", class: "pv-wc-label", text: "Definition, in one line" }), def),
          h("div", null, h("label", { for: "pv-ex-ccol", class: "pv-wc-label", text: "Colour" }), colour)),
        h("p", { class: "pv-ws-tool-row" }, go, said));
    }

    function codeRow(c) {
      var li = h("li", { class: "pv-ex-code" });
      function show() {
        clear(li);
        var said = K.says();
        var others = book.codes.filter(function (x) { return x.id !== c.id; });
        var into = others.length ? h("select", { class: "pv-ws-pick-s", "aria-label": "Merge into" },
          h("option", { value: "", text: "Merge into…" }), others.map(function (x) { return h("option", { value: x.id, text: x.name }); })) : null;
        if (into) into.addEventListener("change", function () {
          if (!into.value) return;
          var target = codeBy[into.value], intoId = into.value;
          askHere(into, "Merge “" + c.name + "” into “" + target.name + "”? Its " + count(c.n, "passage", "passages") + " will carry “" + target.name + "”, and “" + c.name + "” goes.", "Yes, Merge", function () {
            api("/api/codes/" + encodeURIComponent(c.id) + "/merge", { method: "POST", body: { into: intoId } }).then(function (r) {
              if (!r.ok) { into.value = ""; said.textContent = errorOf(r, "The codes could not be merged."); return; }
              reload(true);
            });
          }, function () { into.value = ""; });
        });
        add(li,
          h("div", { class: "pv-ex-code-top" }, chip(c), h("span", { class: "pv-ws-small", text: count(c.n, "passage", "passages") })),
          c.definition ? h("p", { class: "pv-ex-def", text: c.definition }) : null,
          h("p", { class: "pv-ws-tool-row" },
            h("button", { class: "pv-ws-btn is-s", type: "button", onclick: edit }, "Change"),
            into,
            h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function (ev) {
              var words = c.n ? count(c.n, "passage carries", "passages carry") + " “" + c.name + "”. They stay, without it. Delete the code?" : "Delete the code “" + c.name + "”?";
              askHere(ev.currentTarget, words, "Yes, Delete", function () {
                api("/api/codes/" + encodeURIComponent(c.id), { method: "DELETE" }).then(function (r) {
                  if (!r.ok) { said.textContent = errorOf(r, "The code could not be deleted."); return; }
                  reload(true);
                });
              });
            } }, "Delete"),
            said));
      }
      function edit() {
        clear(li);
        var name = h("input", { class: "pv-ws-in", value: c.name, maxlength: "80", "aria-label": "Name" });
        var def = h("input", { class: "pv-ws-in", value: c.definition || "", maxlength: "300", "aria-label": "Definition" });
        var colour = colourPick("pv-ex-col-" + c.id, c.colour);
        colour.setAttribute("aria-label", "Colour");
        var said = K.says();
        add(li, h("div", { class: "pv-ex-fields" }, name, h("div", { class: "is-wide" }, def), colour),
          h("p", { class: "pv-ws-tool-row" },
            h("button", { class: "pv-ws-btn is-main is-s", type: "button", onclick: function () {
              api("/api/codes/" + encodeURIComponent(c.id), { method: "PATCH", body: { name: name.value, definition: def.value, colour: colour.value } }).then(function (r) {
                if (!r.ok) { said.textContent = errorOf(r, "The code could not be changed."); return; }
                reload(true);
              });
            } }, "Save"),
            h("button", { class: "pv-ws-btn is-s", type: "button", onclick: show }, "Cancel"), said));
        name.focus();
      }
      show();
      return li;
    }

    // ---------------------------------------------------------- the views

    function viewsBox() {
      var sec = h("section", { class: "pv-ws-section pv-ex-views" });
      var tabs = h("p", { class: "pv-ex-tabs", role: "group", "aria-label": "View" });
      [["work", "By Work"], ["code", "By Code"], ["table", "Count Table"]].forEach(function (v) {
        add(tabs, h("button", { class: "pv-ws-seg" + (S.view === v[0] ? " is-on" : ""), type: "button", "aria-pressed": S.view === v[0] ? "true" : "false",
          onclick: function () { var y = window.scrollY; S.view = v[0]; draw(me, body, d, project, { v: v[0] }); window.scrollTo(0, y); } }, v[1]));
      });
      add(sec, tabs);
      if (!book.excerpts.length) {
        add(sec, h("p", { class: "pv-ws-small", text: "Your passages show here once you keep one." }));
        return sec;
      }
      if (S.view === "work") add(sec, byWork());
      else if (S.view === "code") add(sec, byCode());
      else add(sec, countTable());
      return sec;
    }

    function passageEl(e, withWork) {
      var said = K.says();
      var el = h("li", { class: "pv-ex-item" });
      function show() {
        clear(el);
        add(el,
          withWork ? h("p", { class: "pv-ex-ref" }, h("strong", { text: e.short || "" }), e.short ? " · " : "", e.reference) : null,
          h("blockquote", { class: "pv-ex-quote", text: e.passage }),
          h("p", { class: "pv-ex-meta" },
            h("span", { class: "pv-ws-small", text: e.page ? "p. " + e.page : "No page given" }),
            e.codes.map(function (id) { return codeBy[id] ? chip(codeBy[id]) : null; })),
          h("p", { class: "pv-ws-tool-row" },
            h("button", { class: "pv-ws-btn is-s", type: "button", onclick: edit }, "Change"),
            h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function (ev) {
              askHere(ev.currentTarget, "Delete this passage?", "Yes, Delete", function () {
                api("/api/excerpts/" + encodeURIComponent(e.id), { method: "DELETE" }).then(function (r) {
                  if (!r.ok) { said.textContent = errorOf(r, "It could not be deleted."); return; }
                  reload();
                });
              });
            } }, "Delete"), said));
      }
      function edit() {
        clear(el);
        var text = h("textarea", { class: "pv-ws-in pv-ex-passage", rows: "5", "aria-label": "The passage" });
        text.value = e.passage;
        var page = h("input", { class: "pv-ws-in pv-ex-page", maxlength: "40", value: e.page || "", "aria-label": "Page" });
        var ticks = h("div", { class: "pv-ex-ticks", role: "group", "aria-label": "Codes" });
        book.codes.forEach(function (c) {
          var box = h("input", { type: "checkbox", id: "pv-ex-e-" + e.id + "-" + c.id, value: c.id, checked: e.codes.indexOf(c.id) >= 0 });
          add(ticks, h("label", { class: "pv-ex-tick", for: "pv-ex-e-" + e.id + "-" + c.id }, box, chip(c)));
        });
        var save = h("button", { class: "pv-ws-btn is-main is-s", type: "button", onclick: function () {
          var codes = Array.prototype.filter.call(ticks.querySelectorAll("input"), function (b) { return b.checked; }).map(function (b) { return b.value; });
          api("/api/excerpts/" + encodeURIComponent(e.id), { method: "PATCH", body: { passage: text.value, page: page.value, codes: codes } }).then(function (r) {
            if (!r.ok) { said.textContent = errorOf(r, "It could not be saved."); return; }
            reload();
          });
        } }, "Save");
        add(el, text, h("div", { class: "pv-ex-pagecodes" }, page, ticks),
          h("p", { class: "pv-ws-tool-row" }, save, h("button", { class: "pv-ws-btn is-s", type: "button", onclick: show }, "Cancel"), said));
        text.focus();
      }
      show();
      return el;
    }

    function byWork() {
      var out = h("div");
      M.worksOf(book).forEach(function (w) {
        add(out, h("section", { class: "pv-ex-group" },
          h("h4", { class: "pv-ex-h4" }, h("strong", { text: w.short || "" }), w.short ? " · " : "", w.reference,
            w.source === "own" ? h("span", { class: "pv-ws-small", text: " · from your imported library" }) : null),
          h("ul", { class: "pv-ex-list" }, w.excerpts.map(function (e) { return passageEl(e, false); }))));
      });
      return out;
    }

    function byCode() {
      var out = h("div");
      M.byCode(book).forEach(function (g) {
        add(out, h("section", { class: "pv-ex-group" },
          h("h4", { class: "pv-ex-h4" }, chip(g.code), h("span", { class: "pv-ws-small", text: " " + count(g.excerpts.length, "passage", "passages") })),
          g.code.definition ? h("p", { class: "pv-ex-def", text: g.code.definition }) : null,
          g.excerpts.length ? h("ul", { class: "pv-ex-list" }, g.excerpts.map(function (e) { return passageEl(e, true); }))
            : h("p", { class: "pv-ws-small", text: "No passage carries it yet." })));
      });
      var none = book.excerpts.filter(function (e) { return !e.codes.length; });
      if (none.length) {
        add(out, h("section", { class: "pv-ex-group" }, h("h4", { class: "pv-ex-h4", text: "No Code Yet (" + none.length + ")" }),
          h("ul", { class: "pv-ex-list" }, none.map(function (e) { return passageEl(e, true); }))));
      }
      return out;
    }

    function countTable() {
      var t = M.countTable(book);
      var table = h("table", { class: "pv-ws-table pv-ex-count" },
        h("thead", null, h("tr", null, h("th", { scope: "col", text: "Work" }),
          t.codes.map(function (c) { return h("th", { scope: "col" }, chip(c)); }), h("th", { scope: "col", text: "Passages" }))),
        h("tbody", null, t.rows.map(function (r) {
          return h("tr", null, h("th", { scope: "row", title: r.work.reference, text: r.work.short || r.work.reference }),
            r.cells.map(function (n, i) { return h("td", { "data-label": t.codes[i].name, text: n ? String(n) : "" }); }),
            h("td", { "data-label": "Passages", text: String(r.passages) }));
        })),
        h("tfoot", null, h("tr", null, h("th", { scope: "row", text: "All works" }),
          t.totals.map(function (n, i) { return h("td", { "data-label": t.codes[i].name, text: String(n) }); }),
          h("td", { "data-label": "Passages", text: String(t.passages) }))));
      var csvRows = M.countRows(book);
      var said = K.says();
      var row = h("p", { class: "pv-ws-tool-row pv-ws-noprint" },
        h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
          K.saveBlob(new Blob([M.csv(csvRows.head, csvRows.rows, K.today())], { type: "text/csv;charset=utf-8" }), K.fileName("count-table", ".csv"));
          K.saying(said, "Downloaded");
        } }, "Download the Table (CSV)"));
      if (window.PVGet) {
        add(row, window.PVGet.button(function () {
          return {
            what: "The count table of the excerpts of the project " + (d.codebook.title || "Untitled") + ": codes by work.",
            count: csvRows.rows.length, unit: ["work", "works"], file: "excerpts-count-table",
            lines: [count(t.codes.length, "code", "codes") + ", " + count(t.passages, "passage", "passages") + ". A cell is the number of passages of that work that carry that code."],
            cite: M.cite(K.today()), head: csvRows.head, rows: csvRows.rows
          };
        }, { className: "pv-ws-btn" }));
      }
      add(row, said);
      return h("div", null, h("div", { class: "pv-ws-table-wrap" }, table), row,
        h("p", { class: "pv-ws-small", text: "A cell is the number of passages of a work that carry a code. A passage can carry several codes." }));
    }

    // ---------------------------------------------------------- the exports

    function exportsBox() {
      var said = K.says();
      var qdpx = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () { makeQdpx(qdpx, said); } }, "Download for MAXQDA, NVivo or ATLAS.ti");
      var codebook = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
        var c = M.codebookRows(book);
        K.saveBlob(new Blob([M.csv(c.head, c.rows, K.today())], { type: "text/csv;charset=utf-8" }), K.fileName("codebook", ".csv"));
        K.saying(said, "Downloaded");
      } }, "Codebook (CSV)");
      var passages = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
        var x = M.excerptRows(book);
        K.saveBlob(new Blob([M.csv(x.head, x.rows, K.today())], { type: "text/csv;charset=utf-8" }), K.fileName("passages", ".csv"));
        K.saying(said, "Downloaded");
      } }, "Passages (CSV)");
      return h("section", { class: "pv-ws-section pv-ws-noprint" },
        h("h3", { class: "pv-ws-h", text: "Take It With You" }),
        h("p", { class: "pv-ws-tool-row" }, qdpx, codebook, passages, said),
        h("p", { class: "pv-ws-small", text: "The file for MAXQDA, NVivo and ATLAS.ti is a REFI-QDA project (.qdpx): each work with its reference and abstract, your codes, and your passages coded, with their pages. Never the full text, never the Library's tags." }));
    }

    function makeQdpx(btn, said) {
      if (!book.excerpts.length) { said.textContent = "Keep a passage first."; return; }
      btn.disabled = true;
      said.textContent = "Making the file…";
      Promise.all([withZip(), libraryText()]).then(function (r) {
        var zip = r[0], text = r[1] || {};
        var abstracts = {};
        Object.keys(text).forEach(function (k) { if (text[k] && text[k].abstract) abstracts[k] = text[k].abstract; });
        var made = M.qdpx(book, {
          title: d.codebook.title, user: me.guest ? "Guest" : me.name || "Reader", day: K.today(), at: new Date().toISOString(),
          abstracts: abstracts, guid: function () { return crypto.randomUUID(); }
        });
        var files = {};
        Object.keys(made.files).forEach(function (k) { files[k] = zip.strToU8(made.files[k]); });
        var bytes = zip.zipSync(files, { level: 6 });
        K.saveBlob(new Blob([bytes], { type: "application/zip" }), K.fileName(d.codebook.title || "excerpts", ".qdpx"));
        btn.disabled = false;
        K.saying(said, "Downloaded: " + count(made.sources, "work", "works") + ", " + count(made.selections, "coded passage", "coded passages"));
      }, function () { btn.disabled = false; said.textContent = "The file could not be made just now."; });
    }

    function deleteBook() {
      var said = K.says();
      var b = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
        var words = book.excerpts.length
          ? "Delete every code and all " + count(book.excerpts.length, "passage", "passages") + " of this project? This cannot be undone."
          : "Delete the codes of this project?";
        askHere(b, words, "Yes, Delete", function () {
          api("/api/codebooks/" + encodeURIComponent(bookId), { method: "DELETE" }).then(function (r) {
            if (!r.ok) { said.textContent = errorOf(r, "It could not be deleted."); return; }
            location.href = PAGES.tools + "?tool=excerpts";
          });
        });
      } }, "Delete These Excerpts");
      return h("span", null, b, said);
    }
  }

  // ------------------------------------------------------------ the works to pick from

  var bringJob = null, textJob = null, zipJob = null;
  function libraryText() {
    if (!textJob) {
      textJob = fetch(W.BASE + "../library/library-text.json", { credentials: "same-origin" })
        .then(function (r) { if (!r.ok) throw new Error("text"); return r.json(); })
        .then(function (d) { return (d && d.text) || {}; })
        .catch(function () { textJob = null; return {}; });
    }
    return textJob;
  }
  function withZip() {
    if (window.fflate) return Promise.resolve(window.fflate);
    if (!zipJob) {
      zipJob = new Promise(function (done, fail) {
        var s = document.createElement("script");
        s.src = W.BASE + "vendor/fflate.js";
        s.onload = function () { window.fflate ? done(window.fflate) : fail(new Error("zip")); };
        s.onerror = function () { zipJob = null; fail(new Error("zip")); };
        document.head.appendChild(s);
      });
    }
    return zipJob;
  }

  // A Library work as the shelf keeps it.
  function fromKept(t) {
    var reference = M.plain(t.cite || t.title || "");
    return { source: "work", ref: t.ref, reference: reference, short: t.extra && /\p{L}/u.test(t.extra) ? t.extra : (reference.split(/[,.]/)[0] + " " + (t.year || "")).trim(),
      doi: doiOf(t.url), year: t.year || "" };
  }
  function fromOwn(w) {
    var names = String(w.people || "").split(";").map(function (p) { return p.split(",")[0].trim(); }).filter(Boolean);
    var who = names.length > 2 ? names[0] + " et al." : names.join(" and ");
    var full = String(w.people || "").split("; ").filter(Boolean);
    var reference = [full.length > 3 ? full.slice(0, 3).join("; ") + "; et al." : full.join("; "), w.year ? "(" + w.year + ")" : "", w.title, w.container]
      .filter(Boolean).join(". ").replace(/\.\./g, ".");
    return { source: "own", ref: w.id, reference: reference, short: (who + " " + (w.year || "")).trim(), doi: w.doi || "", year: w.year || "" };
  }

  // Up to eight works of each place whose author or title holds the words.
  function worksMatching(project, words) {
    var has = function (text) { return fold(text).indexOf(words) >= 0; };
    var inProject = [];
    if (project && project.things) {
      project.things.forEach(function (t) {
        if (t.kind === "work" && has([t.title, t.extra, t.cite].join(" "))) inProject.push(fromKept(t));
      });
    }
    var shelf = api("/api/keep?kind=work&order=author&from=0&q=" + encodeURIComponent(words)).then(function (r) {
      return r.ok ? (r.data.things || []).map(fromKept) : [];
    });
    if (!bringJob) bringJob = api("/api/bring").then(function (r) { return r.ok ? r.data.works || [] : []; }, function () { bringJob = null; return []; });
    var own = bringJob.then(function (list) {
      return list.filter(function (w) { return has([w.title, w.people, w.container, w.year].join(" ")); }).slice(0, 8).map(fromOwn);
    });
    return Promise.all([shelf, own]).then(function (r) {
      var seen = {};
      inProject.forEach(function (w) { seen[w.ref] = true; });
      return [
        { name: "In This Project", items: inProject.slice(0, 8) },
        { name: "On Your Shelf", items: r[0].filter(function (w) { return !seen[w.ref]; }).slice(0, 8) },
        { name: "Your Imported Library", items: r[1] }
      ];
    });
  }

  // ------------------------------------------------------------ the project's panel

  // One panel on a project, "Excerpts", with its counts (write.js calls it).
  function projectPanel(project, panel, emptyPanel) {
    var holder = h("div");
    api("/api/codebooks").then(function (r) {
      var b = r.ok ? (r.data.codebooks || []).filter(function (x) { return x.project_id === project.id; })[0] : null;
      var open = h("a", { class: "pv-ws-btn", href: PAGES.tools + "?tool=excerpts&p=" + encodeURIComponent(project.id), text: b ? "Open Excerpts" : "Keep a Passage" });
      var el;
      if (!b || !b.excerpts) {
        el = emptyPanel("Excerpts", "Keep short passages of your works, with their page, and code them.", open);
      } else {
        var p = panel("Excerpts", count(b.excerpts, "passage", "passages"));
        add(p.body, h("p", { class: "pv-ws-small", text: count(b.codes, "code", "codes") + "." }));
        add(p.foot, open);
        el = p.el;
      }
      if (holder.parentNode) holder.parentNode.replaceChild(el, holder);
    });
    return holder;
  }

  T.register([
    { id: "excerpts", name: NAME, icon: "excerpts", group: "literature",
      line: "Keep passages of the works you read, code them, and count your codes by work.", open: excerptsTool }
  ]);
  window.PVExcerpts = { projectPanel: projectPanel, withZip: withZip, libraryText: libraryText };
})();
