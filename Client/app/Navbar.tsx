"use client";
import React from "react";
import ThemeButton from "./ThemeButton";
import Image from "next/image";
import rfilled from "@/assets/rfilled.png";
import rwhite from "@/assets/rwhite.png";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useLowMotion } from "@/lib/useLowMotion";

const staticTitle = (
  <div className="flex justify-center text-2xl text-center sm:text-2xl font-bold tracking-tighter md:text-2xl md:leading-[4rem]">
    Zippy
  </div>
);

const LettersPullUp = dynamic(
  () => import("@/components/ui/pullUp").then((m) => m.LettersPullUp),
  {
    ssr: false,
    loading: () => staticTitle,
  },
);

const Navbar = () => {
  const lowMotion = useLowMotion();
  return (
    <div className="flex justify-center">
      <div className="flex font-extrabold text-[24px] px-3 py-1 m-2 rounded-lg w-full items-center justify-between">
        <div className="flex justify-center items-center flex-grow">
          <Image
            className="h-8 w-8 p-0 scale-0 hidden dark:flex dark:scale-100"
            src={rwhite}
            alt="zippy"
          />
          <Image
            className="h-8 w-8 p-0 scale-100 flex dark:scale-0 dark:hidden"
            src={rfilled}
            alt="zippyinv"
          />
          <Link href="/" className="ml-2 z-10">
            {/* z1ppie */}
            {lowMotion ? staticTitle : <LettersPullUp text="Zippy" />}
          </Link>
        </div>
        <div className="flex gap-x-2 z-10">
          <div>
            <ThemeButton />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Navbar;
