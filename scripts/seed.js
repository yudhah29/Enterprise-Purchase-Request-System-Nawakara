import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { openDatabase, transaction } from "../src/database.js";
import { hashPassword } from "../src/auth.js";
import { createService } from "../src/service.js";

export function seedDemo(db) {
  if (process.env.NODE_ENV === "production")
    throw new Error("Demo seed is disabled in production.");
  transaction(db, () => {
    const insert = db.prepare(
      "INSERT OR IGNORE INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
    );
    insert.run(
      "Yudha Anggoro",
      "yudha@example.com",
      hashPassword("Employee123!"),
      "EMPLOYEE",
    );
    insert.run(
      "Ratna Putri",
      "ratna@example.com",
      hashPassword("Manager123!"),
      "MANAGER",
    );
    insert.run(
      "Damar Suryo",
      "damar@example.com",
      hashPassword("Manager123!"),
      "MANAGER",
    );
    insert.run(
      "Sari Wijaya",
      "sari@example.com",
      hashPassword("Employee123!"),
      "EMPLOYEE",
    );
  });
  if (db.prepare("SELECT 1 FROM purchase_requests LIMIT 1").get()) return;
  const service = createService(db);
  const yudha = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get("yudha@example.com");
  const sari = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get("sari@example.com");
  const ratna = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get("ratna@example.com");
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const create = (user, purpose, items) =>
    service.create(user, { purpose, request_date: date, items });
  const item = (name, quantity, price) => ({
    name,
    quantity,
    unit_price_rupiah: price,
  });
  let r = create(yudha, "Perlengkapan kerja tim Engineering", [
    item("Monitor Dell 24 inch", 2, 2750000),
    item("Keyboard Logitech", 2, 650000),
  ]);
  service.transition(yudha, r.id, "SUBMITTED", {
    version: r.version,
    comment: "Untuk onboarding dua anggota tim baru.",
  });
  r = create(yudha, "Kebutuhan operasional kantor", [
    item("Kertas A4 80 gsm", 10, 65000),
    item("Tinta printer hitam", 2, 185000),
  ]);
  r = service.transition(yudha, r.id, "SUBMITTED", { version: r.version });
  service.transition(ratna, r.id, "APPROVED", {
    version: r.version,
    comment: "Sesuai anggaran operasional. Silakan proses pembelian.",
  });
  r = create(yudha, "Pembaruan perangkat meeting room", [
    item("Webcam conference", 1, 3500000),
  ]);
  r = service.transition(yudha, r.id, "SUBMITTED", { version: r.version });
  service.transition(ratna, r.id, "REJECTED", {
    version: r.version,
    comment: "Gunakan perangkat yang tersedia terlebih dahulu.",
  });
  create(yudha, "Perlengkapan workstation baru", [
    item("Laptop stand aluminium", 3, 325000),
    item("USB-C hub", 3, 450000),
  ]);
  r = create(sari, "Materi cetak untuk kegiatan operasional", [
    item("Buku panduan karyawan", 25, 85000),
  ]);
  service.transition(sari, r.id, "SUBMITTED", { version: r.version });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const db = openDatabase(
    resolve(process.env.DATABASE_PATH || "data/purchase-request.sqlite"),
  );
  seedDemo(db);
  db.close();
  console.log(
    "Demo ready. Employee: yudha@example.com / Employee123!; Manager: ratna@example.com / Manager123!",
  );
}
