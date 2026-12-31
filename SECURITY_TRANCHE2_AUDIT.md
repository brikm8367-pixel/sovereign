# Security tranche 2 — migration audit and GitHub-deploy readiness

Date: 2026-12-29 (audit of live project qgrfzukbxmwtavhhcgdi vs repository migrations)

## Verdict: do NOT enable Supabase GitHub "Deploy to production" yet

Enabling it now would make the migrate step apply every migration file that has no
history entry on production. The repository folder `artifacts/sovereign/supabase/migrations`
currently contains 40 pre-tranche files that were **never recorded** in the remote
migration history (history was empty before tranche 1), and their contents diverge
from the live schema:

- They create many objects that do **not** exist in production today: `contacts`,
  `user_roles`, `blocked_users`, `reports`, `deleted_messages`, `message_reactions`,
  `call_history`, `referrals`, `blocked_content_log`, `recipient_filters`,
  `fan_groups` (+ members/messages), `feature_entitlements`, `reserved_slugs`,
  and functions such as `handle_new_user`, `has_role`, `can_send_to_direct`,
  `delete_user_data`, `check_rate_limit`, golden-hour functions/triggers.
  Live `public` functions are only: `kill_switch_revoke_all`,
  `update_encrypted_key_backups_updated_at`, `enforce_manager_link_transition`,
  `normalize_message_attribution`.
- `20240101000000_create_ratchet_sessions.sql` creates `ratchet_sessions`, which is
  absent live. (The fixed `delete-account` no longer references it.)
- `20260107114306_...sql` creates a differently-named blanket profile policy
  ("Public profiles are viewable by everyone"). Applying it after tranche 1 would
  silently re-open profile reads that tranche 1 closed.
- `20260208180318_...sql` and `20260209175539_...sql` insert the `voice-messages`
  and `media-messages` buckets with permissive/public storage policies.
  Neither bucket exists live today (only `avatars` does), which is why frontend
  media uploads to `media-messages` currently fail. Creating them public-by-default
  from these old files would be a privacy regression; the media bucket needs a
  deliberate private-bucket + signed-URL design first.
- `20251226151549_remix_migration_from_pg_dump.sql` only creates extensions
  (`pg_graphql`, `pg_stat_statements`, `pgcrypto`, `supabase_vault`, `uuid-ossp`)
  — all already present live. Harmless, but still unrecorded.

## Safe path (next slice, before enabling Deploy)

1. Generate a schema-only dump of the **current live** schema with the Supabase CLI
   from a linked local checkout (`supabase db dump` with the session-pooler
   connection string from Dashboard > Connect; never commit the password).
2. Replace the whole `supabase/migrations` folder with that single baseline file
   (new timestamp version), and archive the 40 old files outside `supabase/migrations`
   (e.g. `docs/archive-migrations-2026/`) so the migrate step never sees them.
   The tranche-1/index/trigger migrations are already reflected in the live dump,
   so they are not kept as separate files after squashing.
3. Record the baseline as applied on production with
   `supabase migration repair --status applied <version>` (linked project).
4. Validate `supabase/config.toml` with the CLI, commit, then enable
   **Deploy to production** (production branch `main`, working directory
   `artifacts/sovereign`). Preview branching remains an optional Pro upgrade.

## Live inventory used for this audit (summary)

- Tables (12): profiles, messages, deal_cards, manager_links, manager_invitations,
  device_keys, encrypted_key_backups, push_subscriptions, direct_access,
  pinned_conversations, message_limits, manager_activity_log.
- Storage buckets: only `avatars` (public, 10MB, image MIME allowlist since tranche 1).
- Extensions: pg_stat_statements, pgcrypto, supabase_vault, uuid-ossp (+ plpgsql).
- Remote migration history: 20261231162848 (tranche 1), 20261231162902 (indexes),
  20261231171137 (message attribution trigger).
