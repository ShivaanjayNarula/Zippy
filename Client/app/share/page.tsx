import Share from "../Share";
import { SocketProvider } from "../SocketProvider";
import React, { Suspense } from "react";
import { LoadingDots } from "@/components/ui/dots";

const page = () => {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen">
          <LoadingDots dotClassName="size-4" />
        </div>
      }
    >
      <SocketProvider>
        <Share />
      </SocketProvider>
    </Suspense>
  );
};

export default page;
