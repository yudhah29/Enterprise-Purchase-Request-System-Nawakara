package com.nawakara.procura.api;

import com.nawakara.procura.auth.*;
import com.nawakara.procura.request.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Duration;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ApiController {
  private final AuthService auth;
  private final RequestService requests;
  private final boolean secure;

  public ApiController(
      AuthService auth, RequestService requests, @Value("${app.secure-cookie}") boolean secure) {
    this.auth = auth;
    this.requests = requests;
    this.secure = secure;
  }

  private Map<String, Object> data(Object value) {
    return Map.of("data", value);
  }

  public record Credentials(
      @NotBlank @Size(max = 254) String email, @NotBlank @Size(max = 200) String password) {}

  private ResponseCookie cookie(String value, long seconds) {
    return ResponseCookie.from("pr_session", value)
        .httpOnly(true)
        .secure(secure)
        .sameSite("Strict")
        .path("/")
        .maxAge(Duration.ofSeconds(seconds))
        .build();
  }

  @GetMapping("/health")
  Object health() {
    return data(Map.of("status", "ok", "stack", "spring-boot"));
  }

  @PostMapping("/auth/login")
  ResponseEntity<?> login(@Valid @RequestBody Credentials input, HttpServletRequest req) {
    var result = auth.login(input.email(), input.password(), req.getRemoteAddr());
    return ResponseEntity.ok()
        .header(
            HttpHeaders.SET_COOKIE,
            cookie(result.token(), AuthService.SESSION_MILLIS / 1000).toString())
        .body(data(result.actor().view()));
  }

  @GetMapping("/auth/me")
  Object me(@AuthenticationPrincipal Actor actor) {
    return data(actor.view());
  }

  @PostMapping("/auth/logout")
  ResponseEntity<?> logout(@AuthenticationPrincipal Actor actor) {
    auth.logout(actor);
    return ResponseEntity.noContent()
        .header(HttpHeaders.SET_COOKIE, cookie("", 0).toString())
        .build();
  }

  @GetMapping("/requests")
  Object list(@AuthenticationPrincipal Actor actor) {
    return data(requests.list(actor));
  }

  @PostMapping("/requests")
  ResponseEntity<?> create(
      @AuthenticationPrincipal Actor actor, @Valid @RequestBody RequestInput input) {
    return ResponseEntity.status(201).body(data(requests.create(actor, input)));
  }

  @GetMapping("/requests/{id}")
  Object detail(@AuthenticationPrincipal Actor actor, @PathVariable long id) {
    return data(requests.detail(actor, id));
  }

  @PutMapping("/requests/{id}")
  Object update(
      @AuthenticationPrincipal Actor actor,
      @PathVariable long id,
      @Valid @RequestBody RequestInput input) {
    return data(requests.update(actor, id, input));
  }

  @PostMapping("/requests/{id}/{action}")
  Object action(
      @AuthenticationPrincipal Actor actor,
      @PathVariable long id,
      @PathVariable String action,
      @Valid @RequestBody RequestInput.Decision input) {
    String target =
        switch (action) {
          case "submit" -> "SUBMITTED";
          case "approve" -> "APPROVED";
          case "reject" -> "REJECTED";
          default -> throw new ApiException(404, "NOT_FOUND", "Endpoint tidak ditemukan.");
        };
    return data(requests.transition(actor, id, target, input));
  }
}
