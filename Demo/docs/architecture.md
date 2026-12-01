# Portfolio architecture

## Dependency direction

```text
React client -> shared contracts -> HTTP
Hono routes -> feature services -> data/platform adapters
PortfolioService RPC -> feature services -> data/platform adapters
Agent Orchestrator Portfolio Kind -> PortfolioService RPC

Legacy experimental chat routes still reach PortfolioSession until their separately reviewed cleanup.
```

`src/app.ts` remains the public-site HTTP composition root. It installs cross-cutting middleware, preserves the visible admin authentication boundary, and registers feature route modules. `src/service/portfolio-service.ts` is the internal named Worker entrypoint used by Agent Orchestrator. Route and RPC entrances validate input once and delegate shared workflows to `src/features/` and `src/data/`.

## Runtime owners

| Concern                                                                  | Owner                                                                                                             |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Persistent portfolio assistant, tools, tasks, schedules, and transcripts | Agent Orchestrator Session and Pi Durable                                                                         |
| Short-lived invitation, token hash, bounded anonymous transcript, and invitation email | Portfolio D1 and fixed transactional email                                                      |
| Portfolio Kind, Access membership, and administrator identity            | Agent Orchestrator WorkspaceCatalog                                                                               |
| Portfolio skills                                                         | Agent Orchestrator `SkillHub("kind:portfolio")` and Shared SkillHub                                               |
| Public portfolio content, consultation calendar, and bookings            | D1                                                                                                                |
| Transactional booking email and ICS downloads                            | Portfolio Worker                                                                                                  |
| Legacy experimental chat state                                           | `PortfolioSession` and the old SkillHub until cleanup                                                             |
| Latest learning blog-content handoff                                     | Learning Worker's `LearningSkills` Computer file; portfolio owner reads it through a named Worker service binding |
| Dynamic blog revisions                                                   | D1; Worker Loader executes immutable source                                                                       |
| HTTP security and projection                                             | Hono route modules                                                                                                |

## Security boundaries

- Cloudflare Access protects both production admin hostnames.
- `src/http/auth.ts` permits only the two authorized owner identities and local development.
- Credentialed CORS is same-origin only.
- Agent Orchestrator Portfolio Workspaces require verified Access identity and explicit membership.
- Anonymous continuation requires an unexpired invitation and exact equality between the invited email and the identity verified by the dedicated Portfolio Access application.
- Invitation claim/completion is replay-safe: Agent Orchestrator provisions the assigned Workspace and imports the bounded transcript idempotently before the Portfolio Worker clears the transcript.
- Booking identity is supplied by Agent Orchestrator from the verified requester, never by model arguments.
- Calendar administration executes only for a fresh verified platform-admin requester, even in a shared visitor conversation.
- The named `PortfolioService` entrypoint is reached through a Cloudflare service binding; it is not a public HTTP administration API.
- Legacy experimental Workspace URLs remain opaque bearer capabilities only until cleanup.
- Dynamic blog Workers receive no application bindings or outbound Worker subrequests.
- Published dynamic blog HTML is approved owner content served directly from `/blog/:slug` on the portfolio origin. It is not browser-sandboxed; admin draft previews remain sandboxed iframes.

## Stable contracts

- `src/shared/` contains browser/server serializable contracts.
- D1 migration files are immutable and additive.
- Durable Object class and binding names must not change without a migration plan.
- Existing public-site routes and D1 records remain compatibility boundaries.
- The experimental agent routes and Durable Objects are not production contracts and may be removed after Agent Orchestrator acceptance.

## Feature layers

- `features/consultations`: booking/cancellation and transactional notifications shared by HTTP and tools.
- `features/workspaces`: workspace loading and pure participant/presence projection.
- `features/dynamic-blogs`: draft revision and publication orchestration.
- `features/content`: content catalog operations.
- `agent/workspace-agent-policy.ts`: pure construction of instructions and allowed tools.
- `agent/transcript-projector.ts`: conversion from durable Pi entries to public workspace messages.

## Change policy

Prefer one cohesive extraction at a time. Keep state with its current owner, add characterization tests before changing durable behavior, and deploy after each independently reversible phase. Do not add an event bus, generic repository framework, or a second agent loop.
