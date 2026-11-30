// Batch 6, Parts B, C and D: Screen, the counts behind the Review Flow Figure,
// and the Research Log (master plan, section 18, stage 2, batch 6). Each test
// fails without its part.
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { Browser, makeWorld, setOpen } from "./helpers.js";
import { member, idOf, project, screening, works, search, add, decide } from "./batch6-helpers.js";

describe("B1. Works go into a screening", () => {
  it("one screening for each project; works from a view of the Library, each once, with the search kept", async () => {
    const w = makeWorld();
    const a = await member(w, "screen1@example.org");
    const pid = await project(a);
    const id = await screening(a, pid);
    expect(await screening(a, pid)).toBe(id);
    const first = await add(a, id, search(works(10)));
    expect(first.status).toBe(201);
    expect(first.data).toMatchObject({ n: 1, found: 10, added: 10, duplicates: 0 });
    const second = await add(a, id, search(works(10, 6), { words: "nationalism" }));
    expect(second.data).toMatchObject({ n: 2, found: 10, added: 5, duplicates: 5 });
    const s = (await a.json(`/api/screens/${id}`)).data;
    expect(s.works.length).toBe(15);
    expect(s.works[0][0]).toBe("W000001");
    expect(s.works[14][0]).toBe("W000015");
    expect(s.sources.map((x) => [x.n, x.found, x.added, x.lib_count, x.lib_updated, x.words])).toEqual([
      [1, 10, 10, 8032, "2026-10-05T21:49:32Z", "populism"],
      [2, 10, 5, 8032, "2026-10-05T21:49:32Z", "nationalism"]
    ]);
  });

  it("a search must come from the Library's own page, and every work must look like the Library's", async () => {
    const w = makeWorld();
    const a = await member(w, "screen2@example.org");
    const id = await screening(a, await project(a));
    expect((await add(a, id, search(works(2), { address: "https://evil.example/library/" }))).status).toBe(400);
    expect((await add(a, id, search(works(2), { address: "javascript:alert(1)" }))).status).toBe(400);
    expect((await add(a, id, search([{ id: "../../x", title: "x" }]))).status).toBe(400);
    expect((await add(a, id, search([{ id: "<b>", title: "x" }]))).status).toBe(400);
    const s = (await a.json(`/api/screens/${id}`)).data;
    expect(s.works.length).toBe(0);
  });

  it("the works of the project and of the shelf, read by the server itself", async () => {
    const w = makeWorld();
    const a = await member(w, "screen3@example.org");
    const pid = await project(a);
    for (const ref of ["ABC12345", "DEF67890", "GHI11111"]) {
      await a.json("/api/keep", { method: "POST", body: { kind: "work", ref, title: "Title " + ref, year: "2019" } });
    }
    await a.json(`/api/projects/${pid}/things`, { method: "POST", body: { kind: "work", ref: "ABC12345" } });
    const id = await screening(a, pid);
    const p = await add(a, id, { source: { kind: "project" } });
    expect(p.data).toMatchObject({ found: 1, added: 1 });
    const sh = await add(a, id, { source: { kind: "shelf" } });
    expect(sh.data).toMatchObject({ found: 3, added: 2, duplicates: 1 });
    const s = (await a.json(`/api/screens/${id}`)).data;
    expect(s.works.map((x) => x[0]).sort()).toEqual(["ABC12345", "DEF67890", "GHI11111"]);
  });

  it("a guest screens 200 works at most; more is refused whole, also when sent at once", async () => {
    const w = makeWorld();
    const g = new Browser(w);
    await setOpen(true);
    await g.guest();
    const id = await screening(g, await project(g));
    const big = await add(g, id, search(works(201)));
    expect(big.status).toBe(409);
    expect(big.data.error).toContain("200");
    // Three searches sent at the same moment: never past the limit, and each
    // one refused is told so in words.
    const tries = await Promise.all([0, 1, 2].map((k) => add(g, id, search(works(90, 1 + k * 90)))));
    expect(tries.filter((r) => r.status === 201).length).toBeGreaterThanOrEqual(1);
    tries.filter((r) => r.status !== 201).forEach((r) => { expect(r.status).toBe(409); expect(r.data.error).toBeTruthy(); });
    const count = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_work WHERE screening_id = ?").bind(id).first()).n;
    expect(await count()).toBeLessThanOrEqual(200);
    // Sent again one by one, two fit and the third is refused whole.
    for (const k of [0, 1]) await add(g, id, search(works(90, 1 + k * 90)));
    expect(await count()).toBe(180);
    expect((await add(g, id, search(works(90, 181)))).status).toBe(409);
    expect(await count()).toBe(180);
  });

  it("an account screens 5,000 works at most", async () => {
    const w = makeWorld();
    const a = await member(w, "screen5k@example.org");
    const id = await screening(a, await project(a));
    expect((await add(a, id, search(works(5001)))).status).toBe(409);
    expect((await add(a, id, search(works(5000)))).status).toBe(201);
    expect((await add(a, id, search(works(1, 9000)))).status).toBe(409);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_work WHERE screening_id = ?").bind(id).first();
    expect(n.n).toBe(5000);
  });
});

