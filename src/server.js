import { resolve } from "node:path";
import { openDatabase } from "./database.js";
import { createApp } from "./app.js";

const db = openDatabase(
  resolve(process.env.DATABASE_PATH || "data/purchase-request.sqlite"),
);
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const server = createApp(db, {
  production: process.env.NODE_ENV === "production",
}).listen(port, host, () => {
  console.log(`Purchase Request: http://${host}:${port}`);
});
function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
