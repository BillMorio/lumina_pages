// Runs INSIDE every page of a profile's browser (via addInitScript), before
// any site script. Makes the page report this profile's own device: cores,
// memory, graphics card, and seeded canvas + audio noise. Kept in its own
// module so it can be tested on its own (it must not reference anything
// outside the function — Playwright serializes it into the page).
export const deviceInit = ({ platform, locale, dev }) => {
  // Overrides are wrapped in Proxies of the original native functions, so
  // they still look native to scripts that inspect them.
  const wrap = (orig, apply) => new Proxy(orig, { apply })
  const getter = (proto, prop, value) => {
    try {
      const desc = Object.getOwnPropertyDescriptor(proto, prop)
      if (!desc || !desc.get) return
      Object.defineProperty(proto, prop, { ...desc, get: wrap(desc.get, () => value) })
    } catch {}
  }

  // A person's Chrome reports webdriver = false. Chrome sets it to true when a
  // control connection is attached, so report the normal value. (Done here
  // rather than with --disable-blink-features=AutomationControlled, which
  // makes real Chrome show an "unsupported command-line flag" warning bar.)
  getter(Navigator.prototype, "webdriver", false)

  // Only when asked: normally the browser reports the real OS, and faking it
  // would contradict the user-agent and client hints.
  if (platform) getter(Navigator.prototype, "platform", platform)
  getter(Navigator.prototype, "languages", Object.freeze([locale, locale.split("-")[0]]))
  if (!dev) return
  getter(Navigator.prototype, "hardwareConcurrency", dev.hardwareConcurrency)
  getter(Navigator.prototype, "deviceMemory", dev.deviceMemory)

  // Deterministic per-profile noise: same profile → same output every
  // launch; different profile → different output.
  const seed = dev.seed >>> 0
  const rnd = (n) => {
    let t = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  // WebGL: report this profile's graphics card.
  const UNMASKED_VENDOR = 0x9245
  const UNMASKED_RENDERER = 0x9246
  for (const C of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) {
    if (!C) continue
    C.prototype.getParameter = wrap(C.prototype.getParameter, (t, self_, args) => {
      if (args[0] === UNMASKED_VENDOR) return dev.gpuVendor
      if (args[0] === UNMASKED_RENDERER) return dev.gpuRenderer
      return Reflect.apply(t, self_, args)
    })
  }

  // Canvas: flip the lowest bit of a seeded ~2% of pixels when a script
  // reads pixels back. Invisible, but changes the canvas hash per profile.
  // Large canvases (real images/video) are left alone.
  const MAX_PIXELS = 1_000_000
  const noisify = (img) => {
    const d = img.data
    for (let i = 0; i < d.length; i += 4) if (rnd(i) < 0.02) d[i] ^= 1
    return img
  }
  const C2D = self.CanvasRenderingContext2D
  if (C2D) {
    const origGet = C2D.prototype.getImageData
    C2D.prototype.getImageData = wrap(origGet, (t, ctx, args) => {
      const img = Reflect.apply(t, ctx, args)
      return img.width * img.height <= MAX_PIXELS ? noisify(img) : img
    })
    const noisyCopy = (src) => {
      try {
        if (!src.width || !src.height || src.width * src.height > MAX_PIXELS) return null
        const c = document.createElement("canvas")
        c.width = src.width
        c.height = src.height
        const ctx = c.getContext("2d")
        ctx.drawImage(src, 0, 0)
        const img = Reflect.apply(origGet, ctx, [0, 0, c.width, c.height])
        ctx.putImageData(noisify(img), 0, 0)
        return c
      } catch {
        return null
      }
    }
    const HC = HTMLCanvasElement.prototype
    HC.toDataURL = wrap(HC.toDataURL, (t, canvas, args) => Reflect.apply(t, noisyCopy(canvas) || canvas, args))
    HC.toBlob = wrap(HC.toBlob, (t, canvas, args) => Reflect.apply(t, noisyCopy(canvas) || canvas, args))
  }

  // Audio: a tiny seeded offset on rendered audio samples (inaudible),
  // applied once per buffer so repeated reads stay consistent.
  if (self.AudioBuffer) {
    const touched = new WeakSet()
    AudioBuffer.prototype.getChannelData = wrap(AudioBuffer.prototype.getChannelData, (t, buf, args) => {
      const data = Reflect.apply(t, buf, args)
      if (!touched.has(data)) {
        touched.add(data)
        for (let i = 0; i < data.length; i += 100) data[i] += (rnd(i) - 0.5) * 1e-7
      }
      return data
    })
  }
  if (self.AnalyserNode) {
    AnalyserNode.prototype.getFloatFrequencyData = wrap(AnalyserNode.prototype.getFloatFrequencyData, (t, node, args) => {
      const r = Reflect.apply(t, node, args)
      const arr = args[0]
      if (arr) for (let i = 0; i < arr.length; i += 10) arr[i] += (rnd(i) - 0.5) * 1e-4
      return r
    })
  }
}
