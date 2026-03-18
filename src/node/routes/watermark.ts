import * as express from "express"
import { RateLimiter as Limiter } from "limiter"
import * as os from "os"
import { ensureAuthenticated } from "../http"

export const router = express.Router()

// Allow a generous rate for normal use while still blocking abuse.
// 60 requests per minute is well above any legitimate polling frequency.
const limiter = new Limiter({ tokensPerInterval: 60, interval: "minute" })

const rateLimit: express.RequestHandler = (_req, res, next) => {
  if (!limiter.tryRemoveTokens(1)) {
    res.status(429).json({ error: "Too many requests" })
    return
  }
  next()
}

/**
 * Returns device information used to generate per-device screenshot watermarks.
 * Requires authentication to prevent information leakage.
 */
router.get("/", rateLimit, ensureAuthenticated, (req, res) => {
  const hostname = os.hostname()
  const timestamp = new Date().toISOString().slice(0, 10) // YYYY-MM-DD

  res.json({
    hostname,
    timestamp,
  })
})
