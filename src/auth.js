import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";

export const tokenHash = (value) =>
  createHash("sha256").update(value).digest("hex");
export const randomToken = () => randomBytes(32).toString("hex");

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(
    Buffer.from(hash, "hex"),
    scryptSync(password, salt, 64),
  );
}

export function sessionFromRequest(db, req) {
  const cookies = Object.fromEntries(
    (req.headers.cookie || "").split(";").map((v) => {
      const i = v.indexOf("=");
      return i < 0 ? ["", ""] : [v.slice(0, i).trim(), v.slice(i + 1)];
    }),
  );
  if (!cookies.pr_session) return null;
  return db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, s.csrf_token
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(tokenHash(cookies.pr_session), Date.now());
}
