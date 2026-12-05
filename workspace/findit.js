/* Find It at My Library (master plan, section 18, stage 2, batch 8, Part B).
 *
 * The reader gives once the address of their university library's link
 * resolver (an OpenURL base address). Each work then shows "Find It at My
 * Library": a link to that resolver made from the work's DOI with its title,
 * journal, year and first author, or from these alone where it has no DOI. "Open Copy"
 * stands beside it where the Library's own data say the work is open; it opens
 * the work's DOI. No outside service is asked, nothing is counted, and a
 * link sends no address of ours along (rel="noreferrer").
 *
 * Where the address is kept: in the reader's Workspace account when the
 * browser carries the Workspace's mark (a guest too), and otherwise in this
 * browser only. It is always set as text, never as HTML, and only a plain
 * https address is taken (the server checks it again).
 *
 * Used by the Library page (library/library.js), the shelf and the account
 * page (workspace.js), and a screening (screen.js).
 */
(function () {
  "use strict";

  var MARK = "pv-workspace";
  var LOCAL = "pv-find-it";
  var API = location.hostname === "populiverse.com" ? "https://api.populiverse.com"
    : /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://localhost:8787" : null;
  // The work "Try It" opens: Mudde (2004), "The Populist Zeitgeist", which every
  // university library that holds political science can find.
  var TRY_DOI = "10.1111/j.1477-7053.2004.00135.x";

  function recall(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function keep(k, v) { try { if (v) window.localStorage.setItem(k, v); else window.localStorage.removeItem(k); return true; } catch (e) { return false; } }
  function inAccount() { return !!API && recall(MARK) === "in"; }

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "text") el.textContent = v;
      else if (k === "class") el.className = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }

  // The same rule as the server (server/src/findit.js): a plain https address.
  function check(v) {
    if (typeof v !== "string") return { error: "Please give the address as text." };
    var t = v.trim();
    if (!t) return { address: "" };
    if (t.length > 500) return { error: "That address is too long. A link resolver's address has under 500 characters." };
    if (/[\u0000- \u007F<>"'`{}|\\^]/.test(t)) return { error: "That address holds a blank or a mark an address cannot have." };
    if (!/^https:\/\//i.test(t)) return { error: "The address must begin with https://" };
    var u;
    try { u = new URL(t); } catch (e) { return { error: "That is not a web address." }; }
    if (u.protocol !== "https:" || u.username || u.password || t.indexOf("#") >= 0) {
      return { error: "The address must be a plain https address, with no name, password or # in it." };
    }
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)) return { error: "That address has no proper name of a site." };
    if (t.length < 12) return { error: "That address is too short." };
    return { address: t };
  }

  // The OpenURL of one work. `e` is a work as the Library's files hold it:
  // doi, title, container, year, authors and editors, type. With a DOI, the
  // title, the journal or book, the year and the surname go along too, for a
  // resolver that cannot look a DOI up (Fable's check of batch 8a, M12).
  function url(base, e) {
    var ok = check(base);
    if (!ok.address || !e) return "";
    var p = [["url_ver", "Z39.88-2004"], ["ctx_ver", "Z39.88-2004"], ["rfr_id", "info:sid/populiverse.com"]];
    var doi = String(e.doi || "").trim();
    if (doi) p.push(["rft_id", "info:doi/" + doi]);
    var type = String(e.type || e.kind || "");
    var person = (e.authors && e.authors[0]) || (e.editors && e.editors[0]) || null;
    var surname = person ? person.family || "" : String(e.surname || "");
    var title = String(e.title || "");
    if (/book$/.test(type) && !/review/.test(type)) {
      p.push(["rft_val_fmt", "info:ofi/fmt:kev:mtx:book"], ["rft.genre", "book"], ["rft.btitle", title]);
    } else if (/chapter/.test(type)) {
      p.push(["rft_val_fmt", "info:ofi/fmt:kev:mtx:book"], ["rft.genre", "bookitem"], ["rft.atitle", title], ["rft.btitle", String(e.container || "")]);
    } else {
      p.push(["rft_val_fmt", "info:ofi/fmt:kev:mtx:journal"], ["rft.genre", "article"], ["rft.atitle", title], ["rft.jtitle", String(e.container || "")]);
    }
    if (e.year) p.push(["rft.date", String(e.year)]);
    if (surname) p.push(["rft.aulast", surname]);
    var a = ok.address;
    var join = a.indexOf("?") < 0 ? "?" : /[?&]$/.test(a) ? "" : "&";
    return a + join + p.filter(function (x) { return x[1] !== ""; })
      .map(function (x) { return encodeURIComponent(x[0]) + "=" + encodeURIComponent(x[1]); }).join("&");
  }

  function ask(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || "GET", credentials: "include", headers: {} };
    if (opts.body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
    return fetch(API + path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d || {} }; });
    }, function () { return { ok: false, status: 0, data: { error: "The Workspace could not be reached. Please try again." } }; });
  }

  var held = null;
  function get() {
    if (!held) {
      held = inAccount()
        ? ask("/api/resolver").then(function (r) { return r.ok ? check(r.data.address || "").address || "" : ""; })
        : Promise.resolve(check(recall(LOCAL) || "").address || "");
    }
    return held;
  }

  function save(v) {
    var ok = check(v);
    if (ok.error) return Promise.resolve({ ok: false, error: ok.error });
    if (!inAccount()) {
      if (!keep(LOCAL, ok.address)) return Promise.resolve({ ok: false, error: "This browser keeps nothing. Sign in to keep the address in your account." });
      held = Promise.resolve(ok.address);
      return Promise.resolve({ ok: true, address: ok.address });
    }
    return ask("/api/resolver", { method: "POST", body: { address: ok.address } }).then(function (r) {
      if (!r.ok) return { ok: false, error: r.data.error || "The address could not be kept. Please try again." };
      held = Promise.resolve(r.data.address || "");
      return { ok: true, address: r.data.address || "" };
    });
  }

  // The links of one work: "Find It at My Library", and "Open Copy" where the
  // Library's own data say the work is open.
  function links(base, e) {
    var out = [];
    var to = url(base, e);
    if (to) out.push(h("a", { class: "pv-findit-link", href: to, target: "_blank", rel: "noopener noreferrer", text: "Find It at My Library" }));
    var doi = String((e && e.doi) || "").trim();
    if (to && e && e.oa === true && /^10\.\d{4,9}\/\S+$/.test(doi)) {
      out.push(h("a", { class: "pv-findit-link", href: "https://doi.org/" + doi, target: "_blank", rel: "noopener noreferrer", text: "Open Copy" }));
    }
    return out;
  }

  // The box where the address is given: two lines on where to find it, Save,
  // Remove and "Try It". `done(address)` runs after a change.
  var boxes = 0;
  function setup(current, done) {
    var id = "pv-findit-" + (++boxes);
    var input = h("input", { type: "url", id: id, class: "pv-findit-input", autocomplete: "off", spellcheck: "false",
      inputmode: "url", placeholder: "https://", "aria-describedby": id + "-how " + id + "-said" });
    input.value = current || "";
    var said = h("p", { class: "pv-findit-said", id: id + "-said", role: "status", "aria-live": "polite" });
    var tryIt = h("a", { class: "pv-findit-try", target: "_blank", rel: "noopener noreferrer", text: "Try It" });
    var remove = h("button", { type: "button", class: "pv-findit-b pv-ws-btn", text: "Remove" });
    var saveB = h("button", { type: "button", class: "pv-findit-b pv-ws-btn is-main", text: "Save" });
    function sync() {
      var ok = check(input.value);
      var to = ok.address ? url(ok.address, { doi: TRY_DOI }) : "";
      tryIt.hidden = !to;
      if (to) tryIt.setAttribute("href", to); else tryIt.removeAttribute("href");
      remove.hidden = !current;
    }
    input.addEventListener("input", function () { said.textContent = ""; sync(); });
    saveB.addEventListener("click", function () {
      var ok = check(input.value);
      if (ok.error) { said.textContent = ok.error; input.focus(); return; }
      if (!ok.address) { said.textContent = "Please give the address first."; input.focus(); return; }
      saveB.disabled = true;
      save(ok.address).then(function (r) {
        saveB.disabled = false;
        if (!r.ok) { said.textContent = r.error; return; }
        current = r.address;
        input.value = current;
        said.textContent = "Saved. Every work now shows Find It at My Library.";
        sync();
        if (done) done(current);
      });
    });
    remove.addEventListener("click", function () {
      remove.disabled = true;
      var go = inAccount()
        ? ask("/api/resolver", { method: "DELETE" }).then(function (r) { return r.ok; })
        : Promise.resolve(keep(LOCAL, ""));
      go.then(function (ok) {
        remove.disabled = false;
        if (!ok) { said.textContent = "It could not be removed. Please try again."; return; }
        held = Promise.resolve("");
        current = "";
        input.value = "";
        said.textContent = "Removed.";
        sync();
        if (done) done("");
      });
    });
    sync();
    return h("div", { class: "pv-findit-setup" }, [
      h("label", { for: id, text: "Your Library's Link Resolver" }),
      input,
      h("div", { id: id + "-how", class: "pv-findit-how" }, [
        h("p", { text: "Your library's help page on Google Scholar or Zotero usually gives it, under OpenURL or Link Resolver." }),
        h("p", { text: "Or ask your librarian for the OpenURL base address. Try It opens one known work there." })
      ]),
      h("p", { class: "pv-findit-row" }, [saveB, remove, tryIt]),
      said,
      h("p", { class: "pv-findit-where", text: inAccount() ? "Kept in your Workspace account, for you alone." : "Kept in this browser only." })
    ]);
  }

  window.PVFindIt = { check: check, url: url, get: get, save: save, links: links, setup: setup, inAccount: inAccount, TRY_DOI: TRY_DOI };
})();
