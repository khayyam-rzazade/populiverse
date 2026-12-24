-- PopuliVerse: takes the ready pieces into the front pages, Home and the
-- Monitor's front (the look round, 23 December 2026).
--
-- scripts/make_front.py writes the pieces into the folder _front/ before every
-- build. On the page a piece stands as one line, for example
--
--     {{< front map >}}
--
-- and this file puts _front/map.html in its place. The page names this file in
-- its header, under "shortcodes".
--
-- Why not Quarto's own line "include": Quarto looks for an included file before
-- any script has run. On a fresh copy of the site, and GitHub builds on one, the
-- piece is not written yet at that moment, and the build stops.
--
-- A piece that is missing stops the build too, so that GitHub keeps the live
-- site as it was.

local function stop(words)
  io.stderr:write("\nfront.lua: " .. words .. "\n")
  os.exit(1)
end

return {
  ["front"] = function(args)
    local name = args[1] and pandoc.utils.stringify(args[1]) or ""
    if not name:match("^[%w-]+$") then
      stop("a line {{< front ... >}} has to name one piece, for example {{< front map >}}.")
    end
    local file = io.open(pandoc.path.join({ quarto.project.directory, "_front", name .. ".html" }), "r")
    if not file then
      stop("there is no piece \"" .. name .. "\". scripts/make_front.py writes the pieces into _front/ before a build.")
    end
    local text = file:read("a")
    file:close()
    return pandoc.RawBlock("html", text)
  end
}
