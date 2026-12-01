import { WorkerEntrypoint } from "cloudflare:workers";
import {
  createBookingAttempt,
  createSlot,
  listCalendar,
  listOpenSlots,
  rescheduleSlot,
} from "../data/calendar";
import {
  claimOrchestratorInvitation,
  completeOrchestratorInvitation,
} from "../data/orchestrator-invitations";
import {
  cancelConsultation,
  sendConsultationBookingNotifications,
} from "../features/consultations/service";
import type {
  PortfolioBookingInput,
  PortfolioBookingReceipt,
  PortfolioCalendarAction,
  PortfolioInvitationClaim,
  PortfolioCalendarResult,
  PortfolioSearchInput,
  PortfolioSearchResult,
} from "./portfolio-contracts";
import {
  portfolioServiceRequiredText as requiredText,
  searchPublishedPortfolio,
} from "./portfolio-search";

const bookingInput = (value: PortfolioBookingInput): PortfolioBookingInput => ({
  slotId: requiredText(value?.slotId, "slotId", 200),
  workspaceId: requiredText(value?.workspaceId, "workspaceId", 160),
  requesterId: requiredText(value?.requesterId, "requesterId", 200),
  requesterName: requiredText(value?.requesterName, "requesterName", 120),
  requesterEmail: requiredText(value?.requesterEmail, "requesterEmail", 254),
  topic: requiredText(value?.topic, "topic", 1_000),
  idempotencyKey: requiredText(value?.idempotencyKey, "idempotencyKey", 200),
});

const calendarAction = (value: PortfolioCalendarAction): PortfolioCalendarAction => {
  if (typeof value !== "object" || value === null) throw new Error("calendar action is required");
  if (value.action === "list") return { action: "list" };
  if (value.action === "create") {
    return {
      action: "create",
      startsAt: requiredText(value.startsAt, "startsAt", 100),
      endsAt: requiredText(value.endsAt, "endsAt", 100),
    };
  }
  if (value.action === "reschedule") {
    return {
      action: "reschedule",
      slotId: requiredText(value.slotId, "slotId", 200),
      startsAt: requiredText(value.startsAt, "startsAt", 100),
      endsAt: requiredText(value.endsAt, "endsAt", 100),
    };
  }
  if (value.action === "cancel") {
    return { action: "cancel", slotId: requiredText(value.slotId, "slotId", 200) };
  }
  throw new Error("calendar action is unsupported");
};

/** Internal named entrypoint used only through the Agent Orchestrator service binding. */
export class PortfolioService extends WorkerEntrypoint<Env> {
  async claimPersistentChatInvitation(input: {
    token: string;
    email: string;
  }): Promise<PortfolioInvitationClaim> {
    const invitation = await claimOrchestratorInvitation(
      this.env.DB,
      requiredText(input?.token, "token", 100),
      requiredText(input?.email, "email", 254),
    );
    return { ...invitation, status: invitation.status === "completed" ? "completed" : "claiming" };
  }

  async completePersistentChatInvitation(input: {
    token: string;
    email: string;
    workspaceId: string;
  }): Promise<void> {
    await completeOrchestratorInvitation(this.env.DB, {
      token: requiredText(input?.token, "token", 100),
      email: requiredText(input?.email, "email", 254),
      workspaceId: requiredText(input?.workspaceId, "workspaceId", 160),
    });
  }

  searchPortfolio(input: PortfolioSearchInput): Promise<PortfolioSearchResult[]> {
    return searchPublishedPortfolio(this.env.DB, input);
  }

  listConsultationTimes() {
    return listOpenSlots(this.env.DB);
  }

  async bookConsultation(rawInput: PortfolioBookingInput): Promise<PortfolioBookingReceipt> {
    const input = bookingInput(rawInput);
    const attempt = await createBookingAttempt(this.env.DB, {
      slotId: input.slotId,
      workspaceId: input.workspaceId,
      name: input.requesterName,
      email: input.requesterEmail,
      topic: input.topic,
      requestId: input.idempotencyKey,
    });
    const booking = attempt.booking;
    const email = attempt.created
      ? await sendConsultationBookingNotifications(this.env, booking)
      : { owner: "not-repeated" as const, visitor: "not-repeated" as const };
    return {
      booking,
      meetingUrl: this.env.MEETING_URL,
      calendarUrl: `${this.env.PUBLIC_URL}/api/calendar/bookings/${encodeURIComponent(booking.id)}/calendar.ics`,
      email,
    };
  }

  async manageConsultationCalendar(
    rawAction: PortfolioCalendarAction,
  ): Promise<PortfolioCalendarResult> {
    const action = calendarAction(rawAction);
    if (action.action === "list") {
      return { action: "list", calendar: await listCalendar(this.env.DB) };
    }
    if (action.action === "create") {
      return {
        action: "create",
        slot: await createSlot(this.env.DB, action.startsAt, action.endsAt),
      };
    }
    if (action.action === "reschedule") {
      return {
        action: "reschedule",
        slot: await rescheduleSlot(this.env.DB, action.slotId, action.startsAt, action.endsAt),
      };
    }
    const cancellation = await cancelConsultation(this.env, action.slotId);
    if (!cancellation) throw new Error("The calendar slot is missing, cancelled, or changed");
    return { action: "cancel", cancellation };
  }
}
