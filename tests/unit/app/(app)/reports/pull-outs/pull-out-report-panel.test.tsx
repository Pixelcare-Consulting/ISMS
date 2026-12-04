/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { PullOutReportPanel } from "@/app/(app)/reports/pull-outs/_components/pull-out-report-panel";
import { manilaTodayIso } from "@/features/orders/utils/manila-calendar";
import type { DatasetParams } from "@/features/reporting/schemas/dataset-params.schema";

const previews: { params: DatasetParams | null; filterSummary: string }[] = [];

jest.mock("@/features/reports/actions/reports.actions", () => ({
  listPulloutReportFilterOptionsAction: jest.fn(async () => ({
    branches: [{ id: "b1", name: "Branch A" }],
    reasons: [{ id: "r1", code: "OVR", name: "Overstock" }],
  })),
}));
jest.mock("@/features/reports/actions/pullout-csv.actions", () => ({
  exportPulloutReportCsvAction: jest.fn(),
}));
jest.mock("@/features/reporting/components/report-preview", () => ({
  ReportPreview: (props: { params: DatasetParams | null; filterSummary: string }) => {
    previews.push(props);
    return null;
  },
}));

beforeEach(() => {
  previews.length = 0;
});

describe("Pull-outs report filters", () => {
  it("opens on today's in-transit pull-outs", async () => {
    render(<PullOutReportPanel />);
    expect(screen.getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("checkbox", { name: "Pull-out in transit" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Pulled out" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Any" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Branch" })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: "Preview report" }));

    const today = manilaTodayIso();
    const last = previews.at(-1);
    expect(last?.params).toEqual({ from: today, to: today, pulloutStatuses: ["IN_TRANSIT"] });
    expect(last?.filterSummary).toBe(`${today} to ${today} · Pull-out in transit · All branches · STK and DEF`);
  });

  it("sends the unit filters that are set", async () => {
    render(<PullOutReportPanel />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Defective (DEF)" }));
    fireEvent.click(screen.getByRole("button", { name: "Not in SAP yet" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Pull-out in transit" }));

    fireEvent.click(screen.getByRole("button", { name: "Preview report" }));

    expect(previews.at(-1)?.params).toEqual(
      expect.objectContaining({ pulloutConditions: ["DEF"], pulloutSapStatus: "NOT_IN_SAP" }),
    );
    expect(previews.at(-1)?.params).not.toHaveProperty("pulloutStatuses");
  });

  it("asks for a start date on a custom range", () => {
    render(<PullOutReportPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Date range" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview report" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Pick a start date");
  });
});
