// Small security helpers (no extra packages needed).

// Safe HTTP headers, similar to the "helmet" package.
function securityHeaders(req, res, next) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    if (process.env.NODE_ENV === "production") {
        // Browsers must always use HTTPS for this site for the next year.
        res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
}

// Content-Security-Policy for the website pages served by this server.
// It only allows scripts, styles and fonts from this server and the two CDNs the page uses.
function pageSecurityPolicy(req, res, next) {
    res.setHeader("Content-Security-Policy", [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' https://unpkg.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        "img-src 'self' data: blob:",
        "connect-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'"
    ].join("; "));
    next();
}

// Simple in-memory rate limiter: at most `max` requests per `windowMs` for the same key.
// Good enough for one server. (If you run several servers, use a shared store like Redis.)
function rateLimit({ windowMs, max, key, message }) {
    const hits = new Map();

    const cleaner = setInterval(() => {
        const now = Date.now();
        for (const [k, entry] of hits) {
            if (entry.reset <= now) hits.delete(k);
        }
    }, 60 * 1000);
    cleaner.unref();

    return function (req, res, next) {
        const id = key(req);
        const now = Date.now();
        let entry = hits.get(id);
        if (!entry || entry.reset <= now) {
            entry = { count: 0, reset: now + windowMs };
            hits.set(id, entry);
        }
        entry.count++;
        res.setHeader("RateLimit-Limit", String(max));
        res.setHeader("RateLimit-Remaining", String(Math.max(0, max - entry.count)));
        if (entry.count > max) {
            const seconds = Math.ceil((entry.reset - now) / 1000);
            res.setHeader("Retry-After", String(seconds));
            return res.status(429).json({
                success: false,
                message: message || `Too many attempts. Try again in ${Math.ceil(seconds / 60)} minute(s).`
            });
        }
        next();
    };
}

const MINUTE = 60 * 1000;
const emailOf = (req) => (req.body && typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "");

// 10 login attempts per 15 minutes for the same IP + email.
const loginLimiter = rateLimit({ windowMs: 15 * MINUTE, max: 10, key: req => "login:" + req.ip + ":" + emailOf(req) });
// 20 registrations per hour per IP.
const registerLimiter = rateLimit({ windowMs: 60 * MINUTE, max: 20, key: req => "register:" + req.ip });
// 5 password reset emails per hour per IP + email, and 20 per IP.
const forgotLimiter = rateLimit({ windowMs: 60 * MINUTE, max: 5, key: req => "forgot:" + req.ip + ":" + emailOf(req) });
const forgotIpLimiter = rateLimit({ windowMs: 60 * MINUTE, max: 20, key: req => "forgot-ip:" + req.ip });
// 10 reset attempts per 15 minutes per IP.
const resetLimiter = rateLimit({ windowMs: 15 * MINUTE, max: 10, key: req => "reset:" + req.ip });

module.exports = {
    securityHeaders,
    pageSecurityPolicy,
    rateLimit,
    loginLimiter,
    registerLimiter,
    forgotLimiter,
    forgotIpLimiter,
    resetLimiter
};
