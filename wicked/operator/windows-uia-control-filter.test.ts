import { describe, expect, test } from "bun:test";
import { filterWindowsUiaControlOptions, type UiaControlOption } from "./windows-uia-control-filter";

const options: UiaControlOption[] = [
  { ref: "e1", role: "Button", name: "Save Project", action: "invoke", label: "Save Project · Button · invoke" },
  { ref: "e2", role: "CheckBox", name: "Enable Preview", action: "toggle", label: "Enable Preview · CheckBox · toggle" },
  { ref: "e3", role: "TabItem", name: "Console", action: "select", label: "Console · TabItem · select" },
];

describe("Windows UIA control picker filtering", () => {
  test("returns the complete bounded list for an empty query", () => {
    expect(filterWindowsUiaControlOptions(options, "  ")).toEqual(options);
  });

  test("matches labels, roles, and actions case-insensitively", () => {
    expect(filterWindowsUiaControlOptions(options, "save").map((item) => item.ref)).toEqual(["e1"]);
    expect(filterWindowsUiaControlOptions(options, "checkbox").map((item) => item.ref)).toEqual(["e2"]);
    expect(filterWindowsUiaControlOptions(options, "SELECT").map((item) => item.ref)).toEqual(["e3"]);
  });

  test("does not mutate source options or alter action permissions", () => {
    const filtered = filterWindowsUiaControlOptions(options, "button");
    expect(filtered).toEqual([options[0]]);
    expect(options).toHaveLength(3);
    expect(filtered[0].action).toBe("invoke");
  });

  test("bounds query length and safely handles no matches", () => {
    expect(filterWindowsUiaControlOptions(options, "x".repeat(10_000))).toEqual([]);
    expect(filterWindowsUiaControlOptions(options, "not present")).toEqual([]);
  });
});
