// Every route of the workspace, with the access it asks of the gate (index.js).
// Each one reads and writes only the rows of `who.userId`, the person the gate
// found. No route reads what a person writes for anyone else, the editor's desk
// included.

import { json } from "./util.js";
import { notebook } from "./notebook.js";
import { keep } from "./keep.js";
import { projects } from "./projects.js";
import { write } from "./write.js";
import { events } from "./events.js";
import { account } from "./account.js";
import { desk } from "./desk.js";
import { isOpen } from "./settings.js";
import { rorSearch } from "./outside.js";
import { feedback, deskFeedback } from "./feedback.js";
import { home } from "./home.js";
import { digest } from "./digest.js";
import { screen } from "./screen.js";
import { findit } from "./findit.js";
import { bring } from "./bring.js";
import { excerpts } from "./excerpts.js";

export const ROUTES = [
  { method: "GET", path: "/api/status", access: "public", handler: status },
  { method: "GET", path: "/api/ror", access: "public", handler: ror },

  { method: "GET", path: "/api/me", access: "anyone-in", handler: account.get },
  { method: "PATCH", path: "/api/me", access: "account-any", handler: account.update },
  { method: "DELETE", path: "/api/me", access: "account-any", handler: account.remove },
  { method: "GET", path: "/api/me/export", access: "anyone-in", handler: account.exportAll },
  { method: "DELETE", path: "/api/me/orcid", access: "account", handler: account.unlinkOrcid },
  // The newsletter button on Home and on the account page (batch 5, Part C).
  { method: "POST", path: "/api/me/newsletter", access: "account", handler: account.joinNewsletter },

  // The reader's own switch of the email of what is new (batch 5, Part D).
  // A guest has no address, so only a finished account has it.
  { method: "PATCH", path: "/api/me/email", access: "account", handler: digest.set },

  // Home: what is new for what the reader follows (batch 5, Part B).
  { method: "POST", path: "/api/home", access: "member", handler: home.visit },

  { method: "GET", path: "/api/pages", access: "member", handler: notebook.list },
  { method: "POST", path: "/api/pages", access: "member", handler: notebook.create },
  { method: "GET", path: "/api/pages/:id", access: "member", handler: notebook.get },
  { method: "PATCH", path: "/api/pages/:id", access: "member", handler: notebook.update },
  { method: "DELETE", path: "/api/pages/:id", access: "member", handler: notebook.remove },

  // What a reader keeps: saved things, notes, tags, reading status, marks.
  { method: "GET", path: "/api/keep", access: "member", handler: keep.list },
  { method: "POST", path: "/api/keep/mine", access: "member", handler: keep.mine },
  { method: "POST", path: "/api/keep", access: "member", handler: keep.save },
  { method: "DELETE", path: "/api/keep", access: "member", handler: keep.remove },
  { method: "POST", path: "/api/keep/note", access: "member", handler: keep.note },
  { method: "POST", path: "/api/keep/tag", access: "member", handler: keep.tag },
  { method: "POST", path: "/api/keep/status", access: "member", handler: keep.status },
  { method: "POST", path: "/api/keep/mark", access: "member", handler: keep.mark },
  { method: "GET", path: "/api/notes", access: "member", handler: keep.notes },

  // Projects: the list, one project as one view, and what is in it.
  { method: "GET", path: "/api/projects", access: "member", handler: projects.list },
  { method: "POST", path: "/api/projects", access: "member", handler: projects.create },
  { method: "GET", path: "/api/projects/:id", access: "member", handler: projects.get },
  { method: "PATCH", path: "/api/projects/:id", access: "member", handler: projects.update },
  { method: "DELETE", path: "/api/projects/:id", access: "member", handler: projects.remove },
  { method: "POST", path: "/api/projects/:id/things", access: "member", handler: projects.addThing },
  { method: "DELETE", path: "/api/projects/:id/things", access: "member", handler: projects.removeThing },

  // Write: drafts, the figures sent from the Data pages, and the references.
  { method: "GET", path: "/api/drafts", access: "member", handler: write.list },
  { method: "POST", path: "/api/drafts", access: "member", handler: write.create },
  { method: "GET", path: "/api/drafts/:id", access: "member", handler: write.get },
  { method: "PATCH", path: "/api/drafts/:id", access: "member", handler: write.update },
  { method: "DELETE", path: "/api/drafts/:id", access: "member", handler: write.remove },
  { method: "GET", path: "/api/figures", access: "member", handler: write.figures },
  { method: "POST", path: "/api/figures", access: "member", handler: write.addFigure },
  { method: "GET", path: "/api/figures/:id", access: "member", handler: write.figure },
  { method: "DELETE", path: "/api/figures/:id", access: "member", handler: write.removeFigure },
  { method: "POST", path: "/api/write/cites", access: "member", handler: write.cites },
  { method: "GET", path: "/api/write/bibliography", access: "member", handler: write.bibliography },

  // The reader's own events in a chronology (batch 4, Part B). Private to the
  // person who wrote them; no other route reads this table.
  { method: "GET", path: "/api/events", access: "member", handler: events.list },
  { method: "POST", path: "/api/events", access: "member", handler: events.add },
  { method: "DELETE", path: "/api/events/:id", access: "member", handler: events.remove },

  // The feedback card (batch 5, Part A): a reader's own answer, "Not Now", and
  // sending an answer. A guest is asked too; an unfinished account is not.
  { method: "GET", path: "/api/feedback", access: "member", handler: feedback.get },
  { method: "POST", path: "/api/feedback", access: "member", handler: feedback.answer },
  { method: "POST", path: "/api/feedback/later", access: "member", handler: feedback.later },

  // Screen, the Review Flow Figure and the Research Log (batch 6, Parts B to
  // D). Each route checks that the reader is the screening's owner, or, where
  // it says so, its second screener (screen.js). A guest can screen alone.
  { method: "GET", path: "/api/screens", access: "member", handler: screen.list },
  { method: "POST", path: "/api/screens", access: "member", handler: screen.create },
  { method: "GET", path: "/api/screens/:id", access: "member", handler: screen.get },
  { method: "PATCH", path: "/api/screens/:id", access: "member", handler: screen.update },
  { method: "DELETE", path: "/api/screens/:id", access: "member", handler: screen.remove },
  { method: "POST", path: "/api/screens/:id/works", access: "member", handler: screen.addWorks },
  { method: "POST", path: "/api/screens/:id/decide", access: "member", handler: screen.decide },
  { method: "GET", path: "/api/screens/:id/log", access: "member", handler: screen.log },
  { method: "POST", path: "/api/screens/:id/notes", access: "member", handler: screen.note },

  // Two-person screening (batch 6, Part E): only finished accounts, never a
  // guest, invite, join, leave, remove and settle.
  { method: "POST", path: "/api/screens/:id/invite", access: "account", handler: screen.invite },
  { method: "DELETE", path: "/api/screens/:id/invite", access: "account", handler: screen.withdrawInvite },
  { method: "POST", path: "/api/screens/:id/leave", access: "account", handler: screen.leave },
  { method: "DELETE", path: "/api/screens/:id/second", access: "account", handler: screen.removeSecond },
  { method: "POST", path: "/api/screens/:id/settle", access: "account", handler: screen.settle },
  { method: "GET", path: "/api/join/:key", access: "account", handler: screen.joinPreview },
  { method: "POST", path: "/api/join/:key", access: "account", handler: screen.join },

  // Find It at My Library (batch 8, Part B): the reader's own link resolver.
  // Only the reader reads it; the desk never does.
  { method: "GET", path: "/api/resolver", access: "member", handler: findit.get },
  { method: "POST", path: "/api/resolver", access: "member", handler: findit.set },
  { method: "DELETE", path: "/api/resolver", access: "member", handler: findit.remove },

  // Bring Your Own Library (batch 8, Part C). Each route reads and writes only
  // the reader's own imported library. Only a finished account suggests.
  { method: "GET", path: "/api/bring", access: "member", handler: bring.list },
  { method: "POST", path: "/api/bring", access: "member", handler: bring.add },
  { method: "DELETE", path: "/api/bring", access: "member", handler: bring.clear },
  { method: "POST", path: "/api/bring/answer", access: "member", handler: bring.answer },
  { method: "POST", path: "/api/bring/suggest", access: "account", handler: bring.suggest },

  // Your Own Excerpts (batch 8b, Part D): a codebook for each project, its
  // codes and the passages coded with them. Each route reads and writes only
  // the reader's own rows; a second screener reaches none of the owner's.
  { method: "GET", path: "/api/codebooks", access: "member", handler: excerpts.list },
  { method: "POST", path: "/api/codebooks", access: "member", handler: excerpts.open },
  { method: "GET", path: "/api/codebooks/:id", access: "member", handler: excerpts.get },
  { method: "DELETE", path: "/api/codebooks/:id", access: "member", handler: excerpts.removeBook },
  { method: "POST", path: "/api/codebooks/:id/codes", access: "member", handler: excerpts.addCode },
  { method: "POST", path: "/api/codebooks/:id/excerpts", access: "member", handler: excerpts.addExcerpt },
  { method: "PATCH", path: "/api/codes/:id", access: "member", handler: excerpts.updateCode },
  { method: "POST", path: "/api/codes/:id/merge", access: "member", handler: excerpts.mergeCode },
  { method: "DELETE", path: "/api/codes/:id", access: "member", handler: excerpts.removeCode },
  { method: "PATCH", path: "/api/excerpts/:id", access: "member", handler: excerpts.updateExcerpt },
  { method: "DELETE", path: "/api/excerpts/:id", access: "member", handler: excerpts.removeExcerpt },

  { method: "GET", path: "/api/desk/summary", access: "editor", handler: desk.summary },
  // The suggested works, each once, with no reader (batch 8, C4).
  { method: "GET", path: "/api/desk/suggestions", access: "editor", handler: bring.deskList },
  { method: "GET", path: "/api/desk/suggestions.csv", access: "editor", handler: bring.deskFile },
  { method: "GET", path: "/api/desk/feedback", access: "editor", handler: async ({ env }) => json(await deskFeedback(env)) },
  // The main switch of the email of what is new, and the test the editor
  // sends to himself first (batch 5, Part D).
  { method: "GET", path: "/api/desk/digest", access: "editor", handler: async ({ env }) => json(await digest.status(env)) },
  { method: "POST", path: "/api/desk/digest", access: "editor", handler: digest.setLive },
  { method: "POST", path: "/api/desk/digest/test", access: "editor", handler: digest.test },
  { method: "GET", path: "/api/desk/accounts.csv", access: "editor", handler: desk.accountsCsv },
  { method: "GET", path: "/api/desk/invites", access: "editor", handler: desk.invites },
  { method: "POST", path: "/api/desk/invites", access: "editor", handler: desk.addInvites },
  { method: "DELETE", path: "/api/desk/invites", access: "editor", handler: desk.removeInvite },
  { method: "POST", path: "/api/desk/open", access: "editor", handler: desk.setOpen }
];

async function status({ env }) {
  return json({ open: await isOpen(env.DB) });
}

async function ror({ env, url }) {
  const q = (url.searchParams.get("q") || "").trim();
  if (q.length < 2 || q.length > 100) return json({ items: [] });
  try {
    return json({ items: await rorSearch(env, q) });
  } catch {
    // The form then lets the person type the institution by hand.
    return json({ items: [], unavailable: true });
  }
}
