-- Screen, the Review Flow Figure and the Research Log (master plan, section 18,
-- stage 2, batch 6, Parts B, C and D). New tables only. Nothing that exists is
-- changed or dropped.
--
-- Every table names its owner, so that one person's rows can never be reached
-- through another's, and everything goes with the account. The works are kept
-- by the Library's own id; their abstracts are never copied here, since the
-- page reads them from the Library's own files.

-- One screening for each project. `criteria` is the reader's own text of the
-- criteria of the review, and `reasons` the reader's own short list of reasons
-- to exclude a full text, one on each line. When a project is deleted, its
-- screening stays, loose, as its draft does.
create table "screening" (
  "id" text not null primary key,
  "user_id" text not null references "user" ("id") on delete cascade,
  "project_id" text,
  "title" text not null default '',
  "criteria" text not null default '',
  "reasons" text not null default '',
  "created_at" text not null,
  "updated_at" text not null
);
create unique index "screening_one_per_project" on "screening" ("project_id") where "project_id" is not null;
create index "screening_user_idx" on "screening" ("user_id");

-- Each search that put works into a screening: the Library's view with its
-- address, its words and its filters in words, the Library's own count and
-- date of its last update, and how many works it held, how many were added and
-- how many were already in the screening. Or the works of the project or of
-- the shelf. `n` is its number in the screening: 1, 2, 3.
create table "screen_source" (
  "id" text not null primary key,
  "screening_id" text not null references "screening" ("id") on delete cascade,
  "user_id" text not null references "user" ("id") on delete cascade,
  "n" integer not null,
  "kind" text not null check ("kind" in ('library', 'project', 'shelf')),
  "address" text not null default '',
  "words" text not null default '',
  "filters" text not null default '',
  "lib_count" integer,
  "lib_updated" text,
  "found" integer not null default 0,
  "added" integer not null default 0,
  "day" text not null default '',
  "created_at" text not null
);
create unique index "screen_source_n" on "screen_source" ("screening_id", "n");

-- The works of a screening, in the order they came, each once. `title` is the
-- reference in plain words as it stood when the work was added, shown if the
-- work ever leaves the Library.
create table "screen_work" (
  "screening_id" text not null references "screening" ("id") on delete cascade,
  "user_id" text not null references "user" ("id") on delete cascade,
  "work" text not null,
  "title" text not null default '',
  "year" text not null default '',
  "pos" integer not null,
  "source_n" integer not null,
  "added_at" text not null,
  primary key ("screening_id", "work")
);
create index "screen_work_pos" on "screen_work" ("screening_id", "pos");
create index "screen_work_user" on "screen_work" ("user_id");

-- A decision of one screener on one work in one round: 'ta' (titles and
-- abstracts: include, maybe, exclude) or 'ft' (full texts: include, exclude,
-- notfound). It keeps the day it was first made, the day it last changed and
-- how many times it changed. `locked` is set once the decision has been
-- compared with a second screener's (Part E), after which it stands as it is.
create table "screen_decision" (
  "screening_id" text not null references "screening" ("id") on delete cascade,
  "round" text not null check ("round" in ('ta', 'ft')),
  "work" text not null,
  "screener_id" text not null references "user" ("id") on delete cascade,
  "verdict" text not null check ("verdict" in ('include', 'maybe', 'exclude', 'notfound')),
  "reason" text not null default '',
  "first_at" text not null,
  "changed_at" text not null,
  "changes" integer not null default 0,
  "locked" integer not null default 0,
  primary key ("screening_id", "round", "work", "screener_id")
);
create index "screen_decision_screener" on "screen_decision" ("screener_id");

-- The owner's decisions of each day, by round and verdict, counted by the
-- server as they are made, for the Research Log.
create table "screen_day" (
  "screening_id" text not null references "screening" ("id") on delete cascade,
  "user_id" text not null references "user" ("id") on delete cascade,
  "day" text not null,
  "round" text not null check ("round" in ('ta', 'ft')),
  "include" integer not null default 0,
  "maybe" integer not null default 0,
  "exclude" integer not null default 0,
  "notfound" integer not null default 0,
  "changed" integer not null default 0,
  "undone" integer not null default 0,
  primary key ("screening_id", "day", "round")
);

-- The Research Log: everything a screening did, written by the server as it
-- happens, in order (`seq`). No route changes or deletes an entry, and the
-- database itself refuses any change to what an entry says. An entry goes only
-- with its whole screening or its account.
create table "screen_log" (
  "id" text not null primary key,
  "screening_id" text not null references "screening" ("id") on delete cascade,
  "user_id" text not null references "user" ("id") on delete cascade,
  "seq" integer not null,
  "at" text not null,
  "kind" text not null,
  "data" text not null default '{}'
);
create unique index "screen_log_seq" on "screen_log" ("screening_id", "seq");
create trigger "screen_log_fixed" before update of "screening_id", "seq", "at", "kind", "data" on "screen_log"
begin
  select raise(abort, 'A log entry cannot be changed.');
end;

-- A guard for the limits: a statement that writes a row here fails, and with
-- it the whole batch it stands in, so that works beyond the limit are never
-- kept, however many requests arrive at once.
create table "screen_guard" ("x" integer not null check ("x" = 0));
