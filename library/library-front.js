/* PopuliVerse Library: what moves at the top of the Library's page (December
 * 2026). The list, the search and the filters are library.js.
 *
 * In plain words:
 *
 *   - The works per year. The dots rise once, year by year, when the page opens
 *     (library-front.css). A year under the mouse says its number and its three
 *     most studied topics. A press opens its works in the list.
 *   - The three numbers count up once.
 *   - While a search or a filter is on, the dots of the works that fit stand
 *     bright at the foot of each year, the others step back, and the three
 *     numbers are those of the works that fit.
 *   - After a round the works just added are white dots at the top of their
 *     years, for six weeks (the page says until when: scripts/make_library.py).
 *   - "How It Is Organised". Three buttons change what stands under them. A card
 *     under the mouse opens its large card; no card moves. On a narrow screen a
 *     tap brings the large card to the middle of the screen. "Country" is the
 *     map: a country under the mouse says its number.
 *
 * Whatever the mouse does, the keyboard does too. With a finger the first tap
 * says what the mouse would say, and the second one opens it. For a reader whose
 * device asks for less motion nothing moves.
 *
 * A press on a year, a card or a country does not load the page again: this
 * script asks library.js for the works ("pv-lf:go"), and the browser's "back"
 * leads back. Without this script each of them is a plain link.
 */
