/* PopuliVerse Workspace: the pages of the workspace (sign-in, Notebook, account).
 * Master plan, section 18, stage 2, batch 1.
 *
 * The page talks only to the workspace server, api.populiverse.com. The sign-in
 * itself happens there (the library Better Auth); this file only asks it.
 * Everything a person writes is put on the page as plain text, never as HTML.
 *
 * On populiverse.com the server is api.populiverse.com. On a computer's own
 * preview (localhost) the page looks for a local copy of the server; when there
 * is none (the editor's Mac), it says that sign-in works on populiverse.com.
 */
(function () {
  "use strict";

  // ------------------------------------------------------------ Where things are

  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var API = location.hostname === "populiverse.com" ? "https://api.populiverse.com" : LOCAL ? "http://localhost:8787" : null;
  var HERE = location.origin;
  var BASE = (function () {
    // the folder of the workspace pages, e.g. /workspace/
    var p = location.pathname;
    return p.slice(0, p.lastIndexOf("/") + 1);
  })();
  var PAGES = { home: BASE, shelf: BASE + "shelf.html", notes: BASE + "notes.html", notebook: BASE + "notebook.html",
    write: BASE + "write.html", projects: BASE + "projects.html", tools: BASE + "tools.html",
    account: BASE + "account.html", desk: BASE + "desk.html", guide: BASE + "guide.html" };
  var app = document.getElementById("ws-app");
  if (!app) return;
  var VIEW = app.getAttribute("data-view");

  // The shelf has had its own page since the tidy-up of 17 November 2026; the
  // first page is Home. An old address of the shelf (/workspace/?kind=actor
  // and the like, saved, shared or in an email) goes on to the shelf with the
  // same parts, so every address a reader has kept still opens what it did.
  if (VIEW === "home") {
    var asked = new URLSearchParams(location.search);
    if (["kind", "addto", "project", "tag"].some(function (k) { return asked.has(k); })) {
      location.replace(PAGES.shelf + location.search + location.hash);
      return;
    }
  }

  var POSITIONS = ["PhD Candidate", "Postdoctoral Researcher", "Lecturer or Assistant Professor", "Associate Professor", "Professor",
    "Researcher Outside Academia", "Student", "Journalist", "Policy or NGO", "Other", "Prefer Not to Respond"];
  var FIELDS = ["Political Science", "International Relations", "Sociology", "Communication and Media", "History", "Economics",
    "Law", "Philosophy", "Other", "Prefer Not to Respond"];
  // The one answer that opens a box to type in, and the three answers to the
  // question on the Commentary (master plan, section 18, stage 2, batch 4).
  var OTHER = "Other";
  var COMMENTARY = ["Yes", "Maybe Later", "No"];
  var COUNTRY_CODES = ("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
    "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
    "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
    "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT " +
    "MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
    "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG " +
    "UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW").split(" ");

  // ------------------------------------------------------------ Small tools

  // Builds an element. Text is always set as text, so nothing a person writes
  // can ever run as code on the page.
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "text") el.textContent = v;
        else if (k === "class") el.className = v;
        else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
        else if (v === true) el.setAttribute(k, "");
        else el.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  // Adds any number of children: elements, text, lists of them; skips empties.
  function add(el) {
    for (var i = 1; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
      else el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
  }
  // The name PopuliVerse, with "Verse" in italics, as everywhere on the site.
  function pv() {
    return h("span", { class: "pv-name" }, "Populi", h("em", null, "Verse"));
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  // A page without a title of its own (the doors, a message) names the Workspace
  // in a main heading that only a screen reader reads.
  function show() {
    clear(app);
    for (var i = 0; i < arguments.length; i++) add(app, arguments[i]);
    if (!app.querySelector("h1")) app.insertBefore(h("h1", { class: "visually-hidden", text: "Workspace" }), app.firstChild);
  }
  function debounce(fn, ms) {
    var t;
    return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); };
  }
  var DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
  var DATE_LONG = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });
  var TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
  function when(iso) {
    var d = new Date(iso);
    var today = new Date();
    return d.toDateString() === today.toDateString() ? "Today, " + TIME.format(d) : DATE.format(d);
  }
  var REGION = (function () {
    try { return new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) { return { of: function (c) { return c; } }; }
  })();
  function countryName(code) { return code ? REGION.of(code) || code : ""; }

  // The one mark the rest of the site reads: while it is there, the page script
  // keep.js draws "Save" and "Note"; while it is not, a reader makes no request
  // to the server at all and every page is exactly as it was (master plan,
  // section 18, stage 2, batch 2). The server never trusts it: it asks the gate.
  var MARK = "pv-workspace";
  var OPEN_MARK = "pv-workspace-open";
  function remember(signedIn, open) {
    try {
      if (signedIn) window.localStorage.setItem(MARK, "in");
      else window.localStorage.removeItem(MARK);
      if (open) window.localStorage.setItem(OPEN_MARK, "yes");
      else window.localStorage.removeItem(OPEN_MARK);
    } catch (e) { /* a browser that keeps nothing: the Workspace still works */ }
  }

  function message(text, kind) {
    return h("div", { class: "pv-ws-note" + (kind ? " is-" + kind : ""), role: kind === "error" ? "alert" : "status" }, text);
  }

  // ------------------------------------------------------------ The server

  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || "GET", credentials: "include", headers: {} };
    if (opts.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    return fetch(API + path, init).then(function (res) {
      if (opts.raw) return res;
      return res.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
        return { status: res.status, ok: res.ok, data: data || {} };
      });
    }, function () {
      return { status: 0, ok: false, data: { error: "The Workspace could not be reached. Please check your connection and try again." } };
    });
  }

  function reachable() {
    if (!API) return Promise.resolve(false);
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 4000);
    return fetch(API + "/api/status", { credentials: "include", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { clearTimeout(timer); return r.ok ? r.json() : null; }, function () { clearTimeout(timer); return null; });
  }

  function signOut() {
    return api("/api/auth/sign-out", { method: "POST", body: {} }).then(function () {
      remember(false, true);
      location.href = PAGES.home;
    });
  }

  // ------------------------------------------------------------ The trial note

  // The Workspace is new. One quiet line at the top of its pages says so, in
  // the editor's own words, with a way to write to him. It says nothing that
  // could make anyone fear for their work. A reader can hide it, and this
  // browser remembers that (master plan, section 18, the open trial).
  var TRIAL_MARK = "pv-workspace-trial-note";
  (function trialNote() {
    // On Home only, so that the other pages carry only their own work.
    if (VIEW !== "home") return;
    try { if (window.localStorage.getItem(TRIAL_MARK) === "hidden") return; } catch (e) { /* no storage: show it */ }
    var note = h("div", { class: "pv-ws-trial", role: "note" },
      h("p", { class: "pv-ws-trial-t" },
        // The address is shown plainly and is not a mail link, as everywhere
        // else on the site: a mail link sometimes opens nothing, and a reader
        // who cannot open it is left with no address at all (the site's rule of
        // 1 October; Fable's re-check of the trial build, point 4f). It is kept
        // on one line so it is not broken in two on a phone.
        "The Workspace is new and we are still making it better. Everything you save stays yours and is not going anywhere. If something feels missing or awkward, write to the editor at ",
        h("span", { style: "white-space: nowrap", text: "editor@populiverse.com" }),
        " and tell us what would help."),
      h("button", { class: "pv-ws-btn is-s pv-ws-trial-x", type: "button", "aria-label": "Hide this note", onclick: function () {
        try { window.localStorage.setItem(TRIAL_MARK, "hidden"); } catch (e) { /* hidden for this visit only */ }
        if (note.parentNode) note.parentNode.removeChild(note);
      } }, "Hide"));
    app.parentNode.insertBefore(note, app);
  })();

  // ------------------------------------------------------------ Start

  var params = new URLSearchParams(location.search);

  // An invitation to screen with someone (batch 6, Part E) is a link to the
  // Tools page. A person who opens it signed out signs in or signs up first;
  // this browser keeps the link for that moment only, and the first page
  // after it is the invitation again, not Home.
  var JOIN_MARK = "pv-workspace-join";
  if (VIEW === "tools" && /^[A-Za-z0-9_-]{43}$/.test(params.get("join") || "")) {
    try { window.sessionStorage.setItem(JOIN_MARK, params.get("join")); } catch (e) { /* the link still works when opened again */ }
  }
  function homeOr(home) {
    var key = null;
    try { key = window.sessionStorage.getItem(JOIN_MARK); } catch (e) { key = null; }
    return key && /^[A-Za-z0-9_-]{43}$/.test(key) ? PAGES.tools + "?tool=screen&join=" + encodeURIComponent(key) : home;
  }

  reachable().then(function (status) {
    if (!status) return VIEW === "home" ? preview() : previewOther();
    // The library answers "no session" without an error; only then ask for more.
    return api("/api/auth/get-session").then(function (s) {
      // "Too many" is not "nobody": a network that asked too often in one
      // minute is told so, and is not shown the sign-in doors as if the work
      // were gone (Fable's check of the wrap-up, S1).
      if (s.status === 429) return { status: 429, data: {} };
      return s.ok && s.data && s.data.user ? api("/api/me") : { status: 401, data: {} };
    }).then(function (r) {
      // The marks of this browser stay as they are: nothing was learnt.
      if (r.status === 429) return show(message("The Workspace is busy just now. Please reload in a moment.", "error"));
      var me = r.status === 200 ? r.data : null;
      remember(!!me, !!status.open);
      if (VIEW === "desk") {
        if (!me || !me.editor) return show(message("This desk is for the editor only.", "error"), back());
        if (window.PVDesk) return window.PVDesk({ api: api, h: h, show: show, app: app, message: message, countryName: countryName, me: me, pv: pv });
        return show(message("The desk could not load. Please reload the page.", "error"));
      }
      if (VIEW === "account") {
        if (!me) return show(message("Please sign in first."), back());
        if (!me.guest && (!me.finished || me.needsAnswers)) { location.href = PAGES.home; return; }
        return account(me);
      }
      if (!me) return doors(status.open);
      if (!me.guest && !me.finished) return finish(me);
      if (!me.guest && me.needsAnswers) return answers(me);
      if (VIEW === "notes") return notes(me);
      if (VIEW === "notebook") return notebook(me);
      // Write, Projects and Tools live in write.js, loaded beside this file.
      if (VIEW === "write" || VIEW === "projects" || VIEW === "tools") {
        if (window.PVWrite) return window.PVWrite(me, VIEW);
        return show(message("This page could not load. Please reload it.", "error"));
      }
      if (VIEW === "home") return home(me);
      return shelf(me);
    });
  });

  function back() {
    return h("p", null, h("a", { href: PAGES.home }, "Go to the Workspace"));
  }

  // The editor's Mac: the pages are there, the server is not.
  // On the site itself, a server that does not answer means the workspace is
  // not open yet (or is down for a moment); nothing is lost either way.
  function preview() {
    show(
      message(LOCAL
        ? "This is a preview on your own computer. Sign-in works on populiverse.com only, so the doors below do nothing here."
        : "The Workspace cannot be reached just now. Please try again a little later."),
      doorsBlock(true, true)
    );
  }
  function previewOther() {
    show(message(LOCAL
      ? "This is a preview on your own computer. This page shows its content on populiverse.com, after sign-in."
      : "The Workspace cannot be reached just now. Please try again a little later."), back());
  }

  // ------------------------------------------------------------ The doors

  // A try with ORCID that found no account comes back here with ?orcid=no. Its
  // message stands inside the ORCID box, as an error, and the address is
  // tidied so that a reload does not show it again (the live check before the
  // trial, point 2c).
  function doors(open) {
    var notes = [];
    var orcidRefused = params.get("orcid") === "no";
    if (orcidRefused) {
      try { history.replaceState(null, "", PAGES.home); } catch (e) {}
    }
    if (params.get("signedout")) notes.push(message("You are signed out."));
    show(notes, doorsBlock(open, false, orcidRefused));
    var refused = app.querySelector(".pv-ws-door-error");
    if (refused && refused.scrollIntoView) refused.scrollIntoView({ block: "center" });
  }

  function doorsBlock(open, inert, orcidRefused) {
    var wrap = h("div", { class: "pv-ws-doors-wrap" });
    add(wrap, h("p", { class: "pv-ws-lede" },
      "Your own place on ", pv(), ". Save what you read, add your notes, and write a draft that cites it. See what is new on the actors and countries you follow, and use tools that help you choose cases, build a chronology and make a bibliography."));
    if (!open && !inert) {
      add(wrap, message("The Workspace is open by invitation for now. If you were invited, use the email the invitation went to."));
    }
    var grid = h("div", { class: "pv-ws-doors" });
    grid.appendChild(emailDoor(inert, null));
    var orcid = door("Sign In with ORCID",
      "New here? Sign in with your email first, then connect ORCID on your account page. After that, ORCID is all you need.",
      h("button", { class: "pv-ws-btn pv-ws-orcid", type: "button", disabled: inert, onclick: orcidSignIn }, "Continue with ORCID"));
    if (orcidRefused) {
      orcid.insertBefore(h("p", { class: "pv-ws-door-error", role: "alert" },
        "No account has this ORCID iD yet. Sign in or sign up with your email first. Then connect ORCID on your account page, and next time ORCID is enough."),
        orcid.lastChild);
    }
    grid.appendChild(orcid);
    if (open || inert) {
      grid.appendChild(door("Try It as a Guest", "No name, no email. Your work can be opened from this browser only, until you sign up.",
        h("button", { class: "pv-ws-btn pv-ws-ghost", type: "button", disabled: inert, onclick: startGuest }, "Continue as a Guest")));
    }
    add(wrap, grid);
    add(wrap, h("p", { class: "pv-ws-small" }, "New to the Workspace? ",
      h("a", { href: PAGES.guide }, "How to Use Your Workspace"), "."));
    add(wrap, h("p", { class: "pv-ws-small" }, "No passwords. What an account holds is on the ",
      h("a", { href: "../legal/privacy.html" }, "Privacy page"), "."));
    return wrap;
  }

  function door(title, text, action) {
    return h("section", { class: "pv-ws-door" }, h("h2", { text: title }), h("p", { text: text }), action);
  }

  // Sign in and sign up are the same step: an email, then a code.
  function emailDoor(inert, heading) {
    var box = h("section", { class: "pv-ws-door pv-ws-door-email" });
    var input = h("input", { type: "email", id: "ws-email", autocomplete: "email", required: true, disabled: inert, placeholder: "you@university.edu" });
    var err = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
    var btn = h("button", { class: "pv-ws-btn is-main", type: "submit", disabled: inert }, "Send Me a Code");
    var form = h("form", { class: "pv-ws-form", novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var email = input.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "Please give a full email address."; input.focus(); return; }
      btn.disabled = true;
      err.textContent = "";
      api("/api/auth/email-otp/send-verification-otp", { method: "POST", body: { email: email, type: "sign-in" } }).then(function (r) {
        btn.disabled = false;
        if (r.status === 429) { err.textContent = tooMany(r, "Too many codes were asked from your network in the last few minutes. Please wait a few minutes and try again."); return; }
        if (!r.ok) { err.textContent = r.data.error || r.data.message || "That did not work. Please try again."; return; }
        codeStep(box, email);
      });
    } },
      h("label", { for: "ws-email", class: "pv-wc-label" }, "Your email"), input, err, btn);
    add(box, h("h2", { text: heading || "Sign In or Sign Up" }),
      h("p", { text: "We send a code to your email. New here? The same code opens a new account." }), form);
    return box;
  }

  function codeStep(box, email) {
    clear(box);
    var input = h("input", { type: "text", id: "ws-code", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", pattern: "[0-9]{6}", required: true });
    var err = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
    var btn = h("button", { class: "pv-ws-btn is-main", type: "submit" }, "Sign In");
    var form = h("form", { class: "pv-ws-form", novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var code = input.value.replace(/\D/g, "");
      if (code.length !== 6) { err.textContent = "The code has six digits."; input.focus(); return; }
      btn.disabled = true;
      api("/api/auth/sign-in/email-otp", { method: "POST", body: { email: email, otp: code } }).then(function (r) {
        btn.disabled = false;
        if (r.ok) { location.href = homeOr(PAGES.home); return; }
        if (r.status === 429) err.textContent = tooMany(r, "Too many sign-ins were tried from your network in the last few minutes. Please wait a few minutes and try again.");
        else err.textContent = "That code did not work. It may be wrong, used or older than 10 minutes. Try again, or ask for a new one.";
        input.select();
      });
    } },
      h("label", { for: "ws-code", class: "pv-wc-label" }, "The six-digit code"), input, err, btn);
    add(box,
      h("h2", { text: "Check Your Email" }),
      h("p", null, "We sent a code to ", h("strong", { text: email }), ". It works for 10 minutes. It may take a minute to arrive, and it may be in your spam folder."),
      form,
      h("p", { class: "pv-ws-small" },
        h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () {
          api("/api/auth/email-otp/send-verification-otp", { method: "POST", body: { email: email, type: "sign-in" } }).then(function (r) {
            err.textContent = r.ok ? "A new code is on its way." : r.status === 429 ? tooMany(r, "Too many codes were asked from your network in the last few minutes. Please wait a few minutes and try again.") : "That did not work.";
          });
        } }, "Send a New Code"),
        " · ",
        h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () {
          var fresh = emailDoor(false, null);
          box.parentNode.replaceChild(fresh, box);
        } }, "Use Another Email")));
    input.focus();
  }

  function orcidSignIn() {
    api("/api/auth/sign-in/social", { method: "POST", body: {
      provider: "orcid", callbackURL: HERE + PAGES.home, errorCallbackURL: HERE + PAGES.home + "?orcid=no"
    } }).then(function (r) {
      if (r.ok && r.data.url) location.href = r.data.url;
      else alertBox(r.status === 429 ? tooMany(r, "Too many people started with ORCID from your network in the last few minutes. Please wait a few minutes and try again.") : r.data.error || "ORCID could not be reached. Please try again.");
    });
  }

  function startGuest() {
    api("/api/auth/sign-in/anonymous", { method: "POST", body: {} }).then(function (r) {
      if (r.ok) location.href = PAGES.home;
      else alertBox(r.status === 429 ? tooMany(r, "Too many people started as guests from your network in the last hour. Please try again later, or sign in with your email.") : "The guest door is closed for now.");
    });
  }

  // The message stands at the top of the page, and is brought into view, so
  // that a reader who pressed a button at the foot of a phone's screen sees it.
  function alertBox(text) {
    var box = message(text, "error");
    app.insertBefore(box, app.firstChild);
    if (box.scrollIntoView) box.scrollIntoView({ block: "center" });
  }

  // The words when a limit is met (the wrap-up before the opening, Part B).
  // The server's own counter for one email gives its own sentence; the limit
  // by internet address, which a whole room shares, is said here plainly.
  function tooMany(r, network) {
    return r.data && r.data.error ? r.data.error : network;
  }

  // ------------------------------------------------------------ The account form

  // Used to finish an account and, later, to change it.
  function detailsForm(me, opts) {
    var errs = {};
    function field(id, label, control, hint) {
      errs[id] = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
      return h("div", { class: "pv-ws-field" }, h("label", { for: "ws-" + id, class: "pv-wc-label" }, label), control,
        hint ? h("p", { class: "pv-ws-hint", text: hint }) : null, errs[id]);
    }
    function select(id, list, value, empty) {
      var s = h("select", { id: "ws-" + id }, h("option", { value: "" }, empty));
      list.forEach(function (v) { s.appendChild(h("option", { value: v, selected: v === value }, v)); });
      return s;
    }

    // The name in three boxes (Fable's check of batches 2 and 3, point 16).
    var firstName = h("input", { type: "text", id: "ws-firstName", autocomplete: "given-name", maxlength: "120", required: true, value: me.firstName || "" });
    var middleName = h("input", { type: "text", id: "ws-middleName", autocomplete: "additional-name", maxlength: "120", value: me.middleName || "" });
    var surname = h("input", { type: "text", id: "ws-surname", autocomplete: "family-name", maxlength: "120", required: true, value: me.surname || "" });
    var names = h("div", { class: "pv-ws-names" },
      field("firstName", "First Name", firstName),
      field("middleName", "Middle Name (if any)", middleName),
      field("surname", "Surname", surname));

    // The institution: picked from ROR, or typed by hand with its country.
    var inst = { rorId: me.rorId || null, name: me.institution || "", country: me.country || "", typed: !me.rorId && !!me.institution };
    var instBox = h("div", { class: "pv-ws-inst" });
    function drawInst() {
      clear(instBox);
      if (inst.rorId) {
        add(instBox, h("p", { class: "pv-ws-picked" },
          h("strong", { text: inst.name }), inst.country ? ", " + countryName(inst.country) : "", " ",
          h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { inst.rorId = null; inst.name = ""; drawInst(); } }, "Change")));
        return;
      }
      if (inst.typed) {
        var t = h("input", { type: "text", id: "ws-institution", maxlength: "200", value: inst.name, oninput: function () { inst.name = t.value; } });
        var codes = COUNTRY_CODES.slice().sort(function (a, b) { return countryName(a).localeCompare(countryName(b)); });
        var c = h("select", { id: "ws-country", onchange: function () { inst.country = c.value; } }, h("option", { value: "" }, "Country of the institution"));
        codes.forEach(function (code) { c.appendChild(h("option", { value: code, selected: code === inst.country }, countryName(code))); });
        add(instBox, t, c, h("p", { class: "pv-ws-hint" },
          h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { inst.typed = false; inst.name = ""; drawInst(); focusInst(); } }, "Search the List Instead")));
        return;
      }
      var q = h("input", { type: "text", id: "ws-institution", role: "combobox", "aria-expanded": "false", "aria-controls": "ws-inst-list",
        "aria-autocomplete": "list", autocomplete: "off", placeholder: "Type a few letters of your university or institute" });
      var list = h("ul", { id: "ws-inst-list", class: "pv-ws-suggest", role: "listbox", hidden: true });
      var note = h("p", { class: "pv-ws-hint" });
      var search = debounce(function () {
        var v = q.value.trim();
        if (v.length < 2) { list.hidden = true; q.setAttribute("aria-expanded", "false"); return; }
        api("/api/ror?q=" + encodeURIComponent(v)).then(function (r) {
          clear(list);
          var items = (r.data && r.data.items) || [];
          note.textContent = r.data && r.data.unavailable ? "The list of institutions cannot be reached just now. Please type yours by hand." : "";
          items.forEach(function (o) {
            list.appendChild(h("li", { role: "option", tabindex: "-1", onclick: function () {
              inst.rorId = o.id; inst.name = o.name; inst.country = o.country; drawInst();
            }, onkeydown: function (e) { if (e.key === "Enter") { e.preventDefault(); this.click(); } } },
              h("span", { text: o.name }), h("span", { class: "pv-ws-suggest-where", text: [o.city, o.countryName].filter(Boolean).join(", ") })));
          });
          list.hidden = !items.length;
          q.setAttribute("aria-expanded", items.length ? "true" : "false");
        });
      }, 300);
      q.addEventListener("input", search);
      q.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown" && !list.hidden && list.firstChild) { e.preventDefault(); list.firstChild.focus(); }
      });
      list.addEventListener("keydown", function (e) {
        var cur = document.activeElement;
        if (e.key === "ArrowDown" && cur.nextSibling) { e.preventDefault(); cur.nextSibling.focus(); }
        if (e.key === "ArrowUp") { e.preventDefault(); (cur.previousSibling || q).focus(); }
      });
      add(instBox, q, list, note, h("p", { class: "pv-ws-hint" }, "From ROR, the open list of research institutions. Not in the list? ",
        h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { inst.typed = true; inst.name = q.value; drawInst(); focusInst(); } }, "Type It Yourself")));
    }
    // After "Type It Yourself" or "Search the List Instead" the box is drawn
    // again, and the focus goes into it, where the reader has to type next
    // (Fable's check of batch 4, point 15).
    function focusInst() {
      var box = document.getElementById("ws-institution");
      if (box) box.focus();
    }
    drawInst();

    // Position and field are asked of everyone, and each list ends with
    // "Prefer Not to Respond". "Other" opens a box to type in, and what is
    // typed is kept beside the answer "Other" (batch 4, A3).
    function listWithOther(id, label, list, answer, typed, what) {
      var sel = select(id, list, answer, "Choose one");
      var box = h("input", { type: "text", id: "ws-" + id + "Other", maxlength: "100", value: typed || "",
        placeholder: "Please say what it is" });
      var boxField = field(id + "Other", "Your " + what + ", in your own words", box);
      function openOrShut() { boxField.hidden = sel.value !== OTHER; }
      sel.addEventListener("change", openOrShut);
      openOrShut();
      return { sel: sel, box: box, parts: [field(id, label, sel), boxField], openOrShut: openOrShut };
    }
    var pos = listWithOther("position", "Position", POSITIONS, me.position, me.positionOther, "position");
    var fld = listWithOther("field", "Field", FIELDS, me.field, me.fieldOther, "field");

    // One line of research interests, not required, with one example under it
    // (A1). It is not tied to the Library's topics.
    var interests = h("input", { type: "text", id: "ws-interests", maxlength: "200", value: me.interests || "" });

    // The one question that must be answered (A2). The line under it says who
    // the Commentary is open to, in the words of the How to Contribute page,
    // and that the editor may write to those who answer Yes or Maybe Later.
    var commentary = select("commentary", COMMENTARY, me.commentary, "Choose one");

    // A field's red line goes as soon as the field is put right, not only at
    // the next press of the button (the live check before the trial, point 4).
    // The server still checks everything when the form is sent.
    var LETTER = /\p{L}/u;
    function settle(id, ok) {
      if (errs[id] && ok) errs[id].textContent = "";
    }
    firstName.addEventListener("input", function () { settle("firstName", LETTER.test(firstName.value)); });
    surname.addEventListener("input", function () { settle("surname", LETTER.test(surname.value)); });
    pos.sel.addEventListener("change", function () { settle("position", !!pos.sel.value); settle("positionOther", true); });
    fld.sel.addEventListener("change", function () { settle("field", !!fld.sel.value); settle("fieldOther", true); });
    pos.box.addEventListener("input", function () { settle("positionOther", LETTER.test(pos.box.value)); });
    fld.box.addEventListener("input", function () { settle("fieldOther", LETTER.test(fld.box.value)); });
    commentary.addEventListener("change", function () { settle("commentary", !!commentary.value); });
    interests.addEventListener("input", function () { settle("interests", interests.value.length <= 200); });
    // The institution box is drawn again as it changes; one listener on it
    // hears the typed name, the country and a pick from the list alike.
    function instDone() {
      return !!inst.rorId || (inst.typed && inst.name.trim().length >= 2 && !!inst.country);
    }
    instBox.addEventListener("input", function () { settle("institution", instDone()); });
    instBox.addEventListener("change", function () { settle("institution", instDone()); });
    instBox.addEventListener("click", function () { window.setTimeout(function () { settle("institution", instDone()); }, 0); });
    var news = opts.newsletter ? h("input", { type: "checkbox", id: "ws-news" }) : null;
    var formErr = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
    var btn = h("button", { class: "pv-ws-btn is-main", type: "submit" }, opts.button);

    var form = h("form", { class: "pv-ws-form pv-ws-details", novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      Object.keys(errs).forEach(function (k) { errs[k].textContent = ""; });
      formErr.textContent = "";
      var body = {};
      // The short form that asks an account from before for the new answers
      // only sends those answers, so that nothing else of the account is
      // asked again (A4).
      if (!opts.answersOnly) {
        body.firstName = firstName.value;
        body.middleName = middleName.value;
        body.surname = surname.value;
      }
      if (!opts.nameOnly) {
        body.position = pos.sel.value;
        body.positionOther = pos.box.value;
        body.field = fld.sel.value;
        body.fieldOther = fld.box.value;
        body.interests = interests.value;
        body.commentary = commentary.value;
        if (!opts.answersOnly) {
          if (inst.rorId) body.rorId = inst.rorId;
          else { body.institution = inst.name; body.country = inst.country; }
          if (news) body.newsletter = news.checked;
        }
      }
      btn.disabled = true;
      api("/api/me", { method: "PATCH", body: body }).then(function (r) {
        btn.disabled = false;
        if (r.ok) return opts.done();
        var f = r.data.fields || {};
        Object.keys(f).forEach(function (k) { (errs[k === "country" ? "institution" : k] || formErr).textContent = f[k]; });
        if (!Object.keys(f).length) formErr.textContent = r.data.error || "That did not work. Please try again.";
        // The focus goes to the first field the server refused, in the order
        // of the form (Fable's check of batch 4, point 15).
        var firstBad = Array.prototype.filter.call(form.querySelectorAll(".pv-ws-field .pv-ws-field-error"), function (p) { return p.textContent; })[0];
        var control = firstBad && firstBad.parentNode.querySelector("input, select, textarea, button");
        if (control) control.focus();
      });
    } },
      opts.answersOnly ? null : names,
      opts.nameOnly || opts.answersOnly ? null : field("institution", "Your institution", instBox),
      opts.nameOnly ? null : h("div", { class: "pv-ws-pair" }, h("div", null, pos.parts), h("div", null, fld.parts)),
      opts.nameOnly ? null : field("interests", "Research interests (if you wish)", interests,
        "One line, in your own words. For example, the radical right in Central and Eastern Europe."),
      opts.nameOnly ? null : field("commentary", "Would you like to write for Commentary?", commentary,
        "Commentary publishes pieces of up to 1,500 words by PhD holders and doctoral candidates. If you answer Yes or Maybe Later, the editor may write to you about it."),
      news && !opts.nameOnly && !opts.answersOnly ? h("p", { class: "pv-ws-check" }, news, h("label", { for: "ws-news" }, "Send me the monthly newsletter")) : null,
      formErr, btn);
    return form;
  }

  function finish(me) {
    // An account from before the surname was asked: only the name, once.
    if (me.needsName) {
      return show(
        h("section", { class: "pv-ws-narrow" },
          h("h2", { class: "pv-ws-h", text: "Add Your Surname" }),
          h("p", null, "We now keep your first name and surname apart. Please check them, and you are in."),
          detailsForm(me, { nameOnly: true, button: "Save", done: function () { location.href = homeOr(PAGES.home); } }),
          h("p", { class: "pv-ws-small" }, "Not you? ", h("button", { class: "pv-ws-btn is-s", type: "button", onclick: signOut }, "Sign Out"))));
    }
    show(
      h("section", { class: "pv-ws-narrow" },
        h("h2", { class: "pv-ws-h", text: "Finish Your Account" }),
        h("p", null, "Signed in as ", h("strong", { text: me.email }), ". A few things, and you are in."),
        detailsForm(me, { newsletter: true, button: "Finish", done: function () { location.href = homeOr(PAGES.home + "?welcome=1"); } }),
        h("p", { class: "pv-ws-small" }, "Not you? ", h("button", { class: "pv-ws-btn is-s", type: "button", onclick: signOut }, "Sign Out"))));
  }

  // An account from before the form grew: the new answers, once, and nothing
  // else of the account is asked again (master plan, section 18, stage 2,
  // batch 4, A4). A guest is never asked.
  function answers(me) {
    show(
      h("section", { class: "pv-ws-narrow" },
        h("h2", { class: "pv-ws-h", text: "A Few More Answers" }),
        h("p", null, "The form has grown a little since you signed up. Please answer these, and you are back in."),
        detailsForm(me, { answersOnly: true, button: "Save", done: function () { location.href = homeOr(PAGES.home); } }),
        h("p", { class: "pv-ws-small" }, "Not you? ", h("button", { class: "pv-ws-btn is-s", type: "button", onclick: signOut }, "Sign Out"))));
  }

  // ------------------------------------------------------------ The head

  // The tabs, and who is signed in. No title above them: the menu already says
  // where the reader is (master plan, section 18, the row on the mockup, point
  // 6). Home is the first page; the shelf has its own (the tidy-up of 17
  // November 2026, Part A). The notes are reached from the shelf, as the last
  // of its kinds, and the Shelf tab is lit on their page (Part C).
  var TABS = [["home", "Home", "home"], ["shelf", "Shelf", "shelf"], ["notebook", "Notebook", "notebook"],
    ["write", "Write", "write"], ["projects", "Projects", "projects"], ["tools", "Tools", "tools"]];

  // The six rooms, each with its own colour (edition.scss names the six once),
  // its own small drawing, and one plain line under its title that says what
  // the room is for (the easy Workspace round of 29 November 2026, Parts B and
  // C). The account and the desk are no room: they wear the Workspace's grey.
  var ROOMS = {
    home: ["Home", "Start something new, or carry on where you left off"],
    shelf: ["Shelf", "Everything you saved"],
    notebook: ["Notebook", "Pages you write for yourself"],
    write: ["Write", "Drafts that cite what you saved"],
    projects: ["Projects", "Each piece of your research in one place"],
    tools: ["Tools", "Tools for the routine work of research"],
    account: ["Your Account", "Your details, your data and your emails"],
    desk: ["Your Desk", "Who uses the Workspace, and its settings"]
  };

  // Small line drawings, made here in a few strokes each, in the colour of the
  // text around them (currentColor): no picture file, nothing from outside.
  var ICONS = {
    home: [["path", "M3.5 11.5L12 4l8.5 7.5"], ["path", "M6 10v10h12V10"], ["path", "M10 20v-5.5h4V20"]],
    shelf: [["path", "M3 20.5h18"], ["rect", { x: 4.5, y: 4, width: 3.5, height: 16.5 }], ["rect", { x: 9.5, y: 6.5, width: 3.5, height: 14 }],
      ["path", "M14.6 7.4l3.3-.9 3.4 13.1-3.3.9z"]],
    notebook: [["rect", { x: 6, y: 3, width: 13, height: 18 }], ["path", "M3.5 7.5h4M3.5 12h4M3.5 16.5h4"], ["path", "M10 8h6M10 11.5h6M10 15h4"]],
    write: [["path", "M4 20h4.5L19 9.5 14.5 5 4 15.5z"], ["path", "M12.5 7l4.5 4.5"], ["path", "M14 20h6"]],
    projects: [["path", "M3 6.5h6.5l2 2.5H21v10.5H3z"], ["path", "M3 11.5h18"]],
    tools: [["path", "M14.5 4.2a4.6 4.6 0 0 0-5.3 6.2L3.8 15.8a1.9 1.9 0 0 0 2.7 2.7l5.4-5.4a4.6 4.6 0 0 0 6.2-5.3l-2.8 2.8-2.6-.4-.4-2.6z"]],
    notes: [["path", "M4.5 4.5h15v11h-9l-4.5 4v-4h-1.5z"], ["path", "M8 8.5h8M8 12h5"]],
    account: [["circle", { cx: 12, cy: 8.5, r: 4 }], ["path", "M4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"]],
    desk: [["path", "M3 9.5h18v3H3z"], ["path", "M5 12.5V20M19 12.5V20"], ["path", "M8.5 9.5V6h7v3.5"]],
    plus: [["path", "M12 5v14M5 12h14"]],
    search: [["circle", { cx: 10.5, cy: 10.5, r: 6 }], ["path", "M15 15l5.5 5.5"]],
    // the tools: a list of references, a funnel, a line of dates, a file
    bibliography: [["path", "M6 3.5h9l4 4v13H6z"], ["path", "M15 3.5v4h4"], ["path", "M9 11.5h7M9 14.5h7M9 17.5h4.5"]],
    cases: [["path", "M4 5h16l-6.2 7.2v5.8l-3.6 2v-7.8z"]],
    chronology: [["path", "M3.5 12h17"], ["circle", { cx: 7, cy: 12, r: 1.8 }], ["circle", { cx: 13, cy: 12, r: 1.8 }],
      ["circle", { cx: 18, cy: 12, r: 1.8 }], ["path", "M7 6.5v3M13 14.5v3M18 6.5v3"]],
    casefile: [["path", "M3.5 6.5h6l2 2.5h9v11h-17z"], ["path", "M8 13.5h8M8 16.5h5"]],
    // the tools of batch 6: a fork that sorts, three boxes in a flow, a log
    screen: [["path", "M12 3.5v6"], ["path", "M12 9.5l-6.5 5.5M12 9.5l6.5 5.5"], ["circle", { cx: 5.5, cy: 17.5, r: 2.5 }],
      ["path", "M16 15.5l2.5 2.5 3-3.5"]],
    flow: [["rect", { x: 6.5, y: 2.5, width: 11, height: 4.5 }], ["rect", { x: 6.5, y: 10, width: 11, height: 4.5 }],
      ["rect", { x: 6.5, y: 17.5, width: 11, height: 4 }], ["path", "M12 7v3M12 14.5v3"]],
    log: [["path", "M5.5 3.5h13v17h-13z"], ["path", "M8.5 8h7M8.5 11.5h7M8.5 15h4.5"], ["path", "M3.5 6.5h2M3.5 12h2M3.5 17.5h2"]],
    // the tool of batch 8, Part C: works coming into a tray
    bring: [["path", "M3.5 13.5v6.5h17v-6.5"], ["path", "M3.5 13.5h4.5l1.5 2.5h5l1.5-2.5h4.5"], ["path", "M12 3.5v8.5"], ["path", "M8.5 8.5l3.5 3.5 3.5-3.5"]],
    // the tools of batch 8b: a quotation mark on a page, and a box packed for deposit
    excerpts: [["path", "M5.5 3.5h13v17h-13z"], ["path", "M9 9.5c0-1.6 1-2.5 2.2-2.8M9 9.5h2.2v2.6H9zM13 9.5c0-1.6 1-2.5 2.2-2.8M13 9.5h2.2v2.6H13z"], ["path", "M8.5 15.5h7M8.5 18h4.5"]],
    kit: [["path", "M3.5 8l8.5-4 8.5 4v9.5l-8.5 4-8.5-4z"], ["path", "M3.5 8l8.5 4 8.5-4M12 12v9.5"], ["path", "M7.8 6l8.4 4"]]
  };
  function icon(name, cls) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "pv-ws-i" + (cls ? " " + cls : ""));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    (ICONS[name] || []).forEach(function (part) {
      var el = document.createElementNS(ns, part[0]);
      if (typeof part[1] === "string") el.setAttribute("d", part[1]);
      else Object.keys(part[1]).forEach(function (k) { el.setAttribute(k, part[1][k]); });
      svg.appendChild(el);
    });
    return svg;
  }

  // The room a page belongs to sets the colour of everything that is the
  // room's own: its tab, the band under its title, its main button and its
  // drawing. The mark stands on the page and on the body, so that a part drawn
  // outside the page's box (the short tour) wears the same colour.
  function setRoom(room) {
    app.setAttribute("data-room", room);
    document.body.setAttribute("data-ws-room", room);
  }

  // The title of a room, its one line and its band. `opts` can name another
  // title, line or drawing (a tool, the notes), and put buttons at its right.
  function roomHead(here, opts) {
    opts = opts || {};
    var room = ROOMS[here] || ROOMS.home;
    var title = opts.title || room[0];
    var line = opts.line === undefined ? room[1] : opts.line;
    return h("div", { class: "pv-ws-room" },
      h("span", { class: "pv-ws-room-i" }, icon(opts.icon || here)),
      h("div", { class: "pv-ws-room-tx" },
        h("h1", { class: "pv-ws-room-t", text: title }),
        line ? h("p", { class: "pv-ws-room-line", text: line }) : null),
      h("div", { class: "pv-ws-room-end" }, opts.end || null, newMenu()));
  }

  // One "New" button at the right of every title (the easy Workspace round,
  // Part E). It opens a short list of what a reader can start today, each in
  // the colour of its room. It opens and closes by click, Enter or Space; the
  // arrow keys move along the list; Esc closes it and gives the focus back;
  // a click or a move elsewhere closes it.
  var NEW = [
    ["projects", "New Project", PAGES.projects + "?new=1"],
    ["write", "New Draft", PAGES.write + "?new=1"],
    ["notebook", "New Notebook Page", PAGES.notebook + "?new=1"],
    ["search", "Search the Library", BASE + "../library/index.html"]
  ];
  var newMenus = 0;
  function newMenu() {
    var id = "ws-new-" + (++newMenus);
    var wrap = h("div", { class: "pv-ws-new" });
    var btn = h("button", { class: "pv-ws-btn is-room pv-ws-new-b", type: "button", "aria-expanded": "false", "aria-controls": id },
      icon("plus"), "New");
    var list = h("ul", { class: "pv-ws-new-m", id: id, hidden: true, "aria-label": "Start something new" },
      NEW.map(function (n) {
        return h("li", { class: "is-" + n[0] }, h("a", { class: "pv-ws-new-o", href: n[2] }, icon(n[0], "pv-ws-new-i"), h("span", { text: n[1] })));
      }));
    function links() { return Array.prototype.slice.call(list.querySelectorAll("a")); }
    function open(focusFirst) {
      list.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      document.addEventListener("click", outside, true);
      if (focusFirst) links()[0].focus();
    }
    function shut(focus) {
      list.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("click", outside, true);
      if (focus) btn.focus();
    }
    function outside(e) { if (!wrap.contains(e.target)) shut(false); }
    btn.addEventListener("click", function () { if (list.hidden) open(false); else shut(false); });
    wrap.addEventListener("keydown", function (e) {
      var all = links(), at = all.indexOf(document.activeElement);
      if ((e.key === "Escape" || e.key === "Esc") && !list.hidden) { e.preventDefault(); e.stopPropagation(); shut(true); return; }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (list.hidden) open(true); else all[(at + 1) % all.length].focus();
      }
      if (e.key === "ArrowUp" && !list.hidden) {
        e.preventDefault();
        all[at <= 0 ? all.length - 1 : at - 1].focus();
      }
    });
    wrap.addEventListener("focusout", function (e) {
      if (!list.hidden && e.relatedTarget && !wrap.contains(e.relatedTarget)) shut(false);
    });
    add(wrap, btn, list);
    return wrap;
  }

  function head(me, here, opts) {
    setRoom(ROOMS[here] ? here : "home");
    // On a phone the tabs are a bar at the foot of the screen (edition.scss);
    // this mark makes room for it at the foot of the page.
    document.body.classList.add("pv-ws-has-tabs");
    var list = h("ul", { class: "pv-ws-tablist" });
    TABS.forEach(function (t) {
      var inner = [icon(t[0], "pv-ws-tab-i"), h("span", { class: "pv-ws-tab-w", text: t[1] })];
      add(list, h("li", { class: "is-" + t[0] }, t[0] === here
        ? h("span", { class: "pv-ws-tab is-on is-" + t[0], "aria-current": "page" }, inner)
        : h("a", { class: "pv-ws-tab is-" + t[0], href: PAGES[t[2]] }, inner)));
    });
    // The "?" beside the tabs opens the short tour again (Part H).
    var help = h("button", { class: "pv-ws-help", type: "button", "aria-label": "Show the Short Tour", title: "Show the Short Tour",
      onclick: function () { startTour(help); } }, h("span", { "aria-hidden": "true", text: "?" }));
    add(list, h("li", { class: "pv-ws-tab-help" }, help));
    firstVisit();
    var links = [h("a", { href: PAGES.guide }, "How to Use Your Workspace")];
    if (here !== "account") links.push(h("a", { href: PAGES.account }, "Account"));
    if (me.editor && here !== "desk") links.push(h("a", { href: PAGES.desk }, "Your Desk"));
    links.push(h("button", { class: "pv-ws-btn is-s", type: "button", onclick: signOut }, "Sign Out"));
    // On a phone the tabs are at the foot of the screen and need all its width
    // for their six words, so the "?" of the tour stands in this line instead.
    var helpTop = h("button", { class: "pv-ws-help pv-ws-help-top", type: "button", "aria-label": "Show the Short Tour", title: "Show the Short Tour",
      onclick: function () { startTour(helpTop); } }, h("span", { "aria-hidden": "true", text: "?" }));
    links.push(helpTop);
    var who = me.guest
      ? h("span", null, "You are a ", h("strong", null, "guest"))
      : h("span", null, "Signed in as ", h("strong", { text: me.name }));
    // Who is signed in comes first in the page, on its own quiet line, and the
    // six tabs under it, each with its drawing and its colour. On a phone the
    // tabs stand at the foot of the screen, so all six are always in sight.
    var bar = h("div", { class: "pv-ws-head" },
      h("p", { class: "pv-ws-who" }, who, h("span", { class: "pv-ws-bar-links" }, links.map(function (l, i) {
        // A dot between two links; a button needs none, its line sets it apart.
        return i && l.tagName === "A" ? [h("span", { class: "pv-ws-dot", "aria-hidden": "true", text: "\u00b7" }), l] : l;
      }))),
      h("nav", { class: "pv-ws-tabs", "aria-label": "Workspace" }, list));
    var out = [bar, roomHead(here, opts)];
    if (me.guest) out.push(guestStrip(me, here));
    return out;
  }

  // ------------------------------------------------------------ The short tour

  // Four steps on the first visit, each pointing at a tab of the real screen:
  // save, note, project, write (the easy Workspace round, Part H). It can be
  // skipped, it comes by itself once, and the "?" beside the tabs opens it
  // again. This browser remembers that it came; nothing is kept on the server.
  // The guide page stays as it is, for the whole story with pictures.
  var TOUR_MARK = "pv-workspace-tour";
  var TOUR = [
    ["shelf", "Save What You Read", "Press Save on any work, Monitor item, actor or country across the site. Everything you save waits here, on your Shelf."],
    ["notebook", "Add Your Notes", "Press Note beside anything you saved, and your note stays with it. For longer thoughts, write a page in your Notebook."],
    ["projects", "Start a Project", "A project keeps your question, cases, works, notes and draft together, in three steps. Collect, Think, Write."],
    ["write", "Write and Cite", "Write your draft here. Type @ to cite what you saved, and the reference list builds itself."]
  ];
  var tourAsked = false;
  function firstVisit() {
    if (tourAsked) return;
    tourAsked = true;
    window.setTimeout(function () {
      var seen;
      try { seen = window.localStorage.getItem(TOUR_MARK); } catch (e) { return; /* a browser that keeps nothing: no tour by itself */ }
      if (seen) return;
      try { window.localStorage.setItem(TOUR_MARK, "seen"); } catch (e) { return; }
      if (document.querySelector(".pv-ws-tablist")) startTour(null);
    }, 500);
  }

  var tour = null;
  function startTour(from) {
    if (tour) return;
    var at = 0;
    var box = h("div", { class: "pv-ws-tour", role: "dialog", "aria-modal": "false", "aria-labelledby": "ws-tour-t", "aria-describedby": "ws-tour-w" });
    var count = h("p", { class: "pv-ws-tour-n" });
    var title = h("h2", { id: "ws-tour-t", class: "pv-ws-tour-t" });
    var words = h("p", { id: "ws-tour-w", class: "pv-ws-tour-w" });
    var arrow = h("span", { class: "pv-ws-tour-arrow", "aria-hidden": "true" });
    var skip = h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { close(); } }, "Skip the Tour");
    var prev = h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { go(at - 1); } }, "Back");
    var next = h("button", { class: "pv-ws-btn is-s is-main", type: "button", onclick: function () {
      if (at === TOUR.length - 1) close(); else go(at + 1);
    } }, "Next");
    add(box, arrow, count, title, words, h("p", { class: "pv-ws-tour-row" }, skip, h("span", { class: "pv-ws-tour-gap" }), prev, next));
    document.body.appendChild(box);
    var target = null;
    function go(i) {
      at = Math.max(0, Math.min(TOUR.length - 1, i));
      var s = TOUR[at];
      if (target) target.classList.remove("is-tour");
      target = document.querySelector(".pv-ws-tablist li.is-" + s[0] + " .pv-ws-tab");
      if (target) target.classList.add("is-tour");
      box.className = "pv-ws-tour is-" + s[0];
      count.textContent = "Step " + (at + 1) + " of " + TOUR.length;
      title.textContent = s[1];
      words.textContent = s[2];
      prev.hidden = at === 0;
      next.textContent = at === TOUR.length - 1 ? "Done" : "Next";
      place(true);
      next.focus();
    }
    // Under the tab on a wide screen; above it on a phone, where the tabs
    // stand at the foot of the screen.
    function place(scroll) {
      if (!target) return;
      var r = target.getBoundingClientRect();
      var fixed = getComputedStyle(target.closest(".pv-ws-tabs")).position === "fixed";
      var bw = box.offsetWidth;
      var left = Math.max(12, Math.min(r.left + r.width / 2 - bw / 2, window.innerWidth - bw - 12));
      var point = Math.max(18, Math.min(r.left + r.width / 2 - left, bw - 18));
      arrow.style.left = point + "px";
      if (fixed) {
        box.classList.add("is-above");
        box.style.position = "fixed";
        box.style.top = "auto";
        box.style.bottom = (window.innerHeight - r.top + 14) + "px";
        box.style.left = left + "px";
        return;
      }
      box.classList.remove("is-above");
      box.style.position = "absolute";
      box.style.bottom = "auto";
      box.style.top = (r.bottom + window.scrollY + 14) + "px";
      box.style.left = (left + window.scrollX) + "px";
      if (scroll && (r.top < 0 || r.bottom + 14 + box.offsetHeight > window.innerHeight)) {
        window.scrollTo(0, Math.max(0, r.top + window.scrollY - 90));
      }
    }
    function onKey(e) { if (e.key === "Escape" || e.key === "Esc") { e.preventDefault(); close(); } }
    function onSize() { place(false); }
    function close() {
      if (target) target.classList.remove("is-tour");
      if (box.parentNode) box.parentNode.removeChild(box);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onSize);
      tour = null;
      var back = from || Array.prototype.filter.call(document.querySelectorAll(".pv-ws-help"), function (b) { return b.offsetParent; })[0];
      if (back) back.focus();
    }
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onSize);
    tour = { close: close };
    go(0);
  }

  function guestStrip(me, here) {
    var count = here === "notebook"
      ? "As a guest you keep " + me.pages + " of " + LIMIT_PAGES + " pages."
      : "As a guest you keep " + (me.kept || 0) + " of " + (me.keptLimit || 0) + " things.";
    return h("div", { class: "pv-ws-guest" },
      h("p", null, "Your work can be opened from this browser only, and is lost if you sign out, clear the browser or change device. ",
        h("span", { class: "pv-ws-guest-n", text: count })),
      h("button", { class: "pv-ws-btn is-room", type: "button", onclick: function () {
        var slot = document.getElementById("ws-guest-signup");
        clear(slot);
        slot.appendChild(emailDoor(false, "Sign Up to Keep Your Work"));
        slot.hidden = false;
        slot.querySelector("input").focus();
      } }, "Sign Up to Keep Your Work"),
      h("div", { id: "ws-guest-signup", class: "pv-ws-guest-signup", hidden: true }));
  }

  var LIMIT_PAGES = 20;

  // ------------------------------------------------------------ The Notebook

  function notebook(me) {
    var state = { pages: [], open: null, base: null, dirty: false, saving: false, q: "", limit: null,
      projects: [], project: params.get("project") || "" };
    var listEl = h("ul", { class: "pv-ws-list" });
    var count = h("p", { class: "pv-ws-count" });
    var search = h("input", { type: "search", id: "ws-search", placeholder: "Search your pages", "aria-label": "Search your pages" });
    var pickRow = h("div", { class: "pv-ws-side-pick" });
    var editorEl = h("div", { class: "pv-ws-editor" });
    var shell = h("div", { class: "pv-ws-notebook" },
      // A plain div: Quarto moves an <aside> into the page margin.
      h("div", { class: "pv-ws-side" },
        h("div", { class: "pv-ws-side-head" },
          h("h2", { class: "pv-ws-h", text: "Your Pages" }),
          h("button", { class: "pv-ws-btn is-main", type: "button", onclick: newPage }, "New Page")),
        search, pickRow, count, listEl),
      editorEl);

    var said = [];
    if (params.get("welcome")) {
      said.push(message("Your account is ready. You can connect your ORCID iD on your account page, so that next time ORCID is enough."));
      history.replaceState(null, "", PAGES.notebook);
    }
    show(head(me, "notebook"), said, shell);
    search.addEventListener("input", debounce(function () { state.q = search.value.trim(); load(); }, 300));
    api("/api/projects").then(function (r) {
      state.projects = (r.data && r.data.projects) || [];
      drawPick();
      if (state.open) drawProject(state.open);
    });
    load().then(function () {
      var want = params.get("page");
      if (want) return openPage(want);
      if (params.get("new")) return newPage();
      if (!state.open) blank();
    });

    window.addEventListener("beforeunload", function (e) {
      if (state.dirty || state.saving) { e.preventDefault(); e.returnValue = ""; }
    });

    // The Project filter, beside the search, as on the Shelf and the Notes.
    function drawPick() {
      clear(pickRow);
      if (!state.projects.length) return;
      var box = h("select", { class: "pv-ws-pick-s", id: "nb-filter", "aria-label": "Show" });
      add(box, h("option", { value: "", text: "All Pages" }));
      add(box, h("option", { value: "loose", text: "Loose Pages", selected: state.project === "loose" }));
      state.projects.forEach(function (p) {
        add(box, h("option", { value: p.id, text: p.title, selected: state.project === p.id }));
      });
      box.addEventListener("change", function () { state.project = box.value; load(); });
      add(pickRow, h("label", { class: "pv-ws-small", for: "nb-filter", text: "Show" }), box);
    }

    function load() {
      var q = "/api/pages?from=0";
      if (state.q) q += "&q=" + encodeURIComponent(state.q);
      if (state.project === "loose") q += "&loose=1";
      else if (state.project) q += "&project=" + encodeURIComponent(state.project);
      return api(q).then(function (r) {
        if (!r.ok) { clear(listEl); listEl.appendChild(h("li", { class: "pv-ws-empty", text: r.data.error || "Your pages could not be loaded." })); return; }
        state.pages = r.data.pages;
        state.limit = r.data.limit;
        drawList();
      });
    }

    function drawList() {
      clear(listEl);
      if (!state.pages.length) {
        listEl.appendChild(h("li", { class: "pv-ws-empty", text: state.q ? "No page has these words." : "No pages yet." }));
      }
      state.pages.forEach(function (p) {
        var first = (p.snippet || "").split("\n").filter(Boolean)[0] || "";
        listEl.appendChild(h("li", null, h("button", {
          type: "button", class: "pv-ws-item" + (state.open && state.open.id === p.id ? " is-open" : ""),
          "aria-current": state.open && state.open.id === p.id ? "true" : null,
          onclick: function () { openPage(p.id); }
        }, h("span", { class: "pv-ws-item-t", text: p.title || "Untitled" }),
          first ? h("span", { class: "pv-ws-item-s", text: first }) : null,
          h("span", { class: "pv-ws-item-d", text: when(p.updated_at) + (p.project_title ? " \u00b7 in " + p.project_title : "") }))));
      });
      count.textContent = state.q ? state.pages.length + (state.pages.length === 1 ? " page found" : " pages found")
        : state.pages.length + (state.pages.length === 1 ? " page" : " pages") + (me.guest ? " of " + state.limit + " a guest can keep" : "");
      // The guest's line at the top follows at once when a page is made or
      // deleted (the full check of 7 December 2026: it said 1 while the list
      // said 2). Only the whole list is counted, never a search or a project.
      if (me.guest && !state.q && !state.project) {
        me.pages = state.pages.length;
        var top = document.querySelector(".pv-ws-guest-n");
        if (top) top.textContent = "As a guest you keep " + me.pages + " of " + LIMIT_PAGES + " pages.";
      }
    }

    function blank() {
      shell.classList.remove("is-open");
      clear(editorEl);
      if (!state.pages.length && !state.q && !state.project) {
        add(editorEl, emptyState("notebook", "Your Notebook is empty.", h("button", { class: "pv-ws-btn is-room", type: "button", onclick: newPage }, "Start a Page")));
        return;
      }
      add(editorEl, h("div", { class: "pv-ws-blank" },
        h("p", { class: "pv-ws-blank-t", text: state.pages.length ? "Pick a page, or start a new one." : "Your Notebook is empty." }),
        h("p", { text: "A page takes bold, italic, a heading, a quote and a list, and @ cites a work or a Monitor item." }),
        h("button", { class: "pv-ws-btn is-room", type: "button", onclick: newPage }, "Start a Page")));
    }

    // A page with no title and no words, that nobody has written in yet. "New
    // Page" opens such a page of the same project rather than make one more,
    // so that pressing it twice, or coming back to it, leaves no clutter of
    // empty pages (the live check before the trial, point 3).
    function untouched(into) {
      return state.pages.filter(function (p) {
        return !p.title && !p.chars && (p.project_id || null) === (into || null);
      })[0] || null;
    }

    function newPage() {
      var into = params.get("project");
      into = into && into !== "loose" ? into : null;
      flush().then(function () {
        // The open page leaves the screen at once, so nothing typed now lands in it.
        state.open = null;
        clear(editorEl);
        add(editorEl, h("p", { class: "pv-lib-loading", text: "Starting a new page…" }));
        var spare = untouched(into);
        if (spare) return { reuse: spare.id };
        return api("/api/pages", { method: "POST", body: { title: "", body: "", words: "", project_id: into } });
      }).then(function (r) {
        if (r.reuse) return openPage(r.reuse, true);
        if (!r.ok) { alertBox(r.data.error || "A new page could not be made."); return; }
        state.q = ""; search.value = "";
        return load().then(function () { draw(r.data.page, true); });
      });
    }

    // The address no longer names a page that is not open: the project is kept
    // and the page dropped, so a reload shows the list and not an empty right
    // half (Fable's re-check of the trial fixes, point 4a).
    function tidy() {
      var keepProject = params.get("project");
      try {
        history.replaceState(null, "", PAGES.notebook +
          (keepProject ? "?project=" + encodeURIComponent(keepProject) : ""));
      } catch (e) {}
    }

    function openPage(id, fresh) {
      return flush().then(function () { return api("/api/pages/" + encodeURIComponent(id)); }).then(function (r) {
        if (r.ok) return draw(r.data.page, !!fresh);
        // A page that is not there any more, or never this reader's: the
        // address is tidied and the reader is asked to pick one. Any other
        // trouble leaves the address alone, so a moment without a connection
        // does not lose the page the reader was on.
        if (r.status === 404) {
          state.open = null;
          tidy();
          return load().then(blank);
        }
        return load();
      });
    }

    var titleEl, editor, statusEl, projectRow;
    function draw(page, fresh) {
      // The address names the page that is open, and no longer says "new", so
      // a reload opens this page again instead of making another (the live
      // check before the trial, point 3).
      var keepProject = params.get("project");
      try {
        history.replaceState(null, "", PAGES.notebook + "?" + (keepProject ? "project=" + encodeURIComponent(keepProject) + "&" : "") +
          "page=" + encodeURIComponent(page.id));
      } catch (e) {}
      state.open = page;
      state.base = page.updated_at;
      state.dirty = false;
      shell.classList.add("is-open");
      drawList();
      clear(editorEl);
      titleEl = h("input", { type: "text", class: "pv-ws-title", maxlength: "200", placeholder: "Title", "aria-label": "Title of the page", value: page.title });
      statusEl = h("span", { class: "pv-ws-status", "aria-live": "polite", text: "Saved" });
      var del = h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { confirmDelete(del); } }, "Delete This Page");
      projectRow = h("span", { class: "pv-ws-pick-in" });
      add(editorEl,
        h("div", { class: "pv-ws-editor-head" },
          h("button", { class: "pv-ws-btn is-s pv-ws-backlist", type: "button", onclick: function () { flush().then(function () { state.open = null; drawList(); blank(); }); } }, "← All Pages"),
          statusEl),
        titleEl);
      var slot = h("div");
      add(editorEl, slot);
      // The same editor as Write, with the five formats and "@" to cite. A cite
      // on a page is a link to the thing; only Write builds a reference list.
      editor = window.PVEditor.make({
        host: slot,
        label: "Text of the page",
        placeholder: "Write here.",
        search: window.PVCite ? window.PVCite.pick : null,
        onChange: changed
      });
      editor.open(page.body);
      drawProject(page);
      add(editorEl,
        h("div", { class: "pv-ws-editor-foot" },
          h("span", { class: "pv-ws-dates", text: "Started " + DATE_LONG.format(new Date(page.created_at)) }),
          h("span", { class: "pv-ws-foot-end" }, projectRow, del)));
      (fresh ? titleEl : editor).focus();
      titleEl.addEventListener("input", changed);
    }

    // One control at the foot of a page puts it into a project, or takes it out.
    function drawProject(page) {
      clear(projectRow);
      if (!state.projects.length) return;
      var id = "nb-project";
      var box = h("select", { class: "pv-ws-pick-s", id: id });
      add(box, h("option", { value: "", text: "No project" }));
      state.projects.forEach(function (p) {
        add(box, h("option", { value: p.id, text: p.title, selected: page.project_id === p.id }));
      });
      box.addEventListener("change", function () {
        api("/api/pages/" + encodeURIComponent(page.id), { method: "PATCH", body: { project_id: box.value || null } })
          .then(function (r) {
            if (!r.ok) { statusEl.textContent = "Not saved: " + (r.data.error || "the project could not be set."); return; }
            page.project_id = box.value || null;
            state.base = r.data.updated_at;
            load();
          });
      });
      add(projectRow, h("label", { class: "pv-ws-small", for: id, text: "Project" }), box);
    }

    function changed() {
      state.dirty = true;
      statusEl.textContent = "Not saved yet";
      save();
    }

    var save = debounce(function () { flush(); }, 900);

    function flush() {
      if (!state.open || !state.dirty || !editor) return Promise.resolve();
      if (state.saving) return state.saving;
      var page = state.open;
      var sent = { title: titleEl.value, body: editor.stored(), words: editor.words(), base: state.base };
      state.dirty = false;
      statusEl.textContent = "Saving…";
      state.saving = api("/api/pages/" + encodeURIComponent(page.id), { method: "PATCH", body: sent }).then(function (r) {
        state.saving = false;
        if (r.ok) {
          state.base = r.data.updated_at;
          page.title = sent.title; page.body = sent.body; page.updated_at = r.data.updated_at;
          var item = state.pages.filter(function (p) { return p.id === page.id; })[0];
          if (item) { item.title = sent.title; item.snippet = sent.words.slice(0, 240); item.chars = sent.body.length; item.updated_at = r.data.updated_at; }
          state.pages.sort(function (a, b) { return a.updated_at < b.updated_at ? 1 : -1; });
          drawList();
          if (state.dirty) return flush();
          statusEl.textContent = "Saved";
          return;
        }
        state.dirty = true;
        if (r.status === 409) {
          statusEl.textContent = "";
          editorEl.insertBefore(h("div", { class: "pv-ws-note is-error", role: "alert" },
            "This page was changed in another window. Copy what you wrote here if you need it, then ",
            h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { state.dirty = false; openPage(page.id); } }, "load the newest text"), "."),
            editorEl.firstChild);
          return;
        }
        statusEl.textContent = r.status === 401 ? "Not saved: you are signed out." : r.data.error ? "Not saved: " + r.data.error : "Not saved. Trying again…";
        if (r.status === 0 || r.status >= 500) setTimeout(function () { flush(); }, 5000);
      });
      return state.saving;
    }

    function confirmDelete(btn) {
      var row = btn.parentNode;
      var ask = h("span", { class: "pv-ws-ask" }, "Delete this page for good? ",
        h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () {
          api("/api/pages/" + encodeURIComponent(state.open.id), { method: "DELETE" }).then(function (r) {
            if (!r.ok && r.status !== 404) { alertBox(r.data.error || "The page could not be deleted."); return; }
            state.open = null; state.dirty = false;
            // The address stops naming the deleted page, so a reload shows the
            // list (Fable's re-check of the trial fixes, point 4a).
            tidy();
            load().then(blank);
          });
        } }, "Yes, Delete"), " · ",
        h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { row.replaceChild(btn, ask); } }, "Keep It"));
      row.replaceChild(ask, btn);
    }
  }

  // ------------------------------------------------------------ The account page

  function account(me) {
    var blocks = [head(me, "account")];
    var notes = [];
    if (params.get("orcid") === "yes") notes.push(message("Your ORCID iD is connected. Next time, ORCID is enough to sign in."));
    if (params.get("orcid") === "no") {
      notes.push(message(params.get("error") === "account_already_linked_to_different_user"
        ? "This ORCID iD is already connected to another account."
        : "ORCID was not connected. Please try again.", "error"));
    }
    if (params.get("orcid")) history.replaceState(null, "", PAGES.account);

    if (me.guest) {
      blocks.push(notes, section("Your Work", [
        h("p", { text: "As a guest you keep " + (me.kept || 0) + (me.kept === 1 ? " thing" : " things") + " on your shelf, "
          + (me.notes || 0) + (me.notes === 1 ? " note" : " notes") + " and " + me.pages + (me.pages === 1 ? " page" : " pages")
          + " in this browser, with your projects, drafts and the work of your tools. Sign up to keep it all for good." }),
        downloadButton()
      ]),
      findItSection(),
      // A guest is asked from the fifth day of use, as on the card (Fable's
      // check of batch 5, F3).
      (me.daysUsed || 0) >= CARD_DAYS || me.feedbackAt ? feedbackSection(me) : null);
      return show(blocks);
    }

    var saved = h("p", { class: "pv-ws-saved", "aria-live": "polite" });
    blocks.push(notes,
      section("Your Details", [
        h("p", { class: "pv-ws-small" }, "Email: ", h("strong", { text: me.email }), ". Member since " + DATE_LONG.format(new Date(me.since)) + "."),
        detailsForm(me, { button: "Save", done: function () { saved.textContent = "Saved."; } }), saved
      ]),
      findItSection(),
      section("ORCID", me.orcid
        ? [h("p", null, "Connected: ", h("a", { href: "https://orcid.org/" + me.orcid, rel: "noopener", text: "https://orcid.org/" + me.orcid }),
            ". You can sign in with ORCID."),
          h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
            api("/api/me/orcid", { method: "DELETE" }).then(function () { location.reload(); });
          } }, "Disconnect ORCID")]
        : [h("p", { text: "Connect your ORCID iD, and you can sign in with ORCID from then on." }),
          h("button", { class: "pv-ws-btn pv-ws-orcid", type: "button", onclick: function () {
            api("/api/auth/link-social", { method: "POST", body: {
              provider: "orcid", callbackURL: HERE + PAGES.account + "?orcid=yes", errorCallbackURL: HERE + PAGES.account + "?orcid=no"
            } }).then(function (r) {
              if (r.ok && r.data.url) location.href = r.data.url;
              else alertBox(r.status === 429 ? tooMany(r, "Too many people connected ORCID from your network in the last few minutes. Please wait a few minutes and try again.") : "ORCID could not be reached. Please try again.");
            });
          } }, "Connect ORCID")]),
      section("Email of What Is New", [
        h("p", { text: "One plain email when a new Monitor issue has items on the actors and countries you follow, and none when it has nothing. Every email has a link that stops it." }),
        emailSwitch(me)
      ]),
      section("Newsletter", me.newsletter
        ? [h("p", { text: "You asked for the monthly newsletter on " + DATE_LONG.format(new Date(me.newsletterAt)) + ". Every newsletter has a link to unsubscribe." })]
        : newsletterButton(me)),
      feedbackSection(me),
      section("Your Data", [
        h("p", { text: "One file with everything you keep here: your account, your shelf, your notes and a plain-text file for each page and each note. It opens without PopuliVerse." }),
        downloadButton()
      ]),
      section("Sign Out Everywhere", [
        h("p", { text: "Ends every session of this account, on every device, this one too." }),
        h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
          api("/api/auth/revoke-sessions", { method: "POST", body: {} }).then(function () {
            remember(false, true);
            location.href = PAGES.home + "?signedout=1";
          });
        } }, "Sign Out Everywhere")
      ]),
      deleteSection(me));
    show(blocks);
  }

  function section(title, content) {
    return h("section", { class: "pv-ws-section" }, h("h2", { class: "pv-ws-h", text: title }), content);
  }

  // Find It at My Library (batch 8, Part B): the address of the reader's own
  // library's link resolver, kept in the account for the reader alone.
  function findItSection() {
    if (!window.PVFindIt) return null;
    var box = h("div", { class: "pv-ws-findit-box" });
    window.PVFindIt.get().then(function (a) { add(box, window.PVFindIt.setup(a)); });
    return section("Find It at My Library", [
      h("p", { text: "Give the address once, and every work in the Library, on your shelf and in a screening opens at your own library." }),
      box]);
  }

  // The shelf's works with Find It at My Library: the address, and the
  // Library's own list, from which each link is made. Asked only when the
  // reader has given an address.
  var findItNow = null, findItList = null;
  function shelfFindIt(kind) {
    if (kind !== "work" || !window.PVFindIt) return Promise.resolve(null);
    return window.PVFindIt.get().then(function (base) {
      if (!base) return null;
      if (!findItList) {
        findItList = fetch(BASE + "../library/library-list.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
          var by = {};
          ((d && d.entries) || []).forEach(function (e) { by[e.id] = e; });
          return by;
        }, function () { findItList = null; return {}; });
      }
      return findItList.then(function (by) { return { base: base, by: by }; });
    });
  }

  function downloadButton() {
    var note = h("span", { class: "pv-ws-small", "aria-live": "polite" });
    var btn = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
      btn.disabled = true;
      note.textContent = " Preparing the file…";
      api("/api/me/export", { raw: true }).then(function (res) {
        btn.disabled = false;
        if (!res || !res.ok) { note.textContent = " The file could not be made. Please try again."; return; }
        var cd = res.headers.get("Content-Disposition") || "";
        var name = (cd.match(/filename="([^"]+)"/) || [])[1] || "populiverse-workspace.zip";
        return res.blob().then(function (blob) {
          var url = URL.createObjectURL(blob);
          var a = h("a", { href: url, download: name });
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
          note.textContent = " Downloaded.";
        });
      }, function () { btn.disabled = false; note.textContent = " The file could not be made. Please try again."; });
    } }, "Download Everything");
    return h("p", null, btn, note);
  }

  function deleteSection(me) {
    var box = h("input", { type: "checkbox", id: "ws-del" });
    var err = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
    var btn = h("button", { class: "pv-ws-btn is-danger", type: "button", onclick: function () {
      if (!box.checked) { err.textContent = "Please tick the box first."; return; }
      btn.disabled = true;
      api("/api/me", { method: "DELETE", body: { confirm: "delete" } }).then(function (r) {
        btn.disabled = false;
        if (r.ok) { remember(false, true); location.href = PAGES.home + "?signedout=1"; return; }
        if (r.data.fresh === false) {
          clear(err);
          add(err, "For safety, deleting needs a sign-in in the last 15 minutes. ",
            h("button", { class: "pv-ws-btn is-s", type: "button", onclick: signOut }, "Sign out and sign in again"), ", then come back here.");
          return;
        }
        err.textContent = r.data.error || "That did not work. Please try again.";
      });
    } }, "Delete My Account");
    return h("section", { class: "pv-ws-section pv-ws-delete" },
      h("h2", { class: "pv-ws-h", text: "Delete Your Account" }),
      h("p", { text: "Your account and everything in it are deleted at once, and cannot be brought back. Download it first if you want a copy." +
        (me.newsletter ? " The newsletter is separate: to leave it, use the link in any newsletter." : "") }),
      h("p", { class: "pv-ws-check" }, box, h("label", { for: "ws-del" }, "I understand that this deletes my account and everything in it")),
      err, btn);
  }

  // ------------------------------------------------------------ The Shelf

  // The site's own data: the Monitor's items, actors and countries, and how
  // many works the Library holds on each country. One small file (27 kB), so
  // the counts and the cross links on the shelf are never out of date.
  var siteData = null;
  function site() {
    if (siteData) return siteData;
    // The same one fetch of the file that Home reads (batch 5, Part B).
    siteData = monitorRaw()
      .then(function (d) {
        var out = { items: {}, actors: {}, places: {}, works: {} };
        if (!d) return out;
        (d.items || []).forEach(function (it) { out.items[it.folder + ":" + it.n] = it; });
        (d.actors || []).forEach(function (a) { out.actors[a.id] = a; });
        out.places = d.places || {};
        out.works = d.works || {};
        return out;
      }, function () { return { items: {}, actors: {}, places: {}, works: {} }; });
    return siteData;
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  var KINDS = [["work", "Works"], ["item", "Monitor Items"], ["actor", "Actors"], ["country", "Countries"], ["chart", "Charts"]];
  // The small dot in the colour of a kind (the tidy-up of 17 November 2026,
  // Part D). It only ever stands beside the word it marks, so it adds nothing a
  // screen reader needs.
  function mark(kind) {
    return h("span", { class: "pv-ws-mark is-" + kind, "aria-hidden": "true" });
  }
  // The colour a reader gave a project (Part F): a short upright stripe beside
  // the project's name, never in place of it. Only the six names are drawn.
  var PROJECT_COLOURS = [["moss", "Moss"], ["plum", "Plum"], ["slate", "Slate"], ["sand", "Sand"], ["rose", "Rose"], ["stone", "Stone"]];
  function projectMark(colour) {
    var known = PROJECT_COLOURS.some(function (c) { return c[0] === colour; });
    return known ? h("span", { class: "pv-ws-pc is-" + colour, "aria-hidden": "true" }) : null;
  }

  // A page with nothing on it yet: a small line drawing, one short line and one
  // button (the tidy-up of 17 November 2026, Part E). The drawings are made
  // here, in a few strokes each: no picture file, nothing from outside. Each is
  // in the colour of its kind; the Notebook, Write, Projects and Continue,
  // which are no kind of saved thing, take the Workspace's own moss ("space").
  var DRAWINGS = {
    // an open book
    work: [["path", "M8 13c9-4 17-3 24 1c7-4 15-5 24-1v26c-9-4-17-3-24 1c-7-4-15-5-24-1z"], ["path", "M32 14v26"],
      ["path", "M14 20c5-1.5 9-1.5 13 0M14 26c5-1.5 9-1.5 13 0M37 20c4-1.5 8-1.5 13 0M37 26c4-1.5 8-1.5 13 0"]],
    // a page of the Monitor
    item: [["rect", { x: 15, y: 5, width: 34, height: 38, rx: 1 }], ["path", "M21 12h22M21 19h22M21 25h22M21 31h14M21 37h18"]],
    // a person
    actor: [["circle", { cx: 32, cy: 15, r: 8 }], ["path", "M16 43c0-11 7-17 16-17s16 6 16 17"]],
    // a globe
    country: [["circle", { cx: 32, cy: 24, r: 18 }], ["ellipse", { cx: 32, cy: 24, rx: 8, ry: 18 }], ["path", "M14 24h36M17 15h30M17 33h30"]],
    // a bar chart
    chart: [["path", "M12 41h40M12 41V7"], ["path", "M21 41V29M30 41V17M39 41V24M48 41V12"]],
    // a notebook, a pen on a line, a folder, a bookmark
    notebook: [["rect", { x: 17, y: 5, width: 32, height: 38, rx: 1 }], ["path", "M13 11h7M13 19h7M13 27h7M13 35h7M26 15h17M26 22h17M26 29h11"]],
    write: [["path", "M10 41h44"], ["path", "M21 34l3-9L41 8l6 6-17 17z"], ["path", "M38 11l6 6"]],
    project: [["path", "M9 13h15l4 5h27v23H9z"], ["path", "M9 23h46"]],
    cont: [["path", "M23 6h18v35l-9-7-9 7z"]]
  };
  var DRAW_COLOUR = { notebook: "space", write: "space", project: "space", cont: "space" };
  function drawing(name) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "pv-ws-draw is-" + (DRAW_COLOUR[name] || name));
    svg.setAttribute("viewBox", "0 0 64 48");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    (DRAWINGS[name] || []).forEach(function (part) {
      var el = document.createElementNS(ns, part[0]);
      if (typeof part[1] === "string") el.setAttribute("d", part[1]);
      else Object.keys(part[1]).forEach(function (k) { el.setAttribute(k, part[1][k]); });
      svg.appendChild(el);
    });
    return svg;
  }
  function emptyState(name, line, action) {
    return h("div", { class: "pv-ws-blank pv-ws-blank-draw" }, drawing(name),
      h("p", { class: "pv-ws-blank-t", text: line }), h("p", { class: "pv-ws-blank-do" }, action));
  }
  // The same kinds inside a sentence: "3 Monitor items", "No works yet."
  var ONE = { work: "work", item: "Monitor item", actor: "actor", country: "country", chart: "chart" };
  var MANY = { work: "works", item: "Monitor items", actor: "actors", country: "countries", chart: "charts" };
  // The shelf's search box names the kind it searches (Fable's second run, point f).
  var SEARCH_LABEL = { work: "Search your works", item: "Search your Monitor items", actor: "Search your actors",
    country: "Search your countries", chart: "Search your charts" };
  var READING = [["to-read", "To Read"], ["reading", "Reading"], ["read", "Read"]];
  // Where each kind is saved from, for a shelf with none of it yet (Part E).
  var SAVE_FROM = {
    work: ["Save a work in the Library, and it shows here.", "../library/index.html", "Open the Library"],
    item: ["Save an item of the Monitor, and it shows here.", "../monitor/index.html", "Open the Monitor"],
    actor: ["Save an actor, and it shows here.", "../actors/index.html", "Actors in Monitor"],
    country: ["Save a country, and it shows here.", "../countries/index.html", "Countries in Monitor"],
    chart: ["Save a chart from the Data pages, and it shows here.", "../data/index.html", "Open Data"]
  };
  var READING_NAME = { "to-read": "To Read", reading: "Reading", read: "Read" };

  // The frame the Library wears: search and order on top, filters on the left,
  // the list on the right.
  function frame(opts) {
    var search = h("input", { type: "search", id: "ws-q", placeholder: opts.placeholder, value: opts.q || "" });
    var order = h("select", { id: "ws-order" });
    opts.orders.forEach(function (o) { order.appendChild(h("option", { value: o[0], selected: o[0] === opts.order, text: o[1] })); });
    var side = h("div", { class: "pv-ws-side-filters" });
    var list = h("div", { class: "pv-ws-shelf-list" });
    var head = h("div", { class: "pv-ws-shelf-head" });
    var folded = h("button", {
      class: "pv-ws-fold", type: "button", "aria-expanded": "false",
      onclick: function () {
        var open = side.classList.toggle("is-open");
        folded.setAttribute("aria-expanded", open ? "true" : "false");
        folded.querySelector(".pv-ws-fold-mark").textContent = open ? "−" : "+";
      }
    }, h("span", { text: opts.filterLabel }), h("span", { class: "pv-ws-fold-mark", "aria-hidden": "true", text: "+" }));
    var label = h("label", { for: "ws-q", text: opts.searchLabel });
    var bar = h("div", { class: "pv-ws-find" },
      h("div", { class: "pv-ws-pick" }, label, search),
      h("div", { class: "pv-ws-pick" }, h("label", { for: "ws-order", text: "Order" }), order));
    var body = h("div", { class: "pv-ws-shelf" }, h("div", { class: "pv-ws-side-wrap" }, folded, side), h("div", { class: "pv-ws-main" }, head, list));
    search.addEventListener("input", debounce(function () { opts.onSearch(search.value.trim()); }, 300));
    order.addEventListener("change", function () { opts.onOrder(order.value); });
    return { bar: bar, body: body, side: side, list: list, head: head, order: order, search: search, label: label };
  }

  function shelf(me) {
    noteCount = me.notes || 0;
    var askedKind = params.get("kind");
    var state = { kind: KINDS.some(function (k) { return k[0] === askedKind; }) ? askedKind : "work",
      q: "", status: "", tag: "", order: "new", from: 0, project: params.get("project") || "",
      // "Add a Case from Your Shelf" in a project: the whole shelf, ready to add
      // to that project (Fable's check of batches 2 and 3, point 10).
      addto: params.get("addto") || "" };
    var counts = {};
    var ui = frame({
      placeholder: "Titles, authors, tags, notes",
      searchLabel: "Search your works",
      filterLabel: "Filters",
      orders: [["new", "Newest saved first"], ["author", "Author"], ["year", "Year"]],
      order: state.order,
      onSearch: function (q) { state.q = q; state.from = 0; load(); },
      onOrder: function (o) { state.order = o; state.from = 0; load(); }
    });
    var kindsNav = h("nav", { class: "pv-ws-kinds", "aria-label": "Kind" });
    var adding = h("div");
    // The shelf alone. Home, the welcome line and the feedback card stand on
    // the first page (the tidy-up of 17 November 2026, Part A).
    show(head(me, "shelf"), adding, kindsNav, ui.bar, ui.body);
    projects().then(function () {
      var into = state.addto ? myProjects.filter(function (p) { return p.id === state.addto; })[0] : null;
      if (state.addto && !into) state.addto = "";
      if (into) {
        add(adding, h("p", { class: "pv-ws-adding" },
          h("span", null, "Adding to ", h("strong", { text: into.title })),
          h("a", { class: "pv-ws-btn is-s", href: PAGES.projects + "?p=" + encodeURIComponent(into.id), text: "Back to the Project" })));
      }
      if (myProjects.length) load();
    });
    load();

    function drawKinds() {
      clear(kindsNav);
      var row = h("div", { class: "pv-ws-kinds-row" });
      KINDS.forEach(function (k) {
        var on = k[0] === state.kind;
        var n = counts[k[0]] === undefined ? "" : String(counts[k[0]]);
        var inner = [mark(k[0]), k[1], n ? h("span", { class: "pv-ws-kind-n", text: n }) : null];
        row.appendChild(on
          ? h("span", { class: "pv-ws-kind is-on", "aria-current": "true" }, inner)
          : h("button", { class: "pv-ws-kind", type: "button", onclick: function () {
              state.kind = k[0]; state.q = ""; state.status = ""; state.tag = ""; state.from = 0;
              state.order = state.order === "new" ? "new" : "new";
              ui.search.value = "";
              load();
            } }, inner));
      });
      add(row, notesKind(false, state.project));
      add(kindsNav, row);
    }

    // `led` says that a Project has just been chosen. It leads the tag and the
    // reading status: one that leaves nothing in it goes back to all.
    function load(led) {
      ui.label.textContent = SEARCH_LABEL[state.kind] || "Search your shelf";
      var q = "/api/keep?kind=" + state.kind + "&order=" + state.order + "&from=" + state.from;
      if (state.q) q += "&q=" + encodeURIComponent(state.q);
      if (state.status) q += "&status=" + state.status;
      if (state.tag) q += "&tag=" + encodeURIComponent(state.tag);
      if (state.project) q += "&project=" + encodeURIComponent(state.project);
      return Promise.all([api(q), site(), shelfFindIt(state.kind)]).then(function (both) {
        var r = both[0], data = both[1];
        findItNow = both[2];
        if (r.status === 401 || r.status === 403) { location.href = PAGES.home; return; }
        if (!r.ok) { clear(ui.list); add(ui.list, message(r.data.error || "Your shelf could not be loaded just now. Please try again.", "error")); return; }
        if (led === true && !(r.data.things || []).length) {
          if (state.tag && !(r.data.tags || []).some(function (t) { return t.name === state.tag && t.n; })) { state.tag = ""; return load(true); }
          if (state.status && !(r.data.reading || {})[state.status]) { state.status = ""; return load(true); }
        }
        counts = r.data.counts || {};
        drawKinds();
        drawSide(r.data);
        drawHead(r.data);
        drawList(r.data, data);
      });
    }

    function drawSide(d) {
      clear(ui.side);
      if (myProjects.length) {
        var pick = h("select", { class: "pv-ws-pick-s", id: "ws-project" });
        add(pick, h("option", { value: "", text: "Everything" }));
        myProjects.forEach(function (p) {
          add(pick, h("option", { value: p.id, text: p.title, selected: state.project === p.id }));
        });
        pick.addEventListener("change", function () { state.project = pick.value; state.from = 0; load(true); });
        add(ui.side, h("div", { class: "pv-ws-group" },
          h("h2", { class: "pv-ws-group-h" }, h("label", { for: "ws-project", text: "Project" })), pick));
      }
      var tags = d.tags || [];
      if (!tags.length) {
        add(ui.side, h("p", { class: "pv-ws-small", text: "Your tags appear here once you add one." }));
        return;
      }
      var group = h("div", { class: "pv-ws-group" }, h("h2", { class: "pv-ws-group-h", text: "Your Tags" }));
      tags.forEach(function (t) {
        // A tag that leaves nothing with the other filters is switched off, as
        // in the Library. The one chosen can always be unticked.
        var off = !t.n && state.tag !== t.name;
        var box = h("input", { type: "checkbox", id: "tag-" + t.name, checked: state.tag === t.name, disabled: off });
        box.addEventListener("change", function () {
          state.tag = box.checked ? t.name : "";
          state.from = 0;
          load();
        });
        add(group, h("label", { class: "pv-ws-opt" + (off ? " is-empty" : ""), for: "tag-" + t.name }, box,
          h("span", { class: "pv-ws-opt-n", text: t.name }), h("span", { class: "pv-ws-opt-c", text: String(t.n) })));
      });
      add(ui.side, group);
    }

    function drawHead(d) {
      clear(ui.head);
      // "Monitor" keeps its capital in a count, as everywhere on the site (the
      // live check before the trial, point 4).
      var many = MANY[state.kind] || "things";
      var one = ONE[state.kind] || "thing";
      var n = counts[state.kind] || 0;
      var filtered = state.q || state.status || state.tag || state.project;
      var shown = state.from + (d.things || []).length;
      var line = h("p", { class: "pv-ws-count-line", text: filtered
        ? shown + " of " + n + " " + many
        : plural(n, one, many) + " on your shelf" });
      var tools = h("p", { class: "pv-ws-shelf-tools" });
      // What the BibTeX button says stands on its own line under the row, so
      // that no button moves while it works (the full check of 7 December 2026).
      var bibSaid = null;
      if (state.kind === "work" && n) {
        bibSaid = h("p", { class: "pv-ws-small pv-ws-shelf-said", "aria-live": "polite" });
        add(tools, bibtexButton(bibSaid));
        if (window.PVWriteTools) {
          add(tools, h("button", { class: "pv-ws-btn", type: "button", onclick: function (e) {
            window.PVWriteTools.annotated(e.currentTarget, state.project || null);
          } }, "Annotated Bibliography"));
        }
      }
      var headRow = h("div", { class: "pv-ws-head-row" }, line, tools);
      // Get This in R, Python or Stata (batch 8b, F1): what the shelf shows,
      // every page of it, from the CSV beside the script.
      if (n && window.PVGet) add(tools, window.PVGet.button(shelfSpec, { className: "pv-ws-btn", after: headRow }));
      add(ui.head, headRow);
      if (bibSaid) add(ui.head, bibSaid);
      if (state.kind === "work" && n) add(ui.head, readingBar(d.reading || {}));
    }

    // The reading bar is the filter: a click on one of its parts shows those works.
    function readingBar(bars) {
      var total = READING.reduce(function (s, r) { return s + (bars[r[0]] || 0); }, 0) || 1;
      var strip = h("div", { class: "pv-ws-read", role: "img",
        "aria-label": "Your works by reading: " + READING.map(function (r) { return r[1] + " " + (bars[r[0]] || 0); }).join(", ") });
      READING.forEach(function (r) {
        var w = Math.round(1000 * (bars[r[0]] || 0) / total) / 10;
        if (w) add(strip, h("span", { class: "pv-ws-read-part is-" + r[0], style: "width:" + w + "%" }));
      });
      var row = h("p", { class: "pv-ws-read-keys", role: "group", "aria-label": "Show" });
      add(row, h("button", { class: "pv-ws-seg" + (state.status ? "" : " is-on"), type: "button",
        "aria-pressed": state.status ? "false" : "true",
        onclick: function () { state.status = ""; state.from = 0; load(); } },
        "All " + READING.reduce(function (s, r) { return s + (bars[r[0]] || 0); }, 0)));
      READING.forEach(function (r) {
        add(row, h("button", { class: "pv-ws-seg" + (state.status === r[0] ? " is-on" : ""), type: "button",
          "aria-pressed": state.status === r[0] ? "true" : "false",
          disabled: !bars[r[0]] && state.status !== r[0],
          onclick: function () { state.status = state.status === r[0] ? "" : r[0]; state.from = 0; load(); } },
          h("span", { class: "pv-ws-swatch is-" + r[0], "aria-hidden": "true" }), r[1] + " " + (bars[r[0]] || 0)));
      });
      return h("div", { class: "pv-ws-reading" }, strip, row);
    }

    // A reference the site gave, which may hold <i> and &amp;, as plain words.
    function plainOf(html) {
      var doc = new DOMParser().parseFromString("<div>" + (html || "") + "</div>", "text/html");
      return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
    }

    function shelfSpec() {
      var base = "/api/keep?kind=" + state.kind + "&order=" + state.order;
      if (state.q) base += "&q=" + encodeURIComponent(state.q);
      if (state.status) base += "&status=" + state.status;
      if (state.tag) base += "&tag=" + encodeURIComponent(state.tag);
      if (state.project) base += "&project=" + encodeURIComponent(state.project);
      var all = [];
      function page(from) {
        return api(base + "&from=" + from).then(function (r) {
          if (!r.ok) throw new Error("shelf");
          all = all.concat(r.data.things || []);
          return r.data.more ? page(from + (r.data.things || []).length) : all;
        });
      }
      return page(0).then(function (things) {
        var lines = [];
        if (state.q) lines.push("Searched for: " + state.q);
        if (state.status) lines.push("Reading: " + state.status);
        if (state.tag) lines.push("Your tag: " + state.tag);
        if (state.project) {
          var p = myProjects.filter(function (x) { return x.id === state.project; })[0];
          if (p) lines.push("In the project: " + p.title);
        }
        lines.push("Your own shelf in the PopuliVerse Workspace. Your notes stay out.");
        return {
          what: "Your shelf: " + (MANY[state.kind] || "things") + ".", count: things.length, unit: [ONE[state.kind] || "thing", MANY[state.kind] || "things"],
          file: "populiverse-shelf-" + state.kind,
          head: ["kind", "id", "reference", "year", "link", "your_tags", "reading"],
          rows: things.map(function (t) {
            return [t.kind, t.ref, plainOf(t.cite || t.title || ""), t.year || "", t.url || "", (t.tags || []).join("; "), t.kind === "work" ? t.status || "to-read" : ""];
          }),
          lines: lines,
          cite: "Rzazade, Khayyam, ed. 2026–. PopuliVerse Library. https://populiverse.com/library/. Accessed " + DATE_LONG.format(new Date()) + "."
        };
      });
    }

    function bibtexButton(note) {
      var btn = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
        btn.disabled = true;
        note.textContent = "Fetching the Library's references…";
        api("/api/keep?kind=work&from=0&order=author").then(function (r) {
          // Every work of the shelf, page by page, then the Library's own BibTeX.
          var all = (r.data.things || []).slice();
          function more(from) {
            if (!r.data.more && from === 0) return Promise.resolve(all);
            return api("/api/keep?kind=work&order=author&from=" + from).then(function (next) {
              all = all.concat(next.data.things || []);
              return next.data.more ? more(from + 25) : all;
            });
          }
          return (r.data.more ? more(25) : Promise.resolve(all));
        }).then(function (works) {
          return fetch(BASE + "../library/library-text.json", { cache: "force-cache" })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (data) {
              var map = (data && data.text) || {};
              var out = [], missing = 0;
              works.forEach(function (w) {
                var t = map[w.ref];
                if (t && t.bibtex) out.push(t.bibtex);
                else missing++;
              });
              btn.disabled = false;
              if (!out.length) { note.textContent = "The Library's references could not be fetched. Please try again."; return; }
              copyText(out.join("\n"), btn, "Copy BibTeX of These Works", "Copied " + plural(out.length, "reference", "references"));
              note.textContent = missing ? missing + " of these works has no BibTeX in the Library just now." : "";
            });
        }, function () { btn.disabled = false; note.textContent = "The Library's references could not be fetched."; });
      } }, "Copy BibTeX of These Works");
      return btn;
    }

    function drawList(d, data) {
      clear(ui.list);
      var things = d.things || [];
      if (!things.length) return add(ui.list, empty(d));
      var ul = h("ul", { class: "pv-ws-things" });
      things.forEach(function (t) { add(ul, thingRow(t, data, load, state.addto)); });
      add(ui.list, ul);
      if (d.more) {
        add(ui.list, h("button", { class: "pv-ws-btn pv-ws-showmore", type: "button",
          onclick: function () { state.from += 25; load(); } }, "Show More"));
      }
      if (state.from) {
        add(ui.list, h("p", null, h("button", { class: "pv-ws-btn", type: "button",
          onclick: function () { state.from = 0; load(); } }, "Back to the First")));
      }
    }

    function empty(d) {
      if (state.q || state.status || state.tag) {
        return h("div", { class: "pv-ws-blank" }, h("p", { class: "pv-ws-blank-t", text: "Nothing here under those words." }),
          h("p", null, h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
            state.q = ""; state.status = ""; state.tag = ""; state.project = ""; ui.search.value = ""; state.from = 0; load();
          } }, "Show Everything Again")));
      }
      // Nothing of this kind: one line, one button to where it is saved from.
      var go = SAVE_FROM[state.kind] || SAVE_FROM.work;
      return emptyState(state.kind, go[0], h("a", { class: "pv-ws-btn is-main", href: BASE + go[1], text: go[2] }));
    }
  }

  // The last of the kinds in the row: the notes, on their own page (the
  // tidy-up of 17 November 2026, Part C). With a project chosen, the notes of
  // that project; the count is of all the reader's notes, so it is left out
  // then.
  var noteCount = 0;
  function notesKind(here, project) {
    var inner = ["Notes", project ? null : h("span", { class: "pv-ws-kind-n", text: String(noteCount) })];
    return here
      ? h("span", { class: "pv-ws-kind pv-ws-kind-notes is-on", "aria-current": "page" }, inner)
      : h("a", { class: "pv-ws-kind pv-ws-kind-notes", href: PAGES.notes + (project ? "?project=" + encodeURIComponent(project) : "") }, inner);
  }

  // ------------------------------------------------------------ One thing

  // Which abstracts the reader has opened, so that marking a passage does not
  // close the one being read.
  var openAbstracts = {};

  // The reader's projects, asked once and shared by the Shelf, the Notes and
  // the row of a thing ("Add to Project").
  var myProjects = [];
  var projectsAsked = null;
  function projects() {
    if (projectsAsked) return projectsAsked;
    projectsAsked = api("/api/projects").then(function (r) {
      myProjects = (r.data && r.data.projects) || [];
      return myProjects;
    }, function () { return myProjects; });
    return projectsAsked;
  }

  // A chart saved before charts kept their address: its page and view are in
  // its name ("in-power#map?year=2019"), for the three Data pages that have a
  // page of their own (the full check of 7 December 2026).
  function chartAddress(ref) {
    var m = /^(who-counts|in-power|events)#[^?]*(?:\?(.*))?$/.exec(String(ref || ""));
    return m ? BASE + "../data/" + m[1] + ".html" + (m[2] ? "?" + m[2] : "") : "";
  }

  function thingRow(t, data, reload, addto) {
    var li = h("li", { class: "pv-ws-thing" });
    var head = [];
    if (t.kind !== "work") head.push(h("p", { class: "pv-ws-kind-label" }, mark(t.kind), kindLabel(t.kind)));
    var href = t.url || (t.kind === "chart" ? chartAddress(t.ref) : "");
    var title = href
      ? h("a", { href: href, text: t.title || t.ref })
      : h("span", { text: t.title || t.ref });
    head.push(h("p", { class: t.kind === "work" ? "pv-ws-cite" : "pv-ws-thing-t" }, t.kind === "work" ? mark("work") : null, title));
    var below = crossLinks(t, data);
    var extra = t.kind === "work" ? "" : t.extra;
    if (extra || below.length) {
      var line = h("p", { class: "pv-ws-thing-m" });
      var parts = (extra ? [h("span", { text: extra })] : []).concat(below);
      parts.forEach(function (part, i) {
        if (i) add(line, h("span", { class: "pv-ws-dot", "aria-hidden": "true", text: "·" }));
        add(line, part);
      });
      head.push(line);
    }
    add(li, head);
    // Find It at My Library and Open Copy (batch 8, Part B).
    if (t.kind === "work" && findItNow && window.PVFindIt) {
      var doi = /^https:\/\/doi\.org\/(10\.\S+)$/.exec(t.url || "");
      var found = window.PVFindIt.links(findItNow.base, findItNow.by[t.ref] || (doi ? { doi: decodeURIComponent(doi[1]) } : null));
      if (found.length) {
        var fl = h("p", { class: "pv-ws-thing-m pv-ws-findit" });
        found.forEach(function (a, i) {
          if (i) add(fl, h("span", { class: "pv-ws-dot", "aria-hidden": "true", text: "·" }));
          add(fl, a);
        });
        add(li, fl);
      }
    }

    if (t.note) {
      add(li, h("p", { class: "pv-ws-note-line" },
        h("span", { class: "pv-ws-label-s", text: "Your Note" }), h("em", { text: cut(t.note.body, 160) })));
    }

    // Seen at once: the reading status of a work and its note. Add a Tag, Add
    // to Project and Remove stand behind "More" (the tidy-up of 17 November
    // 2026, Part B).
    var row = h("div", { class: "pv-ws-thing-row" });
    if (t.kind === "work") add(row, statusLink(t, reload));
    (t.tags || []).forEach(function (name) { add(row, tagChip(t, name, reload)); });
    var end = h("span", { class: "pv-ws-thing-end" });
    if (addto) {
      var inIt = (t.projects || []).some(function (p) { return p.id === addto; });
      add(end, inIt
        ? h("span", { class: "pv-ws-small pv-ws-in-project", text: "In This Project" })
        : h("button", { class: "pv-ws-btn is-s is-room pv-ws-add-here", type: "button", onclick: function (e) {
            var b = e.currentTarget;
            b.disabled = true;
            api("/api/projects/" + encodeURIComponent(addto) + "/things", { method: "POST", body: { kind: t.kind, ref: t.ref } }).then(function (r) {
              b.disabled = false;
              if (!r.ok) { b.textContent = r.data.error || "Could not be added"; return; }
              reload();
            });
          } }, "Add to This Project"));
    }
    if (t.kind === "work" && t.abstract) add(end, abstractButton(t, li, reload));
    add(end, h("button", { class: "pv-ws-btn is-s", type: "button",
      onclick: function () { noteBox(t, li, reload); } }, t.note ? "Edit Note" : "Note"));
    add(end, moreButton(t, li, row, end, reload));
    add(row, end);
    add(li, row);
    if ((t.projects || []).length) {
      add(li, h("p", { class: "pv-ws-thing-p" },
        h("span", { class: "pv-ws-label-s", text: "In" }),
        t.projects.map(function (p, i) {
          return [i ? h("span", { class: "pv-ws-dot", "aria-hidden": "true", text: "\u00b7" }) : null,
            h("a", { class: "pv-ws-x", href: PAGES.projects + "?p=" + encodeURIComponent(p.id) }, projectMark(p.colour), p.title)];
        })));
    }
    // An abstract the reader has open stays open while passages are marked.
    if (t.kind === "work" && t.abstract && openAbstracts[t.ref]) {
      li.appendChild(drawAbstract(t, reload));
      li.appendChild(h("p", { class: "pv-ws-abs-hint", text: "Select words in the abstract to mark them. Click a marked passage to unmark it." }));
    }
    return li;
  }

  function kindLabel(kind) {
    return { work: "Work", item: "Monitor Item", actor: "Actor", country: "Country", chart: "Chart" }[kind] || kind;
  }

  function cut(s, n) {
    var one = String(s || "").replace(/\s+/g, " ").trim();
    return one.length > n ? one.slice(0, n - 1) + "…" : one;
  }

  // The cross links, drawn from the site's own data.
  function crossLinks(t, data) {
    var out = [];
    var iso = t.country || "";
    if (t.kind === "item") {
      var item = data.items[t.ref];
      if (item && item.iso && item.iso.length === 1) iso = item.iso[0];
    }
    if (t.kind === "actor") {
      var a = data.actors[t.ref];
      if (a) {
        if (a.items) out.push(h("a", { class: "pv-ws-x", href: BASE + "../actors/" + t.ref + ".html", text: plural(a.items, "item", "items") + " in the Monitor" }));
        if (!iso) iso = a.iso || "";
      }
    }
    if (t.kind === "country" && data.items) {
      var n = 0;
      Object.keys(data.items).forEach(function (k) { if ((data.items[k].iso || []).indexOf(t.ref) >= 0) n++; });
      if (n) out.push(h("a", { class: "pv-ws-x", href: BASE + "../countries/" + (data.places[t.ref] ? data.places[t.ref][6] : "") + ".html", text: plural(n, "item", "items") + " in the Monitor" }));
      iso = t.ref;
    }
    var works = iso ? data.works[iso] : 0;
    if (works && data.places[iso]) {
      var place = data.places[iso];
      out.push(h("a", { class: "pv-ws-x", href: BASE + "../library/index.html?country=" + place[6],
        text: plural(works, "work", "works") + (t.kind === "country" ? " in the Library" : " on " + place[0] + " in the Library") }));
    }
    return out;
  }

  // The reading status: one quiet link that moves to the next.
  function statusLink(t, reload) {
    var order = ["to-read", "reading", "read"];
    var now = t.status || "to-read";
    var next = order[(order.indexOf(now) + 1) % order.length];
    return h("button", { class: "pv-ws-btn is-s pv-ws-status-link", type: "button",
      "aria-label": "Reading: " + READING_NAME[now] + ". Change to " + READING_NAME[next],
      onclick: function () {
        api("/api/keep/status", { method: "POST", body: { kind: t.kind, ref: t.ref, status: next } }).then(reload);
      } }, h("span", { class: "pv-ws-swatch is-" + now, "aria-hidden": "true" }), READING_NAME[now]);
  }

  function tagChip(t, name, reload) {
    return h("span", { class: "pv-ws-chip" }, h("span", { text: name }),
      h("button", { class: "pv-ws-chip-x", type: "button", "aria-label": "Remove the tag " + name,
        onclick: function () {
          api("/api/keep/tag", { method: "POST", body: { kind: t.kind, ref: t.ref, remove: name } }).then(reload);
        } }, "×"));
  }

  // "More": one small button that opens Add a Tag, Add to Project and Remove.
  // It opens and closes by click, by Enter or Space, and Esc closes it; a
  // screen reader hears whether it is open (aria-expanded). It closes too when
  // the reader clicks or moves elsewhere.
  var mores = 0;
  function moreButton(t, li, row, end, reload) {
    var id = "ws-more-" + (++mores);
    var wrap = h("span", { class: "pv-ws-more" });
    var btn = h("button", { class: "pv-ws-btn is-s pv-ws-more-b", type: "button", "aria-expanded": "false", "aria-controls": id }, "More");
    var menu = h("span", { class: "pv-ws-more-m", id: id, hidden: true });
    function open() {
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      document.addEventListener("click", outside, true);
    }
    function shut(focus) {
      menu.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("click", outside, true);
      if (focus) btn.focus();
    }
    function outside(e) { if (!wrap.contains(e.target)) shut(false); }
    btn.addEventListener("click", function () { if (menu.hidden) open(); else shut(false); });
    wrap.addEventListener("keydown", function (e) {
      if ((e.key === "Escape" || e.key === "Esc") && !menu.hidden) { e.preventDefault(); e.stopPropagation(); shut(true); }
    });
    wrap.addEventListener("focusout", function (e) {
      if (!menu.hidden && e.relatedTarget && !wrap.contains(e.relatedTarget)) shut(false);
    });
    add(menu,
      h("button", { class: "pv-ws-btn", type: "button", onclick: function () { shut(false); tagForm(t, row, end, reload, btn); } }, "Add a Tag"),
      h("button", { class: "pv-ws-btn", type: "button", onclick: function () { shut(false); projectBox(t, li, reload, btn); } }, "Add to Project"),
      h("button", { class: "pv-ws-btn", type: "button", onclick: function () { shut(false); removeThing(t, wrap, reload, btn); } }, "Remove"));
    add(wrap, btn, menu);
    return wrap;
  }

  // A tag of the reader's own, typed in the row beside the tags it has.
  function tagForm(t, row, end, reload, back) {
    var old = row.querySelector(".pv-ws-tagform");
    if (old) { old.querySelector("input").focus(); return; }
    var input = h("input", { type: "text", maxlength: "40", "aria-label": "A tag of your own", placeholder: "Your tag" });
    var err = h("span", { class: "pv-ws-small" });
    function cancel() { if (form.parentNode) form.parentNode.removeChild(form); back.focus(); }
    var form = h("form", { class: "pv-ws-tagform", onsubmit: function (e) {
      e.preventDefault();
      var name = input.value.trim();
      if (!name) { cancel(); return; }
      api("/api/keep/tag", { method: "POST", body: { kind: t.kind, ref: t.ref, add: name } }).then(function (r) {
        if (!r.ok) { err.textContent = " " + (r.data.error || "That tag could not be added."); return; }
        reload();
      });
    } }, input, h("button", { class: "pv-ws-btn is-s", type: "submit", text: "Add" }),
      h("button", { class: "pv-ws-btn is-s", type: "button", onclick: cancel }, "Cancel"), err);
    input.addEventListener("keydown", function (e) { if (e.key === "Escape" || e.key === "Esc") { e.preventDefault(); cancel(); } });
    row.insertBefore(form, end);
    input.focus();
  }

  // One box puts a thing into a project, or takes it out again.
  function projectBox(t, li, reload, back) {
    projects().then(function (list) {
      var box = li.querySelector(".pv-ws-projbox");
      if (box) { box.parentNode.removeChild(box); back.focus(); return; }
      box = h("div", { class: "pv-ws-projbox" });
      if (!list.length) {
        add(box, h("p", { class: "pv-ws-small", text: "No projects yet." }),
          h("p", null, h("a", { class: "pv-ws-btn is-s", href: PAGES.projects, text: "Start One" })));
      } else {
        var inside = {};
        (t.projects || []).forEach(function (p) { inside[p.id] = true; });
        var err = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
        list.forEach(function (p) {
          var mark = h("input", { type: "checkbox", id: "pj-" + p.id + "-" + Math.random().toString(36).slice(2, 7), checked: !!inside[p.id] });
          mark.addEventListener("change", function () {
            var how = mark.checked ? "POST" : "DELETE";
            api("/api/projects/" + encodeURIComponent(p.id) + "/things", { method: how, body: { kind: t.kind, ref: t.ref } })
              .then(function (r) {
                if (!r.ok) { mark.checked = !mark.checked; err.textContent = r.data.error || "That could not be changed."; return; }
                reload();
              });
          });
          add(box, h("label", { class: "pv-ws-opt", for: mark.id }, mark, h("span", { class: "pv-ws-opt-n", text: p.title })));
        });
        add(box, err);
      }
      add(box, h("p", { class: "pv-keep-row" },
        h("button", { class: "pv-ws-btn", type: "button", onclick: function () { box.parentNode.removeChild(box); back.focus(); } }, "Close")));
      box.addEventListener("keydown", function (e) {
        if ((e.key === "Escape" || e.key === "Esc") && box.parentNode) { e.preventDefault(); box.parentNode.removeChild(box); back.focus(); }
      });
      li.appendChild(box);
      var first = box.querySelector("input, a, button");
      if (first) first.focus();
    });
  }

  // Remove: at once when there is no note; with a question when there is one.
  function removeThing(t, wrap, reload, back) {
    function gone() {
      api("/api/keep", { method: "DELETE", body: { kind: t.kind, ref: t.ref } }).then(function (r) {
        if (r.ok && t.note) noteCount = Math.max(0, noteCount - 1);
        reload();
      });
    }
    if (!t.note) return gone();
    var keep = h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () {
      ask.parentNode.replaceChild(wrap, ask);
      back.focus();
    } }, "Keep");
    var ask = h("span", { class: "pv-ws-ask", role: "group", "aria-label": "Remove it and your note?" }, h("span", { text: "Remove it and your note?" }),
      h("button", { class: "pv-ws-btn is-s", type: "button", onclick: gone }, "Remove"), keep);
    wrap.parentNode.replaceChild(ask, wrap);
    keep.focus();
  }

  // The note, opened in place.
  function noteBox(t, li, reload) {
    var open = li.querySelector(".pv-ws-notebox");
    if (open) { open.parentNode.removeChild(open); return; }
    var area = h("textarea", { rows: "4", placeholder: "Your note" });
    area.value = t.note ? t.note.body : "";
    var id = "ws-note-" + Math.random().toString(36).slice(2, 9);
    area.id = id;
    var err = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
    var box = h("div", { class: "pv-ws-notebox" },
      h("label", { class: "pv-ws-label-s", for: id, text: "Your Note" }), area, err,
      h("p", { class: "pv-ws-notebox-row" },
        h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
          api("/api/keep/note", { method: "POST", body: { kind: t.kind, ref: t.ref, body: area.value } }).then(function (r) {
            if (!r.ok) { err.textContent = r.data.error || "That note could not be saved just now."; return; }
            var now = !!area.value.trim();
            if (now && !t.note) noteCount++;
            if (!now && t.note) noteCount = Math.max(0, noteCount - 1);
            reload();
          });
        } }, "Save Note"),
        h("button", { class: "pv-ws-btn", type: "button", onclick: function () { box.parentNode.removeChild(box); } }, "Cancel")));
    li.appendChild(box);
    area.focus();
  }

  // The abstract, with the passages the reader has marked. Selecting words in
  // it marks them; a click on a marked passage unmarks it.
  function abstractButton(t, li, reload) {
    var here = !!openAbstracts[t.ref];
    var btn = h("button", { class: "pv-ws-btn is-s", type: "button", "aria-expanded": here ? "true" : "false",
      text: here ? "Hide Abstract" : "Abstract", onclick: function () {
        var open = li.querySelector(".pv-ws-abstract");
        if (open) {
          open.parentNode.removeChild(open);
          var hint = li.querySelector(".pv-ws-abs-hint");
          if (hint) hint.parentNode.removeChild(hint);
          var ask = li.querySelector(".pv-ws-markask");
          if (ask) ask.parentNode.removeChild(ask);
          delete openAbstracts[t.ref];
          btn.textContent = "Abstract";
          btn.setAttribute("aria-expanded", "false");
          return;
        }
        openAbstracts[t.ref] = true;
        btn.textContent = "Hide Abstract";
        btn.setAttribute("aria-expanded", "true");
        li.appendChild(drawAbstract(t, reload));
        li.appendChild(h("p", { class: "pv-ws-abs-hint", text: "Select words in the abstract to mark them. Click a marked passage to unmark it." }));
      } });
    return btn;
  }

  function drawAbstract(t, reload) {
    var text = t.abstract || "";
    var box = h("p", { class: "pv-ws-abstract" });
    // Each marked passage is found by its place, or by its own words if the
    // Library's abstract has changed since.
    var ranges = [];
    var lost = [];
    (t.marks || []).forEach(function (m) {
      var at = text.slice(m.at, m.at + m.text.length) === m.text ? m.at : text.indexOf(m.text);
      if (at < 0) { lost.push(m); return; }
      ranges.push({ at: at, end: at + m.text.length, id: m.id, text: m.text });
    });
    ranges.sort(function (a, b) { return a.at - b.at; });
    var at = 0;
    var drawn = [];
    ranges.forEach(function (r) {
      if (r.at < at) return;
      if (r.at > at) add(box, text.slice(at, r.at));
      // "pv-ws-marked", not "pv-ws-mark": that name is the small round dot of a
      // kind since the tidy-up of 17 November 2026, and its size and shape made
      // a marked passage a dot nine pixels wide, with its words running down
      // the page one letter to a line (seen by the editor on 6 December 2026).
      // The passage is a <mark> that is pressed like a button, so that it runs
      // on with the words around it as a marker pen does: a button is a box
      // of its own and cannot break with the line. A click, Enter or the space
      // bar unmarks it; a click that ends a selection of words does not.
      var unmark = function () { api("/api/keep/mark", { method: "POST", body: { remove: r.id } }).then(reload); };
      add(box, h("mark", { class: "pv-ws-marked", role: "button", tabindex: "0", title: "Unmark this passage", text: r.text,
        onclick: function () {
          var sel = window.getSelection && window.getSelection();
          if (sel && !sel.isCollapsed) return;
          unmark();
        },
        onkeydown: function (e) {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); unmark(); }
        } }));
      drawn.push(r);
      at = r.end;
    });
    if (at < text.length) add(box, text.slice(at));
    if (lost.length) {
      add(box, h("span", { class: "pv-ws-lost" },
        h("span", { class: "pv-ws-label-s", text: "No longer in the abstract" }),
        lost.map(function (m) {
          return h("span", { class: "pv-ws-lost-one" }, h("em", { text: "“" + m.text + "”" }),
            h("button", { class: "pv-ws-btn is-s", type: "button",
              onclick: function () { api("/api/keep/mark", { method: "POST", body: { remove: m.id } }).then(reload); } }, "Unmark"));
        })));
    }
    // Marking: where the selection begins and ends inside the abstract's text.
    box.addEventListener("mouseup", offer);
    box.addEventListener("keyup", offer);
    function offer() {
      var sel = window.getSelection && window.getSelection();
      if (!sel || sel.isCollapsed || !sel.anchorNode || !box.contains(sel.anchorNode) || !box.contains(sel.focusNode)) return;
      var a = offsetIn(box, sel.anchorNode, sel.anchorOffset);
      var b = offsetIn(box, sel.focusNode, sel.focusOffset);
      var from = Math.min(a, b), to = Math.max(a, b);
      // What is marked already is not marked again: a selection that begins
      // inside a marked passage begins after it, and one that ends inside a
      // marked passage ends before it.
      drawn.forEach(function (r) {
        if (from >= r.at && from < r.end) from = r.end;
        if (to > r.at && to <= r.end) to = r.at;
      });
      if (to <= from) return;
      var words = text.slice(from, to);
      if (!words.trim()) return;
      // A passage keeps no space at either end, so that it reads as a quote.
      from += words.length - words.replace(/^\s+/, "").length;
      to -= words.length - words.replace(/\s+$/, "").length;
      words = text.slice(from, to);
      if (to - from < 2) return;
      var home = box.parentNode;
      if (!home) return;
      var ask = home.querySelector(".pv-ws-markask");
      if (ask) ask.parentNode.removeChild(ask);
      ask = h("p", { class: "pv-ws-markask" },
        h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
          api("/api/keep/mark", { method: "POST", body: { kind: t.kind, ref: t.ref, at: from, text: words.slice(0, 1000) } }).then(function (r) {
            if (!r.ok) { ask.textContent = r.data.error || "That passage could not be marked just now."; return; }
            reload();
          });
        } }, "Mark This Passage"),
        h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { ask.parentNode.removeChild(ask); } }, "Cancel"));
      box.parentNode.insertBefore(ask, box.nextSibling);
    }
    return box;
  }

  // Where a place in the page's text stands in the plain text of the box.
  function offsetIn(root, node, offset) {
    var n = 0, done = false;
    (function walk(el) {
      for (var i = 0; i < el.childNodes.length && !done; i++) {
        var c = el.childNodes[i];
        if (c === node) {
          n += c.nodeType === 3 ? offset : textLength(c, offset);
          done = true;
          return;
        }
        if (c.nodeType === 3) n += c.nodeValue.length;
        else {
          if (c.contains && c.contains(node)) { walk(c); return; }
          n += c.textContent.length;
        }
      }
    })(root);
    return n;
  }
  function textLength(el, childIndex) {
    var n = 0;
    for (var i = 0; i < childIndex && i < el.childNodes.length; i++) n += el.childNodes[i].textContent.length;
    return n;
  }

  function copyText(text, button, idle, done) {
    function say(msg) {
      button.textContent = msg;
      window.setTimeout(function () { button.textContent = idle; }, 2000);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { say(done); }, function () { say("Could not copy"); });
      return;
    }
    try {
      var area = h("textarea", { readonly: true, style: "position:fixed;opacity:0" });
      area.value = text;
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(area);
      say(ok ? done : "Could not copy");
    } catch (e) { say("Could not copy"); }
  }

  // ------------------------------------------------------------ The Notes

  function notes(me) {
    var state = { q: "", on: {}, order: "new", from: 0, project: params.get("project") || "" };
    var counts = {};
    var ui = frame({
      placeholder: "Words in your notes and in what they are on",
      searchLabel: "Search your notes",
      filterLabel: "Filters",
      orders: [["new", "Newest first"], ["old", "Oldest first"], ["kind", "By what they are on"]],
      order: state.order,
      onSearch: function (q) { state.q = q; state.from = 0; load(); },
      onOrder: function (o) { state.order = o; state.from = 0; load(); }
    });
    // The notes belong to the shelf: its tab is lit, and the row of its kinds
    // leads back to it, with Notes as the kind shown here (Part C).
    var kindsNav = h("nav", { class: "pv-ws-kinds", "aria-label": "Kind" });
    noteCount = me.notes || 0;
    show(head(me, "shelf", { title: "Notes", line: "Every note you wrote, beside what it is on", icon: "notes" }), kindsNav, ui.bar, ui.body);
    projects().then(function () { if (myProjects.length) load(); });
    load();
    drawKinds({});
    // The counts of the kinds, as the shelf shows them. The list of charts is
    // asked for because it is the shortest; only its counts are used.
    api("/api/keep?kind=chart&order=new&from=0" + (state.project ? "&project=" + encodeURIComponent(state.project) : "")).then(function (r) {
      if (r.ok) drawKinds(r.data.counts || {});
    });

    function drawKinds(kept) {
      clear(kindsNav);
      var row = h("div", { class: "pv-ws-kinds-row" });
      KINDS.forEach(function (k) {
        var n = kept[k[0]] === undefined ? "" : String(kept[k[0]]);
        add(row, h("a", { class: "pv-ws-kind", href: PAGES.shelf + "?kind=" + k[0] + (state.project ? "&project=" + encodeURIComponent(state.project) : "") },
          mark(k[0]), k[1], n ? h("span", { class: "pv-ws-kind-n", text: n }) : null));
      });
      add(row, notesKind(true, state.project));
      add(kindsNav, row);
    }

    function on() { return Object.keys(state.on).filter(function (k) { return state.on[k]; }); }

    function load() {
      var q = "/api/notes?order=" + state.order + "&from=" + state.from;
      if (state.q) q += "&q=" + encodeURIComponent(state.q);
      if (on().length) q += "&on=" + on().join(",");
      if (state.project) q += "&project=" + encodeURIComponent(state.project);
      return Promise.all([api(q), site()]).then(function (both) {
        var r = both[0], data = both[1];
        if (r.status === 401 || r.status === 403) { location.href = PAGES.home; return; }
        if (!r.ok) { clear(ui.list); add(ui.list, message(r.data.error || "Your notes could not be loaded just now. Please try again.", "error")); return; }
        counts = r.data.counts || {};
        if (!state.q && !on().length && !state.project) noteCount = r.data.total || 0;
        drawSide();
        clear(ui.head);
        // As many as the list holds: all that the search and the Project leave,
        // or those of the kinds ticked
        var n = on().length ? on().reduce(function (s, k) { return s + (counts[k] || 0); }, 0) : r.data.total || 0;
        add(ui.head, h("p", { class: "pv-ws-count-line", text: plural(n, "note", "notes") }));
        drawList(r.data, data);
      });
    }

    function drawSide() {
      clear(ui.side);
      if (myProjects.length) {
        var pick = h("select", { class: "pv-ws-pick-s", id: "ws-nproject" });
        add(pick, h("option", { value: "", text: "Everything" }));
        myProjects.forEach(function (p) {
          add(pick, h("option", { value: p.id, text: p.title, selected: state.project === p.id }));
        });
        pick.addEventListener("change", function () { state.project = pick.value; state.from = 0; load(); });
        add(ui.side, h("div", { class: "pv-ws-group" },
          h("h2", { class: "pv-ws-group-h" }, h("label", { for: "ws-nproject", text: "Project" })), pick));
      }
      var group = h("div", { class: "pv-ws-group" }, h("h2", { class: "pv-ws-group-h", text: "Notes On" }));
      KINDS.forEach(function (k) {
        // A kind with no note under the other filters is switched off
        var off = !counts[k[0]] && !state.on[k[0]];
        var box = h("input", { type: "checkbox", id: "on-" + k[0], checked: !!state.on[k[0]], disabled: off });
        box.addEventListener("change", function () { state.on[k[0]] = box.checked; state.from = 0; load(); });
        add(group, h("label", { class: "pv-ws-opt" + (off ? " is-empty" : ""), for: "on-" + k[0] }, box,
          h("span", { class: "pv-ws-opt-n", text: k[1] }), h("span", { class: "pv-ws-opt-c", text: String(counts[k[0]] || 0) })));
      });
      add(ui.side, group);
    }

    function drawList(d, data) {
      clear(ui.list);
      var list = d.notes || [];
      if (!list.length) {
        if (state.q || on().length || state.project) {
          add(ui.list, h("div", { class: "pv-ws-blank" }, h("p", { class: "pv-ws-blank-t", text: "No note under those words." }),
            h("p", null, h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
              state.q = ""; state.on = {}; state.project = ""; ui.search.value = ""; state.from = 0; load();
            } }, "Show Every Note Again"))));
          return;
        }
        add(ui.list, h("div", { class: "pv-ws-blank" },
          h("p", { class: "pv-ws-blank-t", text: "No notes yet." }),
          h("p", { text: "Press Note on anything you read on the site. The note stays with it, and all your notes gather here." })));
        return;
      }
      var ul = h("ul", { class: "pv-ws-notes" });
      list.forEach(function (n) { add(ul, noteRow(n, data, load)); });
      add(ui.list, ul);
      if (d.more) add(ui.list, h("button", { class: "pv-ws-btn pv-ws-showmore", type: "button", onclick: function () { state.from += 25; load(); } }, "Show More"));
      if (state.from) add(ui.list, h("p", null, h("button", { class: "pv-ws-btn", type: "button", onclick: function () { state.from = 0; load(); } }, "Back to the First")));
    }
  }

  // What a note is on, in one line. A work's reference already holds its
  // authors and year, so its short name is not added after it; for the other
  // kinds the short line follows, with one full stop between (the full check
  // of 7 December 2026: no more "…0135-1.. Chryssogelos 2010").
  function noteWhere(n) {
    var t = String(n.title || n.ref || "");
    if (n.kind === "work" || !n.extra) return t;
    return /[.!?]$/.test(t) ? t + " " + n.extra : t + ". " + n.extra;
  }

  function noteRow(n, data, reload) {
    var li = h("li", { class: "pv-ws-note-item" });
    add(li, h("p", { class: "pv-ws-kind-label" }, mark(n.kind), "On " + (n.kind === "actor" ? "an " : "a ") + kindLabel(n.kind)));
    var where = noteWhere(n);
    add(li, h("p", { class: "pv-ws-note-src" }, n.url
      ? h("a", { href: n.url, text: where })
      : h("span", { text: where })));
    var words = h("p", { class: "pv-ws-note-words", text: n.body });
    add(li, words);
    var meta = h("p", { class: "pv-ws-note-meta" }, h("span", { text: when(n.note_changed) }));
    add(meta, h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { edit(); } }, "Edit"));
    add(meta, h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function (e) { toNotebook(e.currentTarget); } }, "Send to Notebook"));
    add(meta, h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { askDelete(meta); } }, "Delete"));
    add(li, meta);
    return li;

    function edit() {
      if (li.querySelector(".pv-ws-notebox")) return;
      var area = h("textarea", { rows: "4" });
      area.value = n.body;
      var id = "ws-note-e-" + Math.random().toString(36).slice(2, 9);
      area.id = id;
      var err = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
      var box = h("div", { class: "pv-ws-notebox" },
        h("label", { class: "pv-ws-label-s", for: id, text: "Your Note" }), area, err,
        h("p", { class: "pv-ws-notebox-row" },
          h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
            api("/api/keep/note", { method: "POST", body: { kind: n.kind, ref: n.ref, body: area.value } }).then(function (r) {
              if (!r.ok) { err.textContent = r.data.error || "That note could not be saved just now."; return; }
              reload();
            });
          } }, "Save Note"),
          h("button", { class: "pv-ws-btn", type: "button", onclick: function () { box.parentNode.removeChild(box); } }, "Cancel")));
      li.appendChild(box);
      area.focus();
    }

    // A longer thought leaves the note and becomes a page of the Notebook. The
    // note itself stays where it is, with its thing.
    function toNotebook(button) {
      var label = button.textContent;
      button.disabled = true;
      button.textContent = "Sending…";
      var where = noteWhere(n);
      var page = {
        ops: [
          { insert: n.body },
          { insert: "\n", attributes: { blockquote: true } },
          { insert: "My note on " + where },
          { insert: "\n" }
        ]
      };
      api("/api/pages", {
        method: "POST",
        body: {
          // A work's page is named by its short name, "Note on Brighi and
          // Giusti 2023", not by the whole reference.
          title: "Note on " + (n.kind === "work" && n.extra ? n.extra : cut(n.title || n.ref, 120)),
          body: JSON.stringify(page),
          words: n.body + "\nMy note on " + where
        }
      }).then(function (r) {
        button.disabled = false;
        if (!r.ok) { button.textContent = r.data.error || "Could not be sent"; return; }
        button.textContent = label;
        var row = button.parentNode;
        if (!row.querySelector(".pv-ws-sent")) {
          add(row, h("span", { class: "pv-ws-sent" },
            h("a", { href: PAGES.notebook + "?page=" + encodeURIComponent(r.data.page.id), text: "Open the new page" })));
        }
      });
    }

    function askDelete(row) {
      var ask = h("span", { class: "pv-ws-ask" }, h("span", { text: "Delete this note? The thing stays on your shelf." }),
        h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () {
          api("/api/keep/note", { method: "POST", body: { kind: n.kind, ref: n.ref, body: "" } }).then(reload);
        } }, "Delete"),
        h("button", { class: "pv-ws-btn is-s", type: "button", onclick: function () { row.removeChild(ask); } }, "Keep"));
      row.appendChild(ask);
    }
  }

  // ------------------------------------------------------------ Home

  // What a reader sees first in the Workspace answers one question: what is
  // new for what I follow (master plan, section 18, stage 2, batch 5, Part B).
  // To follow is to save: the actors and the countries on the shelf, which
  // holds the cases of the reader's projects too. What is new is read from the
  // files the site already publishes, so it says nothing the Monitor or the
  // Library does not: the Monitor's items about them in the issues since the
  // reader's last visit, and the works added to the Library on a followed
  // country since that visit. The server keeps the day of that visit.
  var monitorRawJob = null;
  function monitorRaw() {
    if (!monitorRawJob) {
      monitorRawJob = fetch(BASE + "../data/monitor.json", { cache: "no-cache" })
        .then(function (r) { return r.ok ? r.json() : null; }, function () { return null; });
    }
    return monitorRawJob;
  }
  function issueOrder(a, b) {
    var x = String(a).split("-").map(Number), y = String(b).split("-").map(Number);
    return (x[0] - y[0]) || (x[1] - y[1]);
  }
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function itemDay(it) {
    var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(it.date || "");
    if (!m) return "";
    return (m[3] ? Number(m[3]) + " " : "") + MONTHS[Number(m[2]) - 1] + " " + m[1];
  }
  function itemHeading(it) { return it.k === "entry" && it.s ? it.title + ". " + it.s : it.title; }

  // The first page holds three things and nothing else (the tidy-up of 17
  // November 2026, Part A): the welcome line of a new account, Continue (the
  // draft, the project and the Notebook page last changed) and What Is New.
  // The feedback card stands here when it is due, as before (batch 5, Part A).
  // The email switch and the newsletter are on the account page.
  function home(me) {
    // A new account's first arrival, straight after "Finish": one line on
    // where to start, then the address is tidied so that a reload does not
    // show it again (the wrap-up before the opening, Part A).
    var welcome = null;
    if (params.get("welcome")) {
      if (!me.guest) welcome = h("div", { class: "pv-ws-note pv-ws-welcome", role: "status" },
        "Your account is ready. Start in the ", h("a", { href: BASE + "../library/index.html" }, "Library"),
        ", where Save keeps a work here, or read ", h("a", { href: PAGES.guide }, "How to Use Your Workspace"),
        ". You can connect ORCID on your ", h("a", { href: PAGES.account }, "account page"),
        ", so that next time ORCID is enough.");
      try { history.replaceState(null, "", PAGES.home); } catch (e) { /* the line still shows */ }
    }
    var cont = h("div", { class: "pv-ws-home-cont", "aria-live": "polite" }, h("p", { class: "pv-ws-small", text: "Loading\u2026" }));
    var news = h("div", { class: "pv-ws-home-new", "aria-live": "polite" }, h("p", { class: "pv-ws-small", text: "Looking for what is new\u2026" }));
    var parts = h("div", { class: "pv-ws-home" },
      h("section", { class: "pv-ws-home-part", "aria-labelledby": "ws-cont-h" },
        h("h2", { id: "ws-cont-h", class: "pv-ws-sec-h", text: "Continue" }), cont),
      h("section", { class: "pv-ws-home-part", "aria-labelledby": "ws-home-h" },
        h("h2", { id: "ws-home-h", class: "pv-ws-sec-h", text: "What Is New" }), news));
    // Home asks what the reader wants to do (the easy Workspace round, Part
    // D): four large cards, each in the colour of its room, then the reader's
    // projects, then Continue and What Is New as before.
    var start = h("section", { class: "pv-ws-todo", "aria-labelledby": "ws-do-h" },
      h("h2", { id: "ws-do-h", class: "pv-ws-sec-h", text: "What Do You Want to Do?" }),
      h("div", { class: "pv-ws-cards" }, START.map(function (c) {
        return h("div", { class: "pv-ws-card-do is-" + c[0] },
          h("span", { class: "pv-ws-card-i" }, icon(c[0])),
          h("h3", { class: "pv-ws-card-t", text: c[1] }),
          h("p", { class: "pv-ws-card-w", text: c[2] }),
          h("p", { class: "pv-ws-card-b" }, h("a", { class: "pv-ws-btn is-main", href: c[4], text: c[3] })));
      })));
    var mine = h("div", { class: "pv-ws-pcards", "aria-live": "polite" }, h("p", { class: "pv-ws-small", text: "Loading\u2026" }));
    var yours = h("section", { class: "pv-ws-yours", "aria-labelledby": "ws-yours-h" },
      h("h2", { id: "ws-yours-h", class: "pv-ws-sec-h" }, icon("projects", "pv-ws-sec-i"), "Your Projects"), mine);
    show(head(me, "home"), welcome, start, yours, parts, cardDue(me) ? feedbackCard(me) : null);
    // The project last changed is the first of the list, which the server
    // orders by its last change.
    var projectList = api("/api/projects").then(function (r) {
      var list = r.ok && r.data.projects ? r.data.projects : null;
      drawProjectCards(mine, list);
      return list || [];
    });
    var lastProject = projectList.then(function (list) { return list.length ? list[0] : null; });
    monitorRaw().then(function (mon) {
      return api("/api/home", { method: "POST", body: { issue: mon && mon.folder ? mon.folder : "" } }).then(function (r) {
        if (!r.ok) {
          clear(news); add(news, h("p", { class: "pv-ws-small", text: "What is new could not be loaded just now." }));
          clear(cont); add(cont, h("p", { class: "pv-ws-small", text: "This could not be loaded just now." }));
          return;
        }
        drawNews(news, r.data, mon);
        return lastProject.then(function (p) { drawContinue(cont, r.data, p); });
      });
    });
  }

  // The four cards of Home: the room, a few words, and one button into it.
  var START = [
    ["shelf", "Save and Read", "Keep what you read on the site, and find it all here.", "Open the Shelf", PAGES.shelf],
    ["notebook", "Take Notes", "Write pages for yourself, and cite what you saved with @.", "Open the Notebook", PAGES.notebook],
    ["write", "Write", "Draft a text whose reference list builds itself.", "Start Writing", PAGES.write],
    ["tools", "Use a Tool", "Choose cases, build a chronology or make a bibliography.", "Open the Tools", PAGES.tools]
  ];

  // The reader's projects as cards, the three last changed, and a card that
  // starts a new one. More than three: a link to all of them.
  var HOME_PROJECTS = 3;
  function drawProjectCards(box, list) {
    clear(box);
    if (!list) {
      add(box, h("p", { class: "pv-ws-small", text: "Your projects could not be loaded just now." }));
      return;
    }
    var row = h("ul", { class: "pv-ws-pcard-row" });
    list.slice(0, HOME_PROJECTS).forEach(function (p) {
      var c = p.counts || {};
      var counts = [
        plural(c.cases || 0, "case", "cases"),
        plural(c.works || 0, "work", "works"),
        c.draft ? "a draft" : null
      ].filter(Boolean).join(" · ");
      add(row, h("li", null, h("a", { class: "pv-ws-pcard" + (projectMark(p.colour) ? " has-colour is-" + p.colour : ""),
        href: PAGES.projects + "?p=" + encodeURIComponent(p.id) },
        h("span", { class: "pv-ws-pcard-t", text: p.title }),
        p.question ? h("span", { class: "pv-ws-pcard-q", text: cut(p.question, 90) }) : null,
        h("span", { class: "pv-ws-pcard-n", text: counts + " · Edited " + DATE.format(new Date(p.updated_at)) }))));
    });
    add(row, h("li", null, h("a", { class: "pv-ws-pcard is-new", href: PAGES.projects + "?new=1" },
      icon("plus", "pv-ws-pcard-plus"), h("span", { class: "pv-ws-pcard-t", text: "Start a Project" }))));
    add(box, row);
    if (list.length > HOME_PROJECTS) {
      add(box, h("p", { class: "pv-ws-small pv-ws-pcard-all" },
        h("a", { href: PAGES.projects, text: "All " + list.length + " projects" })));
    }
  }

  // Up to three lines, each a link: the draft, the project and the Notebook
  // page last changed.
  function drawContinue(box, d, project) {
    clear(box);
    var rows = [];
    if (d.lastDraft) rows.push(["Draft", d.lastDraft.title || "Untitled", PAGES.write + "?draft=" + encodeURIComponent(d.lastDraft.id), d.lastDraft.updated_at]);
    if (project) rows.push(["Project", project.title, PAGES.projects + "?p=" + encodeURIComponent(project.id), project.updated_at]);
    if (d.lastPage) rows.push(["Notebook", d.lastPage.title || "Untitled", PAGES.notebook + "?page=" + encodeURIComponent(d.lastPage.id), d.lastPage.updated_at]);
    if (!rows.length) {
      // Start a Project stands one row above, on its card (Part D), so the
      // empty Continue keeps its drawing and its line without a second one.
      add(box, emptyState("cont", "Nothing started yet.", null));
      return;
    }
    add(box, h("ul", { class: "pv-ws-cont" }, rows.map(function (r) {
      return h("li", null,
        h("span", { class: "pv-ws-label-s pv-ws-cont-k", text: r[0] }),
        h("a", { class: "pv-ws-cont-t", href: r[2], text: r[1] }),
        h("span", { class: "pv-ws-small pv-ws-cont-d", text: DATE.format(new Date(r[3])) }));
    })));
  }

  function drawNews(news, d, mon) {
    var follows = d.follows || [];
    var name = {};
    follows.forEach(function (f) { name[f.kind + ":" + f.ref] = f.title || f.ref; });
    if (!follows.length) {
      clear(news);
      add(news, emptyState("item", "Save an actor or a country to follow it here.",
        h("a", { class: "pv-ws-btn", href: BASE + "../actors/index.html", text: "Actors in Monitor" })));
      return;
    }
    var since = d.since && d.since.at ? d.since : null;
    var after = since && since.issue ? since.issue : null;
    var items = [];
    if (mon && mon.items) {
      items = mon.items.filter(function (it) {
        var fresh = after ? issueOrder(it.folder, after) > 0 : it.folder === mon.folder;
        return fresh && ((it.actors || []).some(function (a) { return name["actor:" + a]; }) ||
          (it.iso || []).some(function (c) { return name["country:" + c]; }));
      }).sort(function (a, b) { return issueOrder(a.folder, b.folder) || a.n - b.n; });
    }
    var when = since ? "since your last visit, on " + DATE_LONG.format(new Date(since.at)) : null;
    var places = mon && mon.places ? mon.places : {};
    var countries = follows.filter(function (f) { return f.kind === "country" && places[f.ref] && places[f.ref][6]; });
    var works = countries.length ? libraryAdded(since ? since.at : d.joined, countries.map(function (f) { return places[f.ref][6]; })) : Promise.resolve(null);
    works.then(function (counts) {
      clear(news);
      var lines = [];
      if (items.length) {
        lines.push(h("p", { text: plural(items.length, "Monitor item", "Monitor items") + " on what you follow, "
          + (when || "in the newest issue, PopuliVerse Monitor " + mon.issue) + "." }));
        lines.push(h("ul", { class: "pv-ws-home-items" }, items.map(function (it) {
          var about = (it.actors || []).map(function (a) { return name["actor:" + a]; })
            .concat((it.iso || []).map(function (c) { return name["country:" + c]; })).filter(Boolean);
          return h("li", null, mark("item"),
            h("a", { href: BASE + "../monitor/" + it.folder + "/#item-" + it.n, text: itemHeading(it) }),
            h("span", { class: "pv-ws-home-ref", text: "PopuliVerse Monitor " + it.issue + ", item " + it.n
              + (itemDay(it) ? " \u00b7 " + itemDay(it) : "") + (about.length ? " \u00b7 " + about.filter(function (x, i) { return about.indexOf(x) === i; }).join(", ") : "") }));
        })));
      }
      var added = (countries || []).filter(function (f) { return counts && counts[places[f.ref][6]]; });
      added.forEach(function (f) {
        var tag = places[f.ref][6], n = counts[tag];
        lines.push(h("p", { class: "pv-ws-home-works" }, mark("work"),
          h("a", { href: BASE + "../library/index.html?country=" + encodeURIComponent(tag) + "&sort=added",
            text: plural(n, "work", "works") + " on " + (f.title || places[f.ref][0]) }),
          " added to the Library " + (when || "since you joined") + "."));
      });
      if (!mon) lines.unshift(h("p", { class: "pv-ws-small", text: "The Monitor's list could not be read just now. Please reload the page in a moment." }));
      else if (!lines.length) {
        lines.push(h("p", { text: since ? "Nothing new on what you follow since your last visit."
          : "Nothing on what you follow in the newest issue of the Monitor." }));
      }
      add(news, lines);
    });
  }

  // How many works the Library added on each country since a day, read from
  // the day each work was added, which the Library's own list carries. The
  // list is fetched only for a reader who follows a country.
  function libraryAdded(from, tags) {
    return fetch(BASE + "../library/library-list.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (lib) {
      var out = {};
      if (!lib || !lib.entries) return null;
      var want = {};
      tags.forEach(function (t) { want["country:" + t] = t; });
      var since = from ? new Date(from).getTime() : 0;
      lib.entries.forEach(function (e) {
        if (!e.added || !(new Date(e.added).getTime() > since)) return;
        (e.country || []).forEach(function (c) { if (want[c]) out[want[c]] = (out[want[c]] || 0) + 1; });
      });
      return out;
    }, function () { return null; });
  }

  // The switch of the email of what is new (batch 5, Part D), on the account
  // page. The reader's own switch, off until the reader turns it on. A guest has no
  // address, so a guest has no switch.
  var switches = 0;
  function emailSwitch(me) {
    if (me.guest) return null;
    var id = "ws-email-new-" + (++switches);
    var box = h("input", { type: "checkbox", id: id, checked: !!me.emailOn });
    var said = h("p", { class: "pv-ws-saved", "aria-live": "polite" });
    box.addEventListener("change", function () {
      box.disabled = true;
      api("/api/me/email", { method: "PATCH", body: { on: box.checked } }).then(function (r) {
        box.disabled = false;
        if (!r.ok) {
          box.checked = !box.checked;
          said.textContent = r.data.error || "That did not work. Please try again.";
          return;
        }
        me.emailOn = box.checked;
        said.textContent = box.checked ? "Saved. Every email has a link that stops it." : "Saved. No more emails of what is new.";
      });
    });
    return h("div", { class: "pv-ws-email-switch" },
      h("p", { class: "pv-ws-check" }, box, h("label", { for: id, text: "Email me when a new Monitor issue has something on what I follow" })),
      me.emailLive ? null : h("p", { class: "pv-ws-small", text: "These emails have not started yet. Your choice is kept for when they do." }),
      said);
  }

  // One line on what the newsletter is, so that it is never taken for the
  // email of what is new, and one button that hands the account's address to
  // the list, as the box at registration does. A guest has no address here,
  // so a guest gets the Newsletter page.
  var NEWSLETTER_LINE = "The newsletter is one email a month about the new Monitor issue, and about a new Commentary issue when one comes out.";
  function newsletterButton(me) {
    if (me.guest) {
      return [h("p", null, NEWSLETTER_LINE + " ", h("a", { href: "../newsletter/index.html" }, "Sign up on the Newsletter page"), ".")];
    }
    var said = h("p", { class: "pv-ws-saved", "aria-live": "polite" });
    var btn = h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
      btn.disabled = true;
      api("/api/me/newsletter", { method: "POST", body: {} }).then(function (r) {
        if (r.ok) {
          me.newsletter = true;
          clear(row);
          add(row, h("p", { role: "status", tabindex: "-1", text: "Done. Your address " + me.email + " is on the newsletter list." }));
          row.firstChild.focus();
          return;
        }
        btn.disabled = false;
        said.textContent = r.data.error || "That did not work. Please try again.";
      });
    } }, "Sign Up to the Newsletter");
    var row = h("div", null, h("p", { text: NEWSLETTER_LINE }), h("p", null, btn), said);
    return [row];
  }

  // ------------------------------------------------------------ The feedback card

  // Four short questions, once a reader has opened the Workspace on five
  // different days, a guest too (master plan, section 18, stage 2, batch 5,
  // Part A). A quiet card on the first page, never a pop-up. "Not Now" is kept
  // by the server, so it holds on every device. The answer goes to the editor
  // in one email, and can be changed later from the account page. The lists
  // are the server's own (server/src/lists.js); it accepts nothing else.
  var CARD_DAYS = 5;
  var USES = ["The Library", "The Monitor", "The Commentary", "The Data Pages", "The Workspace"];
  var HELP = ["Write for the Commentary", "Tell a Colleague or a Student", "Cite It in My Work", "Use It in My Teaching",
    "Suggest Works the Library Lacks", "Try New Tools Before They Open", "Not Now"];
  var HELP_NOT_NOW = "Not Now";
  // The server keeps these two answers in the words above; the screen says them so.
  var SAID_AS = { "The Commentary": "Commentary", "Write for the Commentary": "Write for Commentary" };

  function cardDue(me) {
    return (me.guest || me.finished) && (me.daysUsed || 0) >= CARD_DAYS && !me.feedbackAt && !me.cardLater;
  }

  function feedbackCard(me) {
    var box = h("section", { class: "pv-ws-card", "aria-labelledby": "ws-card-h" });
    var title = function () { return h("h2", { id: "ws-card-h", class: "pv-ws-card-h", text: "How Is It Going?" }); };
    function notNow() {
      api("/api/feedback/later", { method: "POST", body: {} });
      if (box.parentNode) box.parentNode.removeChild(box);
    }
    function shut() {
      clear(box);
      var open = h("button", { class: "pv-ws-btn is-main", type: "button", onclick: function () {
        clear(box);
        add(box, title(), feedbackForm(me, null, function () {
          clear(box);
          var thanks = h("p", { class: "pv-ws-card-done", role: "status", tabindex: "-1", text: "Thank you. Your answer has reached the editor." });
          add(box, thanks);
          thanks.focus();
        }, shut, "Cancel"));
        var first = box.querySelector("input");
        if (first) first.focus();
      } }, "Answer Four Questions");
      add(box, title(),
        h("p", { text: "You have now used the Workspace on five different days. Would you tell us how it is going? There are four short questions." }),
        h("p", { class: "pv-ws-card-row" }, open, h("button", { class: "pv-ws-btn", type: "button", onclick: notNow }, "Not Now")));
    }
    shut();
    return box;
  }

  // The four questions. `prior` is the reader's answer when it is changed.
  function feedbackForm(me, prior, done, cancel, cancelLabel) {
    prior = prior || {};
    var errs = {};
    function errLine(id) {
      errs[id] = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
      return errs[id];
    }
    function question(legend, hint, control, id) {
      return h("fieldset", { class: "pv-ws-fb-q" }, h("legend", { class: "pv-wc-label", text: legend }),
        hint ? h("p", { class: "pv-ws-hint", text: hint }) : null, control, errLine(id));
    }
    var radios = [];
    var scale = h("div", { class: "pv-ws-scale" });
    for (var i = 1; i <= 5; i++) {
      var r = h("input", { type: "radio", name: "ws-fb-score", id: "ws-fb-score-" + i, value: String(i), checked: prior.score === i });
      radios.push(r);
      add(scale, h("span", { class: "pv-ws-scale-one" }, r, h("label", { for: "ws-fb-score-" + i, text: String(i) })));
    }
    radios.forEach(function (r) { r.addEventListener("change", function () { errs.score.textContent = ""; }); });
    function boxes(id, list, have) {
      var wrap = h("div", { class: "pv-ws-fb-boxes" });
      var inputs = list.map(function (v, n) {
        var c = h("input", { type: "checkbox", id: "ws-fb-" + id + "-" + n, value: v, checked: (have || []).indexOf(v) >= 0 });
        add(wrap, h("p", { class: "pv-ws-check" }, c, h("label", { for: "ws-fb-" + id + "-" + n, text: SAID_AS[v] || v })));
        return c;
      });
      return { el: wrap, inputs: inputs };
    }
    function ticked(group) {
      return group.inputs.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
    }
    var uses = boxes("uses", USES, prior.uses);
    var help = boxes("help", HELP, prior.help);
    // "Not Now" goes on its own, as the server asks.
    help.inputs.forEach(function (c) {
      c.addEventListener("change", function () {
        if (!c.checked) return;
        help.inputs.forEach(function (o) {
          if (o !== c && (c.value === HELP_NOT_NOW || o.value === HELP_NOT_NOW)) o.checked = false;
        });
      });
    });
    var missing = h("textarea", { id: "ws-fb-missing", rows: "4", maxlength: "2000" });
    missing.value = prior.missing || "";
    var formErr = h("p", { class: "pv-ws-field-error", "aria-live": "polite" });
    var send = h("button", { class: "pv-ws-btn is-main", type: "submit" }, "Send");
    var form = h("form", { class: "pv-ws-form pv-ws-fb", novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      Object.keys(errs).forEach(function (k) { errs[k].textContent = ""; });
      formErr.textContent = "";
      var picked = radios.filter(function (r) { return r.checked; })[0];
      if (!picked) {
        errs.score.textContent = "Please pick a number from 1 to 5.";
        radios[0].focus();
        return;
      }
      send.disabled = true;
      api("/api/feedback", { method: "POST", body: {
        score: Number(picked.value), uses: ticked(uses), missing: missing.value, help: ticked(help)
      } }).then(function (r) {
        send.disabled = false;
        if (r.ok) return done(r.data);
        var f = r.data.fields || {};
        Object.keys(f).forEach(function (k) { (errs[k] || formErr).textContent = f[k]; });
        if (!Object.keys(f).length) formErr.textContent = r.data.error || "That did not work. Please try again.";
        var first = { score: radios[0], uses: uses.inputs[0], missing: missing, help: help.inputs[0] }[Object.keys(f)[0]];
        if (first) first.focus();
      });
    } },
      question("How useful is PopuliVerse for your work?", "1 is not useful at all, 5 is very useful.", scale, "score"),
      question("What do you use it for?", "Tick any that apply.", uses.el, "uses"),
      h("div", { class: "pv-ws-field" }, h("label", { for: "ws-fb-missing", class: "pv-wc-label", text: "What is missing or awkward?" }), missing, errLine("missing")),
      question("Would you like to help PopuliVerse grow?", "Tick any that apply.", help.el, "help"),
      h("p", { class: "pv-ws-small", text: me.guest
        ? "As a guest you give no name, so your answer is counted without one. If you sign up later, your answer goes with your account."
        : "If you tick a way to help, the editor may write to you about it." }),
      formErr,
      h("p", { class: "pv-ws-card-row" }, send,
        cancel ? h("button", { class: "pv-ws-btn", type: "button", onclick: cancel }, cancelLabel || "Cancel") : null));
    return form;
  }

  // On the account page the card can be opened again at any time, to answer
  // or to change the answer.
  function feedbackSection(me) {
    var body = h("div");
    function draw(answer, thanked) {
      clear(body);
      add(body,
        h("p", { text: answer
          ? "You answered on " + DATE_LONG.format(new Date(answer.changed)) + ". You can change your answer once a day."
          : "Four short questions on how PopuliVerse works for you. The answer goes to the editor." }),
        thanked ? h("p", { class: "pv-ws-saved", role: "status", text: "Thank you. Your answer has reached the editor." }) : null,
        h("button", { class: "pv-ws-btn", type: "button", onclick: function () {
          clear(body);
          add(body, feedbackForm(me, answer, function () { load(true); }, function () { draw(answer); }, "Cancel"));
          var first = body.querySelector("input");
          if (first) first.focus();
        } }, answer ? "Change Your Answer" : "Answer Four Questions"));
    }
    function load(thanked) {
      api("/api/feedback").then(function (r) { draw(r.ok ? r.data.answer : null, thanked); });
    }
    load(false);
    return section("Your Feedback", body);
  }

  // Shared with desk.js and with write.js (Write, Projects and Tools).
  window.PVW = {
    api: api, h: h, add: add, clear: clear, show: show, message: message, debounce: debounce,
    countryName: countryName, DATE_LONG: DATE_LONG, head: head, when: when, plural: plural, cut: cut,
    site: site, frame: frame, KINDS: KINDS, crossLinks: crossLinks, params: params,
    PAGES: PAGES, BASE: BASE, projects: projects, copyText: copyText, mark: mark, emptyState: emptyState, JOIN_MARK: JOIN_MARK,
    projectMark: projectMark, PROJECT_COLOURS: PROJECT_COLOURS, icon: icon
  };
})();
