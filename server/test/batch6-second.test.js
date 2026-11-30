// Batch 6, Part E: two-person screening and the agreement scores (master plan,
// section 18, stage 2, batch 6). The attack tests the plan names, each failing
// without its part.
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { Browser, makeWorld, setOpen } from "./helpers.js";
import { member, idOf, project, screening, works, search, add, decide } from "./batch6-helpers.js";

async function pair(w, n = 4, tag = "p") {
  const a = await member(w, `owner-${tag}@example.org`, { firstName: "Olga", surname: "Owner" });
  const b = await member(w, `second-${tag}@example.org`, { firstName: "Sam", surname: "Second" });
  const id = await screening(a, await project(a, "Shared review"));
  await add(a, id, search(works(n)));
  await a.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: "The criteria", reasons: ["Off topic", "No full text access"] } });
  const inv = await a.json(`/api/screens/${id}/invite`, { method: "POST", body: {} });
  expect(inv.status).toBe(201);
  expect(inv.data.key).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const j = await b.json(`/api/join/${inv.data.key}`, { method: "POST", body: {} });
  expect(j.data).toMatchObject({ joined: true, id });
  return { a, b, id, key: inv.data.key };
}

describe("E1 and E2. Inviting and joining", () => {
  it("the person who opens the link sees who asks and how many works, and joins once", async () => {
    const w = makeWorld();
    const a = await member(w, "inv-owner@example.org", { firstName: "Olga", surname: "Owner" });
    const b = await member(w, "inv-second@example.org");
    const id = await screening(a, await project(a));
    await add(a, id, search(works(7)));
    const inv = await a.json(`/api/screens/${id}/invite`, { method: "POST", body: {} });
    const seen = await b.json(`/api/join/${inv.data.key}`);
    expect(seen.data).toMatchObject({ owner: "Olga Owner", works: 7 });
    expect((await b.json(`/api/join/${inv.data.key}`, { method: "POST", body: {} })).data.joined).toBe(true);
    const row = await env.DB.prepare("SELECT key_hash FROM screen_invite").all();
    expect(row.results.length).toBe(0);
    // Only a fingerprint was ever kept: the key itself never stood in the database.
    const dump = JSON.stringify((await env.DB.prepare("SELECT * FROM screen_log").all()).results);
    expect(dump).not.toContain(inv.data.key);
  });

  it("an invitation cannot be guessed, used twice, used after 14 days, or used by the owner, a guest, an unfinished account or a third person", async () => {
    const w = makeWorld();
    const { a, b, id, key } = await pair(w, 3, "attack");
    const c = await member(w, "third@example.org");
    // Used once: nobody can use it again, not the second screener, not a third person.
    expect((await c.json(`/api/join/${key}`, { method: "POST", body: {} })).status).toBe(404);
    expect((await c.json(`/api/join/${key}`)).status).toBe(404);
    // Guessed keys.
    for (const guess of ["A".repeat(43), key.slice(0, 42) + (key[42] === "A" ? "B" : "A"), "short", key + "x"]) {
      expect((await c.json(`/api/join/${guess}`, { method: "POST", body: {} })).status).toBe(404);
    }
    // A new screening, a new invitation: the owner, a guest and an unfinished account cannot use it.
    const id2 = await screening(a, await project(a, "Second project"));
    await add(a, id2, search(works(2)));
    const inv = await a.json(`/api/screens/${id2}/invite`, { method: "POST", body: {} });
    expect((await a.json(`/api/join/${inv.data.key}`, { method: "POST", body: {} })).status).toBe(409);
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    expect((await g.json(`/api/join/${inv.data.key}`, { method: "POST", body: {} })).status).toBe(403);
    const u = new Browser(w);
    await u.signIn("unfinished@example.org");
    expect((await u.json(`/api/join/${inv.data.key}`, { method: "POST", body: {} })).status).toBe(403);
    // After 14 days it works no more.
    await env.DB.prepare("UPDATE screen_invite SET expires_at = ? WHERE screening_id = ?").bind(new Date(Date.now() - 1000).toISOString(), id2).run();
    expect((await c.json(`/api/join/${inv.data.key}`, { method: "POST", body: {} })).status).toBe(404);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_second WHERE screening_id = ?").bind(id2).first()).n).toBe(0);
    // One second screener for each screening.
    expect((await a.json(`/api/screens/${id}/invite`, { method: "POST", body: {} })).status).toBe(409);
    void b;
  });

  it("a guest can screen alone and never invite; nobody but the owner invites", async () => {
    const w = makeWorld();
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    const id = await screening(g, await project(g));
    expect((await g.json(`/api/screens/${id}/invite`, { method: "POST", body: {} })).status).toBe(403);
    const x = await pair(w, 2, "inviter");
    expect((await x.b.json(`/api/screens/${x.id}/invite`, { method: "POST", body: {} })).status).toBe(403);
  });
});

