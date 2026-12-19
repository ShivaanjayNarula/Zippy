import dotenv from "dotenv";
import { parseCorsOrigins, parseIceServers } from "./config.js";
import { createServer } from "./server.js";

dotenv.config();

const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);

const { httpServer } = createServer({ corsOrigins, iceServers: parseIceServers(process.env), trustProxy: process.env.TRUST_PROXY === "1" });

httpServer.listen(process.env.PORT || 8000, () => {
  console.log(`Listening on ${process.env.PORT ? process.env.PORT : "8000"}`);
});
