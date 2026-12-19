export type UiaControlAction = "invoke" | "toggle" | "select";

export interface UiaControlOption {
  ref: string;
  role: string;
  name: string;
  action: UiaControlAction;
  label: string;
}

/** Filter the bounded local control list without changing refs or action permissions. */
export function filterWindowsUiaControlOptions(
  options: readonly UiaControlOption[],
  query: string,
): UiaControlOption[] {
  const normalized = typeof query === "string" ? query.trim().slice(0, 120).toLocaleLowerCase() : "";
  if (!normalized) return [...options];
  return options.filter((item) =>
    [item.name, item.role, item.action, item.label]
      .some((value) => value.toLocaleLowerCase().includes(normalized)),
  );
}
