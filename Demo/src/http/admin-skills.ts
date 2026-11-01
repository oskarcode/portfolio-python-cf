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

export function registerAdminSkillsRoutes(app: Hono<{ Bindings: Env }>) {
  app.get("/api/admin/skills", async (c) => {
    const skillHub = c.env.SKILL_HUB.getByName("global");
    return c.json({ skills: await skillHub.listSkills() });
  });

  app.get("/api/admin/skills/:slug", async (c) => {
    const skill = await c.env.SKILL_HUB.getByName("global").getSkill(c.req.param("slug"));
    return skill ? c.json(skill) : c.json({ error: "Skill not found" }, 404);
  });

  app.post("/api/admin/skills", async (c) => {
    const input = await c.req.json<SaveSkillInput>();
    return c.json(await c.env.SKILL_HUB.getByName("global").saveSkill({ ...input, updatedBy: adminEmail(c.req.raw) ?? "local-development" }), 201);
  });

  app.put("/api/admin/skills/:slug", async (c) => {
    const input = await c.req.json<Omit<SaveSkillInput, "slug">>();
    return c.json(await c.env.SKILL_HUB.getByName("global").saveSkill({ ...input, slug: c.req.param("slug"), updatedBy: adminEmail(c.req.raw) ?? "local-development" }));
  });

  app.delete("/api/admin/skills/:slug", async (c) => {
    const deleted = await c.env.SKILL_HUB.getByName("global").deleteSkill(c.req.param("slug"));
    return deleted ? c.json({ deleted: true }) : c.json({ error: "Skill not found" }, 404);
  });

  app.post("/api/admin/skills/:slug/command", async (c) => {
    const input = await c.req.json<{ command?: string }>();
    if (!input.command?.trim()) return c.json({ error: "command is required" }, 400);
    return c.json(await c.env.SKILL_HUB.getByName("global").runSkillCommand(c.req.param("slug"), input.command, "content"));
  });

  app.get("/api/admin/computer", async (c) => c.json({ root: "/workspace/skills", entries: await c.env.SKILL_HUB.getByName("global").listComputerFiles() }));

  app.get("/api/admin/computer/file", async (c) => {
    const path = c.req.query("path");
    return path ? c.json(await c.env.SKILL_HUB.getByName("global").readComputerFile(path)) : c.json({ error: "path is required" }, 400);
  });
}
