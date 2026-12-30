package com.nawakara.procura.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nawakara.procura.api.ApiErrors;
import com.nawakara.procura.auth.*;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.net.URI;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
public class SecurityConfig {
  @Bean
  SecurityFilterChain security(
      HttpSecurity http,
      AuthService auth,
      ObjectMapper json,
      @Value("${app.allowed-origins:http://127.0.0.1:3000,http://127.0.0.1:4200}") String origins)
      throws Exception {
    // CSRF is checked explicitly against the persisted session token in ApiSessionFilter.
    return http.csrf(c -> c.disable())
        .formLogin(c -> c.disable())
        .httpBasic(c -> c.disable())
        .logout(c -> c.disable())
        .sessionManagement(c -> c.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(
            c ->
                c.requestMatchers("/api/health", "/api/auth/login")
                    .permitAll()
                    .requestMatchers("/api/**")
                    .authenticated()
                    .anyRequest()
                    .permitAll())
        .exceptionHandling(
            c ->
                c.authenticationEntryPoint(
                    (req, res, e) ->
                        write(json, res, 401, "UNAUTHENTICATED", "Silakan masuk terlebih dahulu.")))
        .headers(
            c ->
                c.contentSecurityPolicy(
                    p ->
                        p.policyDirectives(
                            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'")))
        .addFilterBefore(
            new ApiSessionFilter(auth, json, Set.of(origins.split(","))),
            UsernamePasswordAuthenticationFilter.class)
        .build();
  }

  private static void write(
      ObjectMapper json, HttpServletResponse res, int status, String code, String message)
      throws IOException {
    res.setStatus(status);
    res.setContentType("application/json");
    res.setCharacterEncoding("UTF-8");
    json.writeValue(res.getOutputStream(), ApiErrors.body(code, message));
  }

  private static class ApiSessionFilter extends OncePerRequestFilter {
    private final AuthService auth;
    private final ObjectMapper json;
    private final Set<String> origins;

    ApiSessionFilter(AuthService auth, ObjectMapper json, Set<String> origins) {
      this.auth = auth;
      this.json = json;
      this.origins = origins;
    }

    protected boolean shouldNotFilter(HttpServletRequest req) {
      return !req.getRequestURI().startsWith("/api/");
    }

    protected void doFilterInternal(
        HttpServletRequest req, HttpServletResponse res, FilterChain chain)
        throws ServletException, IOException {
      res.setHeader("Cache-Control", "no-store");
      boolean mutation = !Set.of("GET", "HEAD", "OPTIONS").contains(req.getMethod());
      String origin = req.getHeader("Origin");
      if (mutation && origin != null) {
        boolean same = false;
        try {
          same = Objects.equals(URI.create(origin).getAuthority(), req.getHeader("Host"));
        } catch (IllegalArgumentException ignored) {
        }
        if (!same && !origins.contains(origin)) {
          write(json, res, 403, "INVALID_ORIGIN", "Origin request tidak diizinkan.");
          return;
        }
      }
      if ("/api/auth/login".equals(req.getRequestURI())
          || "/api/health".equals(req.getRequestURI())) {
        chain.doFilter(req, res);
        return;
      }
      String token = null;
      if (req.getCookies() != null)
        for (Cookie cookie : req.getCookies())
          if ("pr_session".equals(cookie.getName())) token = cookie.getValue();
      Actor actor = auth.session(token);
      if (actor == null) {
        write(json, res, 401, "UNAUTHENTICATED", "Silakan masuk terlebih dahulu.");
        return;
      }
      if (mutation && !Objects.equals(actor.csrfToken(), req.getHeader("X-CSRF-Token"))) {
        write(json, res, 403, "CSRF_ERROR", "Token keamanan tidak valid. Muat ulang halaman.");
        return;
      }
      SecurityContextHolder.getContext()
          .setAuthentication(
              new UsernamePasswordAuthenticationToken(
                  actor, null, List.of(new SimpleGrantedAuthority("ROLE_" + actor.role()))));
      chain.doFilter(req, res);
    }
  }
}
