---
name: onframer-app
description: Use when the user wants to build, run, fix or extend a desktop app, widget, overlay, HUD or kiosk page with OnFramer (onframer.io, onframer.exe, onframer-cli, window.OnFramer, desktop-bridge.js), or asks for a transparent, always-on-top or click-through window made from HTML on Windows.
---

# Building an OnFramer app

OnFramer runs a web page (HTML/CSS/JS) as a Windows desktop window, on Chromium 158. The page gets
window powers through the JavaScript SDK (`window.OnFramer`) and desktop powers (files, tray,
notifications, hotkeys, storage) through the Manager's plugins (`desktop-bridge.js`).

**Never guess an OnFramer flag or API.** Everything that exists is in this file or in
[reference.md](reference.md) (the full guide: every SDK method, launch argument, plugin and gotcha).
If something is not there, say so and point to https://docs.onframer.io.

## 1. Check that OnFramer is installed

In PowerShell (not cmd):

```powershell
onframer-cli version
```

- Prints a build number: installed. Go on. (It prints it with the Manager stopped too.) If it also says `Manager not running` (or another command says
  `OnFramer Manager not running`), OnFramer is installed but its tray app is off: ask the user to run
  `onframer-cli manager start` in their Windows session (not over SSH), or to log in again.
- `onframer-cli : The term ... is not recognized`: either it isn't installed, or the window was open
  before the install. Try a new PowerShell window first. To install (per user, no admin, ~1 minute,
  press Enter to every question):

  ```powershell
  iwr -useb https://onframer.io/installer | iex
  ```

  It installs `onframer` + `onframer-cli` (`%USERPROFILE%\Onframer`), the OnFramer Manager (tray app that
  runs the plugins) and a starter at `%USERPROFILE%\OnFramerApps\my-onframer-app`. Old windows reload
  PATH with:
  `$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`
- From a script, nobody to press Enter: `$env:ONFRAMER_YES=1` first. Over SSH the PC's SSH shell may be cmd or
  PowerShell, and `$env:` breaks in one of them. This line works with both, from any shell on your side (it is
  `$ProgressPreference='SilentlyContinue'; $env:ONFRAMER_YES=1; & { iwr -useb https://onframer.io/installer | iex } *>&1`
  as UTF-16 base64):
  `ssh you@pc powershell -NoProfile -EncodedCommand JABQAHIAbwBnAHIAZQBzAHMAUAByAGUAZgBlAHIAZQBuAGMAZQA9ACcAUwBpAGwAZQBuAHQAbAB5AEMAbwBuAHQAaQBuAHUAZQAnADsAIAAkAGUAbgB2ADoATwBOAEYAUgBBAE0ARQBSAF8AWQBFAFMAPQAxADsAIAAmACAAewAgAGkAdwByACAALQB1AHMAZQBiACAAaAB0AHQAcABzADoALwAvAG8AbgBmAHIAYQBtAGUAcgAuAGkAbwAvAGkAbgBzAHQAYQBsAGwAZQByACAAfAAgAGkAZQB4ACAAfQAgACoAPgAmADEA`.
  A Manager that was running in the user's session is started again there; otherwise the user starts it in
  their desktop session (`onframer-cli manager start`), not over SSH.

## 2. One folder per app: `onframer-cli new`

