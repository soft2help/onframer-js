/**
 * onframer-providers.js — live data for status bars and widgets, one call per kind of data.
 * Load it AFTER onframer.js (it also works alone, or in a normal browser with the plugins running).
 *
 *   const off = OnFramer.providers.subscribe("cpu", (d) => el.textContent = d.percent + " %", { interval: 2000 });
 *   off();   // stop
 *
 * Providers (what the callback gets):
 *   cpu      {percent, cores, model, loadAvg}                    systemBridge (ws://localhost:9092)
 *   memory   {total, free, used, percent}  bytes                  systemBridge
 *   network  {rxPerSec, txPerSec, interfaces:[{name, address}]}   systemBridge ("network" topic)
 *   disk     {drives:[{name, label, size, free, used, percent}]}  desktopBridge "drives", every interval (default 60 s)
 *   battery  {supported, level 0-1, charging, chargingTime, dischargingTime}   the browser's Battery API, no plugin
 *   media    {hasSession, app, title, artist, album, playing, positionS, durationS, updatedAt}   desktopBridge "nowPlaying" topic
 *   audio    {peak, left, right} 0-1, ~30/s while sound plays     desktopBridge "audio" topic
 *   windows  {foreground:{hwnd, pid, process, title}, windows?}   desktopBridge, every interval (default 1 s);
 *                                                                 {list:true} adds every app window
 *   desktop  {current, index, name, project, wallpaper}           desktopBridge "vdesk" topic (virtual desktops)
 *   tiling   {wm:"glazewm"|"komorebi"|null, workspace, monitors:[{name, focused, workspaces:[{name, focused, displayed, windows}]}]}
 *                                                                 desktopBridge "tiling" topic
 *   weather  {tempC, code, isDay, windKph, place}                 open-meteo.com; opts {lat, lon}, {city}, or nothing
 *                                                                 (= the time zone's city, nothing leaves the PC but the
 *                                                                 city name); {auto:"ip"} = the public IP's city via
 *                                                                 get.geojs.io (sends the IP to a third party: opt-in).
 *                                                                 Default every 15 min. No keys.
 *                                                                 navigator.geolocation is NOT available in OnFramer.
 *
 *   media notes: positionS is the position when the player last reported it, at updatedAt (ms since
 *   1970, like Date.now()); players report seldom (often only on play, pause or seek), so while playing show
 *   positionS + (Date.now() - updatedAt) / 1000. The data is what Windows reports for the app: a browser
 *   playing a bare .mp3 file reports its URL as the title (often without "https://"), and album is often "".
 *   displayTitle is the title to show: the file name ("SoundHelix-Song-1") when the title is a URL or a path.
 *
 * opts: interval (ms; for pushed data it is the minimum time between two callbacks), onError(err)
 * (the source is down, or an installed app lacks the permission or topic it needs: err.message says
 * which; it keeps retrying and the callback resumes by itself), plus the provider's own.
 * Nothing runs for a provider nobody subscribed to. While the page is hidden every source stops and
 * resumes afterwards. onframer-power.js is optional: load it and sources also stop while auto-paused
 * (fullscreen app, battery, covered...). Per subscription:
 *   ignore: ["fullscreen"]      pause reasons this subscription keeps running through ("hidden" too)
 *   onPause({paused, reasons})  called when this subscription stops or starts again because of a pause
 * OnFramer.providers.state() → {paused, reasons}: why sources are stopped right now.
 *
 *   const rect = await OnFramer.appbar({ edge: "top", size: 32 });   // reserve a screen edge (CSS px)
 *   await OnFramer.appbar(null);                                     // give it back
 * The window becomes a bar like the taskbar: maximized windows stop at it, and it is shown on every
 * virtual desktop (rect.allDesktops says whether Windows let it; {allDesktops: false} keeps it on one).
 * A bar has no taskbar button and no Alt+Tab entry (SDK 1.0.27+, through the Manager like skipTaskbar();
 * {taskbar: true} keeps them; rect.taskbar says which), and setPosition() refuses to move it off its edge.
 * Released by itself when the page closes or the plugin stops. Needs OnFramer + desktopBridge
 * (permission desktopBridge:appbar). OnFramer.allDesktops(true|false) pins any OnFramer window the same way.
 */
