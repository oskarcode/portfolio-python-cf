// Application ownership: public portfolio content, blog delivery, and AI/crawler discovery endpoints (/robots.txt, /sitemap.xml, /llms.txt).
import type { Hono } from "hono";
import { getPost, listPosts } from "../data/blog";
import { getSection, listSections } from "../data/content";
import { getPublishedDynamicBlog } from "../data/dynamic-blogs";
import { renderDynamicBlog } from "../platform/dynamic-blog-runtime";
import type { BlogPost, SiteSection } from "../shared/types";

const legacyTopicRedirects: Record<string, string> = {
  "cloudflare-agent-premises-do-dynamic-workers-facets": "/blog/cloudflare-durable-objects#three-premises",
  "building-a-multiperson-chat-agent-with-pi-durable-on-cloudflare-workers": "/blog/cloudflare-durable-objects#shared-ai-room",
  "what-i-learned-deep-reading-the-pi-durable-agent-harness": "/blog/cloudflare-durable-objects#pi-durable-harness",
  "inside-cloudflare-os-agent-architecture": "/blog/cloudflare-durable-objects#cloudflare-os",
  "what-i-learned-reading-the-pi-source-code": "/blog/pi-agent-toolkit#pi-source-code",
};

const legacyTechSalesParts = [
  "what-is-b2b-tech-sales",
  "tech-sales-team-roles",
  "north-america-tech-sales-reality-pay-quota-pressure",
  "who-is-suited-for-tech-sales",
  "why-few-first-generation-chinese-in-north-american-tech-sales",
  "how-to-enter-tech-sales",
  "what-is-a-bdr-and-how-to-become-an-ae",
  "tech-sales-career-path-from-bdr-to-enterprise-ae",
  "career-options-after-tech-sales",
  "how-to-prepare-for-a-tech-sales-interview",
  "account-executive-vs-sales-engineer",
  "moving-from-enterprise-ae-to-sales-engineer",
  "a-day-week-and-quarter-in-tech-sales",
  "how-to-become-a-consistently-successful-ae",
  "how-a-tech-sales-pipeline-works",
  "how-to-find-enterprise-tech-sales-customers",
  "enterprise-customer-engagement-in-north-america",
  "how-an-enterprise-tech-sales-deal-gets-done",
];

const canonicalOrigin = (env: Pick<Env, "PUBLIC_URL">): string =>
  (env.PUBLIC_URL || "https://oskarcode.com").trim().replace(/\/+$/, "");

const escapeXml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

const isoDate = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
};

/**
 * Input:
 * - An incoming HTTP Request.
 * Output:
 * - True when the client explicitly prefers `text/markdown` over `text/html` (e.g. AI `web_fetch` / Markdown for Agents).
 * What this function does:
 * - Parses quality weights from the `Accept` header so normal browsers always receive HTML while Markdown-first agents receive clean Markdown.
 */
export function prefersMarkdown(request: Request): boolean {
  const accept = request.headers.get("Accept");
  if (!accept) return false;
  let markdownQ = -1;
  let htmlQ = -1;
  for (const part of accept.split(",")) {
    const [rawType, ...params] = part.trim().toLowerCase().split(";");
    const type = rawType?.trim();
    if (type !== "text/markdown" && type !== "text/html") continue;
    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const parsedQ = qParam ? Number(qParam.slice(2)) : 1;
    const q = Number.isFinite(parsedQ) ? parsedQ : 1;
    if (type === "text/markdown") markdownQ = Math.max(markdownQ, q);
    if (type === "text/html") htmlQ = Math.max(htmlQ, q);
  }
  return markdownQ > 0 && markdownQ > htmlQ;
}

