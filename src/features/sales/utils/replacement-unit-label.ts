/** Brand plus the model label when both exist. Either one alone is enough. */
export function replacementModelText(
  brandName: string | null | undefined,
  modelLabel: string | null | undefined,
): string | null {
  const brand = brandName?.trim() || null;
  const model = modelLabel?.trim() || null;
  if (brand && model) return `${brand} ${model}`;
  return model ?? brand;
}

export interface ReplacementSerialModel {
  skuCode?: string | null;
  name?: string | null;
  brand?: { name?: string | null } | null;
}

/** Model text from a serial's model: SKU when it has one, otherwise the model name. */
export function serialModelText(
  serial: { model?: ReplacementSerialModel | null } | null | undefined,
): string | null {
  const model = serial?.model;
  if (!model) return null;
  const label = model.skuCode?.trim() || model.name?.trim() || null;
  return replacementModelText(model.brand?.name, label);
}

export function saleLineModelText(input: {
  brandName?: string | null;
  model?: { skuCode?: string | null; name?: string | null } | null;
}): string | null {
  const label = input.model?.skuCode?.trim() || input.model?.name?.trim() || null;
  return replacementModelText(input.brandName, label);
}

/**
 * Muted line under the replacement model and serial pickers.
 * Omits a missing model or serial. Returns null when both are missing.
 */
export function formatSaleLineHint(input: {
  model?: string | null;
  serial?: string | null;
}): string | null {
  const model = input.model?.trim() || null;
  const serial = input.serial?.trim() || null;
  const parts = ["Sale line"];
  if (model) parts.push(model);
  if (serial) parts.push(`SN ${serial}`);
  if (parts.length === 1) return null;
  return parts.join(" · ");
}

/**
 * Muted second line on a sales row whose unit was replaced on the same invoice.
 * Omits a missing model or serial. Returns null when both are missing.
 */
export function formatWasReplacedLine(input: {
  model?: string | null;
  serial?: string | null;
}): string | null {
  const model = input.model?.trim() || null;
  const serial = input.serial?.trim() || null;
  if (model && serial) return `Was ${model} · SN ${serial}`;
  if (model) return `Was ${model}`;
  if (serial) return `Was SN ${serial}`;
  return null;
}

export interface SameInvoiceReplacementRef {
  replacementInvoiceNo: string | null;
  originalSerialNumber: {
    serialNo: string;
    model: ReplacementSerialModel | null;
  } | null;
  replacementSerialNumber: { id: string } | null;
  /** When the replacement was done. */
  transactedAt?: Date | null;
}

/**
 * The replacement that put this line's unit on this sale (its invoice number is the sale's).
 * The latest one wins when the same unit was issued more than once.
 */
export function replacementForLine<T extends SameInvoiceReplacementRef>(input: {
  lineSerialNumberId: string | null;
  transactionNo: string;
  replacements?: T[] | null;
}): T | null {
  const lineSerialId = input.lineSerialNumberId;
  const transactionNo = input.transactionNo.trim();
  if (!lineSerialId || !transactionNo) return null;

  const matches = (input.replacements ?? []).filter(
    (row) =>
      row.replacementSerialNumber?.id === lineSerialId &&
      row.replacementInvoiceNo?.trim() === transactionNo,
  );
  return matches.at(-1) ?? null;
}

/** Was-line for the sale line that now holds the replacement serial. */
export function wasLineForReplacement(
  replacement: SameInvoiceReplacementRef | null,
): string | null {
  if (!replacement) return null;
  return formatWasReplacedLine({
    model: serialModelText(replacement.originalSerialNumber),
    serial: replacement.originalSerialNumber?.serialNo,
  });
}

export interface ReplacementPairLabels {
  originalModel: string | null;
  originalSerialNo: string | null;
  newModel: string | null;
  newSerialNo: string | null;
  /** ISO datetime the replacement was done. */
  replacedAt: string | null;
  /** ISO date of purchase of the original unit (the original sale's transaction date). */
  originalPurchasedAt: string | null;
  /** ISO date and invoice no. of the unit's first purchase, through any earlier replacements. */
  firstPurchasedAt: string | null;
  firstInvoiceNo: string | null;
}

/** Original and new unit from the two serials stored on a replacement. */
export function replacementPairFromSerials(input: {
  originalSerialNumber: {
    serialNo: string;
    model: ReplacementSerialModel | null;
  } | null;
  replacementSerialNumber: {
    serialNo: string;
    model: ReplacementSerialModel | null;
  } | null;
  transactedAt?: Date | null;
  originalInvoiceDate?: Date | null;
  /** Stored from 2026-12-15 on; older replacements leave both null. */
  firstInvoiceDate?: Date | null;
  firstInvoiceNo?: string | null;
  /** The original sale, for its transaction date when originalInvoiceDate is missing. */
  sale?: { transactionDate: Date | null } | null;
}): ReplacementPairLabels | null {
  const originalModel = serialModelText(input.originalSerialNumber);
  const originalSerialNo = input.originalSerialNumber?.serialNo?.trim() || null;
  const newModel = serialModelText(input.replacementSerialNumber);
  const newSerialNo = input.replacementSerialNumber?.serialNo?.trim() || null;
  if (!originalModel && !originalSerialNo && !newModel && !newSerialNo) return null;
  const replacedAt = input.transactedAt?.toISOString() ?? null;
  const originalPurchasedAt =
    (input.originalInvoiceDate ?? input.sale?.transactionDate)?.toISOString() ?? null;
  return {
    originalModel,
    originalSerialNo,
    newModel,
    newSerialNo,
    replacedAt,
    originalPurchasedAt,
    firstPurchasedAt: input.firstInvoiceDate?.toISOString() ?? null,
    firstInvoiceNo: input.firstInvoiceNo?.trim() || null,
  };
}
