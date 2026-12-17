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

export function registerConsultationsRoutes(app: Hono<{ Bindings: Env }>) {
  app.get("/api/calendar/slots", async (c) => c.json({ slots: await listOpenSlots(c.env.DB) }));

  app.get("/api/calendar/bookings/:id/calendar.ics", async (c) => {
    const id = c.req.param("id");
    if (!id) return c.json({ error: "Booking not found" }, 404);
    const value = await getBooking(c.env.DB, id);
    if (!value || value.status !== "confirmed") return c.json({ error: "Booking not found" }, 404);
    return new Response(bookingIcs(value, c.env.MEETING_URL), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="oskar-consultation-${value.id}.ics"` } });
  });

  app.post("/api/calendar/bookings", async (c) => {
    const input = await c.req.json<{
      slotId?: string;
      workspaceId?: string;
      name?: string;
      email?: string;
      topic?: string;
    }>();
    if (!input.slotId) {
      return c.json({ error: "A consultation time slot is required" }, 400);
    }
    let profile: { name: string; email: string; topic: string } | null = null;
    if (input.workspaceId) {
      const [lead, managed, guest] = await Promise.all([
        workspaceRecord(c.env.DB, input.workspaceId),
        managedWorkspace(c.env.DB, input.workspaceId),
        workspaceGuest(c.env.DB, input.workspaceId),
      ]);
      profile = lead
        ? { name: lead.name, email: lead.email, topic: lead.intent }
        : managed && guest
          ? { name: guest.name, email: guest.email, topic: managed.purpose }
          : null;
      if (!profile) return c.json({ error: "Workspace not found" }, 404);
    } else if (
      input.name?.trim() &&
      input.email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/) &&
      input.topic?.trim()
    ) {
      profile = {
        name: input.name.trim(),
        email: input.email.trim(),
        topic: input.topic.trim(),
      };
    } else {
      return c.json({ error: "Contact details (name, email, topic) and a consultation time are required" }, 400);
    }
    try {
      const value = await createConsultationBooking(c.env.DB, {
        slotId: input.slotId,
        workspaceId: input.workspaceId,
        ...profile,
      });
      const calendarUrl = `/api/calendar/bookings/${value.id}/calendar.ics`;
      if (input.workspaceId) {
        const confirmation = bookingConfirmationMessage(value, c.env.MEETING_URL);
        await c.env.PORTFOLIO_SESSION.getByName(input.workspaceId).recordAgentMessage(confirmation).catch((error: unknown) => {
          console.error(JSON.stringify({ event: "booking_transcript_write_failed", bookingId: value.id, workspaceId: input.workspaceId, error: error instanceof Error ? error.message : String(error) }));
        });
      }
      c.executionCtx.waitUntil(sendConsultationBookingNotifications(c.env, value, new URL(c.req.url).origin).then(() => undefined));
      return c.json({ booking: value, calendarUrl, meetingUrl: c.env.MEETING_URL }, 201);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Could not book this time" }, 409);
    }
  });
}
