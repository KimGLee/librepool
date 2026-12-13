import type { KeyValidationResult } from './base.js';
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

  override validateKey(apiKey: string, quotaContext?: QuotaObservationContext): Promise<KeyValidationResult> {
    return this.validateKeyRequiresModelList(apiKey, quotaContext);
  }
}
