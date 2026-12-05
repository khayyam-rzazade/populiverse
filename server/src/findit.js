// Find It at My Library (master plan, section 18, stage 2, batch 8, Part B).
//
// The reader gives the address of their university library's link resolver
// once: an OpenURL base address. It is kept as plain text, for the reader
// alone. The page makes each work's link from it in the browser; nothing is
// counted, no click comes here, and the editor's desk never reads the address.

import { json, readBody, now } from "./util.js";

// A plain https address, or the reason it is refused. No user name or password
// in it, no part after "#", no blank, and none of the marks that could carry
// script or break out of a link (< > " ' ` { } | \ ^).
export function resolverAddress(v) {
  if (typeof v !== "string") return { error: "Please give the address as text." };
  const t = v.trim();
  if (t.length > 500) return { error: "That address is too long. A link resolver's address has under 500 characters." };
  if (/[\u0000- \u007F<>"'`{}|\\^]/.test(t)) return { error: "That address holds a blank or a mark an address cannot have." };
  if (!/^https:\/\//i.test(t)) return { error: "The address must begin with https://" };
  let u;
  try {
    u = new URL(t);
  } catch {
    return { error: "That is not a web address." };
  }
  if (u.protocol !== "https:" || u.username || u.password || t.includes("#")) {
    return { error: "The address must be a plain https address, with no name, password or # in it." };
  }
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)) return { error: "That address has no proper name of a site." };
  if (t.length < 12) return { error: "That address is too short." };
  return { address: t };
}

export const findit = {
  async get({ env, who }) {
    const row = await env.DB.prepare("SELECT address FROM resolver WHERE user_id = ?").bind(who.userId).first();
    return json({ address: row ? row.address : "" });
  },

  // An empty address takes it away.
  async set({ env, request, who }) {
    const body = await readBody(request, 2000);
    if (!body) return json({ error: "Please give the address." }, 400);
    if (body.address === "" || body.address === null) {
      await env.DB.prepare("DELETE FROM resolver WHERE user_id = ?").bind(who.userId).run();
      return json({ address: "" });
    }
    const r = resolverAddress(body.address);
    if (r.error) return json({ error: r.error }, 400);
    await env.DB.prepare(
      `INSERT INTO resolver (user_id, address, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET address = excluded.address, updated_at = excluded.updated_at`
    )
      .bind(who.userId, r.address, now())
      .run();
    return json({ address: r.address });
  },

  async remove({ env, who }) {
    await env.DB.prepare("DELETE FROM resolver WHERE user_id = ?").bind(who.userId).run();
    return json({ address: "" });
  }
};
