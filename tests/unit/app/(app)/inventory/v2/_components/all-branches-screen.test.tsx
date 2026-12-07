/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

import { BranchInventoryAllBranchesScreen } from "@/app/(app)/inventory/v2/_components/all-branches-screen";
import {
  searchBranchInventorySerialsAction,
  type BranchInventorySerialSearchHit,
  type InventoryGroupBranchItemDto,
} from "@/features/inventory/actions/inventory.actions";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

jest.mock("@/features/inventory/actions/inventory.actions", () => ({
  searchBranchInventorySerialsAction: jest.fn(),
}));

// @tanstack/react-table ships ESM that Jest cannot load.
jest.mock("@tanstack/react-table", () => ({
  createColumnHelper: () => ({
    accessor: (_accessor: unknown, column: unknown) => column,
    display: (column: unknown) => column,
  }),
}));

jest.mock("@/components/data-table", () => {
  const actual = jest.requireActual<
    typeof import("@/components/data-table/use-client-table-pagination")
  >("@/components/data-table/use-client-table-pagination");
  return { useClientTablePagination: actual.useClientTablePagination };
});

jest.mock("@/lib/data-table", () => ({
  DataTable: ({
    data,
    search,
    banner,
    empty,
    emptyMessage,
  }: {
    data: Array<{ branch: { id: string; name: string } }>;
    search?: { value: string; onChange: (value: string) => void; placeholder?: string };
    banner?: ReactNode;
    empty?: boolean;
    emptyMessage?: ReactNode;
  }) => (
    <div>
      <input
        aria-label={search?.placeholder}
        value={search?.value ?? ""}
        onChange={(event) => search?.onChange(event.target.value)}
      />
      {banner}
      {empty ? <p>{emptyMessage}</p> : null}
      {empty
        ? null
        : data.map((row) => <span key={row.branch.id}>{row.branch.name}</span>)}
    </div>
  ),
}));

const searchSerials = jest.mocked(searchBranchInventorySerialsAction);

function branch(id: string, name: string, sapCode: string): InventoryGroupBranchItemDto {
  return {
    branch: { id, name, sapCode },
    counts: {
      total: 2,
      available: 2,
      defective: 0,
      reserved: 0,
      pendingInspection: 0,
      notStockedIn: 0,
      statusCounts: {},
      statuses: [],
    },
  };
}

function renderHome() {
  return render(
    <BranchInventoryAllBranchesScreen
      branches={[branch("branch-north", "North Mall", "NM01")]}
      offPlanogramBranches={[]}
      cardAmounts={{ total: 0, inStock: 0, defective: 0, offPlanogram: 0 }}
    />,
  );
}

function typeSearch(value: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Search branch, SAP code, or serial…" }), {
    target: { value },
  });
}

describe("Branch inventory serial search", () => {
  beforeAll(() => {
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  beforeEach(() => {
    searchSerials.mockReset();
  });

  it("includes the branch name on a matching serial", async () => {
    const hit: BranchInventorySerialSearchHit = {
      id: "inv-1",
      serialNo: "SN-900",
      branchId: "branch-fest",
      branchName: "Festival Mall",
      modelSku: "AC-1",
      modelName: "Window unit",
      statusCode: "STK",
      statusName: "Stock",
      statusColor: "emerald",
    };
    searchSerials.mockResolvedValue([hit]);
    renderHome();

    typeSearch("Mall");

    expect(await screen.findByText("Festival Mall")).toBeInTheDocument();
    const serials = screen.getByRole("region", { name: "Matching serials" });
    expect(serials).toHaveTextContent("SN-900");
    expect(serials).toHaveTextContent("Festival Mall");
    expect(serials).toHaveTextContent("Window unit");
    expect(serials).toHaveTextContent("STK");
    expect(within(serials).getByRole("link", { name: /open branch/i })).toHaveAttribute(
      "href",
      "/inventory/v2?branch=branch-fest&q=SN-900",
    );
    expect(screen.getByText("North Mall")).toBeInTheDocument();
    expect(searchSerials).toHaveBeenCalledWith("Mall");
  });

  it("says no serial matched when the lookup is empty", async () => {
    searchSerials.mockResolvedValue([]);
    renderHome();

    typeSearch("ZZZ-NO-SERIAL");

    expect(await screen.findByText("No serial matched.")).toBeInTheDocument();
    expect(screen.getByText("No branches match your search.")).toBeInTheDocument();
  });
});
