# Building a desktop app with OnFramer

Drop this file into your project root so your AI assistant (Claude Code, Cursor, etc.)
knows how to build OnFramer desktop apps without you explaining anything.

## What OnFramer is

OnFramer wraps your **web app (HTML/CSS/JS) in a Chromium (CEF) desktop shell** with
native window control exposed through `window.OnFramer`. Build the UI as a normal web
page; OnFramer gives it desktop powers: positioning, transparency, click-through,
multi-monitor, fullscreen, always-on-top, audio mute, plus Node plugins for hardware.

**Use it when** you want a desktop app from web tech AND need things Electron makes hard:
transparent/see-through widgets, click-through overlays, multi-monitor grid placement,
HUDs, streamer overlays, kiosks. It runs the **latest stable Chromium** (158), so every
modern web API works (WebGPU, WebRTC, getUserMedia, File System Access, Notifications…).

## JavaScript SDK

Load it, then call `OnFramer.*`. **Every method returns a Promise.** Always wrap calls in
`try/catch` so the page still works when opened in a normal browser.

```html
<script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.28-beta/onframer.js"></script>
```

| Method | Does |
|---|---|
| `setPosition(left, top, width, height)` | Move + resize (pixels, virtual desktop coords). Keeps the size when the move lands on a monitor with another scale (1.0.18+) |
| `monitorInfo()` → `object[]` | Monitors with `rcMonitor`/`rcWork` rects in physical pixels (`setPosition` too): multiply CSS sizes by `devicePixelRatio`; `primary: true` on the main one (1.0.14+) |
| `maximize()` / `restore()` / `minimize()` | Window state |
| `isMinimized()` / `isMaximized()` / `isAlwaysOnTop()` → `bool` | Query the window state (`isMaximized`/`isAlwaysOnTop` 1.0.16+) |
| `windowState()` → `{x, y, width, height, minimized, maximized, fullscreen, alwaysOnTop, visible, focused}` | Where the window is now, in physical pixels like `setPosition` (1.0.16+, exact on build 31+; older builds get an estimate from `screenX`). Use it for "move to the next monitor" or to save and restore the position. `focused`: the window has the keyboard (it is Windows' foreground window; build 52+). Older builds don't send it: SDK 1.0.24+ then fills in `document.hasFocus()`, which is also true for a window that opened behind another app |
| `fullscreen()` / `exitFullscreen()` | Fullscreen (transparency preserved in `--widget`) |
| `alwaysOnTop()` / `notAlwaysOnTop()` | Keep above other windows |
| `mute()` / `unmute()` | Window audio (note: `unmute`, not `unMute`) |
| `setIgnoreMouseEvents(ignore, {forward})` | **Whole-window click-through** — when `ignore` is true, clicks pass to the window behind. It pauses a running `clickThroughMask`/`clickThroughRegions` and `false` turns it back on (1.0.16+) |
| `clickThroughRegions(selector)` / `stopClickThroughRegions()` | **Per-region click-through** — only matching elements' bounding boxes catch clicks; transparent areas pass through automatically |
| `clickThroughMask(selector, {cell})` / `stopClickThroughMask()` | **Per-pixel click-through** — rasterises each widget's `border-radius` + CSS `clip-path` shape, so rounded/circular widgets pass clicks through their transparent corners (build 148+) |
| `backdrop({type, corner, tint, dark, method})` → `{ok, applied, method, reason}` | **Native frosted glass** behind the transparent page (Windows 11, SDK 1.0.19+ on an OnFramer build with `Window.SetBackdrop`): `type` `"acrylic"` (live blur + tint, the default), `"blur"` (plain live blur, no tint), `"mica"`/`"mica-alt"` (wallpaper tint, not a blur), `"none"`; `corner` `"round"` (8px, default) / `"small"` (4px) / `"square"`; `tint` `"#RRGGBBAA"` (acrylic only); `dark` for dark mica. Never rejects: `applied: "none"` + `reason` (`not-onframer`, `unsupported-build`, `os-too-old`, `transparency-off`, `wallpaper`) means no material, so paint the normal translucent panel. Adds `html.of-backdrop` while a material is on. The material fills the **whole window**. `applied` means *requested*: `live: false` (OnFramer build 55+; `liveReason` `no-gpu` on a PC or VM without a graphics driver, `remote-session` over Remote Desktop) means Windows draws it as a flat tint, no blur: then call `backdrop({type: "none"})` and paint the translucent panel, as for `applied: "none"` (the thin glass wash is too faint without the blur). Older builds don't send `live` |
| `tray({tooltip, icon, menu, onClick})` / `minimizeToTray()` / `restoreFromTray({activate})` | Tray icon + menu (the Manager owns the tray). `restoreFromTray()` shows the window again **with the keyboard focus**; `restoreFromTray({ activate: false })` shows it on top **without** it, so the person keeps typing in their app (a reminder card; SDK 1.0.25+, Manager build 54+, older ones take the focus), also right after a global hotkey while another app is in front (Manager build 50+; before, typing stayed in the other app). `minimizeToTray()` gives the keyboard back to the app that was in front before (Manager build 51+). The menu is a plain Windows menu: it can't be styled (for a styled one, open your own small panel from `onClick`) |
| `portFor(port)` → `number` | The port to use for a Manager service or plugin given its usual number (`9093` desktopBridge, `9099` tray...): the same number in the public product, the app's own port in a custom (white-label) build, which opens its pages with `?ofportbase=N` (1.0.28+). The SDK clients already use it; call it only for a socket you open yourself: `new WebSocket("ws://127.0.0.1:" + OnFramer.portFor(9093))` |
| `skipTaskbar(skip = true)` | No taskbar button (and no Alt+Tab entry) for this window: for tray apps shown by a hotkey. `skipTaskbar(false)` puts it back. SDK 1.0.23+, Manager build 51+; check `typeof OnFramer.skipTaskbar === "function"` and catch it. `OnFramer.appbar()` does it for a bar by itself (SDK 1.0.27+) |
| `appWindows()` → `[{x, y, width, height}]` / `freeSpot(rcWork, W, H, others, gap, inset)` → `{x, y}` | Where the **other** OnFramer windows are (physical px; Manager build 50+, rejects on older ones), and the first free spot for a W×H window: the bottom-right corner, else just above or left of what is in the way. For the first start, so two apps don't open on top of each other (SDK 1.0.22+). `inset` (SDK 1.0.24+): physical px kept free along the screen edges; a glass card has no transparent margin, so pass `px(12)` or it touches the edge (on 1.0.23, shrink `rcWork` by 12 px yourself) |
| `storage.get(key, fallback)` / `storage.set(key, value)` / `storage.remove(key)` | JSON values in localStorage that **survive a new Chromium profile** (1.0.9+). On a widget page (`/standalone/<Name>/`) with the desktopBridge plugin, the keys a widget writes (also plain `localStorage.setItem`) are copied to the user folder and put back on a fresh profile (one automatic reload). `storage.ready` resolves when the copy is loaded |

```javascript
// Place a half-width panel on the active monitor's work area
const [m] = await OnFramer.monitorInfo();
// SDK 1.0.10+ adds m.rcWork; older versions only send flat keys ("rcWork.left").
const w = m.rcWork ?? { left: m["rcWork.left"], top: m["rcWork.top"], right: m["rcWork.right"], bottom: m["rcWork.bottom"] };
await OnFramer.setPosition(w.left, w.top, (w.right - w.left) / 2, w.bottom - w.top);
```

Multi-monitor grid helpers live in `onframer-utils.js` (`ofScreens.onGrid(...)` + the
`?ofpos=CxR_S-C-R-A` URL — columns×rows _ screen-col-row-adaptSize).

## Design bar (always)

People choose OnFramer for desktop widgets and apps that look **premium and native**: see-through,
rounded, light, floating over the desktop. A plain opaque rectangle with default HTML controls is a failed
result, even if it works. Every app you build meets this bar unless the user explicitly asks otherwise:

1. **Frameless + transparent.** Apps run as `--widget` (`onframer-cli dev` and installed apps always do):
   `html, body { margin: 0; background: transparent; }`. Never paint the whole window.
2. **One floating panel** (or a few cards): `border-radius: 16–24px`, a translucent tinted surface
   (dark `rgba(18,20,26,.84)`, light `rgba(255,255,255,.84)`), a 1px hairline border
   (`rgba(255,255,255,.10)` dark / `rgba(0,0,0,.08)` light) and a soft shadow that fits in the margin
   (`0 6px 18px rgba(0,0,0,.24), 0 1px 3px rgba(0,0,0,.12)`). Keep 24px of transparent margin around it
   inside the window: the shadow fades out within it, so the window edge never cuts it (a bigger shadow
   needs a bigger margin, or it ends in a hard line). `backdrop-filter` only blurs the page itself, not the
   desktop: get the glass look from translucency, not blur.
3. **Clicks go through the empty parts:** `OnFramer.clickThroughRegions('.panel')` (rounded or circular
   shapes: `clickThroughMask`), so the transparent margin never blocks the desktop.
4. **Movable:** a header or grip with `-webkit-app-region: drag` (its buttons `no-drag`). No title bar.
   Make the whole top of the card drag, its padding included: people press just above the title. Pull the
   header over the panel's padding (`.grip { margin: -12px -12px 0; padding: 12px 12px 0 16px; }` for a
   `padding: 12px` panel); only the drag region moves the window, the rest of the panel never does.
