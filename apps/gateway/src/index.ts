import { buildCronRequestUrl, buildServiceUnavailableResponse, resolveRequestId } from './http.js';
import { describeError, logEvent } from './logging.js';
import { WordPressContainer } from './wordpress-container.js';

export { WordPressContainer };

/**
 * 单写实例架构：全站请求都路由到同一个固定逻辑 ID 的容器实例。
 * WordPress 会写数据库和本地临时文件，多实例并存会互相踩踏。
 */
const WORDPRESS_INSTANCE_NAME = 'wordpress-main';

/** 取到那个唯一的 WordPress 容器实例 */
function getWordPressContainer(env: Env): DurableObjectStub<WordPressContainer> {
  return env.WORDPRESS.getByName(WORDPRESS_INSTANCE_NAME);
}

/**
 * 【临时】强制销毁容器实例的管理入口，用于滚动发布被僵尸实例卡住时解锁
 *（见 DEV_NOTE「PID1 对 SIGTERM 免疫」条目）。路径含随机 token 防误触，
 * 阶段 6 收尾时移除。
 */
const ADMIN_DESTROY_PATH = '/__woc-admin-c13bbf63ca816484/destroy-container';

/** 把访客请求转发给容器；容器起不来时降级成 503 提示页 */
async function handleFetch(request: Request, env: Env): Promise<Response> {
  const requestId = resolveRequestId(request);
  const startedAt = Date.now();

  if (new URL(request.url).pathname === ADMIN_DESTROY_PATH) {
    const container = getWordPressContainer(env);
    await container.destroy();
    logEvent('container.destroyed', { requestId });
    return new Response('container destroyed\n');
  }

  try {
    const container = getWordPressContainer(env);
    // 必须等端口就绪再转发，否则容器进程刚起来但 Apache 还没 listen，会 connection refused
    await container.startAndWaitForPorts();
    // 用 fetch 而不是 containerFetch：前者支持 WebSocket 升级
    return await container.fetch(request);
  } catch (error) {
    logEvent('request.failed', {
      requestId,
      durationMs: Date.now() - startedAt,
      error: describeError(error),
    });
    return buildServiceUnavailableResponse(requestId);
  }
}

/** Cron 触发：唤醒容器并执行一次 wp-cron.php */
async function handleScheduled(event: ScheduledController, env: Env): Promise<void> {
  const startedAt = Date.now();

  try {
    const container = getWordPressContainer(env);
    await container.startAndWaitForPorts();
    const response = await container.fetch(buildCronRequestUrl());

    // wp-cron.php 正常结束会返回 200，非 2xx 说明 PHP 侧出了问题，需要留痕
    if (!response.ok) {
      logEvent('cron.failed', {
        cron: event.cron,
        status: response.status,
        durationMs: Date.now() - startedAt,
      });
      return;
    }

    logEvent('cron.success', {
      cron: event.cron,
      status: response.status,
      durationMs: Date.now() - startedAt,
    });
  } catch (error) {
    // 定时任务失败不抛出：抛出只会变成一条无结构的平台错误，反而丢掉上下文
    logEvent('cron.failed', {
      cron: event.cron,
      durationMs: Date.now() - startedAt,
      error: describeError(error),
    });
  }
}

export default {
  fetch: handleFetch,
  scheduled: handleScheduled,
} satisfies ExportedHandler<Env>;
