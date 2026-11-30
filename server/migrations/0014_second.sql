-- Two-person screening and the agreement scores (master plan, section 18,
-- stage 2, batch 6, Part E). New tables only. Nothing that exists is changed
-- or dropped.

-- The second screener of a screening: one at most. The row goes when the
-- second screener leaves, is removed, or deletes the account, and with it
-- their decisions. `owner_id` is the owner of the screening.
create table "screen_second" (
  "screening_id" text not null primary key references "screening" ("id") on delete cascade,
  "user_id" text not null references "user" ("id") on delete cascade,
  "owner_id" text not null references "user" ("id") on delete cascade,
  "joined_at" text not null
);
create index "screen_second_user" on "screen_second" ("user_id");

-- An invitation: only a fingerprint of the random key in the link is kept, so
-- the key itself is never stored. It works once and for 14 days, and goes as
-- soon as it is used or another is made.
create table "screen_invite" (
  "key_hash" text not null primary key,
  "screening_id" text not null references "screening" ("id") on delete cascade,
  "user_id" text not null references "user" ("id") on delete cascade,
  "created_at" text not null,
  "expires_at" text not null
);
create index "screen_invite_screening" on "screen_invite" ("screening_id");

-- A difference settled by the owner: the verdict that stands for a work on
-- which the two screeners differed, in one round.
create table "screen_settle" (
  "screening_id" text not null references "screening" ("id") on delete cascade,
  "round" text not null check ("round" in ('ta', 'ft')),
  "work" text not null,
  "user_id" text not null references "user" ("id") on delete cascade,
  "verdict" text not null check ("verdict" in ('include', 'maybe', 'exclude', 'notfound')),
  "reason" text not null default '',
  "at" text not null,
  primary key ("screening_id", "round", "work")
);
