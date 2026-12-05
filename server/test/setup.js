// Before the tests: the database is made from the migrations, as at Cloudflare.
// Before each test: it is emptied, so that no test leans on another.
import { applyD1Migrations, env } from "cloudflare:test";
import { beforeEach } from "vitest";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

beforeEach(async () => {
  await env.DB.batch(
    ["excerpt_code", "excerpt", "code", "codebook", "resolver", "suggest_mark", "suggestion", "bring_work",
     "screen_settle", "screen_invite", "screen_second", "screen_log", "screen_day", "screen_decision", "screen_work", "screen_source", "screening",
     "mark", "tag", "note", "own_event", "feedback", "feedback_card", "home_mark", "digest", "kept", "notebook_page", "profile", "session", "account", "verification", "rateLimit", "invite", "code_ask", '"user"'].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`)
    )
  );
  await env.DB.prepare("UPDATE setting SET value = 'no' WHERE key = 'open'").run();
  await env.DB.prepare("DELETE FROM setting WHERE key LIKE 'digest%'").run();
});
