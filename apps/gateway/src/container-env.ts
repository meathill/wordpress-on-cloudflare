/**
 * 容器环境变量映射。
 *
 * Worker 侧的 secrets / vars 需要原样传给容器里的 WordPress —— 镜像的
 * WORDPRESS_CONFIG_EXTRA 完全靠 getenv() 驱动行为，所以这里的键名必须和
 * Dockerfile 里读取的键名严格一致。
 *
 * 这一层刻意写成纯函数，不依赖 Container / Durable Object 运行时，
 * 方便直接单测（尤其是各类变量缺失时的降级行为）。
 */

/**
 * 通过 `wrangler secret put` 注入的敏感配置。
 *
 * `wrangler types` 只能从 wrangler.jsonc 推导出 vars 和 bindings，感知不到 secret，
 * 所以这些字段由 src/env.d.ts 手动合并进全局 Env 接口。
 * 增删 secret 时，这里、src/env.d.ts 和 scripts/put-secrets.ts 要同步改。
 *
 * 全部声明为可选：secret 没 put 过时运行期就是 undefined，类型上装作必有
 * 只会把「忘了注入」这种真实故障藏到运行期（见下方 buildContainerEnvVars 注释）。
 */
export interface GatewaySecrets {
  WORDPRESS_DB_HOST?: string;
  WORDPRESS_DB_USER?: string;
  WORDPRESS_DB_PASSWORD?: string;
  WORDPRESS_DB_NAME?: string;
  WP_HOME?: string;

  /** Advanced Media Offloader 对接 R2 用的配置，阶段 4 才会配置 */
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

/** WORDPRESS_DB_COLLATE 未配置时的兜底值，与本地 docker-compose 保持一致 */
const DEFAULT_DB_COLLATE = 'utf8mb4_general_ci';

/** 全部来自 secret 的键，一律「有值才传」 */
const SECRET_KEYS = [
  'WORDPRESS_DB_HOST',
  'WORDPRESS_DB_USER',
  'WORDPRESS_DB_PASSWORD',
  'WORDPRESS_DB_NAME',
  'WP_HOME',
  'ADVMO_CLOUDFLARE_R2_KEY',
  'ADVMO_CLOUDFLARE_R2_SECRET',
  'ADVMO_CLOUDFLARE_R2_BUCKET',
  'ADVMO_CLOUDFLARE_R2_DOMAIN',
  'ADVMO_CLOUDFLARE_R2_ENDPOINT',
] as const satisfies readonly (keyof GatewaySecrets)[];

/**
 * 把 Worker 的 secrets / vars 映射成容器的环境变量。
 *
 * 所有 secret 一律「有值才传」：undefined 和空串都不放进返回对象。
 *
 * 这不是洁癖，是线上事故的修复。返回对象会被 @cloudflare/containers 原样塞进
 * `startConfig.env` 交给 workerd 的 `container.start()`，值为 undefined 的键
 * 会让容器在 Cloudflare 上启动后数秒即退出（本地同一个 amd64 镜像只传已定义
 * 变量则稳定运行）。表现是 startAndWaitForPorts 之后 fetch 抛
 * "The container is not running"，而 DO 日志里只有 container.stop，极难排查。
 *
 * 另一半原因是镜像侧本来就按「有没有」判断：WORDPRESS_CONFIG_EXTRA 里是
 * `if (getenv('X'))`，传空串和不传等价。
 *
 * 结果是完全没有 secret 时容器也能起来：Apache/PHP 存活、health.php 可用，
 * 只是 WordPress 连不上数据库——这正是我们要的降级姿态，而不是整个容器起不来。
 */
export function buildContainerEnvVars(env: ContainerEnvSource): Record<string, string> {
  // vars 都有兜底默认值，必定非空，可以直接写入
  const envVars: Record<string, string> = {
    WORDPRESS_DB_COLLATE: env.WORDPRESS_DB_COLLATE || DEFAULT_DB_COLLATE,
    WP_DB_SSL: env.WP_DB_SSL || '1',
    WP_DISABLE_CRON: env.WP_DISABLE_CRON || '1',
    WP_DISALLOW_FILE_MODS: env.WP_DISALLOW_FILE_MODS || '1',
  };

  for (const key of SECRET_KEYS) {
    const value = env[key];
    if (value) {
      envVars[key] = value;
    }
  }

  return envVars;
}
