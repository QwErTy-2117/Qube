/**
 * Frame pacer for the live browser mirror.
 *
 * CDP's `Page.startScreencast` can deliver frames as fast as the page
 * composites (60fps+). Pushing every frame through SSE/base64 makes the panel
 * fall behind and adds input lag. This pacer emits at most one frame per
 * interval and keeps only the newest held frame, so a slow consumer sees the
 * current picture instead of a growing backlog.
 *
 * The 33ms default matches OpenBot's browser screencast (~30fps).
 */

export interface FramePacer<T> {
  /** Offer a frame. Emits immediately when the interval has elapsed, otherwise holds the newest. */
  offer: (frame: T) => void;
  /** Drop any held frame and cancel the timer. */
  stop: () => void;
}

export const FRAME_PACER_INTERVAL_MS = 33;

export function createFramePacer<T>(
  emit: (frame: T) => void,
  minimumIntervalMs: number = FRAME_PACER_INTERVAL_MS,
): FramePacer<T> {
  const interval = Math.max(0, minimumIntervalMs);
  let lastEmittedAt = Number.NEGATIVE_INFINITY;
  let held: T | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const release = (): void => {
    timer = undefined;
    const frame = held;
    held = undefined;
    if (frame === undefined) return;
    lastEmittedAt = Date.now();
    emit(frame);
  };

  return {
    offer(frame: T) {
      const wait = interval - (Date.now() - lastEmittedAt);
      if (wait <= 0 && timer === undefined) {
        lastEmittedAt = Date.now();
        emit(frame);
        return;
      }
      held = frame;
      if (timer === undefined) {
        timer = setTimeout(release, Math.max(0, wait));
        try {
          (timer as unknown as { unref?: () => void }).unref?.();
        } catch {}
      }
    },
    stop() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      held = undefined;
    },
  };
}
