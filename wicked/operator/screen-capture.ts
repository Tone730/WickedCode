export interface ScreenDisplayIdentity {
  id: string;
}

/**
 * Resolve a requested display against the current OS display snapshot.
 * A missing request selects the primary display, then the first available display.
 * An explicit stale/unknown ID is rejected instead of silently capturing another screen.
 */
export function resolveScreenDisplayId(
  displays: readonly ScreenDisplayIdentity[],
  requestedId: string | undefined,
  primaryId: string,
): string {
  if (displays.length === 0) throw new Error("No connected displays are available.");
  if (requestedId !== undefined) {
    if (typeof requestedId !== "string" || requestedId.length === 0 || requestedId.length > 128) {
      throw new Error("The requested display identifier is invalid.");
    }
    const selected = displays.find((display) => display.id === requestedId);
    if (!selected) throw new Error("The selected display is no longer available. Refresh the display list and try again.");
    return selected.id;
  }
  return displays.find((display) => display.id === primaryId)?.id ?? displays[0].id;
}
