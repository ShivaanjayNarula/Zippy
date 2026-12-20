import React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import { Input } from "@/components/ui/input";
import { Link2, Share, Share2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { copyText } from "./copyText";

const QRCodeSVG = dynamic(
  () => import("qrcode.react").then((m) => m.QRCodeSVG),
  { ssr: false },
);

const noopSubscribe = () => () => {};

// Single source for share links: the origin of the page the user is on (empty on the server render).
const buildShareUrl = (origin: string, code: string) =>
  `${origin}/share?code=${encodeURIComponent(code)}`;

const useShareUrl = (code: string) => {
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "");
  return buildShareUrl(origin, code);
};

export const ShareQr = ({ userCode, size, className }: { userCode: string; size: number; className?: string }) => {
  const shareUrl = useShareUrl(userCode);
  return (
    <div
      role="img"
      aria-label="QR code for your share link"
      className={`grid place-items-center ${className ?? ""}`}
      style={{ width: size + 16, height: size + 16 }}
    >
      <QRCodeSVG value={shareUrl} size={size} bgColor="#ffffff" fgColor="#000000" level="M" marginSize={4} />
    </div>
  );
};

const nativeShare = async (url: string) => {
  try {
    await navigator.share({ url });
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "AbortError")) await copyText(url, "link");
  }
};

const ShareLink = ({ userCode }: { userCode: string }) => {
  const shareUrl = useShareUrl(userCode);
  return (
    <>
      <Dialog>
        <DialogTrigger asChild>
          <Button
            aria-label="Share link"
            className="p-3"
            disabled={userCode ? false : true}
          >
            <Share size={18} />
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Share link</DialogTitle>
            <DialogDescription>
              Anyone with this link can make a P2P connection with you
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-center space-x-2">
            <div className="flex flex-col w-full gap-y-2 justify-center items-center">
              <ShareQr userCode={userCode} size={128} className="rounded-md border" />
              <div className="flex w-full justify-center gap-x-1">
                <Input
                  id="link"
                  aria-label="Share link URL"
                  value={shareUrl}
                  readOnly
                />
                <Button
                  type="button"
                  aria-label="Copy link"
                  onClick={() => copyText(shareUrl, "link")}
                  className="px-3"
                >
                  <Link2 className="h-4 w-4" />
                </Button>
                {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
                  <Button
                    type="button"
                    aria-label="Share via…"
                    onClick={() => nativeShare(shareUrl)}
                    className="px-3"
                  >
                    <Share2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ShareLink;
