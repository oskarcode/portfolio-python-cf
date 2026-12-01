import type { Hono } from "hono";
import { getPost, importMediumFeed, listPosts, savePost } from "../data/blog";
import { getSection, listSections, saveSection, archiveSection } from "../data/content";
import { createLead, deleteWorkspaceRecord, listLeads, updateLeadStatus, workspaceRecord } from "../data/leads";
import { anonymousChat } from "../agent/anonymous";
import type { BlogPost, ChatMessage, Lead, SiteSection, WorkspaceCapabilities } from "../shared/types";
import type { SaveSkillInput, SkillSummary } from "../shared/skills";
import { claimWorkspaceOnboarding, createAdminWorkspace, deleteManagedWorkspaceRecord, initializeWorkspaceCapabilities, listAdminWorkspaces, managedWorkspace, markWorkspaceInvitation, releaseWorkspaceOnboarding, saveWorkspaceCapabilities, saveWorkspaceGuest, workspaceCapabilities, workspaceGuest } from "../data/workspaces";
import { notifyOwnerOfHandoff, sendWorkspaceInvitation } from "../platform/email";
import { bookingIcs } from "../calendar/ics";
import { createSlot, getBooking, listCalendar, listOpenSlots } from "../data/calendar";
import { bookingConfirmationMessage, cancelConsultation, createConsultationBooking, sendConsultationBookingNotifications } from "../features/consultations/service";
import { getDraftDynamicBlog, getPublishedDynamicBlog } from "../data/dynamic-blogs";
import { renderDynamicBlog } from "../platform/dynamic-blog-runtime";
import { loadWorkspaceSnapshot } from "../features/workspaces/service";
import { adminEmail } from "./auth";

export function registerChatRoutes(app: Hono<{ Bindings: Env }>) {
  app.post("/api/chat", async (c) => {
    const input = await c.req.json<{ messages?: ChatMessage[] }>();
    if (!Array.isArray(input.messages) || input.messages.length === 0) return c.json({ error: "messages are required" }, 400);
    const messages = input.messages.filter((message): message is ChatMessage =>
      (message.role === "user" || message.role === "assistant") && typeof message.content === "string" && message.content.length <= 4_000,
    );
    if (messages.length === 0) return c.json({ error: "No valid messages" }, 400);
    if (messages.at(-1)?.role !== "user") return c.json({ error: "The latest anonymous message must come from the visitor" }, 400);
    return c.json({ answer: await anonymousChat(c.env, messages) });
  });

  app.post("/api/handoff", async (c) => {
    const input = await c.req.json<{
      name?: string; email?: string; company?: string; intent?: string; summary?: string;
      transcript?: ChatMessage[]; consent?: boolean;
    }>();
    if (input.consent !== true) return c.json({ error: "Consent is required" }, 400);
    if (!input.name?.trim() || !input.email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
      return c.json({ error: "A valid name and email are required" }, 400);
    }
    const workspaceId = crypto.randomUUID();
    const stub = c.env.PORTFOLIO_SESSION.getByName(workspaceId);
    const intent = input.intent ?? "Talk with Oskar";
    const lead = await createLead(c.env.DB, {
      workspaceId, name: input.name, email: input.email, company: input.company,
      intent, summary: input.summary,
    });
    const skillHub = c.env.SKILL_HUB.getByName("global");
    const defaultSkills = (await skillHub.listSkills()).filter((skill: SkillSummary) => skill.enabled).map((skill: SkillSummary) => skill.slug);
    await initializeWorkspaceCapabilities(c.env.DB, workspaceId, defaultSkills);
    const imported = await stub.initializeWorkspace(
      (input.transcript ?? []).filter((message): message is ChatMessage =>
        (message.role === "user" || message.role === "assistant") && typeof message.content === "string",
      ),
      input.name.trim(),
      intent,
    );
    await claimWorkspaceOnboarding(c.env.DB, workspaceId);
    c.executionCtx.waitUntil(notifyOwnerOfHandoff(c.env, {
      name: input.name,
      email: input.email,
      company: input.company,
      intent,
      workspaceId,
      origin: new URL(c.req.url).origin,
    }).catch((error: unknown) => console.error(JSON.stringify({
      event: "handoff_notification_failed",
      workspaceId,
      error: error instanceof Error ? error.message : String(error),
    }))));
    return c.json({ workspaceId, leadId: lead.id, answer: imported.answer }, 201);
  });
}
