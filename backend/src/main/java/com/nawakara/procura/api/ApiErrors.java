package com.nawakara.procura.api;

import java.util.Map;
import org.slf4j.*;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;

@RestControllerAdvice
public class ApiErrors {
  @ExceptionHandler({
    org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
    org.springframework.web.servlet.resource.NoResourceFoundException.class
  })
  ResponseEntity<?> missing(Exception e) {
    return ResponseEntity.status(404)
        .body(body("NOT_FOUND", "Request atau endpoint tidak ditemukan."));
  }

  private static final Logger log = LoggerFactory.getLogger(ApiErrors.class);

  public static Map<String, Object> body(String code, String message) {
    return Map.of("error", Map.of("code", code, "message", message));
  }

  @ExceptionHandler(ApiException.class)
  ResponseEntity<?> known(ApiException e) {
    return ResponseEntity.status(e.status).body(body(e.code, e.getMessage()));
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<?> validation(MethodArgumentNotValidException e) {
    String message =
        e.getBindingResult().getFieldErrors().stream()
            .findFirst()
            .map(v -> v.getDefaultMessage())
            .orElse("Data tidak valid.");
    return ResponseEntity.unprocessableEntity().body(body("VALIDATION_ERROR", message));
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  ResponseEntity<?> json(HttpMessageNotReadableException e) {
    return ResponseEntity.badRequest()
        .body(body("INVALID_JSON", "Format JSON atau tipe nilai tidak valid."));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<?> unexpected(Exception e) {
    log.error("Request failed", e);
    return ResponseEntity.internalServerError()
        .body(body("INTERNAL_ERROR", "Proses gagal. Perubahan dibatalkan, silakan coba lagi."));
  }
}
