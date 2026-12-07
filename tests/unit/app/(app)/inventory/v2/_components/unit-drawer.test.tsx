/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";

import { BranchInventoryUnitDrawer } from "@/app/(app)/inventory/v2/_components/unit-drawer";
import {
  approveInventoryDefectAction,
  getLatestDefectReportForInventoryAction,
  getOpenDefectReportForInventoryAction,
  rejectInventoryDefectAction,
} from "@/features/inventory/actions/defect.actions";
import {
  markBranchInventoryStatusReadAction,
  updateInventoryStatusAction,
  type InventoryListItem,
} from "@/features/inventory/actions/inventory.actions";
import { listUnitHistoryAction } from "@/features/inventory/actions/unit-history.actions";
import { InventoryApprovalBranchIdsProvider } from "@/features/inventory/components/inventory-unit-status-cell";

const mockRefresh = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn() },
}));

jest.mock("@/features/inventory/actions/inventory.actions", () => ({
  markBranchInventoryStatusReadAction: jest.fn(),
  updateInventoryStatusAction: jest.fn(),
}));

jest.mock("@/features/inventory/actions/unit-history.actions", () => ({
  listUnitHistoryAction: jest.fn(),
}));

jest.mock("@/features/inventory/actions/defect.actions", () => ({
  approveInventoryDefectAction: jest.fn(),
  rejectInventoryDefectAction: jest.fn(),
  getOpenDefectReportForInventoryAction: jest.fn(),
  getLatestDefectReportForInventoryAction: jest.fn(),
}));

const markRead = jest.mocked(markBranchInventoryStatusReadAction);
const updateStatus = jest.mocked(updateInventoryStatusAction);
const approve = jest.mocked(approveInventoryDefectAction);
const reject = jest.mocked(rejectInventoryDefectAction);
const getOpenReport = jest.mocked(getOpenDefectReportForInventoryAction);
const getLatestReport = jest.mocked(getLatestDefectReportForInventoryAction);
const listHistory = jest.mocked(listUnitHistoryAction);

function pendingUnit(branchId = "branch-1"): InventoryListItem {
  return {
    id: "inv-1",
    onPlanogram: true,
    deliveryNo: null,
    deliveryDate: null,
    agingDays: 4,
    pendingDefectInspection: true,
    pendingDefectReportId: "report-1",
    statusUpdatedAt: "2026-11-01T00:00:00.000Z",
    statusCode: { id: "st", code: "STK", name: "Stock", color: "emerald" },
    branch: { id: branchId, name: "Festival Mall", sapCode: "FM01" },
    serialNumber: {
      id: "sn-1",
      serialNo: "SN-100",
      model: {
        sku: "AC-1",
        name: "Window unit",
        brand: { name: "Brand" },
        seriesName: null,
      },
    },
  };
}

function defectiveUnit(): InventoryListItem {
  return {
    ...pendingUnit(),
    pendingDefectInspection: false,
    pendingDefectReportId: null,
    statusCode: { id: "def", code: "DEF", name: "Defective", color: "rose" },
  };
}

function renderDrawer(
  approvalBranchIds: string[] | null,
  unit = pendingUnit(),
  canChangeToStock = false,
) {
  return render(
    <InventoryApprovalBranchIdsProvider
      approvalBranchIds={approvalBranchIds}
      canChangeToStock={canChangeToStock}
    >
      <BranchInventoryUnitDrawer unit={unit} onOpenChange={jest.fn()} />
    </InventoryApprovalBranchIdsProvider>,
  );
}

beforeEach(() => {
  getOpenReport.mockResolvedValue({ report: null });
  getLatestReport.mockResolvedValue({ report: null });
  updateStatus.mockResolvedValue({ success: true });
});