5. **Sized and placed on purpose:** the window is the panel plus the 24px margin on each side, never
   the whole screen. The first time, the app puts itself where it belongs, e.g. the bottom-right corner of the
   work area (`monitorInfo()` `rcWork`); after that it opens **where the user left it** (save the position,
   code below). Two apps that always take the same corner open exactly on top of each other: on the first
   start take `OnFramer.freeSpot(rcWork, W, H, await OnFramer.appWindows())` instead of the bare corner (the
   starter does; keep the corner when `appWindows` is missing or rejects).
   `setPosition`/`monitorInfo` are physical pixels: physical = CSS px × `devicePixelRatio`. An installed app
   also opens at `"window": {"width", "height"}` from `onframer-pack.json` (the whole window incl. the margin,
   in CSS px) before the page moves it. When the page sets its own rect with `setPosition` (the templates do),
   the page wins: the Manager notices it and stops applying its own size and saved place to that app (build
   54+; build 53 could put its rect over the page's a moment after it, e.g. the no-glass size on a glass card).
6. **Type and spacing:** `font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
   13–15px text, 600 for titles, `font-variant-numeric: tabular-nums` for numbers; an 8px spacing grid;
   one accent colour (fills, focus rings and icons; for accent-coloured **text** use `--accent-text`, rule 8).
   Icons as inline SVG (no icon fonts or CDNs that fail offline). Custom-styled
   controls, never raw browser defaults (buttons, inputs, checkboxes, scrollbars). Input placeholders use the
   muted token at full opacity (`::placeholder { color: var(--muted); opacity: 1; }`): Chromium's default grey
   and any `opacity` below 1 drop under 4.5:1 on the translucent panel. Tooltips too: no `title=`
   (a late, grey Windows tooltip); keep `aria-label` and show a small styled one, e.g.
   `[data-tip]:hover::after { content: attr(data-tip); position: absolute; … }` with a 400ms delay.
7. **Alive, not busy:** hover, active and `:focus-visible` states on every control; transitions
   120–200ms ease-out; appear with a short fade/scale; respect `prefers-reduced-motion`.
8. **Light and dark:** follow `prefers-color-scheme`, with an accent and an on-accent text colour per
   theme. Text (muted text too) must stay ≥ 4.5:1 on the translucent surface over both a white and a black
   desktop: blend the rgba surface over #fff and over #000 and check both. The tokens below pass (light
   muted 7.9 / 5.5, dark muted 6.0 / 10.0, button text 5.6 light / 7.1 dark); if you change the opacity or
   a colour, check again. Lower opacity makes the light panel grey and the muted text fail on a black desktop.
   The accent itself fails as text on the panel (light 3.9 over a black desktop, dark 4.2 over a white one):
   text in the accent colour (a "Saved" status, a link, a selected label) uses `--accent-text`, light
   `#4636d2` (7.7 / 5.3) and dark `#aca4ff` (5.2 / 8.6), which also pass on native glass.
9. **Calm:** no scrollbars at rest, no `alert()`/`confirm()` (inline UI instead), a friendly one-line
   empty state, nothing that blinks for attention.
10. **Look before you hand it back:** run it with `onframer-cli dev`, check it over a light and a dark
    background, and fix anything that looks like a web page in a box.

**Optional: native glass** (`OnFramer.backdrop()`, Windows 11). A real frosted material instead of the
translucent panel. Different page rules, because Windows paints the material over the whole window:
- The **window is the panel**: size the window to the card, no 24px outer margin, no CSS `box-shadow`
  (Windows draws the shadow), no click-through margin (`stopClickThroughRegions()`).
- `border-radius` **8px** with `corner: "round"` (4px with `"small"`) so the page matches the window's own
  rounded corners.
- The panel background drops to a thin wash and no border, with a `tint` per theme. Use these values, measured
  over live acrylic on a real Windows 11 PC so muted text stays ≥ 4.5:1 over a white AND a black desktop:
  light `tint: "#f6f7fb60"` + `--glass: rgba(255,255,255,.24)`, dark `tint: "#1c1e2480"` + `--glass: rgba(20,22,28,.40)`.
  Worst cases (light theme over a black desktop, dark theme over a white one): text 14.4 / 9.8+, muted 6.4 / 6.5,
  accent 4.53 / 4.56. Windows greys the material towards the desktop behind it whatever the tint alpha, so a
  thinner wash fails the accent (light .16: 4.44, dark .16: 3.79). The text tokens are the ones below.
- When it answers `live === false` (build 55+: no graphics driver, or a Remote Desktop session), Windows draws
  the material as a flat tint without blur, and the thin wash is too faint over it: ask for `type: "none"` and
  treat it as `applied === "none"` (the code below does).
- When it answers `applied === "none"` use the normal translucent panel (tokens below) with its 24px margin,
  shadow and click-through: other browsers, older builds, Windows 10, "Transparency effects" off and
  Remote Desktop sessions without them all land there. So **every glass app has both looks**: the window
  size, margin, shadow and click-through all switch on `applied` (code below), again when the theme flips.
- Over Remote Desktop, acrylic draws as a flat tint with square corners and no shadow (the RDP client
  composes no blur); it looks fine on the real screen.
- `"window"` in `onframer-pack.json`: the fallback size (card + 48 px); with glass on the page shrinks
  the window to the card. `onframer-cli dev` records that fallback size when `html.of-backdrop` is on (it
  adds the 48 itself), and `apps install` writes it.
- One material per app window, not for wallpapers (refused) or full-screen overlays (it switches off
  while the window is fullscreen and comes back after). Example: `/standalone/Backdrop/`.
- **Check the fallback look too.** The templates with native glass (`tray`, `launcher`, `bar`; the `starter` card
  has no glass, it is always the translucent panel) read `?noglass` and ask for `type: "none"` (code below):
  `onframer-cli dev . --query noglass` while you build, `onframer-cli apps open <id> --query noglass` (MCP
  `open_app {id, query: "noglass"}`, build 53+) for the installed app. Keep that switch in your app.

```css
.panel { margin: 24px; border-radius: 20px; background: var(--surface); border: 1px solid var(--line);
  box-shadow: 0 6px 18px rgba(0,0,0,.24), 0 1px 3px rgba(0,0,0,.12); }          /* fallback: the Design bar panel */
html.of-backdrop .panel { margin: 0; border-radius: 8px; box-shadow: none; border-color: transparent;
  background: var(--glass); }                                                      /* glass on: the window is the card */
```
```javascript
const dark = matchMedia("(prefers-color-scheme: dark)");
let glass = false, margin = 0, placed = false;    // margin: CSS px around the card in the window right now
async function look() {                           // backdrop() never rejects
  const noGlass = new URLSearchParams(location.search).has("noglass");   // preview the fallback look
  let r = await OnFramer.backdrop({ type: noGlass ? "none" : "acrylic", corner: "round", dark: dark.matches,
    tint: dark.matches ? "#1c1e2480" : "#f6f7fb60" });
  if (r.applied !== "none" && r.live === false) r = await OnFramer.backdrop({ type: "none" });  // flat, no blur: the panel
  glass = r.ok && r.applied !== "none";
  try { glass ? await OnFramer.stopClickThroughRegions() : await OnFramer.clickThroughRegions(".panel"); } catch (e) {}
  await place();
}
async function place() {                          // keeps the card's bottom-right corner where it is
  try {
    const dpr = devicePixelRatio || 1, px = (v) => Math.round(v * dpr), m = glass ? 0 : 24;
    const box = document.querySelector(".panel").getBoundingClientRect();
    const W = px(box.width + 2 * m), H = px(box.height + 2 * m);
    let right, bottom;
    if (!placed) {                                // first time: the corner, 12 px in (or a saved {right, bottom})
      const mons = await OnFramer.monitorInfo(), w = (mons.find((x) => x.primary) || mons[0]).rcWork;
      right = w.right - px(12); bottom = w.bottom - px(12);   // or freeSpot(w, W, H, others, px(8), px(12)), see below
    } else {
      const s = await OnFramer.windowState();
      right = s.x + s.width - px(margin); bottom = s.y + s.height - px(margin);
    }
    await OnFramer.setPosition(right + px(m) - W, bottom + px(m) - H, W, H);
    placed = true; margin = m;
  } catch (e) { /* not in OnFramer */ }
}
document.fonts.ready.then(look);
dark.addEventListener("change", look);           // new tint, and glass may have turned on or off
new ResizeObserver(() => placed && place()).observe(document.querySelector(".panel"));
```
`/standalone/Backdrop/` has the full version (it also saves the corner so the app opens where it was left).

**Exception: app bars and docks** (`OnFramer.appbar`, a status bar or dock that reserves a screen edge, below).
The window **is** the bar, touching the screen edge, so rules 2–5 change:
- No outer margin, no `border-radius` (square corners; with glass `corner: "square"`), no `box-shadow`, no
  click-through, no drag grip (`appbar` places it; it never moves: `setPosition` is refused while it is a bar,
  SDK 1.0.27+). No taskbar button and no Alt+Tab entry: `appbar` takes them off (SDK 1.0.27+; on 1.0.26 call
  `OnFramer.skipTaskbar()` after it, as the template does).
- A 1px hairline (`--line`) on the inner edge only: `border-bottom` for a top bar, `border-top` for a bottom one.
- Size it with `appbar({size})`, not `setPosition`, and leave `"window"` out of `onframer-pack.json` (dev and
  `apps install` record no size for a bar). 28–40 CSS px tall for a top bar; chips 4–8 px shorter than the bar
  (22 px in a 28 px bar, 26 px in a 32 px one; the template uses bar − 6), 6px radius.
- On a narrow screen (1024 or 800 CSS px wide: small displays, laptops at 125 %) nothing may overlap: the middle
  chip shrinks with an ellipsis and the low-priority items (date, meters, weather) hide first.
- No tooltips under it (the window is only as tall as the bar, they get cut off): `aria-label` only.
- Tokens, type, light/dark, glass tints and contrast stay exactly as above.
`onframer-cli new <name> --template bar` starts from `/standalone/TopBar/`, which follows all of this.
`/standalone/ClipboardHistory/` combines it with `freeSpot` (12 px in from the edges) and a tray app's hotkey.

Starting point (the same tokens as the StarterTemplate's `style.css`; copy it, then build the content):
```css
:root { color-scheme: light dark; --surface: rgba(255,255,255,.84); --line: rgba(0,0,0,.08);
  --text: #15171c; --muted: #4b5160; --accent: #5b4cf0; --accent-text: #4636d2; --on-accent: #fff; --chip: rgba(0,0,0,.06); }
@media (prefers-color-scheme: dark) { :root { --surface: rgba(18,20,26,.84); --line: rgba(255,255,255,.10);
  --text: #f2f3f7; --muted: #b8bdc8; --accent: #9a90ff; --accent-text: #aca4ff; --on-accent: #0e0c24; --chip: rgba(255,255,255,.08); } }
html, body { margin: 0; background: transparent; overflow: hidden; font: 14px/1.4 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: var(--text); }
::placeholder { color: var(--muted); opacity: 1; }                                  /* passes 4.5:1, like muted text */
.panel { width: 280px; margin: 24px; padding: 12px 16px 16px; border-radius: 20px; background: var(--surface);
  border: 1px solid var(--line); box-shadow: 0 6px 18px rgba(0,0,0,.24), 0 1px 3px rgba(0,0,0,.12); animation: in .18s ease-out; }
.grip { -webkit-app-region: drag; cursor: grab; display: flex; align-items: center; gap: 4px; }
.grip button { -webkit-app-region: no-drag; }
button { font: inherit; border: 0; border-radius: 10px; padding: 8px 12px; background: var(--accent); color: var(--on-accent);
  cursor: pointer; transition: transform .12s ease-out, filter .12s ease-out, background-color .12s ease-out; }
button:hover { filter: brightness(1.08); } button:active { transform: scale(.97); }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
button.icon { width: 28px; height: 28px; padding: 0; border-radius: 8px; display: grid; place-items: center; background: none; color: var(--muted); }
button.icon:hover { background: var(--chip); color: var(--text); filter: none; }
@keyframes in { from { opacity: 0; transform: scale(.98); } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
```
Size the window to the panel, put it in the bottom-right corner the first time and where the user left it
after that, and let the margin pass clicks through (the StarterTemplate's `scripts.js` has the same code,
with comments):
```javascript
(async () => {
  try {
    await document.fonts.ready;                                     // measure with the real font
    const dpr = devicePixelRatio || 1, box = document.querySelector(".panel").getBoundingClientRect();
    const W = Math.round((box.width + 48) * dpr), H = Math.round((box.height + 48) * dpr); // + 24px margin each side
    const mons = await OnFramer.monitorInfo();
    let p = null; try { p = JSON.parse(localStorage.getItem("pos")); } catch (e) {}   // {x, y} saved below
    const onScreen = p && mons.some(({ rcWork: r }) => p.x + W / 2 >= r.left && p.x + W / 2 < r.right && p.y + H / 2 >= r.top && p.y + H / 2 < r.bottom);
    const r = (mons.find((m) => m.primary) || mons[0]).rcWork;      // work area (no taskbar), physical px
    await OnFramer.setPosition(onScreen ? p.x : r.right - W, onScreen ? p.y : r.bottom - H, W, H);
    await OnFramer.clickThroughRegions(".panel");                   // the transparent margin passes clicks
    await OnFramer.alwaysOnTop();                                    // only if it should stay above other windows
    let last = "";                                                  // save where the user drags it
    setInterval(async () => {
      if (screenX + "," + screenY === last) return;                 // free to read; windowState() only on a change
      last = screenX + "," + screenY;
      const s = await OnFramer.windowState();
      try { localStorage.setItem("pos", JSON.stringify({ x: s.x, y: s.y })); } catch (e) {}
    }, 2000);
  } catch (e) { /* not in OnFramer: a normal browser */ }
})();
```
Real examples with this look: https://examples.onframer.io (the widget gallery).

## Run it while you build

```
onframer-cli dev <folder>
```
Serves the folder on `http://127.0.0.1:5178/`, opens it as a `--widget` with DevTools and reloads on
every save (installed with the Manager). Uncaught page errors show up in its output as `[page error] …
(scripts.js:12)`: a blank window usually has one there. When the page sizes its window, dev prints the size
and remembers it; dev never writes `onframer-pack.json`, the next `apps install` writes that size as `"window"`
when the file has none. On the first run dev also lists the permissions the page uses (`note: this page uses
…`). Closing or killing its window stops `dev` (it also watches the process and the DevTools port). A second `dev`
of the same folder on another port gets its own profile and window. In PowerShell, quote a query with `&`:
`onframer-cli dev . --query "every=1&noglass"` (also `apps open <id> --query "..."`). Use it instead of
`file://`: a `file://` page has no origin,
so the plugins (desktopBridge, tray, notifications) refuse it — desktopBridge closes with code 4003.

## Where the app lives (install it in the Manager)

`onframer.exe` is only the window. Apps live in the **OnFramer Manager** (tray app), which runs the plugins
and keeps apps across updates. An app has two places, and only two:

- **Source** (what you edit): `%USERPROFILE%\OnFramerApps\<name>\` with `index.html` and `onframer-pack.json`.
  Start every new app with `onframer-cli new <name> [--template starter|tray|launcher|bar]` (`--dir <folder>` for
  another parent folder). It copies a template that ships with the CLI (no network), writes this guide as
  `CLAUDE.md` and `AGENTS.md`, sets `<title>` (the app name: Hub, tray tooltip, taskbar), the `<h1>` (and
  `"name"` in `onframer-pack.json`, for tray and launcher) to `<name>` (capitalised when typed all in lower case: `new water` → "Water", folder `water`),
  and never touches an existing folder. To rename the app later, change `<title>`: `apps install` takes it as
  the name when `"name"` is missing or is still the folder's name. Pick the template by what the app is:
  | Template | Copy of | For |
  |---|---|---|
  | `starter` (default) | `/standalone/StarterTemplate/` (the clock card) | a widget that stays on screen: bottom-right corner (`freeSpot`), then where the user leaves it |
  | `tray` | `/standalone/ClipboardHistory/` | a tray app shown by a global hotkey or its tray icon (history, notes): bottom-right corner, hidden in the tray |
  | `launcher` | `/standalone/Snippets/` | a hotkey launcher (search, pick, Enter, Esc): opens near the top centre, then where the user leaves it |
  | `bar` | `/standalone/TopBar/` | a status bar that reserves the top screen edge on every virtual desktop (desktop, music, CPU, memory, weather, clock) |

  `tray` and `launcher` also write `onframer-pack.json` with `"window": {"startInTray": true}` (below). Keep the
  template's structure and replace its content. Add `<meta name="description" content="…">`: it becomes the
  description in the Hub. (Older CLI without `new`: copy the installer's starter, `Copy-Item -Recurse
  $env:USERPROFILE\OnFramerApps\my-onframer-app $env:USERPROFILE\OnFramerApps\<name>`, then change `<title>`.)
- **Installed** (daily use): a widget pack inside the Manager,
  `%APPDATA%\OnFramer\<install id>\plugins\widgets\<id>\`, served at `http://<id>.localhost:9097/w/<id>/`.

```
onframer-cli apps install [folder]   # the Manager asks Yes/No (default No); again after changes = update
onframer-cli apps list | apps open <id> | apps close <id> | apps remove <id>
onframer-cli apps open <id> --query noglass   # this launch with ?noglass: the templates' fallback look (build 53+)
onframer-cli apps open <id> --devtools        # reopen it with DevTools + a CDP port on 127.0.0.1 (printed; build 57+)
onframer-cli apps reset <id>         # asks Yes/No, then deletes what the app saved; it stays installed (build 53+)
```
`apps install` writes `onframer-pack.json` **only after the user's Yes** (a No leaves the folder as it was):
on a first install it creates it (id from the folder, name from the page `<title>`, description from
`<meta name="description">`, version, permissions, and the outside hosts the page uses as
`permissions.network`, the same list the Yes/No question shows); later installs add what is new. A UTF-8
BOM from Windows PowerShell's `Set-Content -Encoding utf8` is fine. `"window"` (the size the Manager opens the
installed app at, CSS px, the whole window incl. the transparent margin) comes from `onframer-cli dev`: run
the app there once before installing; dev records the size the page gave its window (with native glass on,
the fallback size, card + 48) and `apps install` writes it when the file has none. Without a dev run, write
`"window": {"width": W, "height": H}` yourself: the panel + 48. `"window": {"startInTray": true}` (a tray app):
when the Manager reopens the installed app (sign-in, `manager restart`) it starts hidden in the tray, not on
screen, and the hotkey or the tray icon brings it up (build 53+); opening it by hand (Hub, `apps open`,
`open_app`) shows it. Its `version` is the one installed, and an
install of the same version goes in as the next one (1.0.0 → 1.0.1). The installed app gets
**only the permissions listed there** (the dev page gets all). `permissions.plugins`: `desktopBridge`
(notify, storage…), `desktopBridge:save` (`db.saveFile`), `desktopBridge:hotkeys` (`db.hotkeys`),
`desktopBridge:clipboard`, `:media`, `:files`, `:appbar` (`OnFramer.appbar`/`allDesktops`), `:desktops`
(`db.call("vdeskSwitch", {index: 1})` = the second desktop, or `{id}`; indexes as in `vdeskList`, OnFramer build 66+), `:windows`
(see and move other apps' windows), `:screen`…, `systemBridge` (the `cpu`/`memory`/
`network` providers), `aiBridge`. `permissions.topics`: the desktopBridge pushes it listens to, `clipboard`
(`db.onClipboard`, with `desktopBridge:clipboard`), `nowPlaying`
(the `media` provider, `db.on("nowPlaying")`), `audio`, `vdesk`, `tiling`, `pause` (`onframer-power.js`),
`keys`/`mouse`. `apps install` adds what the code uses (also across files, and the providers you subscribe);
`onframer-cli dev` lists, after the address, the ones the page uses that the file doesn't list (before the file
exists, every one); code in comments doesn't count. A refused topic reaches the providers'
`onError` and `db.on("refused", …)`. Data saved while testing in `dev` is separate (another origin): the
installed app's `storageSave` file is `%APPDATA%\OnFramer\<install id>\widgets\pack-<app id>\storage.json`,
whatever `widget` name you pass (`<install id>`: the one folder under `%APPDATA%\OnFramer\`). To start an
installed app from scratch: `onframer-cli apps reset <id>` (or MCP `reset_app`): after the user's Yes it deletes
that file, the app's browser profile (localStorage) and its saved window place.
Install when the user asks you to: run `onframer-cli apps install <folder>` yourself, or use the MCP tool
`install_app` (below). The Manager shows them a Yes/No window with the permissions; only their click installs it,
so tell them to answer it. Never try to answer or bypass that window.

**Start with Windows.** An installed app the user leaves open comes back by itself: the Manager starts with
Windows and reopens the apps that were open when it stopped (Hub > Settings, "Start with Windows" and "Reopen my
widgets", both on by default; `onframer-cli manager restart` does the same). Read them with `onframer-cli settings`
(or the MCP tool `read_settings`): `startWithWindows` and `reopenWidgets`, read-only; the user changes them in the
Hub. There is no per-app autostart flag:
to have an app at every sign-in, leave it open (open it once with `apps open <id>`); closing it takes it off the
list, so it stays closed. A tray app with `"startInTray": true` comes back hidden in the tray.

## Backup and moving to another PC

A user moves a whole OnFramer setup with one file, `.ofbackup`.

- **Travels:** settings, installed apps, scenes, favorites, Control Room, common project settings, plugin
  settings and the user's own plugins. With data, also each app's `storage.json` plus its localStorage and IndexedDB.
- **Never travels:** cookies and logins (the user logs in again), the Proxy CA, the Hub token, the install id, caches.
- **Keys** (AI key, MCP tokens, Control Room LAN key and PIN) travel only when the user asks for them (`--keys`, or the
  "include keys" box).
- **Code** (the user's own plugins, live wallpapers, and which plugins are enabled and the start page in `overrides.xml`) is imported only
  when the user asks for it (`--with-code`, or the "Also import plugins that run code" box). Without it, this PC's values stay.
- **Never taken from a backup:** the plugin settings that decide who can reach this PC or what it serves (desktopBridge
  `allowedOrigins` and `launchers`, webServer `host` and `root`, Proxy `host` and `sites`, systemBridge and webSocketServer
  `host`, aiBridge `endpoint` and `allowedOrigins`). This PC's values stay; without them the plugin's defaults apply.
- **Add** installs what is missing and keeps this PC's settings. **Replace** makes this PC match the file (apps not in the file are kept).
- An app that says it came from the gallery but has no trusted signature is installed as a local app. An app whose files
  don't check out is skipped; the rest of the import goes on.
- Every import saves a copy of this PC first. **Undo** puts that copy back (the `onframer://` link stays registered).
- With the shared engine on, apps' browser data is not in the file (their `storage.json` still is). Turn it off before exporting.
- CLI:
  ```
  onframer-cli backup export [--out <file>] [--no-data] [--keys]
  onframer-cli backup import <file> [--mode add|replace] [--keys] [--with-code] [--yes]
  onframer-cli backup undo [--id <undo point>] [--yes]
  ```
  `--yes` skips the Manager's confirmation; without it, outside a terminal, the import is refused. From WSL the file must
  be under `/mnt/c/...` (Windows reads and writes it); an export run from another folder goes to Documents.
  `backup undo` goes back to the newest undo point; `--id` picks another (`before-import-<time>`, or `before-undo-<time>` to redo an undo).
- In the Hub, Settings has a **Backup** row. On a standard install a `.ofbackup` file opens the import page on a double-click.

## Live wallpapers

A live wallpaper is a web page OnFramer shows behind the desktop icons, one per monitor. No plugin permission
and no `onframer-pack.json` entry is needed just to be shown as one.

1. Build a normal app folder whose `index.html` fills the whole window (`html, body { margin: 0; height: 100% }`,
   size the canvas from `innerWidth`/`innerHeight` and again on `resize`). It is **not** a widget: opaque
   background, no panel, no drag grip, no close button, no click-through.
2. Install it: `install_app {folder}` or `onframer-cli apps install <folder>` (the user answers Yes/No).
3. Put it on screen: `set_wallpaper {url, monitor}` with the app's `url` from `list_apps`. `monitor` is
   `"primary"` (default) or 1, 2...; `{stop: true, monitor}` removes it. The URL must be an installed app,
   `localhost`, `127.0.0.1` or `examples.onframer.io`.

- **After a restart** the wallpaper comes back when OnFramer starts (it is saved; "Start with Windows" must be
  on for that to happen at sign-in). It also follows monitor changes.
- **It runs all day, so keep it cheap:** cap the frame rate (30 fps is plenty), draw static parts once to an
  off-screen canvas, and load `onframer-power.js` so it stops when nobody can see it:
  `OnFramer.onPause(({ paused }) => paused ? stopLoop() : startLoop());` (covered monitor, fullscreen app,
  battery, locked, Remote Desktop).
- You can't see the user's screen: ask them to look, or offer a `?speed=` or `?time=` switch to check states.

## Drive OnFramer from your agent (MCP)

OnFramer ships an MCP server (the mcpBridge plugin). Connect it once, from Windows or from the WSL shell
Claude Code runs in:
```
onframer-cli mcp setup                  # Claude Code; in WSL: onframer-cli.cmd mcp setup (--dry-run shows what it does)
onframer-cli mcp setup --agent cursor   # another MCP client: that name gets the scopes, the JSON to paste is printed
```
Then (new session or `/mcp`) you have these tools (an agent sees only the ones its scopes allow; setup gives
`read,widgets,apps,wallpaper`, build 77 and older leave `wallpaper` out (`--scopes wallpaper` adds it); `--scopes a,b` adds scopes, never removes the ones the agent has):

| Scope | Tools |
|---|---|
| read | `list_apps`, `list_widgets`, `list_projects`, `current_desktop` (an unnamed desktop is `"Desktop N"`, `named: false`), `read_settings`, `read_system_stats` |
| apps | `install_app {folder}`, `open_app {id, query}`, `close_app {id}`, `remove_app {id}`, `reset_app {id}` |
| widgets | `open_widget {name}`, `close_widget {name}`, `move_widget {name, monitor, zone}` |
| projects | `open_project {id}`, `close_project {id}` |
| notify | `notify {title, body}` |
| wallpaper | `set_wallpaper {url, monitor}` |

Folders can be Windows paths, `/mnt/c/...` or WSL paths like `/home/me/app` (opened as
`\\wsl.localhost\<distro>\...`). Install and remove still ask the user Yes/No in the Manager (it shows the
folder and "Requested by: <agent> (MCP)"); a No comes back as `cancelled: true` with `requested` (the plugins, topics and network the dialog showed; build 52+)
and changes no file: tell the user what they refused. After a
Yes, `install_app` returns what it added to `onframer-pack.json` (`addedPermissions`, `addedTopics`,
`addedNetwork`; everything on a first install) and the whole list (`permissions`): tell the user. `install_app`/`remove_app`
wait for that answer (progress notifications every 15 s; the question closes as a No after 10 minutes or if
your client cancels or disconnects): if your client has a short tool timeout, tell the user to answer
promptly (Claude Code: `MCP_TOOL_TIMEOUT=600000`). A tool refused for a missing scope says the fix:
`onframer-cli mcp setup --agent <name> --scopes <scope>` (adds it; the agent keeps its other scopes). Full reference:
https://docs.onframer.io/#onframer-cli-mcp

**"OnFramer Manager not running"?** The Manager is a tray app: it runs in the user's Windows session, not over
SSH (an installer run over SSH restarts a Manager that was running in the desktop session, build 46+, but never
starts one there). `onframer-cli version` still prints the installed build; ask the user to run `onframer-cli manager start`
in their Windows session (or log in: it starts with Windows).

## Launch arguments

```
onframer.exe --widget --dev --url=https://your.app/
```
- `--url=<url>` page to load · `--dev` DevTools
- `--widget` frameless **+ transparent** (the see-through widget mode)
- `?ofpos=3x2_1-2-1-1` (URL query) pre-position on a monitor grid cell; the page must load
  `onframer-utils.js` and call `ofScreens.init(1, 1)` on load (that reads it)
- `--proxy-server=127.0.0.1:9000` route through the Proxy plugin (HTML injection)
- `--user-data-dir=<path>` / `--cache-path=<path>` profile + cache

## Key patterns

- **Transparency**: launch with `--widget` AND set `html, body { background: transparent }`
  (or `rgba(…, 0)`). No API call. Transparency is preserved during fullscreen.
- **Click-through overlay**: three levels. `setIgnoreMouseEvents(true)` = whole window passes
  clicks. `clickThroughRegions(".ct-interactive")` = only the marked widgets' rectangles catch
  clicks, the transparent rest passes — automatic, no toggling. `clickThroughMask(".ct-interactive")`
  = **per-pixel**: rounded/circular/clip-path widgets pass clicks through their transparent corners
  too. Mark interactive elements with `class="ct-interactive"`. A "ghost mode" (whole widget
  click-through on top of a mask) is `setIgnoreMouseEvents(true)`; give it a way back that needs no
  mouse (global hotkey or tray menu item) that calls `setIgnoreMouseEvents(false)`.
- **Always-on-top widget**: `--widget` + `OnFramer.alwaysOnTop()` for HUDs/tickers.
- **Window icon = the page favicon**, NOT the exe. Add `<link rel="icon" href="/favicon.ico">`.
- **Multi-monitor**: read geometry from `monitorInfo()`; coords are pixels on the virtual
  desktop, so account for DPI scale.

## Node plugins (hardware / system, via WebSocket)

Node plugins reach what the browser can't (serial, BLE, USB, full OS) and talk to your
page over WebSocket. Bundled plugins: **Proxy** (HTML injection), **webSocketServer**
(window↔window messaging), **webServer** (static host), **systemBridge** (live CPU/RAM/
network on `ws://localhost:9092`). The hardware-bridge pattern:

```javascript
const ws = new WebSocket("ws://localhost:9092");
ws.onmessage = (e) => render(JSON.parse(e.data)); // { type: "system", cpuPercent, memUsedPercent, ... }
```
systemBridge sleeps until needed: in a page the Manager did not open, call `db.wake("systemBridge")`
first, or use the `cpu`/`memory` providers (they wake it).
Extend systemBridge with `serialport`, `@abandonware/noble` (BLE), or `node-hid`.

**desktopBridge** (`ws://127.0.0.1:9093`) gives a widget desktop powers through request/reply
messages: Windows notifications, clipboard, media keys, what's playing now (any app that reports to
Windows: Spotify, browsers), idle time, opening links. Use the ready client:

