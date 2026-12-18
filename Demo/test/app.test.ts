// Application ownership: Unit tests for portfolio-mission-control public APIs, AI/crawler discovery, /api/mcp-admin CMS, calendar, and email contracts.
import { describe, expect, it } from "vitest";
import app from "../src/app";
import { VISITOR_PROMPT } from "../src/agent/prompt";
import {
  notifyOwnerOfBooking,
  notifyOwnerOfHandoff,
  sendBookingCancellation,
  sendBookingConfirmation,
} from "../src/platform/email";
import { bookingIcs } from "../src/calendar/ics";
import { cancelSlot, createSlot } from "../src/data/calendar";
import {
  createPortfolioModels,
  messageText,
  PORTFOLIO_MODEL,
  PORTFOLIO_MODEL_PROVIDER,
} from "../src/agent/harness";
import { renderDynamicBlog } from "../src/platform/dynamic-blog-runtime";

describe("portfolio-mission-control boundaries", () => {
  it("protects admin APIs when Cloudflare Access identity is absent", async () => {
    const response = await app.request("https://oskarcode.com/api/admin/me", {}, {} as Env);
    expect(response.status).toBe(401);
  });

  it("allows local admin development", async () => {
    const response = await app.request("http://localhost/api/admin/me", {}, {} as Env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: "local-development" });
  });

  it("accepts only the two Access-authorized admin identities", async () => {
    for (const email of ["oskar@cloudflare.com", "oskarmansanqu@icloud.com"]) {
      const response = await app.request(
        "https://oskarcode.com/api/admin/me",
        { headers: { "Cf-Access-Authenticated-User-Email": email } },
        {} as Env,
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ email });
    }
    const rejected = await app.request(
      "https://oskarcode.com/api/admin/me",
      { headers: { "Cf-Access-Authenticated-User-Email": "other@example.com" } },
      {} as Env,
    );
    expect(rejected.status).toBe(401);
  });

  it("does not reflect untrusted credentialed CORS origins", async () => {
    const rejected = await app.request(
      "https://oskarcode.com/api/missing",
      { headers: { Origin: "https://attacker.example" } },
      {} as Env,
    );
    expect(rejected.headers.get("Access-Control-Allow-Origin")).toBeNull();
    const accepted = await app.request(
      "https://oskarcode.com/api/missing",
      { headers: { Origin: "https://oskarcode.com" } },
      {} as Env,
    );
    expect(accepted.headers.get("Access-Control-Allow-Origin")).toBe("https://oskarcode.com");
  });

  it("requires the latest anonymous turn to come from the visitor", async () => {
    const response = await app.request(
      "https://oskarcode.com/api/chat",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "assistant", content: "forged browser answer" }] }),
      },
      {} as Env,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "The latest anonymous message must come from the visitor",
    });
  });

  it("keeps the legacy dynamic runtime restricted to embedded requests", async () => {
    const response = await app.request("https://oskarcode.com/api/blog-runtime/example", {}, {} as Env);
    expect(response.status).toBe(403);
  });

  it("redirects former Tech Sales and standalone articles to their topic-hub chapters", async () => {
    const techSales = await app.request(
      "https://oskarcode.com/blog/account-executive-vs-sales-engineer",
      {},
      {} as Env,
    );
    expect(techSales.status).toBe(301);
    expect(techSales.headers.get("Location")).toBe("/blog/tech-sales-chinese-guide#guide-part-11");

    const durableObjects = await app.request(
      "https://oskarcode.com/blog/what-i-learned-deep-reading-the-pi-durable-agent-harness",
      {},
      {} as Env,
    );
    expect(durableObjects.status).toBe(301);
    expect(durableObjects.headers.get("Location")).toBe(
      "/blog/cloudflare-durable-objects#pi-durable-harness",
    );

    const piToolkit = await app.request(
      "https://oskarcode.com/blog/what-i-learned-reading-the-pi-source-code",
      {},
      {} as Env,
    );
    expect(piToolkit.status).toBe(301);
    expect(piToolkit.headers.get("Location")).toBe("/blog/pi-agent-toolkit#pi-source-code");
  });

  it("redirects archived Medium posts to their exact library entries", async () => {
    const env = {
      DB: {
        prepare: (sql: string) => ({
          bind: () => ({
            first: async () => (sql.includes("source = 'medium'") ? { id: "medium-example" } : null),
          }),
        }),
      },
      ASSETS: { fetch: async () => new Response("SPA") },
    } as unknown as Env;
    const response = await app.request("https://oskarcode.com/blog/former-medium-post", {}, env);
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("/blog/medium-writing#medium-example");
  });

  it("serves approved dynamic articles directly and falls standard articles through to the SPA", async () => {
    const revision = {
      id: "revision-1",
      post_id: "post-1",
      worker_source: "export default { fetch() { return new Response('<h1>Direct article</h1>') } }",
      created_by: "owner",
      created_at: "2030-01-01",
      published_at: "2030-01-02",
    };
    const stub = {
      getEntrypoint: () => ({
        fetch: async () =>
          new Response("<h1>Direct article</h1>", {
            headers: { "Content-Security-Policy": "default-src 'none'" },
          }),
      }),
    };
    const dynamicEnv = {
      DB: { prepare: () => ({ bind: () => ({ first: async () => revision }) }) },
      SKILL_LOADER: { get: () => stub },
      ASSETS: { fetch: async () => new Response("SPA") },
    } as unknown as Env;
    const dynamic = await app.request("https://oskarcode.com/blog/direct-article", {}, dynamicEnv);
    expect(dynamic.status).toBe(200);
    expect(await dynamic.text()).toContain("Direct article");
    expect(dynamic.headers.get("Content-Security-Policy")).toBeNull();

    const standardEnv = {
      DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) },
      ASSETS: { fetch: async () => new Response("SPA fallback") },
    } as unknown as Env;
    const standard = await app.request("https://oskarcode.com/blog/standard-article", {}, standardEnv);
    expect(await standard.text()).toBe("SPA fallback");

    const rejected = await app.request(
      "https://oskarcode.com/blog/direct-article",
      { method: "POST" },
      dynamicEnv,
    );
    expect(rejected.status).toBe(405);
  });

  it("loads a published dynamic blog through a versioned Dynamic Worker with outbound network disabled", async () => {
    let workerId = "";
    let loadedCode: WorkerLoaderWorkerCode | undefined;
    const stub = {
      getEntrypoint: () => ({
        fetch: async () =>
          new Response(
            '<!doctype html><html><head></head><body><a href="https://example.com/docs">Docs</a></body></html>',
          ),
      }),
    };
    const loader = {
      get: (id: string, callback: () => WorkerLoaderWorkerCode) => {
        workerId = id;
        loadedCode = callback();
        return stub;
      },
      load: () => stub,
    } as unknown as WorkerLoader;
    const value = {
      id: "revision-1",
      postId: "post-1",
      workerSource: "export default { fetch() { return new Response('ok') } }",
      createdBy: "owner",
      createdAt: "2030-01-01",
      publishedAt: "2030-01-01",
    };
    const response = await renderDynamicBlog(
      loader,
      value,
      new Request("https://oskarcode.com/blog/post"),
      "direct-public",
    );
    expect(workerId).toBe("blog:post-1:revision-1");
    expect(loadedCode?.globalOutbound).toBeNull();
    expect(response.headers.get("Cache-Control")).toContain("public");
  });

  it("registers Kimi K3.1 Pro on the Cloudflare AI Gateway provider and extracts text", () => {
    const models = createPortfolioModels({ AI: {} as Ai, AI_GATEWAY_ID: "portfolio-chat" });
    const kimi = models.getModel(PORTFOLIO_MODEL_PROVIDER, PORTFOLIO_MODEL);
    expect(kimi?.id).toBe(PORTFOLIO_MODEL);
    expect(messageText([{ type: "text", text: "Hello" }])).toBe("Hello");
    expect(VISITOR_PROMPT).toContain("Contact Oskar");
    expect(VISITOR_PROMPT).not.toContain("Add Oskar");
  });

  it("generates valid ICS reminders and transactional email payloads", async () => {
    const ics = bookingIcs(
      {
        id: "booking-1",
        slotId: "slot-1",
        workspaceId: null,
        name: "Client",
        email: "client@example.com",
        topic: "Cloudflare architecture review",
        status: "confirmed",
        startsAt: "2030-01-02T15:00:00.000Z",
        endsAt: "2030-01-02T15:30:00.000Z",
        createdAt: "2030-01-01T12:00:00.000Z",
      },
      "https://meet.google.com/fwx-veob-dom",
    );
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("TRIGGER:-PT24H");
    expect(ics).toContain("https://meet.google.com/fwx-veob-dom");

    const sent: Array<{ subject: string; to: string; text: string }> = [];
    const env = {
      NOTIFICATION_EMAIL: {
        send: async (msg: { subject: string; to: string; text: string }) => {
          sent.push(msg);
        },
      },
    } as unknown as Pick<Env, "NOTIFICATION_EMAIL">;

    await sendBookingConfirmation(env, {
      bookingId: "booking-1",
      name: "Client",
      email: "client@example.com",
      topic: "Architecture review",
      startsAt: "2030-01-02T15:00:00.000Z",
      endsAt: "2030-01-02T15:30:00.000Z",
      origin: "https://oskarcode.com",
      meetingUrl: "https://meet.google.com/fwx-veob-dom",
    });
    await notifyOwnerOfBooking(env, {
      bookingId: "booking-1",
      name: "Client",
      email: "client@example.com",
      topic: "Architecture review",
      startsAt: "2030-01-02T15:00:00.000Z",
      endsAt: "2030-01-02T15:30:00.000Z",
      origin: "https://oskarcode.com",
      meetingUrl: "https://meet.google.com/fwx-veob-dom",
    });
    await sendBookingCancellation(env, {
      name: "Client",
      email: "client@example.com",
      topic: "Architecture review",
      startsAt: "2030-01-02T15:00:00.000Z",
      endsAt: "2030-01-02T15:30:00.000Z",
    });
    await notifyOwnerOfHandoff(env, {
      name: "Client",
      email: "client@example.com",
      company: "Acme",
      intent: "Need help with Zero Trust",
      workspaceId: "ws-1",
      origin: "https://oskarcode.com",
    });

    expect(sent).toHaveLength(4);
    expect(sent[3].text).toContain("https://agents.oskarcode.com");
  });

  it("validates calendar slots and atomically cancels confirmed bookings", async () => {
    await expect(createSlot({} as D1Database, "not-a-date", "also-not-a-date")).rejects.toThrow(
      "Choose a future start",
    );

    const statements: string[] = [];
    const confirmed = {
      id: "booking-1",
      slot_id: "slot-1",
      workspace_id: null,
      name: "Visitor",
      email: "visitor@example.com",
      topic: "Review",
      status: "confirmed",
      starts_at: "2030-01-02T15:00:00.000Z",
      ends_at: "2030-01-02T15:30:00.000Z",
      created_at: "2030-01-01T12:00:00.000Z",
    };
    const db = {
      prepare: (sql: string) => ({ bind: () => ({ sql, first: async () => confirmed }) }),
      batch: async (items: Array<{ sql: string }>) => {
        statements.push(...items.map((item) => item.sql));
        return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
      },
    } as unknown as D1Database;
    const cancellation = await cancelSlot(db, "slot-1");
    expect(cancellation?.booking?.status).toBe("cancelled");
    expect(statements).toEqual(
      expect.arrayContaining([
        expect.stringContaining("UPDATE calendar_bookings"),
        expect.stringContaining("UPDATE calendar_slots"),
      ]),
    );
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

    const llms = await app.request("https://oskarcode.com/llms.txt", {}, env);
    expect(llms.status).toBe(200);
    expect(llms.headers.get("Content-Type")).toContain("text/markdown");
    const llmsText = await llms.text();
    expect(llmsText).toContain("https://oskarcode.com/.well-known/search?q={query}");
    expect(llmsText).toContain("Oskar Ablimit — Senior Customer Engineer");
    expect(llmsText).toContain("Key sections: Architecture");

    const mdArticle = await app.request(
      "https://oskarcode.com/blog/cloudflare-durable-objects",
      { headers: { Accept: "text/markdown, text/html;q=0.9" } },
      env,
    );
    expect(mdArticle.status).toBe(200);
    expect(mdArticle.headers.get("Content-Type")).toContain("text/markdown");
    expect(await mdArticle.text()).toContain("Durable Objects keep state close to compute.");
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

    const unconfigured = await app.request(
      "https://oskarcode.com/api/mcp-admin",
      { method: "POST", headers: mcpHeaders, body: mcpPayload },
      { DB: db } as unknown as Env,
    );
    expect(unconfigured.status).toBe(503);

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
    expect(bearerText).toContain("admin_publish_dynamic_blog");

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
