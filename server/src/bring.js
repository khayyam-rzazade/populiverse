// Bring Your Own Library (master plan, section 18, stage 2, batch 8, Part C).
//
// The reader's file (BibTeX, RIS or CSL JSON) is read in the browser. Only the
// works read from it come here: their DOI, title, authors, year, journal or
// book, and kind. The file itself, its name, its notes and its keys never do.
// The page matches the works with the Library each time it opens, so that the
// match follows the Library; this file keeps the works and the reader's own
// yes or no on a work shown as "Possibly the Same".
//
// Suggest (C4): a finished account may suggest a work of its imported library
// that has a DOI, a title and a year, so that scripts/find_works.R can look it
// up (Fable's check of batch 8a, M5). 200 a day for one account, and 2,000 new
// works a day from all readers together (the editor's decision, M9). The
// desk's list holds the DOI, the reference as the first
// suggestion gave it, how many readers suggested it and the first day, and
// nothing of any reader. A work enters the Library only by the editor's hand,
// through scripts/find_works.R at the quarterly update.

import { json, readBody, now } from "./util.js";
import { LIMITS } from "./lists.js";

const CHUNK = 400;
const DOI = /^10\.\d{4,9}\/\S+$/;
const WORK_ID = /^[A-Za-z0-9_-]{1,40}$/;
const KINDS = ["article", "book", "chapter", "other"];

// One line of text: control characters and runs of space become one space.
function line(v, max) {
  if (v === null || v === undefined) return "";
  if (typeof v !== "string" && typeof v !== "number") return "";
  return String(v).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

// A DOI as the Library keeps it: no "https://doi.org/" in front, small letters.
export function cleanDoi(v) {
  let t = line(v, 300).replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, "").toLowerCase();
  return DOI.test(t) && t.length <= LIMITS.charsPerDoi ? t : "";
}

// Lower case, accents off, letters and digits only, "&" read as "and": how two
// titles or two surnames are found to be the same (the page levels them the
// same way, and scripts/find_works.R reads "&" so too; M10).
export function level(s) {
  return String(s || "")
    .replace(/&amp;/g, " and ").replace(/&/g, " and ")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0131/g, "i").replace(/\u00df/g, "ss").replace(/\u00f8/g, "o").replace(/\u0142/g, "l")
    .replace(/[^0-9a-z]+/g, "");
}

function firstSurname(people) {
  return String(people || "").split(";")[0].split(",")[0].trim();
}

function oneWork(w) {
  if (!w || typeof w !== "object" || Array.isArray(w)) return null;
  const doi = cleanDoi(w.doi);
  const title = line(w.title, LIMITS.charsPerBringTitle);
  const people = line(w.people, LIMITS.charsPerBringPeople);
  const y = line(w.year, 8);
  const year = /^\d{4}$/.test(y) ? y : "";
  const container = line(w.container, LIMITS.charsPerBringContainer);
  const kind = KINDS.includes(w.kind) ? w.kind : "other";
  if (!doi && !level(title)) return null;
  const key = doi ? "doi:" + doi : "t:" + level(title).slice(0, 200) + "|" + year + "|" + level(firstSurname(people)).slice(0, 60);
  return { doi, title, people, year, container, kind, key };
}

function limitOf(who) {
  return who.guest ? LIMITS.bringPerGuest : LIMITS.bringPerAccount;
}

