import { describe, expect, it } from "vitest";
import { projectWorkspaceSnapshot } from "../src/features/workspaces/snapshot";

const offlinePresence = { owner: null, visitor: null };

describe("workspace snapshot projection", () => {
  it("projects verified visitor workspaces without changing booking identity", () => {
    const snapshot = projectWorkspaceSnapshot({
      workspaceId: "visitor-1",
      lead: { id: "lead-1", workspaceId: "visitor-1", name: "Ada", email: "ada@example.com", company: null, intent: "Architecture", status: "new", workspaceStatus: "active", summary: null, assessment: null, createdAt: "2030-01-01", updatedAt: "2030-01-01" },
      managed: null, guest: null, presence: offlinePresence, messages: [], ownerActive: false,
      storedParticipants: [
        { type: "visitor", name: "Ada", email: "ada@example.com" },
        { type: "owner", name: "Oskar Ablimit", email: null },
        { type: "agent", name: "Portfolio Agent", email: null },
      ],
    });
    expect(snapshot.bookingProfile).toEqual({ name: "Ada", email: "ada@example.com", topic: "Architecture" });
    expect(snapshot.participants.map((participant) => participant.status)).toEqual(["joined", "joined", "available"]);
  });

  it("projects invitation failure without exposing management controls", () => {
    const snapshot = projectWorkspaceSnapshot({
      workspaceId: "managed-1", lead: null,
      managed: { id: "managed-1", title: "Advisory", purpose: "Cloud review", status: "active" },
      guest: { name: "Grace", email: "grace@example.com", invitationStatus: "failed", joinedAt: null },
      storedParticipants: [], presence: offlinePresence, messages: [],
    });
    expect(snapshot.participants[0]).toMatchObject({ name: "Grace", status: "email-failed", online: false });
    expect(snapshot.bookingProfile).toEqual({ name: "Grace", email: "grace@example.com", topic: "Cloud review" });
  });
});
