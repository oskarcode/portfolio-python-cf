// Application ownership: Minimal Access-protected admin view for consultation calendar plus Agent Orchestrator handoff links.
import { AdminCalendar } from "../components/AdminCalendar";

export function Admin() {
  return (
    <div className="admin-shell unified-admin">
      <aside className="admin-sidebar">
        <a className="brand" href="/">
          <span className="brand-mark">OA</span>
          <span>Admin</span>
        </a>
        <nav>
          <a className="active" href="/admin/calendar">Consultation calendar</a>
          <a href="https://agents.oskarcode.com" target="_blank" rel="noreferrer">
            Agent Orchestrator ↗
          </a>
        </nav>
        <a className="admin-view-site" href="/">View website ↗</a>
      </aside>
      <main className="admin-main">
        <header>
          <div>
            <span className="eyebrow">PORTFOLIO ADMIN</span>
            <h1>Consultation calendar</h1>
            <p>
              Content editing, dynamic blog publishing, and consulting workspaces are managed in{" "}
              <a href="https://agents.oskarcode.com" target="_blank" rel="noreferrer">
                Agent Orchestrator
              </a>{" "}
              (via the Portfolio Admin MCP portal).
            </p>
          </div>
          <span className="admin-auth">Cloudflare Access</span>
        </header>
        <AdminCalendar />
      </main>
    </div>
  );
}
