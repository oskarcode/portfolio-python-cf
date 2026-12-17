// Application ownership: Application-owned ts module in test.
import { describe, expect, it } from "vitest";
import app from "../src/app";
import { OWNER_PROMPT, VISITOR_PROMPT } from "../src/agent/prompt";
import { createSkillTools, type SkillHubCaller } from "../src/skills/tools";
import { CONSULTATION_ONBOARDING_SKILL, CONSULTATION_ONBOARDING_SLUG } from "../src/skills/builtins";
import { notifyOwnerOfBooking, notifyOwnerOfHandoff, sendBookingCancellation, sendBookingConfirmation, sendWorkspaceInvitation } from "../src/platform/email";
import { bookingIcs } from "../src/calendar/ics";
import { createOwnerTools } from "../src/agent/tools";
import { createScheduleTools } from "../src/agent/scheduling";
import { cancelSlot, createSlot } from "../src/data/calendar";
import { deleteWorkspaceRecord } from "../src/data/leads";
import { listAdminWorkspaces } from "../src/data/workspaces";
import { createPortfolioModels, messageText, PORTFOLIO_MODEL, PORTFOLIO_MODEL_PROVIDER } from "../src/agent/harness";
import { renderDynamicBlog } from "../src/platform/dynamic-blog-runtime";
import { consultationProfileForWorkspace } from "../src/features/consultations/service";
import { createWebTools } from "../src/platform/web-tools";

