<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## Database Migration Checklist (Standing Security Requirement)

- Every future Prisma migration that creates any new table in schema `public` **must** explicitly:
  1. Run `ALTER TABLE "public"."<NewTable>" ENABLE ROW LEVEL SECURITY;`
  2. Revoke `anon` and `authenticated` table privileges (guarded by `pg_roles` check for local/CI Postgres portability)
  3. Attach the deny-all `RESTRICTIVE` policy `TO anon, authenticated USING (false) WITH CHECK (false)` unless PostgREST access is explicitly intended and audited.
- **Post-Migration Catalog Check (`supabase_admin` Default ACL Control):** Because `supabase_admin` retains default `anon`/`authenticated` schema privileges in `pg_default_acl` for any objects created under `supabase_admin` (Dashboard/extension DDL), run a read-only `pg_class` + `information_schema.table_privileges` check after every schema change to confirm `100%` of `public` tables have `relrowsecurity = true` and `0` `anon`/`authenticated`/`PUBLIC` grants.

## Accepted Platform Limitations (Audit Policy)

- **Supabase Auth `auth_leaked_password_protection`:** Accepted limitation on the Supabase Free plan (feature requires Supabase Pro plan or above). Do not re-flag this advisor warning as an open gap or pending fix unless the project is on a paid Supabase plan.
