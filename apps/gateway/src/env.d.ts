/**
 * 把 secrets 合并进 `wrangler types` 生成的全局 Env 接口。
 *
 * worker-configuration.d.ts 是自动生成的（`pnpm run cf-typegen`），
 * 每次改 wrangler.jsonc 都会被覆盖，所以手写的 secret 类型必须放在这里，
 * 通过接口声明合并叠加上去。
 */
import type { GatewaySecrets } from './container-env.js';

declare global {
  interface Env extends GatewaySecrets {}

  namespace Cloudflare {
    interface Env extends GatewaySecrets {}
  }
}
