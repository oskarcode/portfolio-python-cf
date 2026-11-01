import type { Lead, WorkspaceParticipant, WorkspaceSnapshot } from "../../shared/workspaces";
import type { WorkspaceMessage } from "../../shared/chat";
import type { WorkspaceGuest } from "../../data/workspaces";

export type ManagedWorkspace = { id: string; title: string; purpose: string; status: "active" | "archived" };
export type WorkspacePresence = Record<"owner" | "visitor", string | null>;
export type WorkspaceSnapshotInput = {
  workspaceId: string; lead: Lead | null; managed: ManagedWorkspace | null; guest: WorkspaceGuest | null;
  storedParticipants: WorkspaceParticipant[]; presence: WorkspacePresence; messages: WorkspaceMessage[];
  ownerEmail?: string | null; ownerActive?: boolean;
};
export type { WorkspaceSnapshot };
