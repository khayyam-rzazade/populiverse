// Filters that adjust to each other (16 December 2026). On the Shelf the number
// beside a tag is what the list shows once the tag is chosen, under the
// Project filter, the reading status and the search as they stand; a tag that
// leaves nothing comes with 0, so that the page can switch it off. On the Notes
// the same holds for the kinds. It fails on the server as it was before and
// passes with the change.
import { describe, it, expect } from "vitest";
import { makeWorld, Browser, setOpen } from "./helpers.js";

const post = (b, path, body) => b.json(path, { method: "POST", body });
const work = (ref, title) => ({ kind: "work", ref, title, cite: title, url: "https://doi.org/10.1/" + ref, extra: "", year: "2020" });
const item = (ref, title) => ({ kind: "item", ref, title, cite: title, url: "https://populiverse.com/monitor/" + ref, extra: "", year: "2026" });

const WORKS = [
  // ref, title, tags, reading status, in the project?
  ["MA1", "Populism and Italian Diplomacy", ["theory", "italy"], "read", true],
  ["MA2", "Populism and the Turkish Army", ["theory", "turkey"], null, true],
  ["MA3", "Trade Wars of the Leaders", ["trade"], "reading", false],
  ["MA4", "The People and the Italian State", ["italy", "trade"], "read", false]
];

async function shelfOf(b) {
  for (const [ref, title, tags, status] of WORKS) {
    expect((await post(b, "/api/keep", work(ref, title))).status).toBe(201);
    for (const add of tags) expect((await post(b, "/api/keep/tag", { kind: "work", ref, add })).status).toBeLessThan(300);
    if (status) expect((await post(b, "/api/keep/status", { kind: "work", ref, status })).status).toBe(200);
  }
  const p = (await post(b, "/api/projects", { title: "A Project" })).data.project.id;
  for (const [ref, , , , inside] of WORKS) if (inside) expect((await post(b, `/api/projects/${p}/things`, { kind: "work", ref })).status).toBeLessThan(300);
  return p;
}

const tagsOf = (r) => Object.fromEntries(r.data.tags.map((t) => [t.name, t.n]));

describe("the Shelf's tags and the Notes' kinds follow the other filters", () => {
  it("a tag's number follows the Project, the reading status and the search, and 0 is said", async () => {
    await setOpen(true);
    const w = makeWorld();
    const g = new Browser(w);
    expect((await g.guest()).status).toBe(200);
    const p = await shelfOf(g);
    const shelf = (q) => g.json("/api/keep?kind=work&from=0&order=new" + q);

    expect(tagsOf(await shelf(""))).toEqual({ italy: 2, theory: 2, trade: 2, turkey: 1 });
    expect(tagsOf(await shelf("&project=" + p))).toEqual({ italy: 1, theory: 2, trade: 0, turkey: 1 });
    expect(tagsOf(await shelf("&status=read"))).toEqual({ italy: 2, theory: 1, trade: 1, turkey: 0 });
    // A work never given a status is To Read, here as in the list
    expect(tagsOf(await shelf("&status=to-read"))).toEqual({ italy: 0, theory: 1, trade: 0, turkey: 1 });
    expect(tagsOf(await shelf("&q=Army"))).toEqual({ italy: 0, theory: 1, trade: 0, turkey: 1 });
    expect(tagsOf(await shelf("&q=Italian&status=read&project=" + p))).toEqual({ italy: 1, theory: 1, trade: 0, turkey: 0 });
    // The tag chosen does not narrow the list of tags itself
    expect(tagsOf(await shelf("&tag=turkey"))).toEqual({ italy: 2, theory: 2, trade: 2, turkey: 1 });
    // Another kind has none of these tags
    expect((await g.json("/api/keep?kind=item&from=0&order=new")).data.tags).toEqual([]);
  });

  it("the number is always what the list holds once the tag is chosen", async () => {
    await setOpen(true);
    const w = makeWorld();
    const g = new Browser(w);
    expect((await g.guest()).status).toBe(200);
    const p = await shelfOf(g);
    for (const project of ["", "&project=" + p]) {
      for (const status of ["", "&status=read", "&status=reading", "&status=to-read"]) {
        for (const q of ["", "&q=Italian", "&q=trade", "&q=nothing-of-this"]) {
          const under = "/api/keep?kind=work&from=0&order=new" + project + status + q;
          for (const t of (await g.json(under)).data.tags) {
            const got = await g.json(under + "&tag=" + encodeURIComponent(t.name));
            expect([under, t.name, t.n]).toEqual([under, t.name, got.data.things.length]);
          }
        }
      }
    }
  });

  it("another reader's works, tags and projects are never counted", async () => {
    await setOpen(true);
    const w = makeWorld();
    const ada = new Browser(w);
    const eve = new Browser(w);
    expect((await ada.guest()).status).toBe(200);
    expect((await eve.guest()).status).toBe(200);
    const hers = await shelfOf(ada);
    expect((await post(eve, "/api/keep", work("MA1", "Populism and Italian Diplomacy"))).status).toBe(201);
    expect((await post(eve, "/api/keep/tag", { kind: "work", ref: "MA1", add: "italy" })).status).toBeLessThan(300);
    expect(tagsOf(await eve.json("/api/keep?kind=work&from=0&order=new"))).toEqual({ italy: 1 });
    expect(tagsOf(await eve.json("/api/keep?kind=work&from=0&order=new&project=" + hers))).toEqual({ italy: 0 });
    expect(tagsOf(await eve.json("/api/keep?kind=work&from=0&order=new&q=Italian"))).toEqual({ italy: 1 });
  });

  it("the Notes' kinds follow the Project and the search, not the ticks", async () => {
    await setOpen(true);
    const w = makeWorld();
    const g = new Browser(w);
    expect((await g.guest()).status).toBe(200);
    const p = await shelfOf(g);
    expect((await post(g, "/api/keep", item("2026-3/x", "An Election in Bulgaria"))).status).toBe(201);
    for (const [kind, ref, body] of [["work", "MA1", "On diplomacy"], ["work", "MA3", "On tariffs"], ["item", "2026-3/x", "On the election"]]) {
      expect((await post(g, "/api/keep/note", { kind, ref, body })).status).toBeLessThan(300);
    }
    const notes = async (q) => {
      const r = await g.json("/api/notes?from=0&order=new" + q);
      return [r.data.counts.work, r.data.counts.item, r.data.total, r.data.notes.length];
    };
    expect(await notes("")).toEqual([2, 1, 3, 3]);
    expect(await notes("&q=tariffs")).toEqual([1, 0, 1, 1]);
    expect(await notes("&q=Bulgaria")).toEqual([0, 1, 1, 1]);
    expect(await notes("&project=" + p)).toEqual([1, 0, 1, 1]);
    expect(await notes("&project=" + p + "&q=tariffs")).toEqual([0, 0, 0, 0]);
    expect(await notes("&on=item")).toEqual([2, 1, 3, 1]);
    expect(await notes("&on=item&q=tariffs")).toEqual([1, 0, 1, 0]);
  });
});