describe("B2. The two rounds", () => {
  it("titles and abstracts, then the full texts of the works kept; an exclusion of a full text needs a reason from the list", async () => {
    const w = makeWorld();
    const a = await member(w, "rounds@example.org");
    const id = await screening(a, await project(a));
    await add(a, id, search(works(4)));
    await a.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: "Peer-reviewed works on populist foreign policy.", reasons: ["Not about foreign policy", "Not peer reviewed"] } });
    expect((await decide(a, id, "W000001", "ta", "include")).status).toBe(200);
    expect((await decide(a, id, "W000002", "ta", "maybe")).status).toBe(200);
    expect((await decide(a, id, "W000003", "ta", "exclude")).status).toBe(200);
    expect((await decide(a, id, "W000003", "ta", "exclude", "Not peer reviewed")).status).toBe(200);
    // Not sent on, so no full-text decision.
    expect((await decide(a, id, "W000003", "ft", "include")).status).toBe(409);
    expect((await decide(a, id, "W000004", "ft", "include")).status).toBe(409);
    // Sent on.
    expect((await decide(a, id, "W000001", "ft", "include")).status).toBe(200);
    expect((await decide(a, id, "W000002", "ft", "exclude")).status).toBe(400);
    expect((await decide(a, id, "W000002", "ft", "exclude", "Made up")).status).toBe(400);
    expect((await decide(a, id, "W000002", "ft", "exclude", "Not about foreign policy")).status).toBe(200);
    // A verdict of the other round, and a work not in the screening, are refused.
    expect((await decide(a, id, "W000004", "ta", "notfound")).status).toBe(400);
    expect((await decide(a, id, "W999999", "ta", "include")).status).toBe(404);
    const s = (await a.json(`/api/screens/${id}`)).data;
    expect(s.inFullText).toEqual(["W000001", "W000002"]);
    expect(s.final.ft.W000002).toEqual({ verdict: "exclude", reason: "Not about foreign policy" });
    expect(s.progress.ta).toMatchObject({ mine: 3, of: 4 });
  });

  it("keeps the day first made, the day last changed and how many times; U takes it back", async () => {
    const w = makeWorld();
    const a = await member(w, "changes@example.org");
    const id = await screening(a, await project(a));
    await add(a, id, search(works(2)));
    await decide(a, id, "W000001", "ta", "include");
    await decide(a, id, "W000001", "ta", "include");
    await decide(a, id, "W000001", "ta", "exclude");
    await decide(a, id, "W000001", "ta", "maybe");
    const row = await env.DB.prepare("SELECT * FROM screen_decision WHERE screening_id = ? AND work = 'W000001'").bind(id).first();
    expect(row.changes).toBe(2);
    expect(row.first_at <= row.changed_at).toBe(true);
    expect((await decide(a, id, "W000001", "ta", null)).status).toBe(200);
    const gone = await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_decision WHERE screening_id = ?").bind(id).first();
    expect(gone.n).toBe(0);
    const day = await env.DB.prepare("SELECT * FROM screen_day WHERE screening_id = ?").bind(id).first();
    expect(day).toMatchObject({ include: 1, exclude: 1, maybe: 1, changed: 2, undone: 1 });
  });

  it("criteria and reasons are plain text, with limits", async () => {
    const w = makeWorld();
    const a = await member(w, "criteria@example.org");
    const id = await screening(a, await project(a));
    expect((await a.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: "x".repeat(4001) } })).status).toBe(413);
    expect((await a.json(`/api/screens/${id}`, { method: "PATCH", body: { reasons: Array.from({ length: 21 }, (_, i) => "R" + i) } })).status).toBe(413);
    expect((await a.json(`/api/screens/${id}`, { method: "PATCH", body: { reasons: ["a\nb"] } })).status).toBe(200);
    const s = (await a.json(`/api/screens/${id}`)).data;
    expect(s.screening.reasons).toEqual(["a b"]);
  });
});

