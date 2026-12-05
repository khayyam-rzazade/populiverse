-- Find It at My Library and Bring Your Own Library (master plan, section 18,
-- stage 2, batch 8, Parts B and C). New tables only. Nothing that exists is
-- changed or dropped.
--
-- Every table but `suggestion` names its owner, so that one person's rows can
-- never be reached through another's, and everything goes with the account.

-- Part B. The address of the reader's own university library's link resolver
-- (an OpenURL base address), kept as plain text, one for each account. Only a
-- plain https address is taken (server/src/findit.js). Nothing is counted.
create table "resolver" (
  "user_id" text not null primary key references "user" ("id") on delete cascade,
  "address" text not null check (length("address") between 12 and 500),
  "updated_at" text not null
);

-- Part C. The reader's imported library: the works read from a BibTeX, RIS or
-- CSL JSON file in the browser. The file itself never comes here. One imported
-- library for each account; `key` is what makes a work the same work (its DOI,
-- or its title, year and first author), so that a work comes in once. The
-- matching with the Library is done by the page, each time it opens, so that
-- it follows the Library. `answer` keeps the reader's own yes or no on a work
-- the page shows as "Possibly the Same", about the Library work `answer_ref`;
-- `not_same` every Library work the reader said is not the same, so that the
-- page offers the next one (Fable's check, M7), as ids with a blank between.
create table "bring_work" (
  "id" text not null primary key,
  "user_id" text not null references "user" ("id") on delete cascade,
  "key" text not null,
  "pos" integer not null,
  "doi" text not null default '',
  "title" text not null default '',
  "people" text not null default '',
  "year" text not null default '',
  "container" text not null default '',
  "kind" text not null default '',
  "answer_ref" text not null default '',
  "answer" text not null default '' check ("answer" in ('', 'yes', 'no')),
  "not_same" text not null default '' check (length("not_same") <= 2100),
  "added_at" text not null
);
create unique index "bring_work_key" on "bring_work" ("user_id", "key");
create index "bring_work_pos" on "bring_work" ("user_id", "pos");

-- Part C, C4. What the editor's desk sees: each suggested DOI once, the
-- reference as the first suggestion gave it, how many readers suggested it
-- and the first day. Nothing of any reader is in this table.
create table "suggestion" (
  "doi" text not null primary key,
  "first_author" text not null default '',
  "year" text not null default '',
  "title" text not null default '',
  "container" text not null default '',
  "readers" integer not null default 0,
  "first_day" text not null
);
-- The new works of a day, counted for the limit of all readers together (M9).
create index "suggestion_day" on "suggestion" ("first_day");

-- The reader's own record of what they suggested, so that a work counts once
-- for each reader and a day has its limit. It goes with the account; the
-- desk never reads it.
create table "suggest_mark" (
  "user_id" text not null references "user" ("id") on delete cascade,
  "doi" text not null,
  "day" text not null,
  primary key ("user_id", "doi")
);
create index "suggest_mark_day" on "suggest_mark" ("user_id", "day");

-- A guard for the limits, as in 0013: a statement that writes a row here
-- fails, and with it the whole batch it stands in.
create table "bring_guard" ("x" integer not null check ("x" = 0));
