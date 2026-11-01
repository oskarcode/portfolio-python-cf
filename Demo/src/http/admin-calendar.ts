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

export function registerAdminCalendarRoutes(app: Hono<{ Bindings: Env }>) {
  app.get("/api/admin/calendar", async (c) => c.json(await listCalendar(c.env.DB)));

  app.post("/api/admin/calendar/slots", async (c) => {
    const input = await c.req.json<{ startsAt?: string; endsAt?: string }>();
    const starts = input.startsAt ? new Date(input.startsAt) : null;
    const ends = input.endsAt ? new Date(input.endsAt) : null;
    if (!starts || !ends || Number.isNaN(starts.valueOf()) || Number.isNaN(ends.valueOf()) || starts <= new Date() || ends <= starts || ends.valueOf() - starts.valueOf() > 8 * 60 * 60 * 1_000) return c.json({ error: "Choose a future start and an end no more than eight hours later" }, 400);
    try { return c.json(await createSlot(c.env.DB, starts.toISOString(), ends.toISOString()), 201); }
    catch (error) { return c.json({ error: error instanceof Error ? error.message : "Could not add this time" }, 409); }
  });

  app.delete("/api/admin/calendar/slots/:id", async (c) => {
    const cancellation = await cancelConsultation(c.env, c.req.param("id"));
    return cancellation ? c.json(cancellation) : c.json({ error: "That time is already cancelled, missing, or changed before cancellation" }, 409);
  });
}
