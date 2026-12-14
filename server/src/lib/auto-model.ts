// The virtual "auto" model. Clients like Hermes require a non-empty `model`
// field on every request, but LibrePool's whole point is to pick the model
// itself. Requesting this id means "let the router decide" — identical to
// omitting `model` entirely. Shared by the proxy, Responses and Anthropic
// routes (previously copy-pasted in each).
export const AUTO_MODEL_ID = 'auto';

export function isAutoModel(modelId: string | undefined): boolean {
  if (!modelId) return true;
  const lower = modelId.toLowerCase();
  return lower === AUTO_MODEL_ID || lower.startsWith(`${AUTO_MODEL_ID}:`);
}
