import dotenv from "dotenv";
import { createServer } from "./server.js";

dotenv.config();

const corsOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
if (corsOrigins.length === 0) corsOrigins.push("http://localhost:3000");

const { httpServer } = createServer({ corsOrigins });

httpServer.listen(process.env.PORT || 8000, () => {
  console.log(`Listening on ${process.env.PORT ? process.env.PORT : "8000"}`);
});
