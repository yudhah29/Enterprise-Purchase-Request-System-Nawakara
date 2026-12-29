import express from "express";
import helmet from "helmet";
import { fileURLToPath } from "node:url";
import { AppError, createService } from "./service.js";
import {
  hashPassword,
  verifyPassword,
  randomToken,
  tokenHash,
  sessionFromRequest,
} from "./auth.js";

export function createApp(db, { production = false, logger = console } = {}) {
  const app = express();
  const service = createService(db);
  const failures = new Map();
  const cookieOptions = {
    httpOnly: true,
    sameSite: "strict",
    secure: production,
    path: "/",
    maxAge: 8 * 60 * 60 * 1000,
  };
  // Equal-cost password verification for unknown accounts.
  const dummyHash = hashPassword(randomToken());
  app.disable("x-powered-by");
  app.use(helmet({ strictTransportSecurity: production ? undefined : false }));
  app.use(express.json({ limit: "100kb" }));
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin
    ) {
      let allowed = false;
      try {
        allowed = new URL(req.headers.origin).host === req.headers.host;
      } catch {
        /* invalid origin */
      }
      if (!allowed)
        return next(
          new AppError(
            403,
            "INVALID_ORIGIN",
            "Origin request tidak diizinkan.",
          ),
        );
    }
    next();
  });
  app.get("/api/health", (req, res) => res.json({ data: { status: "ok" } }));
  app.post("/api/auth/login", (req, res, next) => {
    const { email, password } = req.body ?? {};
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length > 200
    )
      return next(
        new AppError(
          422,
          "VALIDATION_ERROR",
          "Email dan password wajib diisi.",
        ),
      );
    const time = Date.now();
    for (const [key, entry] of failures)
      if (entry.until <= time) failures.delete(key);
    const key = req.ip;
    const attempts = failures.get(key) ?? {
      count: 0,
      until: time + 15 * 60 * 1000,
    };
    if (attempts.count >= 10) {
      res.set("Retry-After", String(Math.ceil((attempts.until - time) / 1000)));
      return next(
        new AppError(
          429,
          "RATE_LIMITED",
          "Terlalu banyak percobaan. Coba lagi dalam 15 menit.",
        ),
      );
    }
    const user = db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email.trim().toLowerCase());
    const valid = verifyPassword(password, user?.password_hash ?? dummyHash);
    if (!user || !valid) {
      attempts.count++;
      failures.set(key, attempts);
      return next(
        new AppError(
          401,
          "INVALID_CREDENTIALS",
          "Email atau password tidak cocok.",
        ),
      );
    }
    failures.delete(key);
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(time);
    const token = randomToken();
    const csrf = randomToken();
    db.prepare(
      "INSERT INTO sessions (token_hash, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)",
    ).run(tokenHash(token), user.id, csrf, time + cookieOptions.maxAge);
    res.cookie("pr_session", token, cookieOptions);
    res.json({
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        csrf_token: csrf,
      },
    });
  });
  app.use("/api", (req, res, next) => {
    const session = sessionFromRequest(db, req);
    if (!session)
      return next(
        new AppError(401, "UNAUTHENTICATED", "Silakan masuk terlebih dahulu."),
      );
    req.user = session;
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers["x-csrf-token"] !== session.csrf_token
    )
      return next(
        new AppError(
          403,
          "CSRF_ERROR",
          "Token keamanan tidak valid. Muat ulang halaman.",
        ),
      );
    next();
  });
  app.get("/api/auth/me", (req, res) => res.json({ data: req.user }));
  app.post("/api/auth/logout", (req, res) => {
    // Session is already authenticated; delete this session using its unique CSRF token.
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND csrf_token = ?").run(
      req.user.id,
      req.user.csrf_token,
    );
    res.clearCookie("pr_session", { ...cookieOptions, maxAge: undefined });
    res.status(204).end();
  });
  app.get("/api/requests", (req, res) =>
    res.json({ data: service.list(req.user) }),
  );
  app.post("/api/requests", (req, res) =>
    res.status(201).json({ data: service.create(req.user, req.body ?? {}) }),
  );
  app.use("/api/requests/:id", (req, res, next) => {
    if (
      !/^\d+$/.test(req.params.id) ||
      !Number.isSafeInteger(Number(req.params.id))
    )
      return next(new AppError(404, "NOT_FOUND", "Request tidak ditemukan."));
    next();
  });
  app.get("/api/requests/:id", (req, res) =>
    res.json({ data: service.detail(req.user, Number(req.params.id)) }),
  );
  app.put("/api/requests/:id", (req, res) =>
    res.json({
      data: service.update(req.user, Number(req.params.id), req.body ?? {}),
    }),
  );
  for (const [path, action] of [
    ["submit", "SUBMITTED"],
    ["approve", "APPROVED"],
    ["reject", "REJECTED"],
  ]) {
    app.post(`/api/requests/:id/${path}`, (req, res) =>
      res.json({
        data: service.transition(
          req.user,
          Number(req.params.id),
          action,
          req.body ?? {},
        ),
      }),
    );
  }
  app.use("/api", (req, res, next) =>
    next(new AppError(404, "NOT_FOUND", "Endpoint tidak ditemukan.")),
  );
  app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
  app.use((error, req, res, next) => {
    if (error.type === "entity.parse.failed")
      error = new AppError(400, "INVALID_JSON", "Format JSON tidak valid.");
    if (error.type === "entity.too.large")
      error = new AppError(413, "PAYLOAD_TOO_LARGE", "Payload terlalu besar.");
    if (!error.status) logger.error(error);
    const status = error.status ?? 500;
    res.status(status).json({
      error: {
        code:
          error.code && error instanceof AppError
            ? error.code
            : "INTERNAL_ERROR",
        message:
          status === 500
            ? "Proses gagal. Perubahan dibatalkan, silakan coba lagi."
            : error.message,
      },
    });
  });
  return app;
}
