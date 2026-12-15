"use client";

import { useState } from "react";

import { printShipmentDocument, type ShipmentPrintDocument } from "@/app/(app)/logistics/_components/shipment-print";
import { printSlips, type SlipDocument } from "@/app/(app)/logistics/_components/slip-print";
import { Button } from "@/components/ui/button";
import { loadPrintLetterhead } from "@/features/settings/lib/load-print-letterhead";
import type { PrintDocument } from "@/features/tenants/types/print-letterheads";
import type { PrintLetterhead } from "@/utils/print-document";

type PrintWithLetterhead = (letterhead: PrintLetterhead | null) => void;

/** Loads the letterhead Company Settings picks for `document`, then prints. Hidden while there is nothing to print. */
export function LetterheadPrintButton({ document, print }: { document: PrintDocument; print: PrintWithLetterhead | null }) {
  const [pending, setPending] = useState(false);
  if (!print) return null;

  async function run(printWith: PrintWithLetterhead) {
    setPending(true);
    try {
      printWith(await loadPrintLetterhead(document));
    } finally {
      setPending(false);
    }
  }

  return (
    <Button type="button" variant="outline" disabled={pending} onClick={() => void run(print)}>
      {pending ? "Preparing…" : "Print"}
    </Button>
  );
}

export function ShipmentPrintButton({
  printable,
  document,
}: {
  printable: PrintDocument;
  document: ShipmentPrintDocument | null;
}) {
  return (
    <LetterheadPrintButton
      document={printable}
      print={document ? (letterhead) => printShipmentDocument(document, letterhead) : null}
    />
  );
}

export function SlipPrintButton({ printable, slips }: { printable: PrintDocument; slips: readonly SlipDocument[] | null }) {
  return (
    <LetterheadPrintButton
      document={printable}
      print={slips?.length ? (letterhead) => printSlips(slips, letterhead) : null}
    />
  );
}
