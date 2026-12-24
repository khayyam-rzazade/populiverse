-- PopuliVerse: the words that change on the day the first issue of Commentary
-- comes out (23 December 2026).
--
-- A page holds both versions of such words, each in a box of its own:
--
--     ::: {.pv-until-first-issue}         ::: {.pv-since-first-issue}
--     what is true before the day         what is true from the day on
--     :::                                 :::
--
-- This file keeps the one that is true and takes the other out, box and all,
-- so on publication day no page has to be changed by hand. The same goes for a
-- line of the page's header: what stands under "since-first-issue:" there takes
-- the place of the line with the same name.
--
-- The first issue is out when the folder commentary/ holds an issue: a folder
-- such as 2027-1 with the file issue.yml in it. While its name ends in "-draft",
-- git leaves the folder out, so GitHub does not have it and the live site keeps
-- the old words; the preview on the editor's computer shows the new ones.
--
-- A page that uses this names the file in its header, under "filters". Once the
-- issue is out, the old words can go from the pages at any time.

local function is_out()
  local base = pandoc.path.join({ quarto.project.directory, "commentary" })
  for _, name in ipairs(pandoc.system.list_directory(base)) do
    if name:match("^%d%d%d%d%-%d+$") or name:match("^%d%d%d%d%-%d+%-draft$") then
      local file = io.open(pandoc.path.join({ base, name, "issue.yml" }), "r")
      if file then
        file:close()
        return true
      end
    end
  end
  return false
end

function Pandoc(doc)
  local out = is_out()
  local keep = out and "pv-since-first-issue" or "pv-until-first-issue"
  local drop = out and "pv-until-first-issue" or "pv-since-first-issue"
  doc.blocks = doc.blocks:walk({
    Div = function(box)
      if box.classes:includes(drop) then return {} end
      if box.classes:includes(keep) then return box.content end
    end
  })
  if out and doc.meta["since-first-issue"] then
    for name, words in pairs(doc.meta["since-first-issue"]) do doc.meta[name] = words end
  end
  doc.meta["since-first-issue"] = nil
  return doc
end