(function (global) {
  "use strict";
  // A custom build (white-label app) runs its plugins on its own ports. The Manager opens the page with
  // ?ofportbase=N (kept in this origin's localStorage for the next pages), or the page sets
  // window.ONFRAMER_PORT_BASE. Neither = the public ports 9090-9099. Same code in every SDK file.
  function ofPort(p) {
    var g = typeof window !== "undefined" ? window : {}, b = 0;
    try { b = +new URLSearchParams((g.location && g.location.search) || "").get("ofportbase") || 0; } catch (e) {}
    try { if (b) g.localStorage.setItem("onframer.portBase", String(b)); } catch (e) {}
    if (!b) b = +g.ONFRAMER_PORT_BASE || 0;
    if (!b) { try { b = +g.localStorage.getItem("onframer.portBase") || 0; } catch (e) {} }
    // A custom block: 20 ports from a multiple of 20 in 20000-48980; 9090-9099 → base+0..9, Proxy 9000 → base+10,
    // webServer 8088 → base+11 (the Manager's AppInstance.Port). Anything else: the port as given.
    if (!(b >= 20000 && b <= 48980 && b % 20 === 0)) return p;
    return p >= 9090 && p <= 9099 ? b + p - 9090 : p === 9000 ? b + 10 : p === 8088 ? b + 11 : p;
  }
  const DESKTOP_URL = "ws://127.0.0.1:" + ofPort(9093), SYSTEM_URL = "ws://127.0.0.1:" + ofPort(9092);
  const doc = global.document;
  const later = (fn) => setTimeout(fn, 0);
  const err = (m) => new Error(m);

  // ---- a socket that is open only while something needs it, and reconnects by itself ----
  function makeSource(url, hooks) {
    const s = { ws: null, up: false, need: 0, timer: null, fails: 0, seq: 0, waiting: new Map(), ready: [] };
    function open() {
      clearTimeout(s.timer); s.timer = null;
      if (!s.need || s.ws) return;
      let ws;
      try { ws = new global.WebSocket(url); } catch (e) { return retry(); }
      s.ws = ws;
      ws.onopen = () => {
        s.up = true; s.fails = 0;
        hooks.open && hooks.open();
        s.ready.splice(0).forEach((r) => r.ok());
      };
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m && m.id !== undefined && s.waiting.has(m.id)) {
          const w = s.waiting.get(m.id); s.waiting.delete(m.id); clearTimeout(w.t);
          return m.ok ? w.ok(m.result) : w.ko(err(m.error || "failed"));
        }
        hooks.message && hooks.message(m);
      };
      ws.onclose = () => {
        if (s.ws !== ws) return;
        const was = s.up;
        s.ws = null; s.up = false;
        s.waiting.forEach((w) => { clearTimeout(w.t); w.ko(err("plugin disconnected")); }); s.waiting.clear();
        hooks.down && hooks.down(was);
        retry();
      };
      ws.onerror = () => {};
    }
    function retry() {
      s.fails++;
      s.ready.splice(0).forEach((r) => r.ko(err("plugin not running (" + url + ")")));
      if (s.need) s.timer = setTimeout(open, Math.min(30000, 2000 * Math.pow(2, Math.min(4, s.fails - 1))));
      // An on-demand plugin may be asleep: ask for it (at most every 30 s), then connect at once.
      const now = Date.now();
      if (hooks.wake && s.need && !(s.wakeAt > now - 30000)) {
        s.wakeAt = now;
        // A wake that failed (desktopBridge itself restarting, e.g. a Manager restart) may be tried again soon.
        Promise.resolve().then(hooks.wake).then(() => { if (s.need && !s.ws) open(); }, () => { s.wakeAt = Date.now() - 25000; });
      }
    }
    function close() {
      clearTimeout(s.timer); s.timer = null;
      const ws = s.ws; s.ws = null; s.up = false;
      if (ws) { try { ws.close(); } catch (e) {} }
    }
    return {
      hold() { s.need++; open(); },
      release() { s.need = Math.max(0, s.need - 1); if (!s.need) close(); },
      get up() { return s.up; },
      send(o) { if (s.up) { try { s.ws.send(JSON.stringify(o)); } catch (e) {} } },
      // Request/reply; waits for the socket (held by the caller) up to `ms`.
      call(cmd, args, ms) {
        const go = () => new Promise((ok, ko) => {
          const id = ++s.seq, t = setTimeout(() => { s.waiting.delete(id); ko(err("timeout")); }, ms || 8000);
          s.waiting.set(id, { ok, ko, t });
          s.ws.send(JSON.stringify({ id, cmd, args: args || {} }));
        });
        if (s.up) return go();
        return new Promise((ok, ko) => { s.ready.push({ ok, ko }); open(); }).then(go);
      },
      _s: s,
    };
  }

  // ---- state ----
  const subs = new Set();           // {name, cb, opts, last, lastAt, timer, down}
  const cache = {};                 // provider → last value
  let paused = false;
  const topicCount = {};            // desktopBridge topic → active subscribers

  const desktop = makeSource(DESKTOP_URL, {
    open() {
      const topics = Object.keys(topicCount).filter((t) => topicCount[t] > 0);
      if (topics.length) subscribeTopics(topics);
      for (const s of subs) if (DEF[s.name].poll && s.active) poll(s);
      if (bar.want && bar.lost) { bar.lost = false; applyBar().catch(() => {}); }   // plugin restarted: reserve again
    },
    message(m) {
      if (m && typeof m.id === "string" && m.id.indexOf("sub:") === 0) return topicsReply(m.id.slice(4).split(","), m);
      if (!m || !m.event) return;
      const name = EVENT_TO[m.event];
      if (name) deliver(name, DEF[name].map ? DEF[name].map(m.data) : m.data);
    },
    down() { fail(["desktop"], "desktopBridge plugin not running"); if (bar.rect) bar.lost = true; bar.rect = null; },
  });
  const system = makeSource(SYSTEM_URL, {
    open() { if (anyActive("network")) system.send({ cmd: "subscribe", args: { topics: ["network"] } }); },
    message(m) {
      if (!m || m.type !== "system") return;
      deliver("cpu", { percent: m.cpuPercent, cores: m.cores, model: m.cpuModel, loadAvg: m.loadAvg });
      if (m.memTotal) deliver("memory", { total: m.memTotal, free: m.memFree, used: m.memTotal - m.memFree, percent: m.memUsedPercent });
      if (m.network) deliver("network", { rxPerSec: m.network.rxPerSec, txPerSec: m.network.txPerSec, interfaces: m.networks || [] });
    },
    down() { fail(["system"], "systemBridge plugin not running"); },
    // systemBridge sleeps until someone needs it. The Manager wakes it for the widgets it opens; for any
    // other page, desktopBridge asks the Manager (wakePlugin).
    wake() {
      desktop.hold();
      return desktop.call("wakePlugin", { name: "systemBridge" }, 20000).finally(() => desktop.release());
    },
  });

  // ---- provider definitions ----
  const pct = (used, size) => (size > 0 ? Math.round((used / size) * 100) : 0);
  const DEF = {
    cpu: { source: "system", interval: 1000 },
    memory: { source: "system", interval: 1000 },
    network: { source: "system", interval: 1000 },
    disk: { source: "desktop", interval: 60000, minInterval: 5000, poll: async () => {
      const r = await desktop.call("drives", {}, 15000);
      return { drives: (r.drives || []).map((d) => ({ name: d.name, label: d.label || "", size: d.size, free: d.free, used: d.size - d.free, percent: pct(d.size - d.free, d.size) })) };
    } },
    windows: { source: "desktop", interval: 1000, minInterval: 250, poll: async (o) => {
      const foreground = await desktop.call("foreground", {}, 5000);
      const out = { foreground };
      if (o.list) out.windows = (await desktop.call("windows", {}, 8000)).windows || [];
      return out;
    } },
    // updatedAt: when the player last reported positionS (Windows tells; 0 or missing → the arrival time).
    // displayTitle: a title that is a URL or a file path becomes the file name.
    media: { source: "desktop", topic: "nowPlaying", interval: 0, map: (d) => (d && typeof d === "object"
      ? Object.assign({}, d, { updatedAt: d.updatedAt || Date.now(), displayTitle: displayTitle(d.title) }) : d) },
    audio: { source: "desktop", topic: "audio", interval: 0 },
    desktop: { source: "desktop", topic: "vdesk", interval: 0 },
    tiling: { source: "desktop", topic: "tiling", interval: 0 },
    battery: { source: "battery", interval: 0 },
    weather: { source: "web", interval: 15 * 60000, minInterval: 5 * 60000, poll: (o) => weather(o) },
  };
  const EVENT_TO = { nowPlaying: "media", audio: "audio", vdesk: "desktop", tiling: "tiling" };

  const anyActive = (name) => [...subs].some((s) => s.name === name && s.active);

  // desktopBridge answers "subscribe" with the topics it accepted. An installed app gets only the topics in
  // its onframer-pack.json (permissions.topics); a refused one would stay silent forever, so say it.
  function subscribeTopics(topics) { desktop.send({ id: "sub:" + topics.join(","), cmd: "subscribe", args: { topics } }); }
  function topicsReply(asked, m) {
    const got = (m.ok && m.result && Array.isArray(m.result.topics)) ? m.result.topics : null;
    for (const t of asked) {
      if (got && got.includes(t)) continue;
      const why = got ? "desktopBridge refused the \"" + t + "\" topic: an installed app needs it in permissions.topics of onframer-pack.json"
        : "desktopBridge refused the subscription: " + (m.error || "unknown error");
      for (const s of subs) {
        if (!s.active || DEF[s.name].topic !== t || s.refused) continue;
        s.refused = true; s.down = true;
        if (s.opts.onError) { try { s.opts.onError(err(why)); } catch (e) {} } else if (global.console) global.console.warn("OnFramer.providers " + s.name + ": " + why);
      }
    }
  }

  function deliver(name, value, only) {
    if (value === undefined || value === null) return;
    cache[name] = value;
    const now = Date.now();
    for (const s of subs) {
      if (s.name !== name || !s.active || (only && s !== only)) continue;
      if (s.interval && s.lastAt && now - s.lastAt < s.interval - 50) continue;
      s.lastAt = now; s.down = false;
      try { s.cb(value); } catch (e) { later(() => { throw e; }); }
    }
  }
  function fail(sources, message) {
    for (const s of subs) {
      if (!s.active || !sources.includes(DEF[s.name].source) || s.down) continue;
      s.down = true;
      if (s.opts.onError) { try { s.opts.onError(err(message)); } catch (e) {} }
    }
  }

  // ---- polled providers ----
  async function poll(s) {
    clearTimeout(s.timer); s.timer = null;
    if (!s.active) return;
    try {
      const v = await DEF[s.name].poll(s.opts);
      if (!s.active) return;
      s.lastAt = 0;                       // polled: every result is delivered
      deliver(s.name, v, s);
    } catch (e) {
      if (!s.active) return;
      if (!s.down) { s.down = true; if (s.opts.onError) { try { s.opts.onError(e); } catch (x) {} } }
    }
    if (s.active) s.timer = setTimeout(() => poll(s), s.interval);
  }

  // ---- battery: the browser API (Chromium on Windows reads the real battery) ----
  let batt = null, battUsers = 0;
  function battValue(b) {
    return { supported: true, level: b.level, charging: b.charging, chargingTime: b.chargingTime, dischargingTime: b.dischargingTime };
  }
  function battStart() {
    if (battUsers++) { if (cache.battery) later(() => deliver("battery", cache.battery)); return; }
    const nav = global.navigator;
    if (!nav || typeof nav.getBattery !== "function") { later(() => deliver("battery", { supported: false })); return; }
    nav.getBattery().then((b) => {
      if (!battUsers) return;
      batt = b;
      const on = () => deliver("battery", battValue(b));
      b.onchargingchange = b.onlevelchange = b.onchargingtimechange = b.ondischargingtimechange = on;
      on();
    }).catch(() => deliver("battery", { supported: false }));
  }
  function battStop() {
    if (--battUsers > 0) return;
    battUsers = 0;
    if (batt) { batt.onchargingchange = batt.onlevelchange = batt.onchargingtimechange = batt.ondischargingtimechange = null; batt = null; }
  }

  // ---- media title: a browser playing a bare file reports its URL ("soundhelix.com/examples/mp3/x.mp3") ----
  function displayTitle(t) {
    t = String(t || "").trim();
    const url = /^[a-z][\w+.-]*:\/\//i.test(t) || /^[a-z]:[\\/]/i.test(t)
      || /^[\w-]+(\.[\w-]+)+(:\d+)?\/\S*$/i.test(t);              // host/path without a scheme
    if (!url) return t;
    let name = t.split(/[?#]/)[0].replace(/[\\/]+$/, "").split(/[\\/]/).pop() || t;
    try { name = decodeURIComponent(name); } catch (e) { /* keep it */ }
    return name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_+]+/g, " ").trim() || t;
  }

  // ---- weather (open-meteo.com: free, no key) ----
  // No {lat, lon} and no {city}: where the PC is. navigator.geolocation never answers in OnFramer (no
  // location provider in CEF), so by default the city of the time zone (Europe/Madrid → Madrid) through
  // open-meteo's geocoding. Only with {auto: "ip"} the public IP's city (get.geojs.io, free, no key): that
  // sends the user's IP to a third party, so the page has to ask for it.
  const places = {};
  const getJSON = async (url) => { const r = await fetch(url); if (!r.ok) throw err("HTTP " + r.status + " from " + url.split("/")[2]); return r.json(); };
  async function geocode(city) {
    if (!places[city]) {
      const g = await getJSON("https://geocoding-api.open-meteo.com/v1/search?count=1&format=json&name=" + encodeURIComponent(city));
      const r = g && g.results && g.results[0];
      if (!r) throw err("city not found: " + city);
      places[city] = { lat: r.latitude, lon: r.longitude, place: r.name + (r.country_code ? ", " + r.country_code : "") };
    }
    return places[city];
  }
  function zoneCity() {
    try {
      const z = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      return z.includes("/") ? z.split("/").pop().replace(/_/g, " ") : "";
    } catch (e) { return ""; }
  }
  async function here(byIp) {
    if (byIp && places[" ip"]) return places[" ip"];
    if (!byIp && places[" zone"]) return places[" zone"];
    if (byIp) try {
      const g = await getJSON("https://get.geojs.io/v1/ip/geo.json");
      const lat = Number(g.latitude), lon = Number(g.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return (places[" ip"] = { lat, lon, place: (g.city || g.region || "") + (g.city && g.country_code ? ", " + g.country_code : "") });
      }
    } catch (e) { /* offline or blocked: try the time zone */ }
    const city = zoneCity();
    if (!city) throw err("weather: could not tell where this PC is; pass {city} or {lat, lon}");
    return (places[byIp ? " ip" : " zone"] = await geocode(city));
  }
  async function weather(o) {
    let lat = Number(o.lat), lon = Number(o.lon), place = o.place || "";
    if (!(o.lat != null && o.lon != null && Number.isFinite(lat) && Number.isFinite(lon))) {
      const p = o.city ? await geocode(o.city) : await here(o.auto === "ip");
      lat = p.lat; lon = p.lon; place = o.place || p.place;
    }
    const j = await getJSON("https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon + "&current=temperature_2m,weather_code,is_day,wind_speed_10m&timezone=auto");
    const c = (j && j.current) || {};
    return { tempC: c.temperature_2m, code: c.weather_code, isDay: c.is_day === 1, windKph: c.wind_speed_10m, place };
  }

  // ---- start/stop one subscription's source ----
  function activate(s) {
    if (s.active) return;
    s.active = true; s.down = false; s.refused = false; s.lastAt = 0;
    const d = DEF[s.name];
    if (d.source === "battery") return battStart();
    if (d.source === "system") {
      system.hold();
      if (s.name === "network") system.send({ cmd: "subscribe", args: { topics: ["network"] } });
    }
    if (d.source === "desktop") {
      desktop.hold();
      if (d.topic && (topicCount[d.topic] = (topicCount[d.topic] || 0) + 1) === 1) subscribeTopics([d.topic]);
    }
    if (d.poll) { if (d.source !== "desktop" || desktop.up) poll(s); }      // desktop polls start on open
    else if (cache[s.name] !== undefined && s.name !== "audio") later(() => deliver(s.name, cache[s.name], s));
  }
  function deactivate(s) {
    if (!s.active) return;
    s.active = false; clearTimeout(s.timer); s.timer = null;
    const d = DEF[s.name];
    if (d.source === "battery") return battStop();
    if (d.source === "system") {
      if (s.name === "network" && !anyActive("network")) system.send({ cmd: "unsubscribe", args: { topics: ["network"] } });
      system.release();
    }
    if (d.source === "desktop") {
      if (d.topic && --topicCount[d.topic] === 0) desktop.send({ id: 0, cmd: "unsubscribe", args: { topics: [d.topic] } });
      desktop.release();
    }
  }

  function subscribe(name, cb, opts) {
    const d = DEF[name];
    if (!d) throw new TypeError("unknown provider \"" + name + "\" (" + Object.keys(DEF).join(", ") + ")");
    if (typeof cb !== "function") throw new TypeError("subscribe needs a callback");
    const o = opts || {};
    let interval = Number(o.interval) > 0 ? Number(o.interval) : d.interval;
    if (d.minInterval) interval = Math.max(d.minInterval, interval);
    const s = { name, cb, opts: o, interval, active: false, lastAt: 0, timer: null, down: false,
      ignore: Array.isArray(o.ignore) ? o.ignore.map(String) : [], pausedBy: "" };
    subs.add(s);
    watchPause();
    applyPause(s);
    return function unsubscribe() { if (subs.delete(s)) deactivate(s); };
  }

  // ---- pause while hidden (and with onframer-power.js, while auto-paused) ----
  let pauseWatched = false, powerReasons = [];
  function pauseReasons() {
    const r = powerReasons.slice();
    if (doc && doc.hidden && !r.includes("hidden")) r.push("hidden");
    return r;
  }
  // Starts or stops one subscription for the current pause reasons, minus the ones it ignores.
  function applyPause(s) {
    const reasons = pauseReasons().filter((x) => !s.ignore.includes(x));
    const key = reasons.join(",");
    if (reasons.length) deactivate(s); else activate(s);
    if (key !== s.pausedBy) {
      s.pausedBy = key;
      if (s.opts.onPause) { try { s.opts.onPause({ paused: reasons.length > 0, reasons }); } catch (e) { later(() => { throw e; }); } }
    }
  }
  function setPaused() {
    paused = pauseReasons().length > 0;
    for (const s of subs) applyPause(s);
  }
  function watchPause() {
    if (pauseWatched) return;
    pauseWatched = true;
    if (doc && doc.addEventListener) doc.addEventListener("visibilitychange", setPaused);
    const of = global.OnFramer;
    if (of && typeof of.onPause === "function") {
      try { of.onPause((st) => { powerReasons = (st && st.reasons) || []; setPaused(); }); } catch (e) {}
    }
    setPaused();
  }
  function state() { const reasons = pauseReasons(); return { paused: reasons.length > 0, reasons }; }

  // ---- AppBar: reserve a screen edge for this window ----
  const bar = { want: null, hwnd: 0, rect: null, held: false, lost: false, pinned: false, skipped: false };
  // Finds this page's window. When exactly one OnFramer window has the page's title, that is it; only when the
  // title is shared (or not on the window yet) a random token goes into the title for a moment, which the
  // taskbar or a window list could show ("Menubar of1x2y3z4").
  async function findSelf() {
    if (bar.hwnd) return bar.hwnd;
    const title = String(doc.title || "").trim();
    if (title.length >= 3) {
      const r = await desktop.call("windowFind", { contains: title }, 4000).catch(() => null);
      const same = ((r && r.windows) || []).filter((x) => String(x.title || "").trim() === title);
      if (same.length === 1) return (bar.hwnd = same[0].hwnd);
    }
    const token = "of" + Math.random().toString(36).slice(2, 10), before = doc.title;
    doc.title = (before ? before + " " : "") + token;
    try {
      for (let i = 0; i < 4 && !bar.hwnd; i++) {
        const r = await desktop.call("windowFind", { contains: token }, 4000).catch(() => null);
        const w = r && (r.windows || []).find((x) => String(x.title || "").includes(token));
        if (w) bar.hwnd = w.hwnd; else await new Promise((res) => setTimeout(res, 300));
      }
    } finally { if (doc.title.endsWith(token)) doc.title = before; }
    if (!bar.hwnd) throw err("could not find this window (is it running in OnFramer?)");
    return bar.hwnd;
  }
  // Show this window on every virtual desktop (Windows' "Show this window on all desktops"), or only on the
  // one it is on. Best effort: false when Windows doesn't let OnFramer pin windows (keys mode).
  async function pinSelf(hwnd, on) {
    try { const r = await desktop.call("vdeskPin", { hwnd, on }, 6000); return !!(r && r.pinned) === on; } catch (e) { return false; }
  }
  async function applyBar() {
    const w = bar.want; if (!w) return null;
    const hwnd = await findSelf();
    const size = Math.round(w.size * (w.physical ? 1 : (global.devicePixelRatio || 1)));
    const rect = await desktop.call("appBarSet", { hwnd, edge: w.edge, size }, 8000);
    // The reserved edge is the same on every virtual desktop, so the bar must be there too.
    // (A window without a taskbar button can't be pinned again, so a bar that skipped it already counts as pinned.)
    if (w.allDesktops) {
      bar.pinned = (await pinSelf(hwnd, true)) || (bar.pinned && bar.skipped);
      if (rect && typeof rect === "object") rect.allDesktops = bar.pinned;
    }
    // A bar is not an app you switch to: no taskbar button and no Alt+Tab entry (OnFramer.skipTaskbar, through the
    // Manager). {taskbar: true} keeps them.
    if (!w.taskbar && !bar.skipped) bar.skipped = await taskbarButton(false);
    if (rect && typeof rect === "object") rect.taskbar = !bar.skipped;
    bar.rect = rect;
    markBar(true);
    return bar.rect;
  }
  // OnFramer.skipTaskbar(!show) with a time limit: true when it was sent (the Manager runs, onframer.js is loaded).
  async function taskbarButton(show) {
    const of = global.OnFramer;
    if (!of || typeof of.skipTaskbar !== "function") return false;
    try {
      await Promise.race([of.skipTaskbar(!show), new Promise((res, rej) => setTimeout(() => rej(err("no answer")), 3000))]);
      return true;
    } catch (e) { return false; }
  }
  // html.of-appbar while the window is a bar (onframer-cli dev then records no window size: the bar sizes itself).
  function markBar(on) { try { doc.documentElement.classList.toggle("of-appbar", on); } catch (e) { /* no DOM */ } }
  async function appbar(o) {
    if (!o || o.edge === "none") {
      bar.want = null;
      if (bar.hwnd && desktop.up && bar.rect) await desktop.call("appBarRemove", { hwnd: bar.hwnd }, 5000).catch(() => {});
      if (bar.skipped) { bar.skipped = false; await taskbarButton(true); }        // the taskbar button comes back
      if (bar.hwnd && desktop.up && bar.pinned) { await pinSelf(bar.hwnd, false); bar.pinned = false; }
      bar.rect = null;
      markBar(false);
      if (bar.held) { bar.held = false; desktop.release(); }
      return null;
    }
    if (!["top", "bottom", "left", "right"].includes(o.edge)) throw new TypeError("edge must be top, bottom, left, right or none");
    const size = Number(o.size);
    if (!(size >= 1 && size <= 1200)) throw new TypeError("size must be 1-1200");
    bar.want = { edge: o.edge, size, physical: !!o.physical, allDesktops: o.allDesktops !== false, taskbar: o.taskbar === true };
    if (!bar.held) { bar.held = true; desktop.hold(); }       // the socket stays open while the bar exists
    return applyBar();
  }
  // OnFramer.allDesktops(true): show this window on every virtual desktop; false: only on the current one.
  // Resolves true when Windows did it. Needs OnFramer + desktopBridge (permission desktopBridge:appbar).
  async function allDesktops(on) {
    on = on !== false;
    desktop.hold();
    try { const hwnd = await findSelf(); return await pinSelf(hwnd, on); } finally { desktop.release(); }
  }

  const api = { subscribe, state, list: () => Object.keys(DEF), _test: { subs, cache, DEF, desktop, system, bar, setPaused } };
  global.OnFramerProviders = api;
  const of = global.OnFramer || (global.OnFramer = {});
  of.providers = api;
  of.appbar = appbar;
  // onframer.js asks this before setPosition(): an app bar stays on its edge (appbar() places and sizes it).
  of._isAppBar = () => !!bar.want;
  of.allDesktops = allDesktops;
})(typeof window !== "undefined" ? window : globalThis);
