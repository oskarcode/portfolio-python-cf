import { Type } from "@earendil-works/pi-ai";
import { defineTool } from "@earendil-works/pi-durable";
import { createSlot, listCalendar, listOpenSlots, rescheduleSlot } from "../../data/calendar";
import { cancelConsultation, createConsultationBooking, createWorkspaceConsultationBooking, sendConsultationBookingNotifications } from "../../features/consultations/service";
import { toolOutput as output } from "./shared";

export function createVisitorConsultationTools(env: Pick<Env, "DB" | "NOTIFICATION_EMAIL" | "PUBLIC_URL" | "MEETING_URL">) {
  return [
    defineTool({ name: "list_consultation_times", description: "List Oskar's currently open consultation times. Times are UTC ISO timestamps; explain them clearly to the visitor.", parameters: Type.Object({}), replay: "safe", execute: async () => output(await listOpenSlots(env.DB)) }),
    defineTool({
      name: "book_consultation", description: "Book one open consultation time only after the visitor explicitly chooses the exact time. In a persistent workspace, use the verified handoff name, email, intent/topic, and workspaceId supplied in system context instead of asking for them again. Never guess or invent missing values.",
      parameters: Type.Object({ slotId: Type.String(), name: Type.String(), email: Type.String(), topic: Type.String(), workspaceId: Type.Optional(Type.String()) }),
      execute: async (args) => {
        const value = await createConsultationBooking(env.DB, args);
        const notifications = await sendConsultationBookingNotifications(env, value);
        return output({ booking: value, meetingUrl: env.MEETING_URL, calendarUrl: `/api/calendar/bookings/${value.id}/calendar.ics`, confirmationEmail: notifications.visitor, reminder: "The calendar download includes the Google Meet link and a 24-hour reminder." });
      },
    }),
  ] as const;
}

export function createOwnerConsultationTools(env: Pick<Env, "DB" | "NOTIFICATION_EMAIL" | "PUBLIC_URL" | "MEETING_URL">, workspaceId: string) {
  return [
    defineTool({ name: "admin_list_calendar", description: "List upcoming consultation availability and confirmed bookings, including visitor details. This is private owner-only calendar data.", parameters: Type.Object({}), replay: "safe", execute: async () => output(await listCalendar(env.DB)) }),
    defineTool({ name: "admin_create_calendar_slot", description: "Add one bookable consultation time after Oskar confirms the exact start and end. Use ISO 8601 timestamps with an explicit timezone. This creates availability only; it does not confirm a booking or send an invitation.", parameters: Type.Object({ startsAt: Type.String(), endsAt: Type.String() }), execute: async ({ startsAt, endsAt }) => output(await createSlot(env.DB, startsAt, endsAt)) }),
    defineTool({
      name: "admin_book_consultation_for_workspace", description: "Book one open consultation slot for the server-verified guest in this persistent workspace after Oskar and the guest have explicitly confirmed the exact time. Call admin_list_calendar first and use the exact slot ID. The workspace and guest identity are bound by the server, never supplied by the model. This immediately confirms the booking and sends notifications.",
      parameters: Type.Object({ slotId: Type.String(), topic: Type.Optional(Type.String()) }),
      execute: async (args) => {
        const value = await createWorkspaceConsultationBooking(env.DB, { ...args, workspaceId });
        const notifications = await sendConsultationBookingNotifications(env, value);
        return output({ booking: value, meetingUrl: env.MEETING_URL, calendarUrl: `/api/calendar/bookings/${value.id}/calendar.ics`, confirmationEmail: notifications.visitor, ownerNotification: notifications.owner, reminder: "The calendar download includes the Google Meet link and a 24-hour reminder." });
      },
    }),
    defineTool({ name: "admin_reschedule_calendar_slot", description: "Move one open consultation time after Oskar confirms the slot ID and exact replacement time. Booked and cancelled slots cannot be changed. This writes immediately.", parameters: Type.Object({ slotId: Type.String(), startsAt: Type.String(), endsAt: Type.String() }), execute: async ({ slotId, startsAt, endsAt }) => output(await rescheduleSlot(env.DB, slotId, startsAt, endsAt)) }),
    defineTool({
      name: "admin_cancel_calendar_slot", description: "Cancel one open consultation time or confirmed booking after Oskar explicitly confirms the exact slot. Cancelling a confirmed booking also emails the visitor and retains the cancelled record for audit history. This writes immediately.", parameters: Type.Object({ slotId: Type.String() }),
      execute: async ({ slotId }) => { const cancellation = await cancelConsultation(env, slotId); if (!cancellation) throw new Error("That calendar slot is already cancelled, missing, or changed before cancellation."); return output({ ...cancellation, slotId }); },
    }),
  ] as const;
}
