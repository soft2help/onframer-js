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

- Prints a build number: installed. Go on. If it also says `Manager not running` (or another command says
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

## 2. One folder per app

Put each app in its own folder under `%USERPROFILE%\OnFramerApps\<app-name>\` with `index.html` at the
top. Always give the user the full path and the lines that create and enter it; beginners get lost on
"which folder":

```powershell
mkdir $env:USERPROFILE\OnFramerApps\my-widget    # "already exists" is fine
cd $env:USERPROFILE\OnFramerApps\my-widget
```

## 3. Start from this page (and keep the look)

**The look is the product.** People choose OnFramer for widgets that look premium and native: see-through,
rounded, floating over the desktop. A plain opaque box with default HTML controls is a failed result even
if it works. Every app you build keeps this look unless the user asks otherwise (the full rules with numbers
are the "Design bar" in [reference.md](reference.md)):

- transparent window, **one rounded translucent panel** (16–24px radius, hairline border, soft shadow);
- clicks outside the panel pass through; a drag grip instead of a title bar;
- Segoe UI Variable, an 8px spacing grid, one accent colour, **custom-styled controls** (never raw
  browser buttons, inputs or scrollbars), inline SVG icons;
- hover / active / `:focus-visible` states, 120–200ms transitions, `prefers-reduced-motion`;
- light **and** dark (`prefers-color-scheme`), readable over a white and a black desktop;
- no `alert()`/`confirm()`, a friendly empty state; look at it in `onframer-cli dev` before handing it back.

The page below already does all of this: one panel in the bottom-right corner, above every window, and
clicks anywhere else pass through to the desktop. Adapt it; keep the structure and the look.

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>My widget</title>                 <!-- tray tooltip and taskbar name -->
  <link rel="icon" href="data:,">           <!-- window/tray icon = favicon; data:, avoids a 404 -->
  <style>
    :root { color-scheme: light dark; --surface: rgba(255,255,255,.82); --line: rgba(0,0,0,.08);
      --text: #15171c; --muted: #5d6470; --accent: #6b5cff; --ghost: rgba(0,0,0,.06); }
    @media (prefers-color-scheme: dark) { :root { --surface: rgba(18,20,26,.80); --line: rgba(255,255,255,.10);
      --text: #f2f3f7; --muted: #a3a8b5; --ghost: rgba(255,255,255,.08); } }
    html, body { margin: 0; background: transparent; overflow: hidden;              /* see-through window */
      font: 14px/1.45 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: var(--text); }
    .panel { position: fixed; bottom: 24px; right: 24px; width: 320px; padding: 14px 18px 18px;
      border-radius: 20px; background: var(--surface); border: 1px solid var(--line);
      box-shadow: 0 12px 40px rgba(0,0,0,.35); animation: in .18s ease-out; }
    .grip { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
    h1 { font-size: 15px; font-weight: 600; margin: 0; flex: 1; }
    p { margin: 0 0 12px; color: var(--muted); }
    button { font: inherit; border: 0; border-radius: 10px; padding: 8px 12px; cursor: pointer;
      background: var(--accent); color: #fff; transition: transform .12s ease-out, filter .12s ease-out; }
    button:hover { filter: brightness(1.08); } button:active { transform: scale(.97); }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    button.icon { background: transparent; color: var(--muted); padding: 6px; display: grid; place-items: center; }
    button.icon:hover { background: var(--ghost); color: var(--text); filter: none; }
    @keyframes in { from { opacity: 0; transform: scale(.98); } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  </style>
</head>
<body>
  <main class="panel ct-interactive">
    <header class="grip">
      <h1>My widget</h1>
      <button class="icon" onclick="window.close()" aria-label="Close">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
    </header>
    <p>Hello from OnFramer.</p>
    <button>Do something</button>
  </main>
  <script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.18-beta/onframer.js"></script>
  <script>
    (async () => {
      try {                                   // OnFramer is missing in a normal browser
        const [m] = await OnFramer.monitorInfo();
        const r = m.rcWork;                   // work area (no taskbar), physical pixels
        await OnFramer.setPosition(r.left, r.top, r.right - r.left, r.bottom - r.top);
        await OnFramer.alwaysOnTop();
        await OnFramer.clickThroughRegions(".ct-interactive");  // only .ct-interactive catches clicks
      } catch (e) { console.warn("OnFramer:", e); }
    })();
  </script>
</body>
</html>
```

Why each piece is there:

| Piece | Reason |
|---|---|
| `background: transparent` + one `.panel` | Transparency = this CSS + the window opened as `--widget` (`onframer-cli dev` does that). There is no transparency API or `--transparent` flag. |
| `setPosition` to `rcWork` | The window opens at 800×600 in the screen centre. A full-work-area window lets CSS place things in screen corners. |
| `clickThroughRegions` | Everything outside the `.ct-interactive` rectangles passes clicks to whatever is behind (desktop, other apps, taskbar), so a full-screen widget doesn't block the screen. Three levels: `setIgnoreMouseEvents(true)` (whole window), `clickThroughRegions(sel)` (rectangles of `sel` catch clicks), `clickThroughMask(sel)` (per pixel, for round shapes). |
| `try/catch` | Every `OnFramer.*` returns a Promise and throws outside OnFramer. |
| No close API | Close with `window.close()` from a button. |

## 4. Run it

```powershell
cd $env:USERPROFILE\OnFramerApps\my-widget
onframer-cli dev .
```

It serves the folder on `http://127.0.0.1:5178/`, opens it as a transparent `--widget` with DevTools
available, and reloads on every save. Keys in that PowerShell window: `r` reload, `d` DevTools (in the
browser), `q` quit. Closing that window stops the app, so the user edits files from a second window or
the editor. Options: `--framed` (normal window with a title bar), `--port N`, `--query "a=1"`,
`--keep-open` (keep serving after the window closes). All: `onframer-cli help`.

**A normal (non-transparent) app window:** give the page an opaque background and run it with
`onframer-cli dev . --framed`. Skip `setPosition`/`clickThroughRegions` unless you need them.

Do **not** run it as `file:///…/index.html` or by double-clicking: a `file://` page has no origin, and
the plugins (desktop-bridge, tray, notifications, storage) refuse it (WebSocket close code 4003).

## 5. Desktop features: desktop-bridge.js

Files, notifications, tray, global hotkeys, clipboard and app storage come from the Manager's
Desktop Bridge plugin. Load it after `onframer.js`:

```html
<script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.18-beta/desktop-bridge.js"></script>
```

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
let hidden = false;
db.on("hotkey", () => {
  hidden = !hidden;
  hidden ? OnFramer.minimizeToTray() : OnFramer.restoreFromTray();
});
```

Hotkeys work only while the page is open (released when it closes).

Use this desktopBridge storage for apps you build. `OnFramer.storage` is for widgets published in the
OnFramer gallery; don't use it for a user's own app. For everything else (`db.saveFile`, tray,
`db.hotkeys`, clipboard, media keys…) read the desktopBridge part of [reference.md](reference.md)
before writing the call: the exact names and arguments are there. Catch every call.

## 6. Install it in the Manager (where the app lives)

`onframer.exe` is only the window. Apps live in the **OnFramer Manager** (the tray app). An app has two
places, and only two:

| What | Where |
|---|---|
| Source (what you edit) | `%USERPROFILE%\OnFramerApps\<name>\` with `index.html` + `onframer-pack.json` |
| Installed (daily use) | a widget pack inside the Manager: `%APPDATA%\OnFramer\<install id>\plugins\widgets\<id>\`, opened from the Hub |

When the app works and the user wants it installed, run (or tell them to run) from the app folder (`q` stops `dev` first):

```powershell
onframer-cli apps install          # the Manager asks Yes/No; nothing is installed until they click Yes
onframer-cli apps open <id>        # or open it from the Manager's Hub
```

- **You can't click Yes for them.** Say they must answer the Manager's window; never try to answer or bypass it.
- With the OnFramer MCP server connected you can do the same without a terminal: `install_app {folder}`,
  `open_app {id}`, `close_app {id}`, `list_apps`, `remove_app {id}`. Folders can be `C:\...`, `/mnt/c/...` or a
  WSL path like `/home/me/app`. A No in the Manager comes back as `cancelled: true`. Every tool and the scope
  it needs: reference.md, or https://docs.onframer.io/#onframer-cli-mcp.
- Not connected yet? One command, in PowerShell or in the WSL shell Claude Code runs in:
  `onframer-cli mcp setup` (in WSL: `onframer-cli.cmd mcp setup`; `--dry-run` shows the plan). Then a new
  session or `/mcp`. Another MCP client: `onframer-cli mcp setup --agent <name>` prints its config.
- Running `apps install` again after a change **updates** the app (same address and data) as the next
  version; `onframer-pack.json` then says the installed version (it doesn't change on a No).
- `apps list`, `apps close <id>` (no question), `apps remove <id>` (asks first, kept in `widgets\.trash`).
- The first install writes `onframer-pack.json` (id, name, version, permissions). The installed app gets
  **only those permissions** (the `dev` page gets all). `apps install` adds what the page uses, and `dev`
  prints `note: this page uses desktopBridge:save … not in onframer-pack.json` when one is missing. Names:
  `desktopBridge` (notify, storage, open links), `desktopBridge:save` (`db.saveFile`),
  `desktopBridge:hotkeys` (`db.hotkeys`), `desktopBridge:clipboard`, `:media`, `:files`, `:screen`.
- The installed app has its own data (another origin): what was saved while testing in `dev` stays there.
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
- Tray icons appear under Windows 11's `^` hidden-icons arrow.
- Two `onframer.exe` with the same `--user-data-dir` share one process; give each its own folder.

## What to hand back to the user

1. The files written, with their full paths.
2. The exact PowerShell lines to run, starting with the `cd`.
3. What they should see, and how to stop it (`q` in the PowerShell window).
4. How to install it in the Manager when they're happy with it (`onframer-cli apps install` or MCP `install_app`; they click Yes).
5. Anything you could not verify, and whether the app meets the look (panel, transparency, light/dark).
