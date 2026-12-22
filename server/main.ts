import { createApp } from "./app.ts";
import { connect, migrate } from "./database.ts";

const { DATABASE_URL, SIGNUP_CODE, QUOTA_MB, PORT = "8080" } = process.env;
if (!DATABASE_URL) throw Error("Set DATABASE_URL");

const db = connect(DATABASE_URL);
// A connection that isn't in use can end. The pool opens another one.
db.on("error", (error) => console.error("Database:", error.message));
const added = await migrate(db);
if (added.length) console.log("Database updated:", added.join(", "));

const server = createApp(db, {
  signUpCode: SIGNUP_CODE,
  ...(QUOTA_MB ? { quota: Number(QUOTA_MB) * 1e6 } : {}),
});
server.listen(Number(PORT), () => console.log("Listening on", PORT));

process.on("SIGTERM", () => {
  server.close(() => void db.end());
  server.closeIdleConnections();
});
