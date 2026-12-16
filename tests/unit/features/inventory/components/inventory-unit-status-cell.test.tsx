/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";

import {
  getLatestDefectReportForInventoryAction,
  listActiveProblemDescriptionsAction,
  reportInventoryDefectAction,
  uploadDefectReportPhotoDraftAction,
} from "@/features/inventory/actions/defect.actions";
import {
  InventoryApprovalBranchIdsProvider,
  InventoryUnitStatusCell,
} from "@/features/inventory/components/inventory-unit-status-cell";
import {
  InventoryListRefreshProvider,
  useInventoryListRefreshSubscription,
  type InventoryRowMutation,
} from "@/features/inventory/components/inventory-list-refresh";
import { updateInventoryStatusAction } from "@/features/inventory/actions/inventory.actions";

const mockRefresh = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn() },
}));

jest.mock("@/features/inventory/actions/inventory.actions", () => ({
  updateInventoryStatusAction: jest.fn(),
}));

jest.mock("@/features/inventory/actions/defect.actions", () => ({
  reportInventoryDefectAction: jest.fn(),
  approveInventoryDefectAction: jest.fn(),
  rejectInventoryDefectAction: jest.fn(),
  listActiveProblemDescriptionsAction: jest.fn(),
  getLatestDefectReportForInventoryAction: jest.fn(),
  getOpenDefectReportForInventoryAction: jest.fn(),
  uploadDefectReportPhotoDraftAction: jest.fn(),
}));

const listProblems = jest.mocked(listActiveProblemDescriptionsAction);
const reportDefect = jest.mocked(reportInventoryDefectAction);
const uploadPhoto = jest.mocked(uploadDefectReportPhotoDraftAction);
const getLatestReport = jest.mocked(getLatestDefectReportForInventoryAction);

const updateStatus = jest.mocked(updateInventoryStatusAction);

const displayUnit = {
  id: "inv-1",
  branchId: "branch-1",
  statusCode: { code: "DU", name: "Display unit", color: "amber" },
  pendingDefectInspection: false,
  pendingDefectReportId: null,
};

function RefreshProbe({ onMutation }: { onMutation: (mutation: InventoryRowMutation) => void }) {
  useInventoryListRefreshSubscription(onMutation);
  return null;
}

function CollapsingRow() {
  const [open, setOpen] = useState(true);
  if (!open) return <p>Row collapsed</p>;
  return (
    <div onClick={() => setOpen(false)}>
      <InventoryUnitStatusCell unit={displayUnit} />
    </div>
  );
}

describe("InventoryUnitStatusCell", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    updateStatus.mockResolvedValue({ success: true });
    listProblems.mockResolvedValue({ items: [] });
    reportDefect.mockResolvedValue({ success: true, reportId: "rep-1" });
  });

  it("shows Stock on the same row after a display unit is returned to stock", async () => {
    const mutations: InventoryRowMutation[] = [];
    render(
      <InventoryListRefreshProvider>
        <RefreshProbe onMutation={(mutation) => mutations.push(mutation)} />
        <InventoryUnitStatusCell unit={displayUnit} />
      </InventoryListRefreshProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Stock" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Display unit" })).toBeInTheDocument();
    });
    expect(screen.getByText("Stock")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stock" })).not.toBeInTheDocument();
    expect(updateStatus).toHaveBeenCalledWith("inv-1", "STK");
    expect(mockRefresh).toHaveBeenCalled();
    expect(mutations).toEqual([
      expect.objectContaining({
        kind: "status",
        inventoryId: "inv-1",
        fromCode: "DU",
        toCode: "STK",
      }),
    ]);
  });

  it("opens the defect dialog and leaves the status on display unit", async () => {
    render(<CollapsingRow />);

    fireEvent.click(screen.getByRole("button", { name: "Defective" }));

    expect(screen.getByRole("dialog", { name: /report a defect/i })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Problem description" })).toBeInTheDocument();
    expect(await screen.findByText(/no active problem descriptions/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send for approval" })).toBeDisabled();
    expect(screen.getByText("Display unit")).toBeInTheDocument();
    expect(screen.queryByText("Row collapsed")).not.toBeInTheDocument();
    expect(updateStatus).not.toHaveBeenCalled();
    expect(reportDefect).not.toHaveBeenCalled();
  });

  it("saves the checked problem names and picture on the defect report", async () => {
    const photo = {
      storagePath: "drafts/crack.jpg",
      fileName: "crack.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1024,
    };
    uploadPhoto.mockResolvedValue({ success: true, draftId: "draft-1", photos: [photo] });
    listProblems.mockResolvedValue({
      items: [
        { id: "p1", name: "Cracked panel" },
        { id: "p2", name: "No power" },
      ],
    });

    render(
      <InventoryListRefreshProvider>
        <InventoryUnitStatusCell unit={displayUnit} />
      </InventoryListRefreshProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Defective" }));
    const send = screen.getByRole("button", { name: "Send for approval" });
    expect(send).toBeDisabled();

    fireEvent.click(await screen.findByRole("checkbox", { name: "No power" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Cracked panel" }));
    expect(send).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Picture"), {
      target: { files: [new File(["x"], "crack.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);

    await waitFor(() => {
      expect(reportDefect).toHaveBeenCalledWith({
        branchInventoryId: "inv-1",
        reason: "Cracked panel; No power",
        photoPaths: [photo],
      });
    });
  });

  it("confirms a defective unit before changing it to stock", async () => {
    getLatestReport.mockResolvedValue({
      report: {
        id: "rep-9",
        status: "approved",
        reason: "Cracked panel",
        reportedAt: "2026-11-01T00:00:00.000Z",
        photos: [{ fileName: "crack.jpg", url: "/api/inventory/defect-photos?path=crack" }],
      },
    });

    render(
      <InventoryApprovalBranchIdsProvider approvalBranchIds={[]} canChangeToStock>
        <InventoryUnitStatusCell
          unit={{
            id: "inv-def",
            branchId: "branch-1",
            statusCode: { code: "DEF", name: "Defective", color: null },
            pendingDefectInspection: false,
            pendingDefectReportId: null,
          }}
        />
      </InventoryApprovalBranchIdsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Change to Stock" }));

    expect(updateStatus).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("heading", { name: "Change this unit to stock?" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: "crack.jpg" })).toBeInTheDocument();
    expect(updateStatus).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Yes" }));

    await waitFor(() => {
      expect(updateStatus).toHaveBeenCalledWith("inv-def", "STK");
    });
  });
});
