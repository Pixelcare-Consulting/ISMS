"use client";

import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";

export function InventorySerialIdentity({
  serialId,
  serialNo,
  full = false,
}: {
  serialId: string;
  serialNo: string;
  /** Use the row width so the whole serial stays visible on a phone. */
  full?: boolean;
}) {
  return (
    <span
      className={cn(
        "flex min-w-0 max-w-full flex-col gap-0.5 md:inline-flex md:w-auto md:max-w-none md:flex-row md:items-center md:gap-1",
        full ? "w-full" : "w-20",
      )}
    >
      <Link
        href={`/inventory/serial-numbers/${serialId}`}
        className="min-w-0 max-w-full whitespace-normal font-mono text-primary underline-offset-4 wrap-break-word hover:underline md:whitespace-nowrap md:break-normal"
      >
        {serialNo}
      </Link>
      <CopySerialButton serialNo={serialNo} />
    </span>
  );
}

function CopySerialButton({ serialNo }: { serialNo: string }) {
  const [copied, setCopied] = useState(false);

  async function copySerial() {
    try {
      await navigator.clipboard.writeText(serialNo);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy serial");
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-11 shrink-0"
      aria-label={copied ? `Copied serial ${serialNo}` : `Copy serial ${serialNo}`}
      onClick={() => {
        void copySerial();
      }}
    >
      {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
    </Button>
  );
}
