/** @jest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { DefectApprovalsTable } from "@/app/(app)/inventory/defect-approvals/_components/defect-approvals-table";
import {
  approveInventoryDefectAction,
  rejectInventoryDefectAction,
} from "@/features/inventory/actions/defect.actions";

type MockCell = (context: { row: { original: MockRow; index: number } }) => ReactNode;

interface MockRow {
  id: string;
  serialNumber: { serialNo: string };
}

const mockRefresh = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh, push: jest.fn() }),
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
    search,
    toolbarLeading,
    enableRowSelection,
    onRowSelectionChange,
    getRowId,
  }: {
    data: MockRow[];
    columns: Array<{ id?: string; cell?: MockCell }>;
    search?: { value: string; onChange: (value: string) => void; placeholder?: string };
    toolbarLeading?: ReactNode;
    enableRowSelection?: boolean;
    onRowSelectionChange?: (selection: Record<string, boolean>) => void;
    getRowId: (row: MockRow, index: number) => string;
  }) => (
    <div>
      {search ? (
        <input
          placeholder={search.placeholder}
          value={search.value}
          onChange={(event) => search.onChange(event.target.value)}
        />
      ) : null}
      {toolbarLeading}
      {enableRowSelection ? (
        <button
          type="button"
          onClick={() => {
            const next: Record<string, boolean> = {};
            data.forEach((original, index) => {
              next[getRowId(original, index)] = true;
            });
            onRowSelectionChange?.(next);
          }}
        >
          Select all rows
        </button>
      ) : null}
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
const APPROVE_QUESTION = "Are you sure you want to approve this defect report?";
const REJECT_QUESTION = "Are you sure you want to reject this defect report?";
const APPROVE_MANY_QUESTION = "Are you sure you want to approve these defect reports?";
const REJECT_MANY_QUESTION = "Are you sure you want to reject these defect reports?";
const SEARCH_PLACEHOLDER = "Search serial, branch, model, or defect";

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

const ROW_WITHOUT_PHOTO = {
  ...ROW,
  id: "report-2",
  reason: "Dented cabinet",
  remarks: null,
  branch: { id: "branch-2", name: "Cebu", sapCode: "CEB" },
  serialNumber: {
    id: "serial-2",
    serialNo: "SN-200",
    model: { skuCode: "SKU-2", name: "Model B" },
  },
  photos: [] as [],
};

function renderQueue(
  items: Array<typeof ROW | typeof ROW_WITHOUT_PHOTO> = [ROW],
  page = { page: 1, limit: 10, total: items.length },
) {
  render(
    <DefectApprovalsTable
      result={{ items, total: page.total, page: page.page, limit: page.limit }}
    />,
  );
}

async function confirmYes(question: string) {
  expect(await screen.findByRole("heading", { name: question })).toBeInTheDocument();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
  });
}

describe("Defect approvals list", () => {
  beforeEach(() => {
    approve.mockReset();
    reject.mockReset();
    mockRefresh.mockReset();
    jest.mocked(toast.error).mockReset();
    jest.mocked(toast.success).mockReset();
    approve.mockResolvedValue({ success: true });
    reject.mockResolvedValue({ success: true });
  });

  it("shows the serial, branch, reason, and photo, and approves only after Yes", async () => {
    renderQueue();

    expect(screen.getByText("SN-100")).toBeInTheDocument();
    expect(screen.getByText("Makati")).toBeInTheDocument();
    expect(screen.getByText("Cracked screen")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "crack.jpg" })).toHaveAttribute("href", PHOTO_URL);

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(approve).not.toHaveBeenCalled();

    await confirmYes(APPROVE_QUESTION);

    await waitFor(() => {
      expect(approve).toHaveBeenCalledWith({ reportId: "report-1" });
    });
    expect(reject).not.toHaveBeenCalled();
  });

  it("numbers the row from the current page offset", () => {
    renderQueue([ROW], { page: 2, limit: 10, total: 25 });
    expect(screen.getByText("11")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /All pending/ })).toHaveTextContent("25");
    expect(screen.getAllByText("On this page")).toHaveLength(2);
  });

  it("says when no picture was attached", () => {
    renderQueue([ROW_WITHOUT_PHOTO]);
    expect(screen.getByText("No picture was attached")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "crack.jpg" })).not.toBeInTheDocument();
  });

  it("filters the loaded rows from the picture cards", () => {
    renderQueue([ROW, ROW_WITHOUT_PHOTO]);

    expect(screen.getByRole("button", { name: /All pending/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: /Without a picture/ }));

    expect(screen.queryByText("SN-100")).not.toBeInTheDocument();
    expect(screen.getByText("SN-200")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Without a picture/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: /Without a picture/ }));
    expect(screen.getByText("SN-100")).toBeInTheDocument();
    expect(screen.getByText("SN-200")).toBeInTheDocument();
  });

  it("searches serial, branch, model, and the defect text", () => {
    renderQueue([ROW, ROW_WITHOUT_PHOTO]);
    const search = screen.getByPlaceholderText(SEARCH_PLACEHOLDER);

    fireEvent.change(search, { target: { value: "ceb" } });
    expect(screen.queryByText("SN-100")).not.toBeInTheDocument();
    expect(screen.getByText("SN-200")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "SKU-1" } });
    expect(screen.getByText("SN-100")).toBeInTheDocument();
    expect(screen.queryByText("SN-200")).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "dented" } });
    expect(screen.getByText("SN-200")).toBeInTheDocument();
    expect(screen.queryByText("SN-100")).not.toBeInTheDocument();
  });

  it("does not reject until Yes, and Yes stays disabled until remarks are filled", async () => {
    renderQueue();

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(reject).not.toHaveBeenCalled();
    expect(await screen.findByRole("heading", { name: REJECT_QUESTION })).toBeInTheDocument();

    const yes = screen.getByRole("button", { name: "Yes" });
    expect(yes).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Remarks" }), {
      target: { value: "   " },
    });
    expect(yes).toBeDisabled();
    fireEvent.click(yes);
    expect(reject).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox", { name: "Remarks" }), {
      target: { value: "Not a defect" },
    });
    expect(yes).toBeEnabled();

    await act(async () => {
      fireEvent.click(yes);
    });

    await waitFor(() => {
      expect(reject).toHaveBeenCalledWith({
        reportId: "report-1",
        decisionRemarks: "Not a defect",
      });
    });
    expect(approve).not.toHaveBeenCalled();
  });

  it("closes on Cancel without calling the action", async () => {
    renderQueue();

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("heading", { name: APPROVE_QUESTION })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: APPROVE_QUESTION })).not.toBeInTheDocument();
    });
    expect(approve).not.toHaveBeenCalled();
  });

  it("approves only the selected reports after Yes", async () => {
    renderQueue([ROW, ROW_WITHOUT_PHOTO]);

    fireEvent.click(screen.getByRole("button", { name: "Select all rows" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve selected" }));
    expect(approve).not.toHaveBeenCalled();

    await confirmYes(APPROVE_MANY_QUESTION);

    await waitFor(() => {
      expect(approve).toHaveBeenCalledTimes(2);
    });
    expect(approve).toHaveBeenNthCalledWith(1, { reportId: "report-1" });
    expect(approve).toHaveBeenNthCalledWith(2, { reportId: "report-2" });
    expect(reject).not.toHaveBeenCalled();
  });

  it("rejects the selected reports with the same reason", async () => {
    renderQueue([ROW, ROW_WITHOUT_PHOTO]);

    fireEvent.click(screen.getByRole("button", { name: "Select all rows" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject selected" }));
    expect(reject).not.toHaveBeenCalled();
    expect(await screen.findByRole("heading", { name: REJECT_MANY_QUESTION })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yes" })).toBeDisabled();

    fireEvent.change(screen.getByRole("textbox", { name: "Remarks" }), {
      target: { value: "Still sellable" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    });

    await waitFor(() => {
      expect(reject).toHaveBeenCalledTimes(2);
    });
    expect(reject).toHaveBeenNthCalledWith(1, {
      reportId: "report-1",
      decisionRemarks: "Still sellable",
    });
    expect(reject).toHaveBeenNthCalledWith(2, {
      reportId: "report-2",
      decisionRemarks: "Still sellable",
    });
  });

  it("shows the error and refreshes when one selected report fails", async () => {
    approve.mockImplementation(async (input: unknown) => {
      const reportId = (input as { reportId?: string }).reportId;
      if (reportId === "report-2") return { error: "Already decided" };
      return { success: true };
    });
    renderQueue([ROW, ROW_WITHOUT_PHOTO]);

    fireEvent.click(screen.getByRole("button", { name: "Select all rows" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve selected" }));
    await confirmYes(APPROVE_MANY_QUESTION);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Already decided");
    });
    expect(approve).toHaveBeenNthCalledWith(1, { reportId: "report-1" });
    expect(approve).toHaveBeenNthCalledWith(2, { reportId: "report-2" });
    expect(mockRefresh).toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
