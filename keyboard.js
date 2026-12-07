// keyboard.js — pure keyboard-testing logic (no DOM).
// Tracks key presses, rollover, ghosting heuristics, hold/latency stats
// and input history. Usable in the browser and in Node tests.

export const STANDARD_KEYS = new Set([
  "Escape", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12",
  "Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7",
  "Digit8", "Digit9", "Digit0", "Minus", "Equal", "Backspace",
  "Tab", "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO",
  "KeyP", "BracketLeft", "BracketRight", "Backslash",
  "CapsLock", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL",
  "Semicolon", "Quote", "Enter",
  "ShiftLeft", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma",
  "Period", "Slash", "ShiftRight",
  "ControlLeft", "MetaLeft", "AltLeft", "Space", "AltRight", "MetaRight",
  "ContextMenu", "ControlRight",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "Insert", "Delete", "Home", "End", "PageUp", "PageDown",
]);

// Keys that share a keyboard matrix row/column block in many cheap
// keyboards and are therefore prone to blocking each other.
export const GHOSTING_GROUPS = [
  ["KeyQ", "KeyW", "KeyE", "KeyA", "KeyS", "KeyD"],
  ["KeyZ", "KeyX", "KeyC", "ShiftLeft"],
  ["KeyU", "KeyI", "KeyO", "KeyJ", "KeyK", "KeyL"],
];

