import type { PageTutorialContent } from "@/components/page-tutorial/types";

export const STOCK_COUNT_PAGE_TUTORIAL: PageTutorialContent = {
  id: "inventory-stock-count",
  triggerLabel: "Open stock count tutorial",
  dialogTitle: "Stock count (P-Count) — quick guide",
  dialogDescription:
    "Count, review, post differences to settle them (inventory statuses do not change), then close.",
  helpHref: "/help",
  helpLinkLabel: "Full Help & Support portal",
  sections: [
    {
      title: "What this page is for",
      description:
        "Count shelf serials, review the differences, post them to settle them (inventory statuses do not change), then close the session.",
    },
    {
      title: "Typical flow",
      bullets: [
        "Open a session for the branch (system STK snapshot).",
        "Start counting, scan serials (or mark counted). Unexpected serials become surplus.",
        "Complete counting to open missing / surplus variances; investigate or reject as needed.",
        "Post differences to settle them (inventory statuses do not change), then close when everything is resolved.",
      ],
    },
    {
      title: "Tip",
      description:
        "While counting is in progress, those serials are soft-frozen so they cannot move in sales or logistics. Do not reopen closed sessions — start a new session for recounts.",
    },
  ],
};
