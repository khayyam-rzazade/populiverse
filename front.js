/* PopuliVerse: what happens on the front pages, Home, the Monitor's front and
 * Commentary's page (the look round, 23 December 2026).
 *
 * In plain words:
 *
 *   - The map. Play runs through the years once and stops. A year can be
 *     pressed. A lit country under the mouse shows a small box: the country,
 *     the year, who governs, and the way to its place on Populists in Power.
 *   - The Library's numbers count up once, when they come into view.
 *   - The shelf. An issue under the mouse brings its card forward over its
 *     cover, and the other covers step back. No cover ever moves sideways. Four
 *     buttons choose what stands on the shelf.
 *   - Commentary. A piece under the mouse puts its own sentence, its author
 *     and its title in large at the left.
 *   - The Monitor. A dot under the mouse shows its item in the box below.
 *   - The two charts of dots. A year under the mouse shows its number. The dots
 *     rise once, when the chart comes into view.
 *   - The Workspace. A screen under the mouse comes forward and says what it is.
 *   - The Monitor's front. A button changes the month: the map, the numbers, the
 *     dots, the actors, the six regions and the cover. A lit country under the
 *     mouse shows a small box, as on Home's map. A region comes forward and
 *     shows its first item. The overview of the newest issue plays when its
 *     button is pressed, and the wave beside it moves only while it plays.
 *
 * Whatever the mouse does, the keyboard does too, and a tap does it on a phone.
 * Nothing plays by itself. For a reader whose device asks for less motion
 * nothing moves (front.css holds the rest of that rule).
 *
 * Without this script the page still reads from top to bottom: every cover,
 * every dot and every country is a plain link. The words and the numbers all
 * stand in the page; scripts/make_front.py writes them before every build.
 */
