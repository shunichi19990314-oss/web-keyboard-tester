import test from "node:test";
import assert from "node:assert/strict";
import { KeyTracker, STANDARD_KEYS, KEYBOARD_ROWS } from "../keyboard.js";

test("press tracks held keys and unique coverage", () => {
  const t = new KeyTracker();
  t.press("KeyA", "a", 100, 101);
  t.press("KeyB", "b", 110, 111);
  assert.equal(t.heldCodes().length, 2);
  assert.equal(t.stats().uniqueKeys, 2);
  assert.equal(t.stats().maxSimultaneous, 2);
});

test("repeat keydown does not double-count", () => {
  const t = new KeyTracker();
  t.press("KeyA", "a", 100, 100);
  const r = t.press("KeyA", "a", 150, 150);
  assert.equal(r.repeat, true);
  assert.equal(t.stats().totalPresses, 1);
  assert.equal(t.heldCodes().length, 1);
});

test("release records hold time and clears held state", () => {
  const t = new KeyTracker();
  t.press("KeyA", "a", 100, 100);
  const r = t.release("KeyA", "a", 180, 180);
  assert.equal(r.orphan, false);
  assert.equal(r.holdMs, 80);
  assert.equal(t.heldCodes().length, 0);
  assert.equal(t.stats().avgHoldMs, 80);
});

test("orphan keyup is recorded as an anomaly", () => {
  const t = new KeyTracker();
  const r = t.release("KeyZ", "z", 100, 100);
  assert.equal(r.orphan, true);
  assert.equal(t.stats().anomalies, 1);
  assert.match(t.ghostingWarnings()[0], /keyup seen for KeyZ/);
});

test("latency is measured from event timestamp to handler time", () => {
  const t = new KeyTracker();
  t.press("KeyA", "a", 100, 103.5);
  assert.equal(t.stats().avgLatencyMs, 3.5);
});

test("rollover label reflects max simultaneous keys", () => {
  const t = new KeyTracker();
  assert.equal(t.rolloverLabel(), "not tested yet");
  t.press("KeyA", "a", 0, 0);
  t.press("KeyS", "s", 1, 1);
  assert.match(t.rolloverLabel(), /2-key rollover/);
  for (const code of ["KeyD", "KeyF", "KeyG", "KeyH", "KeyJ"]) {
    t.press(code, code.slice(3).toLowerCase(), 2, 2);
  }
  assert.match(t.rolloverLabel(), /NKRO-class/);
});

test("ghosting warning fires for many keys in one risky block", () => {
  const t = new KeyTracker();
  for (const code of ["KeyQ", "KeyW", "KeyE", "KeyA"]) t.press(code, "x", 0, 0);
  assert.equal(t.ghostingWarnings().length, 1);
  assert.match(t.ghostingWarnings()[0], /4 keys held at once/);
});

test("coverage counts only standard keys", () => {
  const t = new KeyTracker();
  t.press("KeyA", "a", 0, 0);
  t.press("F24", "F24", 1, 1);
  const s = t.stats();
  assert.equal(s.testedStandardKeys, 1);
  assert.equal(s.uniqueKeys, 2);
  assert.ok(s.coverage > 0 && s.coverage < 1);
});

test("CSV export has one row per history entry", () => {
  const t = new KeyTracker();
  t.press("KeyA", "a", 100, 100);
  t.release("KeyA", "a", 150, 150);
  const lines = t.toCSV().split("\n");
  assert.equal(lines.length, 3); // header + down + up
  assert.match(lines[0], /"type","code","key"/);
  assert.match(lines[1], /"down","KeyA"/);
});

test("JSON export round-trips stats and history", () => {
  const t = new KeyTracker();
  t.press("KeyA", "a", 100, 100);
  const parsed = JSON.parse(t.toJSON());
  assert.equal(parsed.stats.totalPresses, 1);
  assert.equal(parsed.history.length, 1);
});

test("reset clears all state", () => {
  const t = new KeyTracker();
  t.press("KeyA", "a", 0, 0);
  t.reset();
  assert.equal(t.stats().totalPresses, 0);
  assert.equal(t.stats().maxSimultaneous, 0);
  assert.equal(t.heldCodes().length, 0);
});

test("layout rows reference only known codes and sum to a full row", () => {
  for (const row of KEYBOARD_ROWS) {
    const width = row.reduce((sum, k) => sum + k.w, 0);
    assert.ok(width >= 10 && width <= 17, `row width ${width}`);
    for (const k of row) {
      assert.equal(typeof k.code, "string");
      assert.equal(typeof k.label, "string");
    }
  }
  // Every standard key that has a visual key appears in the layout.
  const laidOut = new Set(KEYBOARD_ROWS.flat().map((k) => k.code));
  for (const code of ["KeyA", "Space", "Enter", "ShiftLeft", "ArrowUp", "Escape", "F1"]) {
    assert.ok(laidOut.has(code), `${code} missing from layout`);
  }
  assert.ok(STANDARD_KEYS.size >= 80);
});