```html
<script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.28-beta/desktop-bridge.js"></script>
```
```javascript
const db = DesktopBridge.connect();                       // reconnects by itself
db.onStatus((up) => banner.hidden = up);                  // show "enable the plugin" when down (first call runs after this script)
await db.call("notify", { app: "MyApp", title: "Done", body: "Export finished" }); // app = sender name
// A click on the toast closes it (Windows) and, from desktopBridge build 54+, tells the page that showed it:
db.on("notifyClick", ({ id }) => show());                // id = the one notify resolved with ({ ok, id })
await db.notify({ app: "MyApp", title: "Time for water", body: "Click to log it", onClick: show }); // SDK 1.0.25+
// The app's own JSON file on disk (user folder, survives updates). Values are strings.
const { data } = await db.call("storageLoad", { widget: "MyApp" });
await db.call("storageSave", { widget: "MyApp", data: { tasks: JSON.stringify(tasks) } });
// Global hotkey (only this page gets it; released when the page closes). Re-register on reconnect.
await db.hotkeys(["ctrl+alt+t"]);
db.on("hotkey", ({ combo }) => toggle());
const { path } = await db.saveFile({ name: "tasks.json", content: json }); // Save as dialog → file ({canceled:true} if closed)
await db.wake("systemBridge");                           // start a sleeping on-demand plugin (pages the Manager did not open)
const { text } = await db.call("clipboard.read");
await db.call("clipboard.write", { text: "42" });         // put text on the clipboard (desktopBridge:clipboard)
const stopClip = db.onClipboard((text) => history.unshift(text), { whileHidden: true }); // every new text copied anywhere
await db.call("media", { action: "playpause" });          // next | prev | volup | voldown | mute
const { seconds } = await db.call("idle");                // since the last input anywhere
const { hex, ctrl } = await db.call("cursorColor");       // pixel under the mouse (EyeDropper is unavailable in CEF)
const { png } = await db.call("capture", { x, y, w, h }); // screen region, physical px → base64 PNG
await db.call("keepAwake", { on: true });                 // released automatically when the page disconnects
const { files } = await db.call("recentFiles", { folder: "downloads", n: 10, icons: true }); // Downloads/Desktop/Documents
await db.call("openPath", { path: files[0].path });       // opens a file or folder inside the user's folder only
await db.call("launch", { id: "notepad" });                // only ids listed in the plugin config ("launchers")
const { monitors } = await db.call("monitors");            // physical px rects + brightness (DDC/CI / WMI)
await db.call("setBrightness", { index: 1, value: 40, via: monitors[1].brightness.via });
const { windows } = await db.call("windows");              // other apps, front first → moveWindow {hwnd,x,y,w,h}
await db.call("dim", { monitors: [{ ...monitors[1], opacity: 0.7 }] }); // click-through overlay; undim to remove
const { processes } = await db.call("processes", { n: 10 }); // CPU %/RAM grouped by app; endProcess {name}
const info = await db.call("sysinfo", {}, 25000);         // hardware + speed settings + startup apps (3rd arg: timeout ms)
const w = await db.call("wsl");
const { devices } = await db.call("audio");               // outputs; audioSet {id} makes one the default
const { ports } = await db.call("ports");                 // who listens on which TCP port
await db.call("warmth", { monitors: [{ ...monitors[0], kelvin: 3400 }] }); // night colours; restored on disconnect                            // Linux processes, memory {used, cache}, docker containers
db.on("nowPlaying", (t) => show(t.title, t.artist, t.playing));
```
Only origins listed in the plugin's `config.json` (`allowedOrigins`) may connect; add yours.

