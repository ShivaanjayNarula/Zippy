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
import { Link2, Share } from "lucide-react";
import dynamic from "next/dynamic";
import { copyText } from "./copyText";
import { useTheme } from "next-themes";

const QRCodeSVG = dynamic(
  () => import("qrcode.react").then((m) => m.QRCodeSVG),
  { ssr: false, loading: () => <div className="h-32 w-32" /> },
);

// Single source for share links. ROADMAP 3.3 (#16) switches this to window.location.origin.
const SHARE_BASE_URL = "https://zippy-iota.vercel.app";

const buildShareUrl = (code: string) =>
  `${SHARE_BASE_URL}/share?code=${encodeURIComponent(code)}`;

const ShareLink = ({ userCode }: { userCode: string }) => {
  const { theme } = useTheme();
  const shareUrl = buildShareUrl(userCode);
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
              <div className="flex justify-center border rounded-md w-fit p-2">
                <QRCodeSVG
                  value={shareUrl}
                  size={128}
                  bgColor={theme === "dark" ? "#000000" : "#ffffff"}
                  fgColor={theme === "dark" ? "#ffffff" : "#000000"}
                  level={"L"}
                  includeMargin={false}
                />
              </div>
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
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ShareLink;
