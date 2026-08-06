/**
 * 容器环境变量映射。
 *
 * Worker 侧的 secrets / vars 需要原样传给容器里的 WordPress —— 镜像的
 * WORDPRESS_CONFIG_EXTRA 完全靠 getenv() 驱动行为，所以这里的键名必须和
 * Dockerfile 里读取的键名严格一致。
 *
 * 这一层刻意写成纯函数，不依赖 Container / Durable Object 运行时，
 * 方便直接单测（尤其是 R2 系列变量缺失时的降级行为）。
 */

/**
 * 通过 `wrangler secret put` 注入的敏感配置。
 *
 * `wrangler types` 只能从 wrangler.jsonc 推导出 vars 和 bindings，感知不到 secret，
 * 所以这些字段由 src/env.d.ts 手动合并进全局 Env 接口。
 * 增删 secret 时，这里、src/env.d.ts 和 scripts/put-secrets.ts 要同步改。
 */
export interface GatewaySecrets {
  WORDPRESS_DB_HOST: string;
  WORDPRESS_DB_USER: string;
  WORDPRESS_DB_PASSWORD: string;
  WORDPRESS_DB_NAME: string;
  WP_HOME: string;

  /**
   * Advanced Media Offloader 对接 R2 用的配置，阶段 4 才会配置。
   * 未配置时这些 secret 根本不存在，所以全部可选。
   */
  ADVMO_CLOUDFLARE_R2_KEY?: string;
  ADVMO_CLOUDFLARE_R2_SECRET?: string;
  ADVMO_CLOUDFLARE_R2_BUCKET?: string;
  ADVMO_CLOUDFLARE_R2_DOMAIN?: string;
  ADVMO_CLOUDFLARE_R2_ENDPOINT?: string;
}

/** wrangler.jsonc vars 里的非敏感开关，运行期都是字符串 */
interface GatewayConfigVars {
  WORDPRESS_DB_COLLATE: string;
  WP_DB_SSL: string;
  WP_DISABLE_CRON: string;
  WP_DISALLOW_FILE_MODS: string;
}

/** buildContainerEnvVars 需要的输入，比完整的 Worker Env 更窄，便于测试 */
export type ContainerEnvSource = GatewaySecrets & Partial<GatewayConfigVars>;

/** 与 GatewaySecrets 中可选的 R2 字段对应 */
type OptionalMediaEnv = Pick<
  GatewaySecrets,
  | 'ADVMO_CLOUDFLARE_R2_KEY'
  | 'ADVMO_CLOUDFLARE_R2_SECRET'
  | 'ADVMO_CLOUDFLARE_R2_BUCKET'
  | 'ADVMO_CLOUDFLARE_R2_DOMAIN'
  | 'ADVMO_CLOUDFLARE_R2_ENDPOINT'
>;

/** WORDPRESS_DB_COLLATE 未配置时的兜底值，与本地 docker-compose 保持一致 */
const DEFAULT_DB_COLLATE = 'utf8mb4_general_ci';

/** 阶段 4 才配置的 R2 变量，缺失或空串时不传给容器 */
const OPTIONAL_MEDIA_KEYS = [
  'ADVMO_CLOUDFLARE_R2_KEY',
  'ADVMO_CLOUDFLARE_R2_SECRET',
  'ADVMO_CLOUDFLARE_R2_BUCKET',
  'ADVMO_CLOUDFLARE_R2_DOMAIN',
  'ADVMO_CLOUDFLARE_R2_ENDPOINT',
] as const satisfies readonly (keyof OptionalMediaEnv)[];

/**
 * 把 Worker 的 secrets / vars 映射成容器的环境变量。
 *
 * R2 系列变量采用「有才传」策略：镜像里是 `if (getenv(...))` 判断，
 * 传空串和不传等价，但不传更干净，也避免把空配置写进容器进程环境。
 */
export function buildContainerEnvVars(env: ContainerEnvSource): Record<string, string> {
  const envVars: Record<string, string> = {
    WORDPRESS_DB_HOST: env.WORDPRESS_DB_HOST,
    WORDPRESS_DB_USER: env.WORDPRESS_DB_USER,
    WORDPRESS_DB_PASSWORD: env.WORDPRESS_DB_PASSWORD,
    WORDPRESS_DB_NAME: env.WORDPRESS_DB_NAME,
    WORDPRESS_DB_COLLATE: env.WORDPRESS_DB_COLLATE || DEFAULT_DB_COLLATE,
    WP_HOME: env.WP_HOME,
    WP_DB_SSL: env.WP_DB_SSL || '1',
    WP_DISABLE_CRON: env.WP_DISABLE_CRON || '1',
    WP_DISALLOW_FILE_MODS: env.WP_DISALLOW_FILE_MODS || '1',
  };

  for (const key of OPTIONAL_MEDIA_KEYS) {
    const value = env[key];
    if (value) {
      envVars[key] = value;
    }
  }

  return envVars;
}
