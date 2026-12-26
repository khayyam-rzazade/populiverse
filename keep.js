/* "Save" and "Note" on the things of the site: works in the Library, items of
 * the Monitor, actors, countries, charts of the Data pages and rows of a
 * dataset (master plan, section 18, stage 2, batch 2).
 *
 * The two buttons stand on these things for every reader (the editor's word of
 * 26 December 2026, claude/save-note-for-all-plan.md). A reader who is not
 * signed in makes no request to the server until a button is pressed. The
 * first press starts that reader as a guest of the Workspace in this browser,
 * with no name and no email, and is then carried out; one note says once that
 * the work can be opened from this browser only until they sign up. A reader
 * who carries the mark the Workspace leaves at a sign-in is asked what they
 * keep, as before. Nothing a person types is ever written into the page as
 * HTML: every piece of text is set as text.
 *
 * A thing is any element on the page carrying data-keep-kind and data-keep-ref.
 * The buttons go into the element marked data-keep-tools inside it, or into the
 * element itself when that is what it is. The pages that draw their own lists
 * (the Library, the Data pages) put those marks on their rows; this script
 * looks again whenever a page redraws.
 */
(function () {
  "use strict";

  var MARK = "pv-workspace";          // "in" while a person is signed in, a guest too
  var OPEN_MARK = "pv-workspace-open"; // "yes" once the Workspace's own page has said it is open to all
  // The buttons stand for every reader. If the Workspace is ever closed again,
  // set this to false: then they stand, as before 26 December 2026, only for a
  // reader who is signed in or whose browser has opened the Workspace's page.
  var OPEN_TO_ALL = true;
  var KINDS = { work: 1, item: 1, actor: 1, country: 1, chart: 1 };

  function recall(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function forget(key) {
    try { window.localStorage.removeItem(key); } catch (e) {}
  }
  function remember(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) {}
  }

  var signedIn = recall(MARK) === "in";
  // Whether a reader who is not signed in is offered the buttons.
  var offered = OPEN_TO_ALL || recall(OPEN_MARK) === "yes";
  if (!signedIn && !offered) return;

  var API = location.hostname === "populiverse.com"
    ? "https://api.populiverse.com"
    : /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://localhost:8787" : null;
  if (!API) return;

  // The folder of the Workspace, from any page of the site. An address that
  // ends in a slash names a folder, and the folder counts as one level.
  var WS = (function () {
    var depth = location.pathname.replace(/^\//, "").split("/").length - 1;
    return (depth ? new Array(depth + 1).join("../") : "") + "workspace/";
  })();

  // ------------------------------------------------------------ small tools

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "text") el.textContent = v;
        else if (k === "class") el.className = v;
        else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  function firstLine(text) {
    var one = String(text || "").replace(/\s+/g, " ").trim();
    return one.length > 120 ? one.slice(0, 119) + "…" : one;
  }

  // The filters standing in the address, in one fixed order, so that the same
  // view of a chart is always the same thing. A chart can name the parts of
  // the address that change what it shows (`only`, a list joined by commas):
  // then only those count, so one same view, in another order or at another
  // year it does not show, is never a second row on the shelf (Fable's check
  // of 16 November, point 8). A chart that names none counts them all, as
  // before. A row saved before keeps its own reference and address, and opens
  // as it always did.
  function viewQuery(only) {
    var out = [];
    var counts = only ? only.split(",") : null;
    new URLSearchParams(location.search).forEach(function (v, k) {
      if (v !== "" && (!counts || counts.indexOf(k) >= 0)) out.push([k, v]);
    });
    out.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    return out.map(function (p) { return p[0] + "=" + p[1]; }).join("&").slice(0, 160);
  }

  function ask(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || "GET", credentials: "include", headers: {} };
    if (opts.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    return fetch(API + path, init).then(function (res) {
      return res.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
        return { status: res.status, ok: res.ok, data: data || {} };
      });
    }, function () {
      return { status: 0, ok: false, data: {} };
    });
  }

  // ------------------------------------------------------------ what is kept

  var kept = {};                       // kind + ref -> { note: true/false, status }
  var state = { ready: false, guest: false, used: 0, limit: 0 };
  var newGuest = false;                // this page has just started the reader as a guest
  function key(kind, ref) { return kind + "\u0000" + ref; }

  // What this page shows, and where its buttons go.
  function things() {
    var out = [];
    var nodes = document.querySelectorAll("[data-keep-kind][data-keep-ref]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var kind = el.getAttribute("data-keep-kind");
      var ref = el.getAttribute("data-keep-ref");
      if (!KINDS[kind] || !ref) continue;
      if (el.hasAttribute("data-keep-query")) {
        var q = viewQuery(el.getAttribute("data-keep-query"));
        ref = ref + (q ? "?" + q : "");
      }
      out.push({
        el: el,
        kind: kind,
        ref: ref.slice(0, 200),
        tools: el.hasAttribute("data-keep-tools") ? el : el.querySelector("[data-keep-tools]")
      });
    }
    return out;
  }

  function cardOf(t) {
    var el = t.el;
    var card = {
      kind: t.kind,
      ref: t.ref,
      title: el.getAttribute("data-keep-title") || "",
      extra: el.getAttribute("data-keep-extra") || "",
      // A chart keeps the address of its page and view, so that the shelf
      // can open it again (the full check of 7 December 2026).
      url: el.getAttribute("data-keep-url") || (t.kind === "chart" ? location.href.split("#")[0] : ""),
      year: el.getAttribute("data-keep-year") || "",
      country: el.getAttribute("data-keep-country") || "",
      // The reference the site itself gives for the thing, and its BibTeX
      // where the page has one. Write builds its reference list from these
      // and formats nothing by hand (batch 3).
      cite: el.getAttribute("data-keep-cite") || "",
      bibtex: el.getAttribute("data-keep-bib") || ""
    };
    if (t.kind === "work") {
      var from = el.getAttribute("data-keep-abstract");
      var text = from ? (document.getElementById(from) || {}).textContent : "";
      text = String(text || "").trim();
      // The Library fetches abstracts only when they are first needed; while
      // one is still on its way its place holds a line about waiting, not the
      // text itself (library.js), and that line is not an abstract.
      var waiting = /^(Loading the abstract|The abstract could not be loaded)/i.test(text);
      if (text && text.length > 40 && !waiting) card.abstract = text.slice(0, 6000);
    }
    return card;
  }

  // Where a thing stands on the page right now. A page can draw its list again
  // while a question is on its way, and the element a press started from is
  // then off the page.
  function current(t) {
    if (t.el && document.body.contains(t.el)) return t;
    var list = things();
    for (var i = 0; i < list.length; i++) {
      if (list[i].kind === t.kind && list[i].ref === t.ref) return list[i];
    }
    return t;
  }

  // Before a thing is kept, its page is told, and may ask for a moment. The
  // Library draws most of its rows from a short list that holds no reference,
  // and fetches the reference of a work when it is first needed (library.js):
  // without this moment a work saved from such a row would stand on the shelf
  // with no title. The page answers by putting a promise into the event; with
  // no answer, or after eight seconds, the thing is kept as the page shows it.
  function whole(t, then) {
    var detail = { wait: null };
    var done = false;
    function go() {
      if (done) return;
      done = true;
      then(current(t));
    }
    try {
      t.el.dispatchEvent(new CustomEvent("pv:keep-card", { bubbles: true, detail: detail }));
    } catch (e) { /* an old browser: the thing is kept as it stands */ }
    if (!detail.wait || typeof detail.wait.then !== "function") return go();
    window.setTimeout(go, 8000);
    detail.wait.then(go, go);
  }

  // ------------------------------------------------------------ the controls

  function draw(t) {
    if (!t.tools) return;
    var row = t.tools;
    var mine = kept[key(t.kind, t.ref)];
    var old = row.querySelector(".pv-keep");
    // A question standing in the buttons' place ("Remove it and your note?")
    // stays until it is answered. Before 26 December 2026 this script, looking
    // at the page again a moment after it had put the question there, drew the
    // two buttons over it, and a thing with a note could not be removed here.
    if (old && old.querySelector(".pv-keep-ask")) return;
    if (old) old.parentNode.removeChild(old);

    var save = h("button", {
      type: "button",
      class: "pv-keep-b" + (mine ? " is-on" : ""),
      "aria-pressed": mine ? "true" : "false",
      text: mine ? "Saved" : "Save",
      onclick: function () { pressSave(t, wrap, save); }
    });
    var note = h("button", {
      type: "button",
      class: "pv-keep-b",
      text: mine && mine.note ? "Edit Note" : "Note",
      onclick: function () { openNote(t, wrap); }
    });
    var wrap = h("span", { class: "pv-keep" }, save, h("span", { class: "pv-keep-dot", "aria-hidden": "true", text: "\u00b7" }), note);
    // A chart the page can draw as a picture can also go straight into a draft,
    // with its source line and the numbers of today (batch 3).
    if (t.kind === "chart" && typeof row.__pvFigure === "function") {
      var send = h("button", {
        type: "button",
        class: "pv-keep-b",
        "data-keep-send": true,
        text: "Send to Write",
        onclick: function () { sendFigure(t, wrap, send); }
      });
      wrap.appendChild(h("span", { class: "pv-keep-dot", "aria-hidden": "true", text: "\u00b7" }));
      wrap.appendChild(send);
    }
    row.appendChild(wrap);
    showNote(t);
  }

  // Draws the picture with the page's own code and sends it to Write. The
  // picture never leaves this site: it goes to our own server and nowhere else.
  function sendFigure(t, wrap, button) {
    // Write is not a matter of one press: a reader who is not signed in is
    // asked in, as before.
    if (!signedIn) return invite(t, wrap);
    var maker = (t.tools || t.el).__pvFigure;
    var PV = window.PVData;
    if (typeof maker !== "function" || !PV || !PV.figurePng) return;
    var label = button.textContent;
    button.disabled = true;
    button.textContent = "Drawing the picture\u2026";
    function back() { button.disabled = false; button.textContent = label; }
    PV.figurePng(maker).then(function (fig) {
      fig.ref = t.ref;
      fig.url = location.href.split("#")[0];
      if (!fig.cite) fig.cite = t.el.getAttribute("data-keep-cite") || "";
      return ask("/api/figures", { method: "POST", body: fig }).then(function (r) {
        back();
        if (r.status === 401 || r.status === 403) return ended(t);
        var here = live(t) || wrap;
        if (!r.ok) return sayTo(here, r.data.error || "That picture could not be sent just now.", "error");
        sayTo(here, "Sent to Write. Open a draft and press Insert a Chart or Table.");
      });
    }, function () {
      back();
      sayTo(live(t) || wrap, "The picture could not be drawn just now.", "error");
    });
  }

  // The note's first line, above the buttons, as it stands on the drawn screens.
  function showNote(t) {
    var el = t.el;
    var mine = kept[key(t.kind, t.ref)];
    var host = t.tools || el;
    // The line always stands right before the buttons of this one thing, so
    // that a page full of things never finds another thing's line.
    var before = host.previousElementSibling;
    var line = before && before.className === "pv-keep-line" ? before : null;
    // In a wide table the buttons sit in a cell of their own; a line of text
    // there would break the table, so the note shows on the thing's own page.
    if (/^(TD|TH)$/.test(host.tagName || "")) {
      if (line) line.parentNode.removeChild(line);
      return;
    }
    if (!mine || !mine.note) {
      if (line) line.parentNode.removeChild(line);
      return;
    }
    if (!line) {
      line = h("p", { class: "pv-keep-line" }, h("span", { class: "pv-keep-label", text: "Your Note" }), h("em", { class: "pv-keep-words" }));
      if (host.parentNode) host.parentNode.insertBefore(line, host);
      else el.appendChild(line);
    }
    line.querySelector(".pv-keep-words").textContent = firstLine(mine.note);
  }

  function sayTo(wrap, words, kind) {
    // The page may have drawn its buttons again while we waited, so the line
    // this started from can be off the page by now.
    if (!wrap || !wrap.parentNode) return;
    var said = wrap.parentNode.querySelector(".pv-keep-said");
    if (said) said.parentNode.removeChild(said);
    if (!words) return;
    wrap.parentNode.insertBefore(
      h("span", { class: "pv-keep-said" + (kind ? " is-" + kind : ""), role: "status", text: words }),
      wrap.nextSibling
    );
  }

  function pressSave(t, wrap, button) {
    // A reader who is not signed in: through the door first, then the thing is
    // saved. A browser that was signed in after all may keep it already, and
    // then the press, which read "Save", must not remove it.
    if (!signedIn) {
      return enter(t, wrap, function (now) {
        if (kept[key(now.kind, now.ref)]) return redraw();
        save(now, live(now), null);
      });
    }
    var k = key(t.kind, t.ref);
    var mine = kept[k];
    if (!mine) return save(t, wrap, button);
    // A second press removes it. A note goes with it, so it is asked first.
    if (mine.note) {
      sayTo(wrap, "");
      var ask1 = h("span", { class: "pv-keep-ask" },
        h("span", { text: "Remove it and your note?" }),
        h("button", { type: "button", class: "pv-keep-b", text: "Remove", onclick: function () { remove(t, wrap); } }),
        h("button", { type: "button", class: "pv-keep-b", text: "Keep", onclick: function () { clear(wrap); redraw(); } }));
      clear(wrap);
      wrap.appendChild(ask1);
      return;
    }
    remove(t, wrap);
  }

  function save(t, wrap, button) {
    var k = key(t.kind, t.ref);
    if (button) button.disabled = true;
    whole(t, function (now) {
      var card = cardOf(now);
      ask("/api/keep", { method: "POST", body: card }).then(function (r) {
        if (button) button.disabled = false;
        var here = live(now) || wrap;
        if (r.status === 401 || r.status === 403) return ended(now);
        if (!r.ok) return sayTo(here, r.data.error || "That could not be saved just now.", "error");
        var thing = r.data.thing || {};
        kept[k] = fromThing(thing);
        // The abstract has gone with the card: it is not sent a second time.
        if (card.abstract) kept[k].abstractSent = true;
        state.used = r.data.used || state.used;
        sayTo(here, "");
        redraw();
        welcome(now);
      });
    });
  }

  // Where this thing's buttons stand on the page right now.
  function live(t) {
    var host = t.tools || t.el;
    return host && host.querySelector ? host.querySelector(".pv-keep:not([data-keep-static])") : null;
  }

  function remove(t, wrap) {
    ask("/api/keep", { method: "DELETE", body: { kind: t.kind, ref: t.ref } }).then(function (r) {
      if (r.status === 401 || r.status === 403) return ended(t);
      if (!r.ok && r.status !== 404) return sayTo(wrap, r.data.error || "That could not be removed just now.", "error");
      delete kept[key(t.kind, t.ref)];
      state.used = r.data.used !== undefined ? r.data.used : state.used;
      // the question, if one stood there, has been answered
      var here = live(current(t));
      if (here) clear(here);
      if (wrap) clear(wrap);
      redraw();
    });
  }

  // The note box, opened in place under the thing.
  function openNote(t, wrap) {
    if (!signedIn) return enter(t, wrap, function (now) { openNote(now, live(now)); });
    var host = t.tools || t.el;
    // A second press on "Note" closes its box. Another box standing there
    // (the note to a new guest, the invitation) makes way for the note.
    var already = boxOf(t);
    if (already) {
      already.parentNode.removeChild(already);
      if (already.querySelector("textarea")) return;
    }
    var mine = kept[key(t.kind, t.ref)];
    var area = h("textarea", { rows: "4", placeholder: "Your note" });
    area.value = mine && mine.note ? mine.note : "";
    var id = "keep-note-" + Math.random().toString(36).slice(2, 9);
    area.id = id;
    var err = h("p", { class: "pv-keep-error", "aria-live": "polite" });
    var box = h("div", { class: "pv-keep-box" },
      h("label", { class: "pv-keep-label", for: id, text: "Your Note" }),
      area,
      err,
      h("p", { class: "pv-keep-row" },
        h("button", { type: "button", class: "pv-button pv-keep-do", text: "Save Note", onclick: keepIt }),
        h("button", { type: "button", class: "pv-keep-b", text: "Cancel", onclick: function () { box.parentNode.removeChild(box); } })));
    if (/^(TD|TH)$/.test(host.tagName || "")) host.appendChild(box);
    else if (host.parentNode) host.parentNode.insertBefore(box, host.nextSibling);
    else t.el.appendChild(box);
    area.focus();

    function keepIt() {
      err.textContent = "";
      whole(t, function (now) {
        var body = cardOf(now);
        body.body = area.value;
        ask("/api/keep/note", { method: "POST", body: body }).then(function (r) {
          if (r.status === 401 || r.status === 403) return ended(now);
          if (!r.ok) { err.textContent = r.data.error || "That note could not be saved just now."; return; }
          var thing = r.data.thing || {};
          kept[key(t.kind, t.ref)] = { note: thing.note ? thing.note.body : false, status: thing.status || null };
          state.used = r.data.used || state.used;
          if (box.parentNode) box.parentNode.removeChild(box);
          redraw();
          welcome(now);
        });
      });
    }
  }

  // The box that stands open for a thing: inside it, or right after its
  // buttons where the buttons are the thing itself (a chart, an item of the
  // Monitor, an actor, a country).
  function boxOf(t) {
    var inside = t.el.querySelector(".pv-keep-box");
    if (inside) return inside;
    var host = t.tools || t.el;
    var next = host ? host.nextElementSibling : null;
    return next && /(^|\s)pv-keep-box(\s|$)/.test(next.className || "") ? next : null;
  }

  // A box under a thing, where its page has room for one: a line of words and
  // a row of buttons. In a wide table it goes into the thing's own cell.
  function boxUnder(t, words, buttons) {
    t = current(t);
    var host = t.tools || t.el;
    if (!host) return null;
    var old = boxOf(t);
    if (old) old.parentNode.removeChild(old);
    var row = h("p", { class: "pv-keep-row" });
    var box = h("div", { class: "pv-keep-box" }, h("p", { class: "pv-keep-lede", text: words }), row);
    buttons.forEach(function (b) { row.appendChild(b); });
    row.appendChild(h("button", { type: "button", class: "pv-keep-b", text: "Close", onclick: function () {
      if (box.parentNode) box.parentNode.removeChild(box);
    } }));
    if (/^(TD|TH)$/.test(host.tagName || "")) host.appendChild(box);
    else if (host.parentNode) host.parentNode.insertBefore(box, host.nextSibling);
    else return null;
    return box;
  }

  // ------------------------------------------------------------ the guest door

  var entering = false;                // a press is on its way through the door

  // The first things of this page, the one pressed first: what the server is
  // asked about in one question (it takes 300).
  function refsWith(t) {
    var out = [{ kind: t.kind, ref: t.ref }];
    var seen = {};
    seen[key(t.kind, t.ref)] = true;
    things().forEach(function (x) {
      var k = key(x.kind, x.ref);
      if (seen[k] || out.length >= 300) return;
      seen[k] = true;
      out.push({ kind: x.kind, ref: x.ref });
    });
    return out;
  }

  // A reader who is not signed in has pressed "Save" or "Note". The press is
  // to keep the thing at once, with no sign-up (the editor's word of 26
  // December 2026). First the Workspace is asked whether this browser is
  // signed in after all: a browser can lose its mark and keep its session, and
  // such a reader must not be made a guest. Only when there is no session is
  // the guest door asked, the one the Workspace's own page has had since 13
  // November: no name, no email, the work kept for this browser. Then the
  // press is carried out by `then`.
  function enter(t, wrap, then) {
    if (entering) return;
    entering = true;
    sayTo(wrap, "");
    hold(wrap, true);
    var refs = refsWith(t);
    function no(r, door) {
      entering = false;
      hold(live(current(t)), false);
      refused(t, r, door);
    }
    function yes(data, fresh) {
      entering = false;
      signedIn = true;
      remember(MARK, "in");
      kept = {};
      asked = {};
      // A guest started a moment ago keeps nothing yet, so nothing of this
      // page needs asking about.
      (fresh ? things() : refs).forEach(function (f) { asked[key(f.kind, f.ref)] = true; });
      (data.things || []).forEach(function (thing) {
        kept[key(thing.kind, thing.ref)] = fromThing(thing);
      });
      state.guest = fresh || !!data.guest;
      state.used = data.used || 0;
      state.limit = data.limit || 0;
      state.ready = true;
      newGuest = !!fresh;
      paint(things());
      then(current(t));
      redraw();                        // the things beyond the first 300
    }
    ask("/api/keep/mine", { method: "POST", body: { refs: refs } }).then(function (r) {
      if (r.ok) return yes(r.data, false);
      if (r.status !== 401) return no(r, false);
      ask("/api/auth/sign-in/anonymous", { method: "POST", body: {} }).then(function (d) {
        if (d.ok) yes({}, true);
        else no(d, true);
      });
    });
  }

  // While a press is on its way through the door, the two buttons wait.
  function hold(wrap, on) {
    if (!wrap) return;
    var bs = wrap.querySelectorAll("button");
    for (var i = 0; i < bs.length; i++) bs[i].disabled = !!on;
  }

  // The door said no. The words are the ones the site already uses for each
  // case (workspace.js, library.js).
  function refused(t, r, door) {
    var at = live(current(t));
    if (r.status === 0) return sayTo(at, "The Workspace could not be reached. Please try again.", "error");
    if (door && r.status === 429) {
      return boxUnder(t, r.data.error || "Too many people started as guests from your network in the last hour. Please try again later, or sign in with your email.",
        [h("a", { class: "pv-button", href: WS, text: "Sign In" })]);
    }
    invite(current(t), at);
  }

  // After the first thing a new guest keeps, one note under it, once.
  function welcome(t) {
    if (!newGuest) return;
    newGuest = false;
    boxUnder(t, "Saved as a guest. Your work can be opened from this browser only, until you sign up.",
      [h("a", { class: "pv-button", href: WS + "shelf.html", text: "Sign Up" })]);
  }

  // A reader who is not signed in is asked in: for "Send to Write", when the
  // guest door says no, and when a session has ended under a press.
  function invite(t, wrap) {
    var host = t.tools || t.el;
    var open = boxOf(t);
    if (open) open.parentNode.removeChild(open);
    var box = h("div", { class: "pv-keep-box" },
      h("p", { class: "pv-keep-lede", text: "Keep it in your Workspace." }),
      h("p", { class: "pv-keep-row" },
        h("a", { class: "pv-button", href: WS, text: "Sign In" }),
        h("a", { class: "pv-button pv-keep-ghost", href: WS + "?guest=1", text: "Try It as a Guest" }),
        h("button", { type: "button", class: "pv-keep-b", text: "Close", onclick: function () { box.parentNode.removeChild(box); } })));
    if (/^(TD|TH)$/.test(host.tagName || "")) host.appendChild(box);
    else if (host.parentNode) host.parentNode.insertBefore(box, host.nextSibling);
  }

  // The session has ended: the page goes back to how it looks for a reader who
  // has not signed in, and the mark in the browser is taken away. Where the
  // buttons stand for every reader they stay, as plain "Save" and "Note".
  function signedOut() {
    signedIn = false;
    newGuest = false;
    forget(MARK);
    kept = {};
    asked = {};
    var gone = document.querySelectorAll((offered ? "" : ".pv-keep, ") + ".pv-keep-ask, .pv-keep-line, .pv-keep-box, .pv-keep-said");
    for (var i = 0; i < gone.length; i++) gone[i].parentNode.removeChild(gone[i]);
    if (!offered) return;
    state.ready = true;
    paint(things());
  }

  // The session ended under a press. The reader was signed in a moment ago, so
  // they are not made a guest behind their back: they are asked in, with both
  // ways open, as a reader was before the buttons stood for everyone.
  function ended(t) {
    signedOut();
    if (!offered) return;
    var now = current(t);
    invite(now, live(now));
  }

  // ------------------------------------------------------------ drawing again

  var asked = {};                      // the things already asked about
  var waiting = false;

  function fromThing(thing) {
    return {
      note: thing && thing.note ? thing.note.body : false,
      status: (thing && thing.status) || null,
      tags: (thing && thing.tags) || []
    };
  }

  function redraw() {
    var list = things();
    if (!list.length) return;
    if (waiting) { window.setTimeout(redraw, 150); return; }
    // At most 300 things in one question; the rest are asked about as soon as
    // it is answered, and none is marked as asked before it is sent (Fable's
    // check of batches 2 and 3, point 2).
    var fresh = [];
    var seen = {};
    list.forEach(function (t) {
      var k = key(t.kind, t.ref);
      if (asked[k] || seen[k] || fresh.length >= 300) return;
      seen[k] = true;
      fresh.push({ kind: t.kind, ref: t.ref });
    });
    if (signedIn && fresh.length) return tell(fresh);
    if (!state.ready) return;
    paint(list);
  }

  // One question for the things of this page the server has not been asked
  // about yet. Nothing is drawn until it answers, so a page whose server
  // cannot be reached stays exactly as it is.
  function tell(fresh) {
    if (waiting) { window.setTimeout(redraw, 150); return; }
    waiting = true;
    fresh.forEach(function (f) { asked[key(f.kind, f.ref)] = true; });
    ask("/api/keep/mine", { method: "POST", body: { refs: fresh } }).then(function (r) {
      waiting = false;
      if (r.status === 401 || r.status === 403) { signedOut(); return; }
      if (!r.ok) {
        // Not there just now: these things are asked about again next time.
        fresh.forEach(function (f) { delete asked[key(f.kind, f.ref)]; });
        return;
      }
      (r.data.things || []).forEach(function (thing) {
        kept[key(thing.kind, thing.ref)] = fromThing(thing);
      });
      state.guest = !!r.data.guest;
      state.used = r.data.used || 0;
      state.limit = r.data.limit || 0;
      state.ready = true;
      var now = things();
      paint(now);
      // Things beyond the first 300 of a long page are asked about now.
      if (now.some(function (t) { return !asked[key(t.kind, t.ref)]; })) redraw();
    });
  }

  var watcher = null;                  // watches the page for lists drawn again
  function paint(list) {
    list.forEach(draw);
    // A work saved before its abstract arrived: the abstract is sent once it is
    // on the page, so that passages can be marked on the shelf.
    list.forEach(function (t) {
      if (t.kind !== "work") return;
      var mine = kept[key(t.kind, t.ref)];
      if (!mine || mine.abstractSent) return;
      var card = cardOf(t);
      if (!card.abstract) return;
      mine.abstractSent = true;
      ask("/api/keep", { method: "POST", body: card });
    });
    // What this script has just drawn is not news. It is taken off the
    // watcher's list here and now, so that a list the page draws again right
    // after (the Library, once its abstracts arrive) is never missed.
    if (watcher) watcher.takeRecords();
  }

  // The Library, the Data pages and an actor's or a country's page draw their
  // lists a moment after the page has loaded, so this script always watches,
  // even when the page is still empty when it starts (Fable's check of batches
  // 2 and 3, point 1).
  function start() {
    if (!signedIn) state.ready = true;        // nothing to ask: the buttons are drawn at once
    redraw();
    watch();
  }

  // For a reader who is not signed in nothing is asked, so a thing the page
  // has just drawn gets its buttons in the same moment, before the browser
  // shows the page again: no line of a list moves a moment later. Only things
  // without buttons are touched. A chart that has since learned to draw its
  // picture gets its "Send to Write".
  function atOnce() {
    if (signedIn || !state.ready || entering) return;
    var list = things();
    for (var i = 0; i < list.length; i++) {
      var row = list[i].tools;
      if (!row) continue;
      // (a page may keep the buttons' room with two unseen ones of its own,
      // marked data-keep-static: those do not count as drawn)
      var has = row.querySelector(".pv-keep:not([data-keep-static])");
      var send = list[i].kind === "chart" && typeof row.__pvFigure === "function";
      if (!has || (send && !has.querySelector("[data-keep-send]"))) draw(list[i]);
    }
    if (watcher) watcher.takeRecords();
  }

  // The Library and the Data pages draw their lists again as a reader searches
  // or filters; the buttons follow.
  function watch() {
    var timer = null;
    var again = function () {
      atOnce();
      window.clearTimeout(timer);
      timer = window.setTimeout(redraw, 150);
    };
    if (window.MutationObserver) {
      watcher = new MutationObserver(again);
      watcher.observe(document.body, { childList: true, subtree: true });
    }
    document.addEventListener("pv:view", again);
    window.addEventListener("popstate", again);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
