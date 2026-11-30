// Small helpers shared by the tests of batch 6 (Screen and two-person screening).
import { env } from "cloudflare:test";
import { Browser, invite, SITE } from "./helpers.js";

export async function member(w, email, fields) {
  const b = new Browser(w);
  await invite(email);
  await b.signUp(email, fields);
  return b;
}
export const idOf = async (email) => (await env.DB.prepare('SELECT id FROM "user" WHERE email = ?').bind(email).first()).id;

export async function project(b, title = "A project") {
  const r = await b.json("/api/projects", { method: "POST", body: { title } });
  return r.data.project.id;
}
export async function screening(b, pid) {
  const r = await b.json("/api/screens", { method: "POST", body: { project: pid } });
  return r.data.id;
}
export function works(n, from = 1) {
  return Array.from({ length: n }, (_, i) => ({ id: "W" + String(from + i).padStart(6, "0"), title: "Work " + (from + i), year: 2020 }));
}
export function search(list, extra = {}) {
  return {
    source: {
      kind: "library",
      address: SITE + "/library/?q=populism&topic=foreign-policy",
      words: "populism",
      filters: "Topic: Foreign Policy",
      libCount: 8032,
      libUpdated: "2026-10-05T21:49:32Z",
      day: "2026-11-17",
      ...extra
    },
    works: list
  };
}
export const add = (b, id, body) => b.json(`/api/screens/${id}/works`, { method: "POST", body });
export const decide = (b, id, work, round, verdict, reason) =>
  b.json(`/api/screens/${id}/decide`, { method: "POST", body: { work, round, verdict, reason } });

