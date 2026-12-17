// Application ownership: fail-closed Streamable HTTP MCP server for owner portfolio CMS management (/api/mcp-admin).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Hono } from "hono";
import { z } from "zod";
import { getPost, importMediumFeed, listPosts, savePost } from "../data/blog";
import { archiveSection, getSection, listSections, saveSection } from "../data/content";
import {
  getBlogWorkerRevision,
  getDraftDynamicBlog,
  getPublishedDynamicBlog,
} from "../data/dynamic-blogs";
import {
  listDynamicBlogProjectRevisions,
  publishDynamicBlogProject,
  saveDynamicBlogProject,
} from "../features/dynamic-blogs/service";

const ADMIN_MCP_ROUTE = "/api/mcp-admin";

const isLocalHost = (request: Request): boolean => {
  try {
    const host = new URL(request.url).hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
};

const constantTimeEqual = (a: string, b: string): boolean => {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  if (left.byteLength !== right.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < left.byteLength; i++) diff |= left[i] ^ right[i];
  return diff === 0;
};

export type AdminMcpAuthResult =
  | { ok: true; actor: string }
  | { ok: false; status: 401 | 503; error: string };

/**
 * Input:
 * - Incoming HTTP request and Worker environment secrets.
 * Output:
 * - Authorization decision with actor label or fail-closed HTTP status (503 unconfigured / 401 unauthorized).
 * What this function does:
 * - Accepts Cloudflare Access service-token headers (for Cloudflare One MCP Portal) or a dedicated Bearer token.
 */
export function authorizeAdminMcpRequest(
  request: Request,
  env: Pick<
    Env,
    "PORTFOLIO_ADMIN_MCP_TOKEN" | "PORTFOLIO_MCP_ACCESS_CLIENT_ID" | "PORTFOLIO_MCP_ACCESS_CLIENT_SECRET"
  >,
): AdminMcpAuthResult {
  if (isLocalHost(request)) return { ok: true, actor: "admin-mcp:local" };

  const expectedBearer = (env.PORTFOLIO_ADMIN_MCP_TOKEN ?? "").trim();
  const expectedClientId = (env.PORTFOLIO_MCP_ACCESS_CLIENT_ID ?? "").trim();
  const expectedClientSecret = (env.PORTFOLIO_MCP_ACCESS_CLIENT_SECRET ?? "").trim();
  const hasBearerConfig = expectedBearer.length > 0;
  const hasAccessConfig = expectedClientId.length > 0 && expectedClientSecret.length > 0;

  if (!hasBearerConfig && !hasAccessConfig) {
    return {
      ok: false,
      status: 503,
      error:
        "Portfolio Admin MCP is not configured (set PORTFOLIO_ADMIN_MCP_TOKEN or PORTFOLIO_MCP_ACCESS_CLIENT_ID/SECRET)",
    };
  }

  if (hasAccessConfig) {
    const actualId = (request.headers.get("CF-Access-Client-Id") ?? "").trim();
    const actualSecret = (request.headers.get("CF-Access-Client-Secret") ?? "").trim();
    if (
      actualId.length > 0 &&
      actualSecret.length > 0 &&
      constantTimeEqual(actualId, expectedClientId) &&
      constantTimeEqual(actualSecret, expectedClientSecret)
    ) {
      return { ok: true, actor: "admin-mcp:cf-access" };
    }
  }

  if (hasBearerConfig) {
    const authHeader = (request.headers.get("Authorization") ?? "").trim();
    const prefix = "Bearer ";
    if (authHeader.startsWith(prefix)) {
      const provided = authHeader.slice(prefix.length).trim();
      if (provided.length > 0 && constantTimeEqual(provided, expectedBearer)) {
        return { ok: true, actor: "admin-mcp:bearer" };
      }
    }
  }

  return { ok: false, status: 401, error: "Unauthorized" };
}

const jsonResult = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
});

const canonicalOrigin = (env: Pick<Env, "PUBLIC_URL">): string =>
  (env.PUBLIC_URL || "https://oskarcode.com").trim().replace(/\/+$/, "");

/**
 * Input:
 * - Worker environment bindings and verified actor label.
 * Output:
 * - Configured stateless `McpServer` exposing full portfolio CMS read, edit, draft, preview, publish, and rollback tools.
 * What this function does:
 * - Reuses existing D1 persistence helpers so every write preserves revision history and immutable dynamic-blog snapshots.
 */
