/**
 * 请求转发与错误响应相关的纯逻辑，独立出来便于单测。
 */

/** 容器不可用时建议客户端等待的秒数，与容器冷启动量级对齐 */
export const RETRY_AFTER_SECONDS = 30;

/**
 * 取一个可用于串联日志的请求 ID。
 * 优先用 Cloudflare 的 cf-ray（能和 Cloudflare 侧日志对上），没有再自己生成。
 */
export function resolveRequestId(request: Request): string {
  return request.headers.get('cf-ray') ?? crypto.randomUUID();
}

/**
 * 构造唤醒容器执行 wp-cron.php 的 URL。
 * 主机名对容器内的 Apache 没有意义（请求直接投递到容器），用固定占位主机即可。
 */
export function buildCronRequestUrl(): string {
  return 'http://container/wp-cron.php?doing_wp_cron';
}

/** 容器不可用时返回给访客的简易中文提示页 */
export function buildServiceUnavailableResponse(requestId: string): Response {
  const body = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>服务暂时不可用</title>
</head>
<body>
<h1>服务暂时不可用</h1>
<p>站点正在启动中，请稍后几秒钟再刷新页面。</p>
<p>如果问题持续存在，请联系站点管理员并提供以下编号。</p>
<p>请求编号：${escapeHtml(requestId)}</p>
</body>
</html>
`;

  return new Response(body, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'retry-after': String(RETRY_AFTER_SECONDS),
      'cache-control': 'no-store',
      'x-request-id': requestId,
    },
  });
}

/** 最小化 HTML 转义，请求 ID 来自请求头，不能直接拼进页面 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