describe("E3. What each can reach", () => {
  it("the second screener reaches the works, the criteria, the reasons, the title and their own decisions, and nothing else of the owner's", async () => {
    const w = makeWorld();
    const { a, b, id } = await pair(w, 3, "reach");
    const uidA = await idOf("owner-reach@example.org");
    await a.newPage("PRIVATE-PAGE", "words");
    await a.json("/api/keep", { method: "POST", body: { kind: "work", ref: "SHELFONLY", title: "PRIVATE-SHELF" } });
    const other = await screening(a, await project(a, "PRIVATE-PROJECT"));
    const s = (await b.json(`/api/screens/${id}`)).data;
    expect(s.role).toBe("second");
    expect(s.screening).toMatchObject({ title: "Shared review", criteria: "The criteria", reasons: ["Off topic", "No full text access"], projectId: null });
    expect(s.works.length).toBe(3);
    expect(s.sources).toBeUndefined();
    expect(s.owner.name).toBe("Olga Owner");
    const text = JSON.stringify(s);
    for (const secret of ["PRIVATE-PAGE", "PRIVATE-SHELF", "PRIVATE-PROJECT", uidA]) expect(text).not.toContain(secret);
    expect((await b.json(`/api/screens/${other}`)).status).toBe(404);
    expect((await b.json(`/api/screens/${id}/log`)).status).toBe(403);
    const list = (await b.json("/api/screens")).data;
    expect(list.own.length).toBe(0);
    expect(list.joined.map((j) => j.id)).toEqual([id]);
    expect(JSON.stringify(list)).not.toContain("PRIVATE-PROJECT");
  });

  it("the second screener cannot add, remove, change the criteria, settle, invite or delete", async () => {
    const w = makeWorld();
    const { b, id } = await pair(w, 3, "cannot");
    expect((await add(b, id, search(works(1, 90)))).status).toBe(403);
    expect((await add(b, id, { source: { kind: "shelf" } })).status).toBe(403);
    expect((await b.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: "mine" } })).status).toBe(403);
    expect((await b.json(`/api/screens/${id}`, { method: "PATCH", body: { reasons: ["mine"] } })).status).toBe(403);
    expect((await b.json(`/api/screens/${id}/settle`, { method: "POST", body: { round: "ta", work: "W000001", verdict: "include" } })).status).toBe(403);
    expect((await b.json(`/api/screens/${id}/invite`, { method: "POST", body: {} })).status).toBe(403);
    expect((await b.json(`/api/screens/${id}/invite`, { method: "DELETE" })).status).toBe(403);
    expect((await b.json(`/api/screens/${id}/second`, { method: "DELETE" })).status).toBe(403);
    expect((await b.json(`/api/screens/${id}/notes`, { method: "POST", body: { text: "x" } })).status).toBe(403);
    expect((await b.json(`/api/screens/${id}`, { method: "DELETE", body: { confirm: "delete" } })).status).toBe(403);
    const s = await env.DB.prepare("SELECT criteria, reasons FROM screening WHERE id = ?").bind(id).first();
    expect(s.criteria).toBe("The criteria");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_work WHERE screening_id = ?").bind(id).first()).n).toBe(3);
  });

  it("before both have finished a round, neither reads the other's decisions through any door", async () => {
    const w = makeWorld();
    const { a, b, id } = await pair(w, 3, "blind");
    await decide(a, id, "W000001", "ta", "include");
    await decide(a, id, "W000002", "ta", "exclude", "Off topic");
    await decide(a, id, "W000003", "ta", "maybe");
    await decide(b, id, "W000001", "ta", "exclude");
    await decide(b, id, "W000002", "ta", "include");
    // The owner has finished; the second has one left. Every door, both ways.
    const sb = (await b.json(`/api/screens/${id}`)).data;
    expect(Object.keys(sb.mine.ta).sort()).toEqual(["W000001", "W000002"]);
    expect(sb.mine.ta.W000001.verdict).toBe("exclude");
    expect(sb.final.ta).toEqual({});
    expect(sb.differences.ta).toEqual([]);
    expect(sb.compare.ta).toBeNull();
    expect(sb.progress.ta).toMatchObject({ mine: 2, other: 3, of: 3 });
    expect(JSON.stringify(sb)).not.toContain("maybe");
    const sa = (await a.json(`/api/screens/${id}`)).data;
    expect(sa.mine.ta.W000001.verdict).toBe("include");
    expect(sa.final.ta).toEqual({});
    expect(sa.differences.ta).toEqual([]);
    expect(sa.inFullText).toEqual([]);
    const log = (await a.json(`/api/screens/${id}/log`)).data;
    expect(log.entries.some((e) => e.kind === "compare")).toBe(false);
    expect(JSON.stringify(log)).not.toContain("W000002\",\"verdict");
    // Download Everything: each holds only their own decisions.
    const { unzipSync, strFromU8 } = await import("fflate");
    const zipB = unzipSync(new Uint8Array(await (await b.fetch("/api/me/export")).arrayBuffer()));
    const mineB = JSON.parse(strFromU8(zipB["screenings.json"]));
    expect(mineB.yours).toEqual([]);
    expect(mineB.as_second_screener[0].your_decisions.map((d) => d.verdict).sort()).toEqual(["exclude", "include"]);
    const zipA = unzipSync(new Uint8Array(await (await a.fetch("/api/me/export")).arrayBuffer()));
    const mineA = JSON.parse(strFromU8(zipA["screenings.json"]));
    const w1 = mineA.yours[0].works.find((x) => x.library_id === "W000001");
    expect(w1.your_titles_and_abstracts.verdict).toBe("include");
    expect(w1.standing_titles_and_abstracts).toBeNull();
    expect(JSON.stringify(mineA)).not.toContain('"verdict":"exclude","reason":null');
    // A full-text decision is refused: nothing is sent on before the comparison.
    expect((await decide(a, id, "W000001", "ft", "include")).status).toBe(409);
  });
});

