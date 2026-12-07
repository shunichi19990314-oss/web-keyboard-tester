# Web Keyboard Tester ⌨️

[![CI](https://github.com/shunichi19990314-oss/web-keyboard-tester/actions/workflows/ci.yml/badge.svg)](https://github.com/shunichi19990314-oss/web-keyboard-tester/actions/workflows/ci.yml)

Browser-based keyboard tester: check every key, measure key rollover,
detect ghosting and input latency. No install, no native app, no data
leaves your browser.

**Live demo:** https://shunichi19990314-oss.github.io/web-keyboard-tester/

## What it checks

- **Key coverage** — every standard key lights up once pressed, so dead keys are obvious at a glance.
- **Rollover** — the maximum number of keys held at once. 6+ is NKRO-class; cheap membrane keyboards often stop at 2–3 simultaneous keys.
- **Ghosting** — a keyup with no matching keydown, or many keys held in one matrix block, is flagged as a warning.
- **Latency** — the delay between the OS key event and the browser handler (`KeyboardEvent.timeStamp` vs `performance.now()`).
- **Hold time** — average keydown → keyup duration.

## Usage

1. Open the [live demo](https://shunichi19990314-oss.github.io/web-keyboard-tester/) (or open `index.html` — it works from `file://` too).
2. Click the keyboard to focus it, then press keys on your physical keyboard.
3. Keys light up while held and stay marked green once tested.
4. Press several keys at once to test rollover.
5. Export the event log as JSON or CSV, or hit **Simulate 6-key rollover** to try the UI without a keyboard.

## Notes

Some keys (browser shortcuts, `Meta`, media keys) may be intercepted by the
OS or browser and never reach the page — that is expected, not a keyboard
fault. If a key never lights up, try it in another browser before concluding
the key is dead.

## Development

```sh
npm test   # node:test, 12 tests for the key-tracking logic
```

The key-tracking logic lives in `keyboard.js` (no DOM dependency) and is
covered by tests in `tests/`. `app.js` wires it to the visual keyboard in
`index.html`.

## License

MIT — see [LICENSE](LICENSE).
