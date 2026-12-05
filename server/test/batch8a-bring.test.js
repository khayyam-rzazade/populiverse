// Stage 2, batch 8, Part C: Bring Your Own Library, and the first thing readers
// send to the editor's desk. The attack tests of the plan: nobody reads
// another's imported library; a suggestion carries nothing that leads to the
// reader, and only the editor reads the list; suggestions cannot be flooded;
// text from a file stays text; a file over the limit is refused in words;
// limits hold under requests sent at once.
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { Browser, makeWorld, setOpen, EDITOR } from "./helpers.js";
import { member, idOf } from "./batch6-helpers.js";

function works(n, from = 1, extra = {}) {
  return Array.from({ length: n }, (_, i) => ({
    doi: "10.1234/work." + (from + i),
    title: "A study of populism number " + (from + i),
    people: "Reader, Ann; Second, Bo",
    year: "2020",
    container: "Journal of Tests",
    kind: "article",
    ...extra
  }));
}
const bring = (b, list) => b.json("/api/bring", { method: "POST", body: { works: list } });
const suggest = (b, dois) => b.json("/api/bring/suggest", { method: "POST", body: { dois } });
const count = async (t, where = "", ...args) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} ${where}`).bind(...args).first()).n;

describe("C. The imported library", () => {
  it("takes the works read from a file; a work twice, or already there, is counted and not added", async () => {
    const w = makeWorld();
    const a = await member(w, "bring1@example.org");
    const list = works(3).concat([
      { doi: "https://doi.org/10.1234/WORK.1", title: "Same DOI, another title" },      // the same DOI, written otherwise
      { title: "No DOI here", people: "Müller, Jan-Werner", year: "2016", kind: "book" },
      { title: "no  doi HERE!", people: "Muller, J.", year: "2016" },                    // the same work by title, year and surname
      { title: "", doi: "not a doi" },                                                     // nothing to read
      { title: "With a bad DOI", doi: "11.0/x", year: "20xx" }                              // a bad DOI is no DOI, a bad year no year
    ]);
    const r = await bring(a, list);
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ added: 5, duplicates: 2, unread: 1, total: 5 });
    const again = await bring(a, works(4));
    expect(again.data).toMatchObject({ added: 1, duplicates: 3, total: 6 });
    const got = (await a.json("/api/bring")).data;
    expect(got.count).toBe(6);
    expect(got.works.map((x) => x.doi)).toEqual(["10.1234/work.1", "10.1234/work.2", "10.1234/work.3", "", "", "10.1234/work.4"]);
    expect(got.works[4]).toMatchObject({ title: "With a bad DOI", year: "" });
  });

  it("keeps only the fields of a work: notes, keywords, abstracts and the file's name never come in", async () => {
    const w = makeWorld();
    const a = await member(w, "bring2@example.org");
    const one = { ...works(1)[0], note: "SECRET-NOTE", abstract: "SECRET-ABSTRACT", keywords: "SECRET-KEY", file: "SECRET-FILE.bib", key: "SECRET-CITEKEY" };
    await a.json("/api/bring", { method: "POST", body: { works: [one], file: "SECRET-NAME.bib" } });
    const rows = (await env.DB.prepare("SELECT * FROM bring_work").all()).results;
    expect(JSON.stringify(rows)).not.toContain("SECRET");
    expect(JSON.stringify((await a.json("/api/bring")).data)).not.toContain("SECRET");
  });

  it("a file over the limit is refused in words: 200 for a guest, 5,000 for an account", async () => {
    const w = makeWorld();
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    const big = await bring(g, works(201));
    expect(big.status).toBe(413);
    expect(big.data.error).toContain("A guest can bring 200");
    expect((await bring(g, works(150))).status).toBe(200);
    const over = await bring(g, works(60, 1000));
    expect(over.status).toBe(409);
    expect(over.data.error).toContain("200");
    expect(await count("bring_work")).toBe(150);
    const a = await member(w, "bring3@example.org");
    expect((await bring(a, works(5001))).status).toBe(413);
    expect((await bring(a, works(5000))).status).toBe(200);
    expect((await bring(a, works(1, 9000))).status).toBe(409);
    expect(await count("bring_work", "WHERE user_id = ?", await idOf("bring3@example.org"))).toBe(5000);
  });

  it("the limit holds under files sent at once", async () => {
    const w = makeWorld();
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    const tries = await Promise.all([0, 1, 2].map((k) => bring(g, works(90, 1 + k * 90))));
    expect(tries.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    tries.filter((r) => r.status !== 200).forEach((r) => { expect(r.status).toBe(409); expect(r.data.error).toBeTruthy(); });
    expect(await count("bring_work")).toBeLessThanOrEqual(200);
  });

  it("nobody reads, answers on or clears another's imported library", async () => {
    const w = makeWorld();
    const a = await member(w, "brinka@example.org");
    const b = await member(w, "brinkb@example.org");
    await bring(a, works(2));
    const aWork = (await a.json("/api/bring")).data.works[0];
    expect((await b.json("/api/bring")).data.works).toEqual([]);
    const ans = await b.json("/api/bring/answer", { method: "POST", body: { id: aWork.id, ref: "ABCD1234", answer: "yes" } });
    expect(ans.status).toBe(404);
    await b.json("/api/bring", { method: "DELETE" });
    expect((await a.json("/api/bring")).data.count).toBe(2);
    expect((await a.json("/api/bring")).data.works[0].answer).toBe("");
    expect((await new Browser(w).json("/api/bring")).status).toBe(401);
    expect((await a.json("/api/bring", { origin: "https://evil.example" })).status).toBe(403);
  });

  it("keeps the reader's yes or no on a work possibly the same, and refuses anything else", async () => {
    const w = makeWorld();
    const a = await member(w, "brinkc@example.org");
    await bring(a, works(1));
    const one = (await a.json("/api/bring")).data.works[0];
    expect((await a.json("/api/bring/answer", { method: "POST", body: { id: one.id, ref: "ABCD1234", answer: "no" } })).status).toBe(200);
    expect((await a.json("/api/bring")).data.works[0]).toMatchObject({ answer: "no", answerRef: "ABCD1234" });
    for (const body of [{ id: one.id, ref: "ABCD1234", answer: "maybe" }, { id: one.id, ref: "<b>x</b>", answer: "yes" }, { id: 5, answer: "yes" }]) {
      expect((await a.json("/api/bring/answer", { method: "POST", body })).status).toBe(400);
    }
    expect((await a.json("/api/bring/answer", { method: "POST", body: { id: one.id, answer: "" } })).status).toBe(200);
    expect((await a.json("/api/bring")).data.works[0]).toMatchObject({ answer: "", answerRef: "" });
  });

  it("text from a file stays as it was typed, as text, and goes into Download Everything", async () => {
    const w = makeWorld();
    const a = await member(w, "brinkd@example.org");
    const nasty = { title: "<img src=x onerror=alert(1)> =HYPERLINK(\"http://x\")", people: "<script>alert(1)</script>, A", year: "2021", container: "=1+1", doi: "10.5555/<b>" };
    await bring(a, [nasty]);
    const got = (await a.json("/api/bring")).data.works[0];
    expect(got.title).toBe(nasty.title);
    expect(got.people).toBe(nasty.people);
    expect(got.doi).toBe("10.5555/<b>");
    const res = await a.fetch("/api/me/export");
    expect(res.headers.get("Content-Type")).toContain("zip");
    const { unzipSync, strFromU8 } = await import("fflate");
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
    const data = JSON.parse(strFromU8(files["imported-library.json"]));
    expect(data.works[0]).toMatchObject({ title: nasty.title, authors: nasty.people, journal_or_book: "=1+1" });
    expect(strFromU8(files["README.txt"])).toContain("imported-library.json");
  });

  it("goes with the account, moves with a guest at sign-up without doubling, and clears when asked", async () => {
    const w = makeWorld();
    const a = await member(w, "brinke@example.org");
    await bring(a, works(3));
    const uid = await idOf("brinke@example.org");
    expect((await a.json("/api/me", { method: "DELETE", body: { confirm: "delete" } })).status).toBe(200);
    expect(await count("bring_work", "WHERE user_id = ?", uid)).toBe(0);

    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    await bring(g, works(3));
    await g.signUp("brinkf@example.org");
    const got = (await g.json("/api/bring")).data;
    expect(got.count).toBe(3);
    expect(got.guest).toBe(false);
    expect(await count("bring_work")).toBe(3);

    // a guest whose works the account has already: kept once
    const h = new Browser(w);
    await h.guest();
    await bring(h, works(2, 3));
    await h.signIn("brinkf@example.org");
    expect((await h.json("/api/bring")).data.count).toBe(4);
    expect(await count("bring_work")).toBe(4);

    expect((await h.json("/api/bring", { method: "DELETE" })).status).toBe(200);
    expect((await h.json("/api/bring")).data.count).toBe(0);
  });
});

describe("C4. Suggestions to the Library", () => {
  it("a guest cannot suggest; an account suggests works of its own imported library that have a DOI", async () => {
    const w = makeWorld();
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    await bring(g, works(2));
    expect((await suggest(g, ["10.1234/work.1"])).status).toBe(403);
    expect((await g.json("/api/bring")).data.canSuggest).toBe(false);

    const a = await member(w, "sug1@example.org");
    await bring(a, works(2).concat([{ title: "No DOI" }]));
    const r = await suggest(a, ["10.1234/work.1", "https://doi.org/10.1234/WORK.2", "10.9999/not.mine", "not a doi"]);
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ suggested: 2, notInYourLibrary: 1 });
    expect((await a.json("/api/bring")).data.suggested.sort()).toEqual(["10.1234/work.1", "10.1234/work.2"]);
    expect(await count("suggestion")).toBe(2);
    expect(await count("suggestion", "WHERE doi = ?", "10.9999/not.mine")).toBe(0);
  });

  it("a suggestion carries nothing that leads to the reader", async () => {
    const w = makeWorld();
    const a = await member(w, "sugsecret@example.org", { firstName: "Zelda", surname: "Secretname", interests: "SECRET-INTEREST" });
    await bring(a, works(1, 1, { people: "Author, Real" }));
    await suggest(a, ["10.1234/work.1"]);
    const cols = (await env.DB.prepare("PRAGMA table_info(suggestion)").all()).results.map((c) => c.name);
    expect(cols).toEqual(["doi", "first_author", "year", "title", "container", "readers", "first_day"]);
    const row = await env.DB.prepare("SELECT * FROM suggestion").first();
    const uid = await idOf("sugsecret@example.org");
    const said = JSON.stringify(row);
    for (const s of [uid, "sugsecret", "Zelda", "Secretname", "SECRET-INTEREST"]) expect(said).not.toContain(s);
    expect(row).toMatchObject({ doi: "10.1234/work.1", first_author: "Author", readers: 1 });
    expect(row.first_day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const ed = new Browser(w);
    await ed.signUp(EDITOR);
    for (const path of ["/api/desk/suggestions", "/api/desk/suggestions.csv"]) {
      const text = await (await ed.fetch(path)).text();
      for (const s of [uid, "sugsecret", "Zelda", "Secretname"]) expect(text, path).not.toContain(s);
      expect(text).toContain("10.1234/work.1");
    }
  });

  it("only the editor reads the list of suggested works", async () => {
    const w = makeWorld();
    const a = await member(w, "sug2@example.org");
    await bring(a, works(1));
    await suggest(a, ["10.1234/work.1"]);
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    for (const who of [a, g, new Browser(w)]) {
      for (const path of ["/api/desk/suggestions", "/api/desk/suggestions.csv"]) {
        const res = await who.fetch(path);
        expect([401, 403], path).toContain(res.status);
        expect(await res.text()).not.toContain("10.1234");
      }
    }
    const ed = new Browser(w);
    await ed.signUp(EDITOR);
    const list = (await ed.json("/api/desk/suggestions")).data.suggestions;
    expect(list).toEqual([{ doi: "10.1234/work.1", first_author: "Reader", year: "2020", title: "A study of populism number 1",
      container: "Journal of Tests", readers: 1, first_day: list[0].first_day }]);
  });

  it("cannot be flooded: each DOI once for each reader, and 200 a day", async () => {
    const w = makeWorld();
    const a = await member(w, "sug3@example.org");
    const b = await member(w, "sug4@example.org");
    await bring(a, works(260));
    await bring(b, works(1));
    await suggest(a, ["10.1234/work.1"]);
    await suggest(a, ["10.1234/work.1"]);
    await suggest(b, ["10.1234/work.1"]);
    await suggest(b, ["10.1234/work.1"]);
    expect((await env.DB.prepare("SELECT readers FROM suggestion WHERE doi = '10.1234/work.1'").first()).readers).toBe(2);
    const all = works(260).map((x) => x.doi);
    const r = await suggest(a, all);
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ suggested: 199, already: 1, later: 60 });
    expect(r.data.error).toContain("200 works a day");
    const again = await suggest(a, all);
    expect(again.status).toBe(429);
    expect(again.data.error).toContain("tomorrow");
    expect(await count("suggest_mark", "WHERE user_id = ?", await idOf("sug3@example.org"))).toBe(200);
    expect(await count("suggestion")).toBe(200);
    expect((await a.json("/api/bring")).data.suggestLeft).toBe(0);
  });

  it("the same work sent twice at once by one reader still counts one reader", async () => {
    const w = makeWorld();
    const a = await member(w, "sug8@example.org");
    await bring(a, works(2));
    await Promise.all([suggest(a, ["10.1234/work.1"]), suggest(a, ["10.1234/work.1"]), suggest(a, ["10.1234/work.1", "10.1234/work.2"])]);
    expect((await env.DB.prepare("SELECT readers FROM suggestion WHERE doi = '10.1234/work.1'").first()).readers).toBe(1);
    expect(await count("suggest_mark")).toBe(2);
    const readers = (await env.DB.prepare("SELECT SUM(readers) AS n FROM suggestion").first()).n;
    expect(readers).toBe(2);
  });

  it("the day's limit holds under suggestions sent at once, and the counts stay true", async () => {
    const w = makeWorld();
    const a = await member(w, "sug5@example.org");
    await bring(a, works(450));
    const dois = works(450).map((x) => x.doi);
    const tries = await Promise.all([0, 1, 2].map((k) => suggest(a, dois.slice(k * 150, k * 150 + 150))));
    tries.filter((r) => r.status !== 200).forEach((r) => expect(r.status).toBe(429));
    const uid = await idOf("sug5@example.org");
    const marks = await count("suggest_mark", "WHERE user_id = ?", uid);
    expect(marks).toBeLessThanOrEqual(200);
    const readers = (await env.DB.prepare("SELECT COALESCE(SUM(readers), 0) AS n FROM suggestion").first()).n;
    expect(readers).toBe(marks);
  });

  it("the desk's file is the form scripts/find_works.R takes, and a cell never starts like a formula", async () => {
    const w = makeWorld();
    const a = await member(w, "sug6@example.org");
    await bring(a, [{ doi: "10.1234/f.1", title: "=HYPERLINK(\"http://evil\",\"x\")", people: "@Odd, Name", year: "2019", container: "+Journal, \"Quoted\"" }]);
    await suggest(a, ["10.1234/f.1"]);
    const ed = new Browser(w);
    await ed.signUp(EDITOR);
    const res = await ed.fetch("/api/desk/suggestions.csv");
    expect(res.headers.get("Content-Disposition")).toMatch(/suggested-works-\d{4}-\d{2}-\d{2}\.csv/);
    const text = await res.text();
    expect(text.charCodeAt(0)).not.toBe(0xfeff);
    const [head, row] = text.trim().split("\r\n");
    expect(head).toBe("ref_id,first_author,year,title,container,doi_printed,reference,readers,first_day");
    expect(row.startsWith("s0001,'@Odd,2019,")).toBe(true);
    expect(row).toContain(`"'=HYPERLINK(""http://evil"",""x"")"`);
    expect(row).toContain(`"'+Journal, ""Quoted"""`);
    expect(row).toContain(",10.1234/f.1,");
  });

  it("an account deleted takes its marks, and the nameless count of the desk stays", async () => {
    const w = makeWorld();
    const a = await member(w, "sug7@example.org");
    await bring(a, works(1));
    await suggest(a, ["10.1234/work.1"]);
    const uid = await idOf("sug7@example.org");
    await a.json("/api/me", { method: "DELETE", body: { confirm: "delete" } });
    expect(await count("suggest_mark", "WHERE user_id = ?", uid)).toBe(0);
    expect((await env.DB.prepare("SELECT readers FROM suggestion").first()).readers).toBe(1);
  });
});