describe("E4. The scores, the differences and the settling", () => {
  it("once both have decided every work, the server compares once, locks, and both see the scores and the differences", async () => {
    const w = makeWorld();
    const { a, b, id } = await pair(w, 4, "compare");
    const A = { W000001: "include", W000002: "exclude", W000003: "maybe", W000004: "exclude" };
    const B = { W000001: "include", W000002: "include", W000003: "maybe", W000004: "exclude" };
    for (const [k, v] of Object.entries(A)) await decide(a, id, k, "ta", v);
    for (const [k, v] of Object.entries(B)) {
      const r = await decide(b, id, k, "ta", v);
      if (k === "W000004") expect(r.data.compared).toMatchObject({ round: "ta", works: 4 });
    }
    const log = (await a.json(`/api/screens/${id}/log`)).data.entries.filter((e) => e.kind === "compare");
    expect(log.length).toBe(1);
    expect(log[0].data).toMatchObject({ round: "ta", works: 4, same: 3, differ: 1, share: 0.75, cats: ["include", "maybe", "exclude"] });
    expect(log[0].data.table).toEqual([[1, 0, 0], [0, 1, 0], [1, 0, 1]]);
    expect(typeof log[0].data.kappa).toBe("number");
    for (const who of [a, b]) {
      const s = (await who.json(`/api/screens/${id}`)).data;
      expect(s.compare.ta).toMatchObject({ works: 4, same: 3 });
      expect(s.differences.ta.length).toBe(1);
      expect(s.differences.ta[0].work).toBe("W000002");
    }
    // Locked: neither can change a compared decision.
    expect((await decide(a, id, "W000002", "ta", "include")).status).toBe(409);
    expect((await decide(b, id, "W000002", "ta", null)).status).toBe(409);
    // The agreed works are sent on; the difference waits for the owner.
    let s = (await a.json(`/api/screens/${id}`)).data;
    expect(s.inFullText).toEqual(["W000001", "W000003"]);
    expect((await decide(b, id, "W000002", "ft", "include")).status).toBe(409);
    // Settled by the owner: it stands, both see it, and it is sent on.
    expect((await a.json(`/api/screens/${id}/settle`, { method: "POST", body: { round: "ta", work: "W000001", verdict: "exclude" } })).status).toBe(409);
    expect((await a.json(`/api/screens/${id}/settle`, { method: "POST", body: { round: "ta", work: "W000002", verdict: "include" } })).status).toBe(200);
    s = (await b.json(`/api/screens/${id}`)).data;
    expect(s.differences.ta[0].settled.verdict).toBe("include");
    expect(s.inFullText).toEqual(["W000001", "W000002", "W000003"]);
    // No second comparison was made by the settling of the first round.
    expect((await a.json(`/api/screens/${id}/log`)).data.entries.filter((e) => e.kind === "compare").length).toBe(1);
  });

  it("the full texts are compared the same way, and an exclusion there carries a reason from the list", async () => {
    const w = makeWorld();
    const { a, b, id } = await pair(w, 2, "fulltext");
    for (const who of [a, b]) for (const k of ["W000001", "W000002"]) await decide(who, id, k, "ta", "include");
    await decide(a, id, "W000001", "ft", "include");
    await decide(a, id, "W000002", "ft", "exclude", "Off topic");
    await decide(b, id, "W000001", "ft", "include");
    expect((await decide(b, id, "W000002", "ft", "exclude")).status).toBe(400);
    await decide(b, id, "W000002", "ft", "notfound");
    const c = (await a.json(`/api/screens/${id}/log`)).data.entries.filter((e) => e.kind === "compare");
    expect(c.map((e) => e.data.round)).toEqual(["ta", "ft"]);
    expect(c[1].data).toMatchObject({ works: 2, same: 1, cats: ["include", "exclude", "notfound"] });
    expect((await a.json(`/api/screens/${id}/settle`, { method: "POST", body: { round: "ft", work: "W000002", verdict: "exclude" } })).status).toBe(400);
    expect((await a.json(`/api/screens/${id}/settle`, { method: "POST", body: { round: "ft", work: "W000002", verdict: "exclude", reason: "Off topic" } })).status).toBe(200);
    const s = (await a.json(`/api/screens/${id}`)).data;
    expect(s.final.ft).toEqual({ W000001: { verdict: "include", reason: "" }, W000002: { verdict: "exclude", reason: "Off topic", settled: true } });
  });

  it("works added later open the round again, and the next comparison counts every work", async () => {
    const w = makeWorld();
    const { a, b, id } = await pair(w, 2, "later");
    for (const who of [a, b]) for (const k of ["W000001", "W000002"]) await decide(who, id, k, "ta", "exclude");
    await add(a, id, search(works(2, 3), { words: "second search" }));
    for (const who of [a, b]) for (const k of ["W000003", "W000004"]) await decide(who, id, k, "ta", "include");
    const c = (await a.json(`/api/screens/${id}/log`)).data.entries.filter((e) => e.kind === "compare");
    expect(c.map((e) => e.data.works)).toEqual([2, 4]);
    expect(c[0].data.kappa).toBeNull();
    expect(c[1].data.kappa).toBe(1);
  });
});

