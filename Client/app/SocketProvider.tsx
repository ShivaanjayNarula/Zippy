"use client";
import { nanoid } from "nanoid";
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import toast from "react-hot-toast";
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

const WAKING_TOAST_ID = "waking-server";
const WAKING_DELAY_MS = 2000;

export const SocketProvider = ({ children }: { children: React.ReactNode }) => {
  const socket = useMemo(() => {
    return io(String(process.env.NEXT_PUBLIC_SOCKET_SERVER_URL), {
      autoConnect: false,
    });
  }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => toast.loading("Waking up the server…", {
            id: WAKING_TOAST_ID,
            position: "bottom-center",
          }),
        WAKING_DELAY_MS,
      );
    };
    const onConnect = () => {
      clearTimeout(timer);
      toast.dismiss(WAKING_TOAST_ID);
    };
    socket.on("connect", onConnect);
    const onDisconnect = () => {
      if (socket.active) arm();
    };
    socket.on("disconnect", onDisconnect);
    arm();
    socket.connect();
    return () => {
      clearTimeout(timer);
      toast.dismiss(WAKING_TOAST_ID);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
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
