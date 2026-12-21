"use client";

import React, { useEffect, useRef, useState } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Check, CopyIcon } from "lucide-react";
import { useSocket } from "./SocketProvider";
import toast from "react-hot-toast";
import { nanoid } from "nanoid";
import { createPeer, type PeerConnection } from "@/lib/transfer/peer";
import {
  ACK_BYTES,
  MAX_DATA_BYTES,
  MAX_UNACKED_BYTES,
  PROTOCOL_VERSION,
  type Frame,
} from "@/lib/transfer/protocol";
import { createHasher, type Hasher } from "@/lib/transfer/hasher";
import { cleanPath, openSink, pickDirectory, SinkError, type Sink } from "@/lib/transfer/sink";
import { batchOfferAction, runQueue, type FileStatus, type IncomingBatch, type SendOutcome } from "@/lib/transfer/batch";
import { downloadProgress, uploadProgress } from "@/lib/transfer/progress";
import { filesFromDrop, pickedFromList, type PickedFile } from "@/lib/transfer/folder";
import type { TransferAction, TransferControlsProps } from "./TransferProgress";
import FileUpload from "./FileUpload";
import FileUploadBtn from "./FileUploadButton";
import FileDownload, { type IncomingPhase } from "./FileDownload";
import BatchDownload, { type BatchView } from "./BatchDownload";
import ShareLink, { ShareQr } from "./ShareLink";
import { copyText } from "./copyText";
import { useSearchParams } from "next/navigation";
import { useKeepAlive } from "@/lib/useKeepAlive";
import { LoadingDots } from "@/components/ui/dots";
import { EyeCatchingButton_v1 } from "@/components/ui/shimmerButton";
import type Peer from "simple-peer";
import type { DeclinedPayload, ErrorCode, ErrorPayload, IncomingSignalPayload, IceServer } from "@shared/protocol";

type PendingOffer = {
  from: string;
  offer: Peer.SignalData;
  queue: Peer.SignalData[];
  claimed: boolean;
  at: number;
  connection?: PeerConnection;
};

const ERROR_TOASTS: Record<ErrorCode, string> = {
  PEER_NOT_FOUND: "No one is online with that token",
  INVALID_PAYLOAD: "Something went wrong. Please try again.",
  TOKEN_TAKEN: "This token is in use in another tab. Reload the page.",
  RATE_LIMITED: "Too many requests. Please wait a moment and try again.",
};
const CONNECTION_LIMITED = "Too many connections from your network. Please try again later.";
const CALL_TIMEOUT_MS = 30_000;
type Pauser = TransferControlsProps["pausedBy"];
type Side = "up" | "down";

