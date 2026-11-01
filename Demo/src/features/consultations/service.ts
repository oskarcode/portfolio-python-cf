import { cancelSlot, createBooking } from "../../data/calendar";
import { notifyOwnerOfBooking, sendBookingCancellation, sendBookingConfirmation } from "../../platform/email";
import type { CalendarBooking } from "../../shared/calendar";

export type BookingNotificationResult = { owner: "sent" | "failed"; visitor: "sent" | "failed" };

export async function createConsultationBooking(db: D1Database, input: { slotId: string; workspaceId?: string | null; name: string; email: string; topic: string }): Promise<CalendarBooking> {
  return createBooking(db, input);
}

export async function sendConsultationBookingNotifications(env: Pick<Env, "NOTIFICATION_EMAIL" | "PUBLIC_URL" | "MEETING_URL">, value: CalendarBooking, origin: string = env.PUBLIC_URL): Promise<BookingNotificationResult> {
  const emailInput = { ...value, bookingId: value.id, origin, meetingUrl: env.MEETING_URL };
  const [owner, visitor] = await Promise.allSettled([notifyOwnerOfBooking(env, emailInput), sendBookingConfirmation(env, emailInput)]);
  if (owner.status === "rejected") console.error(JSON.stringify({ event: "booking_owner_notification_failed", bookingId: value.id, error: String(owner.reason) }));
  if (visitor.status === "rejected") console.error(JSON.stringify({ event: "booking_confirmation_failed", bookingId: value.id, error: String(visitor.reason) }));
  return { owner: owner.status === "fulfilled" ? "sent" : "failed", visitor: visitor.status === "fulfilled" ? "sent" : "failed" };
}

export async function cancelConsultation(env: Pick<Env, "DB" | "NOTIFICATION_EMAIL">, slotId: string): Promise<{ cancelled: true; bookingId: string | null; cancellationEmail: "not-needed" | "sent" | "failed" } | null> {
  const cancellation = await cancelSlot(env.DB, slotId);
  if (!cancellation) return null;
  let cancellationEmail: "not-needed" | "sent" | "failed" = "not-needed";
  if (cancellation.booking) {
    try { await sendBookingCancellation(env, cancellation.booking); cancellationEmail = "sent"; }
    catch (error) {
      cancellationEmail = "failed";
      console.error(JSON.stringify({ event: "booking_cancellation_email_failed", bookingId: cancellation.booking.id, error: error instanceof Error ? error.message : String(error) }));
    }
  }
  return { cancelled: true, bookingId: cancellation.booking?.id ?? null, cancellationEmail };
}

export function bookingConfirmationMessage(value: CalendarBooking, meetingUrl: string): string {
  const calendarUrl = `/api/calendar/bookings/${value.id}/calendar.ics`;
  return `**Your meeting is confirmed.**\n\n**When:** ${value.startsAt}\n\n**Topic:** ${value.topic}\n\nA confirmation email is being sent to **${value.email}**, and Oskar has been notified. [Join the Google Meet](${meetingUrl}) or [add the meeting to your calendar with a 24-hour reminder](${calendarUrl}).`;
}
