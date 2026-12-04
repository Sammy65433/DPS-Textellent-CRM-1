// Small in-memory fixed-window limiter for credential endpoints.
// No external dependency, and it protects against password guessing without
// changing any login behavior for legitimate clients.
const buckets = new Map();

function take(key, windowMs, max) {
    const now = Date.now();

    if (buckets.size > 5000) {
        for (const [bucketKey, bucket] of buckets) {
            if (bucket.resetAt <= now) buckets.delete(bucketKey);
        }
    }

    const bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return { allowed: true, retryAfterSeconds: 0 };
    }

    bucket.count += 1;

    if (bucket.count > max) {
        return {
            allowed: false,
            retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        };
    }

    return { allowed: true, retryAfterSeconds: 0 };
}

export function createRateLimiter({
    windowMs = 15 * 60 * 1000,
    max = 10,
    message = "Too many attempts. Please try again later.",
} = {}) {
    return function rateLimiter(req, res, next) {
        const key = `${req.ip}|${req.method}|${req.baseUrl}${req.path}`;
        const result = take(key, windowMs, max);

        if (!result.allowed) {
            res.set("Retry-After", String(result.retryAfterSeconds));
            return res.status(429).json({ message, error: message });
        }

        return next();
    };
}
