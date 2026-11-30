// Screen, the Review Flow Figure, the Research Log and two-person screening
// (master plan, section 18, stage 2, batch 6, Parts B, C, D and E).
//
// One screening for each project. The owner puts works into it from a view of
// the Library, from the project or from the shelf, writes the criteria of the
// review and a short list of reasons, and screens the works in two rounds:
// titles and abstracts ('ta': include, maybe, exclude), then the full texts of
// the works kept ('ft': include, exclude, notfound). Everything a screening
// did is written into its Research Log by this file, as it happens, and no
// route changes or deletes an entry.
//
// Who may read what. A screening is its owner's. A second screener, once
// joined by the owner's invitation, reaches the works of that one screening,
// its title, its criteria and reasons, and their own decisions, and nothing
// else of the owner's. Neither reads the other's decisions in a round, by any
// door, until both have decided every work of that round; then the server
// compares them once, locks them, and both see the scores, the works on which
// they differ and how the owner settled them. The figure and the log are the
// owner's. The editor's desk reads none of it.
//
// Every query names the screening and checks the person the gate found
// (index.js) against it. Nothing a person types is stored as anything but
// plain text. Every limit is counted inside the statement that writes the row.

import { json, readBody, now } from "./util.js";
import { LIMITS, SCREEN_ROUNDS } from "./lists.js";
import { agreement } from "./agreement.js";

