-- Your Own Excerpts (master plan, section 18, stage 2, batch 8b, Part D). New
-- tables only. Nothing that exists is changed or dropped.
--
-- Every table names its owner, so that one person's rows can never be reached
-- through another's, and everything goes with the account. No PDF and no full
-- text is ever kept: only the short passage the reader pastes, with its page.

-- One codebook for each project: the reader's own flat list of codes and the
-- passages coded with them. When a project is deleted, its codebook stays,
-- loose, with the project's title, as its screening does.
create table "codebook" (
  "id" text not null primary key,
  "user_id" text not null references "user" ("id") on delete cascade,
  "project_id" text,
  "title" text not null default '',
  "created_at" text not null,
  "updated_at" text not null
);
create unique index "codebook_one_per_project" on "codebook" ("project_id") where "project_id" is not null;
create index "codebook_user" on "codebook" ("user_id");

-- A code: its name, a one-line definition and one of the site's six colours.
-- Two codes of one codebook never have the same name, whatever its capitals.
create table "code" (
  "id" text not null primary key,
  "codebook_id" text not null references "codebook" ("id") on delete cascade,
  "user_id" text not null references "user" ("id") on delete cascade,
  "name" text not null check (length("name") between 1 and 80),
  "definition" text not null default '' check (length("definition") <= 300),
  "colour" text not null check ("colour" in ('moss', 'plum', 'slate', 'sand', 'rose', 'stone')),
  "pos" integer not null,
  "created_at" text not null,
  "updated_at" text not null
);
create unique index "code_name" on "code" ("codebook_id", "name" collate nocase);
create index "code_user" on "code" ("user_id");

-- A passage of a work, with its page. `source` says where the work came from:
-- 'work' is a work of the Library, by its id; 'own' a work of the reader's
-- imported library (batch 8a), by the id of its row there. `reference` and
-- `short` are the work's reference and its author and year as they stood when
-- the passage was kept, so that the passage still reads if the work goes.
create table "excerpt" (
  "id" text not null primary key,
  "codebook_id" text not null references "codebook" ("id") on delete cascade,
  "user_id" text not null references "user" ("id") on delete cascade,
  "source" text not null check ("source" in ('work', 'own')),
  "ref" text not null check (length("ref") between 1 and 64),
  "reference" text not null default '' check (length("reference") <= 600),
  "short" text not null default '' check (length("short") <= 120),
  "doi" text not null default '' check (length("doi") <= 200),
  "year" text not null default '' check (length("year") <= 8),
  "passage" text not null check (length("passage") between 1 and 2000),
  "page" text not null default '' check (length("page") <= 40),
  "pos" integer not null,
  "created_at" text not null,
  "updated_at" text not null
);
create index "excerpt_codebook" on "excerpt" ("codebook_id", "pos");
create index "excerpt_user" on "excerpt" ("user_id");

-- Which codes a passage carries.
create table "excerpt_code" (
  "excerpt_id" text not null references "excerpt" ("id") on delete cascade,
  "code_id" text not null references "code" ("id") on delete cascade,
  "user_id" text not null references "user" ("id") on delete cascade,
  primary key ("excerpt_id", "code_id")
);
create index "excerpt_code_code" on "excerpt_code" ("code_id");
create index "excerpt_code_user" on "excerpt_code" ("user_id");
