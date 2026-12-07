-- Findings from the Supabase database advisors, 2026-12-06. supabase/tests/
-- 34_advisor_hygiene.sql pins both sections.
--
--   1. Two foreign keys had no covering index.
--   2. The room-code generator is internal. `authenticated` could call it
--      straight through /rest/v1/rpc.
--
-- Not changed on purpose: the advisor also lists `game_clues_user_idx` as
-- never used. It is the only index on game_clues.user_id, a foreign key to
-- profiles with ON DELETE CASCADE, so account deletion leans on it. It reads
-- as unused only because deletions are rare. Keep it.

-- ---------------------------------------------------------------------------
-- 1. Foreign keys get a covering index
-- ---------------------------------------------------------------------------
--
-- Postgres indexes the referenced side of a foreign key, never the
-- referencing side, so deleting or re-keying a referenced row scans the whole
-- referencing table.
--
-- game_rounds.caught_user_id -> profiles(id) ON DELETE SET NULL: every account
-- deletion runs `update game_rounds set caught_user_id = null where
-- caught_user_id = $1`, which was a sequential scan of every round ever played.
--
-- legal_acceptances.version -> legal_versions(version): the primary key is
-- (user_id, version), so version is not its leading column. legal_versions
-- refuses deletes, so this one only ever serves the referential check and any
-- per-version count. It is tiny, and it clears the advisor.
--
-- Plain CREATE INDEX, not CONCURRENTLY: the CLI runs each migration in a
-- transaction, and both tables hold a handful of rows.
create index game_rounds_caught_user_idx on public.game_rounds (caught_user_id);
create index legal_acceptances_version_idx on public.legal_acceptances (version);

-- ---------------------------------------------------------------------------
-- 2. The room-code generator is internal
-- ---------------------------------------------------------------------------
--
-- The foundation migration granted generate_game_room_code() to
-- `authenticated`, but its only caller is create_game_room, which is security
-- definer and so runs as the owner and keeps EXECUTE through it, the same
-- reasoning that made draw_game_word internal in 20260926120000. Called
-- directly it is a security-definer loop of probes against game_rooms that
-- anyone signed in could run on repeat, and it tells them which codes are
-- free. Codes are not secret (they are the invite), so this is hardening,
-- not a leak.
revoke execute on function public.generate_game_room_code() from public, anon, authenticated;
