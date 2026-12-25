"use client";

import { useEffect, useState } from "react";
import { XIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

const KEY = "admin-blanks-guide-hidden";

const STEPS = [
  {
    title: "Add what you print on",
    body: "A garment is the plain piece you buy in, like a tee. Tick its colours and sizes, then set each one's purchased price and how many you have.",
  },
  {
    title: "Keep the counts right",
    body: "Each colour and size has its own stock. Type the new number when stock arrives.",
  },
  {
    title: "Use it in your products",
    body: "On a product, pick “Add all from a garment”. Every design printed on it shares the same stock.",
  },
];

/**
 * A three-step explainer of how garments work, for shop owners new to the
 * page. Hiding it is remembered in this browser only.
 */
export function BlanksGuide() {
  // Hidden until we know: no flash for people who closed it.
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    try {
      setHidden(localStorage.getItem(KEY) === "1");
    } catch {
      setHidden(false);
    }
  }, []);

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => {
          setHidden(false);
          try {
            localStorage.removeItem(KEY);
          } catch {
            // Storage blocked: it just won't be remembered.
          }
        }}
        className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        How does this page work?
      </button>
    );
  }

  return (
    <section
      aria-label="How this page works"
      className="relative rounded-panel border border-border bg-muted/40 p-5 sm:p-6"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(KEY, "1");
          } catch {
            // Storage blocked: it just won't be remembered.
          }
        }}
        aria-label="Hide this guide"
        className="absolute top-3 right-3"
      >
        <XIcon />
      </Button>
      <p className="eyebrow mb-4">How it works</p>
      <ol className="grid gap-5 sm:grid-cols-3">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground tabular-nums">
              {i + 1}
            </span>
            <div className="space-y-1">
              <p className="text-sm font-medium">{step.title}</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {step.body}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
