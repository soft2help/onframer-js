// Tiny client for the OnFramer desktopBridge plugin (ws://127.0.0.1:9093).
//
//   const db = DesktopBridge.connect();
//   db.onStatus((up) => ...);                  // true when the plugin is reachable (first call right after
//                                              // the current script ends, not inside onStatus itself)
//   await db.call('notify', { title, body });  // rejects if the plugin is not running
//   await db.notify({ title, body, app, onClick: () => show() }); // onClick: the person clicked it (build 54+)
//   db.on('notifyClick', ({ id }) => ...);     // a click on any notification this page showed ({id} from notify)
//   db.on('nowPlaying', (np) => ...);          // push events (subscribed automatically)
//   db.on('key', (k) => ...);                  // global key hook (event "key", topic "keys")
//   await db.hotkeys(['ctrl+alt+t']);          // global hotkeys, then:
//   db.on('hotkey', ({ combo }) => ...);       // fires only for this page's combos
//   await db.saveFile({ name, content });       // Windows "Save as" dialog, writes the file
//   await db.wake('systemBridge');             // start a sleeping on-demand plugin
//   const stop = db.onClipboard((text) => ...); // text copied anywhere on the PC, also while the page is
//                                              // hidden (tray): the plugin pushes it ("clipboard" topic)
//   db.on('refused', ({ topic, message }) => ...); // a topic the plugin refused (an installed app gets only
//                                              // the topics in permissions.topics of onframer-pack.json)
//   db.up                                      // true while connected
//
// Reconnects on its own (4 s, then backing off to 30 s; every 30 s while hidden; at once when the
// page is shown or focused),
// so a widget can start before the plugin and pick it up later.
(function (global) {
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
  // Pages the Manager launches get #k=<secret>; it unlocks project commands. Keep it out of the visible URL.
  let secret = '';
  try {
    const m = /(?:^#|&)k=([0-9a-f]+)/i.exec(global.location.hash);
    if (m) {
      secret = m[1];
      global.history.replaceState(null, '', global.location.pathname + global.location.search);
    }
  } catch (e) {}
  // Some events arrive under another name than the topic that turns them on. on() takes either.
  const TOPIC = { key: 'keys', click: 'mouse' };
  const EVENTS = { keys: ['key'] };   // on('mouse') stays mouse-only; on('click') turns the mouse topic on
  // hotkey: sent after a hotkeys call; refused: ours; notifyClick: a click on one of this page's notifications.
  const NO_TOPIC = { hotkey: true, refused: true, notifyClick: true };

  function connect(url) {
    url = url || 'ws://127.0.0.1:' + ofPort(9093);
    let ws = null, n = 0, up = false, parked = false, warned = false;
    const wait = new Map(), handlers = {}, status = [], asked = new Map(), refused = {}, answers = [], clicks = new Map();
    // The plugin answers "subscribe" with the topics it accepted; say once which ones it refused.
    function subscribe(sock, topics) {
      const id = ++n; asked.set(id, topics);
      sock.send(JSON.stringify({ id, cmd: 'subscribe', args: { topics } }));
    }
    function checkTopics(topics, m) {
      const got = m.ok && m.result && Array.isArray(m.result.topics) ? m.result.topics : null;
      answers.forEach((f) => { try { f(topics, got); } catch (e) {} });
      topics.forEach((topic) => {
        if ((got && got.indexOf(topic) >= 0) || refused[topic]) return;
        if (topic === 'clipboard' && !handlers.refused) return;   // onClipboard falls back to polling and says so
        refused[topic] = true;
        const message = got ? 'desktopBridge refused the "' + topic + '" topic: an installed app needs it in permissions.topics of onframer-pack.json'
          : 'desktopBridge refused the subscription: ' + (m.error || 'unknown error');
        if (handlers.refused) handlers.refused.forEach((f) => { try { f({ topic, message }); } catch (e) {} });
        else if (global.console) console.warn(message);
      });
    }
    const setUp = (v) => { if (v !== up) { up = v; status.forEach((f) => { try { f(up); } catch (e) {} }); } };

    // Retry delay while the plugin is down: 4 s, 8 s, 16 s, then every 30 s (dozens of widgets
    // retrying every 4 s all day add up). While the page is hidden it keeps retrying at the 30 s
    // cap, so a minimized widget still reconnects after a plugin restart; showing it, or focusing
    // it, retries at once.
    let fails = 0, retry = null;
    const delay = () => Math.min(30000, 4000 * Math.pow(2, Math.max(0, fails - 1)));
    function later() {
      clearTimeout(retry); retry = null;
      if (parked) return;   // pageshow resumes
      const hidden = global.document && global.document.hidden;
      retry = setTimeout(open, hidden ? 30000 : delay());
    }
    function open() {
      clearTimeout(retry); retry = null;
      if (parked || (ws && ws.readyState <= 1)) return;   // already connecting/connected
      let sock;
      try { sock = ws = new WebSocket(url); } catch (e) { fails++; later(); return; }
      sock.onopen = () => {
        fails = 0;
        setUp(true);
        const topics = topicsOf();
        if (topics.length) subscribe(sock, topics);
      };
      sock.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch (err) { return; }
        if (m.event === 'notifyClick' && m.data && clicks.has(m.data.id)) {
          const f = clicks.get(m.data.id); clicks.delete(m.data.id);
          try { f(m.data); } catch (err) { if (global.console) console.error(err); }
        }
        if (m.event) { (handlers[m.event] || []).forEach((f) => { try { f(m.data); } catch (err) {} }); return; }
        if (asked.has(m.id)) { const t = asked.get(m.id); asked.delete(m.id); checkTopics(t, m); return; }
        const w = wait.get(m.id); if (!w) return;
        wait.delete(m.id); clearTimeout(w.timer); m.ok ? w.ok(m.result) : w.ko(new Error(m.error));
      };
      sock.onclose = (e) => {
        if (sock !== ws) return;   // an old socket closing late
        // 4003 = the bridge refused this page and says why (e.g. a file:// page: serve it over http).
        if (e && e.code === 4003 && !warned) { warned = true; console.warn('desktopBridge: ' + e.reason); }
        if (!up) fails++;          // never opened: the plugin is not there
        setUp(false);
        wait.forEach((w) => { clearTimeout(w.timer); w.ko(new Error('desktopBridge disconnected')); }); wait.clear();
        later();
      };
      sock.onerror = () => {};
    }
    function topicsOf() {
      const s = new Set();
      Object.keys(handlers).forEach((ev) => { if (!NO_TOPIC[ev]) s.add(TOPIC[ev] || ev); });
      return Array.from(s);
    }
    open();
    const wake = () => { if (!up && !parked && !(global.document && global.document.hidden)) { fails = 0; open(); } };
    if (global.document) global.document.addEventListener('visibilitychange', wake);
    global.addEventListener('focus', wake);
    // Leaving the page (navigation, close) may keep it frozen in Chromium's back/forward cache with
    // the socket still open, so the plugin never learns the page is gone and keeps its PiPs, hooks,
    // dimming… Close it explicitly, and reconnect if the page comes back from the cache.
    global.addEventListener('pagehide', () => { parked = true; clearTimeout(retry); retry = null; try { ws && ws.close(); } catch (e) {} });
    global.addEventListener('pageshow', (e) => { if (parked && e.persisted) { parked = false; fails = 0; open(); } });

    return {
      get up() { return up; },
      // f(up) now and on every change. "Now" is a microtask: after the script that called onStatus has run
      // to the end, so f may use functions and let/const declared further down that script.
      onStatus(f) { status.push(f); Promise.resolve().then(() => { try { f(up); } catch (e) { if (global.console) console.error(e); } }); },
      // on('keys') and on('key') are the same thing: both get the "key" events.
      on(name, f) {
        (EVENTS[name] || [name]).forEach((ev) => { (handlers[ev] = handlers[ev] || []).push(f); });
        const topics = topicsOf();
        if (up && topics.length) subscribe(ws, topics);
      },
      // Global hotkeys for this page ("ctrl+alt+t", "ctrl+shift+f9"...). Replaces the page's list;
      // [] removes them. Resolves {registered, failed}; a combo another app holds lands in failed.
      // They are released when the page closes.
      hotkeys(combos) { return this.call('hotkeys', { combos: combos || [] }); },
      // Windows "Save as" dialog, then the plugin writes the file the user picked. opts: {name,
      // content (text) | base64, types: [{description, extensions: ['.json']}]}. Resolves {path, bytes}
      // or {canceled: true}; waits for the user up to 15 minutes. Use it from a click handler.
      saveFile(opts) { return this.call('saveFile', opts || {}, 15 * 60 * 1000); },
      // Start an on-demand plugin that is asleep (e.g. 'systemBridge') and wait until it listens.
      // Needed only for pages the Manager did not open itself (onframer-cli dev, onframer.exe --url).
      wake(name) { return this.call('wakePlugin', { name }, 20000); },
      // A Windows notification: { title, body, app (the sender name Windows shows), onClick }. Resolves { id }.
      // onClick() runs when the person clicks it (desktopBridge build 54+; Windows closes it either way), e.g. to
      // show a card. Only while the plugin keeps running: a click from the Action Center much later may not come.
      notify(opts) {
        const o = Object.assign({}, opts || {}), f = typeof o.onClick === 'function' ? o.onClick : null;
        delete o.onClick;
        return this.call('notify', o).then((r) => {
          if (f && r && r.id) { clicks.set(r.id, f); while (clicks.size > 50) clicks.delete(clicks.keys().next().value); }
          return r;
        });
      },
      // f(text) for every new text copied anywhere on the PC; the text already there when it starts is not
      // reported. The plugin watches the clipboard and pushes each copy on the "clipboard" topic, so it keeps
      // working while the page is hidden (an app that lives in the tray). An installed app needs
      // "desktopBridge:clipboard" and the topic "clipboard" in onframer-pack.json (apps install adds both).
      // An older plugin (or an app without the topic) gets polling instead: clipboard.read every `every` ms
      // (default 1000), only while the page is visible unless opts.whileHidden is true (hidden pages poll
      // slowly: Chromium throttles their timers). Returns a function that stops it.
      onClipboard(f, opts) {
        const every = Math.max(250, (opts && opts.every) || 1000), whileHidden = !!(opts && opts.whileHidden);
        let last = null, stopped = false, timer = null, busy = false, polling = false, said = false;
        const self = this;
        const report = (text) => {
          if (stopped || typeof text !== 'string') return;
          if (last === null) { last = text; return; }
          if (text !== last) { last = text; try { f(text); } catch (e) { if (global.console) console.error(e); } }
        };
        // Each push is a new copy (the plugin compares with the text before it).
        const onPush = (d) => { if (!polling && !stopped && d && typeof d.text === 'string') { try { f(d.text); } catch (e) { if (global.console) console.error(e); } } };
        const tick = () => {
          if (stopped || !polling) { timer = null; return; }
          timer = setTimeout(tick, every);
          if (!up || busy || (!whileHidden && global.document && global.document.hidden)) return;
          busy = true;
          self.call('clipboard.read').then((r) => { busy = false; if (polling) report(r && typeof r.text === 'string' ? r.text : ''); }, () => { busy = false; });
        };
        // The subscribe answer says whether the plugin pushes copies; ask again on every (re)connect.
        const onAnswer = (topics, got) => {
          if (stopped || topics.indexOf('clipboard') < 0) return;
          const push = !!(got && got.indexOf('clipboard') >= 0);
          if (push === !polling) return;
          polling = !push; last = null;
          if (polling) {
            if (!said && global.console) {
              said = true;
              console.info('desktopBridge: no "clipboard" topic (an older plugin, or an installed app without "clipboard" in ' +
                'permissions.topics): polling clipboard.read' + (whileHidden ? '' : ' while the page is visible'));
            }
            if (!timer) tick();
          } else if (timer) { clearTimeout(timer); timer = null; }
        };
        answers.push(onAnswer);
        this.on('clipboard', onPush);
        return () => {
          stopped = true; clearTimeout(timer); timer = null;
          const a = answers.indexOf(onAnswer); if (a >= 0) answers.splice(a, 1);
          const list = handlers.clipboard || [], i = list.indexOf(onPush);
          if (i >= 0) list.splice(i, 1);
          if (!list.length) {
            delete handlers.clipboard;
            if (up && ws) { try { ws.send(JSON.stringify({ id: ++n, cmd: 'unsubscribe', args: { topics: ['clipboard'] } })); } catch (e) {} }
          }
        };
      },
      call(cmd, args, timeoutMs) {
        return new Promise((ok, ko) => {
          if (!up) return ko(new Error('desktopBridge plugin not running'));
          const id = ++n;
          const timer = setTimeout(() => { if (wait.has(id)) { wait.delete(id); ko(new Error('timeout')); } }, timeoutMs || 10000);
          wait.set(id, { ok, ko, timer });
          const a = Object.assign({}, args || {});
          if (secret) a.secret = secret;
          ws.send(JSON.stringify({ id, cmd, args: a }));
        });
      },
    };
  }
  global.DesktopBridge = { connect };
})(window);
