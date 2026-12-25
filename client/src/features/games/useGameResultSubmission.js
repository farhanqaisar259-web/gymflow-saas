import { useCallback, useRef } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import { useToast } from "../../components/ui/ToastContext.js";
import { submitGameResult } from "./games.api.js";
import { createGameRunId, submitGameResultOnce } from "./gameSubmission.js";

export function useGameResultSubmission() {
  const { activeOrganizationId } = useAuth();
  const { notify } = useToast();
  const submittedRuns = useRef(new Set());

  const beginGameRun = useCallback(() => ({
    id: createGameRunId(),
    organizationId: activeOrganizationId,
    startedAt: Date.now(),
  }), [activeOrganizationId]);

  const submitCompletedResult = useCallback(async (run, payload) => {
    if (!run?.organizationId) return;
    const outcome = await submitGameResultOnce({
      submittedRuns: submittedRuns.current,
      runId: run.id,
      payload,
      submit: (result) => submitGameResult(run.organizationId, result),
    });

    if (outcome.error) {
      notify("Your result could not be saved. The completed game is still available here.", "error");
    }
  }, [notify]);

  return { beginGameRun, submitCompletedResult };
}
