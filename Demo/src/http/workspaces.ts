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

export function registerWorkspacesRoutes(app: Hono<{ Bindings: Env }>) {
  app.get("/api/workspaces/:id", async (c) => {
    const workspaceId = c.req.param("id");
    const loaded = await loadWorkspaceSnapshot(c.env, workspaceId, { actor: "visitor" });
    if (!loaded) return c.json({ error: "Workspace not found" }, 404);
    if (await claimWorkspaceOnboarding(c.env.DB, workspaceId)) {
      c.executionCtx.waitUntil(loaded.stub.onboardInvitedGuest(loaded.lead?.name ?? loaded.guest!.name, loaded.lead?.intent ?? loaded.managed?.purpose).catch(async (error: unknown) => {
        await releaseWorkspaceOnboarding(c.env.DB, workspaceId);
        console.error(JSON.stringify({ event: "workspace_onboarding_failed", workspaceId, error: error instanceof Error ? error.message : String(error) }));
      }).then(() => undefined));
    }
    return c.json(loaded.snapshot);
  });

  app.post("/api/workspaces/:id/messages", async (c) => {
    const input = await c.req.json<{ message?: string; requestId?: string; recipient?: "owner" | "agent" }>();
    if (!input.message?.trim()) return c.json({ error: "message is required" }, 400);
    if (input.recipient !== "owner" && input.recipient !== "agent") return c.json({ error: "recipient must be owner or agent" }, 400);
    const workspaceId = c.req.param("id");
    const [lead, managed, guest] = await Promise.all([workspaceRecord(c.env.DB, workspaceId), managedWorkspace(c.env.DB, workspaceId), workspaceGuest(c.env.DB, workspaceId)]);
    const visitorName = lead?.name ?? (managed && guest ? guest.name : null);
    if (!visitorName) return c.json({ error: "Workspace not found" }, 404);
    const stub = c.env.PORTFOLIO_SESSION.getByName(workspaceId);
    if (input.recipient === "owner") {
      await stub.sendHumanMessage(input.message, "visitor", visitorName);
      return c.json({ delivered: true, recipient: "owner" });
    }
    return c.json({
      delivered: true,
      recipient: "agent",
      ...await stub.chat(input.message, input.requestId ?? crypto.randomUUID(), false, visitorName),
    });
  });
}
