import type { WorkspaceMessage } from "./chat";

export interface Lead {
  id: string; workspaceId: string; name: string; email: string; company: string | null; intent: string;
  status: "new" | "reviewing" | "scheduled" | "closed"; workspaceStatus: "active" | "archived";
  summary: string | null; assessment: Record<string, unknown> | null; createdAt: string; updatedAt: string;
}

export interface WorkspaceParticipant {
  type: "visitor" | "owner" | "agent"; name: string; email: string | null; online?: boolean;
  lastSeenAt?: string | null; status?: "invited" | "email-failed" | "joined" | "available";
}

export interface WorkspaceSnapshot {
  workspaceId: string; status: "active" | "archived"; participants: WorkspaceParticipant[];
  messages: WorkspaceMessage[]; bookingProfile?: { name: string; email: string; topic: string };
}

export interface AdminWorkspaceSummary {
  id: string; title: string; purpose: string; kind: "managed" | "visitor"; status: "active" | "archived";
  updatedAt: string; visitorName?: string; visitorEmail?: string; guestStatus?: "invited" | "email-failed" | "joined";
  guestOnline?: boolean; ownerOnline?: boolean;
}

export interface WorkspaceCapabilities {
  portfolioRead: boolean; blogRead: boolean; consultation: boolean; webSearch: boolean;
  scheduling: boolean; skillSlugs: string[];
}
