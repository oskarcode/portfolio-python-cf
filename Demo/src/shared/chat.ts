export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface Lead {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  company: string | null;
  intent: string;
  status: "new" | "reviewing" | "scheduled" | "closed";
  workspaceStatus: "active" | "archived";
  summary: string | null;
  assessment: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}
