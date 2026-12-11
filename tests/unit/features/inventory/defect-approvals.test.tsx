/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

import { DefectApprovalsTable } from "@/app/(app)/inventory/defect-approvals/_components/defect-approvals-table";
import {
  approveInventoryDefectAction,
  rejectInventoryDefectAction,
} from "@/features/inventory/actions/defect.actions";

type MockCell = (context: { row: { original: unknown; index: number } }) => ReactNode;

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: jest.fn(), push: jest.fn() }),
}));

// @tanstack/react-table ships ESM that Jest cannot load. The stand-in still
// renders the column cells this list builds, including the photo link and buttons.
jest.mock("@tanstack/react-table", () => ({
  createColumnHelper: () => ({
    accessor: (_accessor: unknown, column: unknown) => column,
    display: (column: unknown) => column,
  }),
}));

jest.mock("@/lib/data-table", () => ({
  DataTable: ({
    data,
    columns,
  }: {
    data: unknown[];
    columns: Array<{ id?: string; cell?: MockCell }>;
  }) => (
    <div>
      {data.map((original, index) =>
        columns.map((column, columnIndex) =>
          typeof column.cell === "function" ? (
            <div key={`${column.id ?? columnIndex}-${index}`}>
              {column.cell({ row: { original, index } })}
            </div>
          ) : null,
        ),
      )}
    </div>
  ),
}));

jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn() },
}));

jest.mock("@/features/inventory/actions/defect.actions", () => ({
  approveInventoryDefectAction: jest.fn(),
  rejectInventoryDefectAction: jest.fn(),
}));

const approve = jest.mocked(approveInventoryDefectAction);
const reject = jest.mocked(rejectInventoryDefectAction);

const PHOTO_URL = "/api/inventory/defect-photos?path=defect-report-photos%2Fcrack.jpg";

const ROW = {
  id: "report-1",
  reason: "Cracked screen",
  remarks: "Front glass",
  reportedAt: "2026-12-11T08:00:00.000Z",
  branch: { id: "branch-1", name: "Makati", sapCode: "MKT" },
  serialNumber: {
    id: "serial-1",
    serialNo: "SN-100",
    model: { skuCode: "SKU-1", name: "Model A" },
  },
  photos: [{ id: "photo-1", fileName: "crack.jpg", url: PHOTO_URL }],
};

function renderQueue(
  items: Array<typeof ROW | (Omit<typeof ROW, "photos"> & { photos: [] })> = [ROW],
) {
  render(
    <DefectApprovalsTable
      result={{ items, total: items.length, page: 1, limit: 10 }}
    />,
  );
}

describe("Defect approvals list", () => {
  beforeEach(() => {
    approve.mockReset();
    reject.mockReset();
    approve.mockResolvedValue({ success: true });
    reject.mockResolvedValue({ success: true });
  });

  it("shows the serial, branch, reason, and photo, and approves that report", async () => {
    renderQueue();

    expect(screen.getByText("SN-100")).toBeInTheDocument();
    expect(screen.getByText("Makati")).toBeInTheDocument();
    expect(screen.getByText("Cracked screen")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "crack.jpg" })).toHaveAttribute("href", PHOTO_URL);

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));

    await waitFor(() => {
      expect(approve).toHaveBeenCalledWith({ reportId: "report-1" });
    });
    expect(reject).not.toHaveBeenCalled();
  });

  it("says when no picture was attached", () => {
    renderQueue([{ ...ROW, photos: [] }]);
    expect(screen.getByText("No picture was attached")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "crack.jpg" })).not.toBeInTheDocument();
  });
});
