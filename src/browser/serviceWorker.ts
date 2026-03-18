self.addEventListener("install", () => {
  console.debug("[Service Worker] installed")
})

self.addEventListener("activate", (event: any) => {
  event.waitUntil((self as any).clients.claim())
  console.debug("[Service Worker] activated")
})

/**
 * Fetch watermark device info from the server.
 * Returns hostname and date for embedding in the watermark.
 */
async function fetchWatermarkInfo(): Promise<{ hostname: string; timestamp: string }> {
  try {
    const response = await fetch("/watermark-info")
    if (response.ok) {
      return response.json()
    }
  } catch {
    // Ignore fetch errors; fall back to defaults
  }
  return { hostname: "", timestamp: "" }
}

/**
 * Build an inline SVG that tiles diagonal watermark text across the viewport.
 * Using SVG as a CSS background avoids any CSP script-src restrictions.
 */
function buildWatermarkSvg(label: string): string {
  const escaped = label.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  // 200x100 tile, text rotated -30deg, very light opacity so it overlays without blocking usage
  return (
    `<svg xmlns='http://www.w3.org/2000/svg' width='200' height='100'>` +
    `<text x='50%' y='50%' text-anchor='middle' dominant-baseline='middle' ` +
    `transform='rotate(-30,100,50)' font-size='14' font-family='sans-serif' ` +
    `fill='rgba(0,0,0,0.06)'>${escaped}</text>` +
    `</svg>`
  )
}

/**
 * Inject the screenshot watermark into an HTML page.
 * Appends a fixed-position overlay `<div>` and its stylesheet link just before `</body>`.
 * If the page already contains a static watermark element, injection is skipped to avoid
 * duplicates on pages that have the watermark baked in (e.g. login, error pages).
 */
async function injectWatermark(html: string): Promise<string> {
  const insertBefore = "</body>"
  if (!html.includes(insertBefore)) {
    return html
  }

  // Skip pages that already contain a watermark element.
  if (html.includes('id="cs-watermark"')) {
    return html
  }

  const info = await fetchWatermarkInfo()
  const label = [info.hostname, info.timestamp].filter(Boolean).join(" | ") || "code-server"
  const svg = buildWatermarkSvg(label)
  const svgDataUrl = `data:image/svg+xml,${encodeURIComponent(svg)}`

  const injection =
    `<link rel="stylesheet" href="/_static/src/browser/pages/watermark.css">` +
    `<div id="cs-watermark" aria-hidden="true">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">` +
    `<defs><pattern id="wm-tile" x="0" y="0" width="200" height="100" patternUnits="userSpaceOnUse">` +
    `<image href="${svgDataUrl}" width="200" height="100"/>` +
    `</pattern></defs>` +
    `<rect width="100%" height="100%" fill="url(#wm-tile)"/>` +
    `</svg>` +
    `</div>`

  return html.replace(insertBefore, injection + insertBefore)
}

self.addEventListener("fetch", (event: any) => {
  const request: Request = event.request

  // Only intercept same-origin navigation requests that expect HTML.
  const url = new URL(request.url)
  const isSameOrigin = url.origin === (self as any).location.origin
  const acceptsHtml = (request.headers.get("accept") || "").includes("text/html")

  if (!isSameOrigin || !acceptsHtml) {
    // Pass through non-HTML requests unchanged (required to stay recognised as a PWA).
    return
  }

  event.respondWith(
    fetch(request).then(async (response) => {
      const contentType = response.headers.get("content-type") || ""
      if (!contentType.includes("text/html")) {
        return response
      }

      const original = await response.text()
      const modified = await injectWatermark(original)

      // Re-create the response with the same status/headers but modified body.
      // We intentionally keep all original headers (including any CSP), as the
      // watermark only relies on a same-origin stylesheet link and inline SVG
      // data URIs which are permitted by `style-src 'self'` and `img-src data:`.
      return new Response(modified, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      })
    }),
  )
})
