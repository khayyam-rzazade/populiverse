/* PopuliVerse Commentary: the two "copy" buttons under an issue, on the section's
 * own page. The covers of the pieces and their cards are the work of front.js.
 *
 * The citation and the BibTeX entry stand ready in each button (data-copy),
 * written by scripts/make_front.py. Without this file the citation can still be
 * read and marked by hand, and the buttons stay hidden.
 */
(function () {
  "use strict";

  function copy(text, button) {
    var label = button.getAttribute("data-label") || button.textContent;
    button.setAttribute("data-label", label);
    function done(ok) {
      button.textContent = ok ? "Copied" : "Could not copy";
      window.setTimeout(function () { button.textContent = label; }, 2000);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      return;
    }
    try {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(area);
      done(ok);
    } catch (e) {
      done(false);
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll(".pv-cm-copy button[data-copy]"), function (button) {
    button.hidden = false;
    button.setAttribute("aria-live", "polite");
    button.addEventListener("click", function () { copy(button.getAttribute("data-copy"), button); });
  });
})();
