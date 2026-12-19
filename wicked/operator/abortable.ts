/**
 * Wait for a host-owned asynchronous operation without allowing it to hold up
 * cancellation or provider shutdown. The underlying promise remains observed;
 * a late result is ignored after cancellation.
 */
export function awaitWithAbort<T>(
  operation: Promise<T>,
  signal: AbortSignal,
  message = "Operation was cancelled.",
): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error(message));
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = () => signal.removeEventListener("abort", abort);
    const abort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };
    signal.addEventListener("abort", abort, { once: true });
    operation.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      },
    );
    if (signal.aborted) abort();
  });
}
