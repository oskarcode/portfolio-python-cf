# Cloudflare Portfolio Workspace

A Cloudflare-native professional portfolio and domain service. The public Worker owns the website, published content, consultation calendar, transactional email, and calendar downloads. Persistent portfolio assistance now composes as a Portfolio Kind inside the separate Agent Orchestrator through a named Worker service binding; the original chat runtime remains experimental until cleanup.

## What It Does

- Publishes a structured technical portfolio and ten-article local blog.
- Answers anonymous portfolio questions without storing the browser conversation.
- Converts a chat into a persistent visitor/Oskar/agent workspace only after explicit consent, an emailed invitation, and exact-email Cloudflare Access verification.
- Preserves only a bounded visitor-visible transcript for handoff; Agent Orchestrator creates the Workspace before consultation booking and derives later booking identity from verified membership.
- Gives the admin one chat interface for managed workspaces and visitor collaborations.
- Lets Oskar create a workspace, invite a guest by email, and share a private capability URL with clear joining instructions.
- Lists guest-safe tools and skills per workspace; only the Access-protected admin can change them, while invited guests can use approved capabilities without seeing management controls.
- Attaches a built-in tech-sales consultation onboarding skill to every persistent workspace and triggers a concise bilingual greeting when a guest first joins.
- Tracks invitation delivery, first join, and approximate owner/guest online presence through workspace heartbeats.
- Stores reusable skill files in a durable Cloudflare Computer workspace and runs approved Worker Shell commands.
- Lets the private content agent update portfolio sections and blog posts with revision history.
- Lets the owner agent generate complete per-post HTML/CSS/JavaScript frontends, preview them in a browser sandbox, and publish immutable revisions through isolated Dynamic Workers.

## How It Works

```text
Public browser -> React/Hono portfolio Worker -> D1 content and calendar
Agent Orchestrator Portfolio Kind -> PortfolioService RPC -> D1/email
Agent Orchestrator Session -> persistent chat, skills, schedules, recovery
```

`PortfolioService` is an internal named Worker entrypoint. It exposes bounded published-content search, open consultation times, idempotent booking with transactional email, calendar administration, and exact-email invitation claim/completion. Agent Orchestrator derives booking identity and administrator authority from verified Access membership before calling it. Legacy persistent demo chat routes remain available only until the new path is accepted and cleaned up.

## Technology Stack

| Technology                          | Role                                                                                                                         |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare Workers + Hono           | HTTP API, validation, routing, and error mapping                                                                             |
| React + Vite + Static Assets        | Website, blog, visitor chat, admin workspace, and Skill Hub                                                                  |
| Kimi K3.1 Pro + AI Gateway          | Moonshot AI inference through Cloudflare AI Gateway, web search, and plain page fetching                                     |
| Browser Run                         | Chromium-rendered Markdown for authorized agents when public pages require JavaScript                                        |
| Pi harness                          | Ephemeral anonymous turns plus durable workspace transcripts, tool execution, tasks, and recovery                            |
| Durable Objects SQLite              | One persistent `PortfolioSession` per workspace and one global `SkillHub`                                                    |
| D1                                  | Portfolio content, posts, revisions, leads, invited workspace members, workspace catalog records, and capability attachments |
| Cloudflare Computer + Worker Loader | Git-versioned skill execution and versioned Dynamic Worker blog frontends                                                    |
| Durable Object alarms               | One-time scheduled workspace instructions                                                                                    |
| Cloudflare Access                   | Production authentication boundary for `/admin*` and `/api/admin/*`                                                          |
| Cloudflare Email Service            | Transactional owner alerts, visitor booking confirmations, and cancellation notices                                          |
| D1 calendar + Google Meet           | Admin-managed availability, collision-safe booking and cancellation, fixed meeting room, and downloadable `.ics` reminders   |
| R2                                  | Bound media bucket reserved for portfolio uploads                                                                            |

## Project Structure