describe("B and D. Nobody else reads a screening, and the log cannot be changed", () => {
  it("another reader, a guest, someone signed out and another site reach nothing", async () => {
    const w = makeWorld();
    const a = await member(w, "ownerx@example.org");
    const b = await member(w, "strangerx@example.org");
    const id = await screening(a, await project(a));
    await add(a, id, search(works(3)));
    await decide(a, id, "W000001", "ta", "include");
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    for (const who of [b, g]) {
      expect((await who.json(`/api/screens/${id}`)).status).toBe(404);
      expect((await who.json(`/api/screens/${id}/log`)).status).toBe(404);
      expect((await decide(who, id, "W000002", "ta", "include")).status).toBe(404);
      expect((await add(who, id, search(works(1, 50)))).status).toBe(404);
      expect((await who.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: "mine now" } })).status).toBe(404);
      expect((await who.json(`/api/screens/${id}/notes`, { method: "POST", body: { text: "hello" } })).status).toBe(404);
      expect((await who.json(`/api/screens/${id}`, { method: "DELETE", body: { confirm: "delete" } })).status).toBe(404);
      const list = (await who.json("/api/screens")).data;
      expect(JSON.stringify(list)).not.toContain(id);
    }
    const out = new Browser(w);
    expect((await out.json(`/api/screens/${id}`)).status).toBe(401);
    expect((await a.json(`/api/screens/${id}`, { origin: "https://evil.example" })).status).toBe(403);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_decision WHERE screening_id = ?").bind(id).first();
    expect(left.n).toBe(1);
  });

  it("the log keeps every search, version, note and day; no route changes or deletes an entry, and the database refuses a change", async () => {
    const w = makeWorld();
    const a = await member(w, "logx@example.org");
    const id = await screening(a, await project(a, "Defence and Populism"));
    await add(a, id, search(works(5)));
    await a.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: "First version" } });
    await a.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: "Second version" } });
    await a.json(`/api/screens/${id}`, { method: "PATCH", body: { reasons: ["Off topic"] } });
    await a.json(`/api/screens/${id}/notes`, { method: "POST", body: { text: "=HYPERLINK(\"x\") <script>alert(1)</script>" } });
    await decide(a, id, "W000001", "ta", "exclude");
    const log = (await a.json(`/api/screens/${id}/log`)).data;
    expect(log.entries.map((e) => e.kind)).toEqual(["made", "search", "criteria", "criteria", "reasons", "note"]);
    expect(log.entries[0].data.project).toBe("Defence and Populism");
    expect(log.entries[1].data).toMatchObject({ found: 5, added: 5, duplicates: 0, libCount: 8032, words: "populism" });
    expect(log.entries[5].data.text).toBe("=HYPERLINK(\"x\") <script>alert(1)</script>");
    expect(log.days[0]).toMatchObject({ round: "ta", exclude: 1 });
    // No door to change or delete one entry.
    for (const [method, path] of [["PATCH", "/notes"], ["DELETE", "/notes"], ["PATCH", "/log"], ["DELETE", "/log"], ["POST", "/log"]]) {
      expect((await a.json(`/api/screens/${id}${path}`, { method, body: { seq: 6, text: "changed" } })).status).toBe(404);
    }
    await expect(env.DB.prepare("UPDATE screen_log SET data = '{}' WHERE screening_id = ?").bind(id).run()).rejects.toThrow();
    const again = (await a.json(`/api/screens/${id}/log`)).data;
    expect(again.entries).toEqual(log.entries);
  });

  it("the reader's own entries are limited, the server's own never refused", async () => {
    const w = makeWorld();
    const a = await member(w, "logfull@example.org");
    const id = await screening(a, await project(a));
    const owner = await idOf("logfull@example.org");
    const many = [];
    for (let i = 0; i < 1000; i++) many.push(env.DB.prepare("INSERT INTO screen_log (id, screening_id, user_id, seq, at, kind, data) VALUES (?, ?, ?, ?, ?, 'note', '{}')").bind("n" + i, id, owner, 100 + i, "2026-11-17"));
    await env.DB.batch(many);
    expect((await a.json(`/api/screens/${id}/notes`, { method: "POST", body: { text: "one more" } })).status).toBe(409);
    expect((await a.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: "new" } })).status).toBe(409);
    expect((await add(a, id, search(works(2)))).status).toBe(201);
  });
});

