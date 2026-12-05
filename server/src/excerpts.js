// Your Own Excerpts (master plan, section 18, stage 2, batch 8b, Part D).
//
// The reader picks a work (from a project, the shelf or the imported library),
// pastes a short passage, gives its page, and codes it with codes of their
// own: a flat list for each project, each code with a name, a one-line
// definition and one of the site's six colours. No PDF and no full text ever
// comes here. Everything is private to the account: every query names its
// owner, `user_id = ?` bound to the person the gate found (index.js), and to
// nobody else. A second screener of a screening reaches none of it.
//
// Limits: 100 codes for each project, 2,000 passages for an account and 100
// for a guest, and no more codebooks than projects (200 for an account, 3 for
// a guest, the loose ones of deleted projects counted), each counted inside
// the statement that writes the row, so that requests sent at once never pass
// it.

import { json, readBody, now } from "./util.js";
import { LIMITS, CODE_COLOURS } from "./lists.js";

const WORK_ID = /^[A-Za-z0-9_-]{1,40}$/;
const ROW_ID = /^[A-Za-z0-9_-]{1,64}$/;
const DOI = /^10\.\d{4,9}\/\S+$/;

// The length of a text in characters, as the database counts them.
function chars(s) {
  return Array.from(String(s)).length;
}

// One line: control characters and runs of space become one space. Too long
// gives null, so that it is refused in words rather than cut.
function line(v, max) {
  if (v === null || v === undefined) return "";
  if (typeof v !== "string" && typeof v !== "number") return null;
  const t = String(v).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  return chars(t) > max ? null : t;
}

// The same, cut to fit instead of refused: for a reference the page or the
// imported library gives, which the reader did not type.
function cut(v, max) {
  if (typeof v !== "string" && typeof v !== "number") return "";
  const t = String(v).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  return Array.from(t).slice(0, max).join("");
}

