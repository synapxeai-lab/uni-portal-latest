import type { RequestHandler } from "express";

import { HttpError } from "./errors";

/**
 * Limits requests per client address, for routes that work without a login.
 * Counts are kept in this process's memory, which is enough for the single
 * API container the portal runs as.
 */
export function rateLimit({ max, windowMs }: { max: number; windowMs: number }): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 5_000) {
      for (const [key, entry] of hits) {
        if (entry.resetAt <= now) hits.delete(key);
      }
    }
    const key = req.ip ?? "unknown";
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
      return next(new HttpError(429, "Too many attempts. Please wait a few minutes and try again.", "RATE_LIMITED"));
    }
    next();
  };
}
