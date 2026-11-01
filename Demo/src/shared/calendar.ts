export interface CalendarSlot { id: string; startsAt: string; endsAt: string; status: "open" | "booked" | "cancelled"; }

export interface CalendarBooking {
  id: string; slotId: string; workspaceId: string | null; name: string; email: string; topic: string;
  status: "confirmed" | "cancelled"; startsAt: string; endsAt: string; createdAt: string;
}
