/** "SKU · Name" for model pickers, or the name when the model has no SKU. */
export function modelOptionLabel(model: { skuCode: string | null; name: string }): string {
  return model.skuCode ? `${model.skuCode} · ${model.name}` : model.name;
}
