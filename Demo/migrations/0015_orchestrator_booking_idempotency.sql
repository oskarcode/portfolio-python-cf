-- Agent Orchestrator retries reuse one booking instead of reserving or emailing twice.
ALTER TABLE calendar_bookings ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX idx_calendar_bookings_request_id
  ON calendar_bookings(request_id)
  WHERE request_id IS NOT NULL;