export function createPortfolioAdminMcpServer(
  env: Pick<Env, "DB" | "PUBLIC_URL">,
  actor = "admin-mcp",
): McpServer {
  const server = new McpServer({
    name: "portfolio-admin-mcp",
    version: "1.0.0",
  });
  const origin = canonicalOrigin(env);

  server.registerTool(
    "admin_list_content",
    {
      description:
        "List all portfolio sections and blog posts (including drafts, excluding archived) with concise metadata and canonical URLs.",
    },
    async () => {
      const [sections, posts] = await Promise.all([
        listSections(env.DB, true),
        listPosts(env.DB, true),
      ]);
      return jsonResult({
        origin,
        sections: sections.map((s) => ({
          id: s.id,
          slug: s.slug,
          type: s.type,
          title: s.title,
          summary: s.summary,
          sortOrder: s.sortOrder,
          status: s.status,
          updatedAt: s.updatedAt,
        })),
        posts: posts.map((p) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          excerpt: p.excerpt,
          tags: p.tags,
          status: p.status,
          source: p.source,
          sourceUrl: p.sourceUrl,
          renderMode: p.renderMode,
          draftWorkerRevisionId: p.draftWorkerRevisionId,
          publishedWorkerRevisionId: p.publishedWorkerRevisionId,
          contentChars: p.contentMarkdown.length,
          publishedAt: p.publishedAt,
          updatedAt: p.updatedAt,
          publicUrl: `${origin}/blog/${p.slug}`,
        })),
      });
    },
  );

  server.registerTool(
    "admin_get_section",
    {
      description: "Read one portfolio section (including drafts) by slug.",
      inputSchema: {
        slug: z.string().min(1).describe("Section slug, e.g. 'home', 'about', 'consulting', 'projects'."),
      },
    },
    async ({ slug }) => {
      const section = await getSection(env.DB, slug, true);
      return jsonResult(section ? { found: true, section } : { found: false, slug });
    },
  );

  server.registerTool(
    "admin_save_section",
    {
      description:
        "Create or update a portfolio site section (draft, published, or archived). Writes immediately to D1 and records a revision snapshot.",
      inputSchema: {
        id: z.string().min(1).describe("Stable section ID (reuse existing ID when updating)."),
        type: z.string().min(1).describe("Section component type, e.g. 'hero', 'richText', 'cards', 'projects', 'consulting'."),
        title: z.string().min(1),
        slug: z.string().min(1),
        summary: z.string().nullable(),
        content: z.record(z.string(), z.unknown()).describe("Structured JSON payload for the section."),
        sortOrder: z.number(),
        status: z.enum(["draft", "published", "archived"]),
      },
    },
    async (args) => {
      const saved = await saveSection(env.DB, args, actor);
      return jsonResult({ saved: true, section: saved });
    },
  );

  server.registerTool(
    "admin_archive_section",
    {
      description: "Archive a portfolio site section by ID while preserving its prior revision in content_revisions.",
      inputSchema: {
        id: z.string().min(1).describe("Section ID to archive."),
      },
    },
    async ({ id }) => {
      await archiveSection(env.DB, id, actor);
      return jsonResult({ archived: true, id });
    },
  );

  server.registerTool(
    "admin_get_blog_post",
    {
      description: "Read a full blog post (including drafts and full Markdown) by slug.",
      inputSchema: {
        slug: z.string().min(1).describe("Blog post slug, e.g. 'cloudflare-durable-objects'."),
      },
    },
    async ({ slug }) => {
      const post = await getPost(env.DB, slug, true);
      return jsonResult(
        post
          ? { found: true, post, publicUrl: `${origin}/blog/${post.slug}` }
          : { found: false, slug },
      );
    },
  );

  server.registerTool(
    "admin_save_blog_post",
    {
      description:
        "Create, update, or publish a standalone Markdown blog post (draft, review, published, or archived). Records a revision snapshot.",
      inputSchema: {
        id: z.string().min(1).describe("Stable post ID (reuse existing ID when updating)."),
        slug: z.string().min(1),
        title: z.string().min(1),
        summary: z.string().nullable().describe("Short excerpt shown in blog listings and /llms.txt."),
        contentMarkdown: z.string(),
        coverImageUrl: z.string().nullable(),
        tags: z.array(z.string()),
        status: z.enum(["draft", "review", "published", "archived"]),
        source: z.enum(["native", "medium", "imported"]),
        sourceUrl: z.string().nullable(),
        publishedAt: z.string().nullable(),
      },
    },
    async ({ summary, ...args }) => {
      const saved = await savePost(env.DB, { ...args, excerpt: summary }, actor);
      return jsonResult({
        saved: true,
        post: saved,
        publicUrl: saved.status === "published" ? `${origin}/blog/${saved.slug}` : null,
      });
    },
  );

  server.registerTool(
    "admin_import_medium_feed",
    {
      description: "Import new articles from Oskar's Medium RSS feed as draft blog posts (skips already imported URLs).",
    },
    async () => jsonResult(await importMediumFeed(env.DB, actor)),
  );

  server.registerTool(
    "admin_get_dynamic_blog_source",
    {
      description:
        "Read the JavaScript Worker source of a dynamic blog topic hub (by specific revisionId, or the current draft/published revision) before revising it.",
      inputSchema: {
        postId: z.string().optional().describe("Blog post ID (used when revisionId is omitted)."),
        slug: z.string().optional().describe("Blog post slug (alternative to postId for published lookup)."),
        revisionId: z.string().optional().describe("Exact blog_worker_revisions ID to read."),
        target: z.enum(["draft", "published"]).optional().describe("Which pointer to read when revisionId is omitted (default 'draft', falling back to 'published')."),
      },
    },
    async ({ postId, slug, revisionId, target }) => {
      let revision = null;
      if (revisionId) {
        revision = await getBlogWorkerRevision(env.DB, revisionId);
      } else if (target === "published" && slug) {
        revision = await getPublishedDynamicBlog(env.DB, slug);
      } else if (postId) {
        revision =
          target === "published"
            ? await (async () => {
                const post = (await listPosts(env.DB, true)).find((p) => p.id === postId);
                return post?.publishedWorkerRevisionId
                  ? getBlogWorkerRevision(env.DB, post.publishedWorkerRevisionId)
                  : null;
              })()
            : (await getDraftDynamicBlog(env.DB, postId)) ??
              (await (async () => {
                const post = (await listPosts(env.DB, true)).find((p) => p.id === postId);
                return post?.publishedWorkerRevisionId
                  ? getBlogWorkerRevision(env.DB, post.publishedWorkerRevisionId)
                  : null;
              })());
      } else if (slug) {
        const post = await getPost(env.DB, slug, true);
        if (post) {
          revision =
            (await getDraftDynamicBlog(env.DB, post.id)) ??
            (await getPublishedDynamicBlog(env.DB, slug));
        }
      }
      return jsonResult(revision ? { found: true, revision } : { found: false });
    },
  );

  server.registerTool(
    "admin_save_dynamic_blog",
    {
      description:
        "Create or update a draft Dynamic Worker interactive topic hub. Saves an immutable Worker revision and returns the protected preview URL. Does not publish until admin_publish_dynamic_blog is called.",
      inputSchema: {
        id: z.string().min(1),
        slug: z.string().min(1),
        title: z.string().min(1),
        summary: z.string().nullable(),
        contentMarkdown: z.string().describe("Complete Markdown fallback for the topic hub and every chapter."),
        coverImageUrl: z.string().nullable(),
        tags: z.array(z.string()),
        sourceUrl: z.string().nullable(),
        workerSource: z.string().min(1).max(262_144).describe("Self-contained ES module Worker exporting default { fetch() }."),
      },
    },
    async (args) => {
      const result = await saveDynamicBlogProject(env.DB, args, actor);
      return jsonResult({
        ...result,
        previewUrl: `${origin}${result.previewUrl}`,
      });
    },
  );

  server.registerTool(
    "admin_list_dynamic_blog_revisions",
    {
      description: "List immutable Dynamic Worker revisions for one blog post before publishing or rolling back.",
      inputSchema: {
        postId: z.string().min(1),
      },
    },
    async ({ postId }) => jsonResult({ postId, revisions: await listDynamicBlogProjectRevisions(env.DB, postId) }),
  );

  server.registerTool(
    "admin_publish_dynamic_blog",
    {
      description:
        "Publish the latest draft or roll back to a specific prior revisionId for a dynamic blog topic hub. Only call after explicit owner approval.",
      inputSchema: {
        postId: z.string().min(1),
        revisionId: z.string().optional().describe("Optional prior revision ID to roll back to."),
      },
    },
    async ({ postId, revisionId }) => {
      const result = await publishDynamicBlogProject(env.DB, postId, revisionId);
      return jsonResult({
        ...result,
        publicUrl: result.publicUrl ? `${origin}${result.publicUrl}` : null,
      });
    },
  );

  server.registerTool(
    "admin_list_revisions",
    {
      description: "List recent content_revisions audit entries for sections and blog posts.",
      inputSchema: {
        resourceType: z.enum(["section", "blog"]).optional(),
        resourceId: z.string().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
    },
    async ({ resourceType, resourceId, limit }) => {
      const maxRows = limit ?? 20;
      const clauses: string[] = [];
      const bindings: unknown[] = [];
      if (resourceType) {
        clauses.push("resource_type = ?");
        bindings.push(resourceType);
      }
      if (resourceId) {
        clauses.push("resource_id = ?");
        bindings.push(resourceId);
      }
      const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
      const rows = await env.DB.prepare(
        `SELECT id, resource_type, resource_id, change_summary, changed_by, created_at
         FROM content_revisions ${where}
         ORDER BY created_at DESC LIMIT ?`,
      )
        .bind(...bindings, maxRows)
        .all<{
          id: string;
          resource_type: string;
          resource_id: string;
          change_summary: string | null;
          changed_by: string;
          created_at: string;
        }>();
      return jsonResult({ revisions: rows.results });
    },
  );

  return server;
}

export function registerAdminMcpRoutes(app: Hono<{ Bindings: Env }>) {
  app.all(ADMIN_MCP_ROUTE, async (c) => {
    const auth = authorizeAdminMcpRequest(c.req.raw, c.env);
    if (!auth.ok) {
      return c.json({ ok: false, error: auth.error }, auth.status, {
        "Cache-Control": "private, no-store",
      });
    }
    const server = createPortfolioAdminMcpServer(c.env, auth.actor);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      const response = await transport.handleRequest(c.req.raw);
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "private, no-store");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } finally {
      await server.close().catch(() => undefined);
    }
  });
}