| Path                  | Purpose                                                                         |
| --------------------- | ------------------------------------------------------------------------------- |
| `src/app.ts`          | Public-site Hono routes and admin authorization middleware                      |
| `src/service/`        | Named `PortfolioService` RPC contract, validation, and bounded search           |
| `src/agent/`          | Legacy experimental agent runtime pending cleanup after Orchestrator acceptance |
| `src/data/`           | D1 repositories for content, posts, leads, and workspaces                       |
| `src/skills/`         | Cloudflare Computer Skill Hub, skill contracts, and agent tools                 |
| `src/client/`         | React views, components, typed API client, and styling                          |
| `src/shared/types.ts` | Browser/Worker TypeScript contracts                                             |
| `migrations/`         | Immutable D1 schema and content migrations                                      |
| `test/app.test.ts`    | API-boundary and deterministic permission tests                                 |
| `wrangler.jsonc`      | Worker bindings, Durable Object migrations, assets, and runtime variables       |

Generated or downloaded directories such as `node_modules/`, `dist/`, and `.wrangler/` are reproducible and are not application source.

## APIs and Interfaces

### Public routes

| Method | Path                                      | Purpose                                                                                               |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/health`                             | Verify D1 and report configured services                                                              |
| `GET`  | `/api/content`, `/api/content/:slug`      | Read published portfolio content                                                                      |
| `GET`  | `/api/blog`, `/api/blog/:slug`            | Read published local article metadata                                                                 |
| `GET`  | `/blog/:slug`                             | Serve a published dynamic article as its full page, or fall through to the SPA for a standard article |
| `GET`  | `/api/blog-runtime/:slug`                 | Legacy embedded runtime for published dynamic articles                                                |
| `POST` | `/api/chat`                               | Stateless anonymous portfolio answer                                                                  |
| `POST` | `/api/handoff`                            | Store a bounded transcript and email a short-lived Agent Orchestrator invitation                       |
| `GET`  | `/api/calendar/slots`                     | List open consultation times                                                                          |
| `POST` | `/api/calendar/bookings`                  | Reserve a time using verified details from an active persistent workspace                             |
| `GET`  | `/api/calendar/bookings/:id/calendar.ics` | Download the confirmed event with its 24-hour reminder                                                |
| `GET`  | `/api/workspaces/:id`                     | Load an active capability URL workspace                                                               |
| `POST` | `/api/workspaces/:id/messages`            | Explicitly message Oskar or ask the workspace agent                                                   |

### Access-protected admin routes

`/api/admin/*` covers workspace management, tool/skill attachments, content mutations, Skill Hub CRUD, Computer file inspection, and command testing. The browser calls these routes through `src/client/api.ts`; route contracts live in `src/app.ts`.

To turn a learning lesson into a portfolio blog, run `/technical-blog-content` in the learning assistant. It replaces the single persistent `/workspace/blog-drafts/current.md` file. In the **private owner content chat**, ask: `Read my current learning blog draft, create a portfolio blog draft and show the preview. Do not publish yet.` The owner-only `read_learning_blog_draft` tool uses a named service binding to the learning Worker; no pasted Markdown, shared Computer directory or new public endpoint is needed. The current file is overwritten by the next learning draft, but a portfolio draft already imported remains separate. Confirm the protected preview before publishing.

## Run It Locally

Prerequisites:

- Node.js 22.18+ or 24.11+ recommended by current build dependencies
- npm
- A Cloudflare account authenticated through Wrangler
- Existing or replacement Workers AI, D1, R2, and AI Gateway resources

```bash
npm install
npm run db:migrate:local
npm run dev
```

Local admin APIs intentionally allow `localhost`; production requires Cloudflare Access. Workers AI remains a remote binding during local development and may incur usage.

Validation:

```bash
npm test
npm run check
npm audit --omit=dev
```

## Deploy Your Own Copy

1. Replace account-specific values in `wrangler.jsonc`:
   - `account_id`
   - D1 `database_id` and `database_name`
   - R2 `bucket_name`
   - `AI_GATEWAY_ID`
   - `PUBLIC_URL`
2. Preserve the Durable Object migration history. Add a new migration tag instead of editing old tags.
3. Create the D1 database, R2 bucket, AI Gateway, and Cloudflare Access application.
4. Apply and deploy:

```bash
npm run db:migrate:remote
npm run deploy
```

5. Verify `/api/health`, public pages, an anonymous chat, a consented handoff, Access login, workspace tools, and Skill Hub command execution.

## Security Notes

- Cloudflare Access must protect both `/admin*` and `/api/admin/*`; hiding admin links is not authorization.
- Anonymous chat uses a fresh Pi `MemoryStorage` per request; the harness is closed after the answer, while bounded conversation content still reaches Workers AI through AI Gateway.
- New persistent handoffs never use `/chat/:workspaceId` as authority. They require the emailed token, the matching verified Access email, Catalog membership, and a Portfolio Kind Workspace; the legacy capability route remains pending cleanup.
- Persistent storage begins only after explicit consent and contact validation.
- Consultation booking requires an active persistent workspace; the booking route reads name, email, and topic from D1 rather than accepting browser-supplied identity fields.
- Transactional email is invoked only by fixed handoff and booking behavior; agents do not receive a generic email tool.
- AI-authored dynamic blog Workers receive no application bindings or outbound Worker network access and run under CPU/subrequest limits. Published dynamic HTML is served directly from `/blog/:slug` on the portfolio origin without an iframe or browser CSP; treat approved dynamic source as trusted demo content. Admin draft previews remain sandboxed.
- Visitor-to-owner messages bypass model inference.
- Workspace skill allowlists are checked by server-side tool implementations, not only by the UI.
- Cloudflare Computer and Worker Loader are preview technologies. Commands execute in an isolated Worker Shell with a bounded command set and timeout.
- The R2 binding exists, but uploads are not implemented.
- One-time schedules are implemented; recurring schedules and a schedule-management screen are not present.
- No application license is currently included.

## Customize It

| Goal                                    | Start here                                          | Also verify                                                       |
| --------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------- |
| Change portfolio copy or section layout | `src/client/views/Website.tsx`, D1 `site_sections`  | `src/data/content.ts`, content-agent tools                        |
| Change chat behavior                    | `src/agent/prompt.ts`                               | `src/agent/session.ts`, `src/client/views/Chat.tsx`               |
| Change consultation booking             | `src/client/views/Chat.tsx`, `src/data/calendar.ts` | `src/app.ts`, `src/notifications/email.ts`, `src/calendar/ics.ts` |
| Add an agent tool                       | `src/agent/tools.ts`                                | registration and permission selection in `src/agent/session.ts`   |
| Add a workspace integration             | `src/data/workspaces.ts`                            | capability UI, D1 migration, session tool selection               |
| Change skill execution                  | `src/skills/hub.ts`                                 | `src/skills/tools.ts`, Worker Loader binding                      |
| Change admin workspace UX               | `src/client/views/Admin.tsx`                        | corresponding calls in `src/client/api.ts`                        |
| Change persistence schema               | add a new file in `migrations/`                     | local and remote migration status                                 |
| Add recurring scheduling                | `src/agent/scheduling.ts`                           | alarm reconciliation in `PortfolioSession`                        |

## Troubleshooting

| Symptom                                           | Check                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Admin redirects or returns 401                    | Cloudflare Access application and policy for both admin path patterns                 |
| Workspace agent answers without a guest-safe tool | Check the workspace’s **Tools & skills** selections and `workspace_capabilities` rows |
| Skill is unavailable                              | Skill enabled state, audience, and workspace attachment                               |
| Computer command fails                            | `SKILL_LOADER`, `experimental` compatibility flag, command availability, and stderr   |
| Schedule never runs                               | Durable Object alarm state and `PortfolioSession.alarm()` logs                        |
| Booking form does not appear                      | Booking-intent matching and `handoffPurpose` in `src/client/views/Chat.tsx`           |
| Booking is rejected                               | Confirm the workspace exists, is active, and the selected D1 slot remains open        |
| Confirmation email is missing                     | `NOTIFICATION_EMAIL`, Email Sending DNS, and structured `booking_*_failed` logs       |
| Content missing                                   | Migration status and published rows returned by `/api/content` or `/api/blog`         |
| Type errors after binding changes                 | Run `npm run types`, then `npm run check`                                             |
| Deployment rejects a Durable Object change        | Add a new immutable migration tag; never rewrite an applied tag                       |

## Official References

- [Cloudflare Workers](https://developers.cloudflare.com/workers/)
- [Cloudflare Agents](https://developers.cloudflare.com/agents/)
- [Workers AI](https://developers.cloudflare.com/workers-ai/)
- [AI Gateway](https://developers.cloudflare.com/ai-gateway/)
- [D1](https://developers.cloudflare.com/d1/)
- [Durable Objects](https://developers.cloudflare.com/durable-objects/)
- [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/applications/configure-apps/self-hosted-apps/)
- [Hono](https://hono.dev/)
- [Vite](https://vite.dev/)

## License

No license file is currently included. Add one before distributing or accepting external contributions.
