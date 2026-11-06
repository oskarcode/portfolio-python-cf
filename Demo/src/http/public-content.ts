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

export function registerPublicContentRoutes(app: Hono<{ Bindings: Env }>) {
  app.on(["GET", "HEAD"], "/blog/:slug", async (c) => {
    const value = await getPublishedDynamicBlog(c.env.DB, c.req.param("slug"));
    if (!value) return c.env.ASSETS.fetch(c.req.raw);
    return renderDynamicBlog(c.env.SKILL_LOADER, value, c.req.raw, "direct-public");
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
