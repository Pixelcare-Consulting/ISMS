/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

import { InventorySerialIdentity } from "@/app/(app)/inventory/_components/inventory-serial-identity";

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

describe("InventorySerialIdentity", () => {
  it("keeps a phone serial on a normal line instead of breaking every character", () => {
    render(
      <InventorySerialIdentity full serialId="serial-1" serialNo="SWS01P122402434" />,
    );

    const link = screen.getByRole("link", { name: "SWS01P122402434" });
    expect(link).toHaveTextContent("SWS01P122402434");
    expect(link.className.split(/\s+/)).not.toContain("break-all");
    expect(link.className).toContain("wrap-break-word");
    expect(link.className).toContain("md:whitespace-nowrap");
  });
});
