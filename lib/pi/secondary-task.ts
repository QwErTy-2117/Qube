/**
 * Secondary-session execution adapter.
 *
 * Bridges lib/agent/secondary-sessions.ts onto the proven headless Pi task
 * runner (same tools, permissions, MCP and timeout model as scheduled work).
 * A secondary session is a synthetic one-shot ScheduledTask under the hood —
 * deliberately reusing the battle-tested path instead of a second executor.
 */

import type { ScheduledTask } from "@/lib/scheduler/types";
import { executePiTask } from "./task-runner";

export interface SecondaryTaskSpec {
  sessionId: string;
  instructions: string;
  signal: AbortSignal;
  permissions: {
    runCommands: boolean;
    destructiveCommands: boolean;
    externalFiles: boolean;
    webAccess: boolean;
  };
}

const SECONDARY_PREFIX = "sec_";

export function isSecondaryTaskId(taskId: string): boolean {
  return taskId.startsWith(SECONDARY_PREFIX);
}

export async function executeSecondaryTask(
  spec: SecondaryTaskSpec,
): Promise<{ status: "success" | "error"; output: string; duration: number }> {
  const task: ScheduledTask = {
    id: `${SECONDARY_PREFIX}${spec.sessionId}`,
    type: "scheduled",
    name: `Secondary session ${spec.sessionId}`,
    instructions: spec.instructions,
    schedule: { kind: "none" },
    enabled: true,
    permissions: spec.permissions,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastRunAt: null,
    nextRunAt: null,
  };
  const promise = executePiTask(task);
  // Honour an external stop signal (session stopped mid-run): cancel the
  // underlying Pi run so it does not keep executing in the background.
  const abortWatcher = new Promise<{ status: "error"; output: string; duration: number }>((resolve) => {
    spec.signal.addEventListener(
      "abort",
      () => {
        void (async () => {
          try {
            const { cancelPiTask } = await import("./task-runner");
            cancelPiTask(task.id);
          } catch {}
        })();
        resolve({ status: "error", output: "Secondary session was stopped.", duration: 0 });
      },
      { once: true },
    );
  });
  return Promise.race([promise, abortWatcher]);
}
