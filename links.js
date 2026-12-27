/* PopuliVerse: where a link opens.
 *
 * The rule, in plain words:
 *
 *   - A link that leaves populiverse.com opens in a new tab, so that the
 *     reader keeps PopuliVerse open behind it instead of being taken away.
 *   - A PDF opens in a new tab as well, even though it is our own file. Someone
 *     who opens an issue should still have the site to come back to.
 *   - Everything else is a page of this site, so it opens in the same tab, the
 *     way a website normally behaves.
 *
 * Quarto already does the first of these for links written inside a page, but
 * it never sees the menu and the footer, and it does not treat our own PDFs as
 * anything special. This file covers all of them in one place, so a link added
 * later needs no thought: put it anywhere, and it behaves by the rule above.
 *
 * The Library draws its list of works after the page has loaded. Those links
 * are not covered here, and do not need to be: library.js already opens every
 * one of them in a new tab, and checks the address first.
 *
 * The next page, fetched ahead (the speed round, 26 December 2026):
 *
 *   - When a reader rests the pointer on a link to another page of this site
 *     for a moment, touches it, or reaches it with the keyboard, the browser
 *     is asked to fetch that page's file ahead. A click then opens the page
 *     from what is already here.
 *   - Only the file of the page itself is fetched. Nothing in it runs and no
 *     picture of it is fetched until the reader opens it, so the visit counter
 *     counts as before.
 *   - Not for a link that leaves the site, a PDF or any other file, the page
 *     the reader is on, or a link marked "download". Not when the reader's
 *     device asks to save data. At most eight pages from one page, each once.
 *   - A browser that cannot do this (Safari) does nothing, and loses nothing.
 */
(function () {
  "use strict";

  function decide(a) {
    var href = a.getAttribute("href");
    if (!href) return;

    var url;
    try {
      url = new URL(href, window.location.href);
    } catch (e) {
      return;                                   // not an address we can read
    }

    // An email or telephone link is handed to another app, not opened as a
    // page. Giving it a tab of its own leaves an empty tab behind.
    if (url.protocol !== "http:" && url.protocol !== "https:") return;

    if (url.host !== window.location.host) {    // leaves PopuliVerse
      a.target = "_blank";
      a.rel = "noopener noreferrer";            // the new tab cannot reach back
      return;
    }

    if (/\.pdf$/i.test(url.pathname)) {         // our own PDF
      a.target = "_blank";
      a.rel = "noopener";
    }

    // Anything else stays where it is: it is a page of this site.
  }

  function apply() {
    Array.prototype.forEach.call(document.querySelectorAll("a[href]"), decide);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", apply);
  } else {
    apply();
  }

  // ------------------------------------------------ the next page, fetched ahead

  var MOST = 8;                 // pages fetched ahead from one page, at most
  var REST = 65;                // milliseconds the pointer rests on a link first
  var asked = {};               // the addresses already asked for
  var count = 0;
  var resting = null;           // the link the pointer rests on
  var timer = 0;

  // Whether this browser fetches a page ahead at all, and whether the reader
  // wants it: a device that asks to save data is left alone.
  function fetchesAhead() {
    try {
      var probe = document.createElement("link");
      if (!probe.relList || !probe.relList.supports || !probe.relList.supports("prefetch")) return false;
      var line = navigator.connection;
      if (line && line.saveData) return false;
      if (window.matchMedia && window.matchMedia("(prefers-reduced-data: reduce)").matches) return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  // A front page has two addresses, ".../library/" and ".../library/index.html".
  function page(path) {
    return path.replace(/\/index\.html$/, "/");
  }

  // The address to fetch for a link, or nothing: only another page of this site.
  function ahead(a) {
    if (!a || a.hasAttribute("download")) return "";
    var url;
    try {
      url = new URL(a.getAttribute("href"), window.location.href);
    } catch (e) {
      return "";
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    if (url.host !== window.location.host) return "";
    if (!/(\/|\.html)$/i.test(url.pathname)) return "";              // a PDF, a sound, a data file
    if (page(url.pathname) === page(window.location.pathname)) return "";   // the page the reader is on
    return url.origin + url.pathname + url.search;
  }

  function fetchAhead(a) {
    var address = ahead(a);
    if (!address || asked[address] || count >= MOST) return;
    asked[address] = true;
    count += 1;
    var link = document.createElement("link");
    link.rel = "prefetch";
    link.href = address;
    document.head.appendChild(link);
  }

  function linkOf(ev) {
    var t = ev.target;
    return t && t.closest ? t.closest("a[href]") : null;
  }

  if (fetchesAhead()) {
    document.addEventListener("mouseover", function (ev) {
      var a = linkOf(ev);
      if (a === resting) return;
      window.clearTimeout(timer);
      resting = a;
      if (a && ahead(a)) timer = window.setTimeout(function () { fetchAhead(a); }, REST);
    });
    document.addEventListener("touchstart", function (ev) { fetchAhead(linkOf(ev)); }, { passive: true });
    document.addEventListener("focusin", function (ev) { fetchAhead(linkOf(ev)); });
  }
})();