(function () {
  "use strict";

  // The dots of one year, from the first to the last, as one line of a drawing: the
  // same as dots_path() in scripts/make_library.py (scripts/test_library_front.js
  // holds the two to each other).
  function dotsPath(first, last, across, high) {
    var out = "";
    for (var c = 0; c < across; c++) {
      var from = first + (((c - first) % across) + across) % across, n = from < last ? Math.ceil((last - from) / across) : 0;
      if (n) out += "M" + (5 + c * 10) + " " + (high - 5 - Math.floor(from / across) * 10) + "h0" + new Array(n).join("m0-10h0");
    }
    return out;
  }

  // The dots that stand for so many works; any work at all is one dot at least.
  function dotsOf(works, size) { return works ? Math.max(1, Math.floor(works / size + 0.5)) : 0; }

  if (typeof module !== "undefined" && module.exports) { module.exports = { dotsPath: dotsPath, dotsOf: dotsOf }; return; }

  if (!document.body || !document.body.classList.contains("pv-library")) return;

  var html = document.documentElement;
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  var narrow = window.matchMedia("(max-width: 991.98px)");
  var touched = false;           // the reader's last press was a finger's
  document.addEventListener("pointerdown", function (e) { touched = e.pointerType === "touch"; }, true);

  function all(where, what) { return Array.prototype.slice.call(where.querySelectorAll(what)); }
  function nice(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function el(tag, attrs, inside) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    [].concat(inside || []).forEach(function (c) { n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function byKeyboard(node) { try { return node.matches(":focus-visible"); } catch (e) { return true; } }

  // ---------------------------------------------------------------- a press

  // Asks the list for the works of a link of this page. If the list does not answer,
  // the link is followed as any other.
  function go(link) {
    var ev = new CustomEvent("pv-lf:go", { cancelable: true, detail: { query: link.search.slice(1), keyboard: byKeyboard(link) } });
    if (document.dispatchEvent(ev)) window.location.href = link.href;
  }
  function plainPress(e) { return !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button); }

  // ---------------------------------------------------------------- the three numbers

  var numbers = all(document, ".pv-lf-count b").map(function (b) {
    var name = b.nextElementSibling;
    return { at: b, name: name, all: +b.getAttribute("data-count"), word: name.textContent, now: +b.getAttribute("data-count") };
  });
  var ONE = { Works: "Work", Journals: "Journal", Countries: "Country" };
  var counting = 0, counted = false;

  function sayNumbers(three, of) {
    window.cancelAnimationFrame(counting);
    counted = true;
    numbers.forEach(function (n, i) {
      n.at.style.width = "";
      n.at.textContent = nice(three[i]);
      n.name.textContent = i === 0 && of ? "of " + nice(n.all) + " " + n.word : three[i] === 1 ? ONE[n.word] : n.word;
    });
  }

  function countUp() {
    if (calm.matches || !html.classList.contains("pv-lf-fresh")) return;
    var from = null, long = 1700;
    // The row does not move while they count: each number keeps the room of its last
    // figure. It is measured again when the letters of the site have come.
    function hold() {
      if (counted) return;
      numbers.forEach(function (n) {
        var now = n.at.textContent;
        n.at.style.width = "";
        n.at.textContent = nice(n.all);
        n.at.style.width = n.at.offsetWidth + "px";
        n.at.textContent = now;
      });
    }
    hold();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(hold);
    function step(t) {
      if (from === null) from = t;
      var p = Math.min(1, (t - from) / long), eased = 1 - Math.pow(1 - p, 3);
      numbers.forEach(function (n) { n.at.textContent = nice(Math.round(n.all * eased)); if (p === 1) n.at.style.width = ""; });
      if (p < 1) counting = window.requestAnimationFrame(step); else counted = true;
    }
    counting = window.requestAnimationFrame(step);
  }

  // The journals are those of the articles, as in the three numbers of the page.
  function figures(works) {
    var journals = {}, countries = {}, j = 0, c = 0;
    works.forEach(function (w) {
      var name = w.e.type === "type:article" ? (w.e.container || "").trim().toLowerCase() : "";
      if (name && !journals["=" + name]) { journals["=" + name] = 1; j++; }
      (w.e.country || []).forEach(function (t) { if (!countries[t]) { countries[t] = 1; c++; } });
    });
    return [works.length, j, c];
  }

  // ---------------------------------------------------------------- the works per year

  var studied = {};              // year -> its three most studied topics
  all(document, ".pv-lf-yr[data-studied]").forEach(function (a) { studied[a.getAttribute("data-y")] = a.getAttribute("data-studied").split("|"); });
  var SVG = "http://www.w3.org/2000/svg";

  var charts = all(document, ".pv-lf-years").map(function (chart) {
    var size = +chart.getAttribute("data-size"), across = +chart.getAttribute("data-across"), high = +chart.getAttribute("data-high");
    var cols = chart.querySelector(".pv-lf-years-cols"), said = chart.querySelector(".pv-lf-years-say span"), words = said.textContent;
    var until = chart.getAttribute("data-until"), fresh = !!until && Date.now() < Date.parse(until + "T23:59:59Z");
    var fit = null;                // while a search or a filter is on: the works that fit, year by year
    var years = all(chart, ".pv-lf-yr").map(function (a) {
      var over = document.createElementNS(SVG, "path");
      over.setAttribute("class", "is-over");
      a.firstElementChild.appendChild(over);
      return { a: a, y: a.getAttribute("data-y"), n: +a.getAttribute("data-n"), added: +(a.getAttribute("data-added") || 0), over: over, own: a.search };
    });
    var box = el("div", { class: "pv-lf-tip", "aria-hidden": "true" }), open = null;
    chart.appendChild(box);

    // The words of a year: 2019 · 610 works · 597 added
    function wordsOf(y) {
      var one = function (n) { return n === 1 ? " work" : " works"; };
      return y.y + " · " + (fit ? nice(fit[y.y] || 0) + " of " + nice(y.n) + one(y.n) : nice(y.n) + one(y.n) + (fresh && y.added ? " · " + nice(y.added) + " added" : ""));
    }

    function show(y, tapped) {
      open = y;
      years.forEach(function (o) { o.a.classList.toggle("is-on", o === y); });
      box.textContent = "";
      box.appendChild(el("p", { class: "pv-lf-tip-n" }, wordsOf(y)));
      if (!fit && studied[y.y]) {
        box.appendChild(el("div", { class: "pv-lf-tip-more" }, [el("p", { class: "pv-lf-tip-key" }, "Most studied")].concat(
          studied[y.y].map(function (t) { return el("p", {}, t); }))));
      }
      box.classList.toggle("is-tapped", !!tapped);
      box.classList.add("is-in");
      // over the dots of its year, inside the chart and inside the window
      var c = chart.getBoundingClientRect(), r = y.a.getBoundingClientRect();
      var left = r.left + r.width / 2 - c.left - box.offsetWidth / 2, top = r.top - c.top - box.offsetHeight - 8;
      box.style.left = Math.round(Math.max(0, Math.min(c.width - box.offsetWidth, left))) + "px";
      box.style.top = Math.round(Math.max(top, 8 - c.top)) + "px";
    }

    function hide() {
      if (!open) return;
      open = null;
      years.forEach(function (o) { o.a.classList.remove("is-on"); });
      box.classList.remove("is-in", "is-tapped");
    }

    function yearOf(node) { var a = node.closest && node.closest(".pv-lf-yr"); return a ? years.filter(function (y) { return y.a === a; })[0] : null; }

    cols.addEventListener("pointerover", function (e) { var y = yearOf(e.target); if (y && e.pointerType !== "touch" && y !== open) show(y); });
    cols.addEventListener("pointerleave", function (e) { if (e.pointerType !== "touch") hide(); });
    cols.addEventListener("focusin", function (e) { var y = yearOf(e.target); if (y && byKeyboard(y.a)) show(y); });
    cols.addEventListener("focusout", function () { if (!touched) hide(); });
    cols.addEventListener("click", function (e) {
      var y = yearOf(e.target);
      if (!y || !plainPress(e)) return;
      e.preventDefault();
      if (touched && open !== y) { show(y, true); return; }
      hide();
      go(y.a);
    });
    // for a finger the box itself is the larger place to press
    box.addEventListener("click", function () { var y = open; if (y) { hide(); go(y.a); } });
    document.addEventListener("pointerdown", function (e) { if (e.pointerType === "touch" && !chart.contains(e.target)) hide(); });

    // One stop for the keyboard; the arrows go from year to year
    chart.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { hide(); return; }
      var i = years.map(function (y) { return y.a; }).indexOf(document.activeElement);
      var to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, PageUp: i + 10, PageDown: i - 10, Home: 0, End: years.length - 1 }[e.key];
      if (to === undefined || i < 0) return;
      e.preventDefault();
      to = Math.max(0, Math.min(years.length - 1, to));
      years.forEach(function (y, k) { y.a.tabIndex = k === to ? 0 : -1; });
      years[to].a.focus({ preventScroll: true });
    });

    function tell(counted) {
      fit = counted;
      var now = new URLSearchParams(window.location.search);
      chart.classList.toggle("is-answering", !!fit);
      chart.classList.toggle("is-new", !fit && fresh);
      said.textContent = words + (fit ? " The bright dots are the works that fit." : fresh ? " " + chart.getAttribute("data-new") : "");
      years.forEach(function (y) {
        var dots = dotsOf(y.n, size), k = Math.min(dots, dotsOf(fit ? fit[y.y] || 0 : fresh ? y.added : 0, size));
        y.over.setAttribute("d", fit ? dotsPath(0, k, across, high) : dotsPath(dots - k, dots, across, high));
        y.a.setAttribute("aria-label", wordsOf(y).replace(" · ", ": ").replace(" · ", ", ") + (!fit && studied[y.y] ? ". Most studied: " + studied[y.y].join("; ") : ""));
        // While a search or a filter is on, a year opens the works of that year that fit
        // it; the year that is picked already lets go.
        if (!fit) { y.a.search = y.own; return; }
        var p = new URLSearchParams(now), picked = p.get("from") === y.y && p.get("to") === y.y;
        ["from", "to"].forEach(function (k) { if (picked) p.delete(k); else p.set(k, y.y); });
        y.a.search = p.toString();
      });
      if (open) show(open, box.classList.contains("is-tapped"));
    }
    tell(null);
    return { tell: tell };
  });

  var answered = false;          // the top shows the works of a search or a filter
  document.addEventListener("pv-lf:view", function (e) {
    var works = e.detail.works, fit = null;
    if (e.detail.on) {
      fit = {};
      works.forEach(function (w) { if (w.year) fit[w.year] = (fit[w.year] || 0) + 1; });
      sayNumbers(figures(works), true);
    } else if (answered) sayNumbers(numbers.map(function (n) { return n.all; }), false);
    if (fit || answered) charts.forEach(function (c) { c.tell(fit); });
    answered = !!fit;
  });

  // ---------------------------------------------------------------- the ways in

  var buttons = all(document, ".pv-lf-chips button"), ways = all(document, ".pv-lf-how [data-way]:not(button)");
  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      close();
      buttons.forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
      ways.forEach(function (w) {
        w.hidden = w.getAttribute("data-way") !== b.getAttribute("data-way");
        w.scrollLeft = 0;
      });
    });
  });

  // ---- a card and its large card, as the covers on Home. The large card stands over
  // its own card, inside the window. The mouse goes on reading the small cards that
  // lie under it, so the way from one to the next is never closed.

  var opened = null;

  function open(li, tapped) {
    if (opened === li) return;
    close();
    opened = li;
    var big = li.querySelector(".pv-lf-fw"), r = li.getBoundingClientRect(), w = big.offsetWidth, h = big.offsetHeight;
    var wide = html.clientWidth, tall = window.innerHeight;
    var left = Math.max(10, Math.min(wide - 10 - w, r.left + r.width / 2 - w / 2)), top = Math.max(10, Math.min(tall - 10 - h, r.top + r.height / 2 - h / 2));
    big.style.left = Math.round(left - r.left) + "px";
    big.style.top = Math.round(top - r.top) + "px";
    big.style.transformOrigin = Math.round(r.left + r.width / 2 - left) + "px " + Math.round(r.top + r.height / 2 - top) + "px";
    li.classList.add("is-open");
    li.classList.toggle("is-tapped", !!tapped);
    li.parentNode.classList.add("has-open");
  }

  function close() {
    if (!opened) return;
    opened.classList.remove("is-open", "is-tapped");
    opened.parentNode.classList.remove("has-open");
    opened = null;
  }

  all(document, ".pv-lf-cards > li").forEach(function (li) {
    var card = li.querySelector(".pv-lf-card"), big = li.querySelector(".pv-lf-fw");
    var means = big.querySelector(".pv-lf-fw-means");
    if (means) { means.id = "means-" + card.search.replace(/\W+/g, "-").slice(1); card.setAttribute("aria-describedby", means.id); }
    card.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch" && !narrow.matches) open(li); });
    card.addEventListener("focusin", function () { if (!narrow.matches && byKeyboard(card)) open(li); });
    card.addEventListener("focusout", function () { if (!touched) close(); });
    card.addEventListener("click", function (e) {
      if (!plainPress(e)) return;
      e.preventDefault();
      if (narrow.matches) { tray(card, big); return; }
      if (touched && opened !== li) { open(li, true); return; }
      close();
      go(card);
    });
    big.addEventListener("click", function () { close(); go(card); });       // only a finger reaches it
  });
  all(document, ".pv-lf-cards").forEach(function (list) {
    list.addEventListener("pointerleave", function (e) { if (e.pointerType !== "touch") close(); });
  });
  document.addEventListener("pointerdown", function (e) { if (e.pointerType === "touch" && opened && !opened.contains(e.target)) close(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  window.addEventListener("resize", close);

  // On a narrow screen: in the middle, in a layer of its own (the same as Home's, in
  // front.css), with a button that shows the works
  function tray(card, big) {
    var copy = big.cloneNode(true);
    all(copy, "[id]").forEach(function (n) { n.removeAttribute("id"); });
    var show = el("a", { class: "pv-fp-button is-solid", href: card.href }, "Show These Works");
    var shut = el("button", { type: "button", class: "pv-fp-close", "aria-label": "Close" }, "×");
    copy.appendChild(el("p", { class: "pv-lf-fw-go" }, show));
    var holder = el("div", { class: "pv-lf-fw-holder" }, [copy, shut]);
    var layer = el("div", { class: "pv-fp-tray", role: "dialog", "aria-modal": "true", "aria-label": card.querySelector(".pv-lf-card-name").firstChild.textContent }, holder);

    function away(back) {
      document.removeEventListener("keydown", keys, true);
      document.body.classList.remove("pv-fp-shut");
      layer.remove();
      if (back) card.focus({ preventScroll: true });
    }
    function keys(e) {
      if (e.key === "Escape") { e.preventDefault(); away(true); return; }
      if (e.key !== "Tab") return;
      e.preventDefault();
      (document.activeElement === shut ? show : shut).focus();
    }
    layer.addEventListener("click", function (e) { if (!holder.contains(e.target)) away(true); });
    shut.addEventListener("click", function () { away(true); });
    show.addEventListener("click", function (e) { if (plainPress(e)) { e.preventDefault(); away(); go(card); } });
    document.addEventListener("keydown", keys, true);
    document.querySelector("main.content").appendChild(layer);
    document.body.classList.add("pv-fp-shut");
    // the layer first stands there unseen, then it comes in
    window.requestAnimationFrame(function () { layer.classList.add("is-in"); shut.focus({ preventScroll: true }); });
  }

  // ---- the countries studied

  var world = document.querySelector(".pv-lf-world");
  if (world) (function () {
    var svg = world.querySelector("svg"), dots = null, on = null, wait = null;
    var box = el("div", { class: "pv-lf-tip is-ink", "aria-hidden": "true" });
    world.appendChild(box);

    // The dots of every country, from the drawing itself: "M x y" for the first one,
    // "m dx dy" from there to each next one.
    function readDots() {
      dots = [];
      all(svg, "[data-c]").forEach(function (a) {
        var x = 0, y = 0, m, re = /([Mm])(-?[\d.]+) (-?[\d.]+)h0/g, d = a.getAttribute("d");
        while ((m = re.exec(d))) {
          x = m[1] === "M" ? +m[2] : x + +m[2];
          y = m[1] === "M" ? +m[3] : y + +m[3];
          dots.push([x, y, a]);
        }
      });
    }

    // the country of the nearest dot
    function under(e, touch) {
      if (!dots) readDots();
      var r = svg.getBoundingClientRect(), k = svg.viewBox.baseVal.width / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
      var reach = Math.max(19, (touch ? 20 : 7) * k), near = reach * reach, best = null;
      dots.forEach(function (p) {
        var q = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
        if (q <= near) { near = q; best = p[2]; }
      });
      return best;
    }

    function show(a, tapped) {
      if (on) on.classList.remove("is-on");
      on = a;
      box.classList.toggle("is-in", !!a);
      box.classList.toggle("is-tapped", !!a && !!tapped);
      if (!a) return;
      a.classList.add("is-on");
      var n = +a.getAttribute("data-n");
      box.textContent = "";
      box.appendChild(el("p", { class: "pv-lf-tip-n" }, a.getAttribute("data-name") + " · " + nice(n) + (n === 1 ? " work" : " works")));
      // over the highest dot of the country, inside the map
      var w = world.getBoundingClientRect(), r = a.getBoundingClientRect();
      box.style.left = Math.round(Math.max(0, Math.min(w.width - box.offsetWidth, r.left + r.width / 2 - w.left - box.offsetWidth / 2))) + "px";
      box.style.top = Math.round(Math.max(r.top - w.top - box.offsetHeight - 8, 8 - w.top)) + "px";
    }

    svg.addEventListener("pointermove", function (e) {
      if (e.pointerType === "touch") return;
      var a = under(e);
      svg.classList.toggle("is-over", !!a);
      window.clearTimeout(wait);
      if (a !== on) { if (a) show(a); else wait = window.setTimeout(function () { show(null); }, 160); }
    });
    svg.addEventListener("pointerleave", function (e) { if (e.pointerType !== "touch") { window.clearTimeout(wait); show(null); } });
    svg.addEventListener("click", function (e) {
      if (!plainPress(e)) return;
      e.preventDefault();
      var a = under(e, touched);
      if (touched && a !== on) { show(a, true); return; }
      if (a) { show(null); go(linkOf(a)); }
    });
    box.addEventListener("click", function () { var a = on; if (a) { show(null); go(linkOf(a)); } });
    document.addEventListener("pointerdown", function (e) { if (e.pointerType === "touch" && on && !world.contains(e.target)) show(null); });

    function linkOf(c) { return el("a", { href: window.location.pathname + "?country=" + c.getAttribute("data-c") }); }

    // a bar under the mouse lights its country on the map
    all(document, ".pv-lf-bars a").forEach(function (bar) {
      var mine = all(svg, "[data-c]").filter(function (a) { return linkOf(a).search === bar.search; })[0];
      ["pointerenter", "focus"].forEach(function (k) { bar.addEventListener(k, function (e) { if (mine && e.pointerType !== "touch") mine.classList.add("is-on"); }); });
      ["pointerleave", "blur"].forEach(function (k) { bar.addEventListener(k, function () { if (mine && mine !== on) mine.classList.remove("is-on"); }); });
      bar.addEventListener("click", function (e) { if (plainPress(e)) { e.preventDefault(); go(bar); } });
    });
  })();

  // ---------------------------------------------------------------- the first seconds

  countUp();
  // The dots have risen: from now on they stand, whatever the reader does
  window.setTimeout(function () { html.classList.remove("pv-lf-fresh"); }, 3200);
})();
