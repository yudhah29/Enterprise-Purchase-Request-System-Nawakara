package com.nawakara.procura.auth;

import com.nawakara.procura.api.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.bouncycastle.crypto.generators.SCrypt;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
  public static final long SESSION_MILLIS = 8 * 60 * 60 * 1000L;
  private final JdbcTemplate jdbc;
  private final SecureRandom random = new SecureRandom();
  private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
  private final String dummyHash = encoder.encode("dummy-" + UUID.randomUUID());
  private final Map<String, Attempt> attempts = new ConcurrentHashMap<>();

  private record Attempt(int count, long until) {}

  public record Login(String token, Actor actor) {}

  public AuthService(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public String encode(String value) {
    return encoder.encode(value);
  }

  public String token() {
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    return HexFormat.of().formatHex(bytes);
  }

  public String digest(String value) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  public boolean matches(String password, String hash) {
    try {
      if (hash.startsWith("$2")) return encoder.matches(password, hash);
      // Compatibility with the original Node scrypt hashes; existing accounts keep working.
      String[] parts = hash.split(":", 2);
      byte[] computed =
          SCrypt.generate(
              password.getBytes(StandardCharsets.UTF_8),
              parts[0].getBytes(StandardCharsets.UTF_8),
              16384,
              8,
              1,
              64);
      return MessageDigest.isEqual(HexFormat.of().parseHex(parts[1]), computed);
    } catch (IllegalArgumentException | IndexOutOfBoundsException e) {
      return false;
    }
  }

  @Transactional
  public Login login(String email, String password, String ip) {
    long now = System.currentTimeMillis();
    attempts.entrySet().removeIf(e -> e.getValue().until <= now);
    Attempt current = attempts.getOrDefault(ip, new Attempt(0, now + 15 * 60 * 1000L));
    if (current.count >= 10)
      throw new ApiException(
          429, "RATE_LIMITED", "Terlalu banyak percobaan. Coba lagi dalam 15 menit.");
    var users =
        jdbc.queryForList(
            "SELECT * FROM users WHERE email = ?", email.trim().toLowerCase(Locale.ROOT));
    var user = users.isEmpty() ? null : users.get(0);
    boolean valid =
        matches(password, user == null ? dummyHash : (String) user.get("password_hash"));
    if (user == null || !valid) {
      attempts.put(ip, new Attempt(current.count + 1, current.until));
      throw new ApiException(401, "INVALID_CREDENTIALS", "Email atau password tidak cocok.");
    }
    attempts.remove(ip);
    String token = token(), csrf = token();
    long id = ((Number) user.get("id")).longValue();
    jdbc.update("DELETE FROM sessions WHERE expires_at <= ?", now);
    jdbc.update(
        "INSERT INTO sessions (token_hash, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)",
        digest(token),
        id,
        csrf,
        now + SESSION_MILLIS);
    return new Login(
        token,
        new Actor(
            id,
            (String) user.get("name"),
            (String) user.get("email"),
            (String) user.get("role"),
            csrf));
  }

  public Actor session(String token) {
    if (token == null || token.length() > 256) return null;
    var rows =
        jdbc.query(
            "SELECT u.id,u.name,u.email,u.role,s.csrf_token FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?",
            (rs, index) ->
                new Actor(
                    rs.getLong("id"),
                    rs.getString("name"),
                    rs.getString("email"),
                    rs.getString("role"),
                    rs.getString("csrf_token")),
            digest(token),
            System.currentTimeMillis());
    return rows.isEmpty() ? null : rows.get(0);
  }

  public void logout(Actor actor) {
    jdbc.update(
        "DELETE FROM sessions WHERE user_id=? AND csrf_token=?", actor.id(), actor.csrfToken());
  }
}
