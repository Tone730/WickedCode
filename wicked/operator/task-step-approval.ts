/**
 * Makes a host-owned approval prompt cancellation-aware.
 *
 * The prompt implementation may be backed by a native dialog that cannot be
 * programmatically dismissed. If the task is cancelled, this wrapper resolves
 * false immediately and permanently ignores any later approval response. The
 * caller must still check the same AbortSignal before dispatching a step.
 */
export async function requestTaskStepApproval(
  signal: AbortSignal | undefined,
  showPrompt: () => Promise<boolean>,
): Promise<boolean> {
  if (signal?.aborted) return false;
  if (!signal) return Boolean(await showPrompt());

  return await new Promise<boolean>((resolve, reject) => {
    let settled = false;
    const finish = (approved: boolean) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      resolve(approved && !signal.aborted);
    };
    const onAbort = () => finish(false);
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) {
      onAbort();
      return;
    }
    void showPrompt().then(
      (approved) => finish(approved),
      (error) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}
