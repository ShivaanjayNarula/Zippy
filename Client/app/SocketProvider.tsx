"use client";
import { nanoid } from "nanoid";
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@shared/protocol";
import type { PeerConnection } from "@/lib/transfer/peer";

const SocketContext = createContext<any>({});

export const useSocket = () => {
  const socket: {
    socket: Socket<ServerToClientEvents, ClientToServerEvents>;
    userId: any;
    secret: string;
    peerState: PeerConnection | undefined;
    setpeerState: (connection: PeerConnection | undefined) => void;
  } = useContext(SocketContext);
  return socket;
};

export const SocketProvider = ({ children }: { children: React.ReactNode }) => {
  const socket = useMemo(() => {
    return io(String(process.env.NEXT_PUBLIC_SOCKET_SERVER_URL), {
      autoConnect: false,
    });
  }, []);
  useEffect(() => {
    socket.connect();
    return () => {
      socket.disconnect();
    };
  }, [socket]);
  const [peerState, setpeerState] = useState<PeerConnection | undefined>();
  const userId = useMemo(() => {
    return nanoid(10);
  }, []);
  const secret = useMemo(() => {
    return nanoid(10);
  }, []);
  return (
    <SocketContext.Provider
      value={{ socket, userId, secret, peerState, setpeerState }}
    >
      {children}
    </SocketContext.Provider>
  );
};
