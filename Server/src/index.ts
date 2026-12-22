import "dotenv/config";
import { parseCorsOrigins, parseIceServers, parseTurnSecret, STUN_SERVERS } from "./config.js";
import { logger } from "./logger.js";
import { createServer } from "./server.js";

const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);

const iceServers = parseIceServers(process.env);
const turn = parseTurnSecret(process.env);

const { httpServer, io } = createServer({ corsOrigins, iceServers, turn, trustProxy: process.env.TRUST_PROXY === "1" });

httpServer.listen(process.env.PORT || 8000, () => {
  logger.info(
    { port: Number(process.env.PORT || 8000), allowedOrigins: corsOrigins.length, turnConfigured: turn !== undefined || iceServers.length > STUN_SERVERS.length },
    "listening"
  );
});

const SHUTDOWN_TIMEOUT_MS = 5000;
let shuttingDown = false;

function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutting down");
  setTimeout(() => {
    logger.warn("shutdown timed out");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();
  // io.close() closes the transports (clients see "transport close" and reconnect) and the HTTP server
  void io.close().then(() => process.exit(0));
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
