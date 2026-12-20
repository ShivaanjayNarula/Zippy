"use client";
import React from "react";
import ShareCard from "./ShareCard";
import Chat from "./Chat";
import dynamic from "next/dynamic";
import { useLowMotion } from "@/lib/useLowMotion";

const ShootingStars = dynamic(
  () => import("@/components/ui/shootingStars").then((m) => m.ShootingStars),
  { ssr: false },
);
const StarsBackground = dynamic(
  () => import("@/components/ui/starsBg").then((m) => m.StarsBackground),
  { ssr: false },
);

const Share = () => {
  const lowMotion = useLowMotion();
  return (
    <>
      <div className="flex flex-wrap mt-[100px] gap-x-2 justify-center gap-y-3">
        <ShareCard />
        <Chat/>
        {!lowMotion && <ShootingStars />}
        {!lowMotion && <StarsBackground />}
      </div>
    </>
  );
};

export default Share;