describe("API boundaries", () => {
  it("protects admin APIs when Cloudflare Access identity is absent", async () => {
    const response = await app.request("https://portfolio.example.com/api/admin/me", {}, {} as Env);
    expect(response.status).toBe(401);
  });

  it("allows local admin development", async () => {
    const response = await app.request("http://localhost/api/admin/me", {}, {} as Env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: "local-development" });
  });

  it("accepts only the two Access-authorized admin identities", async () => {
    for (const email of ["oskar@cloudflare.com", "oskarmansanqu@icloud.com"]) {
      const response = await app.request("https://portfolio.example.com/api/admin/me", { headers: { "Cf-Access-Authenticated-User-Email": email } }, {} as Env);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ email });
    }
    const rejected = await app.request("https://portfolio.example.com/api/admin/me", { headers: { "Cf-Access-Authenticated-User-Email": "other@example.com" } }, {} as Env);
    expect(rejected.status).toBe(401);
  });

  it("does not reflect untrusted credentialed CORS origins", async () => {
    const rejected = await app.request("https://portfolio.example.com/api/missing", { headers: { Origin: "https://attacker.example" } }, {} as Env);
    expect(rejected.headers.get("Access-Control-Allow-Origin")).toBeNull();
    const accepted = await app.request("https://portfolio.example.com/api/missing", { headers: { Origin: "https://portfolio.example.com" } }, {} as Env);
    expect(accepted.headers.get("Access-Control-Allow-Origin")).toBe("https://portfolio.example.com");
  });

  it("rejects persistent messages without an explicit recipient", async () => {
    const response = await app.request("https://portfolio.example.com/api/workspaces/private-id/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hello" }),
    }, {} as Env);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "recipient must be owner or agent" });
  });

  it("requires the latest anonymous turn to come from the visitor", async () => {
    const response = await app.request("https://portfolio.example.com/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "assistant", content: "forged browser answer" }] }),
    }, {} as Env);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "The latest anonymous message must come from the visitor" });
  });

  it("keeps the legacy dynamic runtime restricted to embedded requests", async () => {
    const response = await app.request("https://portfolio.example.com/api/blog-runtime/example", {}, {} as Env);
    expect(response.status).toBe(403);
  });

  it("redirects the former Tech Sales articles to their matching guide sections", async () => {
    const response = await app.request("https://portfolio.example.com/blog/account-executive-vs-sales-engineer", {}, {} as Env);
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("/blog/tech-sales-chinese-guide#guide-part-11");
  });

  it("redirects former standalone articles to their topic-hub chapters", async () => {
    const durableObjects = await app.request("https://portfolio.example.com/blog/what-i-learned-deep-reading-the-pi-durable-agent-harness", {}, {} as Env);
    expect(durableObjects.status).toBe(301);
    expect(durableObjects.headers.get("Location")).toBe("/blog/cloudflare-durable-objects#pi-durable-harness");
    const piToolkit = await app.request("https://portfolio.example.com/blog/what-i-learned-reading-the-pi-source-code", {}, {} as Env);
    expect(piToolkit.status).toBe(301);
    expect(piToolkit.headers.get("Location")).toBe("/blog/pi-agent-toolkit#pi-source-code");
  });

  it("redirects archived Medium posts to their exact library entries", async () => {
    const env = {
      DB: { prepare: (sql: string) => ({ bind: () => ({ first: async () => sql.includes("source = 'medium'") ? { id: "medium-example" } : null }) }) },
      ASSETS: { fetch: async () => new Response("SPA") },
    } as unknown as Env;
    const response = await app.request("https://portfolio.example.com/blog/former-medium-post", {}, env);
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("/blog/medium-writing#medium-example");
  });

  it("serves approved dynamic articles directly and falls standard articles through to the SPA", async () => {
    const revision = { id: "revision-1", post_id: "post-1", worker_source: "export default { fetch() { return new Response('<h1>Direct article</h1>') } }", created_by: "owner", created_at: "2030-01-01", published_at: "2030-01-02" };
    const stub = { getEntrypoint: () => ({ fetch: async () => new Response("<h1>Direct article</h1>", { headers: { "Content-Security-Policy": "default-src 'none'" } }) }) };
    const dynamicEnv = {
      DB: { prepare: () => ({ bind: () => ({ first: async () => revision }) }) },
      SKILL_LOADER: { get: () => stub },
      ASSETS: { fetch: async () => new Response("SPA") },
    } as unknown as Env;
    const dynamic = await app.request("https://portfolio.example.com/blog/direct-article", {}, dynamicEnv);
    expect(dynamic.status).toBe(200);
    expect(await dynamic.text()).toContain("Direct article");
    expect(dynamic.headers.get("Content-Security-Policy")).toBeNull();

    const standardEnv = {
      DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) },
      ASSETS: { fetch: async () => new Response("SPA fallback") },
    } as unknown as Env;
    const standard = await app.request("https://portfolio.example.com/blog/standard-article", {}, standardEnv);
    expect(await standard.text()).toBe("SPA fallback");
    const rejected = await app.request("https://portfolio.example.com/blog/direct-article", { method: "POST" }, dynamicEnv);
    expect(rejected.status).toBe(405);
  });

  it("requires either a workspace or contact details before a consultation can be booked", async () => {
    const response = await app.request("https://portfolio.example.com/api/calendar/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slotId: "slot-1" }),
    }, {} as Env);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Contact details (name, email, topic) and a consultation time are required" });
  });

  it("returns a JSON 404 for unknown API routes", async () => {
    const response = await app.request("https://portfolio.example.com/api/missing", {}, {} as Env);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  });

  it("does not expose the removed workspace archive endpoints", async () => {
    const archive = await app.request("http://localhost/api/admin/workspaces/workspace-1/archive", { method: "POST" }, {} as Env);
    const restore = await app.request("http://localhost/api/admin/workspaces/workspace-1/restore", { method: "POST" }, {} as Env);
    expect(archive.status).toBe(404);
    expect(restore.status).toBe(404);
  });
});