const ShareCard = () => {
  const userDetails = useSocket();
  const [partnerId, setpartnerId] = useState("");
  const [isLoading, setisLoading] = useState(false);
  const [isCopied, setisCopied] = useState(false);
  const [currentConnection, setcurrentConnection] = useState(false);
  const peerRef = useRef<PeerConnection | undefined>(undefined);
  const sendingRef = useRef(false);
  // Callee: the offering caller's offer; candidates queue until Accept, then go to its connection.
  const pendingSignals = useRef<PendingOffer | null>(null);
  const unmounted = useRef(false);
  const callTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Caller: the token being called; only its signals reach the caller peer.
  const calledId = useRef("");
  const [userId, setuserId] = useState<any>();
  const [signalingData, setsignalingData] = useState<any>();
  const [acceptCaller, setacceptCaller] = useState(false);
  const [terminateCall, setterminateCall] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<FileStatus[]>([]);
  const fileInputRef = useRef<any>(null);
  const folderInputRef = useRef<any>(null);
  const [fileSending, setfileSending] = useState(false);
  const [awaitingAccept, setawaitingAccept] = useState(false);
  const [sentVerified, setsentVerified] = useState(false);
  const [incomingView, setincomingView] = useState<{
    name: string;
    size: number;
    phase: IncomingPhase;
  } | null>(null);
  const [batchView, setbatchView] = useState<BatchView | null>(null);
  const batchRef = useRef<IncomingBatch | null>(null);
  const [uploadPaused, setuploadPaused] = useState<Pauser>(null);
  const [downloadPaused, setdownloadPaused] = useState<Pauser>(null);
  const searchParams = useSearchParams();
  useKeepAlive(
    fileSending ||
      incomingView?.phase === "opening" ||
      incomingView?.phase === "receiving" ||
      batchView?.phase === "opening" ||
      batchView?.phase === "receiving",
  );

  const [showContent, setShowContent] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowContent(true);
    }, 1000);

    return () => clearTimeout(timer);
  }, []);

  const offerRef = useRef<{ fileId: string; name: string; size: number; mime: string; relativePath?: string } | null>(null);
  const incomingRef = useRef<{
    fileId: string;
    size: number;
    received: number;
    written: number;
    lastAck: number;
    sink: Sink;
    hasher: Hasher;
    queue: Promise<void>;
    aborted: boolean;
  } | null>(null);
  const outgoingRef = useRef<{
    fileId: string;
    state: "offered" | "sending" | "rejected";
    acked: number;
    paused: boolean;
    cancelled: boolean;
    verified?: boolean;
    wake?: () => void;
  } | null>(null);

  const abortIncoming = () => {
    const incoming = incomingRef.current;
    incomingRef.current = null;
    offerRef.current = null;
    setincomingView(null);
    setPause("down", null);
    if (!incoming) return;
    incoming.aborted = true;
    incoming.hasher.terminate();
    void incoming.sink.abort();
  };

  const clearBatch = () => {
    batchRef.current = null;
    setbatchView(null);
  };

  const setPause = (side: Side, by: Pauser) => {
    if (side === "up") {
      setuploadPaused(by);
      uploadProgress.setPaused(by !== null);
      const outgoing = outgoingRef.current;
      if (outgoing) {
        outgoing.paused = by !== null;
        outgoing.wake?.();
      }
    } else {
      setdownloadPaused(by);
      downloadProgress.setPaused(by !== null);
    }
  };

  const downFileId = () => incomingRef.current?.fileId ?? offerRef.current?.fileId;

  const sideOf = (fileId: string): Side | null =>
    outgoingRef.current?.fileId === fileId ? "up" : downFileId() === fileId ? "down" : null;

  const cancelTransfer = (side: Side, byMe: boolean) => {
    const connection = peerRef.current;
    const outgoing = outgoingRef.current;
    const fileId = side === "up" ? outgoing?.fileId : downFileId();
    if (!connection || !fileId) return;
    if (byMe && !connection.peer.destroyed) connection.send({ type: "cancel", fileId });
    if (side === "up") {
      if (outgoing) outgoing.cancelled = true;
    } else {
      abortIncoming();
      clearBatch();
      downloadProgress.reset();
    }
    setPause(side, null);
    toast(byMe ? "You cancelled the transfer" : `${partnerId} cancelled the transfer`);
  };

  const pauseTransfer = (side: Side, paused: boolean) => {
    const connection = peerRef.current;
    const fileId = side === "up" ? outgoingRef.current?.fileId : incomingRef.current?.fileId;
    if (!connection || !fileId || connection.peer.destroyed) return;
    connection.send({ type: paused ? "pause" : "resume", fileId });
    setPause(side, paused ? "me" : null);
  };

  const act = (side: Side, action: TransferAction) => {
    if (action === "cancel") cancelTransfer(side, true);
    else pauseTransfer(side, action === "pause");
  };

  const noteFileEnd = (ok: boolean) => {
    const batch = batchRef.current;
    if (!batch) return;
    if (ok) batch.done++;
    else batch.failed++;
    const finished = batch.done + batch.failed >= batch.count;
    setbatchView((v) => v && { ...v, done: batch.done, failed: batch.failed, phase: finished ? "done" : v.phase });
  };

  // Caller gives up (error or timeout): drop the half-open peer without the "disconnected" toast.
  const giveUpCall = () => {
    clearTimeout(callTimer.current);
    calledId.current = "";
    const connection = peerRef.current;
    peerRef.current = undefined;
    connection?.peer.destroy();
    setisLoading(false);
  };

  async function CopyToClipboard(value: string) {
    if (!(await copyText(value, "token"))) return;
    setisCopied(true);
    setTimeout(() => {
      setisCopied(false);
    }, 3000);
  }

  useEffect(() => {
    unmounted.current = false;
    const register = () => {
      setuserId(userDetails.userId);
      userDetails.socket.emit("details", {
        uniqueId: userDetails.userId,
        secret: userDetails.secret,
      });
    };
    const onSignal = (data: IncomingSignalPayload) => {
      const signal = data.data as Peer.SignalData;
      if (signal.type === "offer") {
        const pending = pendingSignals.current;
        const live = peerRef.current && !peerRef.current.peer.destroyed;
        if (live || calledId.current || (pending && (pending.claimed || Date.now() - pending.at <= CALL_TIMEOUT_MS) && (pending.from !== data.from || pending.claimed))) {
          userDetails.socket.emit("decline", { to: data.from, reason: "busy" });
          return;
        }
        pendingSignals.current = { from: data.from, offer: signal, queue: [], claimed: false, at: Date.now() };
        setacceptCaller(true);
        setsignalingData(data);
        setpartnerId(data.from);
      } else if (pendingSignals.current?.from === data.from) {
        const { connection, queue } = pendingSignals.current;
        if (!connection) queue.push(signal);
        else if (!connection.peer.destroyed) connection.peer.signal(signal);
      } else if (calledId.current === data.from) {
        const peer = peerRef.current?.peer;
        if (!peer || peer.destroyed) return;
        peer.signal(signal);
        clearTimeout(callTimer.current);
        setterminateCall(true);
      }
    };
    const onDeclined = (data: DeclinedPayload) => {
      if (calledId.current !== data.from) return;
      toast.error(data.reason === "busy" ? `${data.from} is busy` : `${data.from} declined`);
      giveUpCall();
    };
    const onError = (err: ErrorPayload) => {
      const message = err.code === "RATE_LIMITED" && err.event === "connection" ? CONNECTION_LIMITED : ERROR_TOASTS[err.code];
      if (!message) return;
      toast.error(message, { id: err.code });
      if ((err.code === "PEER_NOT_FOUND" || err.code === "RATE_LIMITED") && err.event === "signal" && calledId.current) {
        giveUpCall();
      }
    };
    userDetails.socket.on("connect", register);
    userDetails.socket.on("signal", onSignal);
    userDetails.socket.on("declined", onDeclined);
    userDetails.socket.on("error", onError);
    if (userDetails.socket.connected) register();

    if (searchParams.get("code")) {
      setpartnerId(String(searchParams.get("code")));
    }

    return () => {
      userDetails.socket.off("connect", register);
      userDetails.socket.off("signal", onSignal);
      userDetails.socket.off("declined", onDeclined);
      userDetails.socket.off("error", onError);
      clearTimeout(callTimer.current);
      unmounted.current = true;
      peerRef.current?.peer.destroy();
      abortIncoming();
    };
  }, []);

  // Both sides: the data channel is open, so the connection is real (B4).
  const onPeerConnected = (connection: PeerConnection) => {
    clearTimeout(callTimer.current);
    calledId.current = "";
    setisLoading(false);
    sendingRef.current = false;
    setfileSending(false);
    setcurrentConnection(true);
    userDetails.setpeerState(connection);
    connection.send({ type: "hello", features: [] });
    toast.success(`Successful connection with ${partnerId}`);
  };

  const shownName = ({ name, relativePath }: { name: string; relativePath?: string }) => {
    const folder = cleanPath(relativePath).join("/");
    return folder ? `${folder}/${name}` : name;
  };

  const handleFrame = (connection: PeerConnection, frame: Frame) => {
    if (frame.kind === "data") {
      receiveData(connection, frame.bytes);
      return;
    }
    const { message } = frame;
    if (message.type === "hello") {
      if (message.v !== PROTOCOL_VERSION) {
        toast.error("The other side runs a different version of Zippy. Please reload the page.");
        connection.peer.destroy();
      }
    } else if (message.type === "file-offer") {
      const action = batchOfferAction(batchRef.current, message.batchId, message.size);
      if (action === "reject") {
        connection.send({ type: "file-reject", fileId: message.fileId });
        return;
      }
      const autoAccept = action === "accept";
      abortIncoming();
      offerRef.current = {
        fileId: message.fileId,
        name: message.name,
        size: message.size,
        mime: message.mime,
        relativePath: message.relativePath,
      };
      downloadProgress.reset();
      if (autoAccept) {
        const batch = batchRef.current;
        if (batch) {
          batch.offers++;
          batch.offered += message.size;
        }
        void acceptOffer();
        return;
      }
      if (message.batchId !== undefined && message.batchCount !== undefined && message.batchBytes !== undefined) {
        batchRef.current = {
          batchId: message.batchId,
          count: message.batchCount,
          bytes: message.batchBytes,
          accepted: false,
          dir: null,
          done: 0,
          failed: 0,
          offers: 1,
          offered: message.size,
        };
        setbatchView({ count: message.batchCount, bytes: message.batchBytes, phase: "offered", name: shownName(message), done: 0, failed: 0 });
      } else {
        clearBatch();
      }
      setincomingView({ name: message.name, size: message.size, phase: "offered" });
    } else if (message.type === "pause" || message.type === "resume") {
      const side = sideOf(message.fileId);
      if (side) setPause(side, message.type === "pause" ? "partner" : null);
    } else if (message.type === "cancel") {
      const side = sideOf(message.fileId);
      if (side) cancelTransfer(side, false);
    } else if (message.type === "file-end") {
      finishIncoming(connection, message.fileId, message.sha256);
    } else if (message.type === "file-verified") {
      const outgoing = outgoingRef.current;
      if (!outgoing || outgoing.fileId !== message.fileId) return;
      outgoing.verified = message.ok;
      outgoing.wake?.();
    } else if (message.type === "file-accept" || message.type === "file-reject" || message.type === "ack") {
      const outgoing = outgoingRef.current;
      if (!outgoing || outgoing.fileId !== message.fileId) return;
      if (message.type === "file-accept") {
        if (outgoing.state === "offered") outgoing.state = "sending";
      } else if (message.type === "file-reject") {
        outgoing.state = "rejected";
      } else {
        outgoing.acked = Math.max(outgoing.acked, message.bytes);
      }
      outgoing.wake?.();
    }
  };

  const failIncoming = (connection: PeerConnection, fileId: string, message: string) => {
    abortIncoming();
    noteFileEnd(false);
    toast.error(message);
    if (!connection.peer.destroyed) connection.send({ type: "file-reject", fileId });
  };

  const acceptOffer = async () => {
    const offer = offerRef.current;
    const connection = peerRef.current;
    if (!offer || !connection) return;
    const batch = batchRef.current?.accepted ? batchRef.current : null;
    setincomingView({ name: offer.name, size: offer.size, phase: "opening" });
    setbatchView((v) => v && { ...v, name: shownName(offer) });
    let sink: Sink;
    try {
      sink = await openSink(offer, batch ? { dir: batch.dir } : undefined);
    } catch (err) {
      if (offerRef.current !== offer) return;
      offerRef.current = null;
      setincomingView(null);
      if (batch) {
        if (batch.done + batch.failed > 0) noteFileEnd(false);
        else clearBatch();
      }
      if (err instanceof SinkError && err.reason === "too-large") {
        toast.error("This browser can't save files this large");
      }
      if (!connection.peer.destroyed) connection.send({ type: "file-reject", fileId: offer.fileId });
      return;
    }
    if (offerRef.current !== offer || connection.peer.destroyed) {
      void sink.abort();
      return;
    }
    offerRef.current = null;
    incomingRef.current = {
      fileId: offer.fileId,
      size: offer.size,
      received: 0,
      written: 0,
      lastAck: 0,
      sink,
      hasher: createHasher(),
      queue: Promise.resolve(),
      aborted: false,
    };
    downloadProgress.reset();
    setincomingView({ name: offer.name, size: offer.size, phase: "receiving" });
    setbatchView((v) => v && { ...v, phase: "receiving" });
    connection.send({ type: "file-accept", fileId: offer.fileId, offset: 0 });
  };

  const declineOffer = () => {
    const offer = offerRef.current;
    const connection = peerRef.current;
    if (!offer) return;
    abortIncoming();
    clearBatch();
    if (connection && !connection.peer.destroyed) {
      connection.send({ type: "file-reject", fileId: offer.fileId });
    }
  };

  // The directory picker needs the click's user activation, so it is the first await.
  const acceptBatch = async () => {
    const batch = batchRef.current;
    if (!batch || batch.accepted || !offerRef.current) return;
    setbatchView((v) => v && { ...v, phase: "opening" });
    try {
      batch.dir = await pickDirectory();
    } catch {
      declineOffer();
      return;
    }
    if (batchRef.current !== batch || !offerRef.current) return;
    batch.accepted = true;
    await acceptOffer();
  };

  const receiveData = (connection: PeerConnection, bytes: Uint8Array) => {
    const incoming = incomingRef.current;
    if (bytes.length === 0 || !incoming || incoming.received + bytes.length > incoming.size) return;
    incoming.received += bytes.length;
    incoming.hasher.update(bytes);
    const length = bytes.length;
    incoming.queue = incoming.queue.then(async () => {
      if (incoming.aborted) return;
      try {
        await incoming.sink.write(bytes);
      } catch {
        if (!incoming.aborted && incomingRef.current === incoming) {
          failIncoming(connection, incoming.fileId, "Could not save the file");
        }
        return;
      }
      if (incoming.aborted) return;
      incoming.written += length;
      downloadProgress.set(incoming.written, incoming.size);
      if (incoming.written < incoming.size && incoming.written - incoming.lastAck >= ACK_BYTES && !connection.peer.destroyed) {
        incoming.lastAck = incoming.written;
        connection.send({ type: "ack", fileId: incoming.fileId, bytes: incoming.written });
      }
    });
  };

  const finishIncoming = (connection: PeerConnection, fileId: string, sha256: string) => {
    const incoming = incomingRef.current;
    if (!incoming || incoming.fileId !== fileId) return;
    if (incoming.received !== incoming.size) {
      failIncoming(connection, fileId, "File transfer was incomplete");
      return;
    }
    incoming.queue = incoming.queue.then(async () => {
      if (incoming.aborted) return;
      let digest: string;
      try {
        digest = await incoming.hasher.digest();
      } catch {
        if (!incoming.aborted) failIncoming(connection, fileId, "Could not verify the file");
        return;
      }
      if (incoming.aborted) return;
      if (digest !== sha256) {
        abortIncoming();
        noteFileEnd(false);
        toast.error("The file arrived damaged and was deleted");
        if (!connection.peer.destroyed) connection.send({ type: "file-verified", fileId, ok: false });
        return;
      }
      try {
        await incoming.sink.close();
      } catch {
        if (!incoming.aborted) failIncoming(connection, fileId, "Could not save the file");
        return;
      }
      if (incoming.aborted) return;
      incomingRef.current = null;
      noteFileEnd(true);
      downloadProgress.set(incoming.size, incoming.size);
      setincomingView((view) => (view ? { ...view, phase: "done" } : view));
      if (!connection.peer.destroyed) {
        connection.send({ type: "ack", fileId, bytes: incoming.size });
        connection.send({ type: "file-verified", fileId, ok: true });
      }
      incoming.hasher.terminate();
      setPause("down", null);
      toast.success("File received successfully");
    });
  };

  const startPeer = async (initiator: boolean, pending?: PendingOffer): Promise<PeerConnection | undefined> => {
    const iceServers = await userDetails.socket
      .timeout(5000)
      .emitWithAck("ice-servers")
      .then((response) => response.iceServers as IceServer[] | undefined)
      .catch(() => undefined);
    if (unmounted.current || (pending && pendingSignals.current !== pending)) return undefined;
    if (initiator && calledId.current !== partnerId) return undefined;
    const connection = createPeer({ initiator, iceServers });
    const previous = peerRef.current;
    peerRef.current = connection;
    if (previous) {
      abortIncoming();
      clearBatch();
      outgoingRef.current?.wake?.();
      previous.peer.destroy();
    }
    const { peer } = connection;

    peer.on("signal", (data) => {
      userDetails.socket.emit("signal", { to: partnerId, data });
      if (!initiator) {
        setacceptCaller(false);
        setterminateCall(true);
      }
    });

    connection.subscribe((frame) => handleFrame(connection, frame));

    peer.on("connect", () => onPeerConnected(connection));

    peer.on("close", () => {
      if (peerRef.current !== connection) return;
      if (pendingSignals.current?.connection === connection) pendingSignals.current = null;
      abortIncoming();
      clearBatch();
      downloadProgress.reset();
      setawaitingAccept(false);
      sendingRef.current = false;
      setfileSending(false);
      setsentVerified(false);
      outgoingRef.current?.wake?.();
      setcurrentConnection(false);
      toast.error(`${partnerId} disconnected`);
      setFiles([]);
      setFolders([]);
      setStatuses([]);
      setterminateCall(false);
      setpartnerId("");
      userDetails.setpeerState(undefined);
    });

    peer.on("error", (err) => {
      console.log(err);
    });

    return connection;
  };

  const callUser = () => {
    calledId.current = partnerId;
    clearTimeout(callTimer.current);
    callTimer.current = setTimeout(() => {
      toast.error(`${partnerId} didn't answer`);
      giveUpCall();
    }, CALL_TIMEOUT_MS);
    void startPeer(true);
  };

  const acceptUser = async () => {
    const pending = pendingSignals.current;
    if (!pending || pending.claimed) return;
    pending.claimed = true;
    setacceptCaller(false);
    const connection = await startPeer(false, pending);
    if (!connection) return;
    pending.connection = connection;
    connection.peer.signal(pending.offer);
    pending.queue.forEach((signal) => connection.peer.signal(signal));
  };

  const declineUser = () => {
    const pending = pendingSignals.current;
    if (!pending || pending.claimed) return;
    userDetails.socket.emit("decline", { to: pending.from, reason: "declined" });
    pendingSignals.current = null;
    setacceptCaller(false);
    setpartnerId("");
  };

  const handleConnectionMaking = () => {
    setisLoading(true);
    if (partnerId === userDetails.userId) {
      setisLoading(false);
      toast.error("That's your own token");
    } else if (partnerId && partnerId.length == 10) {
      callUser();
    } else {
      setisLoading(false);
      toast.error("Invalid token entered.");
    }
  };

  const handleFileUploadBtn = () => {
    fileInputRef.current.click();
  };

  const selectFiles = (picked: PickedFile[]) => {
    if (sendingRef.current || picked.length === 0) return;
    setFiles(picked.map((p) => p.file));
    setFolders(picked.map((p) => p.relativePath));
    setStatuses([]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) selectFiles(pickedFromList(e.target.files));
  };

  const isFileDrag = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  const handleDrop = (e: React.DragEvent) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    if (currentConnection) void filesFromDrop(e.dataTransfer.items).then(selectFiles).catch(() => toast.error("Could not read the dropped folder"));
  };

  type BatchOffer = { batchId: string; batchCount: number; batchBytes: number };

  const sendFile = async (connection: PeerConnection, file: File, relativePath: string, batch?: BatchOffer): Promise<SendOutcome> => {
    const { peer } = connection;
    const fileId = nanoid();
    let offset = 0;

    const outgoing: NonNullable<typeof outgoingRef.current> = { fileId, state: "offered", acked: 0, paused: false, cancelled: false };
    outgoingRef.current = outgoing;

    const waitFor = (ready: () => boolean) =>
      new Promise<void>((resolve) => {
        const check = () => {
          if (ready() || peer.destroyed) {
            outgoing.wake = undefined;
            resolve();
          } else {
            outgoing.wake = check;
          }
        };
        check();
      });

    const isRejected = () => outgoing.state === "rejected";

    setawaitingAccept(true);
    uploadProgress.reset();
    connection.send({
      type: "file-offer",
      fileId,
      name: file.name,
      size: file.size,
      mime: file.type,
      ...(batch && relativePath ? { relativePath } : {}),
      ...batch,
    });

    let hasher: Hasher | undefined;
    try {
      hasher = createHasher();
      await waitFor(() => outgoing.state !== "offered" || outgoing.cancelled);
      if (peer.destroyed || outgoing.cancelled) return "aborted";
      setawaitingAccept(false);
      if (isRejected()) {
        toast.error(`${partnerId} declined the file`);
        return "declined";
      }
      while (offset < file.size) {
        await waitFor(() => (!outgoing.paused && offset - outgoing.acked <= MAX_UNACKED_BYTES) || isRejected() || outgoing.cancelled);
        if (peer.destroyed || outgoing.cancelled) return "aborted";
        if (isRejected()) break;
        const bytes = new Uint8Array(await file.slice(offset, offset + MAX_DATA_BYTES).arrayBuffer());
        if (peer.destroyed) return "aborted";
        hasher.update(bytes);
        await connection.sendData(bytes);
        if (peer.destroyed) return "aborted";
        offset += bytes.length;
        uploadProgress.set(offset, file.size);
      }
      if (!isRejected()) {
        connection.send({ type: "file-end", fileId, sha256: await hasher.digest() });
        await waitFor(() => outgoing.verified !== undefined || isRejected() || outgoing.cancelled);
        if (peer.destroyed || outgoing.cancelled) return "aborted";
      }
      if (isRejected()) {
        toast.error(`${partnerId} stopped the transfer`);
      } else if (outgoing.verified) {
        uploadProgress.set(file.size, file.size);
        if (!batch) {
          setsentVerified(true);
          toast.success("Sended file successfully");
        }
        return "verified";
      } else {
        toast.error(`${partnerId} received a damaged file`);
      }
      return "failed";
    } catch (err) {
      console.log(err);
      toast.error("Could not read the file");
      return "failed";
    } finally {
      hasher?.terminate();
      if (outgoingRef.current === outgoing) {
        setPause("up", null);
        outgoingRef.current = null;
      }
    }
  };

  const handleWebRTCUpload = async () => {
    const connection = peerRef.current;
    if (!connection || !currentConnection || sendingRef.current || files.length === 0) return;
    sendingRef.current = true;
    const queue = files;
    const queueFolders = folders;
    const batch = queue.length > 1 ? { batchId: nanoid(), batchCount: queue.length, batchBytes: queue.reduce((sum, f) => sum + f.size, 0) } : undefined;
    setsentVerified(false);
    setfileSending(true);
    setStatuses(queue.map(() => "queued"));
    const results = await runQueue(
      queue.length,
      (i) => sendFile(connection, queue[i], queueFolders[i] ?? "", batch),
      (i, status) => setStatuses((prev) => prev.map((p, j) => (j === i ? status : p))),
    );
    if (peerRef.current !== connection) return;
    sendingRef.current = false;
    setawaitingAccept(false);
    setfileSending(false);
    if (batch && results.every((r) => r === "verified")) toast.success(`Sent ${queue.length} files successfully`);
  };

  return (
    <>
      <Card
        className="sm:max-w-[450px] max-w-[95%] z-10"
        onDragOver={(e) => {
          if (isFileDrag(e)) e.preventDefault();
        }}
        onDrop={handleDrop}
      >
        <CardHeader>
          <CardTitle>Zippy</CardTitle>
          <CardDescription>
            Connect to the same network for P2P to work.
          </CardDescription>
        </CardHeader>
        {}
        <CardContent className="mt-1">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!terminateCall) handleConnectionMaking();
            }}
          >
            <div className="grid w-full items-center gap-4">
              <div className="flex flex-col gap-y-1">
                <Label id="my-token-label">My Token</Label>
                <div className="flex flex-row justify-left items-center space-x-2">
                  <div aria-labelledby="my-token-label" className="flex border rounded-md px-3 py-2 text-sm h-10 w-full bg-muted">
                    {showContent && userId ? userId : <LoadingDots />}
                  </div>
                  <Button
                    type="button"
                    aria-label="Copy token"
                    className="p-4"
                    onClick={() => CopyToClipboard(userDetails?.userId)}
                    disabled={userId ? false : true}
                  >
                    {isCopied ? (
                      <Check size={15} color="green" />
                    ) : (
                      <CopyIcon size={15} />
                    )}
                  </Button>
                  <ShareLink userCode={userId} />
                </div>
                {userId && <ShareQr userCode={userId} size={176} className="hidden md:grid self-center rounded-md border mt-2" />}
              </div>

              <div className="flex flex-col gap-y-1">
                <Label htmlFor="peer-token">Peer's Token</Label>
                <div className="flex flex-row justify-left items-center space-x-2">
                  <Input
                    id="peer-token"
                    placeholder="Input Peer's Token"
                    onChange={(e) => setpartnerId(e.target.value)}
                    disabled={terminateCall}
                    value={partnerId}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="flex items-center justify-center p-4 w-[160px]"
                    onClick={handleConnectionMaking}
                    disabled={terminateCall}
                    aria-label="Connect"
                  >
                    {isLoading ? (
                      <LoadingDots />
                    ) : (
                      <p>Connect</p>
                    )}
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-y-1">
                <Label id="connection-status-label">Connection Status</Label>
                <div className="flex flex-row justify-left items-center space-x-2">
                  <div role="status" aria-labelledby="connection-status-label" className=" border rounded-lg  px-3 py-2 text-sm h-10 w-full ease-in-out duration-500 transition-all select-none">
                    {currentConnection
                      ? `Connected to ${partnerId}`
                      : terminateCall
                        ? `Connecting to ${partnerId}…`
                        : "No connection"}
                  </div>
                  <>
                    {terminateCall ? (
                      <Button
                        variant="destructive"
                        type="button"
                        // className="p-4 w-[160px] text-red-600 border-red-400 hover:bg-red-300 animate-in slide-in-from-right-[30px]"
                        onClick={() => {
                          peerRef.current?.peer.destroy();
                        }}
                      >
                        Terminate
                      </Button>
                    ) : null}
                  </>
                </div>
              </div>

              {/* file upload */}
              <div className="flex flex-col border rounded-lg  px-3 py-2 text-sm w-full ease-in-out duration-500 transition-all gap-y-2">
                <div>
                  <Label className=" font-semibold text-[16px]">
                    Upload files
                  </Label>
                  <p className="text-xs text-muted-foreground">Select files or a folder, or drop them here once connected.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <FileUploadBtn
                    inputRef={fileInputRef}
                    folderInputRef={folderInputRef}
                    folderBtn={() => folderInputRef.current.click()}
                    uploadBtn={handleFileUploadBtn}
                    handleFileChange={handleFileChange}
                    disabled={fileSending}
                  />
                </div>

                {files.length > 0 ? (
                  <FileUpload
                    fileName={files.length > 1 ? `${files.length} files` : files[0].name}
                    items={files.length > 1 ? files.map((f, i) => ({ name: folders[i] ? `${folders[i]}/${f.name}` : f.name, status: statuses[i] ?? "queued" })) : undefined}
                    handleClick={() => void handleWebRTCUpload()}
                    disabled={!currentConnection || fileSending}
                    showProgress={fileSending && !awaitingAccept}
                    controls={{ pausedBy: uploadPaused, partner: partnerId, onAct: (a) => act("up", a) }}
                    status={awaitingAccept ? `Waiting for ${partnerId} to accept…` : sentVerified ? "Sent · verified ✓" : undefined}
                  />
                ) : null}
              </div>

              {/* download file */}
              {batchView ? (
                <BatchDownload view={batchView} onAccept={() => void acceptBatch()} onDecline={declineOffer} controls={{ pausedBy: downloadPaused, partner: partnerId, onAct: (a) => act("down", a) }} />
              ) : incomingView ? (
                <>
                  <FileDownload
                    fileName={incomingView.name}
                    fileSize={incomingView.size}
                    phase={incomingView.phase}
                    onAccept={() => void acceptOffer()}
                    onDecline={declineOffer}
                    controls={{ pausedBy: downloadPaused, partner: partnerId, onAct: (a) => act("down", a) }}
                  />
                </>
              ) : null}
            </div>
          </form>
        </CardContent>
        {acceptCaller ? (
          <CardFooter className="flex justify-center">
            <div className="flex flex-col items-center gap-2">
              <EyeCatchingButton_v1 onClick={acceptUser}>
                Click here to connect to {signalingData.from}
              </EyeCatchingButton_v1>
              <Button variant="outline" aria-label="Decline connection" onClick={declineUser}>
                Decline
              </Button>
            </div>
          </CardFooter>
        ) : null}
      </Card>
    </>
  );
};

export default ShareCard;
