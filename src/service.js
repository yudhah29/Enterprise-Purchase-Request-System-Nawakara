import { randomUUID } from "node:crypto";
import { transaction } from "./database.js";

export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => {
  throw new AppError(status, code, message);
};
const MAX_MONEY = 1_000_000_000_000;
const now = () => new Date().toISOString();
const text = (value, max, label, required = true) => {
  if (
    typeof value !== "string" ||
    value.trim().length > max ||
    (required && !value.trim())
  )
    fail(
      422,
      "VALIDATION_ERROR",
      `${label} ${required ? "wajib diisi dan" : ""} maksimal ${max} karakter.`,
    );
  return value.trim();
};

export function validateDraft(input) {
  const purpose = text(input.purpose, 500, "Keperluan");
  const date = input.request_date;
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    fail(422, "VALIDATION_ERROR", "Tanggal request tidak valid (YYYY-MM-DD).");
  if (!Array.isArray(input.items) || input.items.length > 100)
    fail(
      422,
      "VALIDATION_ERROR",
      "Items harus berupa array, maksimal 100 barang.",
    );
  let total = 0;
  const items = input.items.map((item) => {
    if (!item || typeof item !== "object")
      fail(422, "VALIDATION_ERROR", "Barang tidak valid.");
    const name = text(item.name, 150, "Nama barang");
    if (
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 1_000_000
    )
      fail(
        422,
        "VALIDATION_ERROR",
        "Jumlah harus bilangan bulat antara 1 dan 1.000.000.",
      );
    if (
      !Number.isSafeInteger(item.unit_price_rupiah) ||
      item.unit_price_rupiah < 1 ||
      item.unit_price_rupiah > MAX_MONEY
    )
      fail(
        422,
        "VALIDATION_ERROR",
        "Harga harus bilangan bulat rupiah positif, maksimal 1 triliun.",
      );
    const line = item.quantity * item.unit_price_rupiah;
    total += line;
    if (
      !Number.isSafeInteger(line) ||
      !Number.isSafeInteger(total) ||
      total > MAX_MONEY
    )
      fail(422, "VALIDATION_ERROR", "Total request maksimal Rp1 triliun.");
    return {
      name,
      quantity: item.quantity,
      unit_price_rupiah: item.unit_price_rupiah,
    };
  });
  return { purpose, request_date: date, items, total };
}

