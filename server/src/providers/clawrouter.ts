import { providerHttpError, type KeyValidationResult } from './base.js';
import { OpenAICompatProvider } from './openai-compat.js';
import type { QuotaObservationContext } from '../services/provider-quota.js';

export const CLAWROUTER_BASE_URL = 'http://127.0.0.1:8402/v1';

/**
 * BlockRun ClawRouter, the LOCAL smart-routing proxy — deliberately NOT the
 * direct api.blockrun.ai/v1 gateway (see blockrun.ts). ClawRouter runs on
 * the operator's own machine (`npx @blockrun/xclawrouter`, port 8402) and
 * routes aliases such as `blockrun/auto` and `free/<model>` itself, so the
 * direct lane's exact-model identity guard must NOT apply here: an `auto`
 * response naming the model ClawRouter picked is the contract, not a
 * substitution. The stored credential is the documented dummy client key
 * `x402`; ClawRouter holds any real BLOCKRUN_API_KEY (or x402 wallet) itself.
 */
export class ClawRouterProvider extends OpenAICompatProvider {
  constructor() {
    super({ platform: 'clawrouter', name: 'ClawRouter (local)', baseUrl: CLAWROUTER_BASE_URL });
  }

  // Any JSON-speaking service squatting on :8402 must not mark the key
  // healthy: require an actual OpenAI-style model list.
  override async validateKey(apiKey: string, quotaContext?: QuotaObservationContext): Promise<KeyValidationResult> {
    const res = await this.fetchCatalogEndpoint(this.modelsUrl, apiKey, quotaContext);
    if (!res.ok && ![401, 403].includes(res.status)) {
      throw providerHttpError(res, `${this.name} key validation is temporarily inconclusive`);
    }
    if (!res.ok) return this.validationResult(res);
    const body = await res.json().catch(() => null) as { data?: unknown } | null;
    if (!Array.isArray(body?.data)) {
      throw providerHttpError(res, `${this.name} /models did not return a model list`);
    }
    return true;
  }
}