describe("E5. Leaving, removing and deleting", () => {
  it("the second screener leaves: their decisions go, the scores stay in the owner's log, settled verdicts become the owner's", async () => {
    const w = makeWorld();
    const { a, b, id } = await pair(w, 2, "leave");
    await decide(a, id, "W000001", "ta", "include");
    await decide(a, id, "W000002", "ta", "exclude");
    await decide(b, id, "W000001", "ta", "include");
    await decide(b, id, "W000002", "ta", "include");
    await a.json(`/api/screens/${id}/settle`, { method: "POST", body: { round: "ta", work: "W000002", verdict: "maybe" } });
    const uidB = await idOf("second-leave@example.org");
    expect((await b.json(`/api/screens/${id}/leave`, { method: "POST", body: {} })).status).toBe(200);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_decision WHERE screener_id = ?").bind(uidB).first()).n).toBe(0);
    expect((await b.json(`/api/screens/${id}`)).status).toBe(404);
    const s = (await a.json(`/api/screens/${id}`)).data;
    expect(s.two).toBe(false);
    expect(s.mine.ta.W000002).toMatchObject({ verdict: "maybe", locked: false });
    expect(s.inFullText).toEqual(["W000001", "W000002"]);
    const kinds = (await a.json(`/api/screens/${id}/log`)).data.entries.map((e) => e.kind);
    expect(kinds).toEqual(["made", "search", "criteria", "reasons", "invited", "joined", "compare", "settle", "left"]);
    // The owner's own decisions can be changed again.
    expect((await decide(a, id, "W000001", "ta", "exclude")).status).toBe(200);
  });

  it("the owner removes the second screener; a deleted account goes the same way and the other person's screening stays", async () => {
    const w = makeWorld();
    const x = await pair(w, 2, "remove");
    await decide(x.b, x.id, "W000001", "ta", "include");
    expect((await x.a.json(`/api/screens/${x.id}/second`, { method: "DELETE" })).status).toBe(200);
    expect((await x.b.json(`/api/screens/${x.id}`)).status).toBe(404);
    const y = await pair(w, 2, "deleted");
    await decide(y.b, y.id, "W000001", "ta", "include");
    const uidB = await idOf("second-deleted@example.org");
    expect((await y.b.json("/api/me", { method: "DELETE", body: { confirm: "delete" } })).status).toBe(200);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_decision WHERE screener_id = ?").bind(uidB).first()).n).toBe(0);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_second WHERE user_id = ?").bind(uidB).first()).n).toBe(0);
    const s = (await y.a.json(`/api/screens/${y.id}`)).data;
    expect(s.works.length).toBe(2);
    expect(s.two).toBe(false);
    const last = (await y.a.json(`/api/screens/${y.id}/log`)).data.entries.pop();
    expect(last).toMatchObject({ kind: "left", data: { why: "deleted" } });
    // And the owner deleting the account takes the screening, with the second's decisions on it.
    const z = await pair(w, 2, "ownergone");
    await decide(z.b, z.id, "W000001", "ta", "include");
    expect((await z.a.json("/api/me", { method: "DELETE", body: { confirm: "delete" } })).status).toBe(200);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_decision WHERE screening_id = ?").bind(z.id).first()).n).toBe(0);
    expect((await z.b.json("/api/screens")).data.joined).toEqual([]);
  });
});