export class KeyTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.held = new Map(); // code -> { key, downAt, downStamp }
    this.history = []; // { type, code, key, at, latencyMs, holdMs }
    this.totalPresses = 0;
    this.uniquePressed = new Set();
    this.maxSimultaneous = 0;
    this.latencies = [];
    this.holdTimes = [];
    this.anomalies = []; // { kind, code, detail }
    this.startedAt = null;
  }

  // nowMs: performance.now() at the moment the handler runs.
  // eventStamp: KeyboardEvent.timeStamp (same clock as performance.now()).
  press(code, key, eventStamp, nowMs) {
    const at = nowMs ?? eventStamp;
    if (this.startedAt === null) this.startedAt = at;
    const latency = Math.max(0, at - eventStamp);
    this.latencies.push(latency);
    if (this.latencies.length > 500) this.latencies.shift();

    if (this.held.has(code)) {
      // Repeat keydown (auto-repeat) — count it, but do not double-track.
      this.history.push({ type: "repeat", code, key, at, latencyMs: latency, holdMs: null });
      return { repeat: true, latencyMs: latency };
    }

    this.held.set(code, { key, downAt: at, downStamp: eventStamp });
    this.totalPresses += 1;
    this.uniquePressed.add(code);
    this.maxSimultaneous = Math.max(this.maxSimultaneous, this.held.size);
    this.history.push({ type: "down", code, key, at, latencyMs: latency, holdMs: null });
    if (this.history.length > 2000) this.history.shift();
    return { repeat: false, latencyMs: latency };
  }

  release(code, key, eventStamp, nowMs) {
    const at = nowMs ?? eventStamp;
    const held = this.held.get(code);
    if (!held) {
      // keyup with no matching keydown — a stuck/phantom key symptom.
      this.anomalies.push({ kind: "keyup-without-keydown", code, detail: key });
      this.history.push({ type: "up-orphan", code, key, at, latencyMs: null, holdMs: null });
      return { orphan: true, holdMs: null };
    }
    const holdMs = Math.max(0, at - held.downAt);
    this.holdTimes.push(holdMs);
    if (this.holdTimes.length > 500) this.holdTimes.shift();
    this.held.delete(code);
    this.history.push({ type: "up", code, key, at, latencyMs: null, holdMs });
    return { orphan: false, holdMs };
  }

  heldCodes() {
    return [...this.held.keys()];
  }

  isHeld(code) {
    return this.held.has(code);
  }

  // Rollover verdict from the observed maximum simultaneous keys.
  rolloverLabel() {
    const n = this.maxSimultaneous;
    if (n === 0) return "not tested yet";
    if (n >= 6) return `${n}-key rollover (NKRO-class)`;
    if (n >= 3) return `${n}-key rollover`;
    return `${n}-key rollover (limited)`;
  }

  // Ghosting heuristic: keys in the same risky group held together while
  // another key in that group never registers are suspicious, and orphan
  // keyups are recorded as anomalies. Returns human-readable warnings.
  ghostingWarnings() {
    const warnings = [];
    for (const a of this.anomalies) {
      if (a.kind === "keyup-without-keydown") {
        warnings.push(`keyup seen for ${a.code} without a matching keydown (possible ghost/stuck key)`);
      }
    }
    const held = new Set(this.heldCodes());
    for (const group of GHOSTING_GROUPS) {
      const inGroup = group.filter((c) => held.has(c));
      if (inGroup.length >= 4) {
        warnings.push(
          `${inGroup.length} keys held at once in the ${group[0]} block (${inGroup.join(", ")}) — watch for blocked keys on membrane keyboards`,
        );
      }
    }
    return warnings;
  }

  static average(values) {
    if (values.length === 0) return null;
    return values.reduce((a, b) => a + b, 0) / values.length;
  }

  stats() {
    const tested = [...this.uniquePressed].filter((c) => STANDARD_KEYS.has(c)).length;
    return {
      totalPresses: this.totalPresses,
      uniqueKeys: this.uniquePressed.size,
      coverage: STANDARD_KEYS.size === 0 ? 0 : tested / STANDARD_KEYS.size,
      testedStandardKeys: tested,
      totalStandardKeys: STANDARD_KEYS.size,
      maxSimultaneous: this.maxSimultaneous,
      rollover: this.rolloverLabel(),
      avgLatencyMs: KeyTracker.average(this.latencies),
      maxLatencyMs: this.latencies.length ? Math.max(...this.latencies) : null,
      avgHoldMs: KeyTracker.average(this.holdTimes),
      anomalies: this.anomalies.length,
      heldNow: this.held.size,
    };
  }

  toCSV() {
    const rows = [["type", "code", "key", "at_ms", "latency_ms", "hold_ms"]];
    for (const h of this.history) {
      rows.push([
        h.type,
        h.code,
        h.key,
        h.at.toFixed(1),
        h.latencyMs === null ? "" : h.latencyMs.toFixed(2),
        h.holdMs === null ? "" : h.holdMs.toFixed(1),
      ]);
    }
    return rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(",")).join("\n");
  }

  toJSON() {
    return JSON.stringify(
      { stats: this.stats(), history: this.history, anomalies: this.anomalies },
      null,
      2,
    );
  }
}