const formatContentValue = (value: unknown, depth = 0): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string" || typeof item === "number") return `- ${item}`;
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          const heading =
            typeof obj.title === "string"
              ? obj.title
              : typeof obj.name === "string"
                ? obj.name
                : typeof obj.role === "string"
                  ? obj.role
                  : typeof obj.label === "string"
                    ? obj.label
                    : undefined;
          const rest = Object.entries(obj)
            .filter(([key, v]) => v !== null && v !== undefined && v !== "" && key !== "id" && (heading === undefined || (key !== "title" && key !== "name" && key !== "role" && key !== "label")))
            .map(([key, v]) => `${key}: ${typeof v === "string" || typeof v === "number" ? v : JSON.stringify(v)}`)
            .join(" | ");
          return heading ? `- **${heading}**${rest ? ` — ${rest}` : ""}` : `- ${rest}`;
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  if (typeof value === "object" && depth < 3) {
    return Object.entries(value as Record<string, unknown>)
      .filter(([key, v]) => v !== null && v !== undefined && v !== "" && key !== "id")
      .map(([key, v]) => {
        const formatted = formatContentValue(v, depth + 1);
        if (!formatted) return "";
        return formatted.includes("\n") ? `### ${key}\n${formatted}` : `- **${key}**: ${formatted}`;
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
};

const extractMarkdownHeadings = (markdown: string): string[] =>
  markdown
    .split("\n")
    .map((line) => /^##\s+(.+)$/.exec(line.trim())?.[1]?.trim())
    .filter((heading): heading is string => Boolean(heading))
    .slice(0, 12);

/**
 * Input:
 * - Canonical origin plus published `site_sections` and `blog_posts`.
 * Output:
 * - Markdown document served at `/llms.txt`.
 * What this function does:
 * - Produces a compact, clean Markdown index of Oskar's portfolio sections and published articles for AI agents and crawlers.
 */
export function renderLlmsTxt(origin: string, sections: readonly SiteSection[], posts: readonly BlogPost[]): string {
  const lines: string[] = [
    "# Oskar Ablimit — Portfolio & Technical Writing",
    "",
    `> Canonical site: ${origin}`,
    `> Agent search endpoint (when Search for Agents is enabled): ${origin}/.well-known/search?q={query}`,
    `> Sitemap: ${origin}/sitemap.xml`,
    `> Machine-readable APIs: ${origin}/api/content , ${origin}/api/content/{slug} , ${origin}/api/blog/{slug}`,
    "",
  ];

  for (const section of sections) {
    lines.push(`## ${section.title} (\`${section.slug}\`)`);
    if (section.summary) lines.push("", section.summary.trim());
    const body = formatContentValue(section.content);
    if (body) lines.push("", body);
    lines.push("");
  }

  lines.push("## Published Articles & Topic Hubs", "");
  for (const post of posts) {
    const url = post.source === "medium" && post.sourceUrl ? post.sourceUrl : `${origin}/blog/${post.slug}`;
    const tags = post.tags.length > 0 ? ` [${post.tags.join(", ")}]` : "";
    lines.push(`- **[${post.title}](${url})**${tags}`);
    if (post.excerpt) lines.push(`  - Summary: ${post.excerpt.trim()}`);
    lines.push(`  - API / Markdown: ${origin}/api/blog/${post.slug}`);
    const headings = extractMarkdownHeadings(post.contentMarkdown);
    if (headings.length > 0) lines.push(`  - Key sections: ${headings.join(" · ")}`);
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * Input:
 * - Canonical origin plus published `site_sections` and `blog_posts`.
 * Output:
 * - Valid XML sitemap string.
 * What this function does:
 * - Lists canonical public URLs with D1 `<lastmod>` dates so Cloudflare AI Search and crawlers re-index edits promptly.
 */
export function renderSitemapXml(origin: string, sections: readonly SiteSection[], posts: readonly BlogPost[]): string {
  const latestSectionUpdate = sections
    .map((s) => isoDate(s.updatedAt))
    .filter((d): d is string => d !== null)
    .sort()
    .at(-1);
  const urls: Array<{ loc: string; lastmod: string | null; priority: string }> = [
    { loc: `${origin}/`, lastmod: latestSectionUpdate ?? null, priority: "1.0" },
    { loc: `${origin}/llms.txt`, lastmod: latestSectionUpdate ?? null, priority: "0.9" },
    ...posts.map((post) => ({
      loc: `${origin}/blog/${encodeURIComponent(post.slug)}`,
      lastmod: isoDate(post.updatedAt) ?? isoDate(post.publishedAt),
      priority: "0.8",
    })),
  ];
  const entries = urls
    .map(
      ({ loc, lastmod, priority }) =>
        `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : ""}\n    <priority>${priority}</priority>\n  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

const renderArticleMarkdown = (origin: string, post: BlogPost): string => {
  const canonicalUrl = `${origin}/blog/${post.slug}`;
  const frontMatter = [
    "---",
    `title: ${JSON.stringify(post.title)}`,
    `url: ${JSON.stringify(canonicalUrl)}`,
    ...(post.excerpt ? [`description: ${JSON.stringify(post.excerpt)}`] : []),
    ...(post.tags.length > 0 ? [`tags: ${JSON.stringify(post.tags)}`] : []),
    `updatedAt: ${JSON.stringify(post.updatedAt)}`,
    "---",
    "",
  ].join("\n");
  return `${frontMatter}# ${post.title}\n\n${post.contentMarkdown.trim()}\n`;
};

export function registerPublicContentRoutes(app: Hono<{ Bindings: Env }>) {
  app.get("/robots.txt", (c) => {
    const origin = canonicalOrigin(c.env);
    const body = [
      "User-agent: *",
      "Allow: /",
      "Disallow: /api/admin/",
      "Disallow: /api/mcp-admin",
      "",
      `Sitemap: ${origin}/sitemap.xml`,
      "",
    ].join("\n");
    return c.text(body, 200, { "Cache-Control": "public, max-age=300" });
  });

  app.get("/sitemap.xml", async (c) => {
    const origin = canonicalOrigin(c.env);
    const [sections, posts] = await Promise.all([listSections(c.env.DB), listPosts(c.env.DB)]);
    return new Response(renderSitemapXml(origin, sections, posts), {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  });

  app.get("/llms.txt", async (c) => {
    const origin = canonicalOrigin(c.env);
    const [sections, posts] = await Promise.all([listSections(c.env.DB), listPosts(c.env.DB)]);
    return new Response(renderLlmsTxt(origin, sections, posts), {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  });

  app.on(["GET", "HEAD"], "/blog/:slug", async (c) => {
    const slug = c.req.param("slug");
    const topicRedirect = legacyTopicRedirects[slug];
    if (topicRedirect) return c.redirect(topicRedirect, 301);
    const legacyPart = legacyTechSalesParts.indexOf(slug);
    if (legacyPart >= 0) return c.redirect(`/blog/tech-sales-chinese-guide#guide-part-${String(legacyPart + 1).padStart(2, "0")}`, 301);

    if (prefersMarkdown(c.req.raw)) {
      const post = await getPost(c.env.DB, slug);
      if (post) {
        return new Response(renderArticleMarkdown(canonicalOrigin(c.env), post), {
          status: 200,
          headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            Vary: "Accept",
          },
        });
      }
    }

    const value = await getPublishedDynamicBlog(c.env.DB, slug);
    if (value) return renderDynamicBlog(c.env.SKILL_LOADER, value, c.req.raw, "direct-public");
    const legacyMedium = await c.env.DB.prepare("SELECT id FROM blog_posts WHERE slug = ? AND source = 'medium' AND status = 'archived'").bind(slug).first<{ id: string }>();
    if (legacyMedium) return c.redirect(`/blog/medium-writing#${legacyMedium.id}`, 301);
    return c.env.ASSETS.fetch(c.req.raw);
  });
  app.all("/blog/:slug", (c) => c.body(null, 405, { Allow: "GET, HEAD" }));

  app.get("/api/health", async (c) => {
    const row = await c.env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    return c.json({ ok: row?.ok === 1, services: { d1: "ok", ai: "configured", durableObjects: "configured" } });
  });

  app.get("/api/content", async (c) => c.json({ sections: await listSections(c.env.DB) }));

  app.get("/api/content/:slug", async (c) => {
    const section = await getSection(c.env.DB, c.req.param("slug"));
    return section ? c.json(section) : c.json({ error: "Not found" }, 404);
  });

  app.get("/api/blog", async (c) => c.json({ posts: await listPosts(c.env.DB) }));

  app.get("/api/blog/:slug", async (c) => {
    const post = await getPost(c.env.DB, c.req.param("slug"));
    return post ? c.json(post) : c.json({ error: "Not found" }, 404);
  });

  app.get("/api/blog-runtime/:slug", async (c) => {
    if (c.req.header("Sec-Fetch-Dest") !== "iframe") return c.json({ error: "Dynamic blogs run only inside the sandboxed portfolio frame" }, 403);
    const value = await getPublishedDynamicBlog(c.env.DB, c.req.param("slug"));
    if (!value) return c.json({ error: "Dynamic blog not found" }, 404);
    return renderDynamicBlog(c.env.SKILL_LOADER, value, c.req.raw, "embedded-public");
  });
}
