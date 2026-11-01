import { workspaceParticipants, workspaceRecord } from "../../data/leads";
import { managedWorkspace, touchWorkspacePresence, workspaceGuest, workspacePresence } from "../../data/workspaces";
import { projectWorkspaceSnapshot } from "./snapshot";

export async function loadWorkspaceSnapshot(env: Pick<Env, "DB" | "PORTFOLIO_SESSION">, workspaceId: string, options: { actor: "visitor" | "owner"; ownerEmail?: string | null; managedHistory?: boolean }) {
  const [lead, managed, initialGuest] = await Promise.all([workspaceRecord(env.DB, workspaceId), managedWorkspace(env.DB, workspaceId), workspaceGuest(env.DB, workspaceId)]);
  if (!lead && !managed) return null;
  if (options.actor === "visitor" && !lead && !initialGuest) return null;
  await touchWorkspacePresence(env.DB, workspaceId, options.actor);
  const stub = env.PORTFOLIO_SESSION.getByName(workspaceId);
  const [presence, guest, storedParticipants, messages] = await Promise.all([
    workspacePresence(env.DB, workspaceId),
    managed ? workspaceGuest(env.DB, workspaceId) : Promise.resolve(null),
    lead ? workspaceParticipants(env.DB, workspaceId) : Promise.resolve([]),
    stub.history(options.managedHistory ?? false),
  ]);
  return { lead, managed, guest: guest ?? initialGuest, stub, snapshot: projectWorkspaceSnapshot({ workspaceId, lead, managed, guest: guest ?? initialGuest, storedParticipants, presence, messages, ownerEmail: options.ownerEmail, ownerActive: options.actor === "owner" }) };
}
