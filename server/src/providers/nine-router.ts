import { providerHttpError, type KeyValidationResult } from './base.js';
import { OpenAICompatProvider } from './openai-compat.js';
import type { QuotaObservationContext } from '../services/provider-quota.js';

export const NINE_ROUTER_BASE_URL = 'http://127.0.0.1:20128/v1';

/**
 * 9Router, the LOCAL smart-routing proxy — deliberately NOT the remote
 * api.router9.com gateway (see router9.ts). 9Router runs on the operator's
 * own machine (`9router`, port 20128; dashboard at /dashboard) and routes
 * `<prefix>/<model>` ids (kr/, cc/, glm/, ...) and user-defined combos
 * itself, so no exact-model identity guard applies: a combo response naming
 * the member that served it is the contract. The stored credential is the
 * operator's own 9Router dashboard API key.
 */
export class NineRouterProvider extends OpenAICompatProvider {
  constructor() {
    super({ platform: '9router', name: '9Router (local)', baseUrl: NINE_ROUTER_BASE_URL });
  }

  // Any JSON-speaking service squatting on :20128 must not mark the key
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
