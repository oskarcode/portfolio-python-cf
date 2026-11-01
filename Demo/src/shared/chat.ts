export interface ChatMessage { role: "user" | "assistant"; content: string; }

export interface WorkspaceMessage {
  id: number; sender: "visitor" | "owner" | "agent"; senderName: string;
  audience: "owner" | "visitor" | "agent" | "all"; content: string; timestamp: number;
}
