-- ===========================================================================
-- PopuliVerse Interviews: the page of a Talk and the page of a Field Interview.
--
-- This file turns the plain text of one interview into its web page and its
-- PDF: the line above the title, the facts under it, the fixed headings, the
-- line on whose views these are, and the "How to cite" box.
--
-- It only acts on a page whose header has the line "talk:" (a PopuliVerse
-- Talk) or the line "field-interview:" (a Field Interview). Every other page
-- of the site passes through untouched.
--
-- WHAT IS FIXED HERE, so that every Talk is built the same way:
--   the five headings of a Talk, in this order, and the words of the three
--   questions asked of everyone and of the last question. Whatever is typed in
--   the text under those headings, the page shows the words written below.
-- ===========================================================================

local SITE = "https://populiverse.com"
local EDITOR = "Khayyam RZAZADE"        -- as the site writes the name
local EDITOR_CITE = "Khayyam Rzazade"   -- as a reference writes it

-- The five parts of a Talk, in order.
local TALK_PARTS = {
  { class = "pv-iv-story", title = "How This Talk Came About" },
  { class = "pv-iv-talk",  title = "The Talk" },
  { class = "pv-iv-three", title = "Three Questions for Everyone" },
  { class = "pv-iv-last",  title = "One Last Question" },
  { class = "pv-iv-bio",   title = "About the Guest" },
}
-- The three questions asked of every guest, always in these words.
local THREE = {
  "What have you changed your mind about?",
  "Where do you disagree with most of the field?",
  "What should someone start studying tomorrow?",
}
-- The question that closes every Talk.
local LAST = "Populism in one sentence?"

-- The two parts every Field Interview has. More parts may follow them.
local FIELD_PARTS = {
  { class = "pv-iv-story", title = "Context" },
  { class = "pv-iv-talk",  title = "The Interview" },
}

local MONTHS = { "January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December" }

-- ---------------------------------------------------------------- small tools

local function str(v)
  if v == nil then return "" end
  if type(v) == "string" then return v end
  if type(v) == "boolean" then return v and "true" or "" end
  return pandoc.utils.stringify(v)
end

local function trim(s) return (s:gsub("^%s+", ""):gsub("%s+$", "")) end

local function esc(s)
  s = tostring(s or "")
  s = s:gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;"):gsub('"', "&quot;")
  return s
end

-- "PopuliVerse" with Verse in italics, in a piece of HTML.
local function wordmark(s) return (s:gsub("PopuliVerse", "Populi<em>Verse</em>")) end

-- A piece of text made safe for Typst.
local function tesc(s)
  s = tostring(s or "")
  return (s:gsub("([\\#%$%*_`<>@%[%]~])", "\\%1"))
end

-- A string for a JavaScript or JSON value.
local function js(s)
  s = tostring(s or "")
  s = s:gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n"):gsub("</", "<\\/")
  return '"' .. s .. '"'
end

-- "2027-01-25" becomes 25 January 2027 (and its three numbers).
local function read_date(s)
  local y, m, d = s:match("^(%d%d%d%d)%-(%d%d)%-(%d%d)")
  if not y then return nil end
  return { y = tonumber(y), m = tonumber(m), d = tonumber(d),
           long = tonumber(d) .. " " .. MONTHS[tonumber(m)] .. " " .. y }
end