describe("BranchInventoryUnitDrawer defect decision", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    markRead.mockResolvedValue({ success: true });
    approve.mockResolvedValue({ success: true });
    reject.mockResolvedValue({ success: true });
    listHistory.mockReturnValue(new Promise(() => undefined));
  });

  it("shows Approve and Reject for the team leader of that branch", () => {
    renderDrawer(["branch-1"]);

    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
    expect(screen.queryByText("Waiting for the team leader.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change status" })).not.toBeInTheDocument();
  });

  it("keeps the wait message for someone who cannot approve that branch", () => {
    renderDrawer(["other-branch"]);

    expect(screen.getByText("Waiting for the team leader.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change status" })).not.toBeInTheDocument();
  });

  it("approves the open report and marks the unit defective", async () => {
    renderDrawer(["branch-1"]);

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));

    await waitFor(() => {
      expect(approve).toHaveBeenCalledWith({ reportId: "report-1" });
    });
    expect(reject).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Marked defective");
    expect(mockRefresh).toHaveBeenCalled();
    expect(screen.getByText("Defective")).toBeInTheDocument();
    expect(screen.getByText("A defective unit cannot be changed.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change status" })).not.toBeInTheDocument();
  });

  it("rejects the open report and leaves the current status", async () => {
    renderDrawer(["branch-1"]);

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));

    await waitFor(() => {
      expect(reject).toHaveBeenCalledWith({ reportId: "report-1" });
    });
    expect(approve).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Defect report rejected");
    expect(screen.getByText("Stock")).toBeInTheDocument();
    expect(screen.queryByText("Waiting for the team leader.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change status" })).toBeInTheDocument();
  });

  it("shows the defect picture beside Approve and Reject", async () => {
    getOpenReport.mockResolvedValue({
      report: {
        id: "report-1",
        status: "pending_inspection",
        reason: "Cracked panel",
        reportedAt: "2026-11-01T00:00:00.000Z",
        photos: [{ fileName: "crack.jpg", url: "/api/inventory/defect-photos?path=crack" }],
      },
    });

    renderDrawer(["branch-1"]);

    expect(await screen.findByRole("img", { name: "crack.jpg" })).toBeInTheDocument();
    expect(screen.getByText("Cracked panel")).toBeInTheDocument();
    expect(approve).not.toHaveBeenCalled();
    expect(reject).not.toHaveBeenCalled();
  });
});

describe("BranchInventoryUnitDrawer change to stock", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    markRead.mockResolvedValue({ success: true });
    updateStatus.mockResolvedValue({ success: true });
    listHistory.mockReturnValue(new Promise(() => undefined));
    getLatestReport.mockResolvedValue({
      report: {
        id: "report-9",
        status: "approved",
        reason: "Cracked panel",
        reportedAt: "2026-11-01T00:00:00.000Z",
        photos: [{ fileName: "crack.jpg", url: "/api/inventory/defect-photos?path=crack" }],
      },
    });
  });

  it("keeps a defective unit blocked without Change to stock", () => {
    renderDrawer(["branch-1"], defectiveUnit(), false);

    expect(screen.getByText("A defective unit cannot be changed.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change to Stock" })).not.toBeInTheDocument();
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("shows the picture in the confirm dialog before the status changes", async () => {
    renderDrawer(["branch-1"], defectiveUnit(), true);

    fireEvent.click(screen.getByRole("button", { name: "Change to Stock" }));

    expect(updateStatus).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("heading", { name: "Change this unit to stock?" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: "crack.jpg" })).toBeInTheDocument();
    expect(screen.getByText("Cracked panel")).toBeInTheDocument();
    expect(updateStatus).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Yes" }));

    await waitFor(() => {
      expect(updateStatus).toHaveBeenCalledWith("inv-1", "STK");
    });
    expect(updateStatus).toHaveBeenCalledTimes(1);
  });
});

describe("BranchInventoryUnitDrawer history", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    markRead.mockResolvedValue({ success: true });
  });

  it("loads history for the open serial and shows the rows oldest first", async () => {
    listHistory.mockResolvedValue({
      events: [
        {
          id: "approval",
          at: "2026-11-01T02:00:00.000Z",
          label: "Transfer approved by Supply Planning",
          actor: "Ana Reyes",
        },
        {
          id: "placement",
          at: "2026-11-02T02:00:00.000Z",
          label: "Delivery in transit",
          actor: "Luis Cruz",
        },
      ],
    });

    renderDrawer(["branch-1"]);

    const rows = await screen.findAllByRole("listitem");
    expect(listHistory).toHaveBeenCalledWith("sn-1");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Transfer approved by Supply Planning");
    expect(rows[0]).toHaveTextContent("Ana Reyes");
    expect(rows[1]).toHaveTextContent("Delivery in transit");
    expect(rows[1]).toHaveTextContent("Luis Cruz");
    expect(screen.queryByText("Loading history…")).not.toBeInTheDocument();
    expect(screen.queryByText("No history recorded for this unit yet.")).not.toBeInTheDocument();
  });

  it("shows the loading line until history arrives", async () => {
    let resolveHistory: (value: { events: [] }) => void = () => undefined;
    listHistory.mockReturnValue(
      new Promise((resolve) => {
        resolveHistory = resolve;
      }),
    );

    renderDrawer(["branch-1"]);

    expect(screen.getByText("Loading history…")).toBeInTheDocument();
    resolveHistory({ events: [] });
    expect(await screen.findByText("No history recorded for this unit yet.")).toBeInTheDocument();
  });

  it("says when this unit has no history", async () => {
    listHistory.mockResolvedValue({ events: [] });

    renderDrawer(["branch-1"]);

    expect(await screen.findByText("No history recorded for this unit yet.")).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });
});
