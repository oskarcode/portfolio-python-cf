import type { CalendarBooking, CalendarSlot } from "../shared/calendar";
import type { ChatMessage } from "../shared/chat";

export type PortfolioSearchType = "all" | "section" | "article";

export interface PortfolioSearchInput {
  query: string;
  type?: PortfolioSearchType;
  limit?: number;
}

export interface PortfolioSearchResult {
  id: string;
  type: "section" | "article";
  title: string;
  summary: string;
  details: string;
  url: string;
  updatedAt: string;
}

export interface PortfolioBookingInput {
  slotId: string;
  workspaceId: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  topic: string;
  idempotencyKey: string;
}

export interface PortfolioInvitationClaim {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  company: string | null;
  intent: string;
  transcript: readonly ChatMessage[];
  status: "claiming" | "completed";
  expiresAt: string;
}

export interface PortfolioBookingReceipt {
  booking: CalendarBooking;
  meetingUrl: string;
  calendarUrl: string;
  email: {
    owner: "sent" | "failed" | "not-repeated";
    visitor: "sent" | "failed" | "not-repeated";
  };
}

export type PortfolioCalendarAction =
  | { action: "list" }
  | { action: "create"; startsAt: string; endsAt: string }
  | { action: "reschedule"; slotId: string; startsAt: string; endsAt: string }
  | { action: "cancel"; slotId: string };

export type PortfolioCalendarResult =
  | { action: "list"; calendar: { slots: CalendarSlot[]; bookings: CalendarBooking[] } }
  | { action: "create" | "reschedule"; slot: CalendarSlot }
  | {
      action: "cancel";
      cancellation: {
        cancelled: true;
        bookingId: string | null;
        cancellationEmail: "not-needed" | "sent" | "failed";
      };
    };
