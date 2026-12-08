// The full check of the Workspace (2026-12-07). Pins the one server mend of
// that round: the reading bar of the shelf follows the search and the tag, so
// that "2 of 3 works" no longer stands over "All 3". It fails on the server as
// it was before the mend and passes with it.
import { describe, it, expect } from "vitest";
import { makeWorld, Browser, setOpen } from "./helpers.js";

function work(ref, title) {
  return { kind: "work", ref, title, cite: title, url: "https://doi.org/10.1/" + ref, extra: "", year: "2020" };
}

describe("the full check of 7 December 2026: the reading bar", () => {
  it("counts the works of the search and of the tag, not the whole shelf", async () => {
    await setOpen(true);
    const w = makeWorld();
    const g = new Browser(w);
    expect((await g.guest()).status).toBe(200);
    for (const [ref, title] of [["FC1", "Italian Diplomacy and NATO"], ["FC2", "Alley Cat or Ally Cat? The Italian Tutorial"], ["FC3", "Undermining the West from Within"]]) {
      expect((await g.json("/api/keep", { method: "POST", body: work(ref, title) })).status).toBe(201);
    }
    expect((await g.json("/api/keep/status", { method: "POST", body: { kind: "work", ref: "FC3", status: "read" } })).status).toBe(200);

    const all = await g.json("/api/keep?kind=work&from=0&order=author");
    expect(all.data.reading).toEqual({ "to-read": 2, reading: 0, read: 1 });

    const searched = await g.json("/api/keep?kind=work&from=0&order=author&q=Italian");
    expect(searched.data.things.length).toBe(2);
    expect(searched.data.reading).toEqual({ "to-read": 2, reading: 0, read: 0 });
    // The kinds still count the whole shelf, as the line "2 of 3 works" needs.
    expect(searched.data.counts.work).toBe(3);

    expect((await g.json("/api/keep/tag", { method: "POST", body: { kind: "work", ref: "FC3", add: "west" } })).status).toBeLessThan(300);
    const tagged = await g.json("/api/keep?kind=work&from=0&order=author&tag=west");
    expect(tagged.data.things.length).toBe(1);
    expect(tagged.data.reading).toEqual({ "to-read": 0, reading: 0, read: 1 });
  });

  // The Fable check of the mends (2026-12-07): a work never given a status
  // counts as To Read in the bar, so the To Read chip must show it too.
  it("To Read shows the works the bar counts as To Read", async () => {
    await setOpen(true);
    const w = makeWorld();
    const g = new Browser(w);
    expect((await g.guest()).status).toBe(200);
    for (const [ref, title] of [["TR1", "Never Given a Status"], ["TR2", "Given To Read"], ["TR3", "Read Already"]]) {
      expect((await g.json("/api/keep", { method: "POST", body: work(ref, title) })).status).toBe(201);
    }
    expect((await g.json("/api/keep/status", { method: "POST", body: { kind: "work", ref: "TR2", status: "to-read" } })).status).toBe(200);
    expect((await g.json("/api/keep/status", { method: "POST", body: { kind: "work", ref: "TR3", status: "read" } })).status).toBe(200);
    const all = await g.json("/api/keep?kind=work&from=0&order=author");
    expect(all.data.reading["to-read"]).toBe(2);
    const toRead = await g.json("/api/keep?kind=work&from=0&order=author&status=to-read");
    expect(toRead.data.things.map((t) => t.ref).sort()).toEqual(["TR1", "TR2"]);
    const read = await g.json("/api/keep?kind=work&from=0&order=author&status=read");
    expect(read.data.things.map((t) => t.ref)).toEqual(["TR3"]);
  });
});
