import { Container } from '@cloudflare/containers';
import { buildContainerEnvVars } from './container-env.js';
import { describeError, logEvent } from './logging.js';

/**
 * 运行 WordPress 的 Container。
 *
 * 单写实例架构：全站只用一个固定逻辑 ID 的实例（见 index.ts 的
 * WORDPRESS_INSTANCE_NAME），wrangler.jsonc 里 max_instances 也锁成 1。
 */
export class WordPressContainer extends Container<Env> {
  /** 镜像里 Apache 监听 80 端口 */
  override defaultPort = 80;

  /**
   * 10 分钟无请求后休眠。WordPress 冷启动要重新拉起 Apache + PHP，
   * 太短会让低流量站点每次访问都吃冷启动；太长则一直计费。
   */
  override sleepAfter = '10m';

  /**
   * 健康检查走镜像里的 health.php。这里用无参形式（只检查 PHP 存活），
   * 不用 ?db=1：数据库短暂不可用时不应该判定容器本身已死并触发重启。
   */
  override pingEndpoint = '/health.php';

  /** 从 Worker 的 secrets / vars 映射出容器环境变量 */
  override envVars = buildContainerEnvVars(this.env);

  override onStart(): void {
    logEvent('container.start');
  }

  override onStop(): void {
    logEvent('container.stop');
  }

  override onError(error: unknown): void {
    logEvent('container.error', { error: describeError(error) });
  }
}
