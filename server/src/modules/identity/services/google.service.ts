import { googleProvider } from '../providers/google.provider.js';
import type { customerService } from './customer.service.js';

export function googleService(customer: ReturnType<typeof customerService>) {
  const provider = googleProvider();
  return {
    enabled: provider.enabled,
    webOrigin: provider.webOrigin,
    start: () => provider.start(),
    async complete(state: string, binding: string, code: string) {
      const claims = await provider.complete(state, binding, code);
      return customer.googleLogin(claims.sub, claims.email);
    },
  };
}