Each app gets its own folder under `%USERPROFILE%\OnFramerApps\<app-name>\` with `index.html` at the top. Make it
with `onframer-cli new`: it copies a template that ships with OnFramer (no download, works offline), writes the
full guide as `CLAUDE.md`/`AGENTS.md`, sets `<title>` (the app name: Hub, tray tooltip, taskbar) and the `<h1>`
to the name (capitalised when typed all in lower case: `new water` → "Water"), and never touches an existing folder. Pick the template by what the app is:

| Template | Copy of | For |
|---|---|---|
| `starter` (default) | [StarterTemplate](https://examples.onframer.io/standalone/StarterTemplate/) (clock card) | a widget that stays on screen: bottom-right corner, then where the user leaves it |
| `tray` | [ClipboardHistory](https://examples.onframer.io/standalone/ClipboardHistory/) | a tray app shown by a global hotkey or its tray icon (history, notes) |
| `launcher` | [Snippets](https://examples.onframer.io/standalone/Snippets/) | a hotkey launcher (search, pick, Enter, Esc) that opens near the top centre |
| `bar` | [TopBar](https://examples.onframer.io/standalone/TopBar/) | a status bar or dock that reserves the top screen edge like the taskbar (section 5c) |

Always give the user the full path and the lines that create and enter it; beginners get lost on "which folder":

```powershell
onframer-cli new my-widget                        # or: --template tray | launcher | bar
cd $env:USERPROFILE\OnFramerApps\my-widget
```

Keep the template's structure (look, placement, glass with its fallback, tray pattern) and replace the content.
Add `<meta name="description" content="…">`: it becomes the app's description. `tray` and `launcher` also write
`onframer-pack.json` with `"window": {"startInTray": true}` (section 6).

Older OnFramer without `onframer-cli new` (`unknown command: new`)? Copy the installer's starter instead
(`Copy-Item -Recurse $env:USERPROFILE\OnFramerApps\my-onframer-app $env:USERPROFILE\OnFramerApps\my-widget`)
and change its `<title>` and `<h1>` ("My clock" would become your app's name). No starter either (CLI-only
install)? Make the folder (`mkdir`) and start from the page below.

## 3. Start from this pattern (meet the Design bar)

People pick OnFramer for widgets that look **premium and native**: see-through, rounded, light and dark,
floating over the desktop. A plain opaque box with default HTML controls is a failed result. The
"Design bar (always)" section of [reference.md](reference.md) has the rules and the CSS tokens; this
page follows them. Adapt it; keep the structure (the starter's `index.html` + `style.css` +
`scripts.js` is the same pattern, split in files):

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>My widget</title>                          <!-- the app name: tray tooltip, taskbar, Hub -->
  <link rel="icon" href="data:,">                    <!-- window/tray icon = favicon; data:, avoids a 404 -->
  <style>
    :root { color-scheme: light dark; --surface: rgba(255,255,255,.84); --line: rgba(0,0,0,.08);
      --text: #15171c; --muted: #4b5160; --chip: rgba(0,0,0,.06); }
    @media (prefers-color-scheme: dark) { :root { --surface: rgba(18,20,26,.84);
      --line: rgba(255,255,255,.10); --text: #f2f3f7; --muted: #b8bdc8; --chip: rgba(255,255,255,.08); } }
    html, body { margin: 0; background: transparent; overflow: hidden; color: var(--text);
      font: 14px/1.4 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; }
    .panel { width: 240px; margin: 24px; padding: 12px 16px 16px; border-radius: 20px;
      background: var(--surface); border: 1px solid var(--line);
      box-shadow: 0 6px 18px rgba(0,0,0,.24), 0 1px 3px rgba(0,0,0,.12); }
    .grip { -webkit-app-region: drag; cursor: grab; display: flex; align-items: center; }
    .grip h1 { flex: 1; margin: 0; font-size: 13px; font-weight: 600; color: var(--muted); }
    .grip button { -webkit-app-region: no-drag; width: 28px; height: 28px; border: 0; border-radius: 8px;
      background: none; color: var(--muted); font: 18px/1 system-ui; cursor: pointer; }
    .grip button:hover { background: var(--chip); color: var(--text); }
    .big { margin: 4px 0 0; font-size: 22px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="panel">
    <div class="grip"><h1>My widget</h1><button onclick="window.close()" aria-label="Close">&times;</button></div>
    <p class="big">Hello from OnFramer</p>
  </div>
  <script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.28-beta/onframer.js"></script>
  <script>
    (async () => {
      try {                                             // OnFramer is missing in a normal browser
        // The window = the panel + 24px margin on each side. setPosition/monitorInfo use
        // physical pixels: CSS px x devicePixelRatio.
        const dpr = devicePixelRatio, box = document.querySelector(".panel").getBoundingClientRect();
        const w = Math.round((box.width + 48) * dpr), h = Math.round((box.height + 48) * dpr);
        const mons = await OnFramer.monitorInfo();
        const r = (mons.find((m) => m.primary) || mons[0]).rcWork;   // work area (no taskbar)
        await OnFramer.setPosition(r.right - w, r.bottom - h, w, h);  // bottom-right corner
        await OnFramer.clickThroughRegions(".panel");    // the transparent margin passes clicks
        await OnFramer.alwaysOnTop();                    // stay above other windows
      } catch (e) { console.warn("OnFramer:", e); }
    })();
  </script>
</body>
</html>
```

