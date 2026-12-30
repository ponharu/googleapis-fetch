export async function withDeadline<T>(timeout: number, run: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new DOMException("Token request timed out", "TimeoutError");
      reject(error);
      controller.abort(error);
    }, timeout);
  });
  try {
    return await Promise.race([run(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export type Pending<T> = { promise: Promise<T>; expires: number };

// A Worker invocation can end before its timers fire. Each joining invocation
// needs its own timer, and must not abort another invocation's I/O.
export function joinPending<T>(pending: Pending<T> | undefined, timeout: number) {
  if (!pending) return;
  const remaining = pending.expires - Date.now();
  if (remaining > 0) return withDeadline(Math.min(remaining, timeout), () => pending.promise);
}