// A passage keeps its line breaks, at most one empty line in a row, and loses
// every other control character.
function passageOf(v) {
  if (typeof v !== "string") return null;
  const t = v
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ")
    .replace(/[  ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t;
}

function limitOf(who) {
  return who.guest ? LIMITS.excerptsPerGuest : LIMITS.excerptsPerAccount;
}

function thousands(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// Chicago author-date in a cite: one author, two, or the first and "et al.".
export function shortOf(people, year) {
  const names = String(people || "").split(";").map((p) => p.split(",")[0].trim()).filter(Boolean);
  const who = names.length > 2 ? names[0] + " et al." : names.join(" and ");
  return [who, year || ""].join(" ").trim();
}

// The reader's own reference of a work of the imported library, as the tool
// of batch 8a shows it.
function ownReference(w) {
  const names = String(w.people || "").split(";").map((s) => s.trim()).filter(Boolean);
  const who = names.length > 3 ? names.slice(0, 3).join("; ") + "; et al." : names.join("; ");
  return [who, w.year ? "(" + w.year + ")" : "", w.title, w.container].filter(Boolean).join(". ").replace(/\.\./g, ".");
}

const NOT_FOUND = () => json({ error: "That is not there, or it is not yours to open." }, 404);

async function ownBook(env, who, id) {
  if (typeof id !== "string" || !ROW_ID.test(id)) return null;
  return env.DB.prepare(
    `SELECT cb.id, cb.project_id, COALESCE(p.title, cb.title) AS title, cb.created_at, cb.updated_at
       FROM codebook cb LEFT JOIN project p ON p.id = cb.project_id AND p.user_id = cb.user_id
      WHERE cb.id = ? AND cb.user_id = ?`
  )
    .bind(id, who.userId)
    .first();
}

async function ownCode(env, who, id) {
  if (typeof id !== "string" || !ROW_ID.test(id)) return null;
  return env.DB.prepare("SELECT * FROM code WHERE id = ? AND user_id = ?").bind(id, who.userId).first();
}

async function ownExcerpt(env, who, id) {
  if (typeof id !== "string" || !ROW_ID.test(id)) return null;
  return env.DB.prepare("SELECT * FROM excerpt WHERE id = ? AND user_id = ?").bind(id, who.userId).first();
}

// The codes asked for, as a list of ids, or null when the list is not one.
function codeList(v) {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > LIMITS.codesPerCodebook) return null;
  const out = [];
  for (const x of v) {
    if (typeof x !== "string" || !ROW_ID.test(x)) return null;
    if (!out.includes(x)) out.push(x);
  }
  return out;
}

function touch(db, who, bookId, t) {
  return db.prepare("UPDATE codebook SET updated_at = ? WHERE id = ? AND user_id = ?").bind(t, bookId, who.userId);
}

// The codebook with its codes and passages, as the page and the exports read it.
async function wholeBook(env, who, book) {
  const db = env.DB;
  const [codes, excerpts, links] = await Promise.all([
    db
      .prepare(
        `SELECT c.id, c.name, c.definition, c.colour, c.pos, c.created_at, c.updated_at,
                (SELECT COUNT(*) FROM excerpt_code x WHERE x.code_id = c.id AND x.user_id = c.user_id) AS n
           FROM code c WHERE c.codebook_id = ? AND c.user_id = ? ORDER BY c.pos, c.created_at`
      )
      .bind(book.id, who.userId)
      .all(),
    db
      .prepare(
        `SELECT id, source, ref, reference, short, doi, year, passage, page, pos, created_at, updated_at
           FROM excerpt WHERE codebook_id = ? AND user_id = ? ORDER BY pos, created_at`
      )
      .bind(book.id, who.userId)
      .all(),
    db
      .prepare(
        `SELECT x.excerpt_id, x.code_id FROM excerpt_code x JOIN excerpt e ON e.id = x.excerpt_id AND e.user_id = x.user_id
          WHERE e.codebook_id = ? AND x.user_id = ?`
      )
      .bind(book.id, who.userId)
      .all()
  ]);
  const by = {};
  for (const l of links.results || []) (by[l.excerpt_id] = by[l.excerpt_id] || []).push(l.code_id);
  const order = {};
  (codes.results || []).forEach((c, i) => { order[c.id] = i; });
  return {
    codes: codes.results || [],
    excerpts: (excerpts.results || []).map((e) => ({
      ...e,
      codes: (by[e.id] || []).sort((a, b) => (order[a] ?? 0) - (order[b] ?? 0))
    }))
  };
}

export const excerpts = {
  // Every codebook of the reader, with its counts.
  async list({ env, who }) {
    const { results } = await env.DB.prepare(
      `SELECT cb.id, cb.project_id, COALESCE(p.title, cb.title) AS title, p.colour AS colour, cb.created_at, cb.updated_at,
              (SELECT COUNT(*) FROM code c WHERE c.codebook_id = cb.id AND c.user_id = cb.user_id) AS codes,
              (SELECT COUNT(*) FROM excerpt e WHERE e.codebook_id = cb.id AND e.user_id = cb.user_id) AS excerpts
         FROM codebook cb LEFT JOIN project p ON p.id = cb.project_id AND p.user_id = cb.user_id
        WHERE cb.user_id = ? ORDER BY cb.updated_at DESC`
    )
      .bind(who.userId)
      .all();
    const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM excerpt WHERE user_id = ?").bind(who.userId).first();
    return json({
      codebooks: results || [],
      excerpts: total.n,
      limit: limitOf(who),
      codesLimit: LIMITS.codesPerCodebook,
      guest: who.guest
    });
  },

  // The codebook of a project of the reader: made the first time, then the
  // same one. One for each project.
  async open({ env, request, who }) {
    const body = (await readBody(request, 2000)) || {};
    const pid = typeof body.project === "string" && ROW_ID.test(body.project) ? body.project : "";
    if (!pid) return json({ error: "Please pick a project." }, 400);
    const p = await env.DB.prepare("SELECT id, title FROM project WHERE id = ? AND user_id = ?").bind(pid, who.userId).first();
    if (!p) return json({ error: "No such project." }, 404);
    const t = now();
    // As many codebooks as projects, the loose ones of deleted projects
    // counted, as with screenings (screen.js), and counted inside the
    // statement that writes the row (Fable's check of batch 8b, M1): a project
    // made, coded and deleted again and again cannot fill the database with
    // codes, and requests sent at once never pass it.
    const limit = who.guest ? LIMITS.projectsPerGuest : LIMITS.projectsPerAccount;
    await env.DB.prepare(
      `INSERT INTO codebook (id, user_id, project_id, title, created_at, updated_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?5 WHERE (SELECT COUNT(*) FROM codebook WHERE user_id = ?2) < ?6
       ON CONFLICT DO NOTHING`
    )
      .bind(crypto.randomUUID(), who.userId, p.id, p.title, t, limit)
      .run();
    const row = await env.DB.prepare("SELECT id FROM codebook WHERE project_id = ? AND user_id = ?").bind(p.id, who.userId).first();
    if (!row) {
      return json({ error: `You can keep excerpts for ${limit} projects. Delete the excerpts of a deleted project first.`, limit }, 409);
    }
    return json({ id: row.id });
  },

  async get({ env, params, who }) {
    const book = await ownBook(env, who, params.id);
    if (!book) return NOT_FOUND();
    const whole = await wholeBook(env, who, book);
    const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM excerpt WHERE user_id = ?").bind(who.userId).first();
    return json({
      codebook: { id: book.id, projectId: book.project_id, title: book.title, created: book.created_at, updated: book.updated_at },
      codes: whole.codes,
      excerpts: whole.excerpts,
      count: total.n,
      limit: limitOf(who),
      codesLimit: LIMITS.codesPerCodebook,
      guest: who.guest
    });
  },

  // A whole codebook goes, with its codes and passages. The page asks first.
  async removeBook({ env, params, who }) {
    const book = await ownBook(env, who, params.id);
    if (!book) return NOT_FOUND();
    const db = env.DB;
    await db.batch([
      db.prepare("DELETE FROM excerpt_code WHERE user_id = ? AND excerpt_id IN (SELECT id FROM excerpt WHERE codebook_id = ? AND user_id = ?)")
        .bind(who.userId, book.id, who.userId),
      db.prepare("DELETE FROM excerpt WHERE codebook_id = ? AND user_id = ?").bind(book.id, who.userId),
      db.prepare("DELETE FROM code WHERE codebook_id = ? AND user_id = ?").bind(book.id, who.userId),
      db.prepare("DELETE FROM codebook WHERE id = ? AND user_id = ?").bind(book.id, who.userId)
    ]);
    return json({ deleted: true });
  },

  // ---------------------------------------------------------------- codes

  async addCode({ env, request, params, who }) {
    const book = await ownBook(env, who, params.id);
    if (!book) return NOT_FOUND();
    const body = await readBody(request, 8000);
    if (!body) return json({ error: "That is too long." }, 413);
    const name = line(body.name, LIMITS.charsPerCodeName);
    const definition = line(body.definition ?? "", LIMITS.charsPerDefinition);
    if (name === null) return json({ error: `A code's name holds ${LIMITS.charsPerCodeName} characters at most.` }, 413);
    if (definition === null) return json({ error: `A definition holds ${LIMITS.charsPerDefinition} characters at most.` }, 413);
    if (!name) return json({ error: "Please give the code a name." }, 400);
    let colour = body.colour;
    if (colour === undefined || colour === null || colour === "") {
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM code WHERE codebook_id = ? AND user_id = ?").bind(book.id, who.userId).first();
      colour = CODE_COLOURS[n.n % CODE_COLOURS.length];
    }
    if (!CODE_COLOURS.includes(colour)) return json({ error: "Please pick one of the six colours." }, 400);
    const id = crypto.randomUUID();
    const t = now();
    let made;
    try {
      const out = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO code (id, codebook_id, user_id, name, definition, colour, pos, created_at, updated_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, (SELECT COALESCE(MAX(pos), 0) + 1 FROM code WHERE codebook_id = ?2), ?7, ?7
            WHERE EXISTS (SELECT 1 FROM codebook WHERE id = ?2 AND user_id = ?3)
              AND (SELECT COUNT(*) FROM code WHERE codebook_id = ?2 AND user_id = ?3) < ?8`
        ).bind(id, book.id, who.userId, name, definition, colour, t, LIMITS.codesPerCodebook),
        touch(env.DB, who, book.id, t)
      ]);
      made = out[0].meta.changes;
    } catch (err) {
      if (/UNIQUE/i.test(String(err && err.message))) return json({ error: "A code of that name is there already." }, 409);
      throw err;
    }
    if (!made) return json({ error: `A project holds ${LIMITS.codesPerCodebook} codes.`, limit: LIMITS.codesPerCodebook }, 409);
    return json({ code: { id, name, definition, colour } }, 201);
  },

  async updateCode({ env, request, params, who }) {
    const c = await ownCode(env, who, params.id);
    if (!c) return NOT_FOUND();
    const body = await readBody(request, 8000);
    if (!body) return json({ error: "That is too long." }, 413);
    const sets = [];
    const args = [];
    if (body.name !== undefined) {
      const name = line(body.name, LIMITS.charsPerCodeName);
      if (name === null) return json({ error: `A code's name holds ${LIMITS.charsPerCodeName} characters at most.` }, 413);
      if (!name) return json({ error: "Please give the code a name." }, 400);
      sets.push("name = ?");
      args.push(name);
    }
    if (body.definition !== undefined) {
      const definition = line(body.definition, LIMITS.charsPerDefinition);
      if (definition === null) return json({ error: `A definition holds ${LIMITS.charsPerDefinition} characters at most.` }, 413);
      sets.push("definition = ?");
      args.push(definition);
    }
    if (body.colour !== undefined) {
      if (!CODE_COLOURS.includes(body.colour)) return json({ error: "Please pick one of the six colours." }, 400);
      sets.push("colour = ?");
      args.push(body.colour);
    }
    if (!sets.length) return json({ error: "Nothing to change." }, 400);
    const t = now();
    sets.push("updated_at = ?");
    args.push(t, c.id, who.userId);
    try {
      await env.DB.batch([
        env.DB.prepare(`UPDATE code SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`).bind(...args),
        touch(env.DB, who, c.codebook_id, t)
      ]);
    } catch (err) {
      if (/UNIQUE/i.test(String(err && err.message))) return json({ error: "A code of that name is there already." }, 409);
      throw err;
    }
    return json({ saved: true });
  },

  // One code into another of the same codebook: every passage that carried
  // the first carries the second, and the first goes.
  async mergeCode({ env, request, params, who }) {
    const c = await ownCode(env, who, params.id);
    if (!c) return NOT_FOUND();
    const body = (await readBody(request, 2000)) || {};
    const into = await ownCode(env, who, body.into);
    if (!into || into.codebook_id !== c.codebook_id) return json({ error: "Please pick another code of this project." }, 400);
    if (into.id === c.id) return json({ error: "Please pick another code of this project." }, 400);
    const db = env.DB;
    const n = await db.prepare("SELECT COUNT(*) AS n FROM excerpt_code WHERE code_id = ? AND user_id = ?").bind(c.id, who.userId).first();
    const t = now();
    await db.batch([
      db.prepare(
        `INSERT INTO excerpt_code (excerpt_id, code_id, user_id)
         SELECT excerpt_id, ?1, user_id FROM excerpt_code WHERE code_id = ?2 AND user_id = ?3
         ON CONFLICT DO NOTHING`
      ).bind(into.id, c.id, who.userId),
      db.prepare("DELETE FROM excerpt_code WHERE code_id = ? AND user_id = ?").bind(c.id, who.userId),
      db.prepare("DELETE FROM code WHERE id = ? AND user_id = ?").bind(c.id, who.userId),
      db.prepare("UPDATE code SET updated_at = ? WHERE id = ? AND user_id = ?").bind(t, into.id, who.userId),
      touch(db, who, c.codebook_id, t)
    ]);
    return json({ merged: true, moved: n.n });
  },

  // A code goes; its passages stay, without it. The page has said how many
  // carry it before the reader pressed.
  async removeCode({ env, params, who }) {
    const c = await ownCode(env, who, params.id);
    if (!c) return NOT_FOUND();
    const db = env.DB;
    const n = await db.prepare("SELECT COUNT(*) AS n FROM excerpt_code WHERE code_id = ? AND user_id = ?").bind(c.id, who.userId).first();
    await db.batch([
      db.prepare("DELETE FROM excerpt_code WHERE code_id = ? AND user_id = ?").bind(c.id, who.userId),
      db.prepare("DELETE FROM code WHERE id = ? AND user_id = ?").bind(c.id, who.userId),
      touch(db, who, c.codebook_id, now())
    ]);
    return json({ deleted: true, carried: n.n });
  },

  // -------------------------------------------------------------- passages

  async addExcerpt({ env, request, params, who }) {
    const book = await ownBook(env, who, params.id);
    if (!book) return NOT_FOUND();
    const body = await readBody(request, 40000);
    if (!body) return json({ error: "That is too long." }, 413);
    const passage = passageOf(body.passage);
    if (!passage) return json({ error: "Please paste the passage." }, 400);
    if (chars(passage) > LIMITS.charsPerPassage) {
      return json({ error: `A passage holds ${thousands(LIMITS.charsPerPassage)} characters at most.` }, 413);
    }
    const page = line(body.page ?? "", LIMITS.charsPerPageMark);
    if (page === null) return json({ error: `A page holds ${LIMITS.charsPerPageMark} characters at most.` }, 413);
    const codes = codeList(body.codes ?? []);
    if (codes === null) return json({ error: "Please pick codes of this project." }, 400);

    // The work. From the imported library, the server reads the work itself;
    // from the Library, the page gives its id and its reference.
    let work;
    if (body.source === "own") {
      const id = typeof body.ref === "string" && ROW_ID.test(body.ref) ? body.ref : "";
      const w = id
        ? await env.DB.prepare("SELECT id, doi, title, people, year, container FROM bring_work WHERE id = ? AND user_id = ?").bind(id, who.userId).first()
        : null;
      if (!w) return json({ error: "That work is not in your imported library." }, 404);
      work = {
        source: "own", ref: w.id, reference: cut(ownReference(w), LIMITS.charsPerExcerptRef),
        short: cut(shortOf(w.people, w.year), LIMITS.charsPerShort), doi: w.doi || "", year: w.year || ""
      };
    } else if (body.source === "work") {
      const ref = typeof body.ref === "string" && WORK_ID.test(body.ref) ? body.ref : "";
      if (!ref) return json({ error: "Please pick a work." }, 400);
      const doi = cut(body.doi ?? "", 200).toLowerCase();
      const year = cut(body.year ?? "", 8);
      work = {
        source: "work", ref, reference: cut(body.reference ?? "", LIMITS.charsPerExcerptRef),
        short: cut(body.short ?? "", LIMITS.charsPerShort), doi: DOI.test(doi) ? doi : "", year: /^\d{4}$/.test(year) ? year : ""
      };
    } else {
      return json({ error: "Please pick a work." }, 400);
    }

    const id = crypto.randomUUID();
    const t = now();
    const limit = limitOf(who);
    const db = env.DB;
    const out = await db.batch([
      db.prepare(
        `INSERT INTO excerpt (id, codebook_id, user_id, source, ref, reference, short, doi, year, passage, page, pos, created_at, updated_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, (SELECT COALESCE(MAX(pos), 0) + 1 FROM excerpt WHERE codebook_id = ?2), ?12, ?12
          WHERE EXISTS (SELECT 1 FROM codebook WHERE id = ?2 AND user_id = ?3)
            AND (SELECT COUNT(*) FROM excerpt WHERE user_id = ?3) < ?13`
      ).bind(id, book.id, who.userId, work.source, work.ref, work.reference, work.short, work.doi, work.year, passage, page, t, limit),
      db.prepare(
        `INSERT INTO excerpt_code (excerpt_id, code_id, user_id)
         SELECT ?1, c.id, ?2 FROM code c
          WHERE c.user_id = ?2 AND c.codebook_id = ?3 AND c.id IN (SELECT value FROM json_each(?4))
            AND EXISTS (SELECT 1 FROM excerpt WHERE id = ?1 AND user_id = ?2)
         ON CONFLICT DO NOTHING`
      ).bind(id, who.userId, book.id, JSON.stringify(codes)),
      touch(db, who, book.id, t)
    ]);
    if (!out[0].meta.changes) {
      return json({
        error: who.guest
          ? `A guest keeps ${thousands(limit)} passages. Sign up to keep up to ${thousands(LIMITS.excerptsPerAccount)}.`
          : `An account keeps ${thousands(limit)} passages.`,
        limit
      }, 409);
    }
    return json({ excerpt: { id, ...work, passage, page, codes } }, 201);
  },

  async updateExcerpt({ env, request, params, who }) {
    const e = await ownExcerpt(env, who, params.id);
    if (!e) return NOT_FOUND();
    const body = await readBody(request, 40000);
    if (!body) return json({ error: "That is too long." }, 413);
    const sets = [];
    const args = [];
    if (body.passage !== undefined) {
      const passage = passageOf(body.passage);
      if (!passage) return json({ error: "Please paste the passage." }, 400);
      if (chars(passage) > LIMITS.charsPerPassage) {
        return json({ error: `A passage holds ${thousands(LIMITS.charsPerPassage)} characters at most.` }, 413);
      }
      sets.push("passage = ?");
      args.push(passage);
    }
    if (body.page !== undefined) {
      const page = line(body.page, LIMITS.charsPerPageMark);
      if (page === null) return json({ error: `A page holds ${LIMITS.charsPerPageMark} characters at most.` }, 413);
      sets.push("page = ?");
      args.push(page);
    }
    const codes = codeList(body.codes);
    if (codes === null) return json({ error: "Please pick codes of this project." }, 400);
    if (!sets.length && codes === undefined) return json({ error: "Nothing to change." }, 400);
    const t = now();
    const db = env.DB;
    const stmts = [];
    sets.push("updated_at = ?");
    args.push(t, e.id, who.userId);
    stmts.push(db.prepare(`UPDATE excerpt SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`).bind(...args));
    if (codes !== undefined) {
      stmts.push(db.prepare("DELETE FROM excerpt_code WHERE excerpt_id = ? AND user_id = ?").bind(e.id, who.userId));
      stmts.push(
        db.prepare(
          `INSERT INTO excerpt_code (excerpt_id, code_id, user_id)
           SELECT ?1, c.id, ?2 FROM code c
            WHERE c.user_id = ?2 AND c.codebook_id = ?3 AND c.id IN (SELECT value FROM json_each(?4))
           ON CONFLICT DO NOTHING`
        ).bind(e.id, who.userId, e.codebook_id, JSON.stringify(codes))
      );
    }
    stmts.push(touch(db, who, e.codebook_id, t));
    await db.batch(stmts);
    return json({ saved: true });
  },

  async removeExcerpt({ env, params, who }) {
    const e = await ownExcerpt(env, who, params.id);
    if (!e) return NOT_FOUND();
    const db = env.DB;
    await db.batch([
      db.prepare("DELETE FROM excerpt_code WHERE excerpt_id = ? AND user_id = ?").bind(e.id, who.userId),
      db.prepare("DELETE FROM excerpt WHERE id = ? AND user_id = ?").bind(e.id, who.userId),
      touch(db, who, e.codebook_id, now())
    ]);
    return json({ deleted: true });
  }
};

// Everything of a person (the account deleted, a guest cleaned up).
export function forgetExcerptRows(db, id) {
  return [
    db.prepare("DELETE FROM excerpt_code WHERE user_id = ?").bind(id),
    db.prepare("DELETE FROM excerpt WHERE user_id = ?").bind(id),
    db.prepare("DELETE FROM code WHERE user_id = ?").bind(id),
    db.prepare("DELETE FROM codebook WHERE user_id = ?").bind(id)
  ];
}

// A guest who signs up keeps the codebooks, with their codes and passages.
// The guest's projects move with them, so each codebook keeps its project. A
// passage on a work of the guest's imported library that the account already
// has points to the account's own row of that work, since the guest's copy
// goes (bring.js). This runs before the imported library moves. Nothing is
// dropped for a limit in this move, as with everything else a guest keeps.
export function moveGuestExcerptRows(db, from, to) {
  return [
    db.prepare(
      `UPDATE excerpt SET ref = (
         SELECT a.id FROM bring_work g JOIN bring_work a ON a.key = g.key AND a.user_id = ?2
          WHERE g.id = excerpt.ref AND g.user_id = ?1)
        WHERE user_id = ?1 AND source = 'own'
          AND EXISTS (SELECT 1 FROM bring_work g JOIN bring_work a ON a.key = g.key AND a.user_id = ?2
                       WHERE g.id = excerpt.ref AND g.user_id = ?1)`
    ).bind(from, to),
    ...["codebook", "code", "excerpt", "excerpt_code"].map((t) =>
      db.prepare(`UPDATE ${t} SET user_id = ?2 WHERE user_id = ?1`).bind(from, to)
    )
  ];
}

// For "Download Everything": every codebook, with its codes and passages.
export async function allExcerpts(env, who) {
  const { results } = await env.DB.prepare(
    `SELECT cb.id, cb.project_id, COALESCE(p.title, cb.title) AS title, cb.created_at, cb.updated_at
       FROM codebook cb LEFT JOIN project p ON p.id = cb.project_id AND p.user_id = cb.user_id
      WHERE cb.user_id = ? ORDER BY cb.created_at`
  )
    .bind(who.userId)
    .all();
  const out = [];
  for (const book of results || []) {
    const whole = await wholeBook(env, who, book);
    const names = {};
    whole.codes.forEach((c) => { names[c.id] = c.name; });
    out.push({
      project: book.title,
      still_a_project: !!book.project_id,
      made: book.created_at,
      last_changed: book.updated_at,
      codes: whole.codes.map((c) => ({ name: c.name, definition: c.definition, colour: c.colour, passages: c.n })),
      passages: whole.excerpts.map((e) => ({
        work: {
          from: e.source === "work" ? "the PopuliVerse Library" : "your imported library",
          id: e.ref, reference: e.reference, author_and_year: e.short, doi: e.doi || null, year: e.year || null
        },
        passage: e.passage,
        page: e.page || null,
        codes: e.codes.map((id) => names[id]).filter(Boolean),
        kept: e.created_at,
        last_changed: e.updated_at
      }))
    });
  }
  return out;
}
