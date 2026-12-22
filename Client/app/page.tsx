"use client";
import React, { useEffect } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useLowMotion } from "@/lib/useLowMotion";
import { GithubIcon } from "lucide-react";
import { SiteFooter } from "./Footer";
import { EyeCatchingButton_v1 } from "@/components/ui/shimmerButton";

const TypewriterEffectSmooth = dynamic(
  () =>
    import("@/components/ui/typewriter-effect").then(
      (m) => m.TypewriterEffectSmooth,
    ),
  { ssr: false, loading: () => <StaticHeadline /> },
);
const SparklesCore = dynamic(
  () => import("@/components/ui/sparkles").then((m) => m.SparklesCore),
  { ssr: false },
);
const BackgroundBeams = dynamic(
  () => import("@/components/ui/bgBeams").then((m) => m.BackgroundBeams),
  { ssr: false },
);

const words = [
  {
    text: "Share",
  },
  {
    text: "files",
  },
  {
    text: "blazingly",
  },
  {
    text: "fast",
  },
  {
    text: "using",
  },
  {
    text: "Zippy.",
    className: "underline text-blue-500 dark:text-blue-500",
  },
];

// Same size classes as the typewriter, so swapping it in causes no layout shift.
function StaticHeadline() {
  return (
    <div className="flex flex-wrap justify-center gap-x-2 my-6 text-lg sm:text-xl md:text-2xl lg:text-3xl xl:text-5xl font-bold">
      {words.map((w) => (
        <span
          key={w.text}
          className={w.className ?? "dark:text-white text-black"}
        >
          {w.text}
        </span>
      ))}
    </div>
  );
}

const Home = () => {
  const lowMotion = useLowMotion();
  useEffect(() => {
    // Wake the Render free-tier server while the visitor reads the page.
    const url = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL;
    if (url) fetch(url, { mode: "no-cors" }).catch(() => {});
  }, []);

  return (
    <div className="flex flex-col items-center justify-center overflow-hidden h-[40rem]">
      {!lowMotion && <BackgroundBeams className="hidden md:block" />}
      {!lowMotion && (
        <SparklesCore
          id="tsparticlesfullpage"
          background="transparent"
          minSize={0.6}
          maxSize={1.4}
          particleDensity={100}
          className="absolute inset-0 z-0 block md:hidden"
          particleColor={"#FFFFFF"}
        />
      )}
      {lowMotion ? (
        <StaticHeadline />
      ) : (
        <TypewriterEffectSmooth words={words} />
      )}
      Peer-to-peer file sharing, straight from browser to browser.
      <div className="mt-8 gap-3 flex justify-center z-10">
        <Link href="/share">
          <EyeCatchingButton_v1>Start sharing files</EyeCatchingButton_v1>
        </Link>
        <Link
          href={"https://github.com/ShivaanjayNarula/Zippy"}
          className="flex items-center"
        >
          <EyeCatchingButton_v1>
            <GithubIcon size={18} className="mr-2" />
            GitHub Repository
          </EyeCatchingButton_v1>
        </Link>
      </div>
      <SiteFooter />
    </div>
  );
};

export default Home;
