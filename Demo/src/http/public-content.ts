import type { Hono } from "hono";
import { getPost, importMediumFeed, listPosts, savePost } from "../data/blog";
import { getSection, listSections, saveSection, archiveSection } from "../data/content";
import { createLead, deleteWorkspaceRecord, listLeads, updateLeadStatus, workspaceRecord } from "../data/leads";
import { anonymousChat } from "../agent/anonymous";
import type { BlogPost, ChatMessage, Lead, SiteSection, WorkspaceCapabilities } from "../shared/types";
import type { SaveSkillInput } from "../shared/skills";
import { claimWorkspaceOnboarding, createAdminWorkspace, deleteManagedWorkspaceRecord, initializeWorkspaceCapabilities, listAdminWorkspaces, managedWorkspace, markWorkspaceInvitation, releaseWorkspaceOnboarding, saveWorkspaceCapabilities, saveWorkspaceGuest, workspaceCapabilities, workspaceGuest } from "../data/workspaces";
import { notifyOwnerOfHandoff, sendWorkspaceInvitation } from "../platform/email";
import { bookingIcs } from "../calendar/ics";
import { createSlot, getBooking, listCalendar, listOpenSlots } from "../data/calendar";
import { bookingConfirmationMessage, cancelConsultation, createConsultationBooking, sendConsultationBookingNotifications } from "../features/consultations/service";
import { getDraftDynamicBlog, getPublishedDynamicBlog } from "../data/dynamic-blogs";
import { renderDynamicBlog } from "../platform/dynamic-blog-runtime";
import { loadWorkspaceSnapshot } from "../features/workspaces/service";
import { adminEmail } from "./auth";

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

export function registerPublicContentRoutes(app: Hono<{ Bindings: Env }>) {
  app.on(["GET", "HEAD"], "/blog/:slug", async (c) => {
    const slug = c.req.param("slug");
    const topicRedirect = legacyTopicRedirects[slug];
    if (topicRedirect) return c.redirect(topicRedirect, 301);
    const legacyPart = legacyTechSalesParts.indexOf(slug);
    if (legacyPart >= 0) return c.redirect(`/blog/tech-sales-chinese-guide#guide-part-${String(legacyPart + 1).padStart(2, "0")}`, 301);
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
