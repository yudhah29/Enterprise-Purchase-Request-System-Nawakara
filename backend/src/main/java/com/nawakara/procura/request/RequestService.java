package com.nawakara.procura.request;

import com.nawakara.procura.api.ApiException;
import com.nawakara.procura.auth.Actor;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RequestService {
  private static final long MAX_MONEY = 1000000000000L;
  private final JdbcTemplate jdbc;

  public RequestService(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  private ApiException error(int status, String code, String text) {
    return new ApiException(status, code, text);
  }

  private Map<String, Object> get(Actor user, long id) {
    var rows =
        jdbc.queryForList(
            "SELECT r.*,u.name AS requester_name,u.email AS requester_email FROM purchase_requests r JOIN users u ON u.id=r.requester_id WHERE r.id=?",
            id);
    if (rows.isEmpty()
        || (!user.manager() && ((Number) rows.get(0).get("requester_id")).longValue() != user.id()))
      throw error(404, "NOT_FOUND", "Request tidak ditemukan.");
    return rows.get(0);
  }

  private void owner(Actor user, Map<String, Object> row) {
    if (((Number) row.get("requester_id")).longValue() != user.id())
      throw error(403, "FORBIDDEN", "Hanya pemohon yang dapat mengubah atau submit draft.");
  }

  private void version(Long version, Map<String, Object> row) {
    if (version == null || version < 1)
      throw error(422, "VALIDATION_ERROR", "Version wajib berupa bilangan bulat positif.");
    if (version.longValue() != ((Number) row.get("version")).longValue())
      throw error(
          409, "VERSION_CONFLICT", "Request telah berubah. Muat ulang sebelum melanjutkan.");
  }

  private String now() {
    return Instant.now().toString();
  }

  private long total(RequestInput input) {
    try {
      if (!input.request_date().matches("\\d{4}-\\d{2}-\\d{2}"))
        throw new DateTimeParseException("date", input.request_date(), 0);
      LocalDate.parse(input.request_date());
    } catch (DateTimeParseException e) {
      throw error(422, "VALIDATION_ERROR", "Tanggal request tidak valid (YYYY-MM-DD).");
    }
    long total = 0;
    for (var item : input.items()) {
      long line = item.quantity() * item.unit_price_rupiah();
      if (line > MAX_MONEY || (total += line) > MAX_MONEY)
        throw error(422, "VALIDATION_ERROR", "Total request maksimal Rp1 triliun.");
    }
    return total;
  }

  private void audit(long id, Actor user, String action, String comment) {
    jdbc.update(
        "INSERT INTO approval_history (request_id,actor_id,action,comment,occurred_at) VALUES (?,?,?,?,?)",
        id,
        user.id(),
        action,
        comment,
        now());
  }

  private void items(long id, RequestInput input) {
    for (var item : input.items())
      jdbc.update(
          "INSERT INTO request_items (request_id,name,quantity,unit_price_rupiah) VALUES (?,?,?,?)",
          id,
          item.name().trim(),
          item.quantity(),
          item.unit_price_rupiah());
  }

  public List<Map<String, Object>> list(Actor user) {
    return jdbc.queryForList(
        "SELECT r.*,u.name AS requester_name,(SELECT count(*) FROM request_items i WHERE i.request_id=r.id) AS item_count FROM purchase_requests r JOIN users u ON u.id=r.requester_id WHERE (?='MANAGER' OR r.requester_id=?) ORDER BY r.id DESC LIMIT 200",
        user.role(),
        user.id());
  }

  @Transactional(readOnly = true)
  public Map<String, Object> detail(Actor user, long id) {
    var row = new LinkedHashMap<>(get(user, id));
    row.put(
        "items",
        jdbc.queryForList("SELECT * FROM request_items WHERE request_id=? ORDER BY id", id));
    row.put(
        "history",
        jdbc.queryForList(
            "SELECT h.*,u.name AS actor_name,u.role AS actor_role FROM approval_history h JOIN users u ON u.id=h.actor_id WHERE h.request_id=? ORDER BY h.id",
            id));
    return row;
  }

  @Transactional
  public Map<String, Object> create(Actor user, RequestInput input) {
    long total = total(input);
    String time = now();
    String number =
        "PR-"
            + input.request_date().substring(0, 4)
            + "-"
            + UUID.randomUUID()
                .toString()
                .replace("-", "")
                .substring(0, 12)
                .toUpperCase(Locale.ROOT);
    jdbc.update(
        "INSERT INTO purchase_requests (number,requester_id,request_date,purpose,total_rupiah,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
        number,
        user.id(),
        input.request_date(),
        input.purpose().trim(),
        total,
        time,
        time);
    long id = jdbc.queryForObject("SELECT last_insert_rowid()", Long.class);
    items(id, input);
    audit(id, user, "CREATED", "");
    return detail(user, id);
  }

  @Transactional
  public Map<String, Object> update(Actor user, long id, RequestInput input) {
    var row = get(user, id);
    owner(user, row);
    version(input.version(), row);
    if (!"DRAFT".equals(row.get("status")))
      throw error(409, "INVALID_STATUS", "Hanya draft yang dapat diedit.");
    long total = total(input);
    jdbc.update(
        "UPDATE purchase_requests SET purpose=?,request_date=?,total_rupiah=?,version=version+1,updated_at=? WHERE id=? AND version=?",
        input.purpose().trim(),
        input.request_date(),
        total,
        now(),
        id,
        input.version());
    jdbc.update("DELETE FROM request_items WHERE request_id=?", id);
    items(id, input);
    audit(id, user, "UPDATED", "");
    return detail(user, id);
  }

  @Transactional
  public Map<String, Object> transition(
      Actor user, long id, String action, RequestInput.Decision input) {
    var row = get(user, id);
    if ("SUBMITTED".equals(action)) owner(user, row);
    else if (!user.manager() || ((Number) row.get("requester_id")).longValue() == user.id())
      throw error(
          403, "FORBIDDEN", "Hanya manajer yang boleh memutuskan request milik orang lain.");
    version(input.version(), row);
    String expected = "SUBMITTED".equals(action) ? "DRAFT" : "SUBMITTED";
    if (!expected.equals(row.get("status")))
      throw error(409, "INVALID_STATUS", "Aksi ini hanya berlaku untuk status " + expected + ".");
    String comment = input.comment() == null ? "" : input.comment().trim();
    if ("REJECTED".equals(action) && comment.isEmpty())
      throw error(422, "VALIDATION_ERROR", "Alasan penolakan wajib diisi.");
    if ("SUBMITTED".equals(action)
        && jdbc.queryForObject(
                "SELECT count(*) FROM request_items WHERE request_id=?", Integer.class, id)
            == 0) throw error(422, "EMPTY_ITEMS", "Tambahkan minimal satu barang sebelum submit.");
    int changed =
        jdbc.update(
            "UPDATE purchase_requests SET status=?,version=version+1,updated_at=? WHERE id=? AND version=? AND status=?",
            action,
            now(),
            id,
            input.version(),
            expected);
    if (changed != 1) throw error(409, "VERSION_CONFLICT", "Request telah berubah. Muat ulang.");
    audit(id, user, action, comment);
    return detail(user, id);
  }
}
