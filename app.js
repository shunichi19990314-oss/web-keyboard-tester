import { KeyTracker, KEYBOARD_ROWS } from "./keyboard.js";

const tracker = new KeyTracker();
const keyboardEl = document.getElementById("keyboard");
const keyEls = new Map();

// Build the visual keyboard from the shared layout definition.
for (const row of KEYBOARD_ROWS) {
  const rowEl = document.createElement("div");
  rowEl.className = "krow";
  for (const key of row) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "key";
    btn.textContent = key.label;
    btn.dataset.code = key.code;
    btn.style.setProperty("--w", key.w);
    btn.title = key.code;
    btn.addEventListener("click", () => keyboardEl.focus());
    rowEl.appendChild(btn);
    keyEls.set(key.code, btn);
  }
  keyboardEl.appendChild(rowEl);
}

const $ = (id) => document.getElementById(id);

function fmtMs(v) {
  return v === null || v === undefined ? "—" : `${v.toFixed(1)} ms`;
}

function render() {
  const s = tracker.stats();
  $("stat-tested").textContent = `${s.testedStandardKeys} / ${s.totalStandardKeys}`;
  $("bar-coverage").style.width = `${(s.coverage * 100).toFixed(1)}%`;
  $("stat-presses").textContent = String(s.totalPresses);
  $("stat-max").textContent = String(s.maxSimultaneous);
  $("stat-rollover").textContent = s.rollover;
  $("stat-latency").textContent = fmtMs(s.avgLatencyMs);
  $("stat-hold").textContent = fmtMs(s.avgHoldMs);
  $("stat-held").textContent = s.heldNow ? tracker.heldCodes().join(", ") : "—";
  $("stat-anomalies").textContent = String(s.anomalies);
  $("log-count").textContent = `${tracker.history.length} events`;

  const warnings = tracker.ghostingWarnings();
  const ul = $("warnings");
  ul.innerHTML = "";
  if (warnings.length === 0) {
    const li = document.createElement("li");
    li.className = "ok";
    li.textContent = "No issues detected yet.";
    ul.appendChild(li);
  } else {
    for (const w of warnings) {
      const li = document.createElement("li");
      li.className = "warn";
      li.textContent = w;
      ul.appendChild(li);
    }
  }
}

function logEvent(entry) {
  const log = $("log");
  const li = document.createElement("li");
  li.className = entry.type.startsWith("down") || entry.type === "repeat" ? "down" : "up";
  const extra = [
    entry.latencyMs !== null && entry.latencyMs !== undefined ? `lat ${entry.latencyMs.toFixed(1)}ms` : null,
    entry.holdMs !== null && entry.holdMs !== undefined ? `hold ${entry.holdMs.toFixed(0)}ms` : null,
  ].filter(Boolean).join(" · ");
  li.innerHTML = `<b>${entry.type}</b> ${entry.code} (${entry.key})${extra ? ` — ${extra}` : ""}`;
  log.prepend(li);
  while (log.children.length > 200) log.lastChild.remove();
}

function markKey(code) {
  const el = keyEls.get(code);
  if (!el) return;
  el.classList.toggle("held", tracker.isHeld(code));
  if (tracker.uniquePressed.has(code)) el.classList.add("tested");
}

window.addEventListener("keydown", (e) => {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
  const result = tracker.press(e.code, e.key, e.timeStamp, performance.now());
  markKey(e.code);
  if (!result.repeat) logEvent(tracker.history[tracker.history.length - 1]);
  render();
  // Keep Tab / Space usable for testing instead of moving focus.
  if (["Tab", "Space"].includes(e.code)) e.preventDefault();
});

window.addEventListener("keyup", (e) => {
  const result = tracker.release(e.code, e.key, e.timeStamp, performance.now());
  markKey(e.code);
  if (!result.orphan) logEvent(tracker.history[tracker.history.length - 1]);
  render();
});

// Blur can lose keyup events; clear held state so keys do not stick.
window.addEventListener("blur", () => {
  for (const code of tracker.heldCodes()) {
    tracker.release(code, "", performance.now(), performance.now());
    markKey(code);
  }
  render();
});

function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

$("btn-export-json").addEventListener("click", () =>
  download("keyboard-test.json", tracker.toJSON(), "application/json"));
$("btn-export-csv").addEventListener("click", () =>
  download("keyboard-test.csv", tracker.toCSV(), "text/csv"));

$("btn-reset").addEventListener("click", () => {
  tracker.reset();
  for (const el of keyEls.values()) el.classList.remove("held", "tested");
  $("log").innerHTML = "";
  render();
});

// Demo mode: simulate a 6-key rollover press for users without a keyboard handy.
$("btn-simulate").addEventListener("click", () => {
  const now = performance.now();
  const codes = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyJ", "KeyK"];
  codes.forEach((code, i) => {
    tracker.press(code, code.slice(3).toLowerCase(), now + i, now + i + 0.5);
    markKey(code);
    logEvent(tracker.history[tracker.history.length - 1]);
  });
  setTimeout(() => {
    const t = performance.now();
    codes.forEach((code, i) => {
      tracker.release(code, code.slice(3).toLowerCase(), t + i, t + i + 0.5);
      markKey(code);
      logEvent(tracker.history[tracker.history.length - 1]);
    });
    render();
  }, 600);
  render();
});

keyboardEl.focus();
render();
