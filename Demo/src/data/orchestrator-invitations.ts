import type { ChatMessage } from "../shared/chat";

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;
const MAX_TRANSCRIPT_MESSAGES = 40;
const MAX_MESSAGE_CHARACTERS = 4_000;
const MAX_TRANSCRIPT_CHARACTERS = 32_000;

interface InvitationRow {
  id: string;
  workspace_id: string;
  email: string;
  name: string;
  company: string | null;
  intent: string;
  transcript_json: string;
  status: "pending" | "claiming" | "completed";
  claimed_email: string | null;
  expires_at: string;
}

export interface OrchestratorInvitation {
  readonly id: string;
  readonly workspaceId: string;
  readonly email: string;
  readonly name: string;
  readonly company: string | null;
  readonly intent: string;
  readonly transcript: readonly ChatMessage[];
  readonly status: InvitationRow["status"];
  readonly expiresAt: string;
}

export interface CreatedOrchestratorInvitation extends OrchestratorInvitation {
  readonly token: string;
}

const normalizedEmail = (value: string): string => {
  const email = value.trim().toLowerCase().slice(0, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) throw new Error("A valid email is required");
  return email;
};

const requiredText = (value: string, name: string, maximum: number): string => {
  const text = value.trim().slice(0, maximum);
  if (!text) throw new Error(`${name} is required`);
  return text;
};

/** Keep only the bounded visitor-visible conversation that may enter Agent Orchestrator. */
export const boundedInvitationTranscript = (value: readonly ChatMessage[]): ChatMessage[] => {
  const result: ChatMessage[] = [];
  let remaining = MAX_TRANSCRIPT_CHARACTERS;
  for (const message of value.slice(-MAX_TRANSCRIPT_MESSAGES)) {
    if (
      (message.role !== "user" && message.role !== "assistant") ||
      typeof message.content !== "string"
    )
      continue;
    const content = Array.from(message.content.trim())
      .slice(0, Math.min(MAX_MESSAGE_CHARACTERS, remaining))
      .join("");
    if (!content) continue;
    result.push({ role: message.role, content });
    remaining -= content.length;
    if (remaining <= 0) break;
  }
  return result;
};

const invitationToken = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/gu, "");
};

const tokenHash = async (token: string): Promise<string> => {
  if (!/^[A-Za-z0-9_-]{43}$/u.test(token)) throw new Error("Invitation is invalid or expired");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const invitation = (row: InvitationRow): OrchestratorInvitation => ({
  id: row.id,
  workspaceId: row.workspace_id,
  email: row.email,
  name: row.name,
  company: row.company,
  intent: row.intent,
  transcript: boundedInvitationTranscript(JSON.parse(row.transcript_json) as ChatMessage[]),
  status: row.status,
  expiresAt: row.expires_at,
});

export async function createOrchestratorInvitation(
  db: D1Database,
  input: {
    readonly name: string;
    readonly email: string;
    readonly company?: string;
    readonly intent: string;
    readonly transcript: readonly ChatMessage[];
  },
): Promise<CreatedOrchestratorInvitation> {
  const email = normalizedEmail(input.email);
  const recent = await db
    .prepare(
      `SELECT id FROM orchestrator_chat_invitations
       WHERE email = ? AND status IN ('pending', 'claiming')
         AND datetime(expires_at) > datetime('now')
         AND datetime(created_at) > datetime('now', '-10 minutes')
       LIMIT 1`,
    )
    .bind(email)
    .first();
  if (recent)
    throw new Error("A sign-in invitation was already sent recently. Please check your email.");

  const token = invitationToken();
  const now = new Date();
  const row: InvitationRow = {
    id: crypto.randomUUID(),
    workspace_id: crypto.randomUUID(),
    email,
    name: requiredText(input.name, "name", 120),
    company: input.company?.trim().slice(0, 160) || null,
    intent: requiredText(input.intent, "intent", 1_000),
    transcript_json: JSON.stringify(boundedInvitationTranscript(input.transcript)),
    status: "pending",
    claimed_email: null,
    expires_at: new Date(now.valueOf() + INVITATION_LIFETIME_MS).toISOString(),
  };
  await db
    .prepare(
      `INSERT INTO orchestrator_chat_invitations
        (id, workspace_id, token_hash, email, name, company, intent, transcript_json, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    )
    .bind(
      row.id,
      row.workspace_id,
      await tokenHash(token),
      row.email,
      row.name,
      row.company,
      row.intent,
      row.transcript_json,
      now.toISOString(),
      row.expires_at,
    )
    .run();
  return { ...invitation(row), token };
}

export async function claimOrchestratorInvitation(
  db: D1Database,
  rawToken: string,
  rawEmail: string,
): Promise<OrchestratorInvitation> {
  const email = normalizedEmail(rawEmail);
  const hash = await tokenHash(rawToken);
  const row = await db
    .prepare(
      `SELECT id, workspace_id, email, name, company, intent, transcript_json, status, claimed_email, expires_at
       FROM orchestrator_chat_invitations WHERE token_hash = ?`,
    )
    .bind(hash)
    .first<InvitationRow>();
  if (!row || row.email !== email || Date.parse(row.expires_at) <= Date.now()) {
    throw new Error("Invitation is invalid or expired");
  }
  if (row.status === "completed") return invitation(row);
  if (row.claimed_email !== null && row.claimed_email !== email) {
    throw new Error("Invitation is invalid or expired");
  }
  await db
    .prepare(
      `UPDATE orchestrator_chat_invitations
       SET status = 'claiming', claimed_email = ?, claimed_at = COALESCE(claimed_at, ?)
       WHERE id = ? AND status IN ('pending', 'claiming')`,
    )
    .bind(email, new Date().toISOString(), row.id)
    .run();
  return invitation({ ...row, status: "claiming", claimed_email: email });
}

export async function completeOrchestratorInvitation(
  db: D1Database,
  input: { readonly token: string; readonly email: string; readonly workspaceId: string },
): Promise<void> {
  const email = normalizedEmail(input.email);
  const result = await db
    .prepare(
      `UPDATE orchestrator_chat_invitations
       SET status = 'completed', transcript_json = '[]', completed_at = COALESCE(completed_at, ?)
       WHERE token_hash = ? AND email = ? AND claimed_email = ? AND workspace_id = ?
         AND status IN ('claiming', 'completed')`,
    )
    .bind(new Date().toISOString(), await tokenHash(input.token), email, email, input.workspaceId)
    .run();
  if (result.meta.changes === 0) throw new Error("Invitation could not be completed");
}
