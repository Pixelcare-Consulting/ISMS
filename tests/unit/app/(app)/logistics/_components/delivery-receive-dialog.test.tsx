/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("@/app/(app)/logistics/_components/delivery-return-dialogs", () => ({ toastOutcome: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn() } }));

import { DeliveryReceiveDialog } from "@/app/(app)/logistics/_components/delivery-receive-dialog";

const line = {
  serialNumberId: "s1",
  serialNo: "SN-1",
  skuCode: "SKU",
  modelName: "Model",
  inTransit: true,
  openTransfer: null,
  openReturn: null,
  state: "IN_TRANSIT" as const,
};

function open(drNo: string | null, syncDrDetails?: jest.Mock) {
  render(
    <DeliveryReceiveDialog
      target={{ id: "d1", deliveryNo: "DEL-1", branchName: "Branch" }}
      onClose={jest.fn()}
      onReceived={jest.fn()}
      loadLines={async () => ({
        success: true,
        status: "pending",
        drDetails: { drNo, drDate: new Date("2026-11-04") },
        lines: [line],
      })}
      accept={jest.fn()}
      syncDrDetails={syncDrDetails}
      requestReturn={jest.fn()}
    />,
  );
}

const button = (name: string) => screen.findByRole("button", { name }) as Promise<HTMLButtonElement>;

it("blocks Receive but not Reject until the sync finds the DR number", async () => {
  const sync = jest
    .fn()
    .mockResolvedValueOnce({ success: true, drDetails: { drNo: null, drDate: new Date() } })
    .mockResolvedValueOnce({ success: true, drDetails: { drNo: "DR# 555", drDate: new Date() } });
  open(null, sync);

  expect((await button("Receive all")).disabled).toBe(true);
  expect((await button("Reject all")).disabled).toBe(false);

  fireEvent.click(await button("Sync DR details"));
  await waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
  expect((await button("Receive all")).disabled).toBe(true);

  fireEvent.click(await button("Sync DR details"));
  await waitFor(async () => expect((await button("Receive all")).disabled).toBe(false));
  expect(screen.queryByRole("button", { name: "Sync DR details" })).toBeNull();
});

it("shows no sync where SAP must be completed first (service centers)", async () => {
  open(null);
  expect((await button("Receive all")).disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Sync DR details" })).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Complete the DR in SAP first");
});

it("receives as before when the DR is complete", async () => {
  open("DR# 555");
  expect((await button("Receive all")).disabled).toBe(false);
  expect(screen.queryByRole("status")).toBeNull();
});