describe("admin workspace catalog", () => {
  it("returns every managed and visitor workspace without truncation", async () => {
    const managed = Array.from({ length: 3 }, (_, index) => ({ id: `managed-${index}`, title: `Managed ${index}`, purpose: "Content", status: "active" as const, updated_at: `2030-01-0${index + 1}` }));
    const visitors = Array.from({ length: 7 }, (_, index) => ({ workspace_id: `visitor-${index}`, name: `Visitor ${index}`, email: `visitor${index}@example.com`, intent: "Consultation", workspace_status: "active" as const, updated_at: `2030-02-0${index + 1}` }));
    const db = {
      prepare: (sql: string) => ({ all: async () => ({ results: sql.includes("admin_workspaces") ? managed : visitors }) }),
    } as unknown as D1Database;

    const workspaces = await listAdminWorkspaces(db);
    expect(workspaces).toHaveLength(10);
    expect(workspaces.filter((workspace) => workspace.kind === "managed")).toHaveLength(3);
    expect(workspaces.filter((workspace) => workspace.kind === "visitor")).toHaveLength(7);
  });

  it("creates an invited workspace and emails its private capability URL", async () => {
    let sent: Parameters<SendEmail["send"]>[0] | undefined;
    let batchSql: string[] = [];
    const db = {
      prepare: (sql: string) => ({ bind: () => ({ sql, run: async () => ({ meta: { changes: 1 } }) }) }),
      batch: async (statements: Array<{ sql: string }>) => { batchSql = statements.map((statement) => statement.sql); return []; },
    } as unknown as D1Database;
    const env = {
      DB: db,
      SKILL_HUB: { getByName: () => ({ ensureBuiltinSkills: async () => undefined, listSkills: async () => [] }) },
      NOTIFICATION_EMAIL: { send: async (message: Parameters<SendEmail["send"]>[0]) => { sent = message; return { messageId: "test" }; } },
    } as unknown as Env;
    const response = await app.request("http://localhost/api/admin/workspaces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Architecture review", purpose: "Review an edge design", guestEmail: "guest@example.com", guestName: "Guest" }) }, env);
    expect(response.status).toBe(201);
    const body = await response.json() as { id: string; invitationEmail: string };
    expect(body.invitationEmail).toBe("sent");
    expect(sent?.to).toBe("guest@example.com");
    expect(sent?.text).toContain(`/chat/${body.id}`);
    expect(batchSql.some((sql) => sql.includes("INSERT INTO workspace_members"))).toBe(true);
    expect(batchSql.some((sql) => sql.includes("INSERT INTO workspace_capabilities"))).toBe(true);
  });

  it("lets only the admin API select a workspace's complete tool set", async () => {
    let values = ["portfolio-read", "web-search", "skill:enabled-skill"];
    const db = {
      prepare: (sql: string) => ({ bind: (...args: unknown[]) => ({ sql, args, all: async () => ({ results: values.map((capability) => ({ capability })) }) }) }),
      batch: async (statements: Array<{ sql: string; args: unknown[] }>) => { values = statements.filter((statement) => statement.sql.includes("INSERT INTO workspace_capabilities")).map((statement) => String(statement.args[1])); return []; },
    } as unknown as D1Database;
    const env = { DB: db } as unknown as Env;

    const response = await app.request("http://localhost/api/admin/workspaces/managed-1/capabilities", {}, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ portfolioRead: true, blogRead: false, consultation: false, webSearch: true, scheduling: false, skillSlugs: ["enabled-skill"] });
    const selected = { portfolioRead: true, blogRead: true, consultation: true, webSearch: false, scheduling: true, skillSlugs: [] };
    const update = await app.request("http://localhost/api/admin/workspaces/managed-1/capabilities", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(selected) }, env);
    expect(update.status).toBe(200);
    expect(await update.json()).toEqual(selected);
  });

  it("gives Oskar owner tools when asking the agent from any admin workspace", async () => {
    let ownerMode = false;
    const db = {
      prepare: (sql: string) => ({ bind: () => ({ first: async () => sql.includes("FROM leads") ? { id: "lead-1", workspace_id: "visitor-1", name: "Guest", email: "guest@example.com", company: null, intent: "Review", status: "new", workspace_status: "active", summary: null, assessment_json: null, created_at: "2030-01-01", updated_at: "2030-01-01" } : null }) }),
    } as unknown as D1Database;
    const env = {
      DB: db,
      PORTFOLIO_SESSION: { getByName: () => ({ chat: async (_message: string, _requestId: string, owner: boolean) => { ownerMode = owner; return { answer: "ok" }; } }) },
    } as unknown as Env;
    const response = await app.request("http://localhost/api/admin/workspaces/visitor-1/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "Update content", recipient: "agent" }) }, env);
    expect(response.status).toBe(200);
    expect(ownerMode).toBe(true);
  });

  it("deletes a managed workspace Durable Object and D1 records", async () => {
    let durableDeleted = false;
    let batchSql: string[] = [];
    const db = {
      prepare: (sql: string) => ({ bind: () => ({ sql, first: async () => sql.includes("admin_workspaces") ? { id: "managed-1", title: "Managed", purpose: "Test", status: "active" } : null }) }),
      batch: async (statements: Array<{ sql: string }>) => { batchSql = statements.map((statement) => statement.sql); return []; },
    } as unknown as D1Database;
    const env = {
      DB: db,
      PORTFOLIO_SESSION: { getByName: () => ({ deleteWorkspace: async () => { durableDeleted = true; } }) },
    } as unknown as Env;

    const response = await app.request("http://localhost/api/admin/workspaces/managed-1", { method: "DELETE" }, env);
    expect(response.status).toBe(204);
    expect(durableDeleted).toBe(true);
    expect(batchSql.some((sql) => sql.includes("DELETE FROM workspace_capabilities"))).toBe(true);
    expect(batchSql.some((sql) => sql.includes("DELETE FROM admin_workspaces"))).toBe(true);
  });

  it("removes visitor workspace attachments while preserving standalone booking records", async () => {
    let batchSql: string[] = [];
    const db = {
      prepare: (sql: string) => ({ bind: () => ({ sql }) }),
      batch: async (statements: Array<{ sql: string }>) => { batchSql = statements.map((statement) => statement.sql); return []; },
    } as unknown as D1Database;
    await deleteWorkspaceRecord(db, "visitor-1");
    expect(batchSql).toEqual(expect.arrayContaining([
      expect.stringContaining("UPDATE calendar_bookings SET workspace_id = NULL"),
      expect.stringContaining("DELETE FROM workspace_capabilities"),
      expect.stringContaining("DELETE FROM workspace_participants"),
      expect.stringContaining("DELETE FROM leads"),
    ]));
  });
});

