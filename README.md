# OnFramer-JS

JavaScript SDK for [OnFramer](https://onframer.io), which runs a web page as a
Windows desktop window: widgets, overlays, status bars and tray apps written in
HTML, CSS and JavaScript.

[Website](https://onframer.io) · [Docs](https://docs.onframer.io) ·
[Examples](https://examples.onframer.io) · [Releases](https://onframer.io/releases)

## Quickstart

Install OnFramer (PowerShell, per user, no admin):

```powershell
iwr -useb https://onframer.io/installer | iex
```

Create an app and run it, reloading on every save:

```powershell
onframer-cli new my-widget
cd $env:USERPROFILE\OnFramerApps\my-widget
onframer-cli dev .
```

## Using the SDK

Load it from the CDN, pinned to a version:

```html
<script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.28-beta/onframer.js"></script>
```

A widget that stays on top and lets clicks through around its panel:

```html
<body style="background: transparent">
  <div class="panel" style="margin: 24px; padding: 16px; border-radius: 20px; background: #fff">
    Hello from OnFramer
  </div>

  <script src="https://cdn.jsdelivr.net/gh/soft2help/onframer-js@v1.0.28-beta/onframer.js"></script>
  <script>
    (async () => {
      try {
        await OnFramer.clickThroughRegions(".panel");
        await OnFramer.alwaysOnTop();
      } catch (e) {
        console.warn("Not running inside OnFramer:", e);
      }
    })();
  </script>
</body>
```

Every `OnFramer.*` call returns a promise and rejects outside OnFramer, so the
same page still opens in a normal browser.

## What you can do

- **Windows:** move, resize, minimize, maximize, fullscreen, always on top
- **Overlays:** transparent background, native frosted glass on Windows 11,
  click-through by window, by region or per pixel
- **Monitors:** read every screen and its work area, and place windows on them
- **Desktop:** tray icon, notifications, files and storage through the Manager
  plugins

## Files

| File | For |
|---|---|
| `onframer.js` | Window control. Start here |
| `desktop-bridge.js` | Notifications, files and other desktop features, through the Manager plugin |
| `onframer-providers.js` | Live system data for status bars and widgets |
| `onframer-power.js` | Pause widgets on fullscreen apps or on battery |
| `onframer-obs.js` | Control OBS from a widget |
| `onframer-dictate.js` | Record the microphone and get the text back |
| `onframer-utils.js` | Screen helpers |

The full reference, with every method and the common mistakes, is in
[docs.onframer.io](https://docs.onframer.io).

## Build OnFramer apps with Claude Code

This repository is also a Claude Code plugin marketplace. The `onframer` plugin
gives Claude the `onframer-app` skill: how to check the install, where to put the
app, a working transparent widget, how to run it with `onframer-cli dev`, the
desktop bridge plugins and the common mistakes.

In Claude Code:

```
/plugin install onframer --marketplace soft2help/onframer-js
```

On older Claude Code versions, in two steps:

```
/plugin marketplace add soft2help/onframer-js
/plugin install onframer@onframer
```

Then ask for an app ("make me a transparent clock widget with OnFramer").

---

Made at [Soft2Help](https://soft2help.net).

## License

MIT, see [LICENSE](LICENSE).
