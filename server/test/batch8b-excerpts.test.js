// Stage 2, batch 8b, Part D: Your Own Excerpts. The attack tests of the plan:
// nobody reads another's excerpts or codes, by any door (the tool, the
// exports, Download Everything); a second screener reaches none of the
// owner's; text typed as a passage, a code or a definition stays as it was
// typed; the limits hold under requests sent at once; a deleted account takes
// its excerpts with it. The kit and the files of Parts E and F are made in the
// browser from these same routes, and are tested by scripts/test_excerpts.js.
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { unzipSync, strFromU8 } from "fflate";
import { Browser, makeWorld, setOpen, EDITOR } from "./helpers.js";
import { member, idOf, project, screening } from "./batch6-helpers.js";
import { nightly } from "../src/cleanup.js";
import { forgetRows } from "../src/keep.js";

const count = async (t, where = "", ...args) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} ${where}`).bind(...args).first()).n;
const open = async (b, pid) => (await b.json("/api/codebooks", { method: "POST", body: { project: pid } })).data.id;
const code = (b, book, name, more = {}) => b.json(`/api/codebooks/${book}/codes`, { method: "POST", body: { name, ...more } });
const work = { source: "work", ref: "SKWRU256", reference: "Aalberg, Toril, et al., eds. 2016. Populist Political Communication in Europe. Routledge.", short: "Aalberg et al. 2016", doi: "10.4324/9781315623016", year: "2016" };
const excerpt = (b, book, body) => b.json(`/api/codebooks/${book}/excerpts`, { method: "POST", body: { ...work, page: "12", ...body } });
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();

describe("D1 and D2. A codebook for each project, codes and passages", () => {
  it("one codebook for each project; codes with a name, a definition and one of six colours", async () => {
    const w = makeWorld();
    const a = await member(w, "ex1@example.org");
    const pid = await project(a, "Populist foreign policy");
    const book = await open(a, pid);
    expect(await open(a, pid)).toBe(book);
    expect(await count("codebook")).toBe(1);

    const c1 = await code(a, book, "Sovereignty", { definition: "Claims to take back control", colour: "plum" });
    expect(c1.status).toBe(201);
    expect(c1.data.code).toMatchObject({ name: "Sovereignty", colour: "plum" });
    const c2 = await code(a, book, "Elites");
    expect(c2.data.code.colour).toBe("plum"); // the next of the six in turn (moss, plum, ...)
    expect((await code(a, book, "sovereignty")).status).toBe(409);
    expect((await code(a, book, "Other", { colour: "red" })).status).toBe(400);
    expect((await code(a, book, "x".repeat(81))).status).toBe(413);
    expect((await code(a, book, "Ok", { definition: "y".repeat(301) })).status).toBe(413);
    expect((await code(a, book, "   ")).status).toBe(400);

    const list = (await a.json("/api/codebooks")).data;
    expect(list.codebooks).toHaveLength(1);
    expect(list.codebooks[0]).toMatchObject({ id: book, project_id: pid, title: "Populist foreign policy", codes: 2, excerpts: 0 });
    expect(list).toMatchObject({ limit: 2000, codesLimit: 100, guest: false });
  });

  it("a passage of 2,000 characters at most, with its page and its codes; one line says the rest", async () => {
    const w = makeWorld();
    const a = await member(w, "ex2@example.org");
    const book = await open(a, await project(a));
    const s = (await code(a, book, "Sovereignty")).data.code.id;
    const e = (await code(a, book, "Elites")).data.code.id;
    const r = await excerpt(a, book, { passage: "  The people against\r\n\r\n\r\nthe elite.  ", page: "541–543", codes: [s, e, s] });
    expect(r.status).toBe(201);
    expect(r.data.excerpt).toMatchObject({ passage: "The people against\n\nthe elite.", page: "541–543", source: "work", ref: "SKWRU256" });
    // characters as the database counts them: 2,000 signs that take two units each are taken
    expect((await excerpt(a, book, { passage: "😀".repeat(2000) })).status).toBe(201);
    const over = await excerpt(a, book, { passage: "a".repeat(2001) });
    expect(over.status).toBe(413);
    expect(over.data.error).toBe("A passage holds 2,000 characters at most.");
    expect((await excerpt(a, book, { passage: "" })).status).toBe(400);
    expect((await excerpt(a, book, { passage: "x", page: "p".repeat(41) })).status).toBe(413);
    expect((await excerpt(a, book, { passage: "x", ref: "<script>" })).status).toBe(400);
    expect((await excerpt(a, book, { passage: "x", source: "pdf" })).status).toBe(400);

    const got = (await a.json(`/api/codebooks/${book}`)).data;
    expect(got.excerpts).toHaveLength(2);
    expect(got.excerpts[0].codes).toEqual([s, e]);
    expect(got.codes.map((c) => [c.name, c.n])).toEqual([["Sovereignty", 1], ["Elites", 1]]);
    expect(got.count).toBe(2);
  });

  it("a code is renamed, merged into another, or deleted; its passages stay", async () => {
    const w = makeWorld();
    const a = await member(w, "ex3@example.org");
    const book = await open(a, await project(a));
    const s = (await code(a, book, "Sovereignty")).data.code.id;
    const e = (await code(a, book, "Elites")).data.code.id;
    const p = (await code(a, book, "People")).data.code.id;
    const x1 = (await excerpt(a, book, { passage: "one", codes: [s, e] })).data.excerpt.id;
    const x2 = (await excerpt(a, book, { passage: "two", codes: [e] })).data.excerpt.id;
    await excerpt(a, book, { passage: "three", codes: [p] });

    expect((await a.json(`/api/codes/${s}`, { method: "PATCH", body: { name: "Taking Back Control", colour: "slate" } })).status).toBe(200);
    expect((await a.json(`/api/codes/${s}`, { method: "PATCH", body: { name: "elites" } })).status).toBe(409);
    expect((await a.json(`/api/codes/${s}`, { method: "PATCH", body: { colour: "blue" } })).status).toBe(400);

    const m = await a.json(`/api/codes/${e}/merge`, { method: "POST", body: { into: s } });
    expect(m.data).toMatchObject({ merged: true, moved: 2 });
    expect((await a.json(`/api/codes/${s}/merge`, { method: "POST", body: { into: s } })).status).toBe(400);
    let got = (await a.json(`/api/codebooks/${book}`)).data;
    expect(got.codes.map((c) => [c.name, c.n])).toEqual([["Taking Back Control", 2], ["People", 1]]);
    expect(got.excerpts.find((x) => x.id === x1).codes).toEqual([s]);
    expect(got.excerpts.find((x) => x.id === x2).codes).toEqual([s]);

    const d = await a.json(`/api/codes/${p}`, { method: "DELETE" });
    expect(d.data).toMatchObject({ deleted: true, carried: 1 });
    got = (await a.json(`/api/codebooks/${book}`)).data;
    expect(got.excerpts).toHaveLength(3);
    expect(got.excerpts[2].codes).toEqual([]);

    // a passage changed: its words, its page and its codes
    expect((await a.json(`/api/excerpts/${x2}`, { method: "PATCH", body: { passage: "two, mended", page: "7", codes: [] } })).status).toBe(200);
    got = (await a.json(`/api/codebooks/${book}`)).data;
    expect(got.excerpts[1]).toMatchObject({ passage: "two, mended", page: "7", codes: [] });
    expect((await a.json(`/api/excerpts/${x2}`, { method: "DELETE" })).status).toBe(200);
    expect(await count("excerpt")).toBe(2);
  });

  it("a work of the imported library: the server reads its reference itself", async () => {
    const w = makeWorld();
    const a = await member(w, "ex4@example.org");
    await a.json("/api/bring", { method: "POST", body: { works: [{ title: "The Populist Zeitgeist", people: "Mudde, Cas", year: "2004", container: "Government and Opposition", doi: "10.1111/j.1477-7053.2004.00135.x" }] } });
    const own = (await a.json("/api/bring")).data.works[0];
    const book = await open(a, await project(a));
    const r = await excerpt(a, book, { source: "own", ref: own.id, reference: "SOMETHING ELSE", short: "Not Me 1999", passage: "Populism is an ideology." });
    expect(r.status).toBe(201);
    expect(r.data.excerpt).toMatchObject({
      source: "own", ref: own.id, short: "Mudde 2004", doi: "10.1111/j.1477-7053.2004.00135.x", year: "2004",
      reference: "Mudde, Cas. (2004). The Populist Zeitgeist. Government and Opposition"
    });
    expect((await excerpt(a, book, { source: "own", ref: "no-such-work", passage: "x" })).status).toBe(404);
  });

  it("a deleted project leaves its codebook loose, under the project's title", async () => {
    const w = makeWorld();
    const a = await member(w, "ex5@example.org");
    const pid = await project(a, "Old project");
    const book = await open(a, pid);
    await excerpt(a, book, { passage: "kept" });
    expect((await a.json(`/api/projects/${pid}`, { method: "DELETE" })).status).toBe(200);
    const got = (await a.json(`/api/codebooks/${book}`)).data;
    expect(got.codebook).toMatchObject({ projectId: null, title: "Old project" });
    expect(got.excerpts).toHaveLength(1);
    expect((await a.json(`/api/codebooks/${book}`, { method: "DELETE" })).status).toBe(200);
    expect(await count("excerpt")).toBe(0);
  });
});

describe("D2. The limits hold, under requests sent at once", () => {
  it("100 codes for a project", async () => {
    const w = makeWorld();
    const a = await member(w, "lim1@example.org");
    const book = await open(a, await project(a));
    const uid = await idOf("lim1@example.org");
    const t = iso(Date.now());
    const rows = Array.from({ length: 96 }, (_, i) => [crypto.randomUUID(), "Code " + i, i + 1]);
    await env.DB.prepare(
      `INSERT INTO code (id, codebook_id, user_id, name, definition, colour, pos, created_at, updated_at)
       SELECT j.value ->> 0, ?1, ?2, j.value ->> 1, '', 'moss', j.value ->> 2, ?3, ?3 FROM json_each(?4) j`
    ).bind(book, uid, t, JSON.stringify(rows)).run();
    const at = await Promise.all(Array.from({ length: 10 }, (_, i) => code(a, book, "At once " + i)));
    expect(at.filter((r) => r.status === 201)).toHaveLength(4);
    expect(at.filter((r) => r.status === 409).every((r) => r.data.error === "A project holds 100 codes.")).toBe(true);
    expect(await count("code")).toBe(100);
  });

  it("100 passages for a guest and 2,000 for an account, in all their projects", async () => {
    const w = makeWorld();
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    const gb = await open(g, await project(g, "Guest one"));
    const gb2 = await open(g, await project(g, "Guest two"));
    const first = await Promise.all(Array.from({ length: 60 }, (_, i) => excerpt(g, gb, { passage: "g" + i })));
    const second = await Promise.all(Array.from({ length: 60 }, (_, i) => excerpt(g, gb2, { passage: "h" + i })));
    const made = first.concat(second).filter((r) => r.status === 201).length;
    expect(made).toBe(100);
    const refused = first.concat(second).find((r) => r.status === 409);
    expect(refused.data.error).toBe("A guest keeps 100 passages. Sign up to keep up to 2,000.");
    expect(await count("excerpt")).toBe(100);

    const a = await member(w, "lim2@example.org");
    const book = await open(a, await project(a));
    const uid = await idOf("lim2@example.org");
    const t = iso(Date.now());
    const rows = Array.from({ length: 1995 }, (_, i) => [crypto.randomUUID(), i + 1]);
    for (let i = 0; i < rows.length; i += 500) {
      await env.DB.prepare(
        `INSERT INTO excerpt (id, codebook_id, user_id, source, ref, passage, pos, created_at, updated_at)
         SELECT j.value ->> 0, ?1, ?2, 'work', 'W1', 'x', j.value ->> 1, ?3, ?3 FROM json_each(?4) j`
      ).bind(book, uid, t, JSON.stringify(rows.slice(i, i + 500))).run();
    }
    const at = await Promise.all(Array.from({ length: 12 }, (_, i) => excerpt(a, book, { passage: "at once " + i })));
    expect(at.filter((r) => r.status === 201)).toHaveLength(5);
    expect(at.find((r) => r.status === 409).data.error).toBe("An account keeps 2,000 passages.");
    expect(await count("excerpt", "WHERE user_id = ?", uid)).toBe(2000);
  });

  // Fable's check of batch 8b, M1. A codebook stays, loose, when its project
  // is deleted. Without a limit on codebooks, a project made, coded and
  // deleted again and again would fill the database with codes, 100 at a time.
  it("no more codebooks than projects, the loose ones counted, also under requests sent at once", async () => {
    const w = makeWorld();
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    // three times: a project, its codebook with a code, and the project deleted
    for (let i = 0; i < 3; i++) {
      const pid = await project(g, "Round " + i);
      const book = await open(g, pid);
      expect((await code(g, book, "Code " + i)).status).toBe(201);
      expect((await g.json(`/api/projects/${pid}`, { method: "DELETE" })).status).toBe(200);
    }
    expect(await count("codebook")).toBe(3);
    // a fourth is refused in words, and nothing is written
    const p4 = await project(g, "Fourth");
    const refused = await g.json("/api/codebooks", { method: "POST", body: { project: p4 } });
    expect(refused.status).toBe(409);
    expect(refused.data.error).toBe("You can keep excerpts for 3 projects. Delete the excerpts of a deleted project first.");
    expect(await count("codebook")).toBe(3);
    expect(await count("code")).toBe(3);
    // one loose codebook deleted: there is room for one, and two projects ask at once
    const loose = (await g.json("/api/codebooks")).data.codebooks.find((b) => !b.project_id);
    expect((await g.json(`/api/codebooks/${loose.id}`, { method: "DELETE" })).status).toBe(200);
    const p5 = await project(g, "Fifth");
    const at = await Promise.all([p4, p5, p4, p5].map((p) => g.json("/api/codebooks", { method: "POST", body: { project: p } })));
    const made = at.filter((r) => r.status === 200);
    expect(made).toHaveLength(2);                              // one project got its codebook, asked for twice
    expect(made[0].data.id).toBe(made[1].data.id);
    expect(at.filter((r) => r.status === 409)).toHaveLength(2);
    expect(await count("codebook")).toBe(3);
    // the codebook that is there opens again at the limit
    const mine = (await g.json("/api/codebooks")).data.codebooks.find((b) => b.project_id);
    expect(await open(g, mine.project_id)).toBe(mine.id);
  });
});

describe("D4 and the attack tests. Private to the account, by any door", () => {
  it("nobody reads, changes or uses another's codebook, codes or passages", async () => {
    const w = makeWorld();
    const a = await member(w, "own-a@example.org");
    const b = await member(w, "own-b@example.org");
    const pid = await project(a, "A's project");
    const book = await open(a, pid);
    const ca = (await code(a, book, "A-SECRET-CODE", { definition: "A-SECRET-DEFINITION" })).data.code.id;
    const xa = (await excerpt(a, book, { passage: "A-SECRET-PASSAGE", codes: [ca] })).data.excerpt.id;
    const bookB = await open(b, await project(b));
    const cb = (await code(b, bookB, "B code")).data.code.id;

    // the codebook
    expect((await b.json(`/api/codebooks/${book}`)).status).toBe(404);
    expect((await b.json(`/api/codebooks/${book}`, { method: "DELETE" })).status).toBe(404);
    expect((await b.json("/api/codebooks", { method: "POST", body: { project: pid } })).status).toBe(404);
    expect((await code(b, book, "Into A")).status).toBe(404);
    expect((await excerpt(b, book, { passage: "into A" })).status).toBe(404);
    // the codes
    expect((await b.json(`/api/codes/${ca}`, { method: "PATCH", body: { name: "taken" } })).status).toBe(404);
    expect((await b.json(`/api/codes/${ca}/merge`, { method: "POST", body: { into: cb } })).status).toBe(404);
    expect((await b.json(`/api/codes/${cb}/merge`, { method: "POST", body: { into: ca } })).status).toBe(400);
    expect((await b.json(`/api/codes/${ca}`, { method: "DELETE" })).status).toBe(404);
    // the passages
    expect((await b.json(`/api/excerpts/${xa}`, { method: "PATCH", body: { passage: "taken" } })).status).toBe(404);
    expect((await b.json(`/api/excerpts/${xa}`, { method: "DELETE" })).status).toBe(404);
    // A's code on B's passage: never linked
    const xb = (await excerpt(b, bookB, { passage: "B's", codes: [ca, cb] })).data.excerpt.id;
    expect((await b.json(`/api/codebooks/${bookB}`)).data.excerpts[0].codes).toEqual([cb]);
    await b.json(`/api/excerpts/${xb}`, { method: "PATCH", body: { codes: [ca] } });
    expect(await count("excerpt_code", "WHERE excerpt_id = ?", xb)).toBe(0);
    // A's imported work, used by B
    await a.json("/api/bring", { method: "POST", body: { works: [{ title: "A-SECRET-WORK", year: "2001", people: "Secret, A" }] } });
    const aw = (await a.json("/api/bring")).data.works[0].id;
    expect((await excerpt(b, bookB, { source: "own", ref: aw, passage: "x" })).status).toBe(404);

    // B's list, B's codebook and B's Download Everything hold nothing of A's
    const seen = JSON.stringify([(await b.json("/api/codebooks")).data, (await b.json(`/api/codebooks/${bookB}`)).data]);
    expect(seen).not.toContain("SECRET");
    const zip = unzipSync(new Uint8Array(await (await b.fetch("/api/me/export")).arrayBuffer()));
    expect(Object.values(zip).map(strFromU8).join("\n")).not.toContain("SECRET");
    // nothing of A's changed
    const mine = (await a.json(`/api/codebooks/${book}`)).data;
    expect(mine.codes[0].name).toBe("A-SECRET-CODE");
    expect(mine.excerpts[0]).toMatchObject({ passage: "A-SECRET-PASSAGE", codes: [ca] });
  });

  it("a second screener of a screening reaches none of the owner's excerpts or codes", async () => {
    const w = makeWorld();
    const a = await member(w, "scr-owner@example.org");
    const pid = await project(a, "Screened together");
    const sid = await screening(a, pid);
    const book = await open(a, pid);
    const ca = (await code(a, book, "OWNER-CODE")).data.code.id;
    const xa = (await excerpt(a, book, { passage: "OWNER-PASSAGE", codes: [ca] })).data.excerpt.id;
    const b = await member(w, "scr-second@example.org");
    const inv = await a.json(`/api/screens/${sid}/invite`, { method: "POST", body: {} });
    expect((await b.json(`/api/join/${inv.data.key}`, { method: "POST", body: {} })).data.joined).toBe(true);
    expect((await b.json(`/api/screens/${sid}`)).data.role).toBe("second");

    expect((await b.json("/api/codebooks")).data.codebooks).toEqual([]);
    expect((await b.json(`/api/codebooks/${book}`)).status).toBe(404);
    expect((await b.json("/api/codebooks", { method: "POST", body: { project: pid } })).status).toBe(404);
    expect((await b.json(`/api/projects/${pid}`)).status).toBe(404);
    expect((await b.json(`/api/codes/${ca}`, { method: "PATCH", body: { name: "x" } })).status).toBe(404);
    expect((await b.json(`/api/excerpts/${xa}`, { method: "DELETE" })).status).toBe(404);
    const zip = unzipSync(new Uint8Array(await (await b.fetch("/api/me/export")).arrayBuffer()));
    expect(Object.values(zip).map(strFromU8).join("\n")).not.toMatch(/OWNER-(CODE|PASSAGE)/);
  });

  it("the editor's desk reads none of it", async () => {
    const w = makeWorld();
    const a = await member(w, "desk-a@example.org");
    const book = await open(a, await project(a));
    await code(a, book, "DESK-SECRET-CODE");
    await excerpt(a, book, { passage: "DESK-SECRET-PASSAGE" });
    const ed = new Browser(w);
    await ed.signUp(EDITOR);
    const seen = [];
    for (const path of ["/api/desk/summary", "/api/desk/suggestions", "/api/desk/feedback", "/api/desk/invites", "/api/codebooks"]) {
      seen.push(await (await ed.fetch(path)).text());
    }
    seen.push(await (await ed.fetch("/api/desk/accounts.csv")).text());
    expect(seen.join("\n")).not.toContain("DESK-SECRET");
    expect((await ed.json(`/api/codebooks/${book}`)).status).toBe(404);
  });

  it("text typed as a passage, a code or a definition is kept as it was typed, as text", async () => {
    const w = makeWorld();
    const a = await member(w, "text@example.org");
    const book = await open(a, await project(a));
    const nasty = `=HYPERLINK("http://evil","x") </Code><script>alert(1)</script> ]]> "quoted" \\" \${x} '; DROP`;
    const c = await code(a, book, "+" + nasty.slice(0, 60), { definition: "@" + nasty });
    expect(c.status).toBe(201);
    const x = await excerpt(a, book, { passage: nasty + "\n\nline two", page: "-12", codes: [c.data.code.id] });
    expect(x.status).toBe(201);
    const got = (await a.json(`/api/codebooks/${book}`)).data;
    expect(got.codes[0].name).toBe("+" + nasty.slice(0, 60).trim());
    expect(got.codes[0].definition).toBe("@" + nasty);
    expect(got.excerpts[0].passage).toBe(nasty + "\n\nline two");
    expect(got.excerpts[0].page).toBe("-12");
    // the answer is JSON, never a page the browser would read as HTML
    const res = await a.fetch(`/api/codebooks/${book}`);
    expect(res.headers.get("Content-Type")).toMatch(/^application\/json/);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("Download Everything holds the reader's codebooks, codes and passages", async () => {
    const w = makeWorld();
    const a = await member(w, "dl@example.org");
    const book = await open(a, await project(a, "The project"));
    const s = (await code(a, book, "Sovereignty", { definition: "Taking back control", colour: "rose" })).data.code.id;
    await excerpt(a, book, { passage: "The passage", page: "3", codes: [s] });
    const zip = unzipSync(new Uint8Array(await (await a.fetch("/api/me/export")).arrayBuffer()));
    expect(strFromU8(zip["README.txt"])).toContain("excerpts.json");
    const data = JSON.parse(strFromU8(zip["excerpts.json"]));
    expect(data.codebooks).toHaveLength(1);
    expect(data.codebooks[0]).toMatchObject({
      project: "The project",
      still_a_project: true,
      codes: [{ name: "Sovereignty", definition: "Taking back control", colour: "rose", passages: 1 }],
      passages: [{ passage: "The passage", page: "3", codes: ["Sovereignty"], work: { from: "the PopuliVerse Library", id: "SKWRU256", author_and_year: "Aalberg et al. 2016" } }]
    });
  });

  it("goes with a deleted account, with a guest cleaned up, and moves with a guest at sign-up", async () => {
    const w = makeWorld();
    const a = await member(w, "gone@example.org");
    const book = await open(a, await project(a));
    const s = (await code(a, book, "C")).data.code.id;
    await excerpt(a, book, { passage: "x", codes: [s] });
    const uid = await idOf("gone@example.org");
    expect((await a.json("/api/me", { method: "DELETE", body: { confirm: "delete" } })).status).toBe(200);
    for (const t of ["codebook", "code", "excerpt", "excerpt_code"]) expect(await count(t, "WHERE user_id = ?", uid)).toBe(0);

    // the list of what goes with a person names them itself, whatever the
    // database does on its own when the person's row goes
    const b = await member(w, "gone2@example.org");
    const bb = await open(b, await project(b));
    await excerpt(b, bb, { passage: "y", codes: [(await code(b, bb, "D")).data.code.id] });
    const bid = await idOf("gone2@example.org");
    await env.DB.batch(forgetRows(env.DB, bid));
    for (const t of ["codebook", "code", "excerpt", "excerpt_code"]) expect(await count(t, "WHERE user_id = ?", bid)).toBe(0);

    // a guest unused for 30 days is cleaned up with its passages
    await setOpen(true);
    const old = new Browser(w);
    await old.guest();
    const ob = await open(old, await project(old));
    await excerpt(old, ob, { passage: "old guest" });
    const oid = (await env.DB.prepare("SELECT user_id FROM codebook").first()).user_id;
    const now = Date.now();
    await env.DB.prepare("UPDATE session SET expiresAt = ? WHERE userId = ?").bind(iso(now - DAY), oid).run();
    await env.DB.prepare('UPDATE "user" SET createdAt = ? WHERE id = ?').bind(iso(now - 40 * DAY), oid).run();
    await nightly(w.env, now);
    expect(await count("excerpt")).toBe(0);
    expect(await count("codebook")).toBe(0);

    // a guest signs in to an account that has the same imported work already:
    // the codebook moves, and the passage points to the account's own row
    const acc = await member(w, "home@example.org");
    const theWork = { title: "Shared work", people: "Same, Author", year: "2010", doi: "10.1234/shared" };
    await acc.json("/api/bring", { method: "POST", body: { works: [theWork] } });
    const accWork = (await acc.json("/api/bring")).data.works[0].id;
    const g = new Browser(w);
    await g.guest();
    await g.json("/api/bring", { method: "POST", body: { works: [theWork] } });
    const gWork = (await g.json("/api/bring")).data.works[0].id;
    const gb = await open(g, await project(g, "Guest project"));
    const gc = (await code(g, gb, "Guest code")).data.code.id;
    await excerpt(g, gb, { source: "own", ref: gWork, passage: "guest passage", codes: [gc] });
    await g.signIn("home@example.org");
    const list = (await g.json("/api/codebooks")).data.codebooks;
    expect(list.map((x) => x.title)).toEqual(["Guest project"]);
    const got = (await g.json(`/api/codebooks/${list[0].id}`)).data;
    expect(got.guest).toBe(false);
    expect(got.excerpts[0]).toMatchObject({ source: "own", ref: accWork, passage: "guest passage", codes: [gc] });
    expect(await count("bring_work")).toBe(1);
    const hid = await idOf("home@example.org");
    for (const t of ["codebook", "code", "excerpt", "excerpt_code"]) expect(await count(t, "WHERE user_id <> ?", hid)).toBe(0);
  });
});
