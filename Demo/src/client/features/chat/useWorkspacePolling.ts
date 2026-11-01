import { useEffect, useState } from "react";
import { api } from "../../api";

export type WorkspacePollSnapshot = Awaited<ReturnType<typeof api.workspaceHistory>>;

export function useWorkspacePolling(workspaceId: string | null): WorkspacePollSnapshot | null {
  const [snapshot, setSnapshot] = useState<WorkspacePollSnapshot | null>(null);
  useEffect(() => {
    if (!workspaceId) { setSnapshot(null); return; }
    let active = true;
    const refresh = () => api.workspaceHistory(workspaceId).then((value) => { if (active) setSnapshot(value); }).catch(() => undefined);
    void refresh();
    const timer = window.setInterval(refresh, 5_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [workspaceId]);
  return snapshot;
}
