// Private, per-profile proxy relay.
//
// Why: if Chromium is given an upstream proxy WITH a username/password,
// Playwright answers the proxy's login challenge itself, tab by tab, through
// its debugging connection. That works for the tab Playwright opened (Reddit)
// but tabs the operator opens by hand — Google, Outlook, anything typed in the
// address bar — can hang forever waiting for a login nobody answers.
//
// Fix: the runner starts this tiny relay on 127.0.0.1 (random port, this
// computer only) and points Chromium at it with NO credentials. The relay adds
// the Proxy-Authorization header to every request and forwards it to the
// profile's real proxy. Every tab, worker and background request now goes out
// through the profile's IP without anyone having to log in.
//
// It only listens on 127.0.0.1, lives exactly as long as the browser (same
// process), and never connects anywhere except the profile's own proxy — so
// it can't leak the real IP or be used by other machines.

import http from "node:http"
import net from "node:net"

const HEADER_END = Buffer.from("\r\n\r\n")
const MAX_HEADER = 64 * 1024

export function startProxyRelay({ server, username, password }) {
  const up = new URL(server.includes("://") ? server : `http://${server}`)
  const upHost = up.hostname
  const upPort = Number(up.port || 80)
  const auth = username ? "Basic " + Buffer.from(`${username}:${password ?? ""}`).toString("base64") : null

  const relay = http.createServer((req, res) => {
    // Plain-HTTP requests (absolute URL in req.url) — rare, most traffic is CONNECT.
    const headers = { ...req.headers }
    delete headers["proxy-authorization"]
    delete headers["proxy-connection"]
    if (auth) headers["proxy-authorization"] = auth
    const upReq = http.request({ host: upHost, port: upPort, method: req.method, path: req.url, headers }, (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers)
      upRes.pipe(res)
    })
    upReq.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end() })
    req.pipe(upReq)
  })

  // HTTPS: open a tunnel to the upstream proxy with credentials, wait for ITS
  // answer, then splice the two sockets together.
  relay.on("connect", (req, client, head) => {
    const upstream = net.connect(upPort, upHost)
    let buf = Buffer.alloc(0)
    let open = false
    const fail = (status = "502 Bad Gateway") => {
      if (!open && client.writable) client.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`)
      else client.destroy()
      upstream.destroy()
    }
    upstream.setTimeout(30000, () => fail("504 Gateway Timeout"))
    upstream.on("connect", () => {
      upstream.write(
        `CONNECT ${req.url} HTTP/1.1\r\nHost: ${req.url}\r\n` +
        (auth ? `Proxy-Authorization: ${auth}\r\n` : "") +
        "Proxy-Connection: keep-alive\r\n\r\n",
      )
    })
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk])
      const end = buf.indexOf(HEADER_END)
      if (end === -1) { if (buf.length > MAX_HEADER) fail(); return }
      upstream.off("data", onData)
      const statusLine = buf.subarray(0, buf.indexOf("\r\n")).toString()
      const code = Number(statusLine.split(" ")[1])
      if (code !== 200) return fail(statusLine.replace(/^HTTP\/1\.[01] /, "") || "502 Bad Gateway")
      open = true
      upstream.setTimeout(0)
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n")
      const rest = buf.subarray(end + HEADER_END.length)
      if (rest.length) client.write(rest)
      if (head?.length) upstream.write(head)
      upstream.pipe(client)
      client.pipe(upstream)
    }
    upstream.on("data", onData)
    upstream.on("error", () => fail())
    upstream.on("close", () => client.destroy())
    client.on("error", () => upstream.destroy())
    client.on("close", () => upstream.destroy())
  })

  relay.on("clientError", (_e, socket) => socket.destroy())

  return new Promise((resolve, reject) => {
    relay.once("error", reject)
    relay.listen(0, "127.0.0.1", () => {
      const { port } = relay.address()
      resolve({ url: `http://127.0.0.1:${port}`, port, close: () => new Promise((r) => relay.close(() => r())) })
    })
  })
}