(function () {
  "use strict";

  if (!document.body || !document.body.classList.contains("pv-full")) return;

  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  var narrow = window.matchMedia("(max-width: 991.98px)");
  var lastPointer = "mouse";     // what the reader used last: mouse, touch or pen
  var cameDown = null;           // and where it came down

  document.addEventListener("pointerdown", function (e) { lastPointer = e.pointerType || "mouse"; cameDown = e; }, true);

  function all(where, what) { return Array.prototype.slice.call(where.querySelectorAll(what)); }

  function el(tag, attrs, inside) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] !== null) n.setAttribute(k, attrs[k]); });
    (inside || []).forEach(function (c) { n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }

  function nice(n) { return Number(n).toLocaleString("en-GB"); }

  // The marks of a region on a part: exactly one stands there at a time.
  function setRegion(node, mark) {
    Array.prototype.slice.call(node.classList).forEach(function (c) { if (c.indexOf("pv-reg-") === 0) node.classList.remove(c); });
    if (mark) node.classList.add(mark);
  }

  function regionOf(node) {
    var c = Array.prototype.filter.call(node.classList, function (k) { return k.indexOf("pv-reg-") === 0; });
    return c[0] || "";
  }

  // ------------------------------------------------------------ the box of a country
  //
  // On a map of dots a lit country under the mouse shows a small box beside it.
  // Home's map and the Monitor's share it. Each map says:
  //   ever    the codes of the countries that can be lit at all
  //   lit     whether a country is lit now
  //   about   what its box holds: name, who (a second line), says (a third one,
  //           or nothing), href, its region, and its place on the map in
  //           hundredths of the width and the height (x, y)
  //   lists   the lists that hold the lit countries as links, for the keyboard

  function countryBox(world, svg, what) {
    var place = world.querySelector(".pv-fp-place"), box = world.querySelector(".pv-fp-box");
    var open = null;

    // a name that stands on the map makes room for the box of its own country
    function names() {
      all(world, "[data-land]").forEach(function (m) { m.classList.toggle("is-open", m.getAttribute("data-land") === open); });
    }

    function show(iso, reached) {
      if (!what.lit(iso)) return;
      var c = what.about(iso), says = box.querySelector(".pv-fp-box-says");
      open = iso;
      box.querySelector(".pv-fp-box-name").textContent = c.name;
      box.querySelector(".pv-fp-box-who").textContent = c.who;
      if (says) says.textContent = c.says || "";
      box.querySelector(".pv-fp-box-go").setAttribute("href", c.href);
      setRegion(place, "pv-reg-" + c.region);
      place.style.left = c.x + "%";
      place.style.top = c.y + "%";
      place.classList.remove("to-left", "to-top");
      place.classList.toggle("is-reached", !!reached);
      place.hidden = false;
      // The box stays inside the map: it opens to the other side near an edge. Where
      // the lower edge of the window cuts it, it opens upwards as well
      var w = world.getBoundingClientRect(), x = c.x / 100 * w.width, y = c.y / 100 * w.height;
      var foot = y + 8 + box.offsetHeight, head = y - 8 - box.offsetHeight;
      if (x + 16 + box.offsetWidth > w.width - 8) place.classList.add("to-left");
      if (w.top + head > 8 && (w.top + foot > window.innerHeight - 8 || (foot > w.height && head > 0))) place.classList.add("to-top");
      if (place.classList.contains("to-left") && x - 16 - box.offsetWidth < 8) {
        // a narrow screen has no room at either side: the box stands in the middle
        place.classList.remove("to-left");
      }
      var left = place.classList.contains("to-left") ? x - 16 - box.offsetWidth : x + 16;
      box.style.marginLeft = left + box.offsetWidth > w.width - 8 ? (w.width - 8 - left - box.offsetWidth) + "px" : "";
      names();
      // On a large screen or in a low window the map is higher than the window:
      // for the keyboard the page moves until the box is in sight
      if (reached) {
        var b = box.getBoundingClientRect(), over = b.bottom + 16 - window.innerHeight;
        if (b.top < 16) window.scrollBy(0, b.top - 16);
        else if (over > 0) window.scrollBy(0, over);
      }
    }

    function hide() {
      open = null;
      place.hidden = true;
      place.classList.remove("is-reached");
      names();
    }

    // ---- which country is under the mouse: the one of the nearest lit dot

    var STEP = 20, ROW = STEP * 0.866, dots = null;

    function readDots() {
      // The dots of the countries that are ever lit, from the drawing itself:
      // "M x y" for the first one, "m dx dy" from there to each next one.
      dots = {};
      what.ever.forEach(function (iso) {
        var d = document.getElementById("d-" + iso), x = 0, y = 0, m, re = /([Mm])(-?[\d.]+) (-?[\d.]+)h0/g;
        while (d && (m = re.exec(d.getAttribute("d")))) {
          x = m[1] === "M" ? +m[2] : x + +m[2];
          y = m[1] === "M" ? +m[3] : y + +m[3];
          (dots[Math.round((y - ROW / 2) / ROW)] = dots[Math.round((y - ROW / 2) / ROW)] || []).push([x, y, iso]);
        }
      });
    }

    function under(e) {
      // on the name of a country the mouse means that country, whatever lies beneath
      var named = e.target && e.target.closest("[data-land]");
      if (named && what.lit(named.getAttribute("data-land"))) return named.getAttribute("data-land");
      if (!dots) readDots();
      var r = svg.getBoundingClientRect(), k = svg.viewBox.baseVal.width / r.width;
      var x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
      var reach = Math.max(STEP * 0.95, (e.pointerType === "touch" ? 20 : 7) * k), best = null, near = reach * reach;
      for (var row = Math.floor((y - reach) / ROW) - 1; row <= Math.ceil((y + reach) / ROW); row++) {
        (dots[row] || []).forEach(function (p) {
          var q = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
          if (q <= near && what.lit(p[2])) { near = q; best = p[2]; }
        });
      }
      return best;
    }

    var wait = null;
    function soon(f, ms) { window.clearTimeout(wait); wait = window.setTimeout(f, ms); }

    world.addEventListener("pointermove", function (e) {
      if (e.pointerType === "touch") return;
      if (box.contains(e.target)) { window.clearTimeout(wait); return; }
      var iso = under(e);
      world.classList.toggle("is-over", !!iso);
      if (iso === open) { window.clearTimeout(wait); return; }
      // On the way to the box of one country the mouse crosses others: they wait
      if (iso) soon(function () { show(iso); }, open ? 140 : 30);
      else if (open) soon(hide, 320);
    });
    world.addEventListener("pointerleave", function (e) {
      if (e.pointerType !== "touch" && open && !place.classList.contains("is-reached")) soon(hide, 320);
    });
    world.addEventListener("click", function (e) {
      // A browser moves a tap to the nearest thing it takes for a button, such as a
      // name on the map or the open box. What counts is where the finger came down.
      var at = lastPointer === "touch" && cameDown ? cameDown : e;
      var on = (at !== e && document.elementFromPoint(at.clientX, at.clientY)) || e.target;
      if (box.contains(on)) return;            // the box is a link and has its own way
      if (at !== e) e.preventDefault();
      var iso = under({ clientX: at.clientX, clientY: at.clientY, pointerType: lastPointer, target: on });
      if (lastPointer === "touch") { if (iso) show(iso); else hide(); }
      else if (iso) window.location.href = what.about(iso).href;
    });

    document.addEventListener("pointerdown", function (e) {
      if (open && !world.contains(e.target) && !what.lists.some(function (l) { return l.contains(e.target); })) hide();
    });

    // ---- the keyboard: one stop for the countries, the arrows go through them

    what.lists.forEach(function (list) {
      list.addEventListener("focusin", function (e) {
        if (e.target.getAttribute("data-c")) { window.clearTimeout(wait); show(e.target.getAttribute("data-c"), true); }
      });
      list.addEventListener("focusout", function () { hide(); });
      list.addEventListener("keydown", function (e) {
        var links = all(list, "a"), i = links.indexOf(document.activeElement);
        var to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: links.length - 1 }[e.key];
        if (to === undefined || i < 0) return;
        e.preventDefault();
        to = (to + links.length) % links.length;
        links[i].tabIndex = -1;
        links[to].tabIndex = 0;
        links[to].focus({ preventScroll: true });
      });
    });

    return {
      hide: hide,
      // after a change of the year or the month: the open box follows, or goes
      again: function () { if (open && what.lit(open)) show(open); else hide(); },
      // how much a part of the page (its rectangle) would hide: 1 for each lit country
      // that loses more than half of its dots, 3 for each one that loses them all
      hidden: function (r) {
        if (!dots) readDots();
        var s = svg.getBoundingClientRect(), k = svg.viewBox.baseVal.width / s.width, all = {}, under = {};
        Object.keys(dots).forEach(function (row) {
          dots[row].forEach(function (p) {
            var x = s.left + p[0] / k, y = s.top + p[1] / k;
            all[p[2]] = (all[p[2]] || 0) + 1;
            if (x > r.left - 4 && x < r.right + 4 && y > r.top - 4 && y < r.bottom + 4) under[p[2]] = (under[p[2]] || 0) + 1;
          });
        });
        return Object.keys(under).reduce(function (sum, iso) {
          return sum + (!what.lit(iso) || under[iso] * 2 <= all[iso] ? 0 : under[iso] < all[iso] ? 1 : 3);
        }, 0);
      }
    };
  }

  // ------------------------------------------------------------ the map

  function map() {
    var part = document.querySelector(".pv-fp-map");
    if (!part) return;
    var D;
    try { D = JSON.parse(part.querySelector(".pv-fp-data").textContent); } catch (e) { return; }
    var world = part.querySelector(".pv-fp-world");
    var svg = part.querySelector(".pv-fp-land");
    var list = part.querySelector(".pv-fp-lit");
    var bar = part.querySelector(".pv-fp-bar");
    var play = part.querySelector(".pv-fp-play");
    var strip = part.querySelector(".pv-fp-years");
    var years = all(strip, "button");
    var key = part.querySelector(".pv-fp-key");
    var NOW = D.last + 1;
    var lit = {}, land = {};
    all(svg, ".is-lit > g").forEach(function (g) { lit[g.getAttribute("data-c")] = g; });
    all(svg, ".is-land use[data-c]").forEach(function (u) { land[u.getAttribute("data-c")] = u; });
    var year = +(strip.querySelector('[aria-checked="true"]') || years[0]).getAttribute("data-y");
    var timer = null;

    function word(y) { return y === NOW ? "Now" : String(y); }

    // What stands on a country in a year: [on a borderline party alone, who governs]
    function told(iso, y) {
      var s = D.c[iso] ? D.c[iso].s : [];
      for (var i = 0; i < s.length; i++) if (s[i][0] <= y && y <= s[i][1]) return s[i][2];
      return null;
    }

    function held(iso, y) {
      var s = D.held[iso] || [];
      for (var i = 0; i < s.length; i++) if (s[i][0] <= y && y <= s[i][1]) return true;
      return false;
    }

    function address(iso, y) { return "data/in-power.html" + (y === NOW ? "" : "?year=" + y) + "#" + iso; }

    function draw(y, quiet) {
      year = y;
      var on = [], rings = false;
      Object.keys(lit).forEach(function (iso) {
        var t = told(iso, y);
        lit[iso].classList.toggle("is-on", !!t);
        if (t) {
          lit[iso].classList.toggle("is-borderline", !!t[0]);
          on.push(iso);
          rings = rings || !!t[0];
        }
      });
      Object.keys(land).forEach(function (iso) { land[iso].classList.toggle("is-held", y !== NOW && held(iso, y)); });
      on.sort(function (a, b) { return D.c[a].n.localeCompare(D.c[b].n); });
      part.querySelector(".pv-fp-year b").textContent = word(y);
      part.querySelector(".pv-fp-year .is-n").textContent = on.length + (on.length === 1 ? " country" : " countries");
      var since = part.querySelector(".pv-fp-year .is-since");
      since.textContent = y === NOW ? "as reported by Populi" : "on 1 July";
      if (y === NOW) { since.appendChild(el("em", {}, ["Verse"])); since.appendChild(document.createTextNode(" Monitor " + D.issue)); }
      if (key) {
        key.hidden = y === NOW;
        key.querySelector(".is-borderline").hidden = !rings;
      }
      var at = 0;
      years.forEach(function (b, i) { if (+b.getAttribute("data-y") === y) at = i; });
      years.forEach(function (b, i) {
        b.setAttribute("aria-checked", i === at ? "true" : "false");
        b.tabIndex = i === at ? 0 : -1;
        // the number of the chosen year needs the room of its neighbours
        b.classList.toggle("is-near", i !== at && Math.abs(i - at) < 3 && b.getAttribute("data-y") !== String(NOW) && year !== NOW);
      });
      if (strip.scrollWidth > strip.clientWidth) {
        strip.scrollTo({ left: years[at].offsetLeft - (strip.clientWidth - years[at].offsetWidth) / 2, behavior: calm.matches || quiet ? "auto" : "smooth" });
      }
      svg.setAttribute("aria-label", "Dotted world map. The countries where populists govern are in the colour of their region. " +
        word(y) + ": " + on.map(function (i) { return D.c[i].n; }).join(", ") + ".");
      list.textContent = "";
      on.forEach(function (iso, i) {
        var a = el("a", { href: address(iso, y), "data-c": iso, tabindex: i ? "-1" : "0" }, [D.c[iso].n + ", " + word(y) + ". " + told(iso, y)[1]]);
        list.appendChild(el("li", {}, [a]));
      });
      card.again();
    }

    // ---- the box of a country

    var card = countryBox(world, svg, {
      ever: Object.keys(lit),
      lit: function (iso) { return !!told(iso, year); },
      about: function (iso) {
        var c = D.c[iso], t = told(iso, year);
        return {
          name: c.n, region: c.r, x: c.x, y: c.y, href: address(iso, year),
          who: word(year) + " · " + t[1] + (t[0] ? (year === NOW ? ", as a borderline case" : ". The party is a borderline case in The PopuList") : "")
        };
      },
      lists: [list]
    });

    // ---- the years

    function stop() {
      if (timer) window.clearInterval(timer);
      timer = null;
      play.querySelector("span").textContent = "Play";
      play.setAttribute("aria-label", "Play the map from " + D.first + " to today");
      play.querySelector("path").setAttribute("d", "M0 0l12 7-12 7z");
    }

    function start() {
      var last = +years[years.length - 1].getAttribute("data-y");
      card.hide();
      if (year >= last - 1) draw(D.first);
      play.querySelector("span").textContent = "Pause";   // the word of Populists in Power
      play.setAttribute("aria-label", "Pause the map");
      play.querySelector("path").setAttribute("d", "M1 1h3.5v12h-3.5zM7.5 1h3.5v12h-3.5z");
      timer = window.setInterval(function () {
        if (year >= last) { stop(); return; }
        draw(year + 1);
        if (year >= last) stop();
      }, 340);
    }

    play.addEventListener("click", function () { if (timer) stop(); else start(); });
    strip.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (b) { stop(); draw(+b.getAttribute("data-y")); }
    });
    strip.addEventListener("keydown", function (e) {
      var i = years.indexOf(document.activeElement);
      var to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, PageUp: i + 5, PageDown: i - 5, Home: 0, End: years.length - 1 }[e.key];
      if (to === undefined || i < 0) return;
      e.preventDefault();
      to = Math.max(0, Math.min(years.length - 1, to));
      stop();
      draw(+years[to].getAttribute("data-y"));
      years[to].focus({ preventScroll: true });
    });
    // With the button held down the mouse runs through the years
    strip.addEventListener("pointermove", function (e) {
      if (e.pointerType === "touch" || !(e.buttons & 1)) return;
      var at = document.elementFromPoint(e.clientX, e.clientY), b = at && at.closest(".pv-fp-years button");
      if (b && +b.getAttribute("data-y") !== year) { stop(); draw(+b.getAttribute("data-y")); }
    });

    bar.hidden = false;
    draw(year, true);
  }

  // ------------------------------------------------------------ numbers that count up, once

  function count() {
    var nodes = all(document, "[data-count]");
    if (!nodes.length || calm.matches || !("IntersectionObserver" in window)) return;
    var watch = new IntersectionObserver(function (seen) {
      seen.forEach(function (s) {
        if (!s.isIntersecting) return;
        watch.unobserve(s.target);
        run(s.target);
      });
    }, { threshold: 0.8 });

    function run(n) {
      var to = +n.getAttribute("data-count"), from = null, long = 1300;
      n.style.minWidth = n.offsetWidth + "px";     // the row does not move while they count
      function step(t) {
        if (from === null) from = t;
        var p = Math.min(1, (t - from) / long), eased = 1 - Math.pow(1 - p, 3);
        n.textContent = nice(Math.round(to * eased));
        if (p < 1) window.requestAnimationFrame(step); else n.style.minWidth = "";
      }
      window.requestAnimationFrame(step);
    }
    nodes.forEach(function (n) { watch.observe(n); });
  }

  // ------------------------------------------------------------ the covers and their cards

  function shelves() { all(document, ".pv-fp-shelf").forEach(shelf); }

  function shelf(row) {
    var issues = all(row, ".pv-fp-issue");
    var part = row.closest("section") || document;
    var chips = part.querySelector(".pv-fp-chips");
    var MOST = 6;

    function kind(i) { return i.getAttribute("data-series"); }

    function of(kinds) { return issues.filter(function (i) { return kinds.indexOf(kind(i)) >= 0; }); }

    // What stands on the shelf. "All": the newest of Commentary, of Talks and of
    // Field Interviews, then the newest issues of the Monitor, six at most.
    function chosen(what) {
      if (what === "commentary") return of(["commentary"]).slice(0, MOST);
      if (what === "interviews") return of(["talks", "field"]).slice(0, MOST);
      if (what === "monitor") return of(["monitor"]).slice(0, MOST);
      return [].concat(of(["commentary"]).slice(0, 1), of(["talks"]).slice(0, 1), of(["field"]).slice(0, 1), of(["monitor"])).slice(0, MOST);
    }

    function lay(what) {
      var on = chosen(what);
      close();
      issues.forEach(function (i) { i.hidden = on.indexOf(i) < 0; });
      row.style.setProperty("--n", on.length);
      on.forEach(function (i, at) {
        // one or two covers stand in the middle of their column; three or more
        // spread from the left edge to the right edge
        i.querySelector(".pv-fp-stand").style.setProperty("--k", on.length < 3 ? 0.5 : at / (on.length - 1));
      });
      fit();
    }

    // The first and the last card stay inside the screen
    function fit() {
      if (narrow.matches) return;
      var wide = document.documentElement.clientWidth;
      issues.forEach(function (i) {
        if (i.hidden) return;
        var card = i.querySelector(".pv-fp-card"), r = i.querySelector(".pv-fp-stand").getBoundingClientRect();
        var w = card.offsetWidth, left = r.left + r.width / 2 - w / 2, shift = 0;
        if (left < 10) shift = 10 - left;
        else if (left + w > wide - 10) shift = wide - 10 - left - w;
        card.style.setProperty("--shift", Math.round(shift) + "px");
      });
    }

    // A card is taller than its cover. Near the upper or the lower edge of the
    // window it moves down or up until all of it is in sight, but never so far
    // that it leaves its own cover, or the mouse would lose it.
    function lift(i) {
      var r = i.querySelector(".pv-fp-stand").getBoundingClientRect(), card = i.querySelector(".pv-fp-card");
      var high = card.offsetHeight, top = r.top + r.height / 2 - high / 2, by = 0;
      var most = high / 2 + r.height / 2 - 40, room = window.innerHeight - 12;
      if (top + high > room) by = room - high - top;
      if (top + by < 12) by = 12 - top;
      card.style.setProperty("--lift", Math.round(Math.max(-most, Math.min(most, by))) + "px");
    }

    function open(i) {
      if (!i.classList.contains("is-open")) lift(i);      // it does not move while it is open
      issues.forEach(function (o) { o.classList.toggle("is-open", o === i); });
      row.classList.add("has-open");
    }

    function close() {
      issues.forEach(function (o) { o.classList.remove("is-open"); });
      row.classList.remove("has-open");
    }

    issues.forEach(function (i) {
      var cover = i.querySelector(".pv-fp-cover");
      i.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch" && !narrow.matches) open(i); });
      i.addEventListener("pointerleave", function (e) { if (e.pointerType !== "touch" && i.classList.contains("is-open")) close(); });
      i.addEventListener("focusin", function () {
        if (!narrow.matches && i.querySelector(":focus-visible")) open(i);
      });
      i.addEventListener("focusout", function (e) { if (!i.contains(e.relatedTarget) && lastPointer !== "touch") close(); });
      cover.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (narrow.matches) { e.preventDefault(); tray(i, cover); }
        else if (lastPointer === "touch" && !i.classList.contains("is-open")) { e.preventDefault(); open(i); }
      });
    });

    document.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch" && !row.contains(e.target)) close();
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });

    if (chips) {
      var buttons = all(chips, "button");
      buttons.forEach(function (b) {
        if (!chosen(b.getAttribute("data-show")).length) b.hidden = true;
        b.addEventListener("click", function () {
          buttons.forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
          lay(b.getAttribute("data-show"));
          row.scrollLeft = 0;
        });
      });
      chips.hidden = false;
      lay("all");
    } else fit();

    window.addEventListener("resize", soonAfter(function () { close(); fit(); }, 120));
    window.addEventListener("load", fit);
  }

  // The card on a narrow screen: in the middle, in a layer of its own
  function tray(issue, back) {
    var card = issue.querySelector(".pv-fp-card").cloneNode(true);
    all(card, "[tabindex]").forEach(function (a) { a.removeAttribute("tabindex"); });
    var shut = el("button", { type: "button", class: "pv-fp-close", "aria-label": "Close" }, ["×"]);
    var holder = el("div", { class: issue.className + " is-open" }, [card, shut]);
    var layer = el("div", { class: "pv-fp-tray", role: "dialog", "aria-modal": "true", "aria-label": back.getAttribute("aria-label") }, [holder]);

    function away() {
      document.removeEventListener("keydown", keys, true);
      document.body.classList.remove("pv-fp-shut");
      layer.remove();
      back.focus({ preventScroll: true });
    }

    function keys(e) {
      if (e.key === "Escape") { e.preventDefault(); away(); return; }
      if (e.key !== "Tab") return;
      var stops = all(layer, "a[href], button"), first = stops[0], last = stops[stops.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    layer.addEventListener("click", function (e) { if (!holder.contains(e.target)) away(); });
    shut.addEventListener("click", away);
    document.addEventListener("keydown", keys, true);
    (document.querySelector("main.content") || document.body).appendChild(layer);
    document.body.classList.add("pv-fp-shut");
    // the layer first stands there unseen, then it comes in
    window.requestAnimationFrame(function () { layer.classList.add("is-in"); shut.focus({ preventScroll: true }); });
  }

  // ------------------------------------------------------------ Commentary: the list is the control

  function pieces() {
    var band = document.querySelector(".pv-fp-commentary");
    if (!band) return;
    var rows = all(band, ".pv-fp-row"), say = band.querySelector(".pv-fp-say"), by = band.querySelector(".pv-fp-by");
    var left = band.querySelector(".pv-fp-left");
    if (!rows.length || !by) return;
    function put(a) {
      say.textContent = a.getAttribute("data-say");
      by.querySelector("b").textContent = a.getAttribute("data-author");
      by.querySelector("span").textContent = a.querySelector("b").textContent;
    }
    // On a narrow screen a tapped piece shows its sentence under its own title,
    // so the words above the list stay as they are.
    function pick(a) {
      if (narrow.matches) return;
      rows.forEach(function (r) { r.classList.toggle("is-on", r === a); });
      put(a);
    }
    // The band is as high as its longest sentence needs: nothing below it moves
    function measure() {
      var on = band.querySelector(".pv-fp-row.is-on") || rows[0], most = 0;
      left.style.minHeight = "";
      if (narrow.matches) return;
      rows.forEach(function (a) {
        put(a);
        most = Math.max(most, left.lastElementChild.getBoundingClientRect().bottom - left.getBoundingClientRect().top);
      });
      put(on);
      left.style.minHeight = Math.ceil(most) + "px";
    }
    rows.forEach(function (a) {
      a.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") pick(a); });
      a.addEventListener("focus", function () { pick(a); });
      a.addEventListener("click", function (e) {
        // A finger first shows a piece's sentence, and a second tap opens the piece
        if (lastPointer !== "touch" || a.classList.contains("is-tapped")) return;
        e.preventDefault();
        rows.forEach(function (r) { r.classList.toggle("is-tapped", r === a); });
        pick(a);
      });
    });
    steady(measure);
  }

  // ------------------------------------------------------------ the Monitor: the dots and the reading box

  function dots() {
    all(document, ".pv-fp-regions").forEach(function (table) {
      var part = table.parentNode, box = part.querySelector(".pv-fp-reading");
      var links = all(table, "li a");

      function put(a) {
        var words = a.querySelector(".pv-fp-item");
        box.querySelector(".is-meta").textContent = words.querySelector("small").textContent;
        box.querySelector(".is-title").textContent = words.querySelector("span").textContent;
      }

      function read(a) {
        links.forEach(function (l) { l.classList.toggle("is-on", l === a); });
        if (!box) return;
        setRegion(box, regionOf(a.closest(".pv-fp-region")));
        put(a);
      }

      // The box is as high as its longest item needs, so that nothing on the
      // page moves while the mouse goes from dot to dot.
      function measure() {
        if (!box || !links.length || narrow.matches) return;
        var on = table.querySelector("li a.is-on") || links[0], most = 0;
        box.style.minHeight = "";
        links.forEach(function (a) { put(a); most = Math.max(most, box.offsetHeight); });
        put(on);
        box.style.minHeight = most + "px";
      }

      links.forEach(function (a) {
        a.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch" && !narrow.matches) read(a); });
        // Only the keyboard reads a dot by reaching it. A tap reaches the dot too, in some
        // browsers, a moment before it counts as a click: the item would then be "shown"
        // already, and the first tap would open it at once.
        a.addEventListener("focus", function () { if (!narrow.matches && byKeyboard(a)) read(a); });
        a.addEventListener("click", function (e) {
          // A finger first shows the item in the box, and a second tap opens it
          if (lastPointer === "touch" && !narrow.matches && !a.classList.contains("is-on")) { e.preventDefault(); read(a); }
        });
      });
      if (links.length) read(links[0]);
      steady(measure);

      // Narrower than 992 pixels: a region opens into the list of its items
      function names() {
        all(table, ".pv-fp-region").forEach(function (r) {
          var name = r.querySelector(".pv-fp-region-name"), has = !!r.querySelector("li");
          if (narrow.matches && has) {
            name.setAttribute("role", "button");
            name.tabIndex = 0;
            name.setAttribute("aria-expanded", r.classList.contains("is-wide") ? "true" : "false");
          } else {
            ["role", "tabindex", "aria-expanded"].forEach(function (k) { name.removeAttribute(k); });
            r.classList.remove("is-wide");
          }
        });
      }
      function toggle(name) {
        var r = name.closest(".pv-fp-region"), wide = !r.classList.contains("is-wide");
        r.classList.toggle("is-wide", wide);
        name.setAttribute("aria-expanded", wide ? "true" : "false");
      }
      table.addEventListener("click", function (e) {
        var name = e.target.closest('.pv-fp-region-name[role="button"]');
        if (name) toggle(name);
      });
      table.addEventListener("keydown", function (e) {
        var name = e.target.closest && e.target.closest('.pv-fp-region-name[role="button"]');
        if (name && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(name); }
      });
      names();
      if (narrow.addEventListener) narrow.addEventListener("change", names); else narrow.addListener(names);
    });
  }

  // ------------------------------------------------------------ the two charts of dots

  function charts() {
    all(document, ".pv-fp-chart").forEach(function (chart) {
      var plot = chart.querySelector(".pv-fp-plot"), links = all(plot, ".pv-fp-cols a");
      if (!links.length) return;

      // One stop for the keyboard; the arrows go from year to year
      function go(i) {
        links.forEach(function (a, k) { a.tabIndex = k === i ? 0 : -1; });
        links[i].focus({ preventScroll: true });
      }
      plot.addEventListener("keydown", function (e) {
        var i = links.indexOf(document.activeElement);
        var to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, PageUp: i + 10, PageDown: i - 10, Home: 0, End: links.length - 1 }[e.key];
        if (to === undefined || i < 0) return;
        e.preventDefault();
        go(Math.max(0, Math.min(links.length - 1, to)));
      });
      firstTap(links);

      // The dots rise once. A chart that is in view already just stands there.
      if (calm.matches || !("IntersectionObserver" in window) || plot.getBoundingClientRect().top < window.innerHeight) return;
      plot.classList.add("is-waiting");
      var watch = new IntersectionObserver(function (seen) {
        seen.forEach(function (s) {
          if (!s.isIntersecting) return;
          watch.disconnect();
          plot.classList.remove("is-waiting");
        });
      }, { threshold: 0.25 });
      watch.observe(plot);
    });
  }

  // ------------------------------------------------------------ the screens of the Workspace

  function screens() {
    all(document, ".pv-fp-screens").forEach(function (group) {
      firstTap(all(group, ".pv-fp-screen"), function (on) { group.classList.toggle("has-open", on); });
    });
  }

  // ------------------------------------------------------------ the Monitor's front: the months
  //
  // Everything that belongs to one month carries its mark (data-month). A button
  // shows the parts of its month and puts those of the others away ("is-off").

  function months() {
    var around = document.querySelector(".pv-mo-around");
    if (!around) return;
    var pick = around.querySelector(".pv-mo-pick"), buttons = all(pick, "button");
    var world = around.querySelector(".pv-mo-world"), lists = all(around, ".pv-fp-lit");
    var parts = all(document, "main.content [data-month]");
    var links = {}, ever = {}, now = "";
    lists.forEach(function (l) {
      var m = links[l.getAttribute("data-month")] = {};
      if (!l.classList.contains("is-off")) now = l.getAttribute("data-month");
      all(l, "a").forEach(function (a, i) {
        a.tabIndex = i ? -1 : 0;
        m[a.getAttribute("data-c")] = a;
        ever[a.getAttribute("data-c")] = true;
      });
    });

    function month() { return buttons.filter(function (b) { return b.getAttribute("data-show") === now; })[0].textContent; }

    var card = countryBox(world, world.querySelector(".pv-fp-land"), {
      ever: Object.keys(ever),
      lit: function (iso) { return !!links[now][iso]; },
      about: function (iso) {
        var a = links[now][iso], words = all(a, "span");
        return {
          name: a.querySelector("b").textContent, who: month() + " · " + words[0].textContent, says: words[1].textContent,
          href: a.getAttribute("href"), region: a.getAttribute("data-r"), x: +a.getAttribute("data-x"), y: +a.getAttribute("data-y")
        };
      },
      lists: lists
    });

    // The two names stand beside their countries. Each takes the side where it
    // stays on the screen, covers neither the other name, nor the name of the month,
    // nor the ring of another country, and hides as few lit countries as it can. Of
    // two such sides the first one counts.
    function settle() {
      var w = world.getBoundingClientRect(), group = around.querySelector(".pv-mo-marks:not(.is-off)");
      var names = all(group, ".pv-mo-mark > p"), taken = [around.querySelector(".pv-mo-when").getBoundingClientRect()];
      var rings = all(group, ".pv-mo-mark"), reach = parseFloat(window.getComputedStyle(rings[0] || group, "::before").width) / 2 || 0;
      function meets(a, b) { return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }
      names.forEach(function (p) {
        var own = p.parentNode, best = "", least = Infinity;
        function stand(way) {
          own.classList.remove("to-left", "to-mid", "to-top", "to-foot");
          way.split(" ").forEach(function (c) { if (c) own.classList.add(c); });
          return p.getBoundingClientRect();
        }
        ["", "to-left", "to-top", "to-foot", "to-mid to-top", "to-mid to-foot", "to-left to-top", "to-left to-foot"].forEach(function (way) {
          var r = stand(way), costs = card.hidden(r);
          if (r.left < w.left + 4 || r.right > w.right - 4) costs += 10000;
          taken.forEach(function (t) { if (meets(r, t)) costs += 100; });
          rings.forEach(function (o) {
            var c = o.getBoundingClientRect();
            if (o !== own && meets(r, { left: c.left - reach, right: c.left + reach, top: c.top - reach, bottom: c.top + reach })) costs += 10;
          });
          if (costs < least) { least = costs; best = way; }
        });
        taken.push(stand(best));
      });
    }

    function show(m) {
      now = m;
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-show") === m ? "true" : "false"); });
      parts.forEach(function (p) { p.classList.toggle("is-off", p.getAttribute("data-month") !== m); });
      card.again();
      settle();
    }

    buttons.forEach(function (b) { b.addEventListener("click", function () { show(b.getAttribute("data-show")); }); });
    pick.hidden = buttons.length < 2;
    steady(function () {
      settle();
      // on a narrow screen the months scroll sideways: the chosen one is in view
      var b = buttons.filter(function (x) { return x.getAttribute("aria-pressed") === "true"; })[0];
      if (b && pick.scrollWidth > pick.clientWidth) pick.scrollLeft = b.offsetLeft - pick.offsetLeft - (pick.clientWidth - b.offsetWidth) / 2;
    });

    // The rings around the countries with most items go out when the map is seen
    if ("IntersectionObserver" in window) {
      var watch = new IntersectionObserver(function (seen) {
        if (!seen.some(function (s) { return s.isIntersecting; })) return;
        watch.disconnect();
        world.classList.add("is-seen");
      }, { threshold: 0.4 });
      watch.observe(world);
    }
  }

  // ---- the six regions: a finger on a wide screen first brings a region forward

  function tiles() {
    all(document, ".pv-mo-tiles").forEach(function (group) {
      firstTap(all(group, ".pv-mo-go"), function (on, a) {
        group.classList.toggle("has-open", on);
        all(group, ".pv-mo-tile").forEach(function (t) { t.classList.toggle("is-on", on && t.contains(a)); });
      });
    });
  }

  // ---- the overview of the newest issue. In the page stands a plain link to the
  // file; this makes it a button that plays it. A file that cannot be played here
  // gives the plain link back.

  function listen() {
    var bar = document.querySelector(".pv-mo-listen"), link = bar && bar.querySelector(".pv-mo-play");
    if (!link || !window.Audio) return;
    var waves = all(bar, ".pv-mo-wave i"), says = link.getAttribute("aria-label"), audio = null;
    var button = el("button", { type: "button", class: "pv-mo-play", "aria-label": says });
    button.innerHTML = link.innerHTML;
    waves.forEach(function (w, i) { w.style.setProperty("--i", i); });

    function draw() {
      var on = !!audio && !audio.paused && !audio.ended, at = audio && audio.duration ? audio.currentTime / audio.duration : 0;
      button.classList.toggle("is-playing", on);
      button.setAttribute("aria-label", on ? "Pause the overview" : says);
      button.querySelector("path").setAttribute("d", on ? "M1 1h3.5v12h-3.5zM7.5 1h3.5v12h-3.5z" : "M0 0l12 7-12 7z");
      bar.classList.toggle("is-heard", at > 0 && !audio.ended);
      waves.forEach(function (w, i) { w.classList.toggle("is-past", (i + 0.5) / waves.length <= at); });
    }

    function giveBack() {
      if (!button.parentNode) return;
      var held = document.activeElement === button;
      audio = null;
      draw();
      button.parentNode.replaceChild(link, button);
      if (held) link.focus();
    }

    button.addEventListener("click", function () {
      if (!audio) {
        audio = new Audio(link.href);
        ["play", "playing", "pause", "ended", "timeupdate"].forEach(function (k) { audio.addEventListener(k, function () { if (audio) draw(); }); });
        audio.addEventListener("error", giveBack);
      }
      if (!audio.paused) { audio.pause(); return; }
      var begun = audio.play();
      if (begun && begun.catch) begun.catch(function (e) { if (e && e.name !== "AbortError") giveBack(); });
    });
    link.parentNode.replaceChild(button, link);
  }

  // A finger has no "under the mouse": the first tap on a link shows what the
  // mouse would show, a second tap on the same one opens it. A tap elsewhere
  // puts it back. (On a narrow screen the Workspace's one screen shows its
  // words at once, so it opens at the first tap.)
  function firstTap(links, tell) {
    function put(a) {
      links.forEach(function (l) { l.classList.toggle("is-on", l === a); });
      if (tell) tell(!!a, a);
    }
    links.forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (lastPointer !== "touch" || a.classList.contains("is-on")) return;
        if (tell && narrow.matches) return;
        e.preventDefault();
        put(a);
      });
    });
    document.addEventListener("pointerdown", function (e) {
      if (!links.some(function (l) { return l.contains(e.target); })) put(null);
    });
  }

  // Whether a part was reached with the keyboard, not with the mouse or a finger. A
  // browser that cannot say (before 2022) is taken at its word that it was reached.
  function byKeyboard(node) {
    try { return node.matches(":focus-visible"); } catch (e) { return true; }
  }

  function soonAfter(f, ms) {
    var t;
    return function () { window.clearTimeout(t); t = window.setTimeout(f, ms); };
  }

  // Measures a part now, when the letters have come, and when the window changes
  function steady(measure) {
    measure();
    window.addEventListener("resize", soonAfter(measure, 150));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  }

  map();
  count();
  shelves();
  pieces();
  dots();
  charts();
  screens();
  months();
  tiles();
  listen();
})();