describe("B. A screening goes with its account, moves with a guest, and stays when its project goes", () => {
  it("a guest's screening, decisions and log move to the account at sign-up", async () => {
    const w = makeWorld();
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    const pid = await project(g);
    const id = await screening(g, pid);
    await add(g, id, search(works(3)));
    await decide(g, id, "W000001", "ta", "include");
    await g.signUp("fromguest@example.org");
    const s = (await g.json(`/api/screens/${id}`)).data;
    expect(s.role).toBe("owner");
    expect(s.mine.ta.W000001.verdict).toBe("include");
    expect((await g.json(`/api/screens/${id}/log`)).data.entries.length).toBe(2);
  });

  it("deleting a project leaves its screening, loose; deleting the screening takes everything of it", async () => {
    const w = makeWorld();
    const a = await member(w, "loose@example.org");
    const pid = await project(a);
    const id = await screening(a, pid);
    await add(a, id, search(works(3)));
    await a.json(`/api/projects/${pid}`, { method: "DELETE" });
    const s = (await a.json(`/api/screens/${id}`)).data;
    expect(s.screening.projectId).toBeNull();
    expect(s.works.length).toBe(3);
    expect((await a.json(`/api/screens/${id}`, { method: "DELETE", body: {} })).status).toBe(400);
    expect((await a.json(`/api/screens/${id}`, { method: "DELETE", body: { confirm: "delete" } })).status).toBe(200);
    for (const t of ["screen_work", "screen_log", "screen_source"]) {
      expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE screening_id = ?`).bind(id).first()).n).toBe(0);
    }
  });

  it("Download Everything holds the screening, and a deleted account takes it all", async () => {
    const w = makeWorld();
    const a = await member(w, "export6@example.org");
    const id = await screening(a, await project(a));
    await add(a, id, search(works(2)));
    await decide(a, id, "W000002", "ta", "exclude");
    const res = await a.fetch("/api/me/export");
    expect(res.status).toBe(200);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const { unzipSync, strFromU8 } = await import("fflate");
    const files = unzipSync(bytes);
    const data = JSON.parse(strFromU8(files["screenings.json"]));
    expect(data.yours[0].works[1]).toMatchObject({ library_id: "W000002", your_titles_and_abstracts: { verdict: "exclude" } });
    expect(data.yours[0].log.length).toBe(2);
    const uid = await idOf("export6@example.org");
    const del = await a.json("/api/me", { method: "DELETE", body: { confirm: "delete" } });
    expect(del.status).toBe(200);
    for (const t of ["screening", "screen_work", "screen_log", "screen_source", "screen_day"]) {
      expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).bind(uid).first()).n).toBe(0);
    }
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM screen_decision WHERE screener_id = ?").bind(uid).first()).n).toBe(0);
  });

  it("the editor's desk reads no screening", async () => {
    const w = makeWorld();
    const ed = new Browser(w);
    await ed.signUp("editor@populiverse.com");
    const a = await member(w, "deskx@example.org");
    const id = await screening(a, await project(a, "SECRET-PROJECT"));
    await add(a, id, search(works(2)));
    await a.json(`/api/screens/${id}`, { method: "PATCH", body: { criteria: "SECRET-CRITERIA" } });
    for (const path of ["/api/desk/summary", "/api/desk/accounts.csv", "/api/desk/feedback"]) {
      const res = await ed.fetch(path);
      const body = await res.text();
      expect(body).not.toContain("SECRET-CRITERIA");
      expect(body).not.toContain("SECRET-PROJECT");
    }
    expect((await ed.json(`/api/screens/${id}`)).status).toBe(404);
  });
});