Why each piece is there:

| Piece | Reason |
|---|---|
| `background: transparent` | Transparency = this CSS + the window opened as `--widget` (`onframer-cli dev` does that). There is no transparency API or `--transparent` flag. |
| `.panel` tokens | Translucent surface, hairline border, text colours that stay ≥ 4.5:1 over a white AND a black desktop, light and dark. Changing opacity or colours? Check both cases again (reference.md, Design bar). The accent colour is for fills, focus rings and icons: text in the accent colour uses `--accent-text` (light `#4636d2`, dark `#aca4ff`). Input placeholders: `::placeholder { color: var(--muted); opacity: 1; }` (the default grey or a lower opacity fails 4.5:1). |
| 24px margin + that shadow | The window edge would cut a bigger shadow into a hard line. The window is the panel + 48px. |
| `setPosition` to the panel size | The window opens at 800×600 in the screen centre. Size it to the panel (CSS px × `devicePixelRatio`: `monitorInfo`/`setPosition` are physical pixels) and put it in a corner of `rcWork` (screen minus taskbar). Never make it the whole work area. For a real app, use the corner only the first time and then open where the user left it (save the position; reference.md has the code). On that first start take `OnFramer.freeSpot(r, w, h, await OnFramer.appWindows())` when `appWindows` exists (SDK 1.0.22+, catch it), or two apps open on top of each other (a native-glass card: shrink `r` by 12 px first so it doesn't touch the screen edge). |
| `.grip` with `-webkit-app-region: drag` | No title bar: the top row moves the window; its buttons are `no-drag`. |
| `clickThroughRegions(".panel")` | The transparent margin passes clicks to whatever is behind. Three levels: `setIgnoreMouseEvents(true)` (whole window), `clickThroughRegions(sel)` (rectangles), `clickThroughMask(sel)` (per pixel, for round shapes). |
| `try/catch` | Every `OnFramer.*` returns a Promise and throws outside OnFramer. |
| `window.close()` | There is no close API. |

**Even better on Windows 11: native frosted glass.** `await OnFramer.backdrop({ type: "acrylic" })` puts real
acrylic behind the page (SDK 1.0.19+, OnFramer build 47+). The glass fills the whole window, so then the window
*is* the card (no 24px margin, no CSS shadow, no click-through, 8px radius) and the page background drops to a
wash: `tint: "#f6f7fb60"` + `rgba(255,255,255,.24)` light, `"#1c1e2480"` + `rgba(20,22,28,.40)` dark (measured
on real acrylic: text ≥ 4.5:1 over a white and a black desktop). It never throws: when it returns
`applied: "none"` (other browser, Windows 10, transparency off...), use the translucent panel above with its
margin, shadow and click-through. Same when it returns `live: false` (build 55+: no blur on a PC without a
graphics driver or over Remote Desktop): call `backdrop({ type: "none" })` and use the panel. Build both: window size, margin, shadow and click-through switch on `applied`,
again when the theme flips. The code: "native glass" in [reference.md](reference.md); example:
https://examples.onframer.io/standalone/Backdrop/. The templates with glass (`tray`, `launcher`, `bar`; the
`starter` card has none) read `?noglass` and show the fallback look: check both, with `onframer-cli dev . --query noglass` and, once installed, `onframer-cli apps open <id> --query noglass`
(MCP `open_app {id, query: "noglass"}`).