const ROUND_NAMES = Object.keys(SCREEN_ROUNDS);
const KEPT_TA = ["include", "maybe"];
const WORK_ID = /^[A-Za-z0-9_-]{1,40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CHUNK = 400;

// ------------------------------------------------------------------ small helpers

// One line: control characters and runs of space become one space.
function line(v, max) {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  return t.length > max ? null : t;
}

// Plain text with its line breaks; other control characters are dropped.
function text(v, max) {
  if (typeof v !== "string") return null;
  const t = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return t.length > max ? null : t;
}

function reasonsOf(s) {
  return String(s.reasons || "").split("\n").filter(Boolean);
}

function worksLimit(who) {
  return who.guest ? LIMITS.worksPerScreeningGuest : LIMITS.worksPerScreening;
}

function thousands(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

async function sha256(textIn) {
  const bytes = new TextEncoder().encode(textIn);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// A random key of 43 letters, digits, - and _ (32 random bytes).
function randomKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// A batch the database refused because a guard of a limit stopped it.
function stoppedByGuard(err) {
  return /CHECK constraint failed|UNIQUE constraint failed|constraint/i.test(String(err && err.message));
}

// One entry of the Research Log. Its number is the next in its screening,
// counted inside the statement. `byReader` marks the entries a reader writes
// (notes, new criteria, new reasons): those count against the limit, and the
// guard before them stops the whole batch when the log is full.
function logRow(db, s, kind, data, at) {
  return db
    .prepare(
      `INSERT INTO screen_log (id, screening_id, user_id, seq, at, kind, data)
       VALUES (?1, ?2, ?3, COALESCE((SELECT MAX(seq) FROM screen_log WHERE screening_id = ?2), 0) + 1, ?4, ?5, ?6)`
    )
    .bind(crypto.randomUUID(), s.id, s.user_id, at, kind, JSON.stringify(data));
}

function readerLogGuard(db, s) {
  return db
    .prepare(
      `INSERT INTO screen_guard (x) SELECT 1 WHERE
         (SELECT COUNT(*) FROM screen_log WHERE screening_id = ? AND kind IN ('note', 'criteria', 'reasons')) >= ?`
    )
    .bind(s.id, LIMITS.logEntriesByReader);
}

// ------------------------------------------------------------------ who reaches what

// The screening, and the person's place in it: its owner, or its second
// screener. Anybody else gets nothing, and the answer is the same as for a
// screening that does not exist.
async function reach(env, who, id) {
  if (typeof id !== "string" || !id || id.length > 64) return null;
  const s = await env.DB.prepare("SELECT * FROM screening WHERE id = ?").bind(id).first();
  if (!s) return null;
  if (s.user_id === who.userId) return { s, role: "owner" };
  if (who.guest || !who.finished) return null;
  const sec = await env.DB.prepare("SELECT 1 FROM screen_second WHERE screening_id = ? AND user_id = ?")
    .bind(id, who.userId)
    .first();
  return sec ? { s, role: "second" } : null;
}

const NOT_FOUND = () => json({ error: "No such screening." }, 404);
const OWNER_ONLY = () => json({ error: "Only the owner of this screening can do that." }, 403);

async function secondOf(env, s) {
  return env.DB.prepare(
    `SELECT ss.user_id, ss.joined_at, u.name FROM screen_second ss JOIN "user" u ON u.id = ss.user_id
      WHERE ss.screening_id = ?`
  )
    .bind(s.id)
    .first();
}

// ------------------------------------------------------------------ the state of a screening

// Everything of one screening, read once, and what stands from it: for each
// round the works in it and the verdict that stands for each work. With one
// screener, the owner's decision stands. With two, a verdict stands once their
// decisions were compared: the one they share, or the one the owner settled.
async function stateOf(env, s) {
  const db = env.DB;
  const [worksQ, decQ, settleQ, second] = await Promise.all([
    db.prepare("SELECT work, title, year, source_n FROM screen_work WHERE screening_id = ? ORDER BY pos, work").bind(s.id).all(),
    db.prepare("SELECT round, work, screener_id, verdict, reason, first_at, changed_at, changes, locked FROM screen_decision WHERE screening_id = ?")
      .bind(s.id)
      .all(),
    db.prepare("SELECT round, work, verdict, reason, at FROM screen_settle WHERE screening_id = ?").bind(s.id).all(),
    secondOf(env, s)
  ]);
  const works = worksQ.results || [];
  const owner = s.user_id;
  const other = second ? second.user_id : null;
  const dec = { ta: { [owner]: {} }, ft: { [owner]: {} } };
  if (other) { dec.ta[other] = {}; dec.ft[other] = {}; }
  for (const d of decQ.results || []) {
    if (!dec[d.round] || !dec[d.round][d.screener_id]) continue;
    dec[d.round][d.screener_id][d.work] = d;
  }
  const settled = { ta: {}, ft: {} };
  for (const r of settleQ.results || []) settled[r.round][r.work] = r;

  function standing(round, work) {
    const a = dec[round][owner][work];
    if (!other) return a ? { verdict: a.verdict, reason: a.reason } : null;
    const st = settled[round][work];
    if (st) return { verdict: st.verdict, reason: st.reason, settled: true };
    const b = dec[round][other][work];
    if (a && b && a.locked && b.locked && a.verdict === b.verdict) return { verdict: a.verdict, reason: a.reason };
    return null;
  }

  const inRound = { ta: works.map((w) => w.work), ft: [] };
  const final = { ta: {}, ft: {} };
  for (const w of works) {
    const v = standing("ta", w.work);
    if (v) final.ta[w.work] = v;
    if (v && KEPT_TA.includes(v.verdict)) inRound.ft.push(w.work);
  }
  for (const work of inRound.ft) {
    const v = standing("ft", work);
    if (v) final.ft[work] = v;
  }
  // The fingerprint of what was read, for each round: how many works, the
  // decisions of the round (how many, the last change, how many changes) and
  // the settled differences. The comparison writes only if the database still
  // gives the same one (SIG_SQL), so the scores it keeps are the scores of
  // the decisions it locks (Fable's check of batch 6, F2).
  const sig = {};
  for (const round of ROUND_NAMES) {
    let n = 0, last = "", changes = 0;
    for (const d of decQ.results || []) {
      if (d.round !== round) continue;
      n++;
      if (d.changed_at > last) last = d.changed_at;
      changes += d.changes;
    }
    let settledLast = "";
    for (const r of settleQ.results || []) if (r.at > settledLast) settledLast = r.at;
    sig[round] = `${works.length}|${n}:${last}:${changes}|${(settleQ.results || []).length}:${settledLast}`;
  }
  return { s, works, owner, other, second, dec, settled, inRound, final, sig };
}

// The same fingerprint, as the database gives it at the moment of writing.
// ?2 is the screening and ?6 the round.
const SIG_SQL = `(SELECT COUNT(*) FROM screen_work WHERE screening_id = ?2) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(MAX(changed_at), '') || ':' || COALESCE(SUM(changes), 0)
     FROM screen_decision WHERE screening_id = ?2 AND round = ?6) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(MAX(at), '') FROM screen_settle WHERE screening_id = ?2)`;

// How far one screener has come in a round.
function progressOf(st, round, id) {
  if (!id) return 0;
  const mine = st.dec[round][id] || {};
  return st.inRound[round].filter((w) => mine[w]).length;
}

// The works of a round on which the two screeners' compared decisions
// differ, each with both decisions and, if settled, the verdict that stands.
function differencesOf(st, round, me) {
  if (!st.other) return [];
  const a = st.dec[round][st.owner], b = st.dec[round][st.other];
  const out = [];
  for (const work of st.inRound[round]) {
    const x = a[work], y = b[work];
    if (!x || !y || !x.locked || !y.locked || x.verdict === y.verdict) continue;
    const mine = me === st.owner ? x : y;
    const theirs = me === st.owner ? y : x;
    const set = st.settled[round][work];
    out.push({
      work,
      mine: { verdict: mine.verdict, reason: mine.reason },
      theirs: { verdict: theirs.verdict, reason: theirs.reason },
      settled: set ? { verdict: set.verdict, reason: set.reason, at: set.at } : null
    });
  }
  return out;
}

// The last comparison of each round made since the present second screener
// joined, as the log keeps it. A comparison of the owner with an earlier
// second screener stays in the owner's log and is shown to nobody as the
// present one: it would tell a new second screener how the owner decided
// before they have decided anything (Fable's check of batch 6, F1).
async function lastCompares(env, s, since) {
  const { results } = await env.DB.prepare(
    `SELECT data, at FROM screen_log WHERE screening_id = ? AND kind = 'compare' AND at >= ? ORDER BY seq`
  )
    .bind(s.id, since)
    .all();
  const out = { ta: null, ft: null };
  for (const r of results || []) {
    try {
      const d = JSON.parse(r.data);
      if (d && out[d.round] !== undefined) out[d.round] = { ...d, at: r.at };
    } catch {
      /* an entry that cannot be read is skipped */
    }
  }
  return out;
}

// ------------------------------------------------------------------ the comparison

// With two screeners, once both have decided every work of a round, the
// server compares their decisions once: it works out the scores over every
// work of the round, keeps them in the owner's log, and locks the decisions,
// which then stand as they are. A decision changed, a work added or a
// difference settled in the same instant stops it (what was read must be what
// is locked: the fingerprint of stateOf), and the next decision starts it
// again. Works added later open the round again, and the next
// comparison counts every work of the round.
async function maybeCompare(env, s, round) {
  const st = await stateOf(env, s);
  if (!st.other) return null;
  const list = st.inRound[round];
  if (!list.length) return null;
  const a = st.dec[round][st.owner], b = st.dec[round][st.other];
  let fresh = false;
  for (const w of list) {
    if (!a[w] || !b[w]) return null;
    if (!a[w].locked || !b[w].locked) fresh = true;
  }
  if (!fresh) return null;
  const cats = SCREEN_ROUNDS[round];
  const pairs = list.map((w) => [a[w].verdict, b[w].verdict]);
  const score = agreement(cats, pairs);
  const db = env.DB;
  const logId = crypto.randomUUID();
  const t = now();
  const data = {
    round,
    works: score.works,
    same: score.same,
    share: score.share,
    kappa: score.kappa,
    alpha: score.alpha,
    cats,
    table: score.table,
    differ: score.works - score.same,
    second: st.second.name
  };
  const written = await db.batch([
    db
      .prepare(
        `INSERT INTO screen_log (id, screening_id, user_id, seq, at, kind, data)
         SELECT ?1, ?2, ?3, COALESCE((SELECT MAX(seq) FROM screen_log WHERE screening_id = ?2), 0) + 1, ?4, 'compare', ?5
          WHERE ${SIG_SQL} = ?7`
      )
      .bind(logId, s.id, s.user_id, t, JSON.stringify(data), round, st.sig[round]),
    db
      .prepare(
        `UPDATE screen_decision SET locked = 1
          WHERE screening_id = ?1 AND round = ?2 AND locked = 0 AND screener_id IN (?3, ?4)
            AND EXISTS (SELECT 1 FROM screen_decision o WHERE o.screening_id = ?1 AND o.round = ?2 AND o.work = screen_decision.work
                          AND o.screener_id IN (?3, ?4) AND o.screener_id <> screen_decision.screener_id)
            AND EXISTS (SELECT 1 FROM screen_log WHERE id = ?5)`
      )
      .bind(s.id, round, st.owner, st.other, logId)
  ]);
  // Stopped by the fingerprint: nothing was written, so nothing was compared.
  if (!(written[0].meta && written[0].meta.changes)) return null;
  return data;
}

// ------------------------------------------------------------------ the second screener goes

// When the second screener leaves, is removed or deletes the account: the
// verdicts the owner settled become the owner's own decisions, the owner's
// decisions are no longer locked, the second screener's decisions go, and the
// log keeps that it happened, with the scores already in it, as numbers.
function secondGoneRows(db, s, secondId, why, t) {
  return [
    logRow(db, s, "left", { why }, t),
    db
      .prepare(
        `UPDATE screen_decision SET
           verdict = (SELECT st.verdict FROM screen_settle st WHERE st.screening_id = screen_decision.screening_id
                        AND st.round = screen_decision.round AND st.work = screen_decision.work),
           reason = (SELECT st.reason FROM screen_settle st WHERE st.screening_id = screen_decision.screening_id
                        AND st.round = screen_decision.round AND st.work = screen_decision.work),
           changes = changes + 1, changed_at = ?3
         WHERE screening_id = ?1 AND screener_id = ?2
           AND EXISTS (SELECT 1 FROM screen_settle st WHERE st.screening_id = screen_decision.screening_id
                         AND st.round = screen_decision.round AND st.work = screen_decision.work)`
      )
      .bind(s.id, s.user_id, t),
    db.prepare("DELETE FROM screen_settle WHERE screening_id = ?").bind(s.id),
    db.prepare("UPDATE screen_decision SET locked = 0 WHERE screening_id = ? AND screener_id = ?").bind(s.id, s.user_id),
    db.prepare("DELETE FROM screen_decision WHERE screening_id = ? AND screener_id = ?").bind(s.id, secondId),
    db.prepare("DELETE FROM screen_second WHERE screening_id = ? AND user_id = ?").bind(s.id, secondId)
  ];
}

// ------------------------------------------------------------------ the routes

export const screen = {
  // The reader's screenings: those they own and those they screen as the
  // second screener, each with its counts.
  async list({ env, who }) {
    const db = env.DB;
    const { results: own } = await db
      .prepare(
        `SELECT s.id, s.title, s.project_id, s.created_at, s.updated_at,
                (SELECT COUNT(*) FROM screen_work w WHERE w.screening_id = s.id) AS works,
                (SELECT COUNT(*) FROM screen_decision d WHERE d.screening_id = s.id AND d.screener_id = s.user_id AND d.round = 'ta') AS ta,
                (SELECT COUNT(*) FROM screen_decision d WHERE d.screening_id = s.id AND d.screener_id = s.user_id AND d.round = 'ft') AS ft,
                (SELECT u.name FROM screen_second ss JOIN "user" u ON u.id = ss.user_id WHERE ss.screening_id = s.id) AS second
           FROM screening s WHERE s.user_id = ? ORDER BY s.updated_at DESC`
      )
      .bind(who.userId)
      .all();
    let joined = [];
    if (!who.guest) {
      const { results } = await db
        .prepare(
          `SELECT s.id, s.title, s.created_at, s.updated_at, u.name AS owner,
                  (SELECT COUNT(*) FROM screen_work w WHERE w.screening_id = s.id) AS works,
                  (SELECT COUNT(*) FROM screen_decision d WHERE d.screening_id = s.id AND d.screener_id = ss.user_id AND d.round = 'ta') AS ta,
                  (SELECT COUNT(*) FROM screen_decision d WHERE d.screening_id = s.id AND d.screener_id = ss.user_id AND d.round = 'ft') AS ft
             FROM screen_second ss JOIN screening s ON s.id = ss.screening_id JOIN "user" u ON u.id = s.user_id
            WHERE ss.user_id = ? ORDER BY s.updated_at DESC`
        )
        .bind(who.userId)
        .all();
      joined = results || [];
    }
    return json({ own: own || [], joined, worksLimit: worksLimit(who), guest: who.guest });
  },

  // A screening for a project of the reader's. One for each project: a second
  // request gives the one that is there.
  async create({ env, request, who }) {
    const body = (await readBody(request, 2000)) || {};
    const pid = typeof body.project === "string" ? body.project : "";
    if (!pid || pid.length > 64) return json({ error: "Please pick a project." }, 400);
    const p = await env.DB.prepare("SELECT id, title FROM project WHERE id = ? AND user_id = ?").bind(pid, who.userId).first();
    if (!p) return json({ error: "No such project." }, 404);
    const have = await env.DB.prepare("SELECT id FROM screening WHERE project_id = ?").bind(p.id).first();
    if (have) return json({ id: have.id, made: false });
    const id = crypto.randomUUID();
    const t = now();
    const limit = who.guest ? LIMITS.projectsPerGuest : LIMITS.projectsPerAccount;
    try {
      const [made] = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO screening (id, user_id, project_id, title, created_at, updated_at)
           SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM screening WHERE user_id = ?) < ?
           ON CONFLICT DO NOTHING`
        ).bind(id, who.userId, p.id, p.title, t, t, who.userId, limit),
        env.DB.prepare(
          `INSERT INTO screen_log (id, screening_id, user_id, seq, at, kind, data)
           SELECT ?, ?, ?, 1, ?, 'made', ? WHERE EXISTS (SELECT 1 FROM screening WHERE id = ?)`
        ).bind(crypto.randomUUID(), id, who.userId, t, JSON.stringify({ project: p.title }), id)
      ]);
      if (!made.meta.changes) {
        const again = await env.DB.prepare("SELECT id FROM screening WHERE project_id = ?").bind(p.id).first();
        if (again) return json({ id: again.id, made: false });
        return json({ error: `You can keep ${limit} screenings.` }, 409);
      }
    } catch (err) {
      const again = await env.DB.prepare("SELECT id FROM screening WHERE project_id = ?").bind(p.id).first();
      if (again) return json({ id: again.id, made: false });
      throw err;
    }
    return json({ id, made: true }, 201);
  },

  // One screening, as its owner or its second screener may see it.
  async get({ env, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    const st = await stateOf(env, r.s);
    const me = who.userId;
    const owner = r.role === "owner";
    const mine = { ta: {}, ft: {} };
    for (const round of ROUND_NAMES) {
      for (const [work, d] of Object.entries(st.dec[round][me] || {})) {
        mine[round][work] = { verdict: d.verdict, reason: d.reason, changes: d.changes, locked: !!d.locked, first: d.first_at, changed: d.changed_at };
      }
    }
    const compares = st.other ? await lastCompares(env, r.s, st.second.joined_at) : { ta: null, ft: null };
    const out = {
      screening: {
        id: r.s.id,
        title: r.s.title,
        projectId: owner ? r.s.project_id : null,
        criteria: r.s.criteria,
        reasons: reasonsOf(r.s),
        created: r.s.created_at
      },
      role: r.role,
      guest: who.guest,
      works: st.works.map((w) => [w.work, w.title, w.year, w.source_n]),
      inFullText: st.inRound.ft,
      mine,
      worksLimit: owner ? worksLimit(who) : null,
      two: !!st.other,
      progress: {
        ta: { mine: progressOf(st, "ta", me), other: st.other ? progressOf(st, "ta", me === st.owner ? st.other : st.owner) : null, of: st.inRound.ta.length },
        ft: { mine: progressOf(st, "ft", me), other: st.other ? progressOf(st, "ft", me === st.owner ? st.other : st.owner) : null, of: st.inRound.ft.length }
      }
    };
    if (st.other) {
      // With two screeners, only what was compared is shown of the other:
      // the scores, the differences with both decisions, and what stands.
      const finalCompared = { ta: {}, ft: {} };
      for (const round of ROUND_NAMES) {
        for (const [work, v] of Object.entries(st.final[round])) finalCompared[round][work] = v;
      }
      out.final = finalCompared;
      out.compare = compares;
      out.differences = { ta: differencesOf(st, "ta", me), ft: differencesOf(st, "ft", me) };
    } else {
      out.final = st.final;
    }
    if (owner) {
      const { results: sources } = await env.DB.prepare(
        `SELECT n, kind, address, words, filters, lib_count, lib_updated, found, added, day, created_at
           FROM screen_source WHERE screening_id = ? ORDER BY n`
      )
        .bind(r.s.id)
        .all();
      out.sources = sources || [];
      out.second = st.second ? { name: st.second.name, joined: st.second.joined_at } : null;
      const inv = await env.DB.prepare("SELECT expires_at FROM screen_invite WHERE screening_id = ? AND expires_at > ?")
        .bind(r.s.id, now())
        .first();
      out.invite = inv ? { expires: inv.expires_at } : null;
      out.canInvite = !who.guest && who.finished;
    } else {
      const o = await env.DB.prepare('SELECT name FROM "user" WHERE id = ?').bind(r.s.user_id).first();
      out.owner = { name: o ? o.name : "" };
    }
    return json(out);
  },

  // Works into a screening (the owner only): the works of a view of the
  // Library, which the Library page sends, or the works of the project or of
  // the shelf, which the server reads itself. Each work goes in once; a work
  // already there is counted as a duplicate. More than the limit is refused
  // whole, and the guard in the batch holds it under requests sent at once.
  async addWorks({ env, request, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "owner") return OWNER_ONLY();
    const body = await readBody(request, 2500000);
    if (!body || !body.source || typeof body.source !== "object") return json({ error: "Please send the works and where they came from." }, 400);
    const src = body.source;
    const kind = ["library", "project", "shelf"].includes(src.kind) ? src.kind : null;
    if (!kind) return json({ error: "Please send the works and where they came from." }, 400);
    const db = env.DB;
    const s = r.s;
    const limit = worksLimit(who);

    let list = [];
    let source = { kind, address: "", words: "", filters: "", libCount: null, libUpdated: null };
    if (kind === "library") {
      // A view with many filters has a long address, so it is read by the
      // screening's own limit, not by the 500 characters of a link kept on a
      // shelf (Fable's check of batch 6, F5).
      const given = typeof src.address === "string" ? src.address.trim() : "";
      const address = /^https?:\/\/[^\s]+$/i.test(given) && given.length <= LIMITS.charsPerViewAddress ? given : "";
      if (!address || !address.startsWith(env.SITE_ORIGIN + "/library/")) {
        return json({ error: "A search must come from the Library's own page." }, 400);
      }
      const words = line(src.words ?? "", LIMITS.charsPerSearchWords);
      const filters = text(src.filters ?? "", LIMITS.charsPerFilters);
      const libCount = Number.isInteger(src.libCount) && src.libCount >= 0 && src.libCount < 10000000 ? src.libCount : null;
      const libUpdated = typeof src.libUpdated === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z?$/.test(src.libUpdated) ? src.libUpdated : null;
      if (words === null || filters === null) return json({ error: "That search is too long to keep." }, 413);
      source = { kind, address, words, filters, libCount, libUpdated };
      if (!Array.isArray(body.works)) return json({ error: "Please send the works." }, 400);
      if (body.works.length > LIMITS.worksPerScreening) {
        return json({ error: `This view holds ${thousands(body.works.length)} works. A screening holds ${thousands(limit)}. Narrow the view first.`, limit }, 409);
      }
      for (const w of body.works) {
        if (!w || typeof w !== "object" || typeof w.id !== "string" || !WORK_ID.test(w.id)) {
          return json({ error: "A work in the list is not one of the Library's." }, 400);
        }
        const title = line(w.title ?? "", LIMITS.charsPerWorkLine * 4);
        const year = line(String(w.year ?? ""), 12);
        list.push([w.id, title === null ? "" : title.slice(0, LIMITS.charsPerWorkLine), year === null ? "" : year]);
      }
    } else if (kind === "project") {
      if (!s.project_id) return json({ error: "This screening has no project any more." }, 400);
      const { results } = await db
        .prepare(
          `SELECT k.ref, k.title, k.year FROM project_thing pt JOIN kept k ON k.id = pt.kept_id AND k.user_id = pt.user_id
            WHERE pt.user_id = ? AND pt.project_id = ? AND k.kind = 'work' ORDER BY k.sort_name, k.title`
        )
        .bind(who.userId, s.project_id)
        .all();
      list = (results || []).filter((k) => WORK_ID.test(k.ref)).map((k) => [k.ref, String(k.title || "").slice(0, LIMITS.charsPerWorkLine), String(k.year || "").slice(0, 12)]);
    } else {
      const { results } = await db
        .prepare("SELECT ref, title, year FROM kept WHERE user_id = ? AND kind = 'work' ORDER BY sort_name, title")
        .bind(who.userId)
        .all();
      list = (results || []).filter((k) => WORK_ID.test(k.ref)).map((k) => [k.ref, String(k.title || "").slice(0, LIMITS.charsPerWorkLine), String(k.year || "").slice(0, 12)]);
    }
    if (!list.length) return json({ error: kind === "library" ? "This view holds no work." : "There is no work to add." }, 400);

    // What is there already, and what this search brings that is new.
    const have = await db.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(pos), 0) AS pos FROM screen_work WHERE screening_id = ?").bind(s.id).first();
    const seen = new Set();
    const fresh = [];
    for (const w of list) {
      if (seen.has(w[0])) continue;
      seen.add(w[0]);
      fresh.push(w);
    }
    const already = new Set();
    const { results: there } = await db
      .prepare("SELECT work FROM screen_work WHERE screening_id = ? AND work IN (SELECT value FROM json_each(?))")
      .bind(s.id, JSON.stringify(fresh.map((w) => w[0])))
      .all();
    for (const x of there || []) already.add(x.work);
    const adding = fresh.filter((w) => !already.has(w[0]));
    if (have.n + adding.length > limit) {
      return json(
        {
          error: who.guest
            ? `A guest can screen ${thousands(limit)} works. This would make ${thousands(have.n + adding.length)}. Sign up to screen more.`
            : `This would make ${thousands(have.n + adding.length)} works. A screening holds ${thousands(limit)}. Narrow the view first.`,
          limit
        },
        409
      );
    }
    const sources = await db.prepare("SELECT COALESCE(MAX(n), 0) AS n, COUNT(*) AS c FROM screen_source WHERE screening_id = ?").bind(s.id).first();
    if (sources.c >= LIMITS.searchesPerScreening) return json({ error: `A screening keeps ${LIMITS.searchesPerScreening} searches.` }, 409);
    const n = sources.n + 1;
    const t = now();
    const day = typeof src.day === "string" && DAY.test(src.day) ? src.day : t.slice(0, 10);
    const rows = adding.map((w, i) => [w[0], w[1], w[2], have.pos + i + 1]);
    const stmts = [];
    for (let i = 0; i < rows.length; i += CHUNK) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO screen_work (screening_id, user_id, work, title, year, pos, source_n, added_at)
             SELECT ?1, ?2, j.value ->> 0, j.value ->> 1, j.value ->> 2, j.value ->> 3, ?3, ?4 FROM json_each(?5) j WHERE true
             ON CONFLICT (screening_id, work) DO NOTHING`
          )
          .bind(s.id, s.user_id, n, t, JSON.stringify(rows.slice(i, i + CHUNK)))
      );
    }
    stmts.push(
      // The guard: past the limit, the whole batch is undone.
      db
        .prepare("INSERT INTO screen_guard (x) SELECT 1 WHERE (SELECT COUNT(*) FROM screen_work WHERE screening_id = ?) > ?")
        .bind(s.id, limit),
      db
        .prepare(
          `INSERT INTO screen_source (id, screening_id, user_id, n, kind, address, words, filters, lib_count, lib_updated, found, added, day, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11,
                   (SELECT COUNT(*) FROM screen_work WHERE screening_id = ?2 AND source_n = ?4), ?12, ?13)`
        )
        .bind(crypto.randomUUID(), s.id, s.user_id, n, kind, source.address, source.words, source.filters,
          source.libCount, source.libUpdated, list.length, day, t),
      db
        .prepare(
          `INSERT INTO screen_log (id, screening_id, user_id, seq, at, kind, data)
           SELECT ?1, ?2, ?3, COALESCE((SELECT MAX(seq) FROM screen_log WHERE screening_id = ?2), 0) + 1, ?4, 'search',
                  json_object('n', so.n, 'kind', so.kind, 'address', so.address, 'words', so.words, 'filters', so.filters,
                              'libCount', so.lib_count, 'libUpdated', so.lib_updated, 'found', so.found, 'added', so.added,
                              'duplicates', so.found - so.added, 'day', so.day, 'project', ?5)
             FROM screen_source so WHERE so.screening_id = ?2 AND so.n = ?6`
        )
        .bind(crypto.randomUUID(), s.id, s.user_id, t, kind === "project" ? s.title : null, n),
      db.prepare("UPDATE screening SET updated_at = ? WHERE id = ?").bind(t, s.id)
    );
    try {
      await db.batch(stmts);
    } catch (err) {
      if (stoppedByGuard(err)) {
        return json({ error: `A screening holds ${thousands(limit)} works. Another search arrived at the same moment. Please try again.`, limit }, 409);
      }
      throw err;
    }
    const got = await db.prepare("SELECT found, added FROM screen_source WHERE screening_id = ? AND n = ?").bind(s.id, n).first();
    return json({ n, found: got.found, added: got.added, duplicates: got.found - got.added }, 201);
  },

  // The criteria of the review and the reasons to exclude (the owner only).
  // Each new version goes into the log.
  async update({ env, request, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "owner") return OWNER_ONLY();
    const body = await readBody(request, 20000);
    if (!body) return json({ error: "That is too long." }, 413);
    const s = r.s;
    const db = env.DB;
    const t = now();
    const stmts = [];
    const sets = [];
    const args = [];
    if (body.criteria !== undefined) {
      const c = text(body.criteria, LIMITS.charsPerCriteria);
      if (c === null) return json({ error: `The criteria can hold ${thousands(LIMITS.charsPerCriteria)} characters.` }, 413);
      if (c !== s.criteria) {
        sets.push("criteria = ?");
        args.push(c);
        stmts.push(logRow(db, s, "criteria", { text: c }, t));
      }
    }
    if (body.reasons !== undefined) {
      if (!Array.isArray(body.reasons)) return json({ error: "Please give the reasons as a list." }, 400);
      const list = [];
      for (const x of body.reasons) {
        const one = line(x, LIMITS.charsPerReason);
        if (one === null) return json({ error: `A reason can hold ${LIMITS.charsPerReason} characters, on one line.` }, 413);
        if (one && !list.includes(one)) list.push(one);
      }
      if (list.length > LIMITS.reasonsPerScreening) return json({ error: `A screening keeps ${LIMITS.reasonsPerScreening} reasons.` }, 413);
      if (list.join("\n") !== reasonsOf(s).join("\n")) {
        sets.push("reasons = ?");
        args.push(list.join("\n"));
        stmts.push(logRow(db, s, "reasons", { list }, t));
      }
    }
    if (!sets.length) return json({ saved: true, same: true });
    sets.push("updated_at = ?");
    args.push(t, s.id, s.user_id);
    try {
      await db.batch([readerLogGuard(db, s), db.prepare(`UPDATE screening SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`).bind(...args), ...stmts]);
    } catch (err) {
      if (stoppedByGuard(err)) return json({ error: "This screening's log is full." }, 409);
      throw err;
    }
    return json({ saved: true });
  },

  // A decision, by the owner or the second screener, on one work in one
  // round. A verdict of null takes the decision back (the U key), unless it
  // was compared. In the full-text round, a decision is taken only on a work
  // the first round sent on; an exclusion there needs a reason from the list.
  async decide({ env, request, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    const body = (await readBody(request, 4000)) || {};
    const round = ROUND_NAMES.includes(body.round) ? body.round : null;
    if (!round) return json({ error: "Please pick a round." }, 400);
    const verdict = body.verdict === null ? null : SCREEN_ROUNDS[round].includes(body.verdict) ? body.verdict : undefined;
    if (verdict === undefined) return json({ error: "That is not a verdict of this round." }, 400);
    const work = typeof body.work === "string" && WORK_ID.test(body.work) ? body.work : null;
    if (!work) return json({ error: "That work is not in this screening." }, 404);
    const s = r.s;
    const db = env.DB;
    const me = who.userId;
    const inIt = await db.prepare("SELECT 1 FROM screen_work WHERE screening_id = ? AND work = ?").bind(s.id, work).first();
    if (!inIt) return json({ error: "That work is not in this screening." }, 404);

    let reason = "";
    if (verdict && body.reason !== undefined && body.reason !== null && body.reason !== "") {
      const given = line(body.reason, LIMITS.charsPerReason);
      if (!given || !reasonsOf(s).includes(given)) return json({ error: "Please pick a reason from the list." }, 400);
      if (verdict !== "exclude") return json({ error: "A reason goes with an exclusion only." }, 400);
      reason = given;
    }
    if (round === "ft" && verdict === "exclude" && !reason) {
      return json({ error: "An exclusion of a full text needs a reason from the list." }, 400);
    }

    const second = await secondOf(env, s);
    if (r.role === "second" && (!second || second.user_id !== me)) return NOT_FOUND();
    if (round === "ft") {
      // Sent on: with one screener, the owner's own first decision; with two,
      // the verdict that stands after their comparison.
      let sent = false;
      if (!second) {
        const ta = await db.prepare("SELECT verdict FROM screen_decision WHERE screening_id = ? AND round = 'ta' AND work = ? AND screener_id = ?")
          .bind(s.id, work, s.user_id)
          .first();
        sent = !!ta && KEPT_TA.includes(ta.verdict);
      } else {
        const st = await db.prepare("SELECT verdict FROM screen_settle WHERE screening_id = ? AND round = 'ta' AND work = ?").bind(s.id, work).first();
        if (st) sent = KEPT_TA.includes(st.verdict);
        else {
          const both = await db
            .prepare(
              `SELECT a.verdict AS a, b.verdict AS b, a.locked AS la, b.locked AS lb FROM screen_decision a
                 JOIN screen_decision b ON b.screening_id = a.screening_id AND b.round = a.round AND b.work = a.work AND b.screener_id = ?4
                WHERE a.screening_id = ?1 AND a.round = 'ta' AND a.work = ?2 AND a.screener_id = ?3`
            )
            .bind(s.id, work, s.user_id, second.user_id)
            .first();
          sent = !!both && both.la && both.lb && both.a === both.b && KEPT_TA.includes(both.a);
        }
      }
      if (!sent) return json({ error: "That work was not sent on to the full texts." }, 409);
    }

    const before = await db.prepare("SELECT verdict, reason, locked FROM screen_decision WHERE screening_id = ? AND round = ? AND work = ? AND screener_id = ?")
      .bind(s.id, round, work, me)
      .first();
    if (before && before.locked) {
      return json({ error: "This decision was compared with the other screener's, so it stands as it is. The owner settles a difference." }, 409);
    }
    const t = now();
    const day = t.slice(0, 10);
    const owner = r.role === "owner";
    const stmts = [];
    if (verdict === null) {
      if (!before) return json({ saved: true, same: true });
      stmts.push(
        db.prepare("DELETE FROM screen_decision WHERE screening_id = ? AND round = ? AND work = ? AND screener_id = ? AND locked = 0")
          .bind(s.id, round, work, me)
      );
      if (owner) {
        stmts.push(
          db.prepare(
            `INSERT INTO screen_day (screening_id, user_id, day, round, undone) VALUES (?, ?, ?, ?, 1)
             ON CONFLICT (screening_id, day, round) DO UPDATE SET undone = undone + 1`
          ).bind(s.id, s.user_id, day, round)
        );
      }
    } else {
      if (before && before.verdict === verdict && before.reason === reason) {
        // Nothing to save. With two screeners, a round both have finished and
        // that a change in the same instant kept from being compared is
        // compared now, so it never waits for a decision to change.
        const again = second ? await maybeCompare(env, s, round) : null;
        return json({ saved: true, same: true, compared: again ? { round, works: again.works } : null });
      }
      stmts.push(
        db.prepare(
          `INSERT INTO screen_decision (screening_id, round, work, screener_id, verdict, reason, first_at, changed_at, changes, locked)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, 0, 0)
           ON CONFLICT (screening_id, round, work, screener_id) DO UPDATE SET
             verdict = excluded.verdict, reason = excluded.reason, changed_at = excluded.changed_at, changes = changes + 1
           WHERE screen_decision.locked = 0`
        ).bind(s.id, round, work, me, verdict, reason, t)
      );
      if (owner) {
        stmts.push(
          db.prepare(
            `INSERT INTO screen_day (screening_id, user_id, day, round, ${verdict}, changed) VALUES (?, ?, ?, ?, 1, ?)
             ON CONFLICT (screening_id, day, round) DO UPDATE SET ${verdict} = ${verdict} + 1, changed = changed + excluded.changed`
          ).bind(s.id, s.user_id, day, round, before ? 1 : 0)
        );
      }
    }
    stmts.push(db.prepare("UPDATE screening SET updated_at = ? WHERE id = ?").bind(t, s.id));
    await db.batch(stmts);
    let compared = null;
    if (second) compared = await maybeCompare(env, s, round);
    return json({ saved: true, compared: compared ? { round, works: compared.works } : null });
  },

  // The Research Log (the owner only): every entry, in order, and the owner's
  // decisions of each day.
  async log({ env, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "owner") return OWNER_ONLY();
    const [entries, days] = await Promise.all([
      env.DB.prepare("SELECT seq, at, kind, data FROM screen_log WHERE screening_id = ? ORDER BY seq").bind(r.s.id).all(),
      env.DB.prepare(
        "SELECT day, round, include, maybe, exclude, notfound, changed, undone FROM screen_day WHERE screening_id = ? ORDER BY day, round DESC"
      )
        .bind(r.s.id)
        .all()
    ]);
    return json({
      entries: (entries.results || []).map((e) => {
        let data = {};
        try {
          data = JSON.parse(e.data);
        } catch {
          data = {};
        }
        return { seq: e.seq, at: e.at, kind: e.kind, data };
      }),
      days: days.results || []
    });
  },

  // A note of the owner's own in the log. It can never be changed or deleted;
  // a mistake is put right by a new note.
  async note({ env, request, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "owner") return OWNER_ONLY();
    const body = (await readBody(request, 20000)) || {};
    const words = text(body.text ?? "", LIMITS.charsPerLogNote);
    if (words === null) return json({ error: `A note can hold ${thousands(LIMITS.charsPerLogNote)} characters.` }, 413);
    if (!words) return json({ error: "Please write the note first." }, 400);
    const db = env.DB;
    try {
      await db.batch([readerLogGuard(db, r.s), logRow(db, r.s, "note", { text: words }, now())]);
    } catch (err) {
      if (stoppedByGuard(err)) return json({ error: "This screening's log is full." }, 409);
      throw err;
    }
    return json({ saved: true }, 201);
  },

  // Deleting a whole screening (the owner only): its works, decisions, log,
  // second screener and invitation go with it. Its project stays.
  async remove({ env, request, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "owner") return OWNER_ONLY();
    const body = (await readBody(request, 1000)) || {};
    if (body.confirm !== "delete") return json({ error: "Please confirm." }, 400);
    await env.DB.batch(screeningRows(env.DB, "id = ?", r.s.id));
    return json({ deleted: true });
  },

  // ---------------------------------------------------------------- two screeners

  // An invitation to a second screener (the owner, with a finished account).
  // The key is shown once and only its fingerprint is kept. A new invitation
  // takes the place of the one before.
  async invite({ env, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "owner") return OWNER_ONLY();
    const second = await secondOf(env, r.s);
    if (second) return json({ error: "This screening has a second screener already." }, 409);
    const key = randomKey();
    const hash = await sha256(key);
    const t = now();
    const expires = new Date(Date.now() + LIMITS.inviteDays * 86400000).toISOString();
    const db = env.DB;
    await db.batch([
      db.prepare("DELETE FROM screen_invite WHERE screening_id = ?").bind(r.s.id),
      db.prepare("INSERT INTO screen_invite (key_hash, screening_id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
        .bind(hash, r.s.id, r.s.user_id, t, expires),
      logRow(db, r.s, "invited", { expires }, t)
    ]);
    return json({ key, expires }, 201);
  },

  async withdrawInvite({ env, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "owner") return OWNER_ONLY();
    const gone = await env.DB.prepare("DELETE FROM screen_invite WHERE screening_id = ?").bind(r.s.id).run();
    if (gone.meta.changes) await logRow(env.DB, r.s, "withdrawn", {}, now()).run();
    return json({ withdrawn: true });
  },

  // What an invitation asks, for the person who opens the link (a finished
  // account). The same answer for a key that never was, one used, and one
  // past its 14 days.
  async joinPreview({ env, params, who }) {
    const inv = await invitation(env, params.key);
    if (!inv) return json({ error: "This invitation does not work any more. Please ask for a new link." }, 404);
    if (inv.owner_id === who.userId) return json({ own: true, id: inv.screening_id });
    const taken = await env.DB.prepare("SELECT user_id FROM screen_second WHERE screening_id = ?").bind(inv.screening_id).first();
    if (taken) {
      if (taken.user_id === who.userId) return json({ already: true, id: inv.screening_id });
      return json({ error: "This invitation does not work any more. Please ask for a new link." }, 404);
    }
    return json({ owner: inv.owner_name, works: inv.works, title: inv.title });
  },

  // Joining: once, by a finished account that is not the owner, within 14
  // days. The invitation goes in the same step.
  async join({ env, params, who }) {
    const inv = await invitation(env, params.key);
    if (!inv) return json({ error: "This invitation does not work any more. Please ask for a new link." }, 404);
    if (inv.owner_id === who.userId) return json({ error: "This is your own screening." }, 409);
    const db = env.DB;
    const t = now();
    const s = { id: inv.screening_id, user_id: inv.owner_id };
    await db.batch([
      db
        .prepare(
          `INSERT INTO screen_second (screening_id, user_id, owner_id, joined_at)
           SELECT i.screening_id, ?2, s.user_id, ?3 FROM screen_invite i JOIN screening s ON s.id = i.screening_id
            WHERE i.key_hash = ?1 AND i.expires_at > ?3 AND s.user_id <> ?2
           ON CONFLICT (screening_id) DO NOTHING`
        )
        .bind(inv.hash, who.userId, t),
      db
        .prepare(
          `INSERT INTO screen_log (id, screening_id, user_id, seq, at, kind, data)
           SELECT ?1, ?2, ?3, COALESCE((SELECT MAX(seq) FROM screen_log WHERE screening_id = ?2), 0) + 1, ?4, 'joined', ?5
            WHERE EXISTS (SELECT 1 FROM screen_second WHERE screening_id = ?2 AND user_id = ?6 AND joined_at = ?4)`
        )
        .bind(crypto.randomUUID(), s.id, s.user_id, t, JSON.stringify({ name: who.user.name }), who.userId),
      db
        .prepare(
          `DELETE FROM screen_invite WHERE key_hash = ?1
            AND EXISTS (SELECT 1 FROM screen_second WHERE screening_id = ?2 AND user_id = ?3 AND joined_at = ?4)`
        )
        .bind(inv.hash, s.id, who.userId, t)
    ]);
    const mine = await db.prepare("SELECT 1 FROM screen_second WHERE screening_id = ? AND user_id = ?").bind(s.id, who.userId).first();
    if (!mine) return json({ error: "This invitation does not work any more. Please ask for a new link." }, 404);
    return json({ joined: true, id: s.id });
  },

  // The second screener leaves.
  async leave({ env, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "second") return json({ error: "Only the second screener can leave a screening." }, 403);
    const t = now();
    await env.DB.batch(secondGoneRows(env.DB, r.s, who.userId, "left", t));
    return json({ left: true });
  },

  // The owner removes the second screener.
  async removeSecond({ env, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "owner") return OWNER_ONLY();
    const second = await secondOf(env, r.s);
    if (!second) return json({ removed: true, none: true });
    await env.DB.batch(secondGoneRows(env.DB, r.s, second.user_id, "removed", now()));
    return json({ removed: true });
  },

  // The owner settles a work on which the two compared decisions differ.
  async settle({ env, request, params, who }) {
    const r = await reach(env, who, params.id);
    if (!r) return NOT_FOUND();
    if (r.role !== "owner") return OWNER_ONLY();
    const body = (await readBody(request, 4000)) || {};
    const round = ROUND_NAMES.includes(body.round) ? body.round : null;
    if (!round) return json({ error: "Please pick a round." }, 400);
    if (!SCREEN_ROUNDS[round].includes(body.verdict)) return json({ error: "That is not a verdict of this round." }, 400);
    const work = typeof body.work === "string" && WORK_ID.test(body.work) ? body.work : null;
    const s = r.s;
    let reason = "";
    if (body.reason !== undefined && body.reason !== null && body.reason !== "") {
      const given = line(body.reason, LIMITS.charsPerReason);
      if (!given || !reasonsOf(s).includes(given) || body.verdict !== "exclude") return json({ error: "Please pick a reason from the list." }, 400);
      reason = given;
    }
    if (round === "ft" && body.verdict === "exclude" && !reason) return json({ error: "An exclusion of a full text needs a reason from the list." }, 400);
    const second = await secondOf(env, s);
    if (!second || !work) return json({ error: "There is no difference to settle on that work." }, 409);
    const db = env.DB;
    const both = await db
      .prepare(
        `SELECT a.verdict AS a, b.verdict AS b, a.locked AS la, b.locked AS lb, w.title AS title FROM screen_decision a
           JOIN screen_decision b ON b.screening_id = a.screening_id AND b.round = a.round AND b.work = a.work AND b.screener_id = ?4
           JOIN screen_work w ON w.screening_id = a.screening_id AND w.work = a.work
          WHERE a.screening_id = ?1 AND a.round = ?2 AND a.work = ?3 AND a.screener_id = ?5`
      )
      .bind(s.id, round, work, second.user_id, s.user_id)
      .first();
    if (!both || !both.la || !both.lb || both.a === both.b) return json({ error: "There is no difference to settle on that work." }, 409);
    const t = now();
    await db.batch([
      db
        .prepare(
          `INSERT INTO screen_settle (screening_id, round, work, user_id, verdict, reason, at) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (screening_id, round, work) DO UPDATE SET verdict = excluded.verdict, reason = excluded.reason, at = excluded.at`
        )
        .bind(s.id, round, work, s.user_id, body.verdict, reason, t),
      logRow(db, s, "settle", { round, work, title: both.title, owner: both.a, second: both.b, verdict: body.verdict, reason }, t)
    ]);
    // A settled first round can send a work on, or keep it back, so the
    // full-text round may be complete now.
    if (round === "ta") await maybeCompare(env, s, "ft");
    return json({ settled: true });
  }
};

// The invitation a key opens, if it still works.
async function invitation(env, key) {
  if (typeof key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(key)) return null;
  const hash = await sha256(key);
  const row = await env.DB.prepare(
    `SELECT i.screening_id, i.expires_at, s.user_id AS owner_id, s.title, u.name AS owner_name,
            (SELECT COUNT(*) FROM screen_work w WHERE w.screening_id = i.screening_id) AS works
       FROM screen_invite i JOIN screening s ON s.id = i.screening_id JOIN "user" u ON u.id = s.user_id
      WHERE i.key_hash = ? AND i.expires_at > ?`
  )
    .bind(hash, now())
    .first();
  return row ? { ...row, hash } : null;
}

// Every row of the screenings that `where` names (on the table screening), in
// the order they are deleted.
function screeningRows(db, where, arg) {
  const ids = `SELECT id FROM screening WHERE ${where}`;
  return [
    ...["screen_settle", "screen_invite", "screen_second", "screen_log", "screen_day", "screen_decision", "screen_work", "screen_source"].map((t) =>
      db.prepare(`DELETE FROM ${t} WHERE screening_id IN (${ids})`).bind(arg)
    ),
    db.prepare(`DELETE FROM screening WHERE ${where}`).bind(arg)
  ];
}

// The rows to delete with a person (keep.js, forgetRows). First, where the
// person is a second screener: the owner's log keeps that the account was
// deleted, the settled verdicts become the owner's decisions, the owner's
// decisions are no longer locked, and the person's decisions go. Then every
// screening the person owns, with everything in it.
export function forgetScreenRows(db, id) {
  const t = now();
  const theirs = `SELECT screening_id FROM screen_second WHERE user_id = ?1`;
  return [
    db
      .prepare(
        `INSERT INTO screen_log (id, screening_id, user_id, seq, at, kind, data)
         SELECT lower(hex(randomblob(16))), ss.screening_id, ss.owner_id,
                COALESCE((SELECT MAX(seq) FROM screen_log WHERE screening_id = ss.screening_id), 0) + 1, ?2, 'left', '{"why":"deleted"}'
           FROM screen_second ss WHERE ss.user_id = ?1`
      )
      .bind(id, t),
    db
      .prepare(
        `UPDATE screen_decision SET
           verdict = (SELECT st.verdict FROM screen_settle st WHERE st.screening_id = screen_decision.screening_id
                        AND st.round = screen_decision.round AND st.work = screen_decision.work),
           reason = (SELECT st.reason FROM screen_settle st WHERE st.screening_id = screen_decision.screening_id
                        AND st.round = screen_decision.round AND st.work = screen_decision.work),
           changes = changes + 1, changed_at = ?2
         WHERE screening_id IN (${theirs})
           AND screener_id = (SELECT s.user_id FROM screening s WHERE s.id = screen_decision.screening_id)
           AND EXISTS (SELECT 1 FROM screen_settle st WHERE st.screening_id = screen_decision.screening_id
                         AND st.round = screen_decision.round AND st.work = screen_decision.work)`
      )
      .bind(id, t),
    db.prepare(`DELETE FROM screen_settle WHERE screening_id IN (${theirs})`).bind(id),
    db
      .prepare(
        `UPDATE screen_decision SET locked = 0 WHERE screening_id IN (${theirs})
           AND screener_id = (SELECT s.user_id FROM screening s WHERE s.id = screen_decision.screening_id)`
      )
      .bind(id),
    db.prepare("DELETE FROM screen_decision WHERE screener_id = ?").bind(id),
    db.prepare("DELETE FROM screen_second WHERE user_id = ?").bind(id),
    ...screeningRows(db, "user_id = ?", id)
  ];
}

// Everything of a person's screenings, for "Download Everything": the ones
// they own, whole, and on the ones they screen as the second screener, their
// own decisions only.
export async function allScreenings(env, who) {
  const db = env.DB;
  const { results: own } = await db.prepare("SELECT * FROM screening WHERE user_id = ? ORDER BY created_at").bind(who.userId).all();
  const out = { own: [], second: [] };
  for (const s of own || []) {
    const st = await stateOf(env, s);
    const [sources, log, days] = await Promise.all([
      db.prepare("SELECT n, kind, address, words, filters, lib_count, lib_updated, found, added, day FROM screen_source WHERE screening_id = ? ORDER BY n").bind(s.id).all(),
      db.prepare("SELECT seq, at, kind, data FROM screen_log WHERE screening_id = ? ORDER BY seq").bind(s.id).all(),
      db.prepare("SELECT day, round, include, maybe, exclude, notfound, changed, undone FROM screen_day WHERE screening_id = ? ORDER BY day").bind(s.id).all()
    ]);
    const mineTa = st.dec.ta[s.user_id] || {}, mineFt = st.dec.ft[s.user_id] || {};
    const pick = (d) => (d ? { verdict: d.verdict, reason: d.reason || null, first_made: d.first_at, last_changed: d.changed_at, times_changed: d.changes } : null);
    out.own.push({
      title: s.title,
      criteria: s.criteria,
      reasons: reasonsOf(s),
      made: s.created_at,
      second_screener: st.second ? { name: st.second.name, joined: st.second.joined_at } : null,
      searches: sources.results || [],
      works: st.works.map((w) => ({
        library_id: w.work,
        reference: w.title,
        year: w.year,
        search: w.source_n,
        your_titles_and_abstracts: pick(mineTa[w.work]),
        your_full_text: pick(mineFt[w.work]),
        standing_titles_and_abstracts: st.final.ta[w.work] ? st.final.ta[w.work].verdict : null,
        standing_full_text: st.final.ft[w.work] ? st.final.ft[w.work].verdict : null
      })),
      log: (log.results || []).map((e) => {
        let data = {};
        try { data = JSON.parse(e.data); } catch { data = {}; }
        return { n: e.seq, at: e.at, what: e.kind, data };
      }),
      your_decisions_by_day: days.results || []
    });
  }
  if (!who.guest) {
    const { results: joined } = await db
      .prepare(
        `SELECT s.id, s.title, u.name AS owner, ss.joined_at FROM screen_second ss JOIN screening s ON s.id = ss.screening_id
           JOIN "user" u ON u.id = s.user_id WHERE ss.user_id = ?`
      )
      .bind(who.userId)
      .all();
    for (const j of joined || []) {
      const { results: decs } = await db
        .prepare(
          `SELECT d.round, d.work, w.title, d.verdict, d.reason, d.first_at, d.changed_at, d.changes FROM screen_decision d
             JOIN screen_work w ON w.screening_id = d.screening_id AND w.work = d.work
            WHERE d.screening_id = ? AND d.screener_id = ? ORDER BY w.pos, d.round DESC`
        )
        .bind(j.id, who.userId)
        .all();
      out.second.push({
        title: j.title,
        owner: j.owner,
        joined: j.joined_at,
        your_decisions: (decs || []).map((d) => ({
          round: d.round === "ta" ? "titles and abstracts" : "full texts",
          library_id: d.work,
          reference: d.title,
          verdict: d.verdict,
          reason: d.reason || null,
          first_made: d.first_at,
          last_changed: d.changed_at,
          times_changed: d.changes
        }))
      });
    }
  }
  return out;
}

// Everything a guest screened moves to the account at sign-up (auth.js,
// moveGuest). A guest has no second screener and no invitation.
export function moveGuestScreenRows(db, from, to) {
  return [
    ...["screening", "screen_source", "screen_work", "screen_day", "screen_log"].map((t) =>
      db.prepare(`UPDATE ${t} SET user_id = ?2 WHERE user_id = ?1`).bind(from, to)
    ),
    db.prepare("UPDATE screen_decision SET screener_id = ?2 WHERE screener_id = ?1").bind(from, to)
  ];
}
