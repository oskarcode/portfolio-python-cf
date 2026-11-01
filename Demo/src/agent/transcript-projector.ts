import { AssistantEntry, defineEntry, UserEntry } from "@earendil-works/pi-durable";
import type { WorkspaceMessage } from "../shared/chat";
import { messageText } from "./harness";

export type WorkspaceMessageData = {
  text: string; sender: "visitor" | "owner" | "agent"; senderName: string;
  audience: "owner" | "visitor" | "agent" | "all"; timestamp: number;
};

export const WorkspaceMessageEntry = defineEntry<WorkspaceMessageData>("portfolio.workspace-message");
export const WorkspaceAgentRequestEntry = defineEntry<WorkspaceMessageData>("portfolio.agent-request");

type DurableEntry = Parameters<typeof WorkspaceMessageEntry.is>[0];

export function projectTranscriptEntries(entries: readonly DurableEntry[], now = Date.now()): WorkspaceMessage[] {
  const messages: WorkspaceMessage[] = [];
  for (const entry of entries) {
    if (WorkspaceMessageEntry.is(entry) || WorkspaceAgentRequestEntry.is(entry)) {
      const data = entry.data;
      if (WorkspaceAgentRequestEntry.is(entry) && data.sender === "agent") continue;
      messages.push({ id: entry.id, sender: data.sender, senderName: data.senderName, audience: data.audience, content: data.text, timestamp: data.timestamp });
    } else if (UserEntry.is(entry)) {
      const content = messageText(entry.model?.[0]?.content);
      const scheduled = content.startsWith("Scheduled instruction due now: ");
      messages.push({ id: entry.id, sender: scheduled ? "agent" : "visitor", senderName: scheduled ? "Scheduled task" : "Visitor", audience: "agent", content: scheduled ? content.slice("Scheduled instruction due now: ".length) : content, timestamp: Number(entry.model?.[0]?.timestamp ?? now) });
    } else if (AssistantEntry.is(entry)) {
      const content = messageText(entry.model?.[0]?.content);
      if (content.trim()) messages.push({ id: entry.id, sender: "agent", senderName: "Portfolio Agent", audience: "all", content, timestamp: Number(entry.model?.[0]?.timestamp ?? now) });
    }
  }
  return messages;
}