**Apps that live in the tray** (clipboard history, launchers, quick notes; shown by a global hotkey):
- `db.onClipboard(f)` gets every copy also while the window is hidden: the plugin watches the clipboard and
  pushes each new text on the `clipboard` topic (build 50+, SDK 1.0.22+). The installed app needs the permission
  `desktopBridge:clipboard` and the topic `clipboard` (`apps install` adds both). With an older plugin it polls
  `clipboard.read` instead; pass `{ whileHidden: true }` so it keeps polling while hidden (a hidden page's timers
  are slowed down, so a push is the only way not to miss copies). Your own `clipboard.write` comes back as a copy:
  skip that text.
- Show it with `await OnFramer.restoreFromTray()`, then focus your search box: the window takes the keyboard
  focus also from a hotkey (Manager build 50+). Hide it with `minimizeToTray()` (Esc); the keyboard goes back
  to the window that was in front when it was shown (Manager build 51+); after a Show from the tray menu, the
  last app the user had in front before opening the menu (build 53+; before, maybe another widget). Register the
  hotkey again in `db.onStatus((up) => up && db.hotkeys([...]))`. Never keep your own `hidden` flag for the
  toggle: Esc, the tray menu and other apps change the window behind its back. Ask the window each time, and
  use its `focused`, not `document.hasFocus()`: a window the Manager (or `open_app`) just opened is visible but
  often not in front, and `document.hasFocus()` says true anyway, so the first hotkey press would hide it:
  ```javascript
  async function show() {
    try { await OnFramer.restoreFromTray(); } catch (e) {}   // shown WITH the keyboard focus (build 50+)
    document.querySelector("input")?.focus();
  }
  async function hide() { try { await OnFramer.minimizeToTray(); } catch (e) {} }
  async function toggle() {                                  // in front with the keyboard → hide; else show
    let front = !document.hidden && document.hasFocus();    // a normal browser
    try {
      const s = await OnFramer.windowState();               // focused: build 52+; SDK 1.0.24+ fills it in before
      front = s.visible && !s.minimized && (typeof s.focused === "boolean" ? s.focused : document.hasFocus());
    } catch (e) {}
    front ? hide() : show();
  }
  db.on("hotkey", toggle);
  addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  try { if (typeof OnFramer.skipTaskbar === "function") await OnFramer.skipTaskbar(); } catch (e) {} // tray only: no taskbar button
  ```
