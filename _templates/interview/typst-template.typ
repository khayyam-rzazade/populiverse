// ===========================================================================
// PopuliVerse Interviews: the look of the PDF of a Talk and of a Field
// Interview (the Edition look in print, with one colour for each of the two).
//
// The site makes the PDF by itself whenever it builds the page. To change a
// colour, a size or a margin for every future PDF, change it once here.
// ===========================================================================

// ---- colours (the same as on the web pages, interviews/interviews.css)
#let ink = rgb("#111111")       // text
#let muted = rgb("#4A4A4A")     // secondary text
#let hairline = rgb("#D9D9D6")  // thin dividing lines
#let talk-colour = rgb("#76465F")   // PopuliVerse Talks: plum
#let talk-tint = rgb("#F4EEF1")
#let field-colour = rgb("#33605F")  // Field Interviews: teal
#let field-tint = rgb("#EBF1F0")
#let wordmark = [Populi#emph[Verse]]

// the colour of this PDF, set once by pv-interview below
#let pv-colour = state("pv-colour", talk-colour)
#let pv-tint = state("pv-tint", talk-tint)

// ---- the pieces the text uses

// How the interview came about: a tinted panel with a bar in the colour.
#let pv-story(body) = context block(
  width: 100%,
  fill: pv-tint.get(),
  stroke: (left: 2.5pt + pv-colour.get()),
  inset: (left: 12pt, right: 12pt, top: 10pt, bottom: 10pt),
  spacing: 1.4em,
  body,
)

// The answer to the last question: larger, in the colour.
#let pv-last(body) = context block(
  width: 100%,
  inset: (left: 14pt, top: 2pt, bottom: 2pt),
  stroke: (left: 2.5pt + pv-colour.get()),
  spacing: 1.4em,
  text(size: 13pt, fill: pv-colour.get(), style: "italic", body),
)

// Whose views these are.
#let pv-views(body) = {
  v(1.6em)
  line(length: 100%, stroke: 0.5pt + hairline)
  v(0.2em)
  text(size: 8.4pt, fill: muted, style: "italic", body)
}

// The name of a citation style, before a reference.
#let pv-cite-style(body) = text(size: 7pt, tracking: 0.08em, fill: muted, upper(body) + h(0.5em))

// How to cite.
#let pv-cite-box(body) = context block(
  width: 100%,
  breakable: false,
  spacing: 1.4em,
  inset: (left: 12pt, right: 12pt, top: 9pt, bottom: 10pt),
  stroke: 0.5pt + hairline,
  {
    text(size: 7.4pt, tracking: 0.09em, fill: pv-colour.get(), upper[How to cite])
    v(-0.2em)
    set par(justify: false)
    text(size: 8.6pt, body)
  },
)

// ---- the whole PDF
#let pv-interview(
  kind: "talk",
  kicker: none,
  title: none,
  subtitle: none,
  facts: (),
  running: none,
  author: none,
  date: none,
  body,
) = {
  let colour = if kind == "talk" { talk-colour } else { field-colour }
  let tint = if kind == "talk" { talk-tint } else { field-tint }

  set document(title: title, author: author, date: date)
  set page(
    paper: "a4",
    margin: (top: 30mm, bottom: 30mm, left: 35mm, right: 35mm),
    header-ascent: 11mm,
    footer-descent: 12mm,
    // the running head, from the second page on
    header: context {
      if here().page() > 1 {
        set text(size: 7.5pt, fill: muted)
        grid(columns: (1fr, auto), running, kicker)
        v(-5pt)
        line(length: 100%, stroke: 0.5pt + hairline)
      }
    },
    footer: context align(center, text(size: 8pt, fill: muted, str(here().page()))),
  )
  set text(font: "Libre Baskerville", size: 9.4pt, fill: ink, lang: "en", region: "GB", hyphenate: true)
  set par(justify: true, leading: 0.74em, spacing: 1.05em, first-line-indent: 0pt)

  pv-colour.update(colour)
  pv-tint.update(tint)

  // In the PDF the name of a part is a heading of the first level and a
  // question is a heading of the second level (one level up from the page).
  // the name of a part: small capitals in the colour, over a thin line
  show heading.where(level: 1): it => {
    v(1.5em)
    block(below: 0.9em, breakable: false, {
      text(size: 8pt, weight: "regular", tracking: 0.1em, fill: colour, upper(it.body))
      v(-0.55em)
      line(length: 100%, stroke: 0.5pt + colour)
    })
  }
  // a question
  show heading.where(level: 2): it => block(
    above: 1.5em, below: 0.75em, breakable: false,
    text(size: 10.4pt, weight: "bold", fill: colour, it.body),
  )
  show heading.where(level: 3): it => block(
    above: 1.2em, below: 0.6em,
    text(size: 9.4pt, weight: "bold", it.body),
  )
  show link: it => text(fill: colour, it)
  show quote.where(block: true): it => block(
    inset: (left: 12pt), stroke: (left: 1pt + hairline), it.body,
  )

  // ---- the head of the first page
  block(width: 100%, fill: colour, inset: (x: 12pt, y: 8pt), spacing: 0pt,
    text(size: 8pt, tracking: 0.12em, fill: white, upper(kicker)))
  v(1.6em)
  {
    set par(justify: false, leading: 0.55em)
    text(size: 21pt, hyphenate: false, title)
    if subtitle != none {
      v(-0.2em)
      text(size: 11.5pt, style: "italic", fill: colour, subtitle)
    }
  }
  v(1.1em)
  if facts.len() > 0 {
    set text(size: 8.4pt)
    set par(justify: false, leading: 0.6em)
    line(length: 100%, stroke: 0.5pt + hairline)
    v(-0.5em)
    grid(
      columns: (30mm, 1fr),
      row-gutter: 0pt,
      ..facts.map(f => (
        grid.cell(inset: (y: 5.5pt), stroke: (bottom: 0.5pt + hairline), text(fill: muted, f.at(0))),
        grid.cell(inset: (y: 5.5pt), stroke: (bottom: 0.5pt + hairline), f.at(1)),
      )).flatten()
    )
  }
  v(0.6em)

  body
}