describe("transactional notifications", () => {
  it("sends a bounded owner alert for a consented handoff", async () => {
    let sent: Parameters<SendEmail["send"]>[0] | undefined;
    const env: Pick<Env, "NOTIFICATION_EMAIL"> = {
      NOTIFICATION_EMAIL: { send: async (message) => { sent = message; return { messageId: "test" }; } },
    };

    await notifyOwnerOfHandoff(env, {
      name: "Visitor <script>",
      email: "visitor@example.com",
      company: "Example & Co",
      intent: "Discuss technical sales",
      workspaceId: "private-id",
      origin: "https://portfolio.example.com",
    });

    expect(sent?.subject).toBe("New persistent portfolio chat from Visitor <script>");
    expect(sent?.to).toBe("oskarmansanqu@icloud.com");
    expect(sent?.html).toContain("Visitor &lt;script&gt;");
    expect(sent?.text).toContain("/admin?workspace=private-id");
  });

  it("sends an invited guest the private workspace URL and usage guidance", async () => {
    let sent: Parameters<SendEmail["send"]>[0] | undefined;
    const env: Pick<Env, "NOTIFICATION_EMAIL"> = { NOTIFICATION_EMAIL: { send: async (message) => { sent = message; return { messageId: "test" }; } } };
    await sendWorkspaceInvitation(env, { email: "guest@example.com", name: "Guest", workspaceTitle: "Architecture review", purpose: "Review an edge design", workspaceId: "private-id", origin: "https://portfolio.example.com" });
    expect(sent?.to).toBe("guest@example.com");
    expect(sent?.text).toContain("https://portfolio.example.com/chat/private-id");
    expect(sent?.text).toContain("Message Oskar directly");
    expect(sent?.text).toContain("tools and skills Oskar has approved");
  });

  it("builds a booking alert and a downloadable reminder", async () => {
    let sent: Parameters<SendEmail["send"]>[0] | undefined;
    const env: Pick<Env, "NOTIFICATION_EMAIL"> = { NOTIFICATION_EMAIL: { send: async (message) => { sent = message; return { messageId: "test" }; } } };
    const value = { id: "booking-1", slotId: "slot-1", workspaceId: null, name: "Visitor", email: "visitor@example.com", topic: "Sales engineering", status: "confirmed" as const, startsAt: "2030-01-02T15:00:00.000Z", endsAt: "2030-01-02T15:30:00.000Z", createdAt: "2030-01-01T12:00:00.000Z" };
    const emailInput = { ...value, bookingId: value.id, origin: "https://portfolio.example.com", meetingUrl: "https://meet.google.com/test-room" };
    await notifyOwnerOfBooking(env, emailInput);
    expect(sent?.subject).toBe("New consultation booking from Visitor");
    expect(sent?.text).toContain("/admin/calendar");
    const calendar = bookingIcs(value, emailInput.meetingUrl);
    expect(calendar).toContain("TRIGGER:-PT24H");
    expect(calendar).toContain("DTSTART:20300102T150000Z");
    expect(calendar).toContain("LOCATION:https://meet.google.com/test-room");

    await sendBookingConfirmation(env, emailInput);
    expect(sent?.to).toBe("visitor@example.com");
    expect(sent?.subject).toBe("Confirmed: your consultation with Oskar Ablimit");
    expect(sent?.text).toContain("/api/calendar/bookings/booking-1/calendar.ics");
    expect(sent?.text).toContain("https://meet.google.com/test-room");
    expect(sent?.html).toContain("Join Google Meet");
    expect(sent?.html).toContain("24-hour reminder");

    await sendBookingCancellation(env, value);
    expect(sent?.to).toBe("visitor@example.com");
    expect(sent?.subject).toBe("Cancelled: your consultation with Oskar Ablimit");
    expect(sent?.text).toContain("Please remove the event from your calendar");
  });
});

