"use client";

import { useEffect } from "react";
import toast, { Toaster } from "react-hot-toast";

const COLD_START_NOTICE =
  "The backend is hosted on Render's free plan, so the first connection can take a few seconds. Please be patient.";

/** The app's single toast outlet, plus the one-time backend cold-start notice. */
export function AppToaster() {
  useEffect(() => {
    // A fixed id stops a duplicate notice when React runs effects twice in development.
    toast(COLD_START_NOTICE, { id: "cold-start-notice", icon: "📌", duration: 8000 });
  }, []);

  return <Toaster />;
}
