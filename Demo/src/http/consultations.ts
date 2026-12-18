// Application ownership: public consultation slot listing, booking, and .ics calendar downloads.
import type { Hono } from "hono";
import { bookingIcs } from "../calendar/ics";
import { getBooking, listOpenSlots } from "../data/calendar";
import { createConsultationBooking, sendConsultationBookingNotifications } from "../features/consultations/service";

export function registerConsultationsRoutes(app: Hono<{ Bindings: Env }>) {
  app.get("/api/calendar/slots", async (c) => c.json({ slots: await listOpenSlots(c.env.DB) }));

  app.get("/api/calendar/bookings/:id/calendar.ics", async (c) => {
    const id = c.req.param("id");
    if (!id) return c.json({ error: "Booking not found" }, 404);
    const value = await getBooking(c.env.DB, id);
    if (!value || value.status !== "confirmed") return c.json({ error: "Booking not found" }, 404);
    return new Response(bookingIcs(value, c.env.MEETING_URL), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="oskar-consultation-${value.id}.ics"`,
      },
    });
  });

  app.post("/api/calendar/bookings", async (c) => {
    const input = await c.req.json<{
      slotId?: string;
      name?: string;
      email?: string;
      topic?: string;
    }>();
    if (!input.slotId) {
      return c.json({ error: "A consultation time slot is required" }, 400);
    }
    if (
      !input.name?.trim() ||
      !input.email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/) ||
      !input.topic?.trim()
    ) {
      return c.json({ error: "Contact details (name, email, topic) and a consultation time are required" }, 400);
    }
    try {
      const value = await createConsultationBooking(c.env.DB, {
        slotId: input.slotId,
        name: input.name.trim(),
        email: input.email.trim(),
        topic: input.topic.trim(),
      });
      const calendarUrl = `/api/calendar/bookings/${value.id}/calendar.ics`;
      c.executionCtx.waitUntil(
        sendConsultationBookingNotifications(c.env, value, new URL(c.req.url).origin).then(() => undefined),
      );
      return c.json({ booking: value, calendarUrl, meetingUrl: c.env.MEETING_URL }, 201);
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : "Could not book that consultation slot" },
        409,
      );
    }
  });
}
