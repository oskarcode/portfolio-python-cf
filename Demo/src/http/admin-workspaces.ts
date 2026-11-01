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

export function registerAdminWorkspacesRoutes(app: Hono<{ Bindings: Env }>) {
  app.get("/api/admin/me", (c) => c.json({ email: adminEmail(c.req.raw) ?? "local-development" }));

  app.get("/api/admin/leads", async (c) => c.json({ leads: await listLeads(c.env.DB) }));

  app.get("/api/admin/workspaces", async (c) => c.json({ workspaces: await listAdminWorkspaces(c.env.DB) }));

  app.post("/api/admin/workspaces", async (c) => {
    const input = await c.req.json<{ title: string; purpose: string; guestEmail?: string; guestName?: string }>();
    const skillHub = c.env.SKILL_HUB.getByName("global");
    const skills = await skillHub.listSkills();
    const workspace = await createAdminWorkspace(c.env.DB, {
      ...input,
      capabilities: { portfolioRead: true, blogRead: true, consultation: true, webSearch: true, scheduling: true, skillSlugs: skills.filter((skill: SkillSummary) => skill.enabled).map((skill: SkillSummary) => skill.slug) },
    });
    let invitationEmail: "not-requested" | "sent" | "failed" = "not-requested";
    if (workspace.visitorEmail && workspace.visitorName) {
      try {
        await sendWorkspaceInvitation(c.env, { email: workspace.visitorEmail, name: workspace.visitorName, workspaceTitle: workspace.title, purpose: workspace.purpose, workspaceId: workspace.id, origin: new URL(c.req.url).origin });
        await markWorkspaceInvitation(c.env.DB, workspace.id, "sent");
        invitationEmail = "sent";
      } catch (error) {
        invitationEmail = "failed";
        await markWorkspaceInvitation(c.env.DB, workspace.id, "failed");
        console.error(JSON.stringify({ event: "workspace_invitation_failed", workspaceId: workspace.id, error: error instanceof Error ? error.message : String(error) }));
      }
    }
    return c.json({ ...workspace, invitationEmail }, 201);
  });

  app.post("/api/admin/workspaces/:id/invite", async (c) => {
    const workspaceId = c.req.param("id");
    const workspace = await managedWorkspace(c.env.DB, workspaceId);
    if (!workspace) return c.json({ error: "Only admin-created workspaces support email invitations" }, 400);
    const input = await c.req.json<{ email?: string; name?: string }>();
    if (!input.email) return c.json({ error: "Guest email is required" }, 400);
    const guest = await saveWorkspaceGuest(c.env.DB, workspaceId, input.email, input.name);
    try {
      await sendWorkspaceInvitation(c.env, { email: guest.email, name: guest.name, workspaceTitle: workspace.title, purpose: workspace.purpose, workspaceId, origin: new URL(c.req.url).origin });
      await markWorkspaceInvitation(c.env.DB, workspaceId, "sent");
      return c.json({ ...guest, invitationEmail: "sent" });
    } catch (error) {
      await markWorkspaceInvitation(c.env.DB, workspaceId, "failed");
      console.error(JSON.stringify({ event: "workspace_invitation_failed", workspaceId, error: error instanceof Error ? error.message : String(error) }));
      return c.json({ ...guest, invitationEmail: "failed" });
    }
  });

  app.get("/api/admin/workspaces/:id/capabilities", async (c) => c.json(await workspaceCapabilities(c.env.DB, c.req.param("id"))));

  app.put("/api/admin/workspaces/:id/capabilities", async (c) => {
    const workspaceId = c.req.param("id");
    const input = await c.req.json<WorkspaceCapabilities>();
    return c.json(await saveWorkspaceCapabilities(c.env.DB, workspaceId, {
      portfolioRead: input.portfolioRead === true, blogRead: input.blogRead === true, consultation: input.consultation === true,
      webSearch: input.webSearch === true, scheduling: input.scheduling === true,
      skillSlugs: Array.isArray(input.skillSlugs) ? input.skillSlugs.filter((slug): slug is string => typeof slug === "string") : [],
    }));
  });

  app.patch("/api/admin/leads/:id", async (c) => {
    const input = await c.req.json<{ status?: Lead["status"] }>();
    if (!input.status || !["new", "reviewing", "scheduled", "closed"].includes(input.status)) return c.json({ error: "Invalid status" }, 400);
    await updateLeadStatus(c.env.DB, c.req.param("id"), input.status);
    return c.json({ ok: true });
  });

  app.get("/api/admin/workspaces/:id", async (c) => {
    const workspaceId = c.req.param("id");
    const loaded = await loadWorkspaceSnapshot(c.env, workspaceId, { actor: "owner", ownerEmail: adminEmail(c.req.raw), managedHistory: true });
    if (!loaded) return c.json({ error: "Workspace not found" }, 404);
    const { bookingProfile: _bookingProfile, ...snapshot } = loaded.snapshot;
    return c.json(snapshot);
  });

  app.post("/api/admin/workspaces/:id/messages", async (c) => {
    const input = await c.req.json<{ message?: string; recipient?: "visitor" | "agent"; requestId?: string }>();
    if (!input.message?.trim()) return c.json({ error: "message is required" }, 400);
    if (input.recipient !== "visitor" && input.recipient !== "agent") return c.json({ error: "recipient must be visitor or agent" }, 400);
    const workspaceId = c.req.param("id");
    const managed = await managedWorkspace(c.env.DB, workspaceId);
    const stub = c.env.PORTFOLIO_SESSION.getByName(workspaceId);
    if (managed) {
      if (input.recipient === "visitor") {
        if (!(await workspaceGuest(c.env.DB, workspaceId))) return c.json({ error: "This workspace has no invited guest" }, 400);
        await stub.sendHumanMessage(input.message, "owner", "Oskar Ablimit");
        return c.json({ delivered: true, recipient: "visitor" });
      }
      return c.json({ delivered: true, recipient: "agent", ...await stub.chat(input.message, input.requestId ?? crypto.randomUUID(), true, "Oskar Ablimit", "owner") });
    }
    const lead = await workspaceRecord(c.env.DB, workspaceId);
    if (!lead) return c.json({ error: "Workspace not found" }, 404);
    if (input.recipient === "visitor") {
      await stub.sendHumanMessage(input.message, "owner", "Oskar Ablimit");
      return c.json({ delivered: true, recipient: "visitor" });
    }
    return c.json({
      delivered: true,
      recipient: "agent",
      ...await stub.chat(input.message, input.requestId ?? crypto.randomUUID(), true, "Oskar Ablimit", "owner"),
    });
  });

  app.delete("/api/admin/workspaces/:id", async (c) => {
    const workspaceId = c.req.param("id");
    const [managed, lead] = await Promise.all([managedWorkspace(c.env.DB, workspaceId), workspaceRecord(c.env.DB, workspaceId)]);
    if (!managed && !lead) return c.json({ error: "Workspace not found" }, 404);

    // Delete durable state first. If that fails, retain the catalog record so the owner can retry.
    await c.env.PORTFOLIO_SESSION.getByName(workspaceId).deleteWorkspace();
    if (managed) await deleteManagedWorkspaceRecord(c.env.DB, workspaceId);
    else await deleteWorkspaceRecord(c.env.DB, workspaceId);
    return c.body(null, 204);
  });
}