function thousands(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function today() {
  return now().slice(0, 10);
}

function stoppedByGuard(err) {
  return /CHECK constraint failed|constraint/i.test(String(err && err.message));
}

async function ownWorks(env, userId) {
  const { results } = await env.DB.prepare(
    `SELECT id, doi, title, people, year, container, kind, answer_ref, answer, not_same, added_at
       FROM bring_work WHERE user_id = ? ORDER BY pos, added_at, id`
  )
    .bind(userId)
    .all();
  return results || [];
}

async function ownMarks(env, userId) {
  const { results } = await env.DB.prepare("SELECT doi, day FROM suggest_mark WHERE user_id = ? ORDER BY day, doi").bind(userId).all();
  return results || [];
}

export const bring = {
  async list({ env, who }) {
    const works = await ownWorks(env, who.userId);
    const marks = who.guest ? [] : await ownMarks(env, who.userId);
    const day = today();
    const todayN = marks.filter((m) => m.day === day).length;
    return json({
      works: works.map((w) => ({
        id: w.id, doi: w.doi, title: w.title, people: w.people, year: w.year, container: w.container, kind: w.kind,
        answerRef: w.answer_ref, answer: w.answer, notSame: notSameOf(w)
      })),
      count: works.length,
      limit: limitOf(who),
      guest: who.guest,
      canSuggest: !who.guest,
      suggested: marks.map((m) => m.doi),
      suggestLeft: who.guest ? 0 : Math.max(0, LIMITS.suggestionsPerDay - todayN),
      suggestPerDay: LIMITS.suggestionsPerDay
    });
  },

  // Works into the reader's imported library. A work already there, or twice
  // in the file, is counted as a duplicate and not added. More than the limit
  // is refused whole, in words. The rows are written in one batch whose last
  // statement counts them: past the limit the whole batch is undone, so that
  // files sent at once never pass it.
  async add({ env, request, who }) {
    const body = await readBody(request, 6000000);
    if (!body || !Array.isArray(body.works)) return json({ error: "Please send the works read from your file." }, 400);
    const limit = limitOf(who);
    if (body.works.length > limit) {
      return json({
        error: who.guest
          ? `This file holds ${thousands(body.works.length)} works. A guest can bring ${thousands(limit)}. Sign up to bring up to ${thousands(LIMITS.bringPerAccount)}.`
          : `This file holds ${thousands(body.works.length)} works. An imported library holds ${thousands(limit)}.`,
        limit
      }, 413);
    }
    const read = [];
    let unread = 0;
    for (const w of body.works) {
      const one = oneWork(w);
      if (one) read.push(one);
      else unread++;
    }
    if (!read.length) return json({ error: "No work could be read from this file. Each work needs a title or a DOI." }, 400);

    const db = env.DB;
    const seen = new Set();
    const fresh = [];
    let duplicates = 0;
    for (const w of read) {
      if (seen.has(w.key)) { duplicates++; continue; }
      seen.add(w.key);
      fresh.push(w);
    }
    const { results: there } = await db
      .prepare("SELECT key FROM bring_work WHERE user_id = ? AND key IN (SELECT value FROM json_each(?))")
      .bind(who.userId, JSON.stringify(fresh.map((w) => w.key)))
      .all();
    const have = new Set((there || []).map((r) => r.key));
    const adding = fresh.filter((w) => !have.has(w.key));
    duplicates += fresh.length - adding.length;
    const now0 = await db.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(pos), 0) AS pos FROM bring_work WHERE user_id = ?").bind(who.userId).first();
    if (now0.n + adding.length > limit) {
      return json({
        error: who.guest
          ? `This would make ${thousands(now0.n + adding.length)} works. A guest can bring ${thousands(limit)}. Sign up to bring up to ${thousands(LIMITS.bringPerAccount)}.`
          : `This would make ${thousands(now0.n + adding.length)} works. An imported library holds ${thousands(limit)}.`,
        limit
      }, 409);
    }
    if (adding.length) {
      const t = now();
      const rows = adding.map((w, i) => [crypto.randomUUID(), w.key, now0.pos + i + 1, w.doi, w.title, w.people, w.year, w.container, w.kind]);
      const stmts = [];
      for (let i = 0; i < rows.length; i += CHUNK) {
        stmts.push(
          db
            .prepare(
              `INSERT INTO bring_work (id, user_id, key, pos, doi, title, people, year, container, kind, added_at)
               SELECT j.value ->> 0, ?1, j.value ->> 1, j.value ->> 2, j.value ->> 3, j.value ->> 4, j.value ->> 5,
                      j.value ->> 6, j.value ->> 7, j.value ->> 8, ?2
                 FROM json_each(?3) j WHERE true
               ON CONFLICT (user_id, key) DO NOTHING`
            )
            .bind(who.userId, t, JSON.stringify(rows.slice(i, i + CHUNK)))
        );
      }
      // The guard: past the limit, the whole batch is undone.
      stmts.push(
        db.prepare("INSERT INTO bring_guard (x) SELECT 1 WHERE (SELECT COUNT(*) FROM bring_work WHERE user_id = ?) > ?").bind(who.userId, limit)
      );
      try {
        await db.batch(stmts);
      } catch (err) {
        if (stoppedByGuard(err)) {
          return json({ error: `An imported library holds ${thousands(limit)} works. Another file arrived at the same moment. Please try again.`, limit }, 409);
        }
        throw err;
      }
    }
    const total = await db.prepare("SELECT COUNT(*) AS n FROM bring_work WHERE user_id = ?").bind(who.userId).first();
    return json({ added: adding.length, duplicates, unread, total: total.n, limit });
  },

  // The reader's own yes or no on a work shown as "Possibly the Same". Every
  // "Not the Same" is kept in `not_same`, so that the page offers the next
  // Library work of that title (M7); "Same Work" takes its work off that list;
  // an empty answer takes back the answer about that work.
  async answer({ env, request, who }) {
    const body = await readBody(request, 2000);
    if (!body || typeof body.id !== "string" || body.id.length > 64) return json({ error: "Please say which work." }, 400);
    const answer = ["yes", "no", ""].includes(body.answer) ? body.answer : null;
    const ref = typeof body.ref === "string" && WORK_ID.test(body.ref) ? body.ref : answer === "" ? "" : null;
    if (answer === null || ref === null) return json({ error: "Please answer yes or no." }, 400);
    const row = await env.DB.prepare("SELECT answer, answer_ref, not_same FROM bring_work WHERE id = ? AND user_id = ?").bind(body.id, who.userId).first();
    if (!row) return json({ error: "No such work in your imported library." }, 404);
    let no = notSameOf(row).filter((x) => x !== ref);
    if (answer === "no") no = no.concat([ref]).slice(-NOT_SAME_MAX);
    // taking back the answer about one work leaves an answer about another as it is
    const keep = answer === "" && ref && row.answer_ref !== ref;
    const r = await env.DB.prepare("UPDATE bring_work SET answer = ?, answer_ref = ?, not_same = ? WHERE id = ? AND user_id = ? RETURNING id")
      .bind(keep ? row.answer : answer, keep ? row.answer_ref : answer ? ref : "", no.join(" "), body.id, who.userId)
      .first();
    if (!r) return json({ error: "No such work in your imported library." }, 404);
    return json({ saved: true });
  },

  // The whole imported library goes. What the reader suggested stays a
  // suggestion, as the desk got it.
  async clear({ env, who }) {
    await env.DB.prepare("DELETE FROM bring_work WHERE user_id = ?").bind(who.userId).run();
    return json({ removed: true });
  },

  // Suggest works of the imported library to the Library (a finished account
  // only). Each DOI once for each reader; a limit for each day. The rows and
  // the count of the day are written in one batch: its last statement counts
  // the day's rows, and past the limit the whole batch is undone, so that
  // requests sent at once never pass it.
  async suggest({ env, request, who }) {
    const body = await readBody(request, 400000);
    if (!body || !Array.isArray(body.dois)) return json({ error: "Please say which works." }, 400);
    if (body.dois.length > LIMITS.bringPerAccount) return json({ error: "Too many works at once." }, 413);
    const asked = [...new Set(body.dois.map(cleanDoi).filter(Boolean))];
    if (!asked.length) return json({ error: "Only a work with a DOI can be suggested." }, 400);
    const db = env.DB;
    // Only works of the reader's own imported library, each with the reference
    // it has there, and only with a title and a year (M5).
    const { results: own } = await db
      .prepare(
        `SELECT doi, title, people, year, container FROM bring_work
          WHERE user_id = ? AND doi IN (SELECT value FROM json_each(?)) ORDER BY pos`
      )
      .bind(who.userId, JSON.stringify(asked))
      .all();
    const ref = new Map();
    let incomplete = 0;
    for (const w of own || []) {
      if (ref.has(w.doi)) continue;
      if (!level(w.title) || !/^\d{4}$/.test(w.year)) { incomplete++; continue; }
      ref.set(w.doi, w);
    }
    if (!ref.size && incomplete) return json({ error: "Only a work with a DOI, a title and a year can be suggested.", incomplete }, 400);
    const { results: done } = await db
      .prepare("SELECT doi FROM suggest_mark WHERE user_id = ? AND doi IN (SELECT value FROM json_each(?))")
      .bind(who.userId, JSON.stringify(asked))
      .all();
    const already = new Set((done || []).map((r) => r.doi));
    const day = today();
    const used = (await db.prepare("SELECT COUNT(*) AS n FROM suggest_mark WHERE user_id = ? AND day = ?").bind(who.userId, day).first()).n;
    const room = Math.max(0, LIMITS.suggestionsPerDay - used);
    const fresh = asked.filter((d) => ref.has(d) && !already.has(d));
    // A DOI new to the desk counts for all readers together (M9); one already
    // there only adds a reader.
    const { results: onDesk } = await db
      .prepare("SELECT doi FROM suggestion WHERE doi IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify(fresh))
      .all();
    const known = new Set((onDesk || []).map((r) => r.doi));
    const newToday = (await db.prepare("SELECT COUNT(*) AS n FROM suggestion WHERE first_day = ?").bind(day).first()).n;
    let roomAll = Math.max(0, LIMITS.suggestionsPerDayAll - newToday);
    const now1 = [];
    let later = 0, laterAll = 0;
    for (const d of fresh) {
      if (now1.length >= room) { later++; continue; }
      if (!known.has(d)) {
        if (!roomAll) { laterAll++; continue; }
        roomAll--;
      }
      now1.push(d);
    }
    const ALL_FULL = `The editor's desk takes ${thousands(LIMITS.suggestionsPerDayAll)} new works a day from all readers together, and today's are in. The rest can go tomorrow.`;
    if (!now1.length) {
      return json({
        suggested: 0, already: asked.filter((d) => already.has(d)).length, later: later + laterAll, incomplete,
        error: laterAll ? ALL_FULL : later ? `You can suggest ${LIMITS.suggestionsPerDay} works a day. The rest can go tomorrow.` : undefined
      }, later || laterAll ? 429 : 200);
    }
    const rows = now1.map((d) => {
      const w = ref.get(d);
      return [d, firstSurname(w.people).slice(0, 120), w.year, w.title, w.container];
    });
    const stmts = [];
    for (let i = 0; i < rows.length; i += CHUNK) {
      const part = JSON.stringify(rows.slice(i, i + CHUNK));
      stmts.push(
        // A DOI new to the desk comes in with its reference; a DOI already
        // there counts one reader more. Only where this reader has not
        // suggested it before.
        db
          .prepare(
            `INSERT INTO suggestion (doi, first_author, year, title, container, readers, first_day)
             SELECT j.value ->> 0, j.value ->> 1, j.value ->> 2, j.value ->> 3, j.value ->> 4, 1, ?2
               FROM json_each(?3) j
              WHERE NOT EXISTS (SELECT 1 FROM suggest_mark m WHERE m.user_id = ?1 AND m.doi = j.value ->> 0)
             ON CONFLICT (doi) DO UPDATE SET readers = readers + 1`
          )
          .bind(who.userId, day, part),
        db
          .prepare(
            `INSERT INTO suggest_mark (user_id, doi, day)
             SELECT ?1, j.value ->> 0, ?2 FROM json_each(?3) j WHERE true
             ON CONFLICT (user_id, doi) DO NOTHING`
          )
          .bind(who.userId, day, part)
      );
    }
    stmts.push(
      db
        .prepare("INSERT INTO bring_guard (x) SELECT 1 WHERE (SELECT COUNT(*) FROM suggest_mark WHERE user_id = ? AND day = ?) > ?")
        .bind(who.userId, day, LIMITS.suggestionsPerDay),
      // and all readers together: past the day's new works, the whole batch is undone
      db
        .prepare("INSERT INTO bring_guard (x) SELECT 1 WHERE (SELECT COUNT(*) FROM suggestion WHERE first_day = ?) > ?")
        .bind(day, LIMITS.suggestionsPerDayAll)
    );
    try {
      await db.batch(stmts);
    } catch (err) {
      if (stoppedByGuard(err)) {
        return json({ error: `You can suggest ${LIMITS.suggestionsPerDay} works a day, and the editor's desk takes ${thousands(LIMITS.suggestionsPerDayAll)} new works a day from all readers together. Please try again tomorrow.` }, 429);
      }
      throw err;
    }
    return json({
      suggested: now1.length,
      already: asked.filter((d) => already.has(d)).length,
      later: later + laterAll,
      incomplete,
      notInYourLibrary: asked.filter((d) => !ref.has(d)).length - incomplete,
      error: laterAll ? ALL_FULL : later ? `You can suggest ${LIMITS.suggestionsPerDay} works a day. The other ${thousands(later)} can go tomorrow.` : undefined
    });
  },

  // The editor's desk: the suggested works, each once, with no reader.
  async deskList({ env }) {
    const { results } = await env.DB.prepare(
      "SELECT doi, first_author, year, title, container, readers, first_day FROM suggestion ORDER BY first_day DESC, readers DESC, doi"
    ).all();
    return json({ suggestions: results || [] });
  },

  // The same list as a file for scripts/find_works.R, so that a suggested work
  // passes the same rules as every work at the quarterly update. Saved in the
  // drafts folder as batch-NN-references.csv.
  async deskFile({ env }) {
    const { results } = await env.DB.prepare(
      "SELECT doi, first_author, year, title, container, readers, first_day FROM suggestion ORDER BY first_day, doi"
    ).all();
    const head = ["ref_id", "first_author", "year", "title", "container", "doi_printed", "reference", "readers", "first_day"];
    const lines = [head.join(",")];
    (results || []).forEach((r, i) => {
      const reference = [r.first_author, r.year ? "(" + r.year + ")" : "", r.title, r.container].filter(Boolean).join(". ");
      lines.push(["s" + String(i + 1).padStart(4, "0"), r.first_author, r.year, r.title, r.container, r.doi, reference, r.readers, r.first_day]
        .map(csvCell).join(","));
    });
    return new Response(lines.join("\r\n") + "\r\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="suggested-works-${today()}.csv"`,
        "Cache-Control": "no-store"
      }
    });
  }
};

