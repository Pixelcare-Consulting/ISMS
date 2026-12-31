/** @jest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";

import { Input } from "@/components/ui/input";

describe("Input wheel", () => {
  it("drops focus from a number field so scrolling cannot change its value", () => {
    const onWheel = jest.fn();
    render(<Input type="number" defaultValue={5} aria-label="Qty" onWheel={onWheel} />);
    const field = screen.getByLabelText("Qty");
    field.focus();
    fireEvent.wheel(field, { deltaY: 100 });
    expect(document.activeElement).not.toBe(field);
    expect(field).toHaveProperty("value", "5");
    expect(onWheel).toHaveBeenCalledTimes(1);
  });

  it("leaves other fields focused", () => {
    render(<Input aria-label="Name" />);
    const field = screen.getByLabelText("Name");
    field.focus();
    fireEvent.wheel(field, { deltaY: 100 });
    expect(document.activeElement).toBe(field);
  });
});