- Where a hotkey launcher opens (a calculator, a search, a quick note): like Windows' own launchers, near the top
  centre of the work area (`x = (rcWork.left + rcWork.right - W) / 2`, `y = rcWork.top + (rcWork.bottom -
  rcWork.top) / 5`), not in a corner where the eye isn't. Still save where the user drags it and use that next
  time. A widget that stays on screen (clock, stats) keeps the bottom-right corner / `freeSpot`.
- Copy a result: `await db.call("clipboard.write", { text })` (permission `desktopBridge:clipboard`; with a
  clipboard watcher, skip that text when it comes back as a copy).
- A tray-only app has no taskbar button with `OnFramer.skipTaskbar()` (SDK 1.0.23+, Manager build 51+; it also
  leaves Alt+Tab). Without it, Windows shows one ("OnFramer") while the window is visible.
- **Timers and reminders in a tray app.** Chromium slows down the timers of a hidden page (a minute late, or
  more), and a PC that slept skips them. Never count on `setTimeout(remind, 45 * 60000)`: store the due time
  (`localStorage`/`storageSave`, so a restart keeps it), check it every ~15 s and compare with `Date.now()`; the
  check also catches up after sleep. A day counter: compare the date string (`new Date().toDateString()`) in
  the same check, so it resets at midnight even while hidden.
  ```javascript
  let due = Number(localStorage.getItem("due")) || Date.now() + EVERY;
  setInterval(() => {
    if (Date.now() < due) return;
    due = Date.now() + EVERY; localStorage.setItem("due", String(due));
    remind();
  }, 15000);
  ```
