/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { toast } from "sonner";

import { uploadDefectReportPhotoDraftAction } from "@/features/inventory/actions/defect.actions";
import {
  DefectPhotoPicker,
  type StagedDefectPhoto,
} from "@/features/inventory/components/defect-photo-picker";

jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn(), message: jest.fn() },
}));

jest.mock("@/features/inventory/actions/defect.actions", () => ({
  uploadDefectReportPhotoDraftAction: jest.fn(),
}));

const uploadPhoto = jest.mocked(uploadDefectReportPhotoDraftAction);

function stagedFor(name: string): StagedDefectPhoto {
  return { storagePath: `draft/${name}`, fileName: name, mimeType: "image/jpeg", sizeBytes: 1 };
}

function Harness() {
  const [photos, setPhotos] = useState<StagedDefectPhoto[]>([]);
  return <DefectPhotoPicker disabled={false} photos={photos} onPhotosChange={setPhotos} />;
}

/**
 * Real browsers empty the FileList when the input value is reset; jsdom's
 * `target: { files }` does not. Mimic the browser so the picker must copy first.
 */
function pickLive(input: HTMLElement, files: File[]) {
  const live = [...files];
  Object.defineProperty(input, "files", { configurable: true, get: () => live });
  Object.defineProperty(input, "value", {
    configurable: true,
    get: () => (live.length > 0 ? live[0]!.name : ""),
    set: () => {
      live.length = 0;
    },
  });
  fireEvent.change(input);
}

describe("DefectPhotoPicker", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("uploads the picked picture even though resetting the input empties the file list", async () => {
    uploadPhoto.mockImplementation(async (formData) => {
      const file = formData.get("photos") as File;
      return { success: true, draftId: "d", photos: [stagedFor(file.name)] };
    });
    render(<Harness />);

    pickLive(screen.getByLabelText("Picture"), [
      new File(["x"], "crack.jpg", { type: "image/jpeg" }),
    ]);

    expect(await screen.findByText("crack.jpg")).toBeInTheDocument();
    expect(uploadPhoto).toHaveBeenCalledTimes(1);
  });

  it("sends one request per picture", async () => {
    uploadPhoto.mockImplementation(async (formData) => {
      const files = formData.getAll("photos") as File[];
      expect(files).toHaveLength(1);
      return { success: true, draftId: "d", photos: [stagedFor(files[0]!.name)] };
    });
    render(<Harness />);

    pickLive(screen.getByLabelText("Picture"), [
      new File(["a"], "front.jpg", { type: "image/jpeg" }),
      new File(["b"], "back.jpg", { type: "image/jpeg" }),
    ]);

    expect(await screen.findByText("back.jpg")).toBeInTheDocument();
    expect(screen.getByText("front.jpg")).toBeInTheDocument();
    expect(uploadPhoto).toHaveBeenCalledTimes(2);
  });

  it("recovers when the upload request fails instead of staying stuck", async () => {
    uploadPhoto.mockRejectedValue(new Error("Body exceeded 10 MB limit"));
    render(<Harness />);
    const input = screen.getByLabelText("Picture");

    pickLive(input, [new File(["x"], "big.jpg", { type: "image/jpeg" })]);

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.queryByText("Uploading picture…")).not.toBeInTheDocument();
    expect(input).toBeEnabled();
  });

  it("shows the server's reason when it rejects a picture", async () => {
    uploadPhoto.mockResolvedValue({ error: "Use a JPEG, PNG or WebP picture" });
    render(<Harness />);

    pickLive(screen.getByLabelText("Picture"), [
      new File(["x"], "scan.heic", { type: "image/heic" }),
    ]);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("scan.heic: Use a JPEG, PNG or WebP picture"),
    );
  });
});
