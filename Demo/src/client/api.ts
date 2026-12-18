// Application ownership: Typed browser HTTP client for public portfolio, inquiry, and admin calendar APIs.
import type { BlogPost, CalendarBooking, CalendarSlot, ChatMessage, SiteSection } from "../shared/types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  if (response.status === 204) return undefined as T;
  const body = (await response.json()) as T & { error?: string; detail?: string };
  if (!response.ok) throw new Error(body.detail ?? body.error ?? `Request failed (${response.status})`);
  return body;
}

export const api = {
  content: () => request<{ sections: SiteSection[] }>("/api/content"),
  posts: () => request<{ posts: BlogPost[] }>("/api/blog"),
  post: (slug: string) => request<BlogPost>(`/api/blog/${encodeURIComponent(slug)}`),
  chat: (messages: ChatMessage[]) => request<{ answer: string }>("/api/chat", { method: "POST", body: JSON.stringify({ messages }) }),
  calendarSlots: () => request<{ slots: CalendarSlot[] }>("/api/calendar/slots"),
  bookCalendarSlot: (input: { slotId: string; name: string; email: string; topic: string }) =>
    request<{ booking: CalendarBooking; calendarUrl: string; meetingUrl: string }>("/api/calendar/bookings", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  submitInquiry: (input: { name: string; email: string; company?: string; message: string; transcript?: ChatMessage[] }) =>
    request<{ ok: boolean; leadId: string; forwarded?: boolean }>("/api/inquiries", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  adminCalendar: () => request<{ slots: CalendarSlot[]; bookings: CalendarBooking[] }>("/api/admin/calendar"),
  createCalendarSlot: (startsAt: string, endsAt: string) =>
    request<CalendarSlot>("/api/admin/calendar/slots", { method: "POST", body: JSON.stringify({ startsAt, endsAt }) }),
  cancelCalendarSlot: (id: string) =>
    request<{ cancelled: boolean; bookingId: string | null; cancellationEmail: "not-needed" | "sent" | "failed" }>(
      `/api/admin/calendar/slots/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    ),
};
