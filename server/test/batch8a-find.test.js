// Stage 2, batch 8, Part B: Find It at My Library. The reader's own link
// resolver: kept as text for the reader alone, only a plain https address,
// never read by anyone else or by the desk, gone with the account, moved with
// a guest, and in Download Everything.
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { Browser, makeWorld, setOpen, EDITOR } from "./helpers.js";
import { member, idOf } from "./batch6-helpers.js";

const GENOA = "https://unige.primo.exlibrisgroup.com/discovery/openurl?institution=39UGE_INST&vid=39UGE_INST:VU1";
const set = (b, address) => b.json("/api/resolver", { method: "POST", body: { address } });
const get = async (b) => (await b.json("/api/resolver")).data;

describe("B. Find It at My Library", () => {
  it("a member and a guest keep a plain https address, as typed, and read it back", async () => {
    const w = makeWorld();
    const a = await member(w, "find1@example.org");
    expect(await get(a)).toEqual({ address: "" });
    const r = await set(a, "  " + GENOA + "  ");
    expect(r.status).toBe(200);
    expect(r.data.address).toBe(GENOA);
    expect(await get(a)).toEqual({ address: GENOA });
    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    expect((await set(g, "https://sfx.example.ac.uk/sfx_local")).status).toBe(200);
    expect((await get(g)).address).toBe("https://sfx.example.ac.uk/sfx_local");
  });

  it("an address that is not plain https, or holds script, is refused in words and nothing is kept", async () => {
    const w = makeWorld();
    const a = await member(w, "find2@example.org");
    const bad = [
      "http://sfx.example.ac.uk/sfx_local",
      "javascript:alert(1)",
      "JAVASCRIPT:alert(document.cookie)//https://x.org",
      "data:text/html,<script>alert(1)</script>",
      "https://x.org/openurl?<script>alert(1)</script>",
      "https://x.org/a\"onmouseover=\"alert(1)",
      "https://x.org/a'onmouseover='alert(1)",
      "https://x.org/`x`",
      "https://user:secret@x.org/openurl",
      "https://x.org/openurl#frag",
      "https://x.org/open url",
      "https://x.org/open\nurl",
      "ftp://x.org/openurl",
      "//x.org/openurl",
      "https://localhost/openurl",
      "https://x/openurl",
      "https://x.org/" + "a".repeat(500),
      "",
      42
    ];
    for (const v of bad) {
      const r = await a.json("/api/resolver", { method: "POST", body: { address: v } });
      if (v === "") { expect(r.status).toBe(200); continue; }        // empty means: take it away
      expect(r.status, String(v)).toBe(400);
      expect(typeof r.data.error).toBe("string");
    }
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM resolver").first()).n).toBe(0);
  });

  it("nobody reads or changes another's address, by any door", async () => {
    const w = makeWorld();
    const a = await member(w, "finda@example.org");
    const b = await member(w, "findb@example.org");
    await set(a, GENOA);
    expect(await get(b)).toEqual({ address: "" });
    await set(b, "https://b.example.org/openurl");
    await b.json("/api/resolver", { method: "DELETE" });
    expect(await get(a)).toEqual({ address: GENOA });
    // signed out, and from another site
    expect((await new Browser(w).json("/api/resolver")).status).toBe(401);
    expect((await a.json("/api/resolver", { origin: "https://evil.example" })).status).toBe(403);
    // nothing else of b's answers holds it
    const me = await b.json("/api/me");
    expect(JSON.stringify(me.data)).not.toContain("unige");
  });

  it("the editor's desk never reads the address, and nothing is counted", async () => {
    const w = makeWorld();
    const ed = new Browser(w);
    await ed.signUp(EDITOR);
    const a = await member(w, "findc@example.org");
    await set(a, "https://SECRET-RESOLVER.example.org/openurl");
    for (const path of ["/api/desk/summary", "/api/desk/accounts.csv", "/api/desk/invites", "/api/desk/feedback", "/api/desk/digest", "/api/desk/suggestions", "/api/desk/suggestions.csv"]) {
      const res = await ed.fetch(path);
      expect(res.status, path).toBe(200);
      expect((await res.text()).toLowerCase(), path).not.toContain("secret-resolver");
    }
    // the table holds the address and its day only: no count of any kind
    const cols = (await env.DB.prepare("PRAGMA table_info(resolver)").all()).results.map((c) => c.name);
    expect(cols).toEqual(["user_id", "address", "updated_at"]);
  });

  it("an empty address, or DELETE, takes it away", async () => {
    const w = makeWorld();
    const a = await member(w, "findd@example.org");
    await set(a, GENOA);
    expect((await set(a, "")).data).toEqual({ address: "" });
    expect(await get(a)).toEqual({ address: "" });
    await set(a, GENOA);
    await a.json("/api/resolver", { method: "DELETE" });
    expect(await get(a)).toEqual({ address: "" });
  });

  it("it is in Download Everything, goes with the account, and moves with a guest at sign-up", async () => {
    const w = makeWorld();
    const a = await member(w, "finde@example.org");
    await set(a, GENOA);
    const res = await a.fetch("/api/me/export");
    const { unzipSync, strFromU8 } = await import("fflate");
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
    expect(JSON.parse(strFromU8(files["account.json"])).find_it_at_my_library.address).toBe(GENOA);
    const uid = await idOf("finde@example.org");
    expect((await a.json("/api/me", { method: "DELETE", body: { confirm: "delete" } })).status).toBe(200);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM resolver WHERE user_id = ?").bind(uid).first()).n).toBe(0);

    await setOpen(true);
    const g = new Browser(w);
    await g.guest();
    await set(g, GENOA);
    await g.signUp("findf@example.org");
    expect(await get(g)).toEqual({ address: GENOA });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM resolver").first()).n).toBe(1);
  });
});
