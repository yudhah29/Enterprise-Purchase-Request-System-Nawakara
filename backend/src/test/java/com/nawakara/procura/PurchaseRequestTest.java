package com.nawakara.procura;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import com.fasterxml.jackson.databind.*;
import com.nawakara.procura.auth.AuthService;
import jakarta.servlet.http.Cookie;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.*;

@SpringBootTest(properties = {"logging.level.com.nawakara.procura.api.ApiErrors=OFF"})
@AutoConfigureMockMvc
class PurchaseRequestTest {
  static final Path DATABASE;

  static {
    try {
      DATABASE = Files.createTempDirectory("procura-spring-test-").resolve("test.sqlite");
    } catch (Exception e) {
      throw new RuntimeException(e);
    }
  }

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry r) {
    r.add("app.database-path", DATABASE::toString);
  }

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate jdbc;

  record Client(Cookie cookie, String csrf) {}

  record Result(int status, JsonNode body) {
    JsonNode data() {
      return body.get("data");
    }
  }

  Client login(String email) throws Exception {
    var response =
        mvc.perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        json.writeValueAsBytes(
                            Map.of(
                                "email",
                                email,
                                "password",
                                email.startsWith("ratna") || email.startsWith("damar")
                                    ? "Manager123!"
                                    : "Employee123!"))))
            .andReturn()
            .getResponse();
    assertEquals(200, response.getStatus(), response.getContentAsString());
    String token = response.getHeader("Set-Cookie").split(";", 2)[0].split("=", 2)[1];
    return new Client(
        new Cookie("pr_session", token),
        json.readTree(response.getContentAsString()).path("data").path("csrf_token").asText());
  }

  Result call(Client c, String method, String path, Object body) throws Exception {
    var builder =
        request(HttpMethod.valueOf(method), "/api" + path).contentType(MediaType.APPLICATION_JSON);
    if (c != null) builder.cookie(c.cookie()).header("X-CSRF-Token", c.csrf());
    if (body != null) builder.content(json.writeValueAsBytes(body));
    var response = mvc.perform(builder).andReturn().getResponse();
    return new Result(
        response.getStatus(),
        response.getContentAsString().isBlank()
            ? json.nullNode()
            : json.readTree(response.getContentAsString()));
  }

  Map<String, Object> draft(List<?> items) {
    return Map.of("purpose", "Integration test", "request_date", "2026-12-30", "items", items);
  }

  Map<String, Object> item(long quantity, long price) {
    return Map.of("name", "Test item", "quantity", quantity, "unit_price_rupiah", price);
  }

  JsonNode create(Client c) throws Exception {
    var r = call(c, "POST", "/requests", draft(List.of(item(2, 2750000))));
    assertEquals(201, r.status(), r.body().toString());
    return r.data();
  }

  JsonNode submit(Client c, JsonNode r) throws Exception {
    var result =
        call(
            c,
            "POST",
            "/requests/" + r.path("id").asLong() + "/submit",
            Map.of("version", r.path("version").asLong()));
    assertEquals(200, result.status());
    return result.data();
  }

  Result action(Client c, JsonNode r, String action, String comment) throws Exception {
    return call(
        c,
        "POST",
        "/requests/" + r.path("id").asLong() + "/" + action,
        Map.of("version", r.path("version").asLong(), "comment", comment));
  }

  @Test
  void unauthenticatedRejected() throws Exception {
    assertEquals(401, call(null, "GET", "/requests", null).status());
  }

  @Test
  void invalidCredentialsRejected() throws Exception {
    assertEquals(
        401,
        call(null, "POST", "/auth/login", Map.of("email", "yudha@example.com", "password", "wrong"))
            .status());
  }

  @Test
  void totalsAndIdentityComeFromServer() throws Exception {
    var c = login("yudha@example.com");
    var body = new HashMap<>(draft(List.of(item(2, 2750000))));
    body.put("total_rupiah", 1);
    body.put("requester_id", 2);
    body.put("status", "APPROVED");
    var r = call(c, "POST", "/requests", body);
    assertEquals(201, r.status());
    assertEquals(5500000, r.data().path("total_rupiah").asLong());
    assertEquals(5500000, r.data().path("items").get(0).path("line_total_rupiah").asLong());
    assertEquals("DRAFT", r.data().path("status").asText());
    assertEquals("yudha@example.com", r.data().path("requester_email").asText());
  }

  @Test
  void emptyDraftCannotSubmit() throws Exception {
    var c = login("yudha@example.com");
    var r = call(c, "POST", "/requests", draft(List.of())).data();
    var result = action(c, r, "submit", "");
    assertEquals(422, result.status());
    assertEquals("EMPTY_ITEMS", result.body().path("error").path("code").asText());
    var unchanged = call(c, "GET", "/requests/" + r.path("id").asLong(), null).data();
    assertEquals(1, unchanged.path("version").asInt());
    assertEquals(1, unchanged.path("history").size());
  }

  @Test
  void invalidInputRejected() throws Exception {
    var c = login("yudha@example.com");
    for (var items :
        List.of(
            List.of(item(0, 100)),
            List.of(item(-1, 100)),
            List.of(item(1, -1)),
            List.of(item(1000000, 1000000000000L))))
      assertEquals(422, call(c, "POST", "/requests", draft(items)).status());
    var bad = new HashMap<>(draft(List.of(item(1, 100))));
    bad.put("request_date", "2026-02-30");
    assertEquals(422, call(c, "POST", "/requests", bad).status());
    bad.put("request_date", "2026-12-30");
    bad.put("purpose", " ");
    assertEquals(422, call(c, "POST", "/requests", bad).status());
  }

  @Test
  void fractionalQuantityRejected() throws Exception {
    var c = login("yudha@example.com");
    assertEquals(
        400,
        call(
                c,
                "POST",
                "/requests",
                draft(
                    List.of(Map.of("name", "Invalid", "quantity", 1.5, "unit_price_rupiah", 100))))
            .status());
  }

  @Test
  void zeroPricesAllowed() throws Exception {
    var c = login("yudha@example.com");
    var r = call(c, "POST", "/requests", draft(List.of(item(2, 0))));
    assertEquals(201, r.status());
    assertEquals(0, r.data().path("total_rupiah").asLong());
    submit(c, r.data());
  }

  @Test
  void employeeCannotApprove() throws Exception {
    var c = login("yudha@example.com");
    var r = submit(c, create(c));
    assertEquals(403, action(c, r, "approve", "").status());
  }

  @Test
  void managerCannotDecideOwnRequest() throws Exception {
    var c = login("ratna@example.com");
    var r = submit(c, create(c));
    assertEquals(403, action(c, r, "approve", "").status());
    assertEquals(403, action(c, r, "reject", "Reason").status());
  }

  @Test
  void visibilityAndDraftOwnershipEnforced() throws Exception {
    var c = login("yudha@example.com");
    var r = create(c);
    var sari = login("sari@example.com");
    assertEquals(404, call(sari, "GET", "/requests/" + r.path("id").asLong(), null).status());
    var manager = login("ratna@example.com");
    var body = new HashMap<>(draft(List.of(item(1, 1))));
    body.put("version", 1);
    assertEquals(403, call(manager, "PUT", "/requests/" + r.path("id").asLong(), body).status());
  }

  @Test
  void editsRecomputeAndRejectStaleVersion() throws Exception {
    var c = login("yudha@example.com");
    var r = create(c);
    var body = new HashMap<>(draft(List.of(item(3, 500000))));
    body.put("version", 1);
    var edited = call(c, "PUT", "/requests/" + r.path("id").asLong(), body);
    assertEquals(200, edited.status());
    assertEquals(1500000, edited.data().path("total_rupiah").asLong());
    assertEquals(2, edited.data().path("version").asInt());
    assertEquals(409, call(c, "PUT", "/requests/" + r.path("id").asLong(), body).status());
  }

  @Test
  void rejectionNeedsReasonAndIsFinal() throws Exception {
    var c = login("yudha@example.com");
    var r = submit(c, create(c));
    var m = login("ratna@example.com");
    assertEquals(422, action(m, r, "reject", " ").status());
    var rejected = action(m, r, "reject", "Anggaran tidak tersedia");
    assertEquals(200, rejected.status());
    assertEquals(409, action(m, rejected.data(), "approve", "").status());
    assertEquals(409, action(m, rejected.data(), "reject", "").status());
    assertEquals(409, action(c, rejected.data(), "submit", "").status());
  }

  @Test
  void finalApprovalCannotBeRepeated() throws Exception {
    var c = login("yudha@example.com");
    var r = submit(c, create(c));
    var m = login("ratna@example.com");
    var approved = action(m, r, "approve", "");
    assertEquals(200, approved.status());
    assertEquals(409, action(m, approved.data(), "approve", "").status());
    assertEquals(409, action(m, approved.data(), "reject", "Again").status());
  }

  @Test
  void concurrentManagersHaveExactlyOneWinner() throws Exception {
    var c = login("yudha@example.com");
    var r = submit(c, create(c));
    var ratna = login("ratna@example.com");
    var damar = login("damar@example.com");
    var start = new CountDownLatch(1);
    var pool = Executors.newFixedThreadPool(2);
    try {
      var a =
          pool.submit(
              () -> {
                start.await();
                return action(ratna, r, "approve", "");
              });
      var b =
          pool.submit(
              () -> {
                start.await();
                return action(damar, r, "reject", "Concurrent");
              });
      start.countDown();
      var statuses =
          new ArrayList<>(
              List.of(a.get(15, TimeUnit.SECONDS).status(), b.get(15, TimeUnit.SECONDS).status()));
      Collections.sort(statuses);
      assertEquals(List.of(200, 409), statuses);
      assertEquals(
          1,
          jdbc.queryForObject(
              "SELECT count(*) FROM approval_history WHERE request_id=? AND action IN ('APPROVED','REJECTED')",
              Integer.class,
              r.path("id").asLong()));
    } finally {
      pool.shutdownNow();
    }
  }

  @Test
  void auditFailureRollsBackStatusAndVersion() throws Exception {
    var c = login("yudha@example.com");
    var r = submit(c, create(c));
    var m = login("ratna@example.com");
    long id = r.path("id").asLong();
    String trigger = "fail_approve_" + id;
    jdbc.execute(
        "CREATE TRIGGER "
            + trigger
            + " BEFORE INSERT ON approval_history WHEN NEW.request_id="
            + id
            + " AND NEW.action='APPROVED' BEGIN SELECT RAISE(ABORT,'Simulated storage failure'); END");
    try {
      assertEquals(500, action(m, r, "approve", "").status());
      var unchanged = call(c, "GET", "/requests/" + id, null).data();
      assertEquals("SUBMITTED", unchanged.path("status").asText());
      assertEquals(2, unchanged.path("version").asInt());
      assertEquals(2, unchanged.path("history").size());
    } finally {
      jdbc.execute("DROP TRIGGER " + trigger);
    }
  }

  @Test
  void editAuditFailureRollsBackItems() throws Exception {
    var c = login("yudha@example.com");
    var r = create(c);
    long id = r.path("id").asLong();
    String trigger = "fail_edit_" + id;
    jdbc.execute(
        "CREATE TRIGGER "
            + trigger
            + " BEFORE INSERT ON approval_history WHEN NEW.request_id="
            + id
            + " AND NEW.action='UPDATED' BEGIN SELECT RAISE(ABORT,'Failed'); END");
    try {
      var body = new HashMap<>(draft(List.of()));
      body.put("version", 1);
      assertEquals(500, call(c, "PUT", "/requests/" + id, body).status());
      var unchanged = call(c, "GET", "/requests/" + id, null).data();
      assertEquals(1, unchanged.path("items").size());
      assertEquals(5500000, unchanged.path("total_rupiah").asLong());
      assertEquals(1, unchanged.path("version").asInt());
    } finally {
      jdbc.execute("DROP TRIGGER " + trigger);
    }
  }

  @Test
  void csrfAndOriginEnforced() throws Exception {
    var c = login("yudha@example.com");
    assertEquals(
        403,
        mvc.perform(
                post("/api/requests")
                    .cookie(c.cookie())
                    .header("X-CSRF-Token", "wrong")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsBytes(draft(List.of()))))
            .andReturn()
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        mvc.perform(
                post("/api/requests")
                    .cookie(c.cookie())
                    .header("X-CSRF-Token", c.csrf())
                    .header("Origin", "https://evil.example")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{}"))
            .andReturn()
            .getResponse()
            .getStatus());
  }

  @Test
  void logoutRevokesSession() throws Exception {
    var c = login("yudha@example.com");
    assertEquals(204, call(c, "POST", "/auth/logout", null).status());
    assertEquals(401, call(c, "GET", "/requests", null).status());
  }

  @Test
  void historyImmutable() {
    assertThrows(
        Exception.class, () -> jdbc.update("UPDATE approval_history SET comment='tampered'"));
    assertThrows(Exception.class, () -> jdbc.update("DELETE FROM approval_history"));
  }

  @Test
  void migrationsApplied() {
    assertEquals(4, jdbc.queryForObject("SELECT count(*) FROM DATABASECHANGELOG", Integer.class));
  }

  @Autowired AuthService auth;

  @Test
  void invalidResourceReturns404() throws Exception {
    var client = login("yudha@example.com");
    assertEquals(404, call(client, "GET", "/requests/not-a-number", null).status());
    assertEquals(404, call(client, "GET", "/unknown-endpoint", null).status());
  }

  @Test
  void legacyNodePasswordHashesRemainValid() {
    String legacy =
        "0123456789abcdef0123456789abcdef:0da7b995edd7cc5d5c3e8af665ea0e5d352176f67371d74b5b2e137f1dba07e2ec1403f542e8c0c0103bee35919ffa16d1fd5483d4c308a4e193c1af8e263739";
    assertTrue(auth.matches("Employee123!", legacy));
    assertFalse(auth.matches("wrong", legacy));
  }

  @Test
  void expiredSessionIsRejected() throws Exception {
    var client = login("sari@example.com");
    jdbc.update("UPDATE sessions SET expires_at=0 WHERE csrf_token=?", client.csrf());
    assertEquals(401, call(client, "GET", "/requests", null).status());
  }

  @Test
  void failedLoginsAreRateLimited() throws Exception {
    for (int i = 0; i < 11; i++) {
      var response =
          mvc.perform(
                  post("/api/auth/login")
                      .with(
                          request -> {
                            request.setRemoteAddr("192.0.2.9");
                            return request;
                          })
                      .contentType(MediaType.APPLICATION_JSON)
                      .content("{\"email\":\"unknown@example.com\",\"password\":\"wrong\"}"))
              .andReturn()
              .getResponse();
      assertEquals(i < 10 ? 401 : 429, response.getStatus());
    }
  }
}
