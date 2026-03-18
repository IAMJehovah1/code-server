import * as httpserver from "../../../utils/httpserver"
import * as integration from "../../../utils/integration"

describe("watermark", () => {
  let codeServer: httpserver.HttpServer | undefined

  afterEach(async () => {
    if (codeServer) {
      await codeServer.dispose()
      codeServer = undefined
    }
  })

  it("/watermark-info requires authentication", async () => {
    // Store and restore the env password to avoid leaking between tests.
    const previousEnvPassword = process.env.PASSWORD
    process.env.PASSWORD = "test"
    try {
      codeServer = await integration.setup(["--auth=password"], "")
      const resp = await codeServer.fetch("/watermark-info")
      expect(resp.status).toBe(401)
    } finally {
      process.env.PASSWORD = previousEnvPassword
    }
  })

  it("/watermark-info returns device info when authenticated", async () => {
    codeServer = await integration.setup(["--auth=none"], "")
    const resp = await codeServer.fetch("/watermark-info")
    expect(resp.status).toBe(200)
    const json = await resp.json()
    expect(json).toHaveProperty("hostname")
    expect(json).toHaveProperty("timestamp")
    expect(typeof json.hostname).toBe("string")
    // timestamp should be YYYY-MM-DD format
    expect(json.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