describe("agent controls", () => {
  it("shares Kimi K3.1 Pro and provider-neutral text extraction across agent modes", () => {
    expect(PORTFOLIO_MODEL_PROVIDER).toBe("cloudflare");
    expect(PORTFOLIO_MODEL).toBe("moonshotai/kimi-k3.1-pro");
    const models = createPortfolioModels({ AI: {} as Ai, AI_GATEWAY_ID: "portfolio-chat" });
    expect(models.getModel(PORTFOLIO_MODEL_PROVIDER, PORTFOLIO_MODEL)?.name).toBe("Kimi K3.1 Pro");
    expect(messageText([{ type: "text", text: "ephemeral answer" }])).toBe("ephemeral answer");
  });

  it("registers bounded Chromium rendering alongside search and plain fetching", async () => {
    const browser = {
      quickAction: async () => Response.json({ success: true, result: "# Rendered page" }),
    } as unknown as BrowserRun;
    const tools = createWebTools({ AI: {} as Ai, AI_GATEWAY_ID: "portfolio-chat", BROWSER: browser });
    expect(tools.map((tool) => tool.name)).toEqual(["web_search", "web_fetch", "browser_render_page"]);
    const render = tools.at(-1)!;
    expect(render.description).toContain("cannot bypass login");
    const result = await render.execute({ url: "https://example.com/profile" }, undefined as never, undefined as never);
    expect(JSON.stringify(result)).toContain("# Rendered page");
    await expect(render.execute({ url: "http://127.0.0.1/private" }, undefined as never, undefined as never)).rejects.toThrow("IP-literal hosts");
  });

  it("keeps visitor and owner responsibilities separate", () => {
    expect(VISITOR_PROMPT).toContain("Never ask for personal information");
    expect(VISITOR_PROMPT).toContain("use browser_render_page after web_fetch is blocked");
    expect(VISITOR_PROMPT).toContain("use the same language as the visitor's latest user-authored message");
    expect(VISITOR_PROMPT).toContain("Do not assume English, Chinese, or any other default");
    expect(VISITOR_PROMPT).toContain("Simplified Chinese for Simplified Chinese and Traditional Chinese for Traditional Chinese");
    expect(VISITOR_PROMPT).toContain("Do not produce a bilingual answer unless they request one");
    expect(VISITOR_PROMPT).toContain("cannot edit content or skills");
    expect(VISITOR_PROMPT).toContain("Never execute arbitrary commands");
    expect(VISITOR_PROMPT).toContain("external Google Calendar appointment schedule is retired");
    expect(VISITOR_PROMPT).toContain("Oskar is already a participant");
    expect(VISITOR_PROMPT).toContain("Never suggest “Add Oskar”");
    expect(VISITOR_PROMPT).toContain("does not render a permanent consultation slot card");
    expect(VISITOR_PROMPT).toContain("availability, not a confirmed meeting");
    expect(OWNER_PROMPT).toContain("private portfolio content agent");
    expect(OWNER_PROMPT).toContain("Never invent credentials");
    expect(OWNER_PROMPT).toContain("cancel either open availability or a confirmed booking");
    expect(OWNER_PROMPT).toContain("require Oskar's explicit confirmation");
    expect(OWNER_PROMPT).toContain("always use admin_list_calendar first");
    expect(OWNER_PROMPT).toContain("admin_book_consultation_for_workspace");
    expect(OWNER_PROMPT).toContain("no permanent consultation card or booking button");
    expect(OWNER_PROMPT).toContain("external Google Calendar appointment schedule is retired");
    expect(OWNER_PROMPT).toContain("topic-first by default");
    expect(OWNER_PROMPT).toContain("closest coherent topic hub");
    expect(OWNER_PROMPT).toContain("Medium Writing Library");
    expect(OWNER_PROMPT).toContain("use browser_render_page when it is available");
  });

  it("defines the default persistent-workspace consultation onboarding skill", () => {
    expect(CONSULTATION_ONBOARDING_SLUG).toBe("consultation-onboarding");
    expect(CONSULTATION_ONBOARDING_SKILL.audience).toBe("both");
    expect(CONSULTATION_ONBOARDING_SKILL.markdown).toContain("USD 100 per hour");
    expect(CONSULTATION_ONBOARDING_SKILL.markdown).toContain("builtin-version: language-mirroring-v2");
    expect(CONSULTATION_ONBOARDING_SKILL.markdown).toContain("do not choose English or Chinese as a default");
    expect(CONSULTATION_ONBOARDING_SKILL.markdown).toContain("reply in your preferred language");
    expect(CONSULTATION_ONBOARDING_SKILL.markdown).toContain("Message Oskar");
    expect(CONSULTATION_ONBOARDING_SKILL.markdown).toContain("private bearer access");
  });

  it("can list delayed workspace instructions separately from calendar availability", () => {
    const tools = createScheduleTools(async () => undefined, async () => 0, async () => []).map((tool) => tool.name);
    expect(tools).toEqual(["list_schedules", "schedule", "cancel_schedule"]);
  });

  it("gives the owner agent consultation calendar management tools", () => {
    const tools = createOwnerTools({ DB: {} as D1Database, NOTIFICATION_EMAIL: {} as SendEmail, PUBLIC_URL: "https://portfolio.example.com", MEETING_URL: "https://meet.example.com/room", LEARNING_BLOG_DRAFT: {} as Service }, "workspace-1");
    expect(tools.map((tool) => tool.name)).toEqual(expect.arrayContaining([
      "admin_list_calendar",
      "admin_create_calendar_slot",
      "admin_book_consultation_for_workspace",
      "admin_reschedule_calendar_slot",
      "admin_cancel_calendar_slot",
      "admin_save_dynamic_blog",
      "read_learning_blog_draft",
      "admin_list_dynamic_blog_revisions",
      "admin_publish_dynamic_blog",
    ]));
    const bookingTool = tools.find((tool) => tool.name === "admin_book_consultation_for_workspace");
    expect(bookingTool?.parameters.properties).toHaveProperty("slotId");
    expect(bookingTool?.parameters.properties).not.toHaveProperty("workspaceId");
  });

  it("loads the owner-assisted booking identity from the persistent workspace", async () => {
    const db = {
      prepare: (sql: string) => ({ bind: () => ({ first: async () => {
        if (sql.includes("FROM admin_workspaces")) return { id: "workspace-1", title: "Interview", purpose: "Cloudflare AE interview preparation", status: "active" };
        if (sql.includes("FROM leads")) return null;
        if (sql.includes("FROM workspace_members")) return { display_name: "Jingtu", email: "verified@example.com", invitation_status: "sent", joined_at: "2030-01-01" };
        return null;
      } }) }),
    } as unknown as D1Database;
    await expect(consultationProfileForWorkspace(db, "workspace-1")).resolves.toEqual({ name: "Jingtu", email: "verified@example.com", topic: "Cloudflare AE interview preparation" });
  });

  it("loads a published blog through a versioned Dynamic Worker and upgrades external links", async () => {
    let workerId = "";
    let loadedCode: WorkerLoaderWorkerCode | undefined;
    const stub = { getEntrypoint: () => ({ fetch: async () => new Response("<!doctype html><html><head></head><body><a href=\"https://example.com/docs\">Docs</a></body></html>") }) };
    const loader = {
      get: (id: string, callback: () => WorkerLoaderWorkerCode) => { workerId = id; loadedCode = callback(); return stub; },
      load: () => stub,
    } as unknown as WorkerLoader;
    const value = { id: "revision-1", postId: "post-1", workerSource: "export default { fetch() { return new Response('ok') } }", createdBy: "owner", createdAt: "2030-01-01", publishedAt: "2030-01-01" };
    const response = await renderDynamicBlog(loader, value, new Request("https://portfolio.example.com/blog/post"), "direct-public");
    expect(workerId).toBe("blog:post-1:revision-1");
    expect(loadedCode?.globalOutbound).toBeNull();
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
    expect(response.headers.get("Cache-Control")).toContain("public");
    const embedded = await renderDynamicBlog(loader, value, new Request("https://portfolio.example.com/api/blog-runtime/post"), "embedded-public");
    expect(embedded.headers.get("Content-Security-Policy")).toContain("connect-src 'none'");
  });

  it("rejects invalid agent-created availability before accessing D1", async () => {
    await expect(createSlot({} as D1Database, "not-a-date", "also-not-a-date")).rejects.toThrow("Choose a future start");
  });

  it("atomically cancels a confirmed booking and its calendar slot", async () => {
    const statements: string[] = [];
    const confirmed = { id: "booking-1", slot_id: "slot-1", workspace_id: "workspace-1", name: "Visitor", email: "visitor@example.com", topic: "Review", status: "confirmed", starts_at: "2030-01-02T15:00:00.000Z", ends_at: "2030-01-02T15:30:00.000Z", created_at: "2030-01-01T12:00:00.000Z" };
    const db = {
      prepare: (sql: string) => ({ bind: () => ({ sql, first: async () => confirmed }) }),
      batch: async (items: Array<{ sql: string }>) => { statements.push(...items.map((item) => item.sql)); return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }]; },
    } as unknown as D1Database;
    const cancellation = await cancelSlot(db, "slot-1");
    expect(cancellation?.booking?.status).toBe("cancelled");
    expect(statements).toEqual(expect.arrayContaining([expect.stringContaining("UPDATE calendar_bookings"), expect.stringContaining("UPDATE calendar_slots")]));
  });

  it("allows visitor agents to use approved skills without authoring them", () => {
    const hub = {} as SkillHubCaller;
    const visitorTools = createSkillTools(hub, "visitor", false).map((tool) => tool.name);
    const ownerTools = createSkillTools(hub, "content", true).map((tool) => tool.name);
    expect(visitorTools).toContain("activate_skill");
    expect(visitorTools).toContain("run_skill_command");
    expect(visitorTools).not.toContain("save_skill");
    expect(visitorTools).not.toContain("write_skill_file");
    expect(ownerTools).toContain("content_activate_skill");
    expect(ownerTools).toContain("content_run_skill_command");
    expect(ownerTools).toContain("save_skill");
    expect(ownerTools).toContain("write_skill_file");
  });

  it("serves /robots.txt, /sitemap.xml, /llms.txt, and Markdown blog negotiation for AI agents", async () => {
    const sections = [
      {
        id: "sec-home",
        type: "hero",
        title: "Oskar Ablimit — Senior Customer Engineer",
        slug: "home",
        summary: "Cloudflare & AI systems",
        content_json: JSON.stringify({ headline: "Building durable agents on Cloudflare" }),
        sort_order: 1,
        status: "published",
        updated_at: "2026-12-10T00:00:00.000Z",
      },
    ];
    const posts = [
      {
        id: "post-1",
        slug: "cloudflare-durable-objects",
        title: "Cloudflare Durable Objects",
        excerpt: "Deep dive on DO + Pi Durable",
        content_markdown: "## Architecture\nDurable Objects keep state close to compute.",
        cover_image_url: null,
        tags_json: JSON.stringify(["cloudflare", "agents"]),
        status: "published",
        source: "native",
        source_url: null,
        published_at: "2026-12-11T00:00:00.000Z",
        updated_at: "2026-12-12T00:00:00.000Z",
        render_mode: "article",
      },
    ];
    const db = {
      prepare: (sql: string) => ({
        all: async () => ({ results: sql.includes("site_sections") ? sections : posts }),
        bind: () => ({
          first: async () => (sql.includes("blog_posts") ? posts[0] : null),
        }),
      }),
    } as unknown as D1Database;
    const env = { DB: db, PUBLIC_URL: "https://oskarcode.com" } as unknown as Env;

    const robots = await app.request("https://oskarcode.com/robots.txt", {}, env);
    expect(robots.status).toBe(200);
    const robotsText = await robots.text();
    expect(robotsText).toContain("Sitemap: https://oskarcode.com/sitemap.xml");
    expect(robotsText).toContain("Disallow: /api/mcp-admin");

    const sitemap = await app.request("https://oskarcode.com/sitemap.xml", {}, env);
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers.get("Content-Type")).toContain("application/xml");
    const sitemapXml = await sitemap.text();
    expect(sitemapXml).toContain("<loc>https://oskarcode.com/</loc>");
    expect(sitemapXml).toContain("<loc>https://oskarcode.com/llms.txt</loc>");
    expect(sitemapXml).toContain("<loc>https://oskarcode.com/blog/cloudflare-durable-objects</loc>");
    expect(sitemapXml).toContain("<lastmod>2026-12-12T00:00:00.000Z</lastmod>");

    const llms = await app.request("https://oskarcode.com/llms.txt", {}, env);
    expect(llms.status).toBe(200);
    expect(llms.headers.get("Content-Type")).toContain("text/markdown");
    const llmsText = await llms.text();
    expect(llmsText).toContain("https://oskarcode.com/.well-known/search?q={query}");
    expect(llmsText).toContain("Oskar Ablimit — Senior Customer Engineer");
    expect(llmsText).toContain("https://oskarcode.com/blog/cloudflare-durable-objects");
    expect(llmsText).toContain("Key sections: Architecture");

    const mdArticle = await app.request(
      "https://oskarcode.com/blog/cloudflare-durable-objects",
      { headers: { Accept: "text/markdown, text/html;q=0.9" } },
      env,
    );
    expect(mdArticle.status).toBe(200);
    expect(mdArticle.headers.get("Content-Type")).toContain("text/markdown");
    const mdText = await mdArticle.text();
    expect(mdText).toContain("Durable Objects keep state close to compute.");
  });

  it("fails closed on /api/mcp-admin and serves CMS tools for Bearer and Cloudflare Access Service Token", async () => {
    const db = {
      prepare: (sql: string) => ({
        all: async () => ({
          results: sql.includes("site_sections")
            ? [
                {
                  id: "sec-home",
                  type: "hero",
                  title: "Home",
                  slug: "home",
                  summary: "Intro",
                  content_json: "{}",
                  sort_order: 1,
                  status: "published",
                  updated_at: "2026-12-10T00:00:00.000Z",
                },
              ]
            : [],
        }),
      }),
    } as unknown as D1Database;

    const mcpPayload = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    });
    const mcpHeaders = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };

    // Unconfigured secret fails closed with 503.
    const unconfigured = await app.request(
      "https://oskarcode.com/api/mcp-admin",
      { method: "POST", headers: mcpHeaders, body: mcpPayload },
      { DB: db } as unknown as Env,
    );
    expect(unconfigured.status).toBe(503);

    // Wrong credentials fail closed with 401.
    const env = {
      DB: db,
      PUBLIC_URL: "https://oskarcode.com",
      PORTFOLIO_ADMIN_MCP_TOKEN: "top-secret-token",
      PORTFOLIO_MCP_ACCESS_CLIENT_ID: "cf-id.access",
      PORTFOLIO_MCP_ACCESS_CLIENT_SECRET: "cf-secret",
    } as unknown as Env;
    const unauthorized = await app.request(
      "https://oskarcode.com/api/mcp-admin",
      { method: "POST", headers: { ...mcpHeaders, Authorization: "Bearer wrong" }, body: mcpPayload },
      env,
    );
    expect(unauthorized.status).toBe(401);

    // Bearer token succeeds and exposes full CMS tool catalog.
    const bearerRes = await app.request(
      "https://oskarcode.com/api/mcp-admin",
      {
        method: "POST",
        headers: { ...mcpHeaders, Authorization: "Bearer top-secret-token" },
        body: mcpPayload,
      },
      env,
    );
    expect(bearerRes.status).toBe(200);
    const bearerText = await bearerRes.text();
    expect(bearerText).toContain("admin_list_content");
    expect(bearerText).toContain("admin_save_section");
    expect(bearerText).toContain("admin_save_blog_post");
    expect(bearerText).toContain("admin_save_dynamic_blog");
    expect(bearerText).toContain("admin_publish_dynamic_blog");
    expect(bearerText).toContain("admin_get_dynamic_blog_source");

    // Cloudflare Access Service Token headers (Cloudflare One MCP Portal) also succeed and run a tool call.
    const callRes = await app.request(
      "https://oskarcode.com/api/mcp-admin",
      {
        method: "POST",
        headers: {
          ...mcpHeaders,
          "CF-Access-Client-Id": "cf-id.access",
          "CF-Access-Client-Secret": "cf-secret",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "admin_list_content", arguments: {} },
        }),
      },
      env,
    );
    expect(callRes.status).toBe(200);
    const callText = await callRes.text();
    expect(callText).toContain("sec-home");
    expect(callText).toContain("https://oskarcode.com");
  });
});
