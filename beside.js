/* PopuliVerse: what stands beside the text on a wide screen.
 *
 * On two kinds of page two things stand one under the other in the column at
 * the right, and both stay in view while the reader scrolls:
 *
 *   - An issue of the Monitor: "In This Issue" (the list of its parts), and
 *     under it the PDF button, the two links and the facts of the issue. On a
 *     window lower than 880 pixels only the button and the two links stand
 *     there; the facts stay in the text under the title.
 *   - Commentary's front page: "Call for Commentary", and under it the list
 *     of the page's parts.
 *
 * In the page itself the two are far apart, so that a phone and a screen
 * reader meet them in the order of the text. The stylesheet (edition.scss,
 * "The wide-screen round") moves them into the column. It cannot know how tall
 * each of them is, and the second has to begin where the first ends. This file
 * measures them and hands the stylesheet four lengths. Nothing is moved,
 * added or taken out of the page here.
 *
 * On Commentary's front page, when a window is too low for the call and the
 * list together, this file says so and the stylesheet does not show the list
 * there; the call stays in view.
 *
 * It also keeps the mark in the list of parts right (see "the mark" below).
 *
 * On the page of an actor or a country of the Monitor the upper part (the
 * datasets, the chart) stays in view beside the list of items. When it is
 * taller than the screen it has to stop at its end, not at its beginning, or
 * its lower lines could never be read. This file gives the stylesheet the place.
 *
 * Under 992 pixels of width (a tablet, a phone) and on paper it does nothing.
 * Without this file the page still reads well: the stylesheet has a fair guess
 * for each length.
 */
