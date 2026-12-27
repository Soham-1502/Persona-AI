"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { cheer } from "@/lib/personalize";
import { PIP_ACTIVITY_EVENT, PIP_EVENT } from "@/lib/pip";
import Pip from "./Pip";
import { stayClear } from "./stay-clear";

const WELCOMES = {
  "/inquizzo": "Say your answers out loud. Guessing is allowed.",
  "/confidence-coach": null,
  "/social-mentor": null,
  "/micro-learning": "Short lesson, then explain it back. That's how it sticks.",
};

const OWN_PIP = /^\/micro-learning(\/(category|playlist)\/[^/]+)?\/?$/;

/**
 * Pip in the corner of the module pages. The bubble closes by itself. On quiz and lesson pages
 * the face stays; on coach and mentor pages, where it would cover controls, it leaves too.
 */
export default function PipDock() {
  const pathname = usePathname();
  const section = Object.keys(WELCOMES).find((route) => pathname.startsWith(route));
  // The galaxy, the guides and the path have their own Pip, and there is only ever one
  if (!section || OWN_PIP.test(pathname)) return null;
  return <Dock key={section} welcome={WELCOMES[section]} />;
}

function Dock({ welcome }) {
  const [message, setMessage] = useState({ text: welcome ?? "", mood: "hello", why: "" });
  const [open, setOpen] = useState(Boolean(welcome));
  const [showWhy, setShowWhy] = useState(false);
  const [activity, setActivity] = useState(null);
  const style = useRef("gentle");
  const dock = useRef(null);

  useEffect(() => stayClear(dock.current), []);

  useEffect(() => {
    const listen = ({ detail }) => setActivity(detail);
    window.addEventListener(PIP_ACTIVITY_EVENT, listen);
    return () => window.removeEventListener(PIP_ACTIVITY_EVENT, listen);
  }, []);

  useEffect(() => {
    authFetch("/api/preferences")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { style.current = data?.preferences.style || "gentle"; })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const listen = ({ detail }) => {
      setMessage(detail.text ? detail : { ...detail, text: cheer(style.current, detail.correct) });
      setShowWhy(false);
      setOpen(true);
    };
    window.addEventListener(PIP_EVENT, listen);
    return () => window.removeEventListener(PIP_EVENT, listen);
  }, []);

  useEffect(() => {
    if (!open || showWhy) return;
    const timer = setTimeout(() => setOpen(false), 7000);
    return () => clearTimeout(timer);
  }, [open, showWhy, message]);

  return (
    <div ref={dock} className="pointer-events-none fixed bottom-3 right-3 z-40 flex max-w-[min(20rem,calc(100vw-1.5rem))] items-end gap-2">
      <div aria-live="polite">
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              data-part=""
              className="pointer-events-auto data-covering:invisible relative mb-6 rounded-2xl rounded-br-sm border border-border bg-popover py-3 pl-4 pr-9 text-sm text-popover-foreground shadow-xl"
            >
              <p>{message.text}</p>
              {showWhy && <p className="mt-2 max-h-40 overflow-y-auto text-muted-foreground">{message.why}</p>}
              {message.why && !showWhy && (
                <button type="button" onClick={() => setShowWhy(true)} className="mt-2 font-semibold text-primary hover:underline">
                  Why?
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} aria-label="Close message" className="absolute right-2 top-2 text-muted-foreground hover:text-foreground">
                <X className="size-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {(welcome || open) && (
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label="Show Pip's message" data-part="" className="pointer-events-auto shrink-0 drop-shadow-lg data-covering:invisible">
        <Pip mood={activity ?? (open ? message.mood : "hello")} size={60} />
      </button>
      )}
    </div>
  );
}
