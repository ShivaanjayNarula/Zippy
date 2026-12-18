import express from "express";
import http from "node:http";
import { Server } from "socket.io";
import cors from "cors";
import { EVENTS } from "../../shared/protocol.js";
import type { ClientToServerEvents, ServerToClientEvents } from "../../shared/protocol.js";

export function parseCorsOrigins(value: string | undefined): string[] {
  const origins = (value ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, "").toLowerCase())
    .filter(Boolean);
  return origins.length > 0 ? origins : ["http://localhost:3000"];
}

export function createServer({ corsOrigins }: { corsOrigins: string[] }) {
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

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: corsOrigins },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      callback(null, origin !== undefined && corsOrigins.includes(origin));
    },
  });

  // Maps to track users and rooms
  const userRoomMap = new Map<string, number>(); // Maps socket IDs to room numbers
  // Rooms are joined as numbers (socket.io accepts them at runtime, its types say string); kept as-is until 2.2 deletes rooms.
  const asRoom = (n: number) => n as unknown as string;
  const userIdMap = new Map<string, string>(); // Maps socket IDs to unique IDs
  const uniqueIdMap = new Map<string, string>(); // Maps unique IDs to socket IDs

  io.on("connection", (socket) => {
    socket.on(EVENTS.joinRoom, (roomNumber) => {
      socket.join(asRoom(Number(roomNumber)));
      userRoomMap.set(socket.id, Number(roomNumber));
      socket.emit(EVENTS.ack, `You have joined room ${roomNumber}`);
    });

    socket.on(EVENTS.message, (messageContent) => {
      const roomNum = userRoomMap.get(socket.id);
      if (roomNum === undefined) return;
      io.to(asRoom(roomNum)).emit(EVENTS.roomMsg, messageContent);
    });

    socket.on(EVENTS.details, (userData) => {
      const userSocketId = userData.socketId;
      const uniqueId = userData.uniqueId;

      userIdMap.set(userSocketId, uniqueId);
      uniqueIdMap.set(uniqueId, userSocketId);
    });

    socket.on(EVENTS.sendSignal, (signalData) => {
      const partnerSocketId = uniqueIdMap.get(signalData.to);
      if (partnerSocketId === undefined) return;
      io.to(partnerSocketId).emit(EVENTS.signaling, {
        from: signalData.from,
        signalData: signalData.signalData,
        to: signalData.to,
      });
    });

    socket.on(EVENTS.acceptSignal, (signalData) => {
      const partnerSocketId = uniqueIdMap.get(signalData.to);
      if (partnerSocketId === undefined) return;
      io.to(partnerSocketId).emit(EVENTS.callAccepted, {
        signalData: signalData.signalData,
        to: signalData.to,
      });
    });

    socket.on("disconnect", () => {
      const userSocketId = socket.id;
      const associatedUniqueId = userIdMap.get(userSocketId);

      userIdMap.delete(userSocketId);
      if (associatedUniqueId !== undefined && uniqueIdMap.get(associatedUniqueId) === userSocketId) {
        uniqueIdMap.delete(associatedUniqueId);
      }
    });
  });

  return { httpServer, io };
}
