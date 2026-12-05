// Fable's check of stage 2, batch 6 (2026-11-29), before the push. Pins for the
// three things the check found in the server. Each failed on the build as it
// was handed over and passes with its mend. The two other findings were mended
// in words: the methods paragraph (workspace/screen.js) and the Privacy page.
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { makeWorld, SITE } from "./helpers.js";
import { LIMITS } from "../src/lists.js";
import { member, idOf, project, screening, works, search, add, decide } from "./batch6-helpers.js";

async function pair(w, tag, n) {
  const a = await member(w, `owner-${tag}@example.org`, { firstName: "Olga", surname: "Owner" });
  const id = await screening(a, await project(a, "Shared review"));
  await add(a, id, search(works(n)));
  return { a, id };
}
async function joinAs(w, a, id, email, fields) {
  const b = await member(w, email, fields);
  const inv = await a.json(`/api/screens/${id}/invite`, { method: "POST", body: {} });
  expect((await b.json(`/api/join/${inv.data.key}`, { method: "POST", body: {} })).data.joined).toBe(true);
  return b;
}

// The database as the server sees it, with one thing done by somebody else at
// the worst moment of a comparison: after the decisions were read and before
// the comparison is written. On the build as handed over the gap lay before a
// second read (the fingerprint, "AS sig"); the hook stands in both places, so
// the test holds whichever way the guard is written.
function atTheWorstMoment(world, once) {
  const db = env.DB;
  let fired = false, armed = false;
  const fire = async () => { if (!fired) { fired = true; await once(); } };
  world.env.DB = new Proxy(db, {
    get(o, k) {
      if (k === "prepare") {
        return (sql) => {
          if (/AS sig/.test(sql)) return { bind: (...args) => ({ first: async () => { await fire(); return o.prepare(sql).bind(...args).first(); } }) };
          if (/'compare'/.test(sql) && /INSERT INTO screen_log/.test(sql)) armed = true;
          return o.prepare(sql);
        };
      }
      if (k === "batch") return async (list) => { if (armed) { armed = false; await fire(); } return o.batch(list); };
      const v = o[k];
      return typeof v === "function" ? v.bind(o) : v;
    }
  });
  return () => fired;
}

describe("F1: a new second screener and the comparison of the pair before", () => {
  it("neither the new second screener nor the owner is shown the old scores as the present ones", async () => {
    const w = makeWorld();
    const { a, id } = await pair(w, "f1", 4);
    const first = await joinAs(w, a, id, "first-f1@example.org", { firstName: "Fiona", surname: "First" });
    const va = ["include", "include", "exclude", "exclude"], vb = ["include", "exclude", "exclude", "maybe"];
    for (let i = 0; i < 4; i++) await decide(a, id, "W00000" + (i + 1), "ta", va[i]);
    for (let i = 0; i < 4; i++) await decide(first, id, "W00000" + (i + 1), "ta", vb[i]);
    expect((await a.json(`/api/screens/${id}`)).data.compare.ta.works).toBe(4);
    await first.json(`/api/screens/${id}/leave`, { method: "POST", body: {} });

    const next = await joinAs(w, a, id, "next-f1@example.org", { firstName: "Nora", surname: "Next" });
    const seen = await next.json(`/api/screens/${id}`);
    expect(seen.data.compare).toEqual({ ta: null, ft: null });
    expect(JSON.stringify(seen.data)).not.toContain("Fiona");
    expect(seen.data.final).toEqual({ ta: {}, ft: {} });
    expect(seen.data.differences).toEqual({ ta: [], ft: [] });
    // the owner's page: no scores of the present pair yet
    expect((await a.json(`/api/screens/${id}`)).data.compare).toEqual({ ta: null, ft: null });
    // the owner's log still holds the old comparison, as the record it is
    const log = (await a.json(`/api/screens/${id}/log`)).data.entries;
    expect(log.filter((e) => e.kind === "compare").length).toBe(1);

    // once the new pair has finished the round, both see their own comparison
    for (let i = 1; i <= 4; i++) await decide(next, id, "W00000" + i, "ta", "include");
    const after = (await next.json(`/api/screens/${id}`)).data.compare.ta;
    expect(after.works).toBe(4);
    expect(after.second).toBe("Nora Next");
    expect((await a.json(`/api/screens/${id}`)).data.compare.ta.second).toBe("Nora Next");
  });
});