(function () {
  "use strict";

  // A browser that does not know ":has()" (before 2022 or 2023) keeps every
  // page as it was before the wide-screen round: the stylesheet leaves the
  // whole round out there, and so does this file.
  if (!(window.CSS && CSS.supports && CSS.supports("selector(:has(a))"))) return;

  var body = document.body;
  var wide = window.matchMedia("screen and (min-width: 992px)");

  // ---- an actor or a country of the Monitor
  var one = document.querySelector("main.content > .pv-ma-one");
  if (one) {
    var place = function () {
      var edge = 24;                              // 1.5rem, as in the stylesheet
      var top = Math.min(edge, window.innerHeight - one.offsetHeight - edge);
      body.style.setProperty("--pv-one-top", top + "px");
    };
    place();
    window.addEventListener("resize", place);
    // its content is drawn by data/monitor-pages.js a moment later
    if (window.ResizeObserver) new ResizeObserver(place).observe(one);
  }

  var toc = document.getElementById("quarto-margin-sidebar");
  if (!toc) return;

  // ---- the mark in the list of parts
  //
  // Quarto marks the part the reader has reached. It looks only at the parts
  // that have gone past the top of the screen, and two things went wrong with
  // that. After a jump to the top of the page ("Back to top") no part has gone
  // past, so the mark stayed on the last part. And on Commentary's front page
  // the call stands still in the side column, so it counted as reached all the
  // time. What follows keeps the mark right after every move of the page and
  // after every mark Quarto sets: Quarto's own rule; above the first part the
  // first line, as when the page opens; and the call only where it stands in
  // the text (under 992 pixels of width).
  var lines = [].slice.call(toc.querySelectorAll("a[data-scroll-target]"));
  var parts = lines.map(function (line) {
    var id = line.getAttribute("data-scroll-target");
    return id.charAt(0) === "#" ? document.getElementById(decodeURI(id.slice(1))) : null;
  });
  var still = body.classList.contains("pv-sec-commentary") && body.classList.contains("pv-front")
    ? document.getElementById("call-for-commentary") : null;
  function reached() {
    var at = window.pageYOffset, first = -1, last = -1, now = -1, i;
    for (i = 0; i < parts.length; i++) {
      if (!parts[i] || (parts[i] === still && wide.matches)) continue;
      if (first < 0) first = i;
      last = i;
      if (at >= parts[i].offsetTop - 200) now = i;   // 200 pixels near, as Quarto counts
    }
    if (window.innerHeight + at >= body.offsetHeight) return last;   // the end of the page
    return now < 0 ? first : now;
  }
  function mark() {
    var now = reached();
    lines.forEach(function (line, i) {
      if (line.classList.contains("active") !== (i === now)) line.classList.toggle("active", i === now);
    });
  }
  if (lines.length) {
    window.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", mark);
    window.addEventListener("load", mark);
    if (window.MutationObserver) {
      new MutationObserver(mark).observe(toc, { attributes: true, attributeFilter: ["class"], subtree: true });
    }
  }

  // The upper and the lower of the two, on each kind of page. On an issue the
  // lower one is the box of the facts on a tall window and only its buttons on
  // a lower one, where the stylesheet leaves the box without a box of its own
  // ("display: contents"). So the lower one is asked for anew each time.
  var upper, box, buttons, lower;
  if (body.classList.contains("pv-issue")) {
    upper = toc;
    box = document.querySelector("main.content .pv-issue-facts");
    buttons = box && box.querySelector(".pv-issue-actions");
    lower = function () {
      return buttons && window.getComputedStyle(box).display === "contents" ? buttons : box;
    };
  } else if (body.classList.contains("pv-sec-commentary") && body.classList.contains("pv-front")) {
    upper = document.getElementById("call-for-commentary");
    lower = function () { return toc; };
  }

  // ---- the name of the list on an issue: "In This Issue" on a wide screen,
  // "On this page" on a tablet, as before.
  var name = document.getElementById("toc-title");
  var before = name ? name.textContent : "";
  function rename() {
    if (name && body.classList.contains("pv-issue")) {
      name.textContent = wide.matches ? "In This Issue" : before;
    }
  }
  rename();
  if (wide.addEventListener) wide.addEventListener("change", rename);

  if (!upper || !lower || !lower()) return;

  // ---- on a page that opens wide, Quarto is kept from counting the call at
  // all: its line stays a link, but is left out of Quarto's marking. (The mark
  // above covers the page that opens narrow and is made wide, and the other
  // way round.)
  if (lower() === toc && wide.matches) {
    var line = toc.querySelector('a[data-scroll-target="#call-for-commentary"]');
    if (line) line.removeAttribute("data-scroll-target");
  }

  var last = "";
  function measure() {
    if (!wide.matches) return;
    // For the length of the measuring both stand where they belong when the
    // page is at its top.
    var low = lower();
    body.classList.add("pv-measuring");
    body.classList.remove("pv-side-crowded");
    var u = upper.getBoundingClientRect();
    var l = low.getBoundingClientRect();
    var whole = low.scrollHeight;   // the lower part at its full height, also where the stylesheet has cut it
    body.classList.remove("pv-measuring");
    // Commentary's front page: has the window room for the call and the whole
    // list under it? 48 and 20 pixels are the edges and the gap of the
    // stylesheet (1.5rem twice, 1.25rem). If not, the list is not shown.
    if (low === toc && window.innerHeight < 48 + u.height + 20 + whole) body.classList.add("pv-side-crowded");
    var lengths = {
      "--pv-upper": Math.ceil(u.height) + "px",
      "--pv-drop": Math.ceil(u.bottom - l.top) + "px"
    };
    set(lengths);
    // How tall the lower one is once the stylesheet has fitted it to the screen.
    set({ "--pv-lower": Math.ceil(low.getBoundingClientRect().height) + "px" });
  }

  function set(lengths) {
    Object.keys(lengths).forEach(function (key) {
      if (body.style.getPropertyValue(key) !== lengths[key]) body.style.setProperty(key, lengths[key]);
    });
  }

  measure();
  window.addEventListener("resize", measure);
  window.addEventListener("load", measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  if (window.ResizeObserver) {
    var watch = new ResizeObserver(function () {
      var now = upper.offsetHeight + " " + lower().scrollHeight;
      if (now !== last) { last = now; measure(); }
    });
    watch.observe(upper);
    watch.observe(box || lower());
    if (buttons) watch.observe(buttons);
  }
})();