**When the user wants it spectacular** (liquid glass that bends light, a button that springs into a
capsule, colours that follow the voice): read [glass.md](glass.md) first. It has the tested recipes
(SwiftUI-style spring, microphone level, WebGL refraction shader, floating glass in Canvas 2D), what a
page can and can't see behind its window, and three examples to start from.

## 4. Run it

```powershell
cd $env:USERPROFILE\OnFramerApps\my-widget
onframer-cli dev .
```

It serves the folder on `http://127.0.0.1:5178/`, opens it as a transparent `--widget` with DevTools
available, and reloads on every save. Uncaught page errors appear there as `[page error] … (scripts.js:12)`:
a blank window usually has one. When the page sizes its window, dev prints and remembers that size (with
native glass on, the fallback size, card + 48); the next `apps install` writes it as `"window"` into
`onframer-pack.json` (the installed app opens at it). dev never writes that file. It also lists the
permissions the page uses (`note: this page uses …`), also before the file exists. Keys in that PowerShell window: `r` reload, `d` DevTools (in the
browser), `q` quit. Closing that window stops the app, so the user edits files from a second window or
the editor. Options: `--framed` (normal window with a title bar), `--port N`, `--query "a=1"`,
`--keep-open` (keep serving after the window closes). All: `onframer-cli help`.

**A normal (non-transparent) app window** only when the user asks for one: give the page an opaque
background and run it with `onframer-cli dev . --framed`.

