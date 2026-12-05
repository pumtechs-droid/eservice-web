"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import styles from "./AIChat.module.css";

const AIChatPanel = dynamic(() => import("./AIChatPanel"), { ssr: false });

export default function AIChatLauncher() {
  const [open, setOpen] = useState(false);

  return (
    <div className={styles.launcher}>
      {open && <AIChatPanel onClose={() => setOpen(false)} />}
      <button
        type="button"
        className={styles.launchButton}
        aria-expanded={open}
        aria-label={open ? "Close AI service assistant" : "Open AI service assistant"}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? "Close chat" : "Ask our AI"}
      </button>
    </div>
  );
}
