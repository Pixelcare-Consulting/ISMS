"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { usePulloutSource } from "@/app/(app)/logistics/_components/pullout-source";
import { Button } from "@/components/ui/button";
import { summarizePulloutSapCheckAll } from "@/features/logistics/lib/pullout-sap-check-all";

/**
 * List-level Check SAP: runs the detail page's Check SAP on every In transit pull-out in the
 * person's scope, so units SAP already has on an IT or Return become Pulled out without
 * opening each pull-out. Renders nothing where the source has no SAP follow-up.
 */
export function PulloutsCheckSapButton() {
  const router = useRouter();
  const { actions } = usePulloutSource();
  const [pending, startTransition] = useTransition();
  const checkSapAll = actions.checkSapAll;
  if (!checkSapAll) return null;

  function check() {
    if (!checkSapAll) return;
    startTransition(async () => {
      const response = await checkSapAll();
      if ("error" in response) {
        toast.error("Could not check SAP", { description: response.error });
        return;
      }
      const summary = summarizePulloutSapCheckAll(response.result);
      toast[summary.tone](summary.title, { description: summary.description });
      router.refresh();
    });
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="w-full sm:w-auto"
      disabled={pending}
      onClick={check}
      title="Check SAP for every In transit pull-out"
    >
      <RefreshCw className={`mr-1 size-4 ${pending ? "animate-spin" : ""}`} aria-hidden />
      {pending ? "Checking SAP…" : "Check SAP"}
    </Button>
  );
}
