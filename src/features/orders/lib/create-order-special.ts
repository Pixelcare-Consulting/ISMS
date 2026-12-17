export interface CreateOrderSpecialDraft {
  requestedQty?: number;
  additionalItem?: boolean;
}

/**
 * True while a line added through Additional item for the active brand is still on the
 * sheet, whatever its quantity: an Additional item makes the order Special, so no
 * planogram line is held to Max Qty. Removing the line ends it. Other brands do not count.
 */
export function createOrderHasAdditionalItem(input: {
  activeBrandId: string;
  removedIds: readonly string[];
  sheetLines: readonly { modelId: string; brandId: string | null }[];
  additionalIds: readonly string[];
  brandByModelId: ReadonlyMap<string, string | null>;
  drafts: Readonly<Record<string, CreateOrderSpecialDraft | undefined>>;
}): boolean {
  if (!input.activeBrandId) return false;
  const removed = new Set(input.removedIds);
  const onSheet = new Set(
    input.sheetLines
      .filter((line) => line.brandId === input.activeBrandId)
      .map((line) => line.modelId),
  );
  const candidates = new Set<string>(onSheet);
  for (const modelId of input.additionalIds) {
    if (removed.has(modelId)) continue;
    if (input.brandByModelId.get(modelId) === input.activeBrandId) candidates.add(modelId);
  }
  for (const modelId of candidates) {
    if (removed.has(modelId)) continue;
    const draft = input.drafts[modelId];
    const additional = input.additionalIds.includes(modelId) || Boolean(draft?.additionalItem);
    if (!additional) continue;
    if (!onSheet.has(modelId) && !input.additionalIds.includes(modelId)) continue;
    return true;
  }
  return false;
}
