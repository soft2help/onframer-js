# Liquid glass and motion: going past the Design bar

Read this when the user wants something **spectacular**: liquid glass, refraction, a control that
stretches and wobbles, colours that follow the voice. Everything here was built and checked on a real
OnFramer window (Windows 11, build 61). Working examples, with the full code:

- https://examples.onframer.io/standalone/LiquidGlassRecorder/ (WebGL refraction, its own background)
- https://examples.onframer.io/standalone/GlassRecorderFloat/ (transparent window, no refraction)
- https://examples.onframer.io/standalone/GlassControlCenter/ (native acrylic, `?look=big` for the panel)
- `https://examples.onframer.io/assets/js/glass-kit.js`: the `Spring` and `MicLevel` below.

## First: what a page can and can't see

A web page **cannot read the pixels behind its window**. So:

| Look | How | Refraction? |
|------|-----|-------------|
| Native frosted glass | `OnFramer.backdrop({type:"acrylic"})` (SKILL.md §3). Windows blurs what is behind. | No, blur only. Best for panels, cards, control centres. |
| Liquid glass on its own background | The widget draws a background (gradient, orbs, a photo) and refracts it in WebGL. | **Yes, real**. The widget is a card, not see-through. |
| Floating glass over the desktop | Transparent window; imitate rim, highlights, tint, glow, spring. | No. Sells the look on any wallpaper. |
| Refract the wallpaper | Copy the wallpaper into the app and sample it at the window's screen position (`windowState` + `monitorInfo`, Windows "Fill" = cover). | Yes, but only of the wallpaper: windows behind it don't bend, and it looks wrong over them. A trick, not a default. |

Offer the user the first or the second; mention the limits of the others in one line.

## The spring (SwiftUI parameters)

Animations that "feel Apple" are springs, not CSS easing. Use SwiftUI's two numbers: `response` (seconds)
and `dampingFraction` (0.55 = a lively overshoot, 1 = no overshoot). Unit mass:
stiffness = (2π / response)², damping = 4π · dampingFraction / response.

```js
class Spring {
  constructor(value, { response = 0.45, dampingFraction = 0.55 } = {}) {
    this.value = value; this.target = value; this.velocity = 0;
    this.k = Math.pow(2 * Math.PI / response, 2);
    this.c = 4 * Math.PI * dampingFraction / response;
  }
  set(target) { this.target = target; }
  step(dt) {                                   // dt in seconds; sub-steps keep it stable on a slow frame
    const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.value - this.target) - this.c * this.velocity;
      this.velocity += a * h; this.value += this.velocity * h;
    }
    return this.value;
  }
}
```

Drive layout from springs in one `requestAnimationFrame` loop (cap `dt` at 0.05). Typical: capsule half
width `R → 196` on record, press scale `1 → 0.93` (`response 0.3, damping 0.6`), stop button `0 → 1`.
Honour `prefers-reduced-motion`: keep the springs, drop the wobble and colour drift.

## Voice level (microphone)

`getUserMedia` needs a secure origin: `onframer-cli dev` serves on `http://127.0.0.1`, which counts;
`file://` doesn't. Always have a fallback when the mic is refused or missing, and say so on screen.

```js
class MicLevel {
  constructor() { this.level = 0; this.an = null; this.t = 0; }
  async start() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
      this.ctx = new AudioContext();
      this.an = this.ctx.createAnalyser(); this.an.fftSize = 1024; this.buf = new Float32Array(1024);
      this.ctx.createMediaStreamSource(this.stream).connect(this.an);
      return true;
    } catch (e) { this.an = null; return false; }           // demo voice below
  }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.ctx?.close(); this.an = null; }
  update(dt) {
    this.t += dt; let v;
    if (this.an) {
      this.an.getFloatTimeDomainData(this.buf);
      let s = 0; for (const x of this.buf) s += x * x;
      v = Math.min(1, Math.max(0, (20 * Math.log10(Math.sqrt(s / this.buf.length) + 1e-6) + 52) / 40)); // -52 dB → 0, -12 dB → 1
    } else {                                                  // syllable-like bursts
      const t = this.t;
      v = Math.min(1, Math.max(0, Math.sin(t * 7.3) * .6 + Math.sin(t * 2.1 + 1) * .5 + Math.sin(t * 13.7) * .2) * (.55 + .45 * Math.sin(t * .9) ** 2));
    }
    this.level += (v - this.level) * (v > this.level ? 1 - Math.exp(-dt / .04) : 1 - Math.exp(-dt / .25)); // fast attack, slow release
    return this.level;
  }
}
```