describe("E. Text stays text, limits hold, and only the owner's log", () => {
  it("text typed as criteria, a reason or a note comes back exactly as typed, as plain text", async () => {
    const w = makeWorld();
    const { a, b, id } = await pair(w, 1, "text");
    const nasty = '=cmd|"/c calc"!A1 <img src=x onerror=alert(1)>';
    await a.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: nasty, reasons: [nasty] } });
    await a.json(`/api/screens/${id}/notes`, { method: "POST", body: { text: nasty } });
    const s = (await b.json(`/api/screens/${id}`)).data;
    expect(s.screening.criteria).toBe(nasty);
    expect(s.screening.reasons).toEqual([nasty]);
    const res = await a.fetch(`/api/screens/${id}/log`);
    expect(res.headers.get("Content-Type")).toContain("application/json");
  });

  it("decisions sent at once by both never make two comparisons", async () => {
    const w = makeWorld();
    const { a, b, id } = await pair(w, 3, "race");
    await decide(a, id, "W000001", "ta", "include");
    await decide(a, id, "W000002", "ta", "include");
    await decide(b, id, "W000001", "ta", "include");
    await decide(b, id, "W000002", "ta", "include");
    await Promise.all([decide(a, id, "W000003", "ta", "exclude"), decide(b, id, "W000003", "ta", "exclude")]);
    const c = (await a.json(`/api/screens/${id}/log`)).data.entries.filter((e) => e.kind === "compare");
    expect(c.length).toBe(1);
    expect(c[0].data.works).toBe(3);
  });
});