- **Show a reminder without taking the keyboard.** `restoreFromTray()` takes the focus, which is right for a
  hotkey but steals the typing when a timer fires. For a reminder: `await OnFramer.restoreFromTray({ activate:
  false })` (SDK 1.0.25+, Manager build 54+) puts the card on top while the person keeps typing in their app, plus
  a notification (`db.notify({ ..., onClick: show })`: a click on the toast then shows the card with the
  keyboard). Clicking a toast does nothing else: Windows closes it, and the page only hears about it through
  `notifyClick` / `onClick` (desktopBridge build 54+).
- **No text box in the app** (a reminder card, a timer): after `restoreFromTray()` call
  `document.activeElement?.blur()`. Else the button used last (Done, Snooze, or the one Esc left focused) still
  has the focus when the window comes back, and Chromium draws its `:focus-visible` ring on it.
- `db.onStatus(f)` calls `f` the first time right after the current script has run, then on every change, so
  it may use functions and `let`/`const` declared further down.
- **Start a tray app with `onframer-cli new <name> --template tray`** (a copy of
  https://examples.onframer.io/standalone/ClipboardHistory/) **or `--template launcher`** for a hotkey launcher
  (a copy of https://examples.onframer.io/standalone/Snippets/, opens near the top centre). Each is the complete
  pattern in one place: the hotkey toggle above, Esc to hide, `skipTaskbar`, the tray menu, native glass with the
  fallback panel (`?noglass`), the first start with `freeSpot` and its 12 px inset, the saved position, the
  search box focused when it opens (also the first time), `clipboard.write`, storage, and `"window":
  {"startInTray": true}` so the installed app starts hidden in the tray when the Manager reopens it. Keep that
  structure and replace the content.

**Auto-pause** (`onframer-power.js`, optional, load it after `onframer.js`): stop animation loops when
nobody can see them. OnFramer does NOT set `document.hidden` for a minimized widget, so don't rely on it.
Skip it for a widget that only shows numbers: without it nothing pauses except a hidden page.
```html
<script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.28-beta/onframer-power.js"></script>
```
```javascript
OnFramer.onPause(({ paused, reasons }) => paused ? stopLoop() : startLoop());
// reasons: minimized, covered, fullscreen (other app on this monitor), battery, locked, hidden;
// remote (Remote Desktop) only with { remote: true }: an RDP user is looking at the widget.
// <html data-of-paused="..."> is set while paused. A HUD over games: { ignore: ["fullscreen"] }
// An installed app needs the "pause" topic in onframer-pack.json (apps install adds it).
```

**Providers** (`onframer-providers.js`, load it after `onframer.js`, and after `onframer-power.js` if you use
it): live data for status bars and dashboards without writing any socket code. Each `subscribe` returns its
unsubscribe function; nothing runs for a provider nobody subscribed to, and everything stops while
the page is hidden (and, with `onframer-power.js`, while auto-paused).
```html
<script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.28-beta/onframer-providers.js"></script>
```
```javascript
const off = OnFramer.providers.subscribe("cpu", (d) => cpu.textContent = d.percent + "%", {
  interval: 2000,                                  // ms between callbacks (polled ones: between reads)
  onError: (e) => { cpu.textContent = "–"; console.warn(e.message); }, // plugin down (it retries) or a missing permission/topic
  // ignore: ["fullscreen"], onPause: ({ paused, reasons }) => ...   // per subscription, with onframer-power.js
});
off();
OnFramer.providers.state();                        // {paused, reasons}: why sources are stopped now
```
Always pass `onError` and show a calm "–" or empty state: an installed app without the permission or topic
gets no data otherwise. The last column is what `onframer-pack.json` must list (`apps install` adds it):
| Provider | Callback gets | Installed app needs |
|---|---|---|
| `cpu` | `{percent, cores, model, loadAvg}` | plugins `systemBridge` |
| `memory` | `{total, free, used, percent}` (bytes) | plugins `systemBridge` |
| `network` | `{rxPerSec, txPerSec, interfaces}` (bytes/s) | plugins `systemBridge` |
| `disk` | `{drives:[{name, label, size, free, used, percent}]}` (every 60 s) | plugins `desktopBridge`, `desktopBridge:files` |
| `battery` | `{supported, level 0-1, charging, chargingTime, dischargingTime}` | nothing (browser Battery API) |
| `media` | `{hasSession, app, title, artist, album, playing, positionS, durationS, updatedAt}` | plugins `desktopBridge`, topics `nowPlaying` (media keys: `desktopBridge:media`) |
| `audio` | `{peak, left, right}` 0-1, ~30/s while sound plays | plugins `desktopBridge`, topics `audio` |
| `windows` | `{foreground:{hwnd, process, title}}`; `{list:true}` adds `windows` | plugins `desktopBridge`, `desktopBridge:windows` |
| `desktop` | `{current, index, name, project, wallpaper}` virtual desktop | plugins `desktopBridge`, topics `vdesk` |
| `tiling` | `{wm:"glazewm"\|"komorebi"\|null, workspace, monitors:[{name, focused, workspaces:[{name, focused, displayed, windows}]}]}` (GlazeWM / Komorebi) | plugins `desktopBridge`, topics `tiling` |
| `weather` | `{tempC, code, isDay, windKph, place}`; opts `{lat, lon}`, `{city}`, none = the time zone's city, or `{auto: "ip"}` = the public IP's city (1.0.21+) | nothing (open-meteo.com; `{auto: "ip"}`: get.geojs.io) |

Media: `positionS` is where the player was at `updatedAt` (ms, like `Date.now()`); players report seldom, so
show `d.playing ? Math.min(d.durationS, d.positionS + (Date.now() - d.updatedAt) / 1000) : d.positionS` and
redraw every second. The fields are what Windows gets from the app: a browser playing a bare `.mp3` reports
the address as `title`, often without the scheme (`"soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3"`), and
`album` is often empty. Show `d.displayTitle` (1.0.21+: the file name, `"SoundHelix-Song-1"`, when the title is
an address or a path; else the title) and fall back to something tidy when it is empty.

Weather "where I am": `navigator.geolocation` never answers in OnFramer (CEF has no location service; it
times out with code 3). Subscribe with no location and the provider uses the city of the PC's time zone
(`Europe/Madrid` → Madrid): nothing but that city name leaves the PC. `{auto: "ip"}` finds the city by the
public IP instead (get.geojs.io, free, no key), which is closer but sends the user's IP to a third party: only
use it when the user agreed (e.g. a "Use my location" switch). `d.place` says which city. Let the user type a
city too (`{city}`), and say in the UI that the location is approximate.

Weather icons: `d.code` is a WMO weather code. Map it to a few inline SVG icons (the `bar` template has them):
```javascript
function wxKind(code, isDay) {                    // 0-1 clear, 2-3 clouds, 45/48 fog, 51-67 drizzle/rain,
  if (code <= 1) return isDay ? "sun" : "moon";   // 71-77 snow, 80-82 showers, 85-86 snow showers, 95-99 storm
  if (code === 45 || code === 48) return "fog";
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 51) return "rain";
  return "cloud";
}
```

**Status bars / docks** (`onframer-providers.js`): start with `onframer-cli new <name> --template bar` (a copy
of `/standalone/TopBar/`), and follow the Design bar's app-bar exception.
```javascript
const r = await OnFramer.appbar({ edge: "top", size: 32 });   // CSS px; top | bottom | left | right
// r = {x, y, w, h} (physical px) + allDesktops: true when the bar is shown on every virtual desktop (SDK 1.0.26+)
//   + taskbar: false when it has no taskbar button / Alt+Tab entry (SDK 1.0.27+; {taskbar: true} keeps them)
await OnFramer.appbar(null);                                  // give the edge back (also automatic on close)
await OnFramer.allDesktops(true);                             // any OnFramer window on every desktop (SDK 1.0.26+)
```
- `appbar` reserves the edge like the taskbar (maximized windows stop at it), moves and sizes the window onto it,
  keeps it on top, and from SDK 1.0.26 shows it on **every virtual desktop** (the reserved edge is the same on all
  of them; `{allDesktops: false}` keeps it on one). With SDK 1.0.25 the bar stays on the desktop it opened on and
  the edge is empty on the others.
- The window is exactly `size` tall on OnFramer build 55+. Builds 54 and older can't make a window shorter than
  Windows' minimum (39 px at 100 % scale, 48 px at 125 %): a smaller bar leaves a strip of transparent window over
  the top of maximized windows there, so on those builds use `size: 40` or more.
- It retries by itself when desktopBridge restarts; call it again after a failure (the template retries every
  5 s). Released when the page closes or the plugin stops.
- From SDK 1.0.27 the bar has **no taskbar button and no Alt+Tab entry** (`{taskbar: true}` keeps them; `r.taskbar`
  says which; `appbar(null)` puts them back), and `setPosition()` rejects while the window is a bar (moving it
  would leave the edge reserved and empty): change the height with `appbar({size})`.
- The template's height and edge are the constants at the top of its `scripts.js` (`BAR_SIZE = 32`,
  `BAR_EDGE = "top"`): edit them there. `?size=28` / `?edge=bottom` in the address only preview a size in dev
  (`onframer-cli dev . --query size=28`); the installed app has no address options.
- It asks only for what it shows. Two parts are optional and left out, so the install question doesn't list them:
  the tiling workspaces (GlazeWM / Komorebi; remove the `/*` `*/` around the `"tiling"` block: topic `tiling`) and
  auto-pause (add `onframer-power.js`: topic `pause`; the bar already stops while hidden). Code in comments is not
  counted as used by `apps install` and `dev`.
- Installed app permission: `desktopBridge` + `desktopBridge:appbar` ("Reserve a screen edge for this app …";
  `apps install` adds it). Older packs that list `desktopBridge:windows` keep working.

## On-device AI

Use **WebLLM** (`@mlc-ai/web-llm`) over **WebGPU** for local LLM inference — works in
OnFramer. (Chrome's Prompt API / Gemini Nano does NOT work in CEF; needs Google-internal
code.)


**In widgets, use `onframer-ai.js`** (`https://examples.onframer.io/assets/js/onframer-ai.js`): one
`OnFramerAI.create()` → `ready()` → `chat(messages, {onToken})` that uses the **aiBridge** plugin
(`ws://127.0.0.1:9094`, any OpenAI-compatible server, key kept on the PC) when running, else WebLLM
on the GPU. Put the task AFTER the text in the user message (small models ignore system prompts),
cap inputs (~4000 chars), and prefer aiBridge on integrated-GPU laptops (local models can hang them).
## DRM

Widevine/EME content decrypts and plays like in Chrome once **Protected video** is on: OnFramer doesn't ship
Google's CDM, it copies the one from the user's own Chrome or Edge. Check and turn it on with
`onframer-cli drm status` / `onframer-cli drm enable` (or Hub > Settings > Protected video), then reopen the
window. Serve your EME page over `https://` or `http://localhost` (EME is blocked on `file://` — opaque origin).
Netflix/Disney+ also need a commercial VMP-signed license (a contractual gate, not a flag).

## Gotchas (read these)

- Wrap every `OnFramer.*` call in `try/catch` — it throws in a plain browser.
- The unmute method is `unmute`, not `unMute`.
- Transparency needs `--widget` AND a transparent CSS background.
- `setPosition` is pixels on the virtual desktop; use `monitorInfo()` for HiDPI/multi-monitor.
- There is no `close()` API — use `window.close()`. No transparency API — it's `--widget` + CSS.
- `db.call("media", {action})`: play/pause, next, prev and stop go to the player's media session (build 49+).
  Volume and mute (and older builds) press a real media key, which also reaches your focused page as a
  keydown: Chromium then draws the `:focus-visible` ring on the button just clicked. If that bothers you, call
  `button.blur()` after a volume click.
- Plugins refuse `file://` pages: serve the folder (`onframer-cli dev <folder>`, or your own plugin).
- Tray (`OnFramer.tray`, `minimizeToTray`) and desktopBridge need the Manager running. The tray icon is
  the page favicon (or `tray({ icon })`). The tray menu is a plain Windows menu (labels only, no styling,
  icons or submenus); for a styled one, open your own small panel from the tray `onClick`.
- Dates and numbers: pages run in the Windows display language (`navigator.language`, `Intl`,
  `toLocaleString()`, build 50+; before, always en-US). Use `toLocaleString(undefined, …)`, never a fixed
  `"en-US"`; `onframer.exe --lang=es-ES` forces one.
  In Windows' tray settings every app's icon is listed as "OnFramer Manager" with the page `<title>` as
  its tooltip. `onframer-cli manager restart` restarts it (run it in the user's session, not over SSH): windows
  the Manager opened are reopened from scratch (keep state on disk), windows you started (`dev`, your own
  onframer.exe) keep running and reconnect through desktop-bridge.js and `tray()`.
  `onframer-cli plugins list` / `plugins enable <name>` manage plugins from a terminal; `plugins wake <name>`
  starts a sleeping plugin for a script with no page open; `onframer-cli version` shows the installed build.
- Several windows in one app: one page per window (each its own `<title>`), talking through webSocketServer;
  open extra windows with `onframer-cli widgets open "<url>"`. Each page gets its own tray icon and
  `restoreFromTray()` brings back that page's window (build 35+). https://docs.onframer.io/#complete-app-multi
- Plugin settings (port, `"host": "0.0.0.0"` to open one to the LAN) go in `settings.json` in the plugin's data
  folder (`%APPDATA%\OnFramer\<install id>\plugins\<name>\`), never in its `config.json` (updates replace it).
- To show a third-party site that refuses iframes, or restyle it: Proxy `settings.json`
  `"sites": [{ "host": "bbc.com", "allowFraming": true, "css": "header{display:none}", "js": "..." }]`
  (https://docs.onframer.io/#use-proxy). Don't tell users to install the Proxy certificate in Windows:
  widgets the Manager opens already trust it.
- Two `onframer.exe` with the same `--cache-path` share one process (without it they all use the `cache` folder
  next to the exe), and the second window ignores its own flags: give each its own `--user-data-dir` AND
  `--cache-path`.
- clickThroughRegions/Mask switch mode on mouse movement: in test scripts, move the pointer with real
  input (SendInput/mouse_event, Playwright) before clicking; SetCursorPos is not seen. Hover ~1 s before
  a click, and drag a `-webkit-app-region: drag` grip slowly (press, wait ~0.5 s, move in small steps):
  a jump-then-click or a fast synthetic drag can be lost (build 47+ takes a jump-then-click; touch and pen
  taps too). Drag with RELATIVE moves (SendInput `MOUSEEVENTF_MOVE`): with absolute positions
  (SetCursorPos, `MOUSEEVENTF_ABSOLUTE`) no Windows window drags up or left reliably, OnFramer or not.
  A grip drag is Windows' own window move: the window follows the pointer and stops where the pointer stops
  at the screen edge (it is not clamped). `alwaysOnTop()` works the same in dev and installed apps.
- UI Automation names of tray icons start with a space that Windows adds (`" Calc (Ctrl+Alt+K)"`; OneDrive's
  too): match test scripts with `-like "*Calc*"` or trim, the tooltip you pass has none.
- Your own Node plugin: a folder in the user plugins folder (Manager → Configuration → Open plugins
  folder) with `config.json` (`port`, `onDemand`), `index.js`, `start.bat`, `kill.bat`; full example:
  https://docs.onframer.io/#complete-app-plugin

## Rules for the assistant

When building an OnFramer app:
1. Load the SDK from the jsDelivr CDN; prefer `@v1.0.28-beta` (`windowState()`, ghost mode over a mask, click-through, `OnFramer.storage`, `monitorInfo().rcWork`/`primary`, tray that survives Manager restarts, `db.saveFile`, `db.wake`, `db.onClipboard`).
2. Wrap all `OnFramer.*` calls in `try/catch`; the page must not break in a browser.
3. Add a favicon `<link>` (it becomes the window icon).
4. Meet the **Design bar** above in every app: transparent `--widget`, a rounded translucent panel,
   click-through outside it, a drag grip, custom controls, light and dark. It is what OnFramer is for.
   (A status bar or dock: the app-bar exception, square and edge to edge.)
5. Prefer real web APIs (WebGPU, WebRTC, File System Access) over native shims when possible.
6. For hardware/OS access, design a Node plugin that bridges to the page over WebSocket.
7. Save app data with desktopBridge `storageSave`/`storageLoad` (or `OnFramer.storage` on a gallery
   widget page), not only localStorage. Export with `db.saveFile` (Save as dialog); Chromium's
   `showSaveFilePicker` can abort in small widgets.
8. Tell the user to run the app with `onframer-cli dev <folder>`, never as `file://`.
9. Start the app with `onframer-cli new <name> [--template starter|tray|launcher|bar]` (it makes
   `%USERPROFILE%\OnFramerApps\<name>\`) and keep it there; when it works, install it in the Manager with
   `onframer-cli apps install` or the MCP `install_app` tool (the user clicks Yes), not a shortcut or `file://`.

## Links

- Docs: https://docs.onframer.io · Examples: https://examples.onframer.io · Releases: https://onframer.io/releases
- API Playground (try every method): https://examples.onframer.io/standalone/Playground/
- Templates (`onframer-cli new`): https://examples.onframer.io/standalone/StarterTemplate/ (starter),
  /standalone/ClipboardHistory/ (tray), /standalone/Snippets/ (launcher), /standalone/TopBar/ (bar)
- Claude Code plugin with this guide as a skill (works in any folder): `/plugin install onframer --marketplace soft2help/onframer-js`
