import "dotenv/config";
import { parseCorsOrigins, parseIceServers, STUN_SERVERS } from "./config.js";
import { logger } from "./logger.js";
import { createServer } from "./server.js";

const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);

const iceServers = parseIceServers(process.env);

const { httpServer } = createServer({ corsOrigins, iceServers, trustProxy: process.env.TRUST_PROXY === "1" });

httpServer.listen(process.env.PORT || 8000, () => {
  logger.info(
    { port: Number(process.env.PORT || 8000), allowedOrigins: corsOrigins.length, turnConfigured: iceServers.length > STUN_SERVERS.length },
    "listening"
  );
});
