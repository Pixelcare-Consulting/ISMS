/** @jest-environment jsdom */
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

import { MonthlySirPanel } from "@/app/(app)/inventory/monthly-sir/_components/monthly-sir-panel";
import type { MonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import type { PcountUploadAllowance } from "@/features/monthly-sir/lib/pcount-upload-allowance";

type MockCell = (context: { row: { original: unknown; index: number } }) => ReactNode;

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn(), replace: jest.fn() }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({
    children,
    href,
    className,
  }: {
    children: ReactNode;
    href: string;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

// @tanstack/react-table ships ESM that Jest cannot load. The stand-in still
// renders the action cells this panel builds, which is where the buttons live.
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

jest.mock("@/features/monthly-sir/actions/monthly-sir.actions", () => ({
  applyMonthlySirUploadAction: jest.fn(),
  buildMonthlySirTemplateFromScansAction: jest.fn(),
  createMonthlySirRequestAction: jest.fn(),
  downloadMonthlySirTemplateAction: jest.fn(),
  generateMonthlySirVarianceAction: jest.fn(),
  getPcountUploadAllowanceAction: jest.fn(),
  previewMonthlySirUploadAction: jest.fn(),
  reviewMonthlySirRequestAction: jest.fn(),
  validateMonthlySirScansAction: jest.fn(),
}));

const closedAllowance: PcountUploadAllowance = {
  role: "tl",
  unlimited: false,
  canDirectUpload: false,
  mustRequest: true,
  slotsRemainingToday: 0,
  slotsRemainingMonth: 0,
  slotsTotalMonth: 1,
  activeHalf: null,
  message: null,
};

const noButtons: MonthlySirCapabilities = {
  canDownloadTemplate: false,
  canScanSerials: false,
  canUpload: false,
  canGenerateVariance: false,
  canOpenPcount: false,
  canRecount: false,
  canApprove: false,
  canApproveExtra: false,
};

const branch = { id: "branch-1", name: "Main", sapCode: "M1" };

const approvedCount = {
  id: "request-1",
  purpose: "Month end count",
  status: "approved" as const,
  reviewRemarks: null,
  createdAt: new Date("2026-11-01T00:00:00.000Z"),
  uploadedAt: null,
  branch,
  requestedBy: { name: "Ada", email: "ada@example.com" },
  stockCountSession: { id: "session-1", sessionNo: "PC-1", status: "in_progress" },
};

function renderPanel(capabilities: MonthlySirCapabilities) {
  return render(
    <MonthlySirPanel
      requests={{
        items: [approvedCount],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      }}
      branches={[branch]}
      branchId={branch.id}
      capabilities={capabilities}
      uploadKinds={{ scheduled: true, nonScheduled: true }}
      initialAllowance={closedAllowance}
      initialAllowanceBranchId={branch.id}
    />,
  );
}

function expectFileActionsHidden(scope: {
  queryByRole: typeof screen.queryByRole;
}) {
  expect(scope.queryByRole("button", { name: /Upload P-COUNT/ })).not.toBeInTheDocument();
  expect(scope.queryByRole("button", { name: "New Request" })).not.toBeInTheDocument();
  expect(
    scope.queryByRole("button", { name: "Request to upload P-COUNT" }),
  ).not.toBeInTheDocument();
  expect(scope.queryByRole("button", { name: "Download template" })).not.toBeInTheDocument();
  expect(scope.queryByRole("button", { name: "Scan serials" })).not.toBeInTheDocument();
  expect(scope.queryByRole("button", { name: "Scan serial numbers" })).not.toBeInTheDocument();
}

describe("Monthly SIR panel buttons", () => {
  it("does not show upload when the role only has View", async () => {
    renderPanel(noButtons);

    expectFileActionsHidden(screen);

    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    const dialog = await screen.findByRole("dialog", { name: "PC-1" });
    expectFileActionsHidden(within(dialog));
  });

  it("keeps upload on an approved count when that checkbox is on", async () => {
    renderPanel({ ...noButtons, canUpload: true });

    expect(screen.getByRole("button", { name: "New Request" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scan serials" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scan serial numbers" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    const dialog = await screen.findByRole("dialog", { name: "PC-1" });
    expect(
      within(dialog).getByRole("button", { name: "Upload P-COUNT (Scheduled)" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Upload P-COUNT (Not Scheduled)" }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Scan serials" })).not.toBeInTheDocument();
  });

  it("prevents submitting a new request when open P-Counts exist in the period", async () => {
    render(
      <MonthlySirPanel
        requests={{
          items: [approvedCount],
          total: 1,
          page: 1,
          limit: 10,
          totalPages: 1,
        }}
        branches={[branch]}
        branchId={branch.id}
        capabilities={{ ...noButtons, canUpload: true }}
        initialAllowance={closedAllowance}
        initialAllowanceBranchId={branch.id}
        initialOpenPcountBlocker={{
          blocked: true,
          periodKey: "2026-12",
          periodLabel: "Dec 2026",
          pendingRequests: 0,
          incompleteCount: 1,
          sessionNos: ["PC-1"],
          message:
            "Cannot create a new Monthly SIR request for Dec 2026: 1 incomplete P-Count (PC-1) still open for this branch. Close all incomplete P-Counts first to unfreeze serial numbers before creating a new request.",
        }}
        month="2026-12"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "New Request" }));
    const dialog = await screen.findByRole("dialog", { name: "Request Monthly SIR" });
    expect(within(dialog).getByText(/Open P-Counts in Dec 2026/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/PC-1/)).toBeInTheDocument();

    fireEvent.change(
      within(dialog).getByPlaceholderText("Purpose of this monthly count"),
      { target: { value: "Month end recount" } },
    );
    expect(within(dialog).getByRole("button", { name: "Submit request" })).toBeDisabled();
  });
});
