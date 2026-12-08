/* Screen, the Review Flow Figure and the Research Log: the three tools of a
 * literature review in the Researcher's Workspace (master plan, section 18,
 * stage 2, batch 6, Parts B, C, D and E).
 *
 * Screen shows one work at a time, with its reference and its abstract from
 * the Library's own files, and takes a decision by a button, by one key or,
 * on a phone, by a swipe. Two rounds, as reviews carry them: titles and
 * abstracts, then the full texts of the works kept. A second screener can be
 * invited by a link; neither sees the other's decisions in a round until both
 * have finished it, and the server then works out the scores once.
 *
 * The Review Flow Figure draws the counts of a screening as the flow diagram
 * of PRISMA 2020, every number from the decisions, nothing typed. The Research
 * Log is everything the screening did, written by the server as it happened,
 * with a methods paragraph made only of what it holds.
 *
 * Everything a person typed is put on the page as text, never as HTML. The
 * only marks taken from the Library's references are its italics, rebuilt
 * here as elements of our own.
 */
(function () {
  "use strict";

  var W = window.PVW, T = window.PVTools;
  if (!W || !T || !T.kit || !T.register) return;
  var api = W.api, h = W.h, add = W.add, clear = W.clear, message = W.message;
  var PAGES = W.PAGES, BASE = W.BASE, plural = W.plural, copyText = W.copyText;
  var K = T.kit;

  var LIBRARY = BASE + "../library/";
  var WORKSPACE_ADDRESS = "https://populiverse.com/workspace/";

  var WORDS = { include: "Include", maybe: "Maybe", exclude: "Exclude", notfound: "Full Text Not Found" };
  var ROUND = { ta: "Titles and Abstracts", ft: "Full Texts" };
  var ROUND_SMALL = { ta: "titles and abstracts", ft: "full texts" };
  var VERDICTS = { ta: ["include", "maybe", "exclude"], ft: ["include", "exclude", "notfound"] };
  var KEYS = { ta: { i: "include", m: "maybe", e: "exclude" }, ft: { i: "include", e: "exclude", n: "notfound" } };
  var KEY_OF = { ta: { include: "I", maybe: "M", exclude: "E" }, ft: { include: "I", exclude: "E", notfound: "N" } };

  function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function count(n, one, many) { return thousands(n) + " " + (n === 1 ? one : many); }
  function share(x) { return x === null || x === undefined ? "not defined" : (Math.round(x * 1000) / 10).toFixed(1) + "%"; }
  function score(x) { return x === null || x === undefined ? "not defined" : x.toFixed(2); }
  function dateOf(iso) { return K.dayWords(String(iso || "").slice(0, 10)); }
  function timeOf(iso) { var t = String(iso || "").slice(11, 16); return t ? t + " UTC" : ""; }

  // ------------------------------------------------------------ the Library's own files

  var listJob = null, textJob = null;
  function libraryList() {
    if (!listJob) {
      listJob = fetch(LIBRARY + "library-list.json", { credentials: "same-origin" }).then(function (r) {
        if (!r.ok) throw new Error("list");
        return r.json();
      }).then(function (d) {
        var by = {};
        (d.entries || []).forEach(function (e) { by[e.id] = e; });
        return { meta: d.meta || {}, by: by };
      }).catch(function () { listJob = null; return { meta: {}, by: {} }; });
    }
    return listJob;
  }
  function libraryText() {
    if (!textJob) {
      textJob = fetch(LIBRARY + "library-text.json", { credentials: "same-origin" }).then(function (r) {
        if (!r.ok) throw new Error("text");
        return r.json();
      }).then(function (d) { return (d && d.text) || {}; })
        .catch(function () { textJob = null; return null; });
    }
    return textJob;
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
  function workAddress(e) {
    if (!e) return "";
    var url = String(e.url || "");
    if (/^https?:\/\//i.test(url)) return url;
    return e.doi ? "https://doi.org/" + e.doi : "";
  }

  // ------------------------------------------------------------ what stands

  // The counts of a screening, from the decisions that stand: the same for the
  // figure, the log's methods paragraph and the screen.
  function flowCounts(d) {
    var c = { found: 0, duplicates: 0, screened: d.works.length, excluded: 0, sought: 0, toScreen: 0,
      notRetrieved: 0, assessed: 0, ftExcluded: 0, included: 0, toAssess: 0, reasons: {}, toSettle: 0 };
    (d.sources || []).forEach(function (s) { c.found += s.found; c.duplicates += s.found - s.added; });
    var unsettled = { ta: {}, ft: {} };
    if (d.differences) ["ta", "ft"].forEach(function (r) {
      (d.differences[r] || []).forEach(function (x) { if (!x.settled) { unsettled[r][x.work] = true; c.toSettle++; } });
    });
    d.works.forEach(function (w) {
      var v = d.final.ta[w[0]];
      if (!v) { if (!unsettled.ta[w[0]]) c.toScreen++; }
      else if (v.verdict === "exclude") c.excluded++;
      else c.sought++;
    });
    (d.inFullText || []).forEach(function (w) {
      var v = d.final.ft[w];
      if (!v) { if (!unsettled.ft[w]) c.toAssess++; return; }
      if (v.verdict === "notfound") { c.notRetrieved++; return; }
      c.assessed++;
      if (v.verdict === "exclude") {
        c.ftExcluded++;
        var why = v.reason || "No reason given";
        c.reasons[why] = (c.reasons[why] || 0) + 1;
      } else c.included++;
    });
    c.final = !c.toScreen && !c.toAssess && !c.toSettle && c.screened > 0;
    return c;
  }

  function notFinalWords(c) {
    var bits = [];
    if (c.toScreen) bits.push(count(c.toScreen, "record", "records") + " still to screen");
    if (c.toAssess) bits.push(count(c.toAssess, "report", "reports") + " still to assess");
    if (c.toSettle) bits.push(count(c.toSettle, "difference", "differences") + " still to settle");
    return bits.length ? "Not final: " + bits.join(", ") : "";
  }

  // ------------------------------------------------------------ the frame

  function toolBody(me, name, lede) { return K.toolPage(me, name, lede); }
  function trouble(body, r) {
    clear(body);
    add(body, message(r && r.status === 404 ? "That screening is not there, or it is not yours to open." :
      (r && r.data && r.data.error) || "This could not be loaded. Please try again a little later.", "error"),
      h("p", null, h("a", { href: PAGES.tools + "?tool=screen", text: "All Your Screenings" })));
  }
  function section(title, open, kids) {
    var d = h("details", { class: "pv-ws-scr-sec" }, h("summary", null, h("span", { class: "pv-ws-scr-sec-t", text: title })), kids);
    if (open) d.open = true;
    return d;
  }

  // ============================================================ the list of screenings

  // Which screening: one the reader owns or screens as the second screener,
  // or a new one for a project. `tool` is the tool to open it in.
  function chooser(me, body, tool, data) {
    clear(body);
    var own = data.own || [], joined = tool === "screen" ? data.joined || [] : [];
    var open = function (id) { return PAGES.tools + "?tool=" + tool + "&s=" + encodeURIComponent(id); };
    if (own.length || joined.length) {
      var list = h("ul", { class: "pv-ws-scr-list" });
      own.forEach(function (s) {
        add(list, h("li", { class: "pv-ws-scr-item" },
          h("a", { class: "pv-ws-scr-item-t", href: open(s.id), text: s.title || "Untitled" }),
          h("span", { class: "pv-ws-small", text: count(s.works, "work", "works") + " · " + thousands(s.ta) + " decided by title and abstract"
            + (s.ft ? " · " + thousands(s.ft) + " by full text" : "") + (s.second ? " · with " + s.second : "") })));
      });
      joined.forEach(function (s) {
        add(list, h("li", { class: "pv-ws-scr-item" },
          h("a", { class: "pv-ws-scr-item-t", href: open(s.id), text: s.title || "Untitled" }),
          h("span", { class: "pv-ws-small", text: "You screen with " + s.owner + " · " + count(s.works, "work", "works") + " · "
            + thousands(s.ta) + " decided by you" })));
      });
      add(body, h("section", { class: "pv-ws-section" }, h("h3", { class: "pv-ws-h", text: "Your Screenings" }), list));
    } else if (tool !== "screen") {
      add(body, message("You have no screening yet. A screening starts in Screen.", null),
        h("p", null, h("a", { class: "pv-ws-btn is-main", href: PAGES.tools + "?tool=screen", text: "Open Screen" })));
      return;
    }
    if (tool === "screen") add(body, startBox(me));
  }

  // A new screening, for one project. One for each project.
  function startBox(me, only) {
    var box = h("section", { class: "pv-ws-section pv-ws-scr-start" });
    add(box, h("h3", { class: "pv-ws-h", text: "Start a Screening" }),
      h("p", null, "A screening belongs to a project. Put works into it from the Library, then decide on them one at a time, first by title and abstract and then by full text."));
    W.projects().then(function (list) {
      if (only) list = list.filter(function (p) { return p.id === only; });
      if (!list.length) {
        add(box, h("p", null, h("a", { class: "pv-ws-btn is-main", href: PAGES.projects + "?new=1", text: "Make a Project First" })));
        return;
      }
      var pick = h("select", { class: "pv-ws-pick-s", id: "pv-scr-new", "aria-label": "The project" },
        list.length > 1 ? h("option", { value: "", text: "Pick a project" }) : null,
        list.map(function (p) { return h("option", { value: p.id, text: p.title }); }));
      var said = K.says();
      var go = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
        if (!pick.value) { said.textContent = "Please pick a project."; return; }
        go.disabled = true;
        api("/api/screens", { method: "POST", body: { project: pick.value } }).then(function (r) {
          go.disabled = false;
          if (!r.ok) { said.textContent = r.data.error || "It could not be started."; return; }
          location.href = PAGES.tools + "?tool=screen&s=" + encodeURIComponent(r.data.id);
        });
      } }, "Start");
      add(box, h("p", { class: "pv-ws-tool-row" }, pick, go, said));
    });
    return box;
  }

  // ============================================================ B. Screen

  function screenTool(me, state) {
    var body = toolBody(me, "Screen", "Decide on works one at a time, by title and abstract and then by full text, alone or with a second screener.");
    K.waiting(body);
    if (state.join) return joinPage(me, body, state.join);
    if (state.s) return openScreening(me, body, state.s, state);
    api("/api/screens").then(function (r) {
      if (!r.ok) return trouble(body, r);
      if (state.p) {
        var hit = (r.data.own || []).filter(function (s) { return s.project_id === state.p; })[0];
        if (hit) { openScreening(me, body, hit.id, state); return; }
        clear(body);
        add(body, startBox(me, state.p));
        return;
      }
      chooser(me, body, "screen", r.data);
    });
  }

  function openScreening(me, body, id, state) {
    var findIt = window.PVFindIt ? window.PVFindIt.get() : Promise.resolve("");
    Promise.all([api("/api/screens/" + encodeURIComponent(id)), libraryList(), findIt]).then(function (r) {
      if (!r[0].ok) return trouble(body, r[0]);
      // Find It at My Library (batch 8, Part B): the reader's own link resolver.
      r[1].findBase = r[2] || "";
      drawScreening(me, body, r[0].data, r[1], state);
    });
  }

  function drawScreening(me, body, d, lib, state) {
    var owner = d.role === "owner";
    var S = { round: state.r === "ft" ? "ft" : "ta", at: 0, undo: [], text: null, reason: "" };
    var reload = function (keep) {
      api("/api/screens/" + encodeURIComponent(d.screening.id)).then(function (r) {
        if (!r.ok) return trouble(body, r);
        d = r.data;
        if (!keep) S.at = firstOpen();
        drawAll();
      });
    };
    libraryText().then(function (t) { S.text = t || {}; if (S.card) drawCard(); });

    function list() { return S.round === "ta" ? d.works.map(function (w) { return w[0]; }) : d.inFullText || []; }
    function workOf(id) {
      for (var i = 0; i < d.works.length; i++) if (d.works[i][0] === id) return d.works[i];
      return null;
    }
    function mine(work) { return d.mine[S.round][work] || null; }
    function firstOpen() {
      var l = list();
      for (var i = 0; i < l.length; i++) if (!d.mine[S.round][l[i]]) return i;
      return 0;
    }
    function nextOpen(from) {
      var l = list();
      for (var i = from + 1; i < l.length; i++) if (!d.mine[S.round][l[i]]) return i;
      for (var j = 0; j <= from && j < l.length; j++) if (!d.mine[S.round][l[j]]) return j;
      return Math.min(from + 1, l.length - 1);
    }
    function decided(round) {
      var l = round === "ta" ? d.works.map(function (w) { return w[0]; }) : d.inFullText || [];
      return l.filter(function (w) { return d.mine[round][w]; }).length;
    }
    // With one screener, the full-text round is the works the owner keeps, at once.
    function syncSingle() {
      if (d.two) return;
      d.final = { ta: {}, ft: {} };
      ["ta", "ft"].forEach(function (r) {
        Object.keys(d.mine[r]).forEach(function (w) { d.final[r][w] = { verdict: d.mine[r][w].verdict, reason: d.mine[r][w].reason }; });
      });
      d.inFullText = d.works.map(function (w) { return w[0]; }).filter(function (w) {
        var v = d.mine.ta[w];
        return v && (v.verdict === "include" || v.verdict === "maybe");
      });
      Object.keys(d.final.ft).forEach(function (w) { if (d.inFullText.indexOf(w) < 0) delete d.final.ft[w]; });
    }

    var top = h("div"), roundBar = h("div", { class: "pv-ws-scr-rounds", role: "tablist", "aria-label": "The two rounds" });
    var cardBox = h("div", { class: "pv-ws-scr-cardbox" });
    var said = h("p", { class: "pv-ws-scr-said", role: "status", "aria-live": "polite" });
    var below = h("div", { class: "pv-ws-scr-below" });

    function drawAll() {
      clear(body);
      syncSingle();
      clear(top);
      add(top,
        h("p", { class: "pv-ws-small pv-ws-noprint" }, h("a", { href: PAGES.tools + "?tool=screen", text: "All Your Screenings" }),
          owner && d.screening.projectId ? [h("span", { class: "pv-ws-dot", "aria-hidden": "true", text: " · " }),
            h("a", { href: PAGES.projects + "?p=" + encodeURIComponent(d.screening.projectId), text: "The Project" })] : null),
        h("h2", { class: "pv-ws-scr-title", text: d.screening.title || "Untitled" }),
        twoLine());
      add(body, top, roundBar, said, cardBox, below);
      drawRounds();
      drawCard();
      drawBelow();
    }

    function twoLine() {
      if (!d.two) return null;
      if (owner) {
        var p = d.progress[S.round];
        return h("p", { class: "pv-ws-scr-two" }, h("strong", { text: d.second.name }),
          " screens with you. They have decided " + thousands(p.other) + " of " + thousands(p.of) + " by " + ROUND_SMALL[S.round]
          + ". You see each other's decisions once you have both finished a round.");
      }
      return h("p", { class: "pv-ws-scr-two" }, "You screen with ", h("strong", { text: d.owner.name }),
        ". You see the works, the criteria and your own decisions. You will not see " + d.owner.name
        + "'s decisions until you have both finished a round.");
    }

    function drawRounds() {
      clear(roundBar);
      ["ta", "ft"].forEach(function (r) {
        var of = r === "ta" ? d.works.length : (d.inFullText || []).length;
        var b = h("button", { type: "button", role: "tab", class: "pv-ws-scr-round" + (S.round === r ? " is-on" : ""),
          "aria-selected": S.round === r ? "true" : "false", onclick: function () {
            if (S.round === r) return;
            S.round = r; S.at = firstOpen(); S.undo = [];
            drawAll();
          } },
          h("span", { class: "pv-ws-scr-round-t", text: (r === "ta" ? "1. " : "2. ") + ROUND[r] }),
          h("span", { class: "pv-ws-scr-round-n", text: thousands(decided(r)) + " of " + thousands(of) + " decided" }));
        add(roundBar, b);
      });
    }

    // ---- the card: one work

    function drawCard() {
      clear(cardBox);
      var l = list();
      S.card = null;
      if (!d.works.length) {
        add(cardBox, h("div", { class: "pv-ws-scr-empty" },
          h("p", { class: "pv-ws-scr-empty-t", text: "No works in this screening yet." }),
          owner ? h("p", null, "Search and filter the ", h("a", { href: LIBRARY, text: "Library" }),
            ", then press Screen These Works above its list. Or add the works of the project or of your shelf under Add Works.")
            : h("p", null, d.owner.name + " has not put works into it yet.")));
        return;
      }
      if (!l.length) {
        add(cardBox, h("div", { class: "pv-ws-scr-empty" },
          h("p", { class: "pv-ws-scr-empty-t", text: "No work has been sent on to the full texts yet." }),
          h("p", null, d.two
            ? "A work comes here once you have both finished the first round, your decisions have been compared, and its verdict is Include or Maybe."
            : "A work you mark Include or Maybe by title and abstract comes here.")));
        return;
      }
      if (S.at >= l.length) S.at = l.length - 1;
      var id = l[S.at];
      var w = workOf(id) || [id, "", "", 0];
      var e = lib.by[id];
      var m = mine(id);
      var done = decided(S.round);

      var reasons = d.screening.reasons || [];
      var ref = h("p", { class: "pv-ws-scr-ref" }, e ? citeEl(e.citation || e.title, w[1]) : h("span", { text: w[1] || id }));
      var abs = h("p", { class: "pv-ws-scr-abs" });
      if (!e) abs.textContent = "This work is no longer in the Library. Its reference above is the one it had when it was added.";
      else if (!(e.has_abstract || e.abstract)) abs.textContent = "The Library holds no abstract for this work.";
      else if (!S.text) abs.textContent = "Loading the abstract…";
      else abs.textContent = (S.text[id] && S.text[id].abstract) || e.abstract || "The Library holds no abstract for this work.";
      var link = workAddress(e);

      var card = h("article", { class: "pv-ws-scr-card" + (m ? " is-" + m.verdict : ""), "aria-label": "Work " + (S.at + 1) + " of " + l.length },
        h("p", { class: "pv-ws-scr-where" },
          h("span", { text: "Work " + thousands(S.at + 1) + " of " + thousands(l.length) }),
          h("span", { text: thousands(done) + " decided" }),
          w[3] ? h("span", { text: "From search " + w[3] }) : null,
          m ? h("span", { class: "pv-ws-scr-mine is-" + m.verdict, text: "Your decision: " + WORDS[m.verdict] + (m.reason ? ", " + m.reason : "") }) : null),
        ref, abs,
        link || (lib.findBase && e) ? h("p", { class: "pv-ws-small pv-ws-scr-open" },
          link ? h("a", { href: link, target: "_blank", rel: "noopener", text: S.round === "ft" ? "Open the Full Text" : "Open the Work" }) : null,
          lib.findBase && e && window.PVFindIt ? window.PVFindIt.links(lib.findBase, e) : null) : null);

      var locked = m && m.locked;
      var buttons = h("div", { class: "pv-ws-scr-decide", role: "group", "aria-label": "Your decision" });
      VERDICTS[S.round].forEach(function (v) {
        add(buttons, h("button", { type: "button", class: "pv-ws-scr-v is-" + v + (m && m.verdict === v ? " is-on" : ""),
          "aria-pressed": m && m.verdict === v ? "true" : "false", disabled: locked || undefined,
          onclick: function () { press(v); } },
          h("span", { text: WORDS[v] }), h("kbd", { text: KEY_OF[S.round][v] })));
      });
      var reasonPick = null;
      if (reasons.length) {
        reasonPick = h("select", { class: "pv-ws-pick-s", id: "pv-scr-reason", disabled: locked || undefined },
          h("option", { value: "", text: S.round === "ft" ? "Pick a reason to exclude" : "A reason to exclude (if you wish)" }),
          reasons.map(function (x) { return h("option", { value: x, text: x, selected: (m && m.reason === x) || (!m && S.reason === x) || undefined }); }));
        reasonPick.addEventListener("change", function () { S.reason = reasonPick.value; });
      }
      var undo = h("button", { type: "button", class: "pv-ws-btn is-s", disabled: !S.undo.length || undefined, onclick: undoLast },
        "Undo ", h("kbd", { text: "U" }));
      var nav = h("p", { class: "pv-ws-scr-nav" },
        h("button", { type: "button", class: "pv-ws-btn is-s", disabled: S.at === 0 || undefined, onclick: function () { S.at--; drawCard(); } }, "Previous"),
        h("button", { type: "button", class: "pv-ws-btn is-s", disabled: S.at >= l.length - 1 || undefined, onclick: function () { S.at++; drawCard(); } }, "Next"),
        h("button", { type: "button", class: "pv-ws-btn is-s", onclick: function () { S.at = nextOpen(S.at); drawCard(); } }, "Next Undecided"),
        undo);
      add(cardBox, card, buttons,
        reasonPick ? h("p", { class: "pv-ws-scr-reason" }, h("label", { for: "pv-scr-reason", class: "visually-hidden", text: "Reason" }), reasonPick,
          // Said here too, beside the box, where the reader is (the full check
          // of 7 December 2026: the line at the top of the card was out of sight).
          h("span", { class: "pv-ws-small pv-ws-scr-reason-said", id: "pv-scr-reason-said", role: "status", "aria-live": "polite" }))
          : S.round === "ft" ? h("p", { class: "pv-ws-small", text: owner
            ? "To exclude a full text you need a reason. Write your reasons under Criteria and Reasons."
            : d.owner.name + " has written no reasons to exclude yet." }) : null,
        locked ? h("p", { class: "pv-ws-small", text: "This decision was compared with the other screener's, so it stands as it is." }) : null,
        nav,
        h("p", { class: "pv-ws-small pv-ws-scr-keys", text: "Keys: " + VERDICTS[S.round].map(function (v) { return KEY_OF[S.round][v] + " " + WORDS[v]; }).join(", ")
          + ", U Undo, the arrows to move. On a phone, swipe right to include and left to exclude." }));
      S.card = card;
      swipe(card);
    }

    function press(verdict, keyboard) {
      var l = list();
      var id = l[S.at];
      if (!id) return;
      var m = mine(id);
      if (m && m.locked) { said.textContent = "This decision was compared with the other screener's, so it stands as it is."; return; }
      var reason = "";
      if (verdict === "exclude") {
        var pick = document.getElementById("pv-scr-reason");
        reason = pick ? pick.value : "";
        if (S.round === "ft" && !reason) {
          said.textContent = (d.screening.reasons || []).length ? "Pick a reason to exclude first." : "Write your reasons first, under Criteria and Reasons.";
          var near = document.getElementById("pv-scr-reason-said");
          if (near) near.textContent = said.textContent;
          if (pick) pick.focus();
          return;
        }
      }
      send(id, verdict, reason, false, keyboard);
    }

    var busy = false;
    function send(id, verdict, reason, fromUndo) {
      if (busy) return;
      busy = true;
      var round = S.round;
      var before = d.mine[round][id] || null;
      api("/api/screens/" + encodeURIComponent(d.screening.id) + "/decide", { method: "POST",
        body: { work: id, round: round, verdict: verdict, reason: reason || "" } }).then(function (r) {
        busy = false;
        if (!r.ok) { said.textContent = r.data.error || "That decision could not be saved. Please try again."; return; }
        if (!r.data.same && !fromUndo) S.undo.push({ round: round, work: id, before: before ? { verdict: before.verdict, reason: before.reason } : null });
        if (verdict === null) delete d.mine[round][id];
        else d.mine[round][id] = { verdict: verdict, reason: reason || "", changes: before ? before.changes + 1 : 0, locked: false };
        if (r.data.compared) {
          said.textContent = "You have both finished the " + (r.data.compared.round === "ta" ? "first" : "second") + " round. Your decisions were compared, and the scores are under Agreement.";
          reload(false);
          return;
        }
        said.textContent = fromUndo
          ? "Undone. " + (verdict ? "It is " + WORDS[verdict] + (reason ? ", " + reason : "") + " again." : "It is not decided yet.")
          : verdict ? WORDS[verdict] + (reason ? ", " + reason : "") + ". Saved." : "Taken back.";
        syncSingle();
        if (!fromUndo) S.at = nextOpen(list().indexOf(id));
        drawRounds();
        drawCard();
        drawBelowCounts();
      });
    }

    function undoLast() {
      var last = S.undo.pop();
      if (!last) return;
      if (last.round !== S.round) { S.round = last.round; drawAll(); }
      var at = list().indexOf(last.work);
      if (at >= 0) S.at = at;
      send(last.work, last.before ? last.before.verdict : null, last.before ? last.before.reason : "", true);
    }

    // The keys: I, M, E (and N in the second round), U, and the arrows.
    function onKey(ev) {
      if (!document.body.contains(cardBox)) { document.removeEventListener("keydown", onKey); return; }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var t = ev.target && ev.target.tagName;
      if (t === "INPUT" || t === "TEXTAREA" || t === "SELECT" || (ev.target && ev.target.isContentEditable)) return;
      var k = (ev.key || "").toLowerCase();
      if (KEYS[S.round][k]) { ev.preventDefault(); press(KEYS[S.round][k], true); return; }
      if (k === "u") { ev.preventDefault(); undoLast(); return; }
      if (k === "arrowright" && S.at < list().length - 1) { ev.preventDefault(); S.at++; drawCard(); return; }
      if (k === "arrowleft" && S.at > 0) { ev.preventDefault(); S.at--; drawCard(); }
    }
    document.addEventListener("keydown", onKey);

    // On a phone: a swipe right includes, a swipe left excludes. The buttons
    // stay, and Maybe is a button.
    function swipe(card) {
      var x0 = null, y0 = null;
      card.addEventListener("touchstart", function (e) {
        if (e.touches.length !== 1) return;
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
        card.style.transition = "none";
      }, { passive: true });
      card.addEventListener("touchmove", function (e) {
        if (x0 === null) return;
        var dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
        if (Math.abs(dy) > Math.abs(dx)) return;
        card.style.transform = "translateX(" + Math.round(dx * 0.6) + "px)";
        card.classList.toggle("is-going-in", dx > 60);
        card.classList.toggle("is-going-out", dx < -60);
      }, { passive: true });
      card.addEventListener("touchend", function (e) {
        if (x0 === null) return;
        var t = e.changedTouches[0];
        var dx = t.clientX - x0, dy = t.clientY - y0;
        x0 = null;
        card.style.transition = "";
        card.style.transform = "";
        card.classList.remove("is-going-in", "is-going-out");
        if (Math.abs(dx) < 90 || Math.abs(dy) > 70) return;
        press(dx > 0 ? "include" : "exclude");
      });
    }

    // ---- under the card

    var countsLine = null;
    function drawBelowCounts() {
      if (!countsLine) return;
      clear(countsLine);
      var c = flowCounts(d);
      add(countsLine, h("span", { text: count(c.screened, "work", "works") + " in the screening" }),
        h("span", { text: thousands(c.sought) + " sent on to the full texts" }),
        h("span", { text: thousands(c.included) + " included" }),
        c.final ? null : h("span", { class: "pv-ws-scr-notfinal", text: notFinalWords(c) }));
    }

    function drawBelow() {
      clear(below);
      countsLine = h("p", { class: "pv-ws-scr-counts" });
      drawBelowCounts();
      add(below, countsLine);
      if (owner) {
        add(below, h("p", { class: "pv-ws-tool-row pv-ws-scr-links" },
          h("a", { class: "pv-ws-btn", href: PAGES.tools + "?tool=flow&s=" + encodeURIComponent(d.screening.id) }, W.icon("flow"), "Review Flow Figure"),
          h("a", { class: "pv-ws-btn", href: PAGES.tools + "?tool=log&s=" + encodeURIComponent(d.screening.id) }, W.icon("log"), "Research Log")));
      }
      add(below, criteriaSection());
      if (owner) add(below, addSection());
      if (d.two && (d.compare.ta || d.compare.ft)) add(below, agreementSection());
      add(below, secondSection());
      add(below, allWorksSection());
      if (owner) add(below, deleteRow());
    }

    function criteriaSection() {
      var reasons = d.screening.reasons || [];
      if (!owner) {
        return section("Criteria and Reasons", !Object.keys(d.mine.ta).length, [
          h("h4", { class: "pv-ws-label-s", text: "The Criteria" }),
          h("p", { class: "pv-ws-scr-criteria", text: d.screening.criteria || "Not written yet." }),
          h("h4", { class: "pv-ws-label-s", text: "Reasons to Exclude" }),
          reasons.length ? h("ul", null, reasons.map(function (x) { return h("li", { text: x }); })) : h("p", { text: "None written yet." })]);
      }
      var crit = h("textarea", { class: "pv-ws-in pv-ws-scr-ta", id: "pv-scr-criteria", rows: "6", maxlength: "4000" });
      crit.value = d.screening.criteria || "";
      var rs = h("textarea", { class: "pv-ws-in pv-ws-scr-ta", id: "pv-scr-reasons", rows: "5" });
      rs.value = reasons.join("\n");
      var said2 = K.says();
      var save = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
        var list2 = rs.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
        if (list2.length > 20) { said2.textContent = "Twenty reasons at most."; return; }
        save.disabled = true;
        api("/api/screens/" + encodeURIComponent(d.screening.id), { method: "PATCH", body: { criteria: crit.value, reasons: list2 } }).then(function (r) {
          save.disabled = false;
          if (!r.ok) { said2.textContent = r.data.error || "They could not be saved."; return; }
          d.screening.criteria = crit.value.trim();
          d.screening.reasons = list2;
          K.saying(said2, r.data.same ? "Nothing changed" : "Saved. The log keeps this version.");
          drawCard();
        });
      } }, "Save");
      return section("Criteria and Reasons", !d.screening.criteria, [
        h("label", { for: "pv-scr-criteria", class: "pv-wc-label", text: "The criteria of your review" }),
        h("p", { class: "pv-ws-hint", text: "In plain words: what a work must be to be included. Every version you save stays in the Research Log." }),
        crit,
        h("label", { for: "pv-scr-reasons", class: "pv-wc-label", text: "Your reasons to exclude, one on each line" }),
        h("p", { class: "pv-ws-hint", text: "Up to twenty. An exclusion of a full text needs one of them." }),
        rs,
        h("p", { class: "pv-ws-tool-row" }, save, said2)]);
    }

    function addSection() {
      var said3 = K.says();
      function from(kind, button) {
        button.disabled = true;
        said3.textContent = "Adding…";
        api("/api/screens/" + encodeURIComponent(d.screening.id) + "/works", { method: "POST", body: { source: { kind: kind } } }).then(function (r) {
          button.disabled = false;
          if (!r.ok) { said3.textContent = r.data.error || "They could not be added."; return; }
          said3.textContent = count(r.data.added, "work", "works") + " added" + (r.data.duplicates ? ", " + thousands(r.data.duplicates) + " already in it" : "") + ".";
          reload(true);
        });
      }
      var searches = h("ol", { class: "pv-ws-scr-searches" });
      (d.sources || []).forEach(function (s) { add(searches, h("li", { text: searchWords(s) })); });
      var pBtn = d.screening.projectId ? h("button", { class: "pv-ws-btn", type: "button", onclick: function (e) { from("project", e.currentTarget); } }, "Add the Works of the Project") : null;
      var shBtn = h("button", { class: "pv-ws-btn", type: "button", onclick: function (e) { from("shelf", e.currentTarget); } }, "Add the Works on Your Shelf");
      return section("Add Works", !d.works.length, [
        h("p", null, "From the Library: search and filter it, then press Screen These Works above its list. ",
          h("a", { href: LIBRARY, text: "Open the Library" }), "."),
        h("p", { class: "pv-ws-tool-row" }, pBtn, shBtn, said3),
        h("p", { class: "pv-ws-small", text: "A work already in the screening is counted as a duplicate and not added twice. A screening keeps every work it was given. One that does not belong is excluded with a reason." }),
        (d.sources || []).length ? [h("h4", { class: "pv-ws-label-s", text: "The Searches" }), searches] : null]);
    }

    function agreementSection() {
      var kids = [];
      ["ta", "ft"].forEach(function (r) {
        var c = d.compare[r];
        if (!c) return;
        kids.push(h("h4", { class: "pv-ws-label-s", text: ROUND[r] }), agreementBlock(c, owner ? "You" : d.owner.name, owner ? d.second.name : "You"));
        var diffs = (d.differences && d.differences[r]) || [];
        if (diffs.length) kids.push(differencesBlock(r, diffs));
      });
      return section("Agreement", true, kids);
    }

    function differencesBlock(r, diffs) {
      var open = diffs.filter(function (x) { return !x.settled; }).length;
      var ul = h("ul", { class: "pv-ws-scr-diffs" });
      var otherName = owner ? d.second.name : d.owner.name;
      diffs.forEach(function (x) {
        var w = workOf(x.work);
        var e = lib.by[x.work];
        var li = h("li", { class: "pv-ws-scr-diff" + (x.settled ? " is-settled" : "") },
          h("p", { class: "pv-ws-scr-diff-ref" }, e ? citeEl(e.citation || e.title, w ? w[1] : x.work) : h("span", { text: w ? w[1] : x.work })),
          h("p", { class: "pv-ws-small", text: "You: " + WORDS[x.mine.verdict] + (x.mine.reason ? ", " + x.mine.reason : "")
            + " · " + otherName + ": " + WORDS[x.theirs.verdict] + (x.theirs.reason ? ", " + x.theirs.reason : "") }));
        if (x.settled) add(li, h("p", { class: "pv-ws-small", text: "Settled: " + WORDS[x.settled.verdict] + (x.settled.reason ? ", " + x.settled.reason : "") }));
        else if (!owner) add(li, h("p", { class: "pv-ws-small", text: "Waiting for " + d.owner.name + " to settle it." }));
        if (owner) add(li, settleRow(r, x));
        add(ul, li);
      });
      return h("div", null, h("p", { class: "pv-ws-small", text: count(diffs.length, "difference", "differences") + (open ? ", " + thousands(open) + " still to settle" : ", all settled") + "." }), ul);
    }

    function settleRow(r, x) {
      var said4 = K.says();
      var reasons = d.screening.reasons || [];
      var pick = reasons.length ? h("select", { class: "pv-ws-pick-s", "aria-label": "Reason" },
        h("option", { value: "", text: r === "ft" ? "Reason to exclude" : "No reason" }),
        reasons.map(function (y) { return h("option", { value: y, text: y }); })) : null;
      var row = h("p", { class: "pv-ws-tool-row pv-ws-scr-settle" }, h("span", { class: "pv-ws-small", text: x.settled ? "Settle again:" : "Settle as:" }));
      VERDICTS[r].forEach(function (v) {
        add(row, h("button", { type: "button", class: "pv-ws-btn is-s", onclick: function () {
          var reason = v === "exclude" && pick ? pick.value : "";
          if (r === "ft" && v === "exclude" && !reason) { said4.textContent = "Pick a reason first."; return; }
          api("/api/screens/" + encodeURIComponent(d.screening.id) + "/settle", { method: "POST", body: { round: r, work: x.work, verdict: v, reason: reason } })
            .then(function (res) {
              if (!res.ok) { said4.textContent = res.data.error || "It could not be settled."; return; }
              reload(true);
            });
        } }, WORDS[v]));
      });
      if (pick) add(row, pick);
      add(row, said4);
      return row;
    }

    function secondSection() {
      if (!owner) {
        var said5 = K.says();
        var leave = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
          var row = leave.parentNode;
          var ask = h("span", { class: "pv-ws-ask" },
            h("span", { text: "Leave this screening? Your decisions on it go with you. " + d.owner.name + " keeps the scores already worked out." }),
            h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
              api("/api/screens/" + encodeURIComponent(d.screening.id) + "/leave", { method: "POST", body: {} }).then(function (r) {
                if (!r.ok) { said5.textContent = r.data.error || "That did not work."; return; }
                location.href = PAGES.tools + "?tool=screen";
              });
            } }, "Yes, Leave"),
            h("button", { class: "pv-ws-btn", type: "button", onclick: function () { row.replaceChild(leave, ask); } }, "Stay"));
          row.replaceChild(ask, leave);
        } }, "Leave This Screening");
        return section("Screening With " + d.owner.name, false, [
          h("p", null, "You are the second screener. You see the works, the criteria, the reasons and your own decisions, and nothing else of "
            + d.owner.name + "'s. Once you have both decided every work of a round, the server compares your decisions once, and you both see the scores and the differences. "
            + d.owner.name + " settles a difference."),
          h("p", { class: "pv-ws-tool-row" }, leave, said5)]);
      }
      var said6 = K.says();
      var kids = [];
      if (d.second) {
        var remove = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
          var row = remove.parentNode;
          var ask = h("span", { class: "pv-ws-ask" },
            h("span", { text: "Remove " + d.second.name + "? Their decisions go with them. The scores already worked out stay in your log." }),
            h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
              api("/api/screens/" + encodeURIComponent(d.screening.id) + "/second", { method: "DELETE" }).then(function (r) {
                if (!r.ok) { said6.textContent = r.data.error || "That did not work."; return; }
                reload(true);
              });
            } }, "Yes, Remove"),
            h("button", { class: "pv-ws-btn", type: "button", onclick: function () { row.replaceChild(remove, ask); } }, "Keep Them"));
          row.replaceChild(ask, remove);
        } }, "Remove the Second Screener");
        kids.push(h("p", null, h("strong", { text: d.second.name }), " joined on " + dateOf(d.second.joined) + ". By titles and abstracts they have decided "
          + thousands(d.progress.ta.other) + " of " + thousands(d.progress.ta.of) + (d.progress.ft.of ? ", by full texts " + thousands(d.progress.ft.other) + " of " + thousands(d.progress.ft.of) : "") + "."),
          h("p", { class: "pv-ws-tool-row" }, remove, said6));
      } else if (!d.canInvite) {
        kids.push(h("p", null, "A second screener can join the screening of an account. Sign up to invite one."));
      } else {
        var linkBox = h("div");
        var invite = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
          invite.disabled = true;
          api("/api/screens/" + encodeURIComponent(d.screening.id) + "/invite", { method: "POST", body: {} }).then(function (r) {
            invite.disabled = false;
            if (!r.ok) { said6.textContent = r.data.error || "The link could not be made."; return; }
            var url = WORKSPACE_ADDRESS + "tools.html?tool=screen&join=" + encodeURIComponent(r.data.key);
            if (location.hostname !== "populiverse.com") url = location.origin + PAGES.tools + "?tool=screen&join=" + encodeURIComponent(r.data.key);
            var field = h("input", { class: "pv-ws-in", type: "text", readonly: true, value: url, "aria-label": "The link for your second screener" });
            var copy = h("button", { class: "pv-ws-btn", type: "button", onclick: function () { copyText(url, copy, "Copy the Link", "Copied"); } }, "Copy the Link");
            clear(linkBox);
            add(linkBox, h("p", { class: "pv-ws-scr-invite" }, field, copy),
              h("p", { class: "pv-ws-small", text: "This link is shown once. It works once, until " + dateOf(r.data.expires)
                + ". Send it yourself to the person you choose. They need an account of the Workspace." }));
            invite.textContent = "Make a New Link";
          });
        } }, d.invite ? "Make a New Link" : "Invite a Second Screener");
        kids.push(h("p", null, "A second screener decides on the same works without seeing your decisions. Once you have both finished a round, the server compares your decisions and works out the share of agreement, Cohen's kappa and Krippendorff's alpha. You settle each difference."),
          d.invite ? h("p", { class: "pv-ws-small", text: "An invitation is open until " + dateOf(d.invite.expires) + ". A new link takes its place." }) : null,
          h("p", { class: "pv-ws-tool-row" }, invite, d.invite ? h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
            api("/api/screens/" + encodeURIComponent(d.screening.id) + "/invite", { method: "DELETE" }).then(function () { reload(true); });
          } }, "Withdraw the Invitation") : null, said6),
          linkBox);
      }
      return section("Second Screener", false, kids);
    }

    function allWorksSection() {
      var filter = h("select", { class: "pv-ws-pick-s", "aria-label": "Show" },
        h("option", { value: "", text: "Every work of this round" }),
        h("option", { value: "open", text: "Not decided yet" }),
        VERDICTS[S.round].map(function (v) { return h("option", { value: v, text: WORDS[v] }); }));
      var tbody = h("tbody");
      var more = h("p");
      var shown = 100;
      function fill() {
        clear(tbody); clear(more);
        var l = list();
        var rows = l.map(function (id, i) { return [id, i]; }).filter(function (x) {
          var m = mine(x[0]);
          return !filter.value || (filter.value === "open" ? !m : m && m.verdict === filter.value);
        });
        rows.slice(0, shown).forEach(function (x) {
          var w = workOf(x[0]) || [x[0], ""];
          var m = mine(x[0]);
          var stand = d.final[S.round][x[0]];
          add(tbody, h("tr", null,
            h("td", { "data-label": "No.", text: thousands(x[1] + 1) }),
            h("td", { "data-label": "Work" }, h("button", { type: "button", class: "pv-ws-linkish", onclick: function () {
              S.at = x[1]; drawCard(); cardBox.scrollIntoView({ block: "start" });
            } }, w[1] ? (w[1].length > 140 ? w[1].slice(0, 139) + "…" : w[1]) : x[0])),
            h("td", { "data-label": "Your decision", text: m ? WORDS[m.verdict] + (m.reason ? ", " + m.reason : "") : "Not yet" }),
            d.two ? h("td", { "data-label": "Stands", text: stand ? WORDS[stand.verdict] : "Not yet" }) : null));
        });
        if (rows.length > shown) add(more, h("button", { class: "pv-ws-btn", type: "button", onclick: function () { shown += 200; fill(); } }, "Show More"));
        if (!rows.length) add(more, h("span", { class: "pv-ws-small", text: "Nothing to show." }));
      }
      filter.addEventListener("change", function () { shown = 100; fill(); });
      var table = h("table", { class: "pv-ws-table pv-ws-scr-table" },
        h("thead", null, h("tr", null, h("th", { text: "No." }), h("th", { text: "Work" }), h("th", { text: "Your decision" }), d.two ? h("th", { text: "Stands" }) : null)),
        tbody);
      // Get This in R, Python or Stata (batch 8b, F1): every work of the
      // screening, with the reader's own decisions, and what stands where two
      // screen. No tag of the Library.
      var get = window.PVGet ? window.PVGet.button(function () {
        var head = ["library_id", "reference", "year", "search", "your_titles_and_abstracts", "your_full_text", "your_reason"];
        if (d.two) head.push("standing_titles_and_abstracts", "standing_full_text");
        var rows = d.works.map(function (w) {
          var ta = d.mine.ta[w[0]], ft = d.mine.ft[w[0]];
          var row = [w[0], w[1], w[2] || "", w[3], ta ? WORDS[ta.verdict] : "", ft ? WORDS[ft.verdict] : "", (ft && ft.reason) || (ta && ta.reason) || ""];
          if (d.two) row.push(d.final.ta[w[0]] ? WORDS[d.final.ta[w[0]].verdict] : "", d.final.ft[w[0]] ? WORDS[d.final.ft[w[0]].verdict] : "");
          return row;
        });
        return {
          what: "The works of the screening " + (d.screening.title || "Untitled") + ", with " + (owner ? "your decisions" : "your own decisions as the second screener") + ".",
          count: rows.length, unit: ["work", "works"], file: "screening", head: head, rows: rows,
          lines: (function () {
            // The Library's count and date, as the screening's last search of it kept them.
            var lib = (d.sources || []).filter(function (s) { return s.kind === "library" && s.lib_count; }).slice(-1)[0];
            return ["Made in the Workspace of PopuliVerse: " + WORKSPACE_ADDRESS].concat(lib
              ? ["The Library held " + thousands(lib.lib_count) + " works, updated " + dateOf(lib.lib_updated) + ", at the screening's last search of it."] : []);
          })(),
          cite: "Rzazade, Khayyam, ed. 2026–. PopuliVerse Library. https://populiverse.com/library/. Accessed " + K.longDay() + "."
        };
      }, { className: "pv-ws-btn" }) : null;
      var sec = section("All Works of This Round", false, [h("p", { class: "pv-ws-tool-row" }, filter, get), h("div", { class: "pv-ws-table-wrap" }, table), more]);
      sec.addEventListener("toggle", function () { if (sec.open) fill(); });
      return sec;
    }

    function deleteRow() {
      var btn = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
        var row = btn.parentNode;
        var ask = h("span", { class: "pv-ws-ask" },
          h("span", { text: "Delete this screening? Its works, decisions, Research Log and second screener go with it. The project stays." }),
          h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
            api("/api/screens/" + encodeURIComponent(d.screening.id), { method: "DELETE", body: { confirm: "delete" } }).then(function () {
              location.href = PAGES.tools + "?tool=screen";
            });
          } }, "Yes, Delete"),
          h("button", { class: "pv-ws-btn", type: "button", onclick: function () { row.replaceChild(btn, ask); } }, "Keep It"));
        row.replaceChild(ask, btn);
      } }, "Delete This Screening");
      return h("p", { class: "pv-ws-project-foot" }, h("em", { class: "pv-ws-small", text: "The log cannot be changed, only added to." }), btn);
    }

    S.at = firstOpen();
    drawAll();
  }

  // The scores of one comparison, and the table of the two screeners' decisions.
  function agreementBlock(c, rowName, colName) {
    var cats = c.cats || [];
    var table = h("table", { class: "pv-ws-table pv-ws-scr-agree" },
      h("thead", null, h("tr", null, h("th", { text: rowName + " ↓ / " + colName + " →" }),
        cats.map(function (k) { return h("th", { text: WORDS[k] }); }))),
      h("tbody", null, cats.map(function (k, i) {
        return h("tr", null, h("th", { text: WORDS[k] }), cats.map(function (_, j) { return h("td", { text: thousands((c.table[i] || [])[j] || 0) }); }));
      })));
    return h("div", { class: "pv-ws-scr-score" },
      h("p", null, count(c.works, "work", "works") + ", the same verdict on " + thousands(c.same) + " (" + share(c.share) + "). "
        + "Cohen's kappa " + score(c.kappa) + ". Krippendorff's alpha " + score(c.alpha) + "."
        + (c.kappa === null ? " A score is not defined when every work got one same verdict from both." : "")),
      h("div", { class: "pv-ws-table-wrap" }, table),
      h("p", { class: "pv-ws-small", text: "Worked out by the server on " + dateOf(c.at) + ", over every work of the round." }));
  }

  // ============================================================ E. Joining

  function joinPage(me, body, key) {
    try { window.sessionStorage.removeItem(W.JOIN_MARK); } catch (e) { /* nothing kept */ }
    clear(body);
    if (me.guest) {
      add(body, message("A second screener needs an account of the Workspace. Sign up, then open the link again.", null));
      return;
    }
    api("/api/join/" + encodeURIComponent(key)).then(function (r) {
      clear(body);
      if (!r.ok) { add(body, message(r.data.error || "This invitation does not work any more. Please ask for a new link.", "error")); return; }
      if (r.data.own || r.data.already) {
        add(body, message(r.data.own ? "This is your own screening." : "You screen in this one already.", null),
          h("p", null, h("a", { class: "pv-ws-btn is-main", href: PAGES.tools + "?tool=screen&s=" + encodeURIComponent(r.data.id), text: "Open It" })));
        return;
      }
      var said = K.says();
      var join = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
        join.disabled = true;
        api("/api/join/" + encodeURIComponent(key), { method: "POST", body: {} }).then(function (j) {
          join.disabled = false;
          if (!j.ok) { said.textContent = j.data.error || "That did not work."; return; }
          location.href = PAGES.tools + "?tool=screen&s=" + encodeURIComponent(j.data.id);
        });
      } }, "Join");
      var name = r.data.owner;
      add(body, h("section", { class: "pv-ws-section pv-ws-scr-join" },
        h("h3", { class: "pv-ws-h", text: r.data.title || "A Screening" }),
        h("p", null, h("strong", { text: name }), " asks you to screen " + count(r.data.works, "work", "works") + " with them."),
        h("p", null, "You will see the works, the criteria and your own decisions. You will not see " + name + "'s decisions until you have both finished the round."),
        h("p", { class: "pv-ws-tool-row" }, join, said)));
    });
  }

  // ============================================================ the words of a search and of the log

  function searchWords(s) {
    var day = dateOf(s.day || s.created_at);
    if (s.kind === "project") return "Search " + s.n + ", " + day + ": the works of the project. " + count(s.found, "work", "works") + " found, " + thousands(s.added) + " added.";
    if (s.kind === "shelf") return "Search " + s.n + ", " + day + ": the works on the shelf. " + count(s.found, "work", "works") + " found, " + thousands(s.added) + " added.";
    var what = [];
    if (s.words) what.push("searched for “" + s.words + "”");
    if (s.filters) what.push("with " + s.filters);
    return "Search " + s.n + ", " + day + ": the Library" + (s.lib_count ? " (" + thousands(s.lib_count) + " works, updated " + dateOf(s.lib_updated) + ")" : "")
      + (what.length ? ", " + what.join(", ") : ", all of it") + ". " + count(s.found, "work", "works") + " found, " + thousands(s.added) + " added"
      + (s.found - s.added ? ", " + thousands(s.found - s.added) + " already in the screening" : "") + ".";
  }

  function entryWords(e, names) {
    var x = e.data || {};
    switch (e.kind) {
      case "made": return "The screening was started, for the project “" + (x.project || "") + "”.";
      case "search": return searchWords({ n: x.n, kind: x.kind, day: x.day, words: x.words, filters: x.filters, lib_count: x.libCount, lib_updated: x.libUpdated, found: x.found, added: x.added });
      case "criteria": return "The criteria, new version: " + (x.text || "(empty)");
      case "reasons": return "The reasons to exclude, new version: " + ((x.list || []).join(" | ") || "(none)");
      case "note": return "Note: " + (x.text || "");
      case "invited": return "A second screener was invited. The link worked until " + dateOf(x.expires) + ".";
      case "withdrawn": return "The invitation was withdrawn.";
      case "joined": return (x.name || "A second screener") + " joined as the second screener.";
      case "compare": return "The two screeners' decisions by " + ROUND_SMALL[x.round] + " were compared: " + count(x.works, "work", "works")
        + ", the same verdict on " + thousands(x.same) + " (" + share(x.share) + "), Cohen's kappa " + score(x.kappa) + ", Krippendorff's alpha " + score(x.alpha)
        + ", " + count(x.differ, "difference", "differences") + ".";
      case "settle": return "A difference by " + ROUND_SMALL[x.round] + " was settled as " + WORDS[x.verdict] + (x.reason ? ", " + x.reason : "")
        + " (" + names.owner + ": " + WORDS[x.owner] + ", " + (names.second || "the second screener") + ": " + WORDS[x.second] + "): " + (x.title || x.work) + ".";
      case "left": return x.why === "removed" ? "The second screener was removed. Their decisions went with them. The scores above stay."
        : x.why === "deleted" ? "The second screener's account was deleted. Their decisions went with it. The scores above stay."
        : "The second screener left. Their decisions went with them. The scores above stay.";
      default: return e.kind;
    }
  }

  function dayWords(r) {
    var parts = VERDICTS[r.round].filter(function (v) { return r[v]; }).map(function (v) { return thousands(r[v]) + " " + WORDS[v]; });
    var n = VERDICTS[r.round].reduce(function (s, v) { return s + (r[v] || 0); }, 0);
    return count(n, "decision", "decisions") + " by " + ROUND_SMALL[r.round] + (parts.length ? " (" + parts.join(", ") + ")" : "")
      + (r.changed ? ", " + thousands(r.changed) + " of them changing an earlier one" : "") + (r.undone ? ", " + thousands(r.undone) + " taken back" : "") + ".";
  }

  // The methods paragraph, made only of what the log holds and of the
  // decisions that stand.
  function methodsWords(d, log, me) {
    var c = flowCounts(d);
    var out = [];
    var lib = [], own = [];
    (d.sources || []).forEach(function (s) {
      if (s.kind === "library") {
        var bits = [];
        if (s.words) bits.push("for “" + s.words + "”");
        if (s.filters) bits.push("with the filters " + s.filters);
        lib.push("on " + dateOf(s.day) + (bits.length ? " " + bits.join(" ") : "") + " ("
          + (s.lib_count ? thousands(s.lib_count) + " works in the Library, updated " + dateOf(s.lib_updated) + ", " : "")
          + count(s.found, "work", "works") + " found)");
      } else own.push(s.kind === "project" ? "the " + count(s.found, "work", "works") + " of our project" : "the " + count(s.found, "work", "works") + " we had saved in the PopuliVerse Workspace");
    });
    if (lib.length) out.push("We searched the PopuliVerse Library (Rzazade 2026–) " + lib.join(", and ") + ".");
    if (own.length) out.push((lib.length ? "We added " : "We screened ") + own.join(" and ") + ".");
    // Two screeners are named only where the log bears it out: the round was
    // compared by two, or two are screening now. A second screener who joined
    // and left before any comparison leaves the screening the work of one
    // (Fable's check of batch 6, F3).
    var compares = log.filter(function (e) { return e.kind === "compare"; });
    var last = { ta: null, ft: null };
    compares.forEach(function (e) { last[e.data.round] = e.data; });
    var two = !!last.ta || !!d.two;
    var decidedTa = c.excluded + c.sought;
    if (!decidedTa) {
      out.push((c.duplicates ? "After " + count(c.duplicates, "duplicate was", "duplicates were") + " removed, " : "") + count(c.screened, "record is", "records are")
        + " to be screened by title and abstract" + (two ? " by two screeners, independently" : "") + ".");
    } else if (decidedTa < c.screened) {
      // Not every record is decided yet: the paragraph says how many went to
      // screening and how many are decided so far, so that no number reads as
      // the end (the full check of 7 December 2026).
      out.push((c.duplicates ? "After " + count(c.duplicates, "duplicate was", "duplicates were") + " removed, " : "") + count(c.screened, "record went", "records went")
        + " to screening by title and abstract" + (two ? " by two screeners, independently" : "") + ". Of the " + thousands(decidedTa) + " decided so far, "
        + (c.excluded ? thousands(c.excluded) + " " + (c.excluded === 1 ? "was" : "were") : "none was") + " excluded.");
    } else {
      out.push((c.duplicates ? "After " + count(c.duplicates, "duplicate was", "duplicates were") + " removed, " : "") + count(c.screened, "record was", "records were")
        + " screened by title and abstract" + (two ? " by two screeners, independently" : "") + ", and "
        + (c.excluded ? thousands(c.excluded) + " " + (c.excluded === 1 ? "was" : "were") : "none was") + " excluded.");
    }
    var ag = [];
    if (last.ta) ag.push("on " + share(last.ta.share) + " of the " + count(last.ta.works, "record", "records") + " by title and abstract (Cohen’s κ = " + score(last.ta.kappa) + ", Krippendorff’s α = " + score(last.ta.alpha) + ")");
    if (last.ft) ag.push("on " + share(last.ft.share) + " of the " + count(last.ft.works, "full text", "full texts") + " (κ = " + score(last.ft.kappa) + ", α = " + score(last.ft.alpha) + ")");
    var settled = log.filter(function (e) { return e.kind === "settle"; }).length;
    if (ag.length) out.push("The two screeners agreed " + ag.join(" and ") + "."
      + (settled ? " " + (settled === 1 ? "The difference was" : "Differences were") + " settled by " + (me.name || "the first screener") + "." : ""));
    if (c.sought) {
      var reasons = Object.keys(c.reasons).map(function (k) { return k + " (" + thousands(c.reasons[k]) + ")"; });
      out.push(count(c.sought, "report was", "reports were") + " sought for retrieval" + (c.notRetrieved ? ", and " + thousands(c.notRetrieved) + " could not be retrieved" : "") + ".");
      if (c.assessed) {
        out.push(count(c.assessed, "report was", "reports were") + " assessed in full text, and " + thousands(c.ftExcluded) + " " + (c.ftExcluded === 1 ? "was" : "were") + " excluded"
          + (reasons.length ? ". The reasons were " + reasons.join(", ") : "") + ".");
      }
    }
    if (c.included) out.push(count(c.included, "report was", "reports were") + " included.");
    else if (c.final) out.push("No report was included.");
    if (!c.final) out.push("The screening is not finished: " + notFinalWords(c).replace(/^Not final: /, "") + ".");
    out.push("The screening was done in the Workspace of PopuliVerse (" + WORKSPACE_ADDRESS + ").");
    return out.join(" ");
  }

  // ============================================================ C. The Review Flow Figure

  function ownScreening(me, state, tool, name, lede, then) {
    var body = toolBody(me, name, lede);
    K.waiting(body);
    if (!state.s) {
      api("/api/screens").then(function (r) {
        if (!r.ok) return trouble(body, r);
        // Opened from a project (the full check of 7 December 2026): the
        // project's own screening, or a word that it has none yet.
        if (state.p) {
          var hit = (r.data.own || []).filter(function (s) { return s.project_id === state.p; })[0];
          if (hit) { state.s = hit.id; ownScreening(me, state, tool, name, lede, then); return; }
          clear(body);
          add(body, message("This project has no screening yet. A screening starts in Screen.", null),
            h("p", null, h("a", { class: "pv-ws-btn is-main", href: PAGES.tools + "?tool=screen&p=" + encodeURIComponent(state.p), text: "Open Screen" })));
          return;
        }
        chooser(me, body, tool, { own: r.data.own });
      });
      return;
    }
    Promise.all([api("/api/screens/" + encodeURIComponent(state.s)), libraryList()]).then(function (r) {
      if (!r[0].ok) return trouble(body, r[0]);
      if (r[0].data.role !== "owner") {
        clear(body);
        add(body, message("This is the owner's. As the second screener you see the scores and the differences in Screen.", null),
          h("p", null, h("a", { class: "pv-ws-btn is-main", href: PAGES.tools + "?tool=screen&s=" + encodeURIComponent(state.s), text: "Open Screen" })));
        return;
      }
      then(body, r[0].data, r[1]);
    });
  }

  function flowTool(me, state) {
    ownScreening(me, state, "flow", "Review Flow Figure",
      "The counts of your screening drawn as the flow diagram of PRISMA 2020. Every number comes from your decisions.",
      function (body, d) { drawFlow(me, body, d); });
  }

  var FONT = "Libre Baskerville, Georgia, 'Times New Roman', serif";
  var measurer = null;
  function textWidth(text, size, weight) {
    if (window.PVData && window.PVData.textWidth) return window.PVData.textWidth(text, size, "normal", weight || 400);
    if (!measurer) measurer = document.createElement("canvas").getContext("2d");
    measurer.font = (weight || 400) + " " + size + "px " + FONT;
    return measurer.measureText(text).width;
  }
  function wrapText(text, size, max, weight) {
    var words = String(text).split(/\s+/), lines = [], line = "";
    words.forEach(function (w) {
      var t = line ? line + " " + w : w;
      if (line && textWidth(t, size, weight) > max) { lines.push(line); line = w; } else line = t;
    });
    if (line) lines.push(line);
    return lines;
  }

  // The diagram, as an SVG of its own, every style written on its parts so
  // that the picture carries it.
  function diagram(holder, width, d, c) {
    var NS = "http://www.w3.org/2000/svg";
    function node(tag, attrs, text) {
      var n = document.createElementNS(NS, tag);
      Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      if (text !== undefined) n.textContent = text;
      return n;
    }
    var INK = "#111111", LINE = "#55507E", BAND = "#E8E7EF", WARN = "#8A3B12";
    var svg = node("svg", { xmlns: NS, "font-family": FONT });
    var band = 34, gap = 46, pad = 14, size = 13, lh = 18;
    var mainX = band + 16, mainW = Math.round((width - mainX - gap) * 0.54), sideX = mainX + mainW + gap, sideW = width - sideX - 2;
    var y = 0;
    var notFinal = notFinalWords(c);
    if (notFinal) {
      var nl = wrapText(notFinal, 14, width - 24, 700);
      svg.appendChild(node("rect", { x: 0, y: 0, width: width, height: nl.length * 20 + 16, fill: "#FBF1EA", stroke: WARN, "stroke-width": 1.2 }));
      nl.forEach(function (l, i) { svg.appendChild(node("text", { x: 12, y: 22 + i * 20, "font-size": 14, "font-weight": 700, fill: WARN }, l)); });
      y = nl.length * 20 + 16 + 18;
    }
    function box(x, w, top, lines) {
      var all = [];
      lines.forEach(function (l, i) {
        wrapText(l.text, size, w - 2 * pad, l.bold ? 700 : 400).forEach(function (p, j) { all.push({ t: p, bold: l.bold, indent: l.indent && j >= 0 ? l.indent : 0, gapBefore: j === 0 && i > 0 && l.gap }); });
      });
      var hgt = pad * 2 + all.reduce(function (s, a) { return s + lh + (a.gapBefore ? 6 : 0); }, 0) - 4;
      svg.appendChild(node("rect", { x: x, y: top, width: w, height: hgt, fill: "#FFFFFF", stroke: LINE, "stroke-width": 1.4 }));
      var ty = top + pad + size;
      all.forEach(function (a) {
        if (a.gapBefore) ty += 6;
        svg.appendChild(node("text", { x: x + pad + a.indent, y: ty, "font-size": size, "font-weight": a.bold ? 700 : 400, fill: INK }, a.t));
        ty += lh;
      });
      return hgt;
    }
    function arrowDown(x, y1, y2) {
      svg.appendChild(node("line", { x1: x, y1: y1, x2: x, y2: y2 - 7, stroke: LINE, "stroke-width": 1.4 }));
      svg.appendChild(node("path", { d: "M" + (x - 5) + " " + (y2 - 8) + "L" + x + " " + y2 + "L" + (x + 5) + " " + (y2 - 8) + "Z", fill: LINE }));
    }
    function arrowRight(x1, x2, yy) {
      svg.appendChild(node("line", { x1: x1, y1: yy, x2: x2 - 7, y2: yy, stroke: LINE, "stroke-width": 1.4 }));
      svg.appendChild(node("path", { d: "M" + (x2 - 8) + " " + (yy - 5) + "L" + x2 + " " + yy + "L" + (x2 - 8) + " " + (yy + 5) + "Z", fill: LINE }));
    }
    var phases = [];
    function row(main, side) {
      var top = y;
      var hm = box(mainX, mainW, top, main);
      var hs = side ? box(sideX, sideW, top, side) : 0;
      if (side) arrowRight(mainX + mainW, sideX, top + Math.min(hm, hs) / 2);
      y = top + Math.max(hm, hs);
      return { top: top, bottom: y, mid: top + hm / 2, mainBottom: top + hm };
    }
    function n(x) { return "(n = " + thousands(x) + ")"; }
    // A phase is at least as tall as its name, turned on its side.
    function labelNeed(name) { return Math.ceil(textWidth(name, 13, 700)) + 24; }
    function closePhase(name, top) {
      var need = top + labelNeed(name);
      if (y < need) y = need;
    }

    // Identification
    var searchLines = [];
    var srcs = d.sources || [];
    srcs.slice(0, 8).forEach(function (s) {
      var what = s.kind === "project" ? "the works of the project" : s.kind === "shelf" ? "the works on the shelf"
        : [s.words ? "“" + s.words + "”" : "", s.filters || ""].filter(Boolean).join(", ") || "the whole Library";
      searchLines.push({ text: "Search " + s.n + ", " + dateOf(s.day) + ": " + what + " " + n(s.found), indent: 10 });
    });
    if (srcs.length > 8) {
      var rest = srcs.slice(8).reduce(function (sum, s) { return sum + s.found; }, 0);
      searchLines.push({ text: "and " + count(srcs.length - 8, "more search", "more searches") + " " + n(rest), indent: 10 });
    }
    var start = y;
    var r1 = row([{ text: "Records identified from the PopuliVerse Library " + n(c.found), bold: true }].concat(searchLines),
      [{ text: "Records removed before screening:", bold: true }, { text: "Duplicate records removed " + n(c.duplicates), indent: 10 }]);
    phases.push(["Identification", start, r1.bottom]);
    closePhase("Identification", start);
    y += 30;
    var sStart = y;
    arrowDown(mainX + mainW / 2, r1.mainBottom, y);
    var r2 = row([{ text: "Records screened " + n(c.screened), bold: true }], [{ text: "Records excluded " + n(c.excluded), bold: true }]);
    y += 30; arrowDown(mainX + mainW / 2, r2.mainBottom, y);
    var r3 = row([{ text: "Reports sought for retrieval " + n(c.sought), bold: true }], [{ text: "Reports not retrieved " + n(c.notRetrieved), bold: true }]);
    y += 30; arrowDown(mainX + mainW / 2, r3.mainBottom, y);
    var reasonLines = Object.keys(c.reasons).sort(function (a, b) { return c.reasons[b] - c.reasons[a]; })
      .map(function (k) { return { text: k + " " + n(c.reasons[k]), indent: 10 }; });
    var r4 = row([{ text: "Reports assessed for eligibility " + n(c.assessed), bold: true }],
      [{ text: "Reports excluded " + n(c.ftExcluded) + (reasonLines.length ? ":" : ""), bold: true }].concat(reasonLines));
    phases.push(["Screening", sStart, r4.bottom]);
    closePhase("Screening", sStart);
    y += 30;
    var iStart = y;
    arrowDown(mainX + mainW / 2, r4.mainBottom, y);
    var r5 = row([{ text: "Reports of included studies " + n(c.included), bold: true }]);
    phases.push(["Included", iStart, r5.bottom]);
    closePhase("Included", iStart);
    phases.forEach(function (p) {
      var bottom = Math.max(p[2], p[1] + labelNeed(p[0]));
      svg.appendChild(node("rect", { x: 0, y: p[1], width: band, height: bottom - p[1], fill: BAND }));
      var cx = band / 2, cy = (p[1] + bottom) / 2;
      svg.appendChild(node("text", { x: cx, y: cy, "font-size": 13, "font-weight": 700, fill: LINE, "text-anchor": "middle",
        "dominant-baseline": "middle", transform: "rotate(-90 " + cx + " " + cy + ")" }, p[0]));
    });
    var height = Math.ceil(y + 2);
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Flow of records through the screening, after PRISMA 2020");
    holder.appendChild(svg);
    return svg;
  }

  function flowDescription(d, c) {
    var latest = (d.sources || []).filter(function (s) { return s.kind === "library" && s.lib_count; }).slice(-1)[0];
    var lib = latest ? "Records from the PopuliVerse Library (" + thousands(latest.lib_count) + " works, updated " + dateOf(latest.lib_updated) + ")." : "Records from the PopuliVerse Library.";
    return {
      title: "Flow of Records Through the Screening: " + (d.screening.title || "Untitled"),
      lines: [count(c.screened, "record", "records") + " screened by " + (d.two ? "two screeners, independently" : "one screener") + "."],
      notes: ["After the PRISMA 2020 flow diagram for new systematic reviews (Page et al. 2021, BMJ 372: n71). Every number comes from the decisions kept in the Workspace. None was typed."],
      sources: [lib + " Screened and drawn in the Workspace of PopuliVerse on " + K.longDay() + "."],
      cite: "How to cite the Library: Rzazade, Khayyam, ed. 2026–. PopuliVerse Library. https://populiverse.com/library/. Accessed " + K.longDay() + "."
    };
  }

  function drawFlow(me, body, d) {
    clear(body);
    var c = flowCounts(d);
    var holder = h("div", { class: "pv-ws-scr-figure" });
    var said = K.says();
    add(body,
      h("p", { class: "pv-ws-small pv-ws-noprint" }, h("a", { href: PAGES.tools + "?tool=screen&s=" + encodeURIComponent(d.screening.id), text: "Back to Screen" })),
      h("h2", { class: "pv-ws-scr-title", text: d.screening.title || "Untitled" }),
      c.final ? null : h("p", { class: "pv-ws-scr-notfinal", text: notFinalWords(c) + ". The figure says so on itself until it is final." }),
      holder);
    var width = Math.min(1120, Math.max(320, holder.getBoundingClientRect().width || 800));
    diagram(holder, width, d, c);
    var desc = flowDescription(d, c);
    var make = function () {
      return { title: desc.title, lines: desc.lines, notes: desc.notes, sources: desc.sources, cite: desc.cite, host: holder,
        chart: function (box, inner) { return diagram(box, inner, d, c); } };
    };
    var PV = window.PVData;
    var name = "review-flow-figure-" + K.today();
    var row = h("p", { class: "pv-ws-tool-row pv-ws-noprint" });
    if (PV && PV.save && PV.save.picture) {
      add(row,
        h("button", { class: "pv-ws-btn", type: "button", onclick: function (e) { PV.save.picture(e.currentTarget, name, "png", make); } }, "Download PNG"),
        h("button", { class: "pv-ws-btn", type: "button", onclick: function (e) { PV.save.picture(e.currentTarget, name, "svg", make); } }, "Download SVG"),
        h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function (e) {
          var b = e.currentTarget;
          b.disabled = true;
          said.textContent = "Drawing the picture…";
          PV.figurePng(make).then(function (fig) {
            fig.ref = "screening:" + d.screening.id;
            fig.url = location.href.split("#")[0];
            return api("/api/figures", { method: "POST", body: fig }).then(function (r) {
              b.disabled = false;
              said.textContent = r.ok ? "Sent to Write. Open a draft and press Insert a Chart or Table." : r.data.error || "It could not be sent.";
            });
          }, function () { b.disabled = false; said.textContent = "The picture could not be drawn just now."; });
        } }, "Send to Write"));
    } else {
      add(row, h("span", { class: "pv-ws-small", text: "The picture tools could not load. Please reload the page." }));
    }
    add(row, said);
    add(body, row,
      h("p", { class: "pv-ws-small", text: "The picture carries its title, its source line, the day it was drawn and the Library's How to Cite. While works wait to be screened, or two screeners still differ, it says so on itself." }));
  }

  // ============================================================ D. The Research Log

  function logTool(me, state) {
    ownScreening(me, state, "log", "Research Log",
      "Everything your screening did, with its date, written as it happened. It can be added to and never changed.",
      function (body, d) {
        api("/api/screens/" + encodeURIComponent(d.screening.id) + "/log").then(function (r) {
          if (!r.ok) return trouble(body, r);
          drawLog(me, body, d, r.data);
        });
      });
  }

  function drawLog(me, body, d, log) {
    clear(body);
    var entries = log.entries || [], days = log.days || [];
    var joined = entries.filter(function (e) { return e.kind === "joined"; }).slice(-1)[0];
    var names = { owner: me.name || "The owner", second: joined ? joined.data.name : (d.second ? d.second.name : "") };
    var methods = methodsWords(d, entries, me);
    var said = K.says();
    var copy = h("button", { class: "pv-ws-btn", type: "button", onclick: function () { copyText(methods, copy, "Copy the Paragraph", "Copied"); } }, "Copy the Paragraph");

    var note = h("textarea", { class: "pv-ws-in pv-ws-scr-ta", id: "pv-scr-note", rows: "3", maxlength: "4000" });
    var saveNote = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
      if (!note.value.trim()) { said.textContent = "Please write the note first."; return; }
      saveNote.disabled = true;
      api("/api/screens/" + encodeURIComponent(d.screening.id) + "/notes", { method: "POST", body: { text: note.value } }).then(function (r) {
        saveNote.disabled = false;
        if (!r.ok) { said.textContent = r.data.error || "The note could not be saved."; return; }
        // The log is drawn again in place, and the reader stays where they
        // were (the full check of 7 December 2026: a reload jumped to the top).
        var y = window.scrollY;
        api("/api/screens/" + encodeURIComponent(d.screening.id) + "/log").then(function (r2) {
          if (!r2.ok) { location.reload(); return; }
          drawLog(me, body, d, r2.data);
          window.scrollTo(0, y);
        });
      });
    } }, "Add the Note");

    var ol = h("ol", { class: "pv-ws-scr-log" });
    entries.forEach(function (e) {
      add(ol, h("li", null, h("span", { class: "pv-ws-scr-log-d", text: dateOf(e.at) + ", " + timeOf(e.at) }), h("span", { class: "pv-ws-scr-log-w", text: entryWords(e, names) })));
    });
    var dayTable = h("table", { class: "pv-ws-table pv-ws-scr-days" },
      h("thead", null, h("tr", null, ["Day", "Round", "Include", "Maybe", "Exclude", "Full Text Not Found", "Changed", "Taken Back"].map(function (x) { return h("th", { text: x }); }))),
      h("tbody", null, days.map(function (r) {
        return h("tr", null, [dateOf(r.day), ROUND[r.round], r.include, r.round === "ta" ? r.maybe : "", r.exclude, r.round === "ft" ? r.notfound : "", r.changed, r.undone]
          .map(function (v, i) { return h("td", { "data-label": ["Day", "Round", "Include", "Maybe", "Exclude", "Full Text Not Found", "Changed", "Taken Back"][i], text: String(v) }); }));
      })));

    var word = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
      K.makeWord({
        title: "Research Log: " + (d.screening.title || "Untitled"),
        file: "research-log",
        blocks: [
          { heading: "Methods", level: 1 }, { text: methods },
          { heading: "The Criteria", level: 1 }, { text: d.screening.criteria || "Not written." },
          { heading: "Reasons to Exclude", level: 1 }, { text: (d.screening.reasons || []).join(" | ") || "None." },
          { heading: "The Log", level: 1 },
          { table: { head: ["Date", "What happened"], rows: entries.map(function (e) { return [dateOf(e.at) + ", " + timeOf(e.at), entryWords(e, names)]; }) } },
          { heading: "Your Decisions, Day by Day", level: 1 },
          { table: { head: ["Day", "Round", "Include", "Maybe", "Exclude", "Not found", "Changed", "Taken back"],
            rows: days.map(function (r) { return [dateOf(r.day), ROUND[r.round], r.include, r.round === "ta" ? r.maybe : "", r.exclude, r.round === "ft" ? r.notfound : "", r.changed, r.undone]; }) } }
        ],
        foot: "Made with the Research Log of the PopuliVerse Workspace on " + K.longDay() + ". " + WORKSPACE_ADDRESS
      }, said, "Downloaded");
    } }, "Download the Word File");
    var csv = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
      var rows = entries.map(function (e) { return [e.seq, e.at, e.kind, entryWords(e, names)]; });
      days.forEach(function (r) { rows.push(["", r.day, "decisions of the day", dayWords(r)]); });
      K.csvFile(["entry", "at", "kind", "what_happened"], rows, K.fileName("research-log", ".csv"));
      K.saying(said, "Downloaded");
    } }, "Download the Log as CSV");

    add(body,
      h("p", { class: "pv-ws-small pv-ws-noprint" }, h("a", { href: PAGES.tools + "?tool=screen&s=" + encodeURIComponent(d.screening.id), text: "Back to Screen" })),
      h("h2", { class: "pv-ws-scr-title", text: d.screening.title || "Untitled" }),
      h("section", { class: "pv-ws-section pv-ws-statement" },
        h("h3", { class: "pv-ws-h", text: "A Methods Paragraph" }),
        h("p", { class: "pv-ws-statement-t", text: methods }),
        h("p", { class: "pv-ws-small", text: "Made only of what the log holds and of the decisions that stand. Paste it into a draft in Write and change it as you wish." }),
        h("p", { class: "pv-ws-tool-row" }, copy)),
      h("p", { class: "pv-ws-tool-row" }, word, csv, said),
      h("section", { class: "pv-ws-section" },
        h("h3", { class: "pv-ws-h", text: "Add a Note" }),
        h("label", { for: "pv-scr-note", class: "pv-ws-hint", text: "A note cannot be changed or deleted afterwards. A mistake is put right by a new note." }),
        note, h("p", { class: "pv-ws-tool-row" }, saveNote)),
      h("section", { class: "pv-ws-section" }, h("h3", { class: "pv-ws-h", text: "The Log" }), ol),
      days.length ? h("section", { class: "pv-ws-section" }, h("h3", { class: "pv-ws-h", text: "Your Decisions, Day by Day" }), h("div", { class: "pv-ws-table-wrap" }, dayTable)) : null);
  }

  // ============================================================ the project's panel

  // One panel on a project, "Screening", with its counts and the three tools
  // (batch 6, B5). write.js calls it when it draws a project.
  function projectPanel(project, panel, emptyPanel) {
    var holder = h("div");
    api("/api/screens").then(function (r) {
      var s = r.ok ? (r.data.own || []).filter(function (x) { return x.project_id === project.id; })[0] : null;
      if (!s) {
        holder.parentNode && holder.parentNode.replaceChild(emptyPanel("Screening", "Screen the works of this project by your own criteria.",
          h("a", { class: "pv-ws-btn", href: PAGES.tools + "?tool=screen&p=" + encodeURIComponent(project.id), text: "Start a Screening" })), holder);
        return;
      }
      var p = panel("Screening", count(s.works, "work", "works"));
      add(p.body, h("p", { class: "pv-ws-small", text: thousands(s.ta) + " decided by title and abstract" + (s.ft ? ", " + thousands(s.ft) + " by full text" : "")
        + (s.second ? ". With " + s.second : "") + "." }));
      add(p.foot,
        h("a", { class: "pv-ws-btn", href: PAGES.tools + "?tool=screen&s=" + encodeURIComponent(s.id), text: "Screen" }),
        h("a", { class: "pv-ws-btn", href: PAGES.tools + "?tool=flow&s=" + encodeURIComponent(s.id), text: "Review Flow Figure" }),
        h("a", { class: "pv-ws-btn", href: PAGES.tools + "?tool=log&s=" + encodeURIComponent(s.id), text: "Research Log" }));
      if (holder.parentNode) holder.parentNode.replaceChild(p.el, holder);
    });
    return holder;
  }

  T.register([
    { id: "screen", name: "Screen", icon: "screen", group: "review",
      line: "Decide on works one at a time, by title and abstract, then by full text.", open: screenTool },
    { id: "flow", name: "Review Flow Figure", icon: "flow", group: "review",
      line: "Your screening as the flow diagram of PRISMA 2020, ready for a paper.", open: flowTool },
    { id: "log", name: "Research Log", icon: "log", group: "review",
      line: "Everything your screening did, with a methods paragraph to paste.", open: logTool }
  ]);
  // The Write-Up Kit (batch 8b, Part E) reads the same counts, words and
  // figure as these tools, so that the kit says exactly what they say.
  window.PVScreen = {
    projectPanel: projectPanel, flowCounts: flowCounts, methodsWords: methodsWords, entryWords: entryWords,
    diagram: diagram, flowDescription: flowDescription, libraryList: libraryList, WORDS: WORDS, ROUND: ROUND
  };
})();