// The Library works the reader said are not the same (M7), as a list.
const NOT_SAME_MAX = 50;
function notSameOf(w) {
  return String((w && w.not_same) || "").split(" ").filter((x) => WORK_ID.test(x));
}

// A cell that starts like a formula is kept as text in a spreadsheet.
function csvCell(v) {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Everything of a person (the account deleted, a guest cleaned up).
export function forgetBringRows(db, id) {
  return [
    db.prepare("DELETE FROM resolver WHERE user_id = ?").bind(id),
    db.prepare("DELETE FROM bring_work WHERE user_id = ?").bind(id),
    db.prepare("DELETE FROM suggest_mark WHERE user_id = ?").bind(id)
  ];
}

// A guest who signs up keeps the address and the imported library. A work the
// account already has stays the account's; the guest's copy goes. Nothing is
// dropped for a limit in this move, as with everything else a guest keeps.
export function moveGuestBringRows(db, from, to) {
  return [
    db.prepare(`UPDATE resolver SET user_id = ?2 WHERE user_id = ?1 AND NOT EXISTS (SELECT 1 FROM resolver WHERE user_id = ?2)`).bind(from, to),
    db.prepare(`DELETE FROM resolver WHERE user_id = ?1`).bind(from),
    db.prepare(
      `DELETE FROM bring_work WHERE user_id = ?1 AND key IN (SELECT key FROM bring_work WHERE user_id = ?2)`
    ).bind(from, to),
    db.prepare(
      // after the account's own works, which never reach a million
      `UPDATE bring_work SET user_id = ?2, pos = pos + 1000000 WHERE user_id = ?1`
    ).bind(from, to)
  ];
}

// For "Download Everything": the reader's own imported library and what they suggested.
export async function allBrought(env, who) {
  const works = await ownWorks(env, who.userId);
  const marks = await ownMarks(env, who.userId);
  const resolver = await env.DB.prepare("SELECT address, updated_at FROM resolver WHERE user_id = ?").bind(who.userId).first();
  return {
    works: works.map((w) => ({
      doi: w.doi || null, title: w.title, authors: w.people, year: w.year || null, journal_or_book: w.container || null,
      kind: w.kind, your_answer: w.answer ? { library_work: w.answer_ref, same: w.answer === "yes" } : null,
      not_the_same: notSameOf(w), added: w.added_at
    })),
    suggested: marks.map((m) => ({ doi: m.doi, day: m.day })),
    resolver: resolver ? { address: resolver.address, saved: resolver.updated_at } : null
  };
}
