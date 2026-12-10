import { describe, expect, it } from "vitest";
import { ACTIONS, buildLookup, comboFromEvent, findConflicts, matchEvent, normalizeCombo, prettyCombo, resolveBindings } from "../../src/keyboard/shortcuts";

const ev = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}, code = "") =>
  ({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods }) as KeyboardEvent;

describe("combos", () => {
  it("canonicalizes events", () => {
    expect(comboFromEvent(ev("z", { ctrlKey: true }))).toBe("Ctrl+Z");
    expect(comboFromEvent(ev("Z", { ctrlKey: true, shiftKey: true }))).toBe("Ctrl+Shift+Z");
    expect(comboFromEvent(ev("z", { metaKey: true }))).toBe("Ctrl+Z"); // ⌘ on macOS
    expect(comboFromEvent(ev(" "))).toBe("Space");
    expect(comboFromEvent(ev(" ", { shiftKey: true }))).toBe("Shift+Space");
    expect(comboFromEvent(ev("?", { shiftKey: true }))).toBe("?"); // Shift implied by layout
    expect(comboFromEvent(ev("+", { shiftKey: true }))).toBe("+");
    expect(comboFromEvent(ev("ñ"))).toBe("Ñ");
    expect(comboFromEvent(ev("Shift", { shiftKey: true }))).toBeNull();
    expect(comboFromEvent(ev("Dead"))).toBeNull();
  });
  it("normalizes user-typed bindings", () => {
    expect(normalizeCombo("ctrl+shift+z")).toBe("Ctrl+Shift+Z");
    expect(normalizeCombo("control+s")).toBe("Ctrl+S");
    expect(normalizeCombo("Ctrl++")).toBe("Ctrl++");
    expect(normalizeCombo("+")).toBe("+");
    expect(normalizeCombo("h")).toBe("H");
    expect(normalizeCombo("Esc")).toBe("Escape");
    expect(normalizeCombo("")).toBe("");
  });
  it("prints readable labels", () => {
    expect(prettyCombo("Ctrl+Shift+Z")).toBe("Ctrl + Mayús + Z");
    expect(prettyCombo("Space")).toBe("Espacio");
    expect(prettyCombo("Ctrl++")).toBe("Ctrl + +");
  });
});

describe("bindings", () => {
  it("defaults cover the shortcuts required by the spec without conflicts", () => {
    const b = resolveBindings({});
    expect(findConflicts(b).size).toBe(0);
    const lookup = buildLookup(b);
    const expected: Record<string, string> = {
      "1": "highlight.c1", "2": "highlight.c2", "3": "highlight.c3", "4": "highlight.c4", "5": "highlight.c5",
      H: "mode.continuous", F: "view.fullscreen", D: "view.spread", I: "panel.outline", A: "panel.annotations",
      T: "view.toolbar", C: "annotation.comment", E: "export", "Ctrl+S": "file.save", "Ctrl+Z": "edit.undo",
      "Ctrl+Shift+Z": "edit.redo", "Ctrl+F": "search", "Ctrl+O": "file.open", "+": "zoom.in", "-": "zoom.out",
      ArrowLeft: "nav.prevPage", ArrowRight: "nav.nextPage", Space: "nav.forward", "Shift+Space": "nav.back",
      Delete: "annotation.delete", Escape: "escape", "?": "help",
    };
    for (const [combo, action] of Object.entries(expected)) expect(lookup.get(combo), combo).toBe(action);
  });
  it("detects conflicts and supports disabling", () => {
    const b = resolveBindings({ "highlight.c3": ["3", "d"], "nav.goto": [] });
    expect([...findConflicts(b)]).toEqual([["D", ["highlight.c3", "view.spread"]]]);
    expect(b["nav.goto"]).toEqual([]);
    expect(buildLookup(b).has("G")).toBe(false);
  });
  it("falls back to the physical digit row (AZERTY)", () => {
    const lookup = buildLookup(resolveBindings({}));
    expect(matchEvent(ev("&", {}, "Digit1"), lookup)).toBe("highlight.c1");
    expect(matchEvent(ev("é", {}, "Digit2"), lookup)).toBe("highlight.c2");
    expect(matchEvent(ev("1", {}, "Numpad1"), lookup)).toBe("highlight.c1");
    expect(matchEvent(ev("&", { ctrlKey: true }, "Digit1"), lookup)).toBeNull();
  });
  it("every action has a label and a group", () => {
    for (const a of ACTIONS) {
      expect(a.label.length).toBeGreaterThan(3);
      expect(a.group).toBeTruthy();
    }
  });
});
