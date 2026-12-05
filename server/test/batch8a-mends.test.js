// Stage 2, batch 8a: the mends of Fable's check (4 December 2026) that the
// server holds, each with a check that fails without it.
//   M3   a search of 1,500 characters is kept at Screen These Works
//   M5   only a work with a DOI, a title and a year is suggested
//   M7   every "Not the Same" is kept, so that the page offers the next work
//   M9   the desk takes 2,000 new works a day from all readers together,
//        counted inside the batch that writes them, also under requests sent at once
//   M10  "&" and "and" make the same work
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { unzipSync, strFromU8 } from "fflate";
import { makeWorld } from "./helpers.js";
import { member, idOf, project, screening, works as screenWorks, search, add } from "./batch6-helpers.js";

function works(n, from = 1, extra = {}) {
  return Array.from({ length: n }, (_, i) => ({
    doi: "10.1234/mend." + (from + i),
    title: "A study of populism number " + (from + i),
    people: "Reader, Ann",
    year: "2021",
    container: "Journal of Tests",
    kind: "article",
    ...extra
  }));
}
const bring = (b, list) => b.json("/api/bring", { method: "POST", body: { works: list } });
const suggest = (b, dois) => b.json("/api/bring/suggest", { method: "POST", body: { dois } });
const count = async (t, where = "", ...args) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} ${where}`).bind(...args).first()).n;
const today = () => new Date().toISOString().slice(0, 10);

// The desk as other readers have filled it today: `n` new works.
async function deskHolds(n, day = today()) {
  const rows = Array.from({ length: n }, (_, i) => ["10.5555/other." + i, "Other", "2020", "Other work " + i, "J", 1, day]);
  for (let i = 0; i < rows.length; i += 400) {
    await env.DB.prepare(
      `INSERT INTO suggestion (doi, first_author, year, title, container, readers, first_day)
       SELECT j.value ->> 0, j.value ->> 1, j.value ->> 2, j.value ->> 3, j.value ->> 4, j.value ->> 5, j.value ->> 6 FROM json_each(?) j`
    ).bind(JSON.stringify(rows.slice(i, i + 400))).run();
  }
}

describe("M3. A long search is kept at Screen These Works", () => {
  it("keeps the words of a search of 1,500 characters and its address; past that, refused in words", async () => {
    const w = makeWorld();
    const a = await member(w, "m3@example.org");
    const id = await screening(a, await project(a));
    const eu = ["Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany",
      "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland", "Portugal",
      "Romania", "Slovakia", "Slovenia", "Spain", "Sweden"].join(" OR ");
    const words = ("(" + eu + ") AND (\"far right\" OR \"radical right\" OR \"populist part*\") ").repeat(5).slice(0, 1499) + ")";
    expect(words.length).toBe(1500);
    const address = "https://populiverse.com/library/?search=" + encodeURIComponent(words) + "&topic=parties";
    const r = await add(a, id, search(screenWorks(3), { words, address }));
    expect(r.status).toBe(201);
    const log = (await a.json(`/api/screens/${id}/log`)).data;
    expect(log.entries.find((e) => e.kind === "search").data.words).toBe(words);
    const over = await add(a, id, search(screenWorks(3, 10), { words: words + "x", address }));
    expect(over.status).toBe(413);
    expect(over.data.error).toContain("too long");
  });
});

describe("M5. Only a work with a DOI, a title and a year is suggested", () => {
  it("refuses a work with no year or no title, in words, and takes the others", async () => {
    const w = makeWorld();
    const a = await member(w, "m5@example.org");
    await bring(a, [
      { doi: "10.1234/whole", title: "Populism in full", people: "Reader, Ann", year: "2020" },
      { doi: "10.1234/noyear", title: "Populism without a year", people: "Reader, Ann", year: "" },
      { doi: "10.1234/notitle", title: "", people: "Reader, Ann", year: "2020" }
    ]);
    const only = await suggest(a, ["10.1234/noyear", "10.1234/notitle"]);
    expect(only.status).toBe(400);
    expect(only.data.error).toBe("Only a work with a DOI, a title and a year can be suggested.");
    const r = await suggest(a, ["10.1234/whole", "10.1234/noyear", "10.1234/notitle"]);
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ suggested: 1, incomplete: 2, notInYourLibrary: 0 });
    expect((await env.DB.prepare("SELECT doi FROM suggestion").all()).results.map((x) => x.doi)).toEqual(["10.1234/whole"]);
    expect(await count("suggest_mark")).toBe(1);
  });
});

describe("M7. Every Not the Same is kept", () => {
  it("keeps each Library work the reader said is not the same, takes one off on Same Work, and puts them in Download Everything", async () => {
    const w = makeWorld();
    const a = await member(w, "m7@example.org");
    await bring(a, works(1));
    const one = (await a.json("/api/bring")).data.works[0];
    const say = (ref, answer) => a.json("/api/bring/answer", { method: "POST", body: { id: one.id, ref, answer } });
    expect((await say("BOOK0001", "no")).status).toBe(200);
    expect((await say("REVW0002", "no")).status).toBe(200);
    expect((await say("BOOK0001", "no")).status).toBe(200);
    let got = (await a.json("/api/bring")).data.works[0];
    expect(got.notSame).toEqual(["REVW0002", "BOOK0001"]);
    expect(got).toMatchObject({ answer: "no", answerRef: "BOOK0001" });
    expect((await say("REVW0002", "yes")).status).toBe(200);
    got = (await a.json("/api/bring")).data.works[0];
    expect(got).toMatchObject({ answer: "yes", answerRef: "REVW0002", notSame: ["BOOK0001"] });
    expect((await say("BOOK0001", "")).status).toBe(200);
    expect((await a.json("/api/bring")).data.works[0]).toMatchObject({ answer: "yes", answerRef: "REVW0002", notSame: [] });
    await say("REVW0003", "no");
    const zip = unzipSync(new Uint8Array(await (await a.fetch("/api/me/export")).arrayBuffer()));
    const mine = JSON.parse(strFromU8(zip["imported-library.json"]));
    expect(mine.works[0].not_the_same).toEqual(["REVW0003"]);
  });

  it("keeps fifty at most, and nothing but a Library work's id", async () => {
    const w = makeWorld();
    const a = await member(w, "m7b@example.org");
    await bring(a, works(1));
    const one = (await a.json("/api/bring")).data.works[0];
    for (let i = 0; i < 55; i++) {
      await a.json("/api/bring/answer", { method: "POST", body: { id: one.id, ref: "W" + String(i).padStart(7, "0"), answer: "no" } });
    }
    const got = (await a.json("/api/bring")).data.works[0].notSame;
    expect(got.length).toBe(50);
    expect(got[0]).toBe("W0000005");
    expect((await a.json("/api/bring/answer", { method: "POST", body: { id: one.id, ref: "a b", answer: "no" } })).status).toBe(400);
  });
});

describe("M9. The desk takes 2,000 new works a day from all readers together", () => {
  it("takes the room that is left, says in words when the day is full, and still counts a reader for a work already there", async () => {
    const w = makeWorld();
    await deskHolds(1998);
    const a = await member(w, "m9a@example.org");
    await bring(a, works(5).concat([{ doi: "10.5555/other.7", title: "Other work 7", people: "Other, O.", year: "2020" }]));
    const r = await suggest(a, works(5).map((x) => x.doi));
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ suggested: 2, later: 3 });
    expect(r.data.error).toBe("The editor's desk takes 2,000 new works a day from all readers together, and today's are in. The rest can go tomorrow.");
    expect(await count("suggestion", "WHERE first_day = ?", today())).toBe(2000);
    const full = await suggest(a, works(5).map((x) => x.doi));
    expect(full.status).toBe(429);
    expect(full.data.error).toContain("2,000 new works a day");
    // a work already on the desk is no new work: it counts one reader more
    const known = await suggest(a, ["10.5555/other.7"]);
    expect(known.status).toBe(200);
    expect(known.data.suggested).toBe(1);
    expect((await env.DB.prepare("SELECT readers FROM suggestion WHERE doi = '10.5555/other.7'").first()).readers).toBe(2);
    expect(await count("suggestion")).toBe(2000);
    // yesterday's works do not count for today
    await env.DB.prepare("UPDATE suggestion SET first_day = '2026-01-01'").run();
    expect((await suggest(a, works(5).map((x) => x.doi))).data.suggested).toBe(3);
  });

  it("holds under suggestions of several readers sent at once", async () => {
    const w = makeWorld();
    await deskHolds(1990);
    const readers = [];
    for (let k = 0; k < 4; k++) {
      const b = await member(w, `m9r${k}@example.org`);
      await bring(b, works(10, 100 + k * 10));
      readers.push([b, works(10, 100 + k * 10).map((x) => x.doi)]);
    }
    const tries = await Promise.all(readers.map(([b, dois]) => suggest(b, dois)));
    tries.forEach((r) => expect([200, 429]).toContain(r.status));
    expect(await count("suggestion", "WHERE first_day = ?", today())).toBeLessThanOrEqual(2000);
    const taken = tries.reduce((n, r) => n + (r.data.suggested || 0), 0);
    expect(await count("suggestion")).toBe(1990 + taken);
    expect(await count("suggest_mark")).toBe(taken);
  });
});

describe("M10. \"&\" and \"and\" make the same work", () => {
  it("counts a work written with & as the work written with and", async () => {
    const w = makeWorld();
    const a = await member(w, "m10@example.org");
    expect((await bring(a, [{ title: "Law and Order in Latin America", people: "Hawkins, Kirk", year: "2012" }])).data.added).toBe(1);
    const again = await bring(a, [{ title: "Law & Order in Latin America", people: "Hawkins, K.", year: "2012" },
      { title: "Law &amp; Order in Latin America", people: "Hawkins, Kirk", year: "2012" }]);
    expect(again.data).toMatchObject({ added: 0, duplicates: 2, total: 1 });
  });
});
