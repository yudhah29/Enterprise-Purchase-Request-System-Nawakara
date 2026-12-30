package com.nawakara.procura.auth;

import java.util.Map;

public record Actor(long id, String name, String email, String role, String csrfToken) {
  public boolean manager() {
    return "MANAGER".equals(role);
  }

  public Map<String, Object> view() {
    return Map.of("id", id, "name", name, "email", email, "role", role, "csrf_token", csrfToken);
  }
}
