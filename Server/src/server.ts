import express from "express";
import http from "node:http";
import { Server } from "socket.io";
import cors from "cors";
import { EVENTS } from "../../shared/protocol.js";
import { CODE_EXPIRY_MS, CODE_LOOKUP_FAIL_LIMIT, CODE_LOOKUP_WINDOW_MS, MAX_CONSECUTIVE_DROPS, MAX_SOCKETS_PER_IP, SIGNAL_BUCKET_SIZE, SIGNAL_REFILL_PER_SECOND, STUN_SERVERS, turnServer, type TurnSecret } from "./config.js";
import { logger as defaultLogger } from "./logger.js";
import { createCodes, isCode } from "./codes.js";
import { createFailureLimit, createTokenBucket } from "./rateLimit.js";
import { isId, isRecord, sameSecret } from "./validate.js";
import type { Logger } from "pino";
import type { ClientToServerEvents, DeclineReason, ErrorCode, IceServer, ServerToClientEvents } from "../../shared/protocol.js";

const ICE_TTL_SECONDS = 3600;
const ICE_LIMIT = 10;
const ICE_WINDOW_MS = 60_000;

export function createServer({ corsOrigins, iceServers = STUN_SERVERS, turn, trustProxy = false, logger = defaultLogger }: { corsOrigins: string[]; iceServers?: IceServer[]; turn?: TurnSecret; trustProxy?: boolean; logger?: Logger }) {
  const app = express();

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin !== undefined && !corsOrigins.includes(origin)) {
      res.status(403).send("origin not allowed");
      return;
    }
    next();
  });
  app.use(
    cors({
      origin: corsOrigins,
      credentials: true,
    })
  );

  const httpServer = http.createServer(app);

  app.get("/", (_req, res) => {
    res.send("hello from server");
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", uptime: Math.floor(process.uptime()), connections: io.engine.clientsCount });
  });

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: corsOrigins },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      callback(null, origin !== undefined && corsOrigins.includes(origin));
    },
  });

  // Maps to track users
  const userIdMap = new Map<string, string>(); // Maps socket IDs to unique IDs
  const uniqueIdMap = new Map<string, string>(); // Maps unique IDs to socket IDs
  const secretMap = new Map<string, string>(); // Maps unique IDs to the per-page secret (never logged)

  const codes = createCodes(CODE_EXPIRY_MS);
  const lookupFailures = createFailureLimit(CODE_LOOKUP_FAIL_LIMIT, CODE_LOOKUP_WINDOW_MS); // Failed code lookups per client address (never logged)

  const socketsPerIp = new Map<string, number>(); // Live sockets per client address; entry deleted at 0 (address never logged)

  io.on("connection", (socket) => {
    // Behind Cloudflare (Render) a client can't send its own cf-connecting-ip; without Cloudflare, and for X-Forwarded-For, it can.
    const forwarded = trustProxy ? socket.handshake.headers["cf-connecting-ip"] || socket.handshake.headers["x-forwarded-for"] : undefined;
    const ip = (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : "") || socket.handshake.address;
    const open = socketsPerIp.get(ip) ?? 0;
    if (open >= MAX_SOCKETS_PER_IP) {
      logger.warn({ socketId: socket.id, code: "RATE_LIMITED", event: "connection" }, "error sent");
      socket.emit(EVENTS.error, { code: "RATE_LIMITED", message: "Too many connections", event: "connection" });
      socket.disconnect(true);
      return;
    }
    socketsPerIp.set(ip, open + 1);
    logger.info({ socketId: socket.id }, "connection");

    let iceWindowStart = 0;
    let iceCount = 0;
    socket.on(EVENTS.iceServers, (ack) => {
      if (typeof ack !== "function") return;
      const now = Date.now();
      if (now - iceWindowStart >= ICE_WINDOW_MS) {
        iceWindowStart = now;
        iceCount = 0;
      }
      iceCount++;
      if (iceCount > ICE_LIMIT) ack({ iceServers: STUN_SERVERS, ttl: ICE_TTL_SECONDS });
      else if (turn) ack({ iceServers: [...iceServers, turnServer(turn, now)], ttl: turn.ttl });
      else ack({ iceServers, ttl: ICE_TTL_SECONDS });
    });

    const fail = (event: string, code: ErrorCode, message: string) => {
      logger[code === "RATE_LIMITED" || code === "TOKEN_TAKEN" ? "warn" : "debug"]({ socketId: socket.id, code, event }, "error sent");
      socket.emit(EVENTS.error, { code, message, event });
    };

    const allow = createTokenBucket(SIGNAL_BUCKET_SIZE, SIGNAL_REFILL_PER_SECOND);
    let drops = 0;
    // Runs the handler only while the bucket has tokens; one error per limited streak, disconnect after too many drops in a row.
    const limited = (event: string, handler: (payload: unknown) => void) => (payload: unknown) => {
      if (allow()) {
        drops = 0;
        logger.debug({ socketId: socket.id, event }, "event");
        handler(payload);
        return;
      }
      if (drops++ === 0) fail(event, "RATE_LIMITED", "Too many requests");
      if (drops >= MAX_CONSECUTIVE_DROPS) socket.disconnect(true);
    };

    // Resolves sender token and live target socket; replies with an error and returns undefined otherwise.
    const route = (event: string, payload: unknown, dataKey: string, valid: (v: unknown) => boolean = isRecord, silentOffline = false) => {
      const from = userIdMap.get(socket.id);
      if (from === undefined || !isRecord(payload) || !isId(payload.to) || !valid(payload[dataKey])) {
        fail(event, "INVALID_PAYLOAD", "Invalid payload");
        return undefined;
      }
      // `to` is a code or an old-style token; `from` mirrors that form so old tabs keep matching their partner.
      const byCode = isCode(payload.to);
      let targetToken = payload.to;
      if (byCode) {
        if (lookupFailures.blocked(ip)) {
          fail(event, "RATE_LIMITED", "Too many code lookups");
          return undefined;
        }
        const found = codes.lookup(payload.to);
        if (found === undefined || found.expired) {
          lookupFailures.fail(ip);
          if (!silentOffline) {
            if (found) fail(event, "CODE_EXPIRED", "This code has expired");
            else fail(event, "PEER_NOT_FOUND", "No one is using this code");
          }
          return undefined;
        }
        targetToken = found.token;
      }
      const target = uniqueIdMap.get(targetToken);
      if (target === undefined || !io.sockets.sockets.has(target)) {
        if (!silentOffline) fail(event, "PEER_NOT_FOUND", byCode ? "No one is using this code" : "No one is online with that token");
        return undefined;
      }
      return { from: (byCode && codes.codeOf(from)) || from, to: payload.to, target, data: payload[dataKey] };
    };

    socket.on(EVENTS.details, limited(EVENTS.details, (payload) => {
      if (!isRecord(payload) || !isId(payload.uniqueId) || (payload.secret !== undefined && !isId(payload.secret))) {
        fail(EVENTS.details, "INVALID_PAYLOAD", "Invalid payload");
        return;
      }
      const { uniqueId, secret } = payload;
      const owner = uniqueIdMap.get(uniqueId);
      if (owner !== undefined && owner !== socket.id && io.sockets.sockets.has(owner)) {
        // Old clients send no secret: for one release they may take a held token only if its owner has no secret either.
        const ownerSecret = secretMap.get(uniqueId);
        const sameClient =
          ownerSecret === undefined ? secret === undefined : secret !== undefined && sameSecret(ownerSecret, secret);
        if (!sameClient) {
          fail(EVENTS.details, "TOKEN_TAKEN", "This token is in use in another tab");
          return;
        }
      }

      if (owner !== undefined && owner !== socket.id) userIdMap.delete(owner);
      const previousId = userIdMap.get(socket.id);
      if (previousId !== undefined && uniqueIdMap.get(previousId) === socket.id) {
        uniqueIdMap.delete(previousId);
        secretMap.delete(previousId);
        codes.release(previousId);
      }
      userIdMap.set(socket.id, uniqueId);
      uniqueIdMap.set(uniqueId, socket.id);
      if (secret === undefined) secretMap.delete(uniqueId);
      else secretMap.set(uniqueId, secret);
      const code = codes.issue(uniqueId, secret);
      if (code !== undefined) socket.emit(EVENTS.registered, { code });
    }));

    socket.on(EVENTS.signal, limited(EVENTS.signal, (payload) => {
      const r = route(EVENTS.signal, payload, "data");
      if (r) io.to(r.target).emit(EVENTS.signal, { from: r.from, data: r.data });
    }));

    // An offline target is dropped silently: the callee can do nothing about it.
    socket.on(EVENTS.decline, limited(EVENTS.decline, (payload) => {
      const r = route(EVENTS.decline, payload, "reason", (v) => v === "declined" || v === "busy", true);
      if (r) io.to(r.target).emit(EVENTS.declined, { from: r.from, reason: r.data as DeclineReason });
    }));

    // Old event names, kept for one release: old tabs pair with old tabs.
    socket.on(EVENTS.sendSignal, limited(EVENTS.sendSignal, (payload) => {
      const r = route(EVENTS.sendSignal, payload, "signalData");
      if (r) io.to(r.target).emit(EVENTS.signaling, { from: r.from, signalData: r.data, to: r.to });
    }));

    socket.on(EVENTS.acceptSignal, limited(EVENTS.acceptSignal, (payload) => {
      const r = route(EVENTS.acceptSignal, payload, "signalData");
      if (r) io.to(r.target).emit(EVENTS.callAccepted, { signalData: r.data, to: r.to });
    }));

    socket.on("disconnect", (reason) => {
      logger.info({ socketId: socket.id, reason }, "disconnect");
      const remaining = (socketsPerIp.get(ip) ?? 1) - 1;
      if (remaining <= 0) socketsPerIp.delete(ip);
      else socketsPerIp.set(ip, remaining);
      const userSocketId = socket.id;
      const associatedUniqueId = userIdMap.get(userSocketId);

      userIdMap.delete(userSocketId);
      if (associatedUniqueId !== undefined && uniqueIdMap.get(associatedUniqueId) === userSocketId) {
        uniqueIdMap.delete(associatedUniqueId);
        secretMap.delete(associatedUniqueId);
        codes.release(associatedUniqueId);
      }
    });
  });

  const registry: { userIdMap: ReadonlyMap<string, string>; uniqueIdMap: ReadonlyMap<string, string>; secretMap: ReadonlyMap<string, string> } = { userIdMap, uniqueIdMap, secretMap };

  return { httpServer, io, registry };
}
