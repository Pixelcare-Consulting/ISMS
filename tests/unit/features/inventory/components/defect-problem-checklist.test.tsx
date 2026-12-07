/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { fireEvent, render, screen } from "@testing-library/react";

import { listActiveProblemDescriptionsAction } from "@/features/inventory/actions/defect.actions";
import { DefectProblemChecklist } from "@/features/inventory/components/defect-problem-checklist";

jest.mock("@/features/inventory/actions/defect.actions", () => ({
  listActiveProblemDescriptionsAction: jest.fn(),
}));

const listProblems = jest.mocked(listActiveProblemDescriptionsAction);

const PROBLEMS = [
  { id: "aging", name: "AGING" },
  { id: "audio", name: "AUDIO NOT SUPPORTED" },
  { id: "power", name: "AUTO OFF POWER" },
];

function renderChecklist() {
  const onReasonChange = jest.fn();
  render(<DefectProblemChecklist disabled={false} onReasonChange={onReasonChange} />);
  return onReasonChange;
}

describe("DefectProblemChecklist search", () => {
  beforeEach(() => {
    listProblems.mockReset();
    listProblems.mockResolvedValue({ items: PROBLEMS });
  });

  it("filters problem names without clearing a hidden selection", async () => {
    const onReasonChange = renderChecklist();

    expect(await screen.findByRole("checkbox", { name: "AGING" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "AUDIO NOT SUPPORTED" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "AUTO OFF POWER" })).toBeInTheDocument();
    expect(screen.getByText("Select at least one.")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search problem descriptions" }), {
      target: { value: "audio" },
    });

    expect(screen.getByRole("checkbox", { name: "AUDIO NOT SUPPORTED" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "AGING" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "AUTO OFF POWER" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "AUDIO NOT SUPPORTED" }));
    expect(onReasonChange).toHaveBeenLastCalledWith("AUDIO NOT SUPPORTED");

    fireEvent.change(screen.getByRole("searchbox", { name: "Search problem descriptions" }), {
      target: { value: "power" },
    });

    expect(screen.queryByRole("checkbox", { name: "AUDIO NOT SUPPORTED" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "AUTO OFF POWER" })).toBeInTheDocument();
    expect(onReasonChange).toHaveBeenLastCalledWith("AUDIO NOT SUPPORTED");

    fireEvent.change(screen.getByRole("searchbox", { name: "Search problem descriptions" }), {
      target: { value: "" },
    });

    expect(screen.getByRole("checkbox", { name: "AGING" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "AUDIO NOT SUPPORTED" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "AUTO OFF POWER" })).not.toBeChecked();
    expect(onReasonChange).toHaveBeenLastCalledWith("AUDIO NOT SUPPORTED");
  });

  it("says when no problem matches and keeps the selection hint", async () => {
    renderChecklist();
    expect(await screen.findByRole("checkbox", { name: "AGING" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search problem descriptions" }), {
      target: { value: "zzzz-none" },
    });

    expect(screen.getByText("No problem matches.")).toBeInTheDocument();
    expect(screen.getByText("Select at least one.")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
});