## Real refraction in WebGL (the liquid-glass card)

One full-window triangle, one fragment shader. The glass is a signed distance field (SDF); refraction
is "sample the background somewhere else, more so near the edge":

```glsl
// uC = capsule centre, uH = (half width, radius), all in device px; bg(p) = your background at pixel p
float sdCap(vec2 p, vec2 c, vec2 h) { vec2 q = p - c; q.x = max(abs(q.x) - (h.x - h.y), 0.); return length(q) - h.y; }
float sdGlass(vec2 p) {                       // the voice makes the edge ripple
  vec2 q = p - uC; float a = atan(q.y, q.x);
  return sdCap(p, uC, uH) - uLevel * uDpr * (2.6 * sin(a * 3. + uTime * 5.) + 2. * sin(q.x / (20. * uDpr) - uTime * 7.3));
}
// in main(), for d = sdGlass(p) < 0: n = normalized SDF gradient (finite differences, 1 px)
float h = clamp(-d / (24. * uDpr), 0., 1.);                  // 0 at the rim → 1 inside the bevel
vec2 off = -n * pow(1. - h, 2.2) * 46. * uDpr - (p - uC) * .13; // bend at the rim + slight magnify
vec3 g = vec3(bg(p + off * 1.12).r, bg(p + off).g, bg(p + off * .88).b); // chromatic dispersion
float rim = pow(1. - h, 6.); vec2 L = normalize(vec2(-.45, .9));
g += pow(max(dot(n, L), 0.), 3.) * rim + pow(max(dot(n, -L), 0.), 4.) * rim * .45 + rim * .10; // specular rim
g += glowColour * uLevel * smoothstep(0., .8, h);           // voice glow inside the glass
col = mix(bg(p), g, 1. - smoothstep(-uDpr, uDpr, d));        // 1 px anti-aliased edge
```

- A glow palette that reads as "Apple": orange `#ff8c52` → pink `#ff52c7` → violet `#8f61ff` → cyan
  `#4dd1ff`, drifting slowly along x. Not a full rainbow (`cos` hue) — it looks cheap.
- Put a soft shadow under the glass (darken `bg` by an SDF offset 12 px down), or it looks pasted on.
- A second, smaller lens (the stop button) is the same code with a circle SDF.
- Keep text and icons as HTML on top of the canvas (crisp, accessible, clickable); move them from the
  same spring values. Transparent `<button>`s over the glass are the hit areas.
- See-through card: `getContext('webgl2', { premultipliedAlpha: true, alpha: true })` and output
  premultiplied colour, e.g. alpha .58 for the background and .93 for the glass.

## Floating glass (transparent window, Canvas 2D)

When the control must sit straight on the desktop, imitate the glass in layers, all clipped to the
shape (a `Path2D` of points round the capsule pushed along the normal by the voice wobble):

1. Shadow: `shadowBlur 22, shadowOffsetY 8, rgba(0,0,0,.32)`.
2. Body: vertical smoky gradient `rgba(120,130,160,.30)` → `rgba(18,20,30,.46)`, so white text reads on light
   and dark wallpapers.
3. Voice glow: 3–4 radial gradients in the palette above, `globalCompositeOperation = 'lighter'`, alpha × level.
4. Top sheen (white .30 → 0 ellipse) and a faint bottom caustic (white .16).
5. Rim: diagonal white gradient (.95 → .18 → .65), plus the same path stroked ±0.8 px in pink and cyan
   at .22 alpha (fake dispersion).

Window: just big enough for the open capsule (e.g. 480×150 CSS px), `clickThroughRegions('.grip, .hit, .close')`
so clicks around it reach the desktop, a `-webkit-app-region: drag` grip behind the buttons
(`no-drag` on the buttons), a close button that appears on hover.

## Checking it

- `onframer-cli dev` gives DevTools on a port: drive it over CDP (`Runtime.evaluate`) to click
  record, force the demo voice and take `Page.captureScreenshot`. Those screenshots paint the
  transparent parts **white**: to see the real look over the desktop, capture the screen.
- If `backdrop()` answers `unsupported-build` in dev windows only, the CLI's engine
  (`%USERPROFILE%\Onframer\onframer.exe`) is older than the Manager's (a Manager update broke the
  installer's hard links). Close the dev windows and run `onframer-cli dev` again (newer CLIs relink it),
  or pass `--exe "%LOCALAPPDATA%\OnframerManager\onframer\onframer.exe"`.
