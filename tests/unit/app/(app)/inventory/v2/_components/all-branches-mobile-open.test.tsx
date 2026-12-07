/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

import { BranchInventoryAllBranchesScreen } from "@/app/(app)/inventory/v2/_components/all-branches-screen";
import type { InventoryGroupBranchItemDto } from "@/features/inventory/actions/inventory.actions";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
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

jest.mock("@/features/inventory/actions/inventory.actions", () => ({
  searchBranchInventorySerialsAction: jest.fn(),
}));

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

type BranchColumn = {
  id?: string;
  meta?: { mobile?: string; className?: string };
  cell?: (props: {
    row: { original: InventoryGroupBranchItemDto; index: number };
  }) => ReactNode;
};

jest.mock("@/lib/data-table", () => ({
  DataTable: ({
    data,
    columns,
  }: {
    data: InventoryGroupBranchItemDto[];
    columns: BranchColumn[];
  }) => (
    <div>
      {data.map((row) => (
        <div key={row.branch.id}>
          {columns.map((column) => {
            if (column.id !== "branch" && column.id !== "open") return null;
            if (typeof column.cell !== "function") return null;
            return (
              <div
                key={column.id}
                data-column={column.id}
                data-mobile={column.meta?.mobile}
                data-class={column.meta?.className}
              >
                {column.cell({ row: { original: row, index: 0 } })}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  ),
}));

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

describe("Branch inventory phone open control", () => {
  it("puts an Open branch link on the branch name for narrow screens", () => {
    render(
      <BranchInventoryAllBranchesScreen
        branches={[branch("branch-north", "North Mall", "NM01")]}
        offPlanogramBranches={[]}
        cardAmounts={{ total: 0, inStock: 0, defective: 0, offPlanogram: 0 }}
      />,
    );

    const nameCell = screen.getByText("North Mall").closest("[data-column='branch']");
    expect(nameCell).not.toBeNull();
    const mobileLink = within(nameCell as HTMLElement).getByRole("link", { name: /open branch/i });
    expect(mobileLink).toHaveAttribute("href", "/inventory/v2?branch=branch-north");
    expect(mobileLink.className).toContain("md:hidden");
    expect(nameCell).toHaveAttribute("data-mobile", "primary");

    const desktopCell = document.querySelector("[data-column='open']");
    expect(desktopCell).not.toBeNull();
    expect(desktopCell).toHaveAttribute("data-class", expect.stringContaining("md:table-cell"));
    expect(desktopCell?.getAttribute("data-class")).toContain("hidden");
    const desktopLink = within(desktopCell as HTMLElement).getByRole("link", {
      name: /open branch/i,
    });
    expect(desktopLink).toHaveAttribute("href", "/inventory/v2?branch=branch-north");
    expect(desktopLink.className).not.toContain("md:hidden");
  });
});
