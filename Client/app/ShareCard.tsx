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
import { createPeer, type PeerConnection, type PeerMessage } from "@/lib/transfer/peer";
import FileUpload from "./FileUpload";
import FileUploadBtn from "./FileUploadButton";
import FileDownload from "./FileDownload";
import ShareLink from "./ShareLink";
import { copyText } from "./copyText";
import { useSearchParams } from "next/navigation";
import { LoadingDots } from "@/components/ui/dots";
import { EyeCatchingButton_v1 } from "@/components/ui/shimmerButton";

const ShareCard = () => {
  const userDetails = useSocket();
  const [partnerId, setpartnerId] = useState("");
  const [isLoading, setisLoading] = useState(false);
  const [isCopied, setisCopied] = useState(false);
  const [currentConnection, setcurrentConnection] = useState(false);
  const peerRef = useRef<PeerConnection | undefined>(undefined);
  const sendingRef = useRef(false);
  const [userId, setuserId] = useState<any>();
  const [signalingData, setsignalingData] = useState<any>();
  const [acceptCaller, setacceptCaller] = useState(false);
  const [terminateCall, setterminateCall] = useState(false);
  const [fileUpload, setfileUpload] = useState<any>();
  const fileInputRef = useRef<any>(null);
  const [downloadFile, setdownloadFile] = useState<any>();
  const [fileUploadProgress, setfileUploadProgress] = useState<number>(0);
  const [fileDownloadProgress, setfileDownloadProgress] = useState<number>(0);
  const [fileNameState, setfileNameState] = useState<any>();
  const [fileSending, setfileSending] = useState(false);
  const [fileReceiving, setfileReceiving] = useState(false);
  const searchParams = useSearchParams();

  const [showContent, setShowContent] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowContent(true);
    }, 1000);

    return () => clearTimeout(timer);
  }, []);

  const workerRef = useRef<Worker | undefined>(undefined);

  async function CopyToClipboard(value: string) {
    if (!(await copyText(value, "token"))) return;
    setisCopied(true);
    setTimeout(() => {
      setisCopied(false);
    }, 3000);
  }

  useEffect(() => {
    workerRef.current = new Worker(new URL("./receiveWorker.ts", import.meta.url));

    const register = () => {
      setuserId(userDetails.userId);
      userDetails.socket.emit("details", {
        socketId: userDetails.socket.id,
        uniqueId: userDetails.userId,
      });
    };
    const onSignaling = (data: any) => {
      setacceptCaller(true);
      setsignalingData(data);
      setpartnerId(data.from);
    };
    const onCallAccepted = (data: any) => {
      const peer = peerRef.current?.peer;
      if (!peer || peer.destroyed) return;
      peer.signal(data.signalData);
      setterminateCall(true);
    };
    userDetails.socket.on("connect", register);
    userDetails.socket.on("signaling", onSignaling);
    userDetails.socket.on("callAccepted", onCallAccepted);
    if (userDetails.socket.connected) register();

    if (searchParams.get("code")) {
      setpartnerId(String(searchParams.get("code")));
    }

    workerRef.current?.addEventListener("message", (event: any) => {
      if (event.data?.progress) {
        setfileDownloadProgress(Number(event.data.progress));
      } else if (event.data?.blob) {
        setdownloadFile(event.data?.blob);
        setfileDownloadProgress(0);
        setfileReceiving(false);
      }
    });

    return () => {
      userDetails.socket.off("connect", register);
      userDetails.socket.off("signaling", onSignaling);
      userDetails.socket.off("callAccepted", onCallAccepted);
      peerRef.current?.peer.destroy();
      workerRef.current?.terminate();
    };
  }, []);

  // Both sides: the data channel is open, so the connection is real (B4).
  const onPeerConnected = (connection: PeerConnection) => {
    setisLoading(false);
    sendingRef.current = false;
    setfileSending(false);
    setcurrentConnection(true);
    userDetails.setpeerState(connection);
    toast.success(`Successful connection with ${partnerId}`);
  };

  const handleFileMessage = (message: PeerMessage) => {
    if (message.chunk) {
      setfileReceiving(true);
      handleReceivingData(message.chunk);
    } else if (message.done) {
      handleReceivingData(message);
      toast.success("File received successfully");
    } else if (message.info) {
      handleReceivingData(message);
    }
  };

  const startPeer = (initiator: boolean): PeerConnection => {
    const connection = createPeer({ initiator });
    const previous = peerRef.current;
    peerRef.current = connection;
    previous?.peer.destroy();
    const { peer } = connection;

    peer.on("signal", (data) => {
      if (initiator) {
        userDetails.socket.emit("send-signal", {
          from: userDetails.userId,
          signalData: data,
          to: partnerId,
        });
      } else {
        userDetails.socket.emit("accept-signal", {
          signalData: data,
          to: partnerId,
        });
        setacceptCaller(false);
        setterminateCall(true);
      }
    });

    connection.subscribe(handleFileMessage);

    peer.on("connect", () => onPeerConnected(connection));

    peer.on("close", () => {
      if (peerRef.current !== connection) return;
      setcurrentConnection(false);
      toast.error(`${partnerId} disconnected`);
      setfileUpload(false);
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
    startPeer(true);
  };

  const acceptUser = () => {
    startPeer(false).peer.signal(signalingData.signalData);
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

  const handleFileChange = (e: any) => {
    setfileUpload(e.target.files);
  };

  function handleReceivingData(data: any) {
    if (data.info) {
      workerRef.current?.postMessage({
        status: "fileInfo",
        fileSize: data.fileSize,
      });
      setfileNameState(data.fileName);
      setdownloadFile(undefined);
    } else if (data.done) {
      workerRef.current?.postMessage("download");
    } else {
      workerRef.current?.postMessage(data);
    }
  }

  const handleWebRTCUpload = () => {
    const connection = peerRef.current;
    if (!connection || !currentConnection || sendingRef.current) return;
    sendingRef.current = true;
    const { peer } = connection;
    const file = fileUpload[0];
    const chunkSize = 16 * 1024;
    let offset = 0;

    const readAndSendChunk = () => {
      if (peer.destroyed) return;
      const chunk = file.slice(offset, offset + chunkSize);

      const reader = new FileReader();

      if (offset == 0) {
        setfileSending(true);
        const fileInfo = {
          info: true,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type,
        };
        connection.send(fileInfo);
      }

      reader.onload = (event) => {
        if (peer.destroyed) return;
        if (event.target?.result) {
          const chunkData: any = event.target.result;
          const uint8ArrayChunk = new Uint8Array(chunkData);

          const progressPayload = {
            chunk: Array.from(uint8ArrayChunk),
            progress: (offset / file.size) * 100,
          };
          connection.send(progressPayload);
          setfileUploadProgress((offset / file.size) * 100);

          offset += chunkSize;

          if (offset < file.size) {
            readAndSendChunk();
          } else {
            connection.send({
              done: true,
              fileName: file.name,
              fileSize: file.size,
              fileType: file.type,
            });
            setfileUploadProgress(100);
            sendingRef.current = false;
            setfileSending(false);
            toast.success("Sended file successfully");
          }
        }
      };

      reader.readAsArrayBuffer(chunk);
    };

    readAndSendChunk();
  };

  return (
    <>
      <Card className="sm:max-w-[450px] max-w-[95%] z-10">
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
                    Upload a file
                  </Label>
                </div>
                <div>
                  <FileUploadBtn
                    inputRef={fileInputRef}
                    uploadBtn={handleFileUploadBtn}
                    handleFileChange={handleFileChange}
                  />
                </div>

                {fileUpload ? (
                  <FileUpload
                    fileName={fileUpload[0]?.name}
                    fileProgress={fileUploadProgress}
                    handleClick={handleWebRTCUpload}
                    disabled={!currentConnection || fileSending}
                    showProgress={fileSending}
                  />
                ) : null}
              </div>

              {/* download file */}
              {fileReceiving || downloadFile ? (
                <>
                  <FileDownload
                    fileName={fileNameState}
                    fileReceivingStatus={fileReceiving}
                    fileProgress={fileDownloadProgress}
                    fileRawData={downloadFile}
                  />
                </>
              ) : null}
            </div>
          </form>
        </CardContent>
        {acceptCaller ? (
          <CardFooter className="flex justify-center">
            <div>
              <EyeCatchingButton_v1 onClick={acceptUser}>
                Click here to connect to {signalingData.from}
              </EyeCatchingButton_v1>
            </div>
          </CardFooter>
        ) : null}
      </Card>
    </>
  );
};

export default ShareCard;