-- "Luca Manucci" becomes "Manucci, Luca". The last word is taken as the
-- surname, so a surname of more than one word ("Rovira Kaltwasser", "de la
-- Torre") is given in the header as a reference writes it, in the line
-- "guest-cite" or "interviewer-cite", and that is taken as it is.
local function inverted(name, given)
  if given and given ~= "" then return given end
  local first, last = name:match("^(.+)%s+(%S+)$")
  if not first then return name end
  return last .. ", " .. first
end

local function read_file(path)
  local f = io.open(path, "r")
  if not f then return nil end
  local s = f:read("a")
  f:close()
  return s
end

-- The folder of the site, and the address of this page on it.
local function project_dir()
  if quarto and quarto.project and quarto.project.directory then
    return quarto.project.directory
  end
  return "."
end

local function page_address()
  local input = quarto.doc.input_file or ""
  local root = project_dir()
  local rel = input
  if input:sub(1, #root) == root then rel = input:sub(#root + 2) end
  rel = rel:gsub("\\", "/")
  local dir = rel:match("^(.*)/[^/]*$") or ""
  return SITE .. "/" .. dir .. "/", dir
end

-- "../" as many times as the page is folders deep, to reach the top folder.
local function up(dir)
  local n = 0
  for _ in dir:gmatch("[^/]+") do n = n + 1 end
  return string.rep("../", n)
end

-- The names of the Library's tags, read from library/taxonomy.yml.
local function library_labels()
  local labels = {}
  local text = read_file(project_dir() .. "/library/taxonomy.yml")
  if not text then return labels end
  local tag = nil
  for line in text:gmatch("[^\n]+") do
    -- a tag written on one line with its name (the countries)
    local it, il = line:match('tag:%s*"([^"]+)",%s*label:%s*"([^"]+)"')
    if it then labels[it] = il end
    local t = line:match('^%s*%-%s*tag:%s*"([^"]+)"')
    if t then tag = t end
    local l = line:match('^%s*label:%s*"([^"]+)"')
    if l and tag then labels[tag] = l; tag = nil end
  end
  return labels
end

-- A list from the header (or one value) as a list of strings.
local function list_of(v)
  local out = {}
  if v == nil then return out end
  if type(v) == "table" and v.t == nil and #v > 0 and pandoc.utils.type(v) == "List" then
    for _, item in ipairs(v) do
      local s = trim(str(item))
      if s ~= "" then out[#out + 1] = s end
    end
  else
    local s = trim(str(v))
    if s ~= "" then out[#out + 1] = s end
  end
  return out
end

local problems = {}
local function problem(text)
  problems[#problems + 1] = text
  io.stderr:write("\nINTERVIEW PAGE, PLEASE CHECK: " .. text .. "\n")
end

-- ------------------------------------------------------------ the fixed parts

-- Gives the headings of the page their fixed words and their classes.
local function fix_headings(blocks, parts, kind)
  local out = pandoc.List()
  local part = 0
  local current = nil
  local three, last = 0, 0
  for _, b in ipairs(blocks) do
    if b.t == "Header" and b.level == 2 then
      part = part + 1
      local p = parts[part]
      if p then
        current = p.class
        b.content = pandoc.Inlines(pandoc.Str(p.title))
        b.identifier = p.title:lower():gsub("[^%a%d]+", "-"):gsub("%-$", "")
        b.classes = pandoc.List({ p.class })
      else
        current = "more"
        if kind == "talk" then
          problem("a Talk has five parts. This one has a sixth heading: \"" ..
                  pandoc.utils.stringify(b.content) .. "\".")
        end
      end
      out:insert(b)
    elseif b.t == "Header" and b.level == 3 and kind == "talk" and current == "pv-iv-three" then
      three = three + 1
      if THREE[three] then
        b.content = pandoc.Inlines(pandoc.Str(THREE[three]))
        b.identifier = "question-" .. three
        b.classes = pandoc.List({ "pv-iv-fixed" })
      end
      out:insert(b)
    elseif b.t == "Header" and b.level == 3 and kind == "talk" and current == "pv-iv-last" then
      last = last + 1
      b.content = pandoc.Inlines(pandoc.Str(LAST))
      b.identifier = "last-question"
      b.classes = pandoc.List({ "pv-iv-fixed" })
      out:insert(b)
    elseif b.t == "Header" and b.level == 3 and current == "pv-iv-talk" then
      b.classes = pandoc.List({ "pv-iv-q" })
      out:insert(b)
    else
      out:insert(b)
    end
  end
  if kind == "talk" then
    if part < #parts then
      problem("a Talk has five parts, each under a heading with two # signs. This one has " .. part .. ".")
    end
    if three ~= 3 then
      problem("\"Three Questions for Everyone\" needs three questions, each under a heading with three # signs. This one has " .. three .. ".")
    end
    if last ~= 1 then
      problem("\"One Last Question\" needs one heading with three # signs above the answer. This one has " .. last .. ".")
    end
  elseif part < #parts then
    problem("a Field Interview starts with two parts, \"Context\" and \"The Interview\", each under a heading with two # signs.")
  end
  return out
end

-- ------------------------------------------------------------------ the page

function Pandoc(doc)
  local meta = doc.meta
  local kind = nil
  if meta["talk"] ~= nil then kind = "talk"
  elseif meta["field-interview"] ~= nil then kind = "field" end
  if not kind then return nil end

  local html = quarto.doc.is_format("html")
  local typst = quarto.doc.is_format("typst")
  local address, dir = page_address()
  local top = up(dir)

  -- ---- the facts of the header
  local number = trim(str(kind == "talk" and meta["talk"] or meta["field-interview"]))
  local title = trim(str(meta["title"]))
  local date = read_date(trim(str(meta["date"])))
  local doi = trim(str(meta["doi"]))
  local pdf = trim(str(meta["pdf"]))
  local year = date and tostring(date.y) or ""
  local series = kind == "talk" and "PopuliVerse Talks" or "PopuliVerse Field Interviews"
  local kicker = (kind == "talk" and "PopuliVerse Talks" or "Field Interviews") ..
                 (number ~= "" and (" · No. " .. number) or "")

  local person, person_line, person_orcid, person_cite, subtitle
  if kind == "talk" then
    person = trim(str(meta["guest"]))
    person_line = trim(str(meta["guest-line"]))
    person_orcid = trim(str(meta["guest-orcid"]))
    person_cite = trim(str(meta["guest-cite"]))
    subtitle = "A Talk with " .. person
    if person == "" then problem("the header has no guest (the line \"guest:\").") end
  else
    person = trim(str(meta["interviewer"]))
    person_line = trim(str(meta["interviewer-line"]))
    person_orcid = trim(str(meta["interviewer-orcid"]))
    person_cite = trim(str(meta["interviewer-cite"]))
    subtitle = "An interview by " .. person
    if person == "" then problem("the header has no interviewer (the line \"interviewer:\").") end
  end

  local interviewee = trim(str(meta["interviewee"]))
  local when_where = trim(str(meta["interview-date"]))
  local place = trim(str(meta["interview-place"]))
  if place ~= "" then when_where = (when_where ~= "" and (when_where .. ", ") or "") .. place end
  local original_language = trim(str(meta["original-language"]))
  local original_file = trim(str(meta["original-file"]))
  local paper = trim(str(meta["paper"]))
  local paper_link = trim(str(meta["paper-link"]))
  local library_link = trim(str(meta["library-link"]))
  local tags = list_of(meta["library-tags"])
  local licence = trim(str(meta["licence"]))
  if licence == "" then licence = "CC BY 4.0" end

  -- ---- the reference, in words and as BibTeX
  -- A published interview is cited in two ways, by the style a reader writes
  -- in. In Chicago style (which the APSA style follows) the person interviewed
  -- comes first, with "Interview by" after the title. In APA style the
  -- interviewer is the author and the person interviewed is named with the
  -- title. A Talk shows both, so each reader finds the form of their style.
  local cite_plain, cite_html, bibtex
  local cite2_plain, cite2_html = nil, nil
  local where = doi ~= "" and ("https://doi.org/" .. doi) or address
  local no = number ~= "" and (" " .. number) or ""
  if kind == "talk" then
    cite_plain = inverted(person, person_cite) .. ". " .. year .. ". “" .. title .. ".” Interview by " ..
                 EDITOR_CITE .. ". " .. series .. no .. ". " .. where .. "."
    cite_html = esc(inverted(person, person_cite)) .. ". " .. year .. ". “" .. esc(title) .. ".” Interview by " ..
                EDITOR_CITE .. ". <em>" .. series .. "</em>" .. no .. ". " .. esc(where) .. "."
    local apa_no = number ~= "" and (", " .. number) or ""
    cite2_plain = "Rzazade, K. (" .. year .. "). " .. title .. " [Interview with " .. person .. "]. " ..
                  series .. apa_no .. ". " .. where
    cite2_html = "Rzazade, K. (" .. year .. "). " .. esc(title) .. " [Interview with " .. esc(person) ..
                 "]. <em>" .. series .. "</em>" .. apa_no .. ". " .. esc(where)
    bibtex = "@misc{populiverse_talks_" .. number:gsub("[^%w]", "_") .. ",\n" ..
             "  author = {" .. inverted(EDITOR_CITE) .. " and " .. inverted(person, person_cite) .. "},\n" ..
             "  title = {" .. title .. "},\n" ..
             "  year = {" .. year .. "},\n" ..
             "  howpublished = {{PopuliVerse} Talks" .. (number ~= "" and (", no. " .. number) or "") .. "},\n" ..
             "  note = {Interview with " .. person .. ", by " .. EDITOR_CITE .. "},\n" ..
             (doi ~= "" and ("  doi = {" .. doi .. "},\n") or "") ..
             "  url = {" .. address .. "}\n}\n"
  else
    cite_plain = inverted(person, person_cite) .. ". " .. year .. ". “" .. title .. ".” " .. series .. no .. ". " .. where .. "."
    cite_html = esc(inverted(person, person_cite)) .. ". " .. year .. ". “" .. esc(title) .. ".” <em>" .. series ..
                "</em>" .. no .. ". " .. esc(where) .. "."
    bibtex = "@misc{populiverse_field_interviews_" .. number:gsub("[^%w]", "_") .. ",\n" ..
             "  author = {" .. inverted(person, person_cite) .. "},\n" ..
             "  title = {" .. title .. "},\n" ..
             "  year = {" .. year .. "},\n" ..
             "  howpublished = {{PopuliVerse} Field Interviews" .. (number ~= "" and (", no. " .. number) or "") .. "},\n" ..
             (doi ~= "" and ("  doi = {" .. doi .. "},\n") or "") ..
             "  url = {" .. address .. "}\n}\n"
  end

  local views = kind == "talk"
    and "The views in this Talk are the guest's own."
    or "The views in this interview are the interviewee's own. Publishing an interview here does not mean that PopuliVerse agrees with it. An interview is taken down if the interviewee asks."

  -- While the Interviews section is closed (the line "draft: true" in
  -- interviews/_metadata.yml), the live site builds this page without its
  -- text. There is nothing to lay out then.
  local has_heading = false
  for _, b in ipairs(doc.blocks) do
    if b.t == "Header" then has_heading = true end
  end
  if str(meta["draft"]) ~= "" and not has_heading then return nil end

  -- ---- the fixed headings
  doc.blocks = fix_headings(doc.blocks, kind == "talk" and TALK_PARTS or FIELD_PARTS, kind)

  -- ---- what the page hands to its template
  meta["subtitle"] = pandoc.MetaInlines(pandoc.Inlines(pandoc.Str(subtitle)))
  meta["pv-kind"] = kind
  meta["pv-kicker"] = kicker
  meta["pv-person"] = person
  meta["pv-person-line"] = person_line
  meta["pv-date-long"] = date and date.long or ""
  meta["pv-doi"] = doi
  meta["pv-licence"] = licence
  meta["pv-address"] = address
  meta["pv-cite"] = pandoc.MetaInlines(pandoc.Inlines(pandoc.Str(cite_plain)))
  meta["pv-views"] = views
  meta["pv-interviewee"] = interviewee
  meta["pv-when-where"] = when_where
  meta["pv-original-language"] = original_language
  meta["pv-paper"] = paper
  if date then
    meta["pv-date-y"] = tostring(date.y)
    meta["pv-date-m"] = tostring(date.m)
    meta["pv-date-d"] = tostring(date.d)
  end

  -- ================================================================== the PDF
  if typst then
    -- the story of the interview stands in a tinted panel, and the answer to
    -- the last question is set larger: both are wrapped for the PDF here
    local out = pandoc.List()
    local open = false
    local function close()
      if open then out:insert(pandoc.RawBlock("typst", "]")); open = false end
    end
    local in_last = false
    for _, b in ipairs(doc.blocks) do
      if b.t == "Header" and b.level == 2 then
        close()
        in_last = false
        out:insert(b)
        if b.classes:includes("pv-iv-story") then
          out:insert(pandoc.RawBlock("typst", "#pv-story["))
          open = true
        elseif b.classes:includes("pv-iv-last") then
          in_last = true
        end
      elseif b.t == "Header" and b.level == 3 and in_last then
        close()
        out:insert(b)
        out:insert(pandoc.RawBlock("typst", "#pv-last["))
        open = true
      else
        out:insert(b)
      end
    end
    close()
    out:insert(pandoc.RawBlock("typst", "#pv-views[" .. tesc(views) .. "]"))
    if cite2_plain then
      out:insert(pandoc.RawBlock("typst", "#pv-cite-box[#pv-cite-style[Chicago] " .. tesc(cite_plain) ..
                                 " \\ #v(0.2em) #pv-cite-style[APA] " .. tesc(cite2_plain) .. "]"))
    else
      out:insert(pandoc.RawBlock("typst", "#pv-cite-box[" .. tesc(cite_plain) .. "]"))
    end
    doc.blocks = out
    doc.meta = meta
    return doc
  end
  if not html then
    doc.meta = meta
    return doc
  end

  -- ============================================================= the web page
  local labels = library_labels()

  -- the line above the title, the title and the line under it
  local head = {}
  head[#head + 1] = '<header class="pv-iv-head">'
  head[#head + 1] = '<p class="pv-iv-kicker"><a href="../index.html">' .. wordmark(esc(kicker)) .. '</a></p>'
  head[#head + 1] = '<h1 class="title">' .. esc(title) .. '</h1>'
  head[#head + 1] = '<p class="pv-iv-with">' .. esc(subtitle) .. '</p>'
  head[#head + 1] = '</header>'

  -- anything wrong with the build of the page, said on the page itself
  if #problems > 0 then
    head[#head + 1] = '<div class="pv-iv-problem" role="alert"><p><strong>This page is not built as it should be.</strong></p><ul>'
    for _, p in ipairs(problems) do head[#head + 1] = "<li>" .. esc(p) .. "</li>" end
    head[#head + 1] = "</ul></div>"
  end

  -- the facts
  local facts = {}
  local function fact(label, value_html)
    if value_html and value_html ~= "" then
      facts[#facts + 1] = "<div><dt>" .. label .. "</dt><dd>" .. value_html .. "</dd></div>"
    end
  end
  local function person_html()
    local s = "<strong>" .. esc(person) .. "</strong>"
    if person_line ~= "" then s = s .. "<br>" .. esc(person_line) end
    if person_orcid ~= "" then
      s = s .. '<br><a href="https://orcid.org/' .. esc(person_orcid) .. '">ORCID ' .. esc(person_orcid) .. "</a>"
    end
    return s
  end
  if kind == "talk" then
    fact("Guest", person_html())
    fact("Asked by", '<a href="' .. top .. 'about/editor.html">' .. EDITOR .. "</a>")
  else
    fact("Interviewer", person_html())
    fact("Interviewee", esc(interviewee))
    fact("When and where", esc(when_where))
    if original_language ~= "" then
      local s = "English translation by the interviewer. The interview was held in " .. esc(original_language) .. "."
      if original_file ~= "" then
        s = s .. ' <a href="' .. esc(original_file) .. '">Open the original text</a>'
      end
      fact("Language", s)
    end
    if paper ~= "" then
      local s = esc(paper)
      if paper_link ~= "" then s = '<a href="' .. esc(paper_link) .. '">' .. s .. "</a>" end
      if library_link ~= "" then
        s = s .. ' <a class="pv-iv-inlib" href="' .. esc(library_link) .. '">In the Library</a>'
      end
      fact("Done for", s)
    end
    if #tags > 0 then
      local parts = {}
      for _, t in ipairs(tags) do
        local facet, value = t:match("^([%a]+):(.+)$")
        if facet then
          local label = labels[t]
          if not label then
            label = value:gsub("%-", " "):gsub("(%a)([%w]*)", function(a, b) return a:upper() .. b end)
          end
          parts[#parts + 1] = '<a class="pv-iv-tag" href="' .. top .. "library/index.html?" ..
                              esc(facet) .. "=" .. esc(value) .. '">' .. esc(label) .. "</a>"
        end
      end
      fact("In the Library under", table.concat(parts, " "))
    end
  end
  if date then fact("Published", date.long) end
  if doi ~= "" then fact("DOI", '<a href="https://doi.org/' .. esc(doi) .. '">' .. esc(doi) .. "</a>") end
  fact("Licence", '<a href="' .. top .. 'legal/licence.html">' .. esc(licence) .. "</a>")

  head[#head + 1] = '<div class="pv-issue-facts pv-iv-facts"><dl>' .. table.concat(facts) .. "</dl>"
  local actions = {}
  if pdf ~= "" then
    actions[#actions + 1] = '<a class="pv-button" href="' .. esc(pdf) .. '">Download the PDF</a>'
  end
  actions[#actions + 1] = '<a href="#how-to-cite">How to cite this ' ..
                          (kind == "talk" and "Talk" or "interview") .. "</a>"
  head[#head + 1] = '<p class="pv-issue-actions">' .. table.concat(actions, " ") .. "</p></div>"

  -- the end of the page: how to cite, and whose views these are. The heading
  -- is a real heading, so that the box stands in a part of its own and not
  -- inside the part before it.
  local cite_heading = pandoc.Header(2,
    pandoc.Inlines(pandoc.Str("How to Cite This " .. (kind == "talk" and "Talk" or "Interview"))),
    pandoc.Attr("how-to-cite", { "pv-issue-cite", "pv-iv-cite" }))
  local foot = {}
  if cite2_html then
    foot[#foot + 1] = '<div class="pv-cite" id="pv-cite"><p id="pv-cite-text"><span class="pv-iv-cite-style">Chicago</span> ' ..
                      cite_html .. "</p>"
    foot[#foot + 1] = '<p id="pv-cite-text-2"><span class="pv-iv-cite-style">APA</span> ' .. cite2_html .. "</p>"
    foot[#foot + 1] = '<p class="pv-lib-tools"><button type="button" class="pv-lib-link" id="pv-cite-copy" hidden>Copy Chicago</button> ' ..
                      '<button type="button" class="pv-lib-link" id="pv-cite-copy-2" hidden>Copy APA</button> ' ..
                      '<button type="button" class="pv-lib-link" id="pv-cite-bib" hidden>Copy BibTeX</button></p></div>'
  else
    foot[#foot + 1] = '<div class="pv-cite" id="pv-cite"><p id="pv-cite-text">' .. cite_html .. "</p>"
    foot[#foot + 1] = '<p class="pv-lib-tools"><button type="button" class="pv-lib-link" id="pv-cite-copy" hidden>Copy Citation</button> ' ..
                    '<button type="button" class="pv-lib-link" id="pv-cite-bib" hidden>Copy BibTeX</button></p></div>'
  end
  foot[#foot + 1] = '<p class="pv-iv-views">' .. esc(views) .. "</p>"
  foot[#foot + 1] = "<script>\n" ..
    "// Makes the \"copy\" buttons work. Without JavaScript the citation stays readable and the buttons stay hidden.\n" ..
    "(function () {\n" ..
    "  var plain = " .. js(cite_plain) .. ";\n" ..
    "  var plain2 = " .. js(cite2_plain or "") .. ";\n" ..
    "  var bibtex = " .. js(bibtex) .. ";\n" ..
    "  function copy(text, button) {\n" ..
    "    var label = button.textContent;\n" ..
    "    function done(ok) {\n" ..
    "      button.textContent = ok ? \"Copied\" : \"Could not copy\";\n" ..
    "      window.setTimeout(function () { button.textContent = label; }, 2000);\n" ..
    "    }\n" ..
    "    if (navigator.clipboard && navigator.clipboard.writeText) {\n" ..
    "      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });\n" ..
    "      return;\n" ..
    "    }\n" ..
    "    try {\n" ..
    "      var area = document.createElement(\"textarea\");\n" ..
    "      area.value = text;\n" ..
    "      area.setAttribute(\"readonly\", \"\");\n" ..
    "      area.style.position = \"fixed\";\n" ..
    "      area.style.opacity = \"0\";\n" ..
    "      document.body.appendChild(area);\n" ..
    "      area.select();\n" ..
    "      var ok = document.execCommand(\"copy\");\n" ..
    "      document.body.removeChild(area);\n" ..
    "      done(ok);\n" ..
    "    } catch (e) { done(false); }\n" ..
    "  }\n" ..
    "  var a = document.getElementById(\"pv-cite-copy\");\n" ..
    "  var b = document.getElementById(\"pv-cite-bib\");\n" ..
    "  if (a) { a.hidden = false; a.addEventListener(\"click\", function () { copy(plain, a); }); }\n" ..
    "  var a2 = document.getElementById(\"pv-cite-copy-2\");\n" ..
    "  if (a2) { a2.hidden = false; a2.addEventListener(\"click\", function () { copy(plain2, a2); }); }\n" ..
    "  if (b) { b.hidden = false; b.addEventListener(\"click\", function () { copy(bibtex, b); }); }\n" ..
    "})();\n</script>"

  -- The page writes its own title (above), so Quarto's title block is left
  -- out: the title stays as the name of the browser tab only.
  meta["pagetitle"] = pandoc.MetaInlines(pandoc.Inlines(pandoc.Str(title .. " | " .. series)))
  meta["title"] = nil
  meta["subtitle"] = nil
  meta["date"] = nil
  meta["doi"] = nil
  meta["author"] = nil

  local blocks = pandoc.List()
  blocks:insert(pandoc.RawBlock("html", table.concat(head, "\n")))
  blocks:extend(doc.blocks)
  blocks:insert(cite_heading)
  blocks:insert(pandoc.RawBlock("html", table.concat(foot, "\n")))
  doc.blocks = blocks

  -- what Google Scholar and other catalogues read
  local tags_head = {}
  local function tag(name, content)
    if content and content ~= "" then
      tags_head[#tags_head + 1] = '<meta name="' .. name .. '" content="' .. esc(content) .. '">'
    end
  end
  tag("citation_title", title)
  -- for a Talk both names are given, the interviewer first and then the guest
  if kind == "talk" then tag("citation_author", EDITOR_CITE) end
  tag("citation_author", person)
  if date then tag("citation_publication_date", string.format("%04d/%02d/%02d", date.y, date.m, date.d)) end
  tag("citation_journal_title", series)
  if number ~= "" then tag("citation_issue", number) end
  tag("citation_doi", doi)
  tag("citation_language", "en")
  tag("citation_publisher", "PopuliVerse")
  tag("citation_fulltext_html_url", address)
  if pdf ~= "" then tag("citation_pdf_url", address .. pdf) end
  quarto.doc.include_text("in-header", table.concat(tags_head, "\n"))

  doc.meta = meta
  return doc
end
