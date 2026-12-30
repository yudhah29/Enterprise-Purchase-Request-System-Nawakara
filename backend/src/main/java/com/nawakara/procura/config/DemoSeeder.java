package com.nawakara.procura.config;

import com.nawakara.procura.auth.*;
import com.nawakara.procura.request.*;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
@Profile("demo")
public class DemoSeeder implements ApplicationRunner {
  private final JdbcTemplate jdbc;
  private final AuthService auth;
  private final RequestService requests;
  private final boolean enabled;

  public DemoSeeder(
      JdbcTemplate jdbc,
      AuthService auth,
      RequestService requests,
      @Value("${app.seed-demo}") boolean enabled) {
    this.jdbc = jdbc;
    this.auth = auth;
    this.requests = requests;
    this.enabled = enabled;
  }

  public void run(ApplicationArguments args) {
    if (!enabled) return;
    add("Yudha Anggoro", "yudha@example.com", "Employee123!", "EMPLOYEE");
    add("Ratna Putri", "ratna@example.com", "Manager123!", "MANAGER");
    add("Damar Suryo", "damar@example.com", "Manager123!", "MANAGER");
    add("Sari Wijaya", "sari@example.com", "Employee123!", "EMPLOYEE");
    if (jdbc.queryForObject("SELECT count(*) FROM purchase_requests", Integer.class) > 0) return;
    Actor yudha = actor("yudha@example.com"),
        sari = actor("sari@example.com"),
        ratna = actor("ratna@example.com");
    var r =
        create(
            yudha,
            "Perlengkapan kerja tim Engineering",
            item("Monitor Dell 24 inch", 2, 2750000),
            item("Keyboard Logitech", 2, 650000));
    step(yudha, r, "SUBMITTED", "Untuk onboarding dua anggota tim baru.");
    r =
        create(
            yudha,
            "Kebutuhan operasional kantor",
            item("Kertas A4 80 gsm", 10, 65000),
            item("Tinta printer hitam", 2, 185000));
    r = step(yudha, r, "SUBMITTED", "");
    step(ratna, r, "APPROVED", "Sesuai anggaran operasional. Silakan proses pembelian.");
    r = create(yudha, "Pembaruan perangkat meeting room", item("Webcam conference", 1, 3500000));
    r = step(yudha, r, "SUBMITTED", "");
    step(ratna, r, "REJECTED", "Gunakan perangkat yang tersedia terlebih dahulu.");
    create(
        yudha,
        "Perlengkapan workstation baru",
        item("Laptop stand aluminium", 3, 325000),
        item("USB-C hub", 3, 450000));
    r =
        create(
            sari,
            "Materi cetak untuk kegiatan operasional",
            item("Buku panduan karyawan", 25, 85000));
    step(sari, r, "SUBMITTED", "");
  }

  private void add(String name, String email, String password, String role) {
    if (jdbc.queryForObject("SELECT count(*) FROM users WHERE email=?", Integer.class, email) == 0)
      jdbc.update(
          "INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)",
          name,
          email,
          auth.encode(password),
          role);
  }

  private Actor actor(String email) {
    return jdbc.queryForObject(
        "SELECT * FROM users WHERE email=?",
        (rs, i) ->
            new Actor(rs.getLong("id"), rs.getString("name"), email, rs.getString("role"), ""),
        email);
  }

  private RequestInput.Item item(String name, long qty, long price) {
    return new RequestInput.Item(name, qty, price);
  }

  private Map<String, Object> create(Actor user, String purpose, RequestInput.Item... items) {
    return requests.create(
        user,
        new RequestInput(
            purpose, LocalDate.now(ZoneId.of("Asia/Jakarta")).toString(), List.of(items), null));
  }

  private Map<String, Object> step(
      Actor user, Map<String, Object> row, String action, String comment) {
    return requests.transition(
        user,
        ((Number) row.get("id")).longValue(),
        action,
        new RequestInput.Decision(((Number) row.get("version")).longValue(), comment));
  }
}
