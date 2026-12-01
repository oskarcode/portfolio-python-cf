CREATE TABLE orchestrator_chat_invitations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  company TEXT,
  intent TEXT NOT NULL,
  transcript_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'claiming', 'completed')),
  claimed_email TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  claimed_at TEXT,
  completed_at TEXT
);

CREATE INDEX idx_orchestrator_chat_invitations_email
  ON orchestrator_chat_invitations(email, status, created_at);
