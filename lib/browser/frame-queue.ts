/**
 * Client-side frame queue for the live browser panel.
 *
 * SSE frames can arrive faster than the panel can decode and draw them
 * (base64 JPEG → bitmap → canvas). Drawing every frame in order makes the
 * view fall further behind the browser, so this queue keeps at most one
 * decode in flight and only the newest waiting frame, dropping the rest —
 * the same latest-frame behavior as OpenBot's in-app browser view.
 */

export interface FrameQueue<T> {
  /** Offer a frame: decoded immediately when idle, otherwise replaces the waiting frame. */
  offer: (frame: T) => void;
  /** Drop the waiting frame and stop accepting new ones. */
  stop: () => void;
  /** True while a frame is being decoded/drawn (diagnostics and tests). */
  busy: () => boolean;
}

export function createFrameQueue<T>(
  draw: (frame: T) => Promise<void>,
  onError?: (error: unknown) => void,
): FrameQueue<T> {
  let inFlight: Promise<void> | undefined;
  let waiting: T | undefined;
  let stopped = false;

  const run = (frame: T): void => {
    const started: Promise<void> = draw(frame)
      .catch((error) => {
        try {
          onError?.(error);
        } catch {}
      })
      .finally(() => {
        if (inFlight !== started) return;
        inFlight = undefined;
        const next = waiting;
        waiting = undefined;
        if (next !== undefined && !stopped) run(next);
      });
    inFlight = started;
  };

  return {
    offer(frame) {
      if (stopped) return;
      if (inFlight) {
        waiting = frame;
        return;
      }
      run(frame);
    },
    stop() {
      stopped = true;
      waiting = undefined;
    },
    busy: () => inFlight !== undefined,
  };
}