// Layout definition shared by the UI: rows of { code, label, w }.
// w is the width in key units (1 = one standard key).
export const KEYBOARD_ROWS = [
  [
    { code: "Escape", label: "Esc", w: 1 },
    { code: "F1", label: "F1", w: 1 }, { code: "F2", label: "F2", w: 1 },
    { code: "F3", label: "F3", w: 1 }, { code: "F4", label: "F4", w: 1 },
    { code: "F5", label: "F5", w: 1 }, { code: "F6", label: "F6", w: 1 },
    { code: "F7", label: "F7", w: 1 }, { code: "F8", label: "F8", w: 1 },
    { code: "F9", label: "F9", w: 1 }, { code: "F10", label: "F10", w: 1 },
    { code: "F11", label: "F11", w: 1 }, { code: "F12", label: "F12", w: 1 },
    { code: "PrintScreen", label: "PrtSc", w: 1 }, { code: "ScrollLock", label: "ScrLk", w: 1 },
    { code: "Pause", label: "Pause", w: 1 },
  ],
  [
    { code: "Backquote", label: "`", w: 1 },
    { code: "Digit1", label: "1", w: 1 }, { code: "Digit2", label: "2", w: 1 },
    { code: "Digit3", label: "3", w: 1 }, { code: "Digit4", label: "4", w: 1 },
    { code: "Digit5", label: "5", w: 1 }, { code: "Digit6", label: "6", w: 1 },
    { code: "Digit7", label: "7", w: 1 }, { code: "Digit8", label: "8", w: 1 },
    { code: "Digit9", label: "9", w: 1 }, { code: "Digit0", label: "0", w: 1 },
    { code: "Minus", label: "-", w: 1 }, { code: "Equal", label: "=", w: 1 },
    { code: "Backspace", label: "⌫", w: 2 },
  ],
  [
    { code: "Tab", label: "Tab", w: 1.5 },
    { code: "KeyQ", label: "Q", w: 1 }, { code: "KeyW", label: "W", w: 1 },
    { code: "KeyE", label: "E", w: 1 }, { code: "KeyR", label: "R", w: 1 },
    { code: "KeyT", label: "T", w: 1 }, { code: "KeyY", label: "Y", w: 1 },
    { code: "KeyU", label: "U", w: 1 }, { code: "KeyI", label: "I", w: 1 },
    { code: "KeyO", label: "O", w: 1 }, { code: "KeyP", label: "P", w: 1 },
    { code: "BracketLeft", label: "[", w: 1 }, { code: "BracketRight", label: "]", w: 1 },
    { code: "Backslash", label: "\\", w: 1.5 },
  ],
  [
    { code: "CapsLock", label: "Caps", w: 1.75 },
    { code: "KeyA", label: "A", w: 1 }, { code: "KeyS", label: "S", w: 1 },
    { code: "KeyD", label: "D", w: 1 }, { code: "KeyF", label: "F", w: 1 },
    { code: "KeyG", label: "G", w: 1 }, { code: "KeyH", label: "H", w: 1 },
    { code: "KeyJ", label: "J", w: 1 }, { code: "KeyK", label: "K", w: 1 },
    { code: "KeyL", label: "L", w: 1 }, { code: "Semicolon", label: ";", w: 1 },
    { code: "Quote", label: "'", w: 1 }, { code: "Enter", label: "Enter", w: 2.25 },
  ],
  [
    { code: "ShiftLeft", label: "Shift", w: 2.25 },
    { code: "KeyZ", label: "Z", w: 1 }, { code: "KeyX", label: "X", w: 1 },
    { code: "KeyC", label: "C", w: 1 }, { code: "KeyV", label: "V", w: 1 },
    { code: "KeyB", label: "B", w: 1 }, { code: "KeyN", label: "N", w: 1 },
    { code: "KeyM", label: "M", w: 1 }, { code: "Comma", label: ",", w: 1 },
    { code: "Period", label: ".", w: 1 }, { code: "Slash", label: "/", w: 1 },
    { code: "ShiftRight", label: "Shift", w: 2.75 },
  ],
  [
    { code: "ControlLeft", label: "Ctrl", w: 1.25 },
    { code: "MetaLeft", label: "Win", w: 1.25 }, { code: "AltLeft", label: "Alt", w: 1.25 },
    { code: "Space", label: "Space", w: 6.25 },
    { code: "AltRight", label: "Alt", w: 1.25 }, { code: "MetaRight", label: "Win", w: 1.25 },
    { code: "ContextMenu", label: "Menu", w: 1.25 }, { code: "ControlRight", label: "Ctrl", w: 1.25 },
  ],
  [
    { code: "Insert", label: "Ins", w: 1 }, { code: "Home", label: "Home", w: 1 },
    { code: "PageUp", label: "PgUp", w: 1 }, { code: "Delete", label: "Del", w: 1 },
    { code: "End", label: "End", w: 1 }, { code: "PageDown", label: "PgDn", w: 1 },
    { code: "ArrowUp", label: "↑", w: 1 }, { code: "ArrowLeft", label: "←", w: 1 },
    { code: "ArrowDown", label: "↓", w: 1 }, { code: "ArrowRight", label: "→", w: 1 },
  ],
];