describe("F2: the scores kept are the scores of the decisions locked", () => {
  async function ready(tag) {
    const w = makeWorld();
    const { a, id } = await pair(w, tag, 3);
    const b = await joinAs(w, a, id, `second-${tag}@example.org`, { firstName: "Sam", surname: "Second" });
    for (let i = 1; i <= 3; i++) await decide(a, id, "W00000" + i, "ta", "include");
    await decide(b, id, "W000001", "ta", "include");
    await decide(b, id, "W000002", "ta", "include");
    return { w, a, b, id };
  }
  const compares = async (id) =>
    (await env.DB.prepare("SELECT data FROM screen_log WHERE screening_id = ? AND kind = 'compare' ORDER BY seq").bind(id).all()).results.map((r) => JSON.parse(r.data));
  const locked = async (id) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_decision WHERE screening_id = ? AND locked = 1").bind(id).first()).n;

  it("a decision changed in the instant of the comparison stops it, and the next decision compares what stands", async () => {
    const { w, a, b, id } = await ready("f2a");
    const uidA = await idOf("owner-f2a@example.org");
    const fired = atTheWorstMoment(w, async () => {
      // the owner's change of mind, arriving in that instant
      await env.DB.prepare(
        "UPDATE screen_decision SET verdict = 'exclude', changes = changes + 1, changed_at = ? WHERE screening_id = ? AND round = 'ta' AND work = 'W000001' AND screener_id = ?"
      ).bind(new Date(Date.now() + 5).toISOString(), id, uidA).run();
    });
    const r = await decide(b, id, "W000003", "ta", "include");
    expect(r.status).toBe(200);
    expect(fired()).toBe(true);
    // nothing was compared and nothing locked on what was no longer true
    expect(await compares(id)).toEqual([]);
    expect(await locked(id)).toBe(0);
    expect(r.data.compared).toBeFalsy();

    // the next decision starts the comparison again, on the decisions as they stand
    w.env.DB = env.DB;
    const again = await decide(a, id, "W000002", "ta", "include");
    expect(again.data.compared).toEqual({ round: "ta", works: 3 });
    const kept = await compares(id);
    expect(kept.length).toBe(1);
    expect(kept[0].same).toBe(2);
    expect(kept[0].differ).toBe(1);
    const seen = (await a.json(`/api/screens/${id}`)).data;
    expect(seen.differences.ta.map((d) => d.work)).toEqual(["W000001"]);
    expect(await locked(id)).toBe(6);
  });

  it("a work added in the instant of the comparison stops it", async () => {
    const { w, a, b, id } = await ready("f2b");
    const uidA = await idOf("owner-f2b@example.org");
    const fired = atTheWorstMoment(w, async () => {
      await env.DB.prepare("INSERT INTO screen_work (screening_id, work, user_id, title, year, source_n, pos, added_at) VALUES (?, 'W000004', ?, 'Work 4', '2020', 1, 4, ?)").bind(id, uidA, new Date().toISOString()).run();
    });
    const r = await decide(b, id, "W000003", "ta", "include");
    expect(r.status).toBe(200);
    expect(fired()).toBe(true);
    // the round is open again: no scores over three works of four
    expect(await compares(id)).toEqual([]);
    expect(await locked(id)).toBe(0);
    w.env.DB = env.DB;
    await decide(a, id, "W000004", "ta", "exclude");
    const last = await decide(b, id, "W000004", "ta", "exclude");
    expect(last.data.compared).toEqual({ round: "ta", works: 4 });
    expect((await compares(id))[0].works).toBe(4);
  });
});

describe("F5: a view of the Library with a long address", () => {
  it("is taken up to the screening's own limit, and refused beyond it and from elsewhere", async () => {
    const w = makeWorld();
    const a = await member(w, "owner-f5@example.org");
    const id = await screening(a, await project(a));
    const long = SITE + "/library/?q=populism&journal=" + "a".repeat(900);
    expect(long.length).toBeGreaterThan(500);
    const ok = await add(a, id, search(works(1), { address: long }));
    expect(ok.status).toBe(201);
    expect(ok.data.added).toBe(1);
    const kept = await env.DB.prepare("SELECT address FROM screen_source WHERE screening_id = ?").bind(id).first();
    expect(kept.address).toBe(long);

    // the limit grew with the search of 1,500 characters (Fable's check of batch 8a, M3)
    const tooLong = SITE + "/library/?q=" + "a".repeat(LIMITS.charsPerViewAddress);
    expect((await add(a, id, search(works(1, 2), { address: tooLong }))).status).toBe(400);
    for (const address of ["https://example.org/library/?q=x", "javascript:alert(1)", SITE + "/library/?q=a b", SITE + "/monitor/", "", null, 7]) {
      expect((await add(a, id, search(works(1, 3), { address }))).status).toBe(400);
    }
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_work WHERE screening_id = ?").bind(id).first()).n).toBe(1);
  });
});
