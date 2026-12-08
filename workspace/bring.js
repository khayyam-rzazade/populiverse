/* Bring Your Own Library (master plan, section 18, stage 2, batch 8, Part C).
 *
 * The reader chooses a file of their own library (BibTeX, RIS or CSL JSON, as
 * Zotero, EndNote and Mendeley export them). It is read here, in the browser,
 * by bring-read.js; the file never leaves the browser, and no Zotero key is
 * ever asked for. Only the works read from it are kept in the reader's
 * account, so that the tool opens on them next time.
 *
 * Each time it opens, the works are matched with the Library's own list and
 * shown in three groups: In the Library (Save, Add to a Project), Not in the
 * Library (Suggest It to the Library), and Possibly the Same (the reader says
 * yes or no; the tool never guesses). "Your Reading and the Field" counts the
 * reader's works in the Library by topic, region and decade beside the
 * Library's own counts, the counts its filters show everyone.
 *
 * Everything from a file is put on the page as text, never as HTML.
 */
(function () {
  "use strict";

  var W = window.PVW, T = window.PVTools, R = window.PVBringRead;
  if (!W || !T || !T.kit || !T.register || !R) return;
  var api = W.api, h = W.h, add = W.add, clear = W.clear, message = W.message;
  var PAGES = W.PAGES, BASE = W.BASE;
  var K = T.kit;

  var LIBRARY = BASE + "../library/";
  var MAX_BYTES = 20 * 1024 * 1024;
  var PAGE = 50;
  var NAME = "Bring Your Own Library";
  var LEDE = "See which works of your own library the Library holds, and where your reading sits in the field.";
  var EVERY_THREE_MONTHS = "The editor looks at suggestions every three months. The Library's rules decide.";

  function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function count(n, one, many) { return thousands(n) + " " + (n === 1 ? one : many); }

  // ------------------------------------------------------------ the Library's own list

  var listJob = null;
  function libraryList() {
    if (!listJob) {
      listJob = fetch(LIBRARY + "library-list.json", { credentials: "same-origin" }).then(function (r) {
        if (!r.ok) throw new Error("list");
        return r.json();
      }).then(function (d) {
        var entries = d.entries || [];
        var by = Object.create(null);
        entries.forEach(function (e) { by[e.id] = e; });
        var label = {};
        Object.keys(d.taxonomy || {}).forEach(function (k) {
          (d.taxonomy[k].tags || []).forEach(function (t) { label[t.tag] = t.label; });
        });
        return { meta: d.meta || {}, taxonomy: d.taxonomy || {}, entries: entries, by: by, label: label, idx: R.index(entries) };
      }).catch(function () { listJob = null; return null; });
    }
    return listJob;
  }

  // A Library reference, with its italics, as elements of our own.
  function citeEl(html, fallback) {
    var out = h("span");
    if (!html) { out.textContent = fallback || ""; return out; }
    var doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
    (function walk(from, to) {
      Array.prototype.forEach.call(from.childNodes, function (n) {
        if (n.nodeType === 3) to.appendChild(document.createTextNode(n.nodeValue));
        else if (n.nodeType === 1) {
          var tag = n.tagName.toLowerCase();
          if (tag === "i" || tag === "em") { var em = h("em"); to.appendChild(em); walk(n, em); }
          else walk(n, to);
        }
      });
    })(doc.body.firstChild || doc.body, out);
    return out;
  }
  function plainOf(html) {
    var doc = new DOMParser().parseFromString("<div>" + (html || "") + "</div>", "text/html");
    return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
  }

  // The reader's own reference of a work, from their file, as plain text.
  function yourReference(w) {
    var names = String(w.people || "").split("; ").filter(Boolean);
    var who = names.length > 3 ? names.slice(0, 3).join("; ") + "; et al." : names.join("; ");
    return [who, w.year ? "(" + w.year + ")" : "", w.title, w.container].filter(Boolean).join(". ").replace(/\.\./g, ".");
  }

  // ------------------------------------------------------------ the tool

  function bringTool(me, state) {
    var body = K.toolPage(me, NAME, LEDE);
    K.waiting(body);
    var S = { view: ["in", "out", "maybe", "field"].indexOf(state.v) >= 0 ? state.v : "in", project: state.p || "", shown: PAGE };
    Promise.all([api("/api/bring"), libraryList(), W.projects()]).then(function (r) {
      if (!r[0].ok) {
        clear(body);
        add(body, message(r[0].data.error || "Your imported library could not be loaded. Please try again.", "error"));
        return;
      }
      if (!r[1]) { K.failed(body); return; }
      draw(me, body, r[0].data, r[1], r[2] || [], S);
    });
  }

  function remember(S) {
    var q = "?tool=bring" + (S.view !== "in" ? "&v=" + S.view : "") + (S.project ? "&p=" + encodeURIComponent(S.project) : "");
    try { history.replaceState(null, "", PAGES.tools + q); } catch (e) { /* ignore */ }
  }

  function reload(me, body, S) {
    api("/api/bring").then(function (r) {
      libraryList().then(function (lib) {
        W.projects().then(function (projects) {
          if (r.ok && lib) draw(me, body, r.data, lib, projects, S);
        });
      });
    });
  }

  function draw(me, body, d, lib, projects, S) {
    clear(body);
    remember(S);
    if (!d.works.length) { add(body, firstFile(me, body, d, S)); return; }

    // C2: each work in its place, by the rules of bring-read.js.
    var places = { in: [], out: [], maybe: [] };
    d.works.forEach(function (w) {
      var s = R.sortOut(w, lib.idx);
      places[s.place].push({ w: w, e: s.e || null, how: s.how || "" });
    });
    var suggested = Object.create(null);
    (d.suggested || []).forEach(function (x) { suggested[x] = true; });

    // the head: how many, and the one choice of what to look at
    add(body, h("section", { class: "pv-ws-section pv-ws-bring-head" },
      h("p", { class: "pv-ws-bring-total" }, h("strong", { text: count(d.count, "work", "works") }),
        " from your own library. " + thousands(places.in.length) + " in the Library, " + thousands(places.out.length) +
        " not in the Library, " + thousands(places.maybe.length) + " possibly the same."),
      fileRow(me, body, d, S, true)));

    var tabs = [["in", "In the Library", places.in.length], ["out", "Not in the Library", places.out.length],
      ["maybe", "Possibly the Same", places.maybe.length], ["field", "Your Reading and the Field", null]];
    var nav = h("div", { class: "pv-ws-bring-tabs", role: "group", "aria-label": "Show" });
    tabs.forEach(function (t) {
      add(nav, h("button", { type: "button", class: "pv-ws-bring-tab" + (S.view === t[0] ? " is-on" : ""),
        "aria-pressed": S.view === t[0] ? "true" : "false",
        onclick: function () { S.view = t[0]; S.shown = PAGE; draw(me, body, d, lib, projects, S); } },
        h("span", { text: t[1] }), t[2] === null ? null : h("span", { class: "pv-ws-kind-n", text: thousands(t[2]) })));
    });
    add(body, nav);

    var panel = h("section", { class: "pv-ws-bring-panel", "aria-label": tabs.filter(function (t) { return t[0] === S.view; })[0][1] });
    add(body, panel);
    if (S.view === "field") return fieldView(panel, places.in, lib);
    var list = places[S.view];
    if (S.view === "out") outHead(panel, me, body, d, list, suggested, S);
    if (S.view === "in") add(panel, h("p", { class: "pv-ws-small", text: "Works of yours the Library holds. Save one to your shelf, or add it to a project." }));
    if (S.view === "maybe") add(panel, h("p", { class: "pv-ws-small", text: "These look close to a work of the Library, but not surely the same. Say which they are." }));
    if (!list.length) {
      add(panel, h("p", { class: "pv-ws-bring-none", text: S.view === "in" ? "None of your works is in the Library yet."
        : S.view === "out" ? "Every work of yours is in the Library." : "Nothing to decide here." }));
      return;
    }
    var ul = h("ul", { class: "pv-ws-bring-list" });
    var hooks = {};
    list.slice(0, S.shown).forEach(function (x) {
      add(ul, S.view === "in" ? inRow(x, projects, S, hooks) : S.view === "out" ? outRow(x, me, body, d, suggested, S) : maybeRow(x, me, body, S));
    });
    add(panel, ul);
    // Which of these works are already on the shelf, and in which project, so
    // that Save does not stand beside a work that is saved (the full check of
    // 7 December 2026). One question for every 300 rows, as the Library's own
    // page asks it, and every row of a work marked, also where a work stands
    // twice in the reader's file (the Fable check of 7 December 2026).
    if (S.view === "in") {
      var refs = Object.keys(hooks).map(function (ref) { return { kind: "work", ref: ref }; });
      for (var i = 0; i < refs.length; i += 300) {
        api("/api/keep/mine", { method: "POST", body: { refs: refs.slice(i, i + 300) } }).then(function (r) {
          if (!r.ok) return;
          (r.data.things || []).forEach(function (t) {
            (hooks[t.ref] || []).forEach(function (mark) { mark(t); });
          });
        });
      }
    }
    if (list.length > S.shown) {
      add(panel, h("button", { type: "button", class: "pv-ws-btn pv-ws-showmore", onclick: function () {
        S.shown += PAGE;
        draw(me, body, d, lib, projects, S);
      } }, "Show " + Math.min(PAGE, list.length - S.shown) + " More"));
    }
  }

  // ---- the file: the first one, and every one after

  function firstFile(me, body, d, S) {
    return h("section", { class: "pv-ws-section pv-ws-bring-start" },
      h("h3", { class: "pv-ws-h", text: "Bring a File" }),
      h("p", null, "Export your library from Zotero, EndNote or Mendeley as BibTeX, RIS or CSL JSON, and choose the file here. ",
        h("a", { href: BASE + "guide-bring.html", text: "How to export it" }), "."),
      h("p", { class: "pv-ws-small", text: "Your file is read here, in your browser, and never sent. Only the works read from it are kept"
        + (d.guest ? ", up to " + thousands(d.limit) + " for a guest." : " in your account, up to " + thousands(d.limit) + ".")
        + " Its notes, keywords and abstracts stay in your file." }),
      fileRow(me, body, d, S, false));
  }

  function fileRow(me, body, d, S, more) {
    var id = "pv-bring-file-" + (more ? "more" : "first");
    var input = h("input", { type: "file", id: id, class: "pv-ws-bring-input", accept: ".bib,.bibtex,.ris,.json,.txt,application/json" });
    var said = h("p", { class: "pv-ws-bring-said", role: "status", "aria-live": "polite" });
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      input.value = "";
      if (!file) return;
      if (file.size > MAX_BYTES) {
        said.textContent = "This file is " + Math.round(file.size / 1048576) + " MB. A file can be 20 MB at most. Export a part of your library instead.";
        return;
      }
      said.textContent = "Reading your file…";
      file.arrayBuffer().then(function (buf) {
        var got = R.read(R.decode(buf));
        if (got.error) { said.textContent = got.error; return; }
        if (!got.works.length) { said.textContent = "No work could be read from this file. Each work needs a title or a DOI."; return; }
        if (got.works.length > d.limit) {
          said.textContent = "This file holds " + thousands(got.works.length) + " works. " + (d.guest
            ? "A guest can bring " + thousands(d.limit) + ". Sign up to bring up to 5,000."
            : "An imported library holds " + thousands(d.limit) + ".");
          return;
        }
        said.textContent = "Read " + count(got.works.length, "work", "works") + " from your " + got.format + " file. Keeping them…";
        api("/api/bring", { method: "POST", body: { works: got.works } }).then(function (r) {
          if (!r.ok) { said.textContent = r.data.error || "The works could not be kept. Please try again."; return; }
          var parts = [count(r.data.added, "work", "works") + " added"];
          if (r.data.duplicates) parts.push(thousands(r.data.duplicates) + " already there");
          if (got.unread + (r.data.unread || 0)) parts.push(thousands(got.unread + (r.data.unread || 0)) + " could not be read");
          S.view = "in";
          S.shown = PAGE;
          S.after = parts.join(", ") + ".";
          reload(me, body, S);
        });
      }, function () { said.textContent = "The file could not be read. Please try again."; });
    });
    if (S.after && more) { said.textContent = S.after; S.after = ""; }
    var row = h("div", { class: "pv-ws-tool-row pv-ws-bring-files" },
      h("label", { for: id, class: "pv-ws-btn " + (more ? "" : "is-main ") + "pv-ws-bring-choose" }, more ? "Add Another File" : "Choose a File"),
      input);
    if (more) {
      var confirm = h("span", { class: "pv-ws-bring-confirm", hidden: true },
        h("span", { text: "Remove all " + count(d.count, "work", "works") + "? Your file stays as it is." }),
        h("button", { type: "button", class: "pv-ws-btn is-s is-danger", onclick: function () {
          api("/api/bring", { method: "DELETE" }).then(function (r) {
            if (!r.ok) { said.textContent = r.data.error || "They could not be removed. Please try again."; return; }
            reload(me, body, S);
          });
        } }, "Yes, Remove Them"),
        h("button", { type: "button", class: "pv-ws-btn is-s", onclick: function () { confirm.hidden = true; } }, "Keep Them"));
      add(row, h("button", { type: "button", class: "pv-ws-btn", onclick: function () { confirm.hidden = false; } }, "Remove Them All"), confirm);
    }
    return h("div", null, row, said);
  }

  // ---- In the Library: Save, Add to a Project

  var HOW = { doi: "Same DOI", title: "Same title, year and first author", yours: "You said it is the same" };

  function inRow(x, projects, S, hooks) {
    var e = x.e;
    var said = h("span", { class: "pv-ws-small", role: "status", "aria-live": "polite" });
    var save = h("button", { type: "button", class: "pv-ws-btn is-s", onclick: function () {
      save.disabled = true;
      keep(e).then(function (r) {
        if (r.ok) { save.textContent = "Saved"; said.textContent = "On your shelf."; return; }
        save.disabled = false;
        said.textContent = r.data.error || "It could not be saved.";
      });
    } }, "Save");
    // Saved first, then put in the project, as the shelf does it.
    function addTo(pid, control) {
      control.disabled = true;
      keep(e).then(function (r) {
        if (!r.ok) return r;
        return api("/api/projects/" + encodeURIComponent(pid) + "/things", { method: "POST", body: { kind: "work", ref: String(e.id) } });
      }).then(function (r) {
        control.disabled = false;
        var title = (projects.filter(function (p) { return p.id === pid; })[0] || {}).title || "the project";
        said.textContent = r.ok ? "Added to " + title + "." : r.data.error || "It could not be added.";
        if (r.ok) { save.textContent = "Saved"; save.disabled = true; }
        if (control.tagName === "SELECT") control.value = "";
      });
    }
    var pick = null;
    var here = S.project ? projects.filter(function (p) { return p.id === S.project; })[0] : null;
    if (here) {
      // opened from a project: one button for that project
      pick = h("button", { type: "button", class: "pv-ws-btn is-s", onclick: function () { addTo(here.id, pick); } }, "Add to This Project");
    } else if (projects.length) {
      pick = h("select", { class: "pv-ws-pick-s", "aria-label": "Add to a Project" },
        h("option", { value: "", text: "Add to a Project" }),
        projects.map(function (p) { return h("option", { value: p.id, text: p.title }); }));
      pick.addEventListener("change", function () { if (pick.value) addTo(pick.value, pick); });
    }
    // A work already on the shelf says so, and in which projects it stands.
    if (hooks) (hooks[String(e.id)] = hooks[String(e.id)] || []).push(function (t) {
      save.textContent = "Saved";
      save.disabled = true;
      var inIt = (t.projects || []).map(function (p) { return p.title || "a project"; });
      if (here && pick && (t.projects || []).some(function (p) { return p.id === here.id; })) {
        pick.textContent = "In This Project";
        pick.disabled = true;
      }
      said.textContent = "On your shelf" + (inIt.length ? ", in " + inIt.join(", ") : "") + ".";
    });
    return h("li", { class: "pv-ws-bring-item" },
      h("p", { class: "pv-ws-bring-ref" }, citeEl(e.citation || e.title, e.title)),
      h("p", { class: "pv-ws-bring-row" }, h("span", { class: "pv-ws-bring-how", text: HOW[x.how] || "" }), save, pick, said));
  }

  // Save sends what the Library's own page sends for the work (keep.js).
  function keep(e) {
    return api("/api/keep", { method: "POST", body: {
      kind: "work", ref: String(e.id),
      title: plainOf(e.citation || e.title || "").slice(0, 600),
      cite: String(e.citation || e.title || "").slice(0, 2000),
      url: /^https?:\/\//i.test(String(e.url || "")) ? String(e.url) : e.doi ? "https://doi.org/" + e.doi : "",
      extra: [e.byline || "", e.year || ""].join(" ").trim().slice(0, 300),
      year: typeof e.year === "number" ? String(e.year) : ""
    } });
  }

  // ---- Not in the Library: Suggest It to the Library

  // The main button sends the works about populism; a quieter one, which asks
  // first, the whole library (the editor's decision on Fable's check, M9). Only
  // a work with a DOI, a title and a year goes (M5).
  function outHead(panel, me, body, d, list, suggested, S) {
    var ready = list.filter(function (x) { return !R.suggestable(x.w) && !suggested[x.w.doi]; });
    var about = ready.filter(function (x) { return R.aboutPopulism(x.w); });
    add(panel, h("p", { class: "pv-ws-small", text: "Works of yours the Library does not hold. " + EVERY_THREE_MONTHS }));
    if (!d.canSuggest) {
      add(panel, h("p", { class: "pv-ws-small" }, "Sign up to suggest works to the Library. ",
        h("a", { href: PAGES.account, text: "Your account" }), "."));
      return;
    }
    if (!ready.length) return;
    var said = h("span", { class: "pv-ws-small", role: "status", "aria-live": "polite" });
    function send(button, works) {
      button.disabled = true;
      suggest(works.map(function (x) { return x.w.doi; })).then(function (r) {
        button.disabled = false;
        if (!r.ok && !r.data.suggested) { said.textContent = r.data.error || "They could not be sent. Please try again."; return; }
        S.after = "";
        S.said = r.data.error || "";
        reload(me, body, S);
      });
    }
    var row = h("p", { class: "pv-ws-tool-row" });
    if (about.length) {
      var main = h("button", { type: "button", class: "pv-ws-btn is-main", onclick: function () { send(main, about); } },
        "Suggest All " + thousands(about.length) + " About Populism");
      add(row, main);
    }
    var whole = h("button", { type: "button", class: "pv-ws-btn" + (about.length ? "" : " is-main"), onclick: function () {
      ask.hidden = false;
      whole.hidden = true;
    } }, "Suggest All " + count(ready.length, "Work", "Works"));
    var yes = h("button", { type: "button", class: "pv-ws-btn is-s", onclick: function () { send(yes, ready); } }, "Yes, Suggest Them");
    var ask = h("span", { class: "pv-ws-bring-confirm", hidden: true },
      h("span", { text: "The Library holds research on populism. Suggest all " + count(ready.length, "work", "works") + " anyway?" }),
      yes,
      h("button", { type: "button", class: "pv-ws-btn is-s", onclick: function () { ask.hidden = true; whole.hidden = false; } }, "Not Now"));
    add(row, whole, ask, said);
    add(panel, row);
    add(panel, h("p", { class: "pv-ws-small", text: "You can suggest " + thousands(d.suggestPerDay) + " works a day. " + thousands(d.suggestLeft) + " left today." }));
    if (S.said) { said.textContent = S.said; S.said = ""; }
  }

  function suggest(dois) {
    return api("/api/bring/suggest", { method: "POST", body: { dois: dois } });
  }

  function outRow(x, me, body, d, suggested, S) {
    var w = x.w;
    var act = null;
    if (!R.suggestable(w) && d.canSuggest) {
      if (suggested[w.doi]) act = h("span", { class: "pv-ws-bring-done", text: "Suggested" });
      else {
        var said = h("span", { class: "pv-ws-small", role: "status", "aria-live": "polite" });
        var b = h("button", { type: "button", class: "pv-ws-btn is-s", onclick: function () {
          b.disabled = true;
          suggest([w.doi]).then(function (r) {
            if (r.ok && r.data.suggested) { suggested[w.doi] = true; act.replaceWith(h("span", { class: "pv-ws-bring-done", text: "Suggested" })); return; }
            b.disabled = false;
            said.textContent = r.data.error || (r.data.already ? "Suggested already." : "It could not be sent.");
          });
        } }, "Suggest It to the Library");
        act = h("span", null, b, said);
      }
    } else if (R.suggestable(w)) {
      act = h("span", { class: "pv-ws-small", text: R.suggestable(w) });
    }
    return h("li", { class: "pv-ws-bring-item" },
      h("p", { class: "pv-ws-bring-ref", text: yourReference(w) }),
      h("p", { class: "pv-ws-bring-row" },
        w.doi ? h("a", { href: "https://doi.org/" + encodeURI(w.doi), target: "_blank", rel: "noopener noreferrer", text: "doi.org/" + w.doi }) : null,
        act));
  }

  // ---- Possibly the Same: the reader says yes or no

  function maybeRow(x, me, body, S) {
    var w = x.w, e = x.e;
    function answer(v) {
      return function () {
        api("/api/bring/answer", { method: "POST", body: { id: w.id, ref: String(e.id), answer: v } }).then(function (r) {
          if (r.ok) reload(me, body, S);
        });
      };
    }
    return h("li", { class: "pv-ws-bring-item pv-ws-bring-pair" },
      h("p", { class: "pv-ws-bring-side" }, h("span", { class: "pv-ws-label-s", text: "Yours" }), h("span", { text: yourReference(w) })),
      h("p", { class: "pv-ws-bring-side" }, h("span", { class: "pv-ws-label-s", text: "The Library's" }), citeEl(e.citation || e.title, e.title)),
      h("p", { class: "pv-ws-bring-row" },
        h("button", { type: "button", class: "pv-ws-btn is-s", onclick: answer("yes") }, "Same Work"),
        h("button", { type: "button", class: "pv-ws-btn is-s", onclick: answer("no") }, "Not the Same")));
  }

  // ---- Your Reading and the Field: counts and bars only

  function fieldView(panel, inLib, lib) {
    var mine = Object.create(null);
    inLib.forEach(function (x) { mine[x.e.id] = x.e; });
    var ids = Object.keys(mine);
    var n = ids.length, total = lib.entries.length;
    if (!n) {
      add(panel, h("p", { class: "pv-ws-bring-none", text: "None of your works is in the Library yet, so there is nothing to compare." }));
      return;
    }
    add(panel, h("p", { class: "pv-ws-bring-based" }, "Based on ", h("strong", { text: count(n, "of your works", "of your works") }),
      " in the Library, beside the Library's " + count(total, "work", "works") + "."));
    function tagCounts(list, key) {
      var c = Object.create(null);
      list.forEach(function (e) { (e[key] || []).forEach(function (t) { c[t] = (c[t] || 0) + 1; }); });
      return c;
    }
    function decadeCounts(list) {
      var c = Object.create(null);
      list.forEach(function (e) { if (typeof e.year === "number") { var dd = Math.floor(e.year / 10) * 10; c[dd] = (c[dd] || 0) + 1; } });
      return c;
    }
    var yours = ids.map(function (id) { return mine[id]; });
    [["topic", "Topic"], ["region", "Region"]].forEach(function (g) {
      var tags = (lib.taxonomy[g[0]] && lib.taxonomy[g[0]].tags) || [];
      var ym = tagCounts(yours, g[0]), lm = tagCounts(lib.entries, g[0]);
      bars(panel, g[1], tags.map(function (t) { return [t.label, ym[t.tag] || 0, lm[t.tag] || 0]; }), n, total);
    });
    var yd = decadeCounts(yours), ld = decadeCounts(lib.entries);
    var decades = Object.keys(ld).concat(Object.keys(yd)).map(Number).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();
    bars(panel, "Decade", decades.map(function (dd) { return [dd + "s", yd[dd] || 0, ld[dd] || 0]; }), n, total);
    add(panel, h("p", { class: "pv-ws-small", text: "A work can carry more than one topic and region, and some carry none. The Library's counts are the ones its filters show." }));
  }

  function bars(panel, title, rows, n, total) {
    var max = 0;
    rows.forEach(function (r) { max = Math.max(max, r[1] / n, r[2] / total); });
    if (!max) max = 1;
    var table = h("table", { class: "pv-ws-bring-bars" },
      h("caption", { text: title }),
      h("thead", null, h("tr", null, h("th", { scope: "col" }, h("span", { class: "pv-lib-offscreen", text: title })),
        h("th", { scope: "col", text: "Yours" }), h("th", { scope: "col", text: "The Library" }))));
    var tb = h("tbody");
    rows.forEach(function (r) {
      function cell(v, of, cls, who) {
        var share = of ? v / of : 0;
        return h("td", { "data-label": who },
          h("span", { class: "pv-ws-bring-bar " + cls, style: "width:" + (Math.round(share / max * 1000) / 10) + "%", "aria-hidden": "true" }),
          h("span", { class: "pv-ws-bring-n", text: thousands(v) + " (" + Math.round(share * 100) + "%)" }));
      }
      add(tb, h("tr", null, h("th", { scope: "row", text: r[0] }), cell(r[1], n, "is-yours", "Yours"), cell(r[2], total, "is-lib", "The Library")));
    });
    add(table, tb);
    add(panel, h("div", { class: "pv-ws-bring-group" }, table));
  }

  T.register([
    { id: "bring", name: NAME, icon: "bring", group: "literature",
      line: "Your Zotero, EndNote or Mendeley library beside the Library: what it holds, and what it lacks.", open: bringTool }
  ]);
})();