Before you hand it back, look at it: over a light and a dark background, in light and dark mode (the
Design bar's last rule).

Do **not** run it as `file:///…/index.html` or by double-clicking: a `file://` page has no origin, and
the plugins (desktop-bridge, tray, notifications, storage) refuse it (WebSocket close code 4003).

## 5. Desktop features: desktop-bridge.js

Files, notifications, tray, global hotkeys, clipboard and app storage come from the Manager's
Desktop Bridge plugin. Load it after `onframer.js`:

```html
<script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.28-beta/desktop-bridge.js"></script>
```

Never hardcode a Manager port in a socket you open yourself (`ws://127.0.0.1:9093`): use
`OnFramer.portFor(9093)` (SDK 1.0.28+). A custom (white-label) build runs its plugins on other
ports; the SDK clients already handle it.

Pages served by `onframer-cli dev` (`http://127.0.0.1:…`) may connect by default. Calls reject with
"desktopBridge plugin not running" until the socket is up, so wait for it once:

```javascript
const db = DesktopBridge.connect();                       // reconnects by itself
const bridgeUp = new Promise((ok) => db.onStatus((up) => up && ok()));

// Settings that survive closing the app: the app's own JSON file in the user folder.
// widget: letters, digits, - and _ (max 64). data: an object of STRING values (JSON.stringify
// arrays/objects), up to 5 MB. Nothing saved yet → { savedAt: 0, data: {} }.
async function loadSettings() {
  try { await bridgeUp; return (await db.call("storageLoad", { widget: "Reloj" })).data; }
  catch (e) { return JSON.parse(localStorage.getItem("settings") || "{}"); }   // plain browser
}
async function saveSettings(data) {                       // saves the whole object each time
  localStorage.setItem("settings", JSON.stringify(data));
  try { await bridgeUp; await db.call("storageSave", { widget: "Reloj", data }); } catch (e) {}
}
// e.g. const s = await loadSettings(); const h24 = s.h24 !== "0"; … saveSettings({ h24: h24 ? "1" : "0" });

await db.call("notify", { app: "Reloj", title: "Done", body: "Saved" }).catch(() => {});
```

Tray icon plus a global hotkey that shows/hides the app (both need the OnFramer Manager running; the
installer starts it, it lives in the tray):

```javascript
try {
  await OnFramer.tray({                                   // icon = the page favicon
    tooltip: "Notas",
    onClick: () => OnFramer.restoreFromTray(),
    menu: [
      { id: "show", label: "Show", onClick: () => OnFramer.restoreFromTray() },
      { id: "hide", label: "Hide", onClick: () => OnFramer.minimizeToTray() },
      { id: "quit", label: "Quit", onClick: () => window.close() },
    ],
  });
} catch (e) { console.warn("no tray icon:", e); }

db.onStatus(async (up) => {                               // register again after every reconnect
  if (!up) return;
  const { failed } = await db.hotkeys(["ctrl+alt+n"]);    // ctrl/alt/shift/win + a-z, 0-9, f1-f24, space
  if (failed.length) console.warn("taken by another app:", failed);
});
// Ask the window each time; never keep your own `hidden` flag: Esc, the tray menu and other apps change the
// window behind its back, and a window visible BEHIND another app must come forward, not hide.
async function show() {
  try { await OnFramer.restoreFromTray(); } catch (e) {}  // shows it WITH the keyboard focus (Manager build 50+)
  document.querySelector("input")?.focus();               // then focus your own field
}
async function hide() { try { await OnFramer.minimizeToTray(); } catch (e) {} }  // keyboard back to the app before (build 51+)
// focused = Windows gives this window the keyboard (build 52+; SDK 1.0.24+ fills it in before). NOT
// document.hasFocus(): it is true for a window the Manager/open_app opened behind another app, so the first
// press would hide it instead of bringing it up.
async function toggle() {                                 // in front with the keyboard: hide; else show
  let front = !document.hidden && document.hasFocus();   // a normal browser
  try {
    const s = await OnFramer.windowState();
    front = s.visible && !s.minimized && (typeof s.focused === "boolean" ? s.focused : document.hasFocus());
  } catch (e) {}
  front ? hide() : show();
}
db.on("hotkey", toggle);
addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
// A tray-only app: no taskbar button (SDK 1.0.23+, Manager build 51+; also leaves Alt+Tab). Older: skipped.
try { if (typeof OnFramer.skipTaskbar === "function") await OnFramer.skipTaskbar(); } catch (e) {}
```

Hotkeys work only while the page is open (released when it closes). `db.onStatus(f)` runs `f` the first
time after the current script has finished, so it may use `let`/`const` declared further down.

**Clipboard history and other tray apps:** `db.onClipboard((text) => add(text), { whileHidden: true })` gets
every copy, also while the window is hidden in the tray (the plugin pushes them on the `clipboard` topic;
`apps install` adds the permission `desktopBridge:clipboard` and the topic). Skip the text you wrote yourself
with `clipboard.write`. Copy a result with `await db.call("clipboard.write", { text })` (permission
`desktopBridge:clipboard`). The tray menu is a plain Windows menu (labels only); after a Show from it, Esc gives
the keyboard back to the last app the user had in front (Manager build 53+; before, maybe another widget).

**Reminders and timers in a tray app:** a hidden page's timers are slowed down (and skipped during sleep), so
store the due time and check it every ~15 s against `Date.now()` (a day counter: compare
`new Date().toDateString()` in the same check). Show the reminder card with
`OnFramer.restoreFromTray({ activate: false })` (on top, the user keeps typing in their app; SDK 1.0.25+,
Manager build 54+) plus `db.notify({ title, body, app, onClick: show })` (a click on the toast calls `onClick`,
desktopBridge build 54+; otherwise a click only closes it). No text box in the app: call
`document.activeElement?.blur()` after showing it, or the last button keeps its `:focus-visible` ring.
In PowerShell, quote a query with `&`: `onframer-cli dev . --query "every=1&noglass"`.

**Start every tray app with `onframer-cli new <name> --template tray`** (ClipboardHistory: bottom-right corner)
**or `--template launcher`** (Snippets: a hotkey launcher near the top centre of the work area, like Windows' own
launchers, then where the user leaves it). Each is the whole pattern in one place: this toggle, Esc,
`skipTaskbar`, the tray menu, native glass with the fallback panel (`?noglass`), the first start with
`freeSpot(…, inset)` kept 12 px in from the screen edges (a glass card has no margin of its own), the saved
position, the search box focused when it opens (also the first time), storage, and `"window": {"startInTray":
true}` so the installed app starts hidden in the tray when the Manager reopens it. Keep the structure, replace
the content.

Use this desktopBridge storage for apps you build. `OnFramer.storage` is for widgets published in the
OnFramer gallery; don't use it for a user's own app. For everything else (`db.saveFile`, tray,
`db.hotkeys`, clipboard, media keys…) read the desktopBridge part of [reference.md](reference.md)
before writing the call: the exact names and arguments are there. Catch every call.

## 5b. Live data: onframer-providers.js

CPU, memory, network, disks, the song that is playing, battery, weather: one `subscribe` each, no socket code.

```html
<script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.28-beta/onframer-providers.js"></script>
```
```javascript
const P = OnFramer.providers;
const fail = (el) => (e) => { el.textContent = "–"; console.warn(e.message); };   // ALWAYS pass onError
P.subscribe("cpu",    (d) => cpu.textContent = Math.round(d.percent), { interval: 1000, onError: fail(cpu) });
P.subscribe("memory", (d) => ram.textContent = Math.round(d.percent), { onError: fail(ram) });
P.subscribe("media",  (d) => {                     // {hasSession, app, title, artist, album, playing, positionS, durationS, updatedAt}
  song.textContent = d.hasSession ? (d.title || "Unknown") + (d.artist ? " · " + d.artist : "") : "Nothing playing";
  const pos = d.playing ? Math.min(d.durationS, d.positionS + (Date.now() - d.updatedAt) / 1000) : d.positionS;
}, { onError: fail(song) });
```

- `onError` fires when the plugin is down (it keeps retrying) **or when an installed app lacks the permission
  or topic**; its message names what is missing. Without it the widget just shows no data.
- Media `positionS` is the position at `updatedAt` (ms); players report seldom, so extrapolate as above and
  redraw every second. A browser playing a bare `.mp3` reports its address as `title` (often without
  `https://`); show `d.displayTitle` (SDK 1.0.21+: the file name then). `album` is often empty.
- Weather "where I am": `navigator.geolocation` does not work in OnFramer. Subscribe to `weather` with no
  location (the city of the PC's time zone; `{auto: "ip"}` uses the public IP, only with the user's OK) or
  `{city}`; let the user type a city too. `d.code` is a WMO code: 0-1 clear, 2-3 cloudy, 45/48 fog, 51-67 rain,
  71-77 and 85-86 snow, 80-82 showers, 95-99 storm (the `bar` template maps them to icons).
- `onframer-power.js` (auto-pause) is **optional**: it stops animations and sources while a fullscreen app,
  battery or a covered window makes them pointless. A widget that only shows numbers can skip it.
- What an installed app needs in `onframer-pack.json`: `cpu`/`memory`/`network` → plugins `systemBridge`;
  `media` → plugins `desktopBridge` + topics `nowPlaying`; `disk` → `desktopBridge:files`; `windows` →
  `desktopBridge:windows`; `audio`/`desktop`/`tiling` → topics `audio`/`vdesk`/`tiling`. `apps install` adds
  them for you. The full table and every provider: reference.md ("Providers").

## 5c. Status bars and docks: OnFramer.appbar

A bar that owns a screen edge like the taskbar (maximized windows stop at it). **Start with
`onframer-cli new <name> --template bar`** (a copy of [TopBar](https://examples.onframer.io/standalone/TopBar/):
desktop, music with play/pause, CPU, memory, battery, weather, clock; light and dark, native glass, `?noglass`).

```javascript
// onframer-providers.js
const r = await OnFramer.appbar({ edge: "top", size: 32 });   // CSS px; r = {x, y, w, h} physical px
await OnFramer.appbar(null);                                  // give the edge back (automatic on close)
```

- **The Design bar has an exception for bars:** the window *is* the bar. Square corners (`corner: "square"`
  with glass), a 1px hairline on the inner edge only, no margin, no shadow, no drag grip, no click-through, and
  no tooltips under it (they get cut off): `aria-label` only. Chips 4–8 px shorter than the bar (22 px in a
  28 px bar). On a narrow screen (1024/800 px) the middle chip shrinks with an ellipsis and the extras hide:
  nothing overlaps. Tokens, type and light/dark stay the same.
- Height and edge: edit `BAR_SIZE` / `BAR_EDGE` at the top of the template's `scripts.js` (the installed app has
  no address options; `?size=28` only previews in `dev . --query size=28`).
- No taskbar button and no Alt+Tab entry: `appbar()` takes them off from SDK 1.0.27 (`r.taskbar === false`); on
  1.0.26 the template calls `OnFramer.skipTaskbar()` itself. Never `setPosition` a bar (1.0.27 rejects it): it
  stays on its edge; change the height with `appbar({size})`.
- The template asks only for what it shows. The GlazeWM/Komorebi workspaces (topic `tiling`) and auto-pause
  (`onframer-power.js`, topic `pause`) are optional, left in comments with how to turn them on; code in comments
  is not counted by `apps install`/`dev`.
- Leave `"window"` out of `onframer-pack.json`: dev and `apps install` record no size for a bar.
- SDK 1.0.26+ also shows the bar on every virtual desktop (`r.allDesktops`); with 1.0.25 it stays on the
  desktop it opened on. OnFramer build 55+ makes the window exactly `size` tall; on builds 54 and older Windows
  keeps it at least 39 px (48 px at 125 %), so there use `size: 40` or more.
- Installed permission: `desktopBridge` + `desktopBridge:appbar` (`apps install` adds them).

## 6. Install it in the Manager (where the app lives)

`onframer.exe` is only the window. Apps live in the **OnFramer Manager** (the tray app). An app has two
places, and only two:

| What | Where |
|---|---|
| Source (what you edit) | `%USERPROFILE%\OnFramerApps\<name>\` with `index.html` + `onframer-pack.json` (add `"window": {"width", "height"}`: the whole window incl. the margin, CSS px; `"startInTray": true` for a tray app) |
| Installed (daily use) | a widget pack inside the Manager: `%APPDATA%\OnFramer\<install id>\plugins\widgets\<id>\`, opened from the Hub |

When the app works and the user wants it installed, run (or tell them to run) from the app folder (`q` stops `dev` first):

```powershell
onframer-cli apps install          # the Manager asks Yes/No; nothing is installed until they click Yes
onframer-cli apps open <id>        # or open it from the Manager's Hub
```

- **You can't click Yes for them.** Say they must answer the Manager's window; never try to answer or bypass it.
- `onframer-pack.json` is written **only after their Yes** (a No changes no file). After the Yes, `install_app`
  returns what it added (`addedPermissions`, `addedTopics`, `addedNetwork`; everything on a first install) and the
  whole list (`permissions`): tell the user what the app may use.
- With the OnFramer MCP server connected you can do the same without a terminal: `install_app {folder}`,
  `open_app {id, query}`, `close_app {id}`, `list_apps`, `remove_app {id}`, `reset_app {id}`. Folders can be `C:\...`, `/mnt/c/...` or a
  WSL path like `/home/me/app`. A No in the Manager comes back as `cancelled: true` with `requested` (what the
  question asked for; build 52+): tell the user what they refused. `install_app` waits for the
  answer (the question closes as a No after 10 minutes or if the call is cancelled): tell the user to answer it now. Every tool and the scope
  it needs: reference.md, or https://docs.onframer.io/#onframer-cli-mcp.
- Not connected yet? One command, in PowerShell or in the WSL shell Claude Code runs in:
  `onframer-cli mcp setup` (in WSL: `onframer-cli.cmd mcp setup`; `--dry-run` shows the plan). Then a new
  session or `/mcp`. Another MCP client: `onframer-cli mcp setup --agent <name>` prints its config.
- Running `apps install` again after a change **updates** the app (same address and data) as the next
  version; `onframer-pack.json` then says the installed version (it doesn't change on a No).
- `apps list`, `apps close <id>` (no question), `apps remove <id>` (asks first, kept in `widgets\.trash`).
- `apps open <id> --query noglass` opens it with `?noglass` for that launch (the fallback look; reopens an open app).
- A bug only in the installed app? `apps open <id> --devtools` (MCP `open_app {id, devtools: true}`) reopens it with
  DevTools and prints a CDP port on 127.0.0.1 (`devtoolsPort` in JSON): read its console and DOM there (build 57+).
- Moving to another PC: `onframer-cli backup export` / `backup import <file>` / `backup undo` (build 58+) carry the
  installed apps and their data in one `.ofbackup` file; keys and code only on request. Details: reference.md.
- `"window": {"startInTray": true}` (written by `new --template tray|launcher`): when the Manager reopens the
  installed app (sign-in, `manager restart`) it starts hidden in the tray; the hotkey or tray icon shows it.
  Opening it from the Hub or with `apps open` shows it (build 53+).
- The first install writes `onframer-pack.json` (id, name from `<title>`, description from
  `<meta name="description">`, version, permissions, the hosts the page uses as `permissions.network`). The installed app gets
  **only those permissions** (the `dev` page gets all). `apps install` adds what the page uses (providers too),
  and `dev` lists the ones `onframer-pack.json` doesn't (after the address) when some are missing. `permissions.plugins`:
  `desktopBridge` (notify, storage, open links), `desktopBridge:save` (`db.saveFile`),
  `desktopBridge:hotkeys` (`db.hotkeys`), `desktopBridge:clipboard`, `:media`, `:files`, `:appbar` (status
  bars), `:windows` (see and move other apps' windows), `:screen`,
  `systemBridge` (cpu/memory/network). `permissions.topics`: `nowPlaying` (media), `audio`, `vdesk`, `tiling`,
  `pause` (onframer-power.js), `keys`/`mouse`, `clipboard` (`db.onClipboard`). A missing topic is refused silently by the plugin; the SDK then
  calls `onError` / `db.on("refused", …)`.
- The installed app has its own data (another origin): what was saved while testing in `dev` stays there. Its
  `storageSave` file is `%APPDATA%\OnFramer\<install id>\widgets\pack-<app id>\storage.json`.
  `onframer-cli apps reset <id>` (MCP `reset_app`) deletes it, the app's localStorage and its window place after
  the user's Yes, so it starts like the first time; the app stays installed.
- **Start with Windows:** an installed app left open comes back at sign-in (the Manager starts with Windows and
  reopens open apps; Hub > Settings, both on by default; read them with `onframer-cli settings` or MCP
  `read_settings`). There is no per-app autostart flag: to keep an app,
  leave it open (`apps open <id>` once); closing it stops it coming back.
- Don't send the user to shortcuts, the webServer plugin or `file://` for daily use; `apps install` is the way.

## Gotchas that cost real users time

- Notepad can save `index.html.txt`. Check with `dir`; the file must be `index.html`.
- Save app data with desktopBridge storage, not only `localStorage`.
- Save files with `db.saveFile` (a Save-as dialog). Chromium's `showSaveFilePicker` can abort in a
  small widget.
- `monitorInfo()` and `setPosition()` use physical pixels on the virtual desktop. On a 150% screen
  CSS pixels differ; read the rects, don't hard-code sizes.
- A transparent page with nothing visible looks like "nothing happened". It is running; add a
  visible element or use `--framed` to see the window.
- `unmute` is lower-case (`unMute` doesn't exist).
- No `title=` tooltips on buttons (a late grey Windows tooltip): keep `aria-label` and style your own
  (`[data-tip]:hover::after`, as in the starter's `style.css`).
- The accent colour fails as text on the translucent panel (3.9–4.2:1): use `--accent-text` for text.
- Tray icons appear under Windows 11's `^` hidden-icons arrow.
- Two `onframer.exe` with the same `--user-data-dir` share one process; give each its own folder.
- `backdrop()` says `unsupported-build` only in `onframer-cli dev` windows: the CLI's own engine is older than
  the Manager's. Close the dev windows and run dev again, or pass `--exe` with the Manager's `onframer\onframer.exe` (glass.md).

## What to hand back to the user

1. The files written, with their full paths.
2. The exact PowerShell lines to run, starting with the `cd`.
3. What they should see, and how to stop it (`q` in the PowerShell window).
4. How to install it in the Manager when they're happy with it (`onframer-cli apps install` or MCP `install_app`; they click Yes).
5. Anything you could not verify, and whether the app meets the look (panel, transparency, light/dark).
