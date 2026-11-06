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
import { listContentCatalog } from "../features/content/service";
import { adminEmail } from "./auth";

export function registerAdminContentRoutes(app: Hono<{ Bindings: Env }>) {
  app.get("/api/admin/blog/:id/preview-runtime", async (c) => {
    if (c.req.header("Sec-Fetch-Dest") !== "iframe") return c.json({ error: "Dynamic previews run only inside the sandboxed preview frame" }, 403);
    const value = await getDraftDynamicBlog(c.env.DB, c.req.param("id"));
    if (!value) return c.json({ error: "Dynamic blog draft not found" }, 404);
    return renderDynamicBlog(c.env.SKILL_LOADER, value, c.req.raw, "admin-preview");
  });

  app.get("/api/admin/blog/:id/preview", async (c) => {
    const value = await getDraftDynamicBlog(c.env.DB, c.req.param("id"));
    if (!value) return c.json({ error: "Dynamic blog draft not found" }, 404);
    const runtime = `/api/admin/blog/${encodeURIComponent(c.req.param("id"))}/preview-runtime`;
    return c.html(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dynamic blog preview</title><style>html,body,iframe{width:100%;height:100%;margin:0;border:0}body{background:#0f1b24}iframe{display:block;background:white}</style></head><body><iframe title="Sandboxed dynamic blog preview" src="${runtime}" sandbox="allow-scripts"></iframe></body></html>`, 200, { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-src 'self'; base-uri 'none'", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  });

  app.get("/api/admin/content", async (c) => c.json(await listContentCatalog(c.env.DB, true)));

  app.put("/api/admin/sections/:id", async (c) => {
    const input = await c.req.json<Omit<SiteSection, "id" | "updatedAt">>();
    return c.json(await saveSection(c.env.DB, { ...input, id: c.req.param("id") }, adminEmail(c.req.raw) ?? "local"));
  });

  app.delete("/api/admin/sections/:id", async (c) => {
    await archiveSection(c.env.DB, c.req.param("id"), adminEmail(c.req.raw) ?? "local");
    return c.body(null, 204);
  });

  app.put("/api/admin/blog/:id", async (c) => {
    const input = await c.req.json<Omit<BlogPost, "id" | "updatedAt">>();
    return c.json(await savePost(c.env.DB, { ...input, id: c.req.param("id") }, adminEmail(c.req.raw) ?? "local"));
  });

  app.post("/api/admin/blog/import-medium", async (c) => c.json(await importMediumFeed(c.env.DB, adminEmail(c.req.raw) ?? "local")));

  app.post("/api/admin/agent", async (c) => {
    const input = await c.req.json<{ message?: string; requestId?: string }>();
    if (!input.message?.trim()) return c.json({ error: "message is required" }, 400);
    return c.json(await c.env.PORTFOLIO_SESSION.getByName("owner-content").chat(input.message, input.requestId ?? crypto.randomUUID(), true));
  });
}