export function createService(db) {
  function get(user, id) {
    const row = db
      .prepare(
        `SELECT r.*, u.name AS requester_name, u.email AS requester_email
      FROM purchase_requests r JOIN users u ON u.id = r.requester_id WHERE r.id = ?`,
      )
      .get(id);
    if (!row || (user.role !== "MANAGER" && row.requester_id !== user.id))
      fail(404, "NOT_FOUND", "Request tidak ditemukan.");
    return row;
  }
  function owner(user, request) {
    if (request.requester_id !== user.id)
      fail(
        403,
        "FORBIDDEN",
        "Hanya pemohon yang dapat mengubah atau submit draft.",
      );
  }
  function version(input, request) {
    if (!Number.isSafeInteger(input.version) || input.version < 1)
      fail(
        422,
        "VALIDATION_ERROR",
        "Version wajib berupa bilangan bulat positif.",
      );
    if (input.version !== request.version)
      fail(
        409,
        "VERSION_CONFLICT",
        "Request telah berubah. Muat ulang sebelum melanjutkan.",
      );
  }
  function audit(id, actor, action, comment = "") {
    db.prepare(
      `INSERT INTO approval_history (request_id, actor_id, action, comment, occurred_at)
      VALUES (?, ?, ?, ?, ?)`,
    ).run(id, actor.id, action, comment, now());
  }
  function writeItems(id, items) {
    const stmt = db.prepare(
      "INSERT INTO request_items (request_id, name, quantity, unit_price_rupiah) VALUES (?, ?, ?, ?)",
    );
    for (const item of items)
      stmt.run(id, item.name, item.quantity, item.unit_price_rupiah);
  }
  function detail(user, id) {
    const row = get(user, id);
    return {
      ...row,
      items: db
        .prepare("SELECT * FROM request_items WHERE request_id = ? ORDER BY id")
        .all(id),
      history: db
        .prepare(
          `SELECT h.*, u.name AS actor_name, u.role AS actor_role
        FROM approval_history h JOIN users u ON u.id = h.actor_id WHERE h.request_id = ? ORDER BY h.id`,
        )
        .all(id),
    };
  }
  return {
    detail,
    list(user) {
      return db
        .prepare(
          `SELECT r.*, u.name AS requester_name, (SELECT count(*) FROM request_items i WHERE i.request_id = r.id) AS item_count
        FROM purchase_requests r JOIN users u ON u.id = r.requester_id
        WHERE (? = 'MANAGER' OR r.requester_id = ?) ORDER BY r.id DESC LIMIT 200`,
        )
        .all(user.role, user.id);
    },
    create(user, input) {
      const draft = validateDraft(input);
      return transaction(db, () => {
        const timestamp = now();
        const number = `PR-${draft.request_date.slice(0, 4)}-${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
        const result = db
          .prepare(
            `INSERT INTO purchase_requests
          (number, requester_id, request_date, purpose, total_rupiah, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            number,
            user.id,
            draft.request_date,
            draft.purpose,
            draft.total,
            timestamp,
            timestamp,
          );
        const id = Number(result.lastInsertRowid);
        writeItems(id, draft.items);
        audit(id, user, "CREATED");
        return detail(user, id);
      });
    },
    update(user, id, input) {
      const draft = validateDraft(input);
      return transaction(db, () => {
        const row = get(user, id);
        owner(user, row);
        version(input, row);
        if (row.status !== "DRAFT")
          fail(409, "INVALID_STATUS", "Hanya draft yang dapat diedit.");
        db.prepare(
          `UPDATE purchase_requests SET purpose = ?, request_date = ?, total_rupiah = ?,
          version = version + 1, updated_at = ? WHERE id = ? AND version = ?`,
        ).run(
          draft.purpose,
          draft.request_date,
          draft.total,
          now(),
          id,
          row.version,
        );
        db.prepare("DELETE FROM request_items WHERE request_id = ?").run(id);
        writeItems(id, draft.items);
        audit(id, user, "UPDATED");
        return detail(user, id);
      });
    },
    transition(user, id, action, input) {
      const comment = text(
        input.comment ?? "",
        1000,
        "Komentar",
        action === "REJECTED",
      );
      return transaction(db, () => {
        const row = get(user, id);
        if (action === "SUBMITTED") owner(user, row);
        else if (user.role !== "MANAGER" || row.requester_id === user.id)
          fail(
            403,
            "FORBIDDEN",
            "Hanya manajer yang boleh memutuskan request milik orang lain.",
          );
        version(input, row);
        const expected = action === "SUBMITTED" ? "DRAFT" : "SUBMITTED";
        if (row.status !== expected)
          fail(
            409,
            "INVALID_STATUS",
            `Aksi ini hanya berlaku untuk status ${expected}.`,
          );
        if (
          action === "SUBMITTED" &&
          !db
            .prepare("SELECT 1 FROM request_items WHERE request_id = ?")
            .get(id)
        )
          fail(
            422,
            "EMPTY_ITEMS",
            "Tambahkan minimal satu barang sebelum submit.",
          );
        // Conditional update + BEGIN IMMEDIATE ensure only one concurrent decision can win.
        const changed = db
          .prepare(
            `UPDATE purchase_requests SET status = ?, version = version + 1, updated_at = ?
          WHERE id = ? AND version = ? AND status = ?`,
          )
          .run(action, now(), id, row.version, expected);
        if (changed.changes !== 1)
          fail(409, "VERSION_CONFLICT", "Request telah berubah. Muat ulang.");
        audit(id, user, action, comment);
        return detail(user, id);
      });
    },
  };
}
