# Portfolio architecture

## Dependency direction

```text
React client -> shared contracts -> HTTP
Hono routes -> feature services -> data/platform adapters
Agent tools -> feature services -> data/platform adapters
PortfolioSession -> Pi Harness + agent policy + transcript projection
```

`src/app.ts` is the composition root. It installs cross-cutting middleware, preserves the visible admin authentication boundary, and registers feature route modules. Route modules parse HTTP input and map results. Application workflows shared by HTTP and model tools live under `src/features/`.

## Runtime owners

| Concern | Owner |
|---|---|
| Agent loop, tool execution, tasks | Pi Durable |
| Persistent transcript and alarms | `PortfolioSession` Durable Object SQLite |
| Anonymous transcript | Browser plus request-scoped Pi `MemoryStorage` |
| Workspace catalog, capabilities, identity, calendar, presence | D1 |
| Skill files and Git history | `SkillHub` Durable Object and Cloudflare Computer |
| Latest learning blog-content handoff | Learning Worker's `LearningSkills` Computer file; portfolio owner reads it through a named Worker service binding |
| Dynamic blog revisions | D1; Worker Loader executes immutable source |
| HTTP security and projection | Hono route modules |

## Security boundaries

- Cloudflare Access protects both production admin hostnames.
- `src/http/auth.ts` permits only the two authorized owner identities and local development.
- Credentialed CORS is same-origin only.
- Workspace URLs are opaque bearer capabilities.
- Guest tools are constructed deterministically from D1 capabilities.
- Owner tools are never included in visitor agent policy.
- Direct visitor/owner messages bypass the model.
- Dynamic blog Workers receive no application bindings or outbound Worker subrequests.
- Published dynamic blog HTML is approved owner content served directly from `/blog/:slug` on the portfolio origin. It is not browser-sandboxed; admin draft previews remain sandboxed iframes.

## Stable contracts

- `src/shared/` contains browser/server serializable contracts.
- D1 migration files are immutable and additive.
- Durable Object class and binding names must not change without a migration plan.
- Existing route paths, response fields, tool names, and Pi entry kinds are compatibility boundaries.

## Feature layers

- `features/consultations`: booking/cancellation and transactional notifications shared by HTTP and tools.
- `features/workspaces`: workspace loading and pure participant/presence projection.
- `features/dynamic-blogs`: draft revision and publication orchestration.
- `features/content`: content catalog operations.
- `agent/workspace-agent-policy.ts`: pure construction of instructions and allowed tools.
- `agent/transcript-projector.ts`: conversion from durable Pi entries to public workspace messages.

## Change policy

Prefer one cohesive extraction at a time. Keep state with its current owner, add characterization tests before changing durable behavior, and deploy after each independently reversible phase. Do not add an event bus, generic repository framework, or a second agent loop.
