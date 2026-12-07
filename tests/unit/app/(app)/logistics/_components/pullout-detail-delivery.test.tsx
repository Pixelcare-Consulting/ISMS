/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { act, fireEvent, render, screen } from "@testing-library/react";

import { PulloutDetailView } from "@/app/(app)/logistics/_components/pullout-detail";
import {
  updatePulloutDeliveryAction,
  updatePulloutListAction,
} from "@/features/logistics/actions/logistics.actions";
import type { PulloutActionCapabilities } from "@/features/logistics/constants/logistics-permissions";
import type { PulloutDetail } from "@/features/logistics/services/pullout-posting.service";

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock("@/features/settings/lib/load-print-letterhead", () => ({
  loadPrintLetterhead: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/features/logistics/actions/logistics.actions", () => ({
  updatePulloutDeliveryAction: jest.fn(async () => ({ success: true })),
  updatePulloutListAction: jest.fn(async () => ({ success: true })),
  checkPulloutSapAction: jest.fn(),
}));

const saveDelivery = jest.mocked(updatePulloutDeliveryAction);
const saveList = jest.mocked(updatePulloutListAction);

function pullout(statusCode: string): PulloutDetail {
  return {
    id: "p1",
    pulloutNo: "PLT-1",
    condition: "STK",
    notes: null,
    waybillNo: "WB-1",
    courierName: "LBC",
    createdAt: "2026-11-05T02:00:00.000Z",
    createdByName: "Requester",
    scheduledAt: null,
    scheduledByName: null,
    actualScheduledDate: null,
    status: { code: statusCode, name: statusCode, color: null },
    place: { id: "b1", name: "Branch A", address: null },
    warehouse: null,
    reason: null,
    attachments: [],
    lines: [
      {
        serialNumberId: "s1",
        decision: "accepted",
        remarks: null,
        reasonName: "Overstock",
        problemDescriptionNames: [],
        serialNo: "SN1",
        skuCode: "SKU1",
        modelName: "Model One",
        priorCode: "STK",
        inventoryCode: "DIT",
        classificationNames: [],
        unitPackingConditionNames: [],
        accessoryCompletenessNames: [],
        receivedAt: null,
        rejectedAt: null,
        sapDocument: null,
        redelivery: null,
      },
    ],
    canCheckSap: false,
    history: [],
  } as unknown as PulloutDetail;
}

function renderDetail(statusCode: string, capabilities = { canManage: true }) {
  render(
    <PulloutDetailView
      detail={pullout(statusCode)}
      capabilities={capabilities as unknown as PulloutActionCapabilities}
      placeScope={null}
      workflowStatuses={[]}
    />,
  );
}

beforeEach(() => jest.clearAllMocks());

describe("delivery details on an in-transit pull-out", () => {
  it("lets Logistics change and save only the delivery details", async () => {
    renderDetail("in_transit");
    expect(screen.queryByRole("button", { name: "Save details" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add serials" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Waybill No"), { target: { value: "WB-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(
      await screen.findByRole("heading", { name: "Are you sure you want to save the delivery details?" }),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    });

    expect(saveDelivery).toHaveBeenCalledWith("p1", {
      waybillNo: "WB-2",
      courierName: "LBC",
      scheduledAt: "",
      actualPulloutDate: "",
    });
    expect(saveList).not.toHaveBeenCalled();
  });

  it("stays read-only without the manage permission", () => {
    renderDetail("in_transit", { canManage: false });
    expect(screen.queryByLabelText("Waybill No")).not.toBeInTheDocument();
    expect(screen.getByText("WB-1")).toBeInTheDocument();
  });

  it("stays read-only once the pull-out is pulled out", () => {
    renderDetail("pulled_out");
    expect(screen.queryByLabelText("Waybill No")).not.toBeInTheDocument();
  });
});

describe("Return Slip print", () => {
  function renderScheduled(capabilities: Partial<PulloutActionCapabilities>) {
    render(
      <PulloutDetailView
        detail={{ ...pullout("in_transit"), scheduledAt: "2026-11-06T02:00:00.000Z" }}
        capabilities={capabilities as PulloutActionCapabilities}
        placeScope={null}
        workflowStatuses={[]}
      />,
    );
  }

  it("shows Print with Pull-outs Print", () => {
    renderScheduled({ canPrint: true });
    expect(screen.getByRole("button", { name: "Print" })).toBeInTheDocument();
  });

  it("hides Print without Pull-outs Print, even for Manage", () => {
    renderScheduled({ canManage: true, canPrint: false });
    expect(screen.queryByRole("button", { name: "Print" })).not.toBeInTheDocument();
  });
});
