import type { WorkspaceParticipant, WorkspaceSnapshot } from "../../shared/workspaces";
import type { WorkspaceSnapshotInput } from "./contracts";

export const isRecentlyOnline = (value: string | null, now = Date.now()): boolean => value !== null && now - Date.parse(`${value.replace(" ", "T")}Z`) < 20_000;

export function projectWorkspaceSnapshot(input: WorkspaceSnapshotInput): WorkspaceSnapshot {
  const { workspaceId, lead, managed, guest, storedParticipants, presence, messages } = input;
  if (!lead && !managed) throw new Error("Workspace profile is required");
  const participants: WorkspaceParticipant[] = lead
    ? storedParticipants.map((participant) => ({
        ...participant,
        online: participant.type === "visitor" ? isRecentlyOnline(presence.visitor) : participant.type === "owner" ? Boolean(input.ownerActive) || isRecentlyOnline(presence.owner) : true,
        lastSeenAt: participant.type === "visitor" ? presence.visitor : participant.type === "owner" ? presence.owner : null,
        status: participant.type === "agent" ? "available" : "joined",
      }))
    : [
        ...(guest ? [{ type: "visitor" as const, name: guest.name, email: guest.email, online: isRecentlyOnline(presence.visitor), lastSeenAt: presence.visitor, status: guest.joinedAt ? "joined" as const : guest.invitationStatus === "failed" ? "email-failed" as const : "invited" as const }] : []),
        { type: "owner", name: "Oskar Ablimit", email: input.ownerEmail ?? null, online: Boolean(input.ownerActive) || isRecentlyOnline(presence.owner), lastSeenAt: presence.owner, status: "joined" },
        { type: "agent", name: "Portfolio Agent", email: null, online: true, lastSeenAt: null, status: "available" },
      ];
  return {
    workspaceId,
    status: lead?.workspaceStatus ?? managed!.status,
    participants,
    messages,
    bookingProfile: lead ? { name: lead.name, email: lead.email, topic: lead.intent } : guest ? { name: guest.name, email: guest.email, topic: managed!.purpose } : undefined,
  };
}
