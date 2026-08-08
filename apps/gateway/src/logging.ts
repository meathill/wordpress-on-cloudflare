/**
 * 结构化日志。
 *
 * Workers Logs 会把 console.log 的对象参数按字段索引，写成 JSON 才能按
 * event / requestId 检索。这里统一出口，避免各处日志格式不一致。
 */

/** 日志事件名，集中声明避免拼写漂移 */
export type GatewayLogEvent =
  | 'container.start'
  | 'container.stop'
  | 'container.error'
  | 'container.destroyed'
  | 'request.failed'
  | 'cron.success'
  | 'cron.failed';

interface LogFields {
  requestId?: string;
  cron?: string;
  status?: number;
  durationMs?: number;
  error?: string;
}

/** 把任意抛出物转成可读字符串；Error 保留 message，其余走 String() */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return String(error);
}

/** 构造一条结构化日志记录（纯函数，便于单测） */
export function buildLogRecord(
  event: GatewayLogEvent,
  fields: LogFields = {},
  timestamp: string = new Date().toISOString(),
): Record<string, unknown> {
  const record: Record<string, unknown> = { event, timestamp };
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) {
      record[key] = value;
    }
  }
  return record;
}

/** 写一条结构化日志；error 级别事件走 console.error 以便告警筛选 */
export function logEvent(event: GatewayLogEvent, fields: LogFields = {}): void {
  const record = buildLogRecord(event, fields);
  const isFailure = event.endsWith('.error') || event.endsWith('.failed');
  if (isFailure) {
    console.error(JSON.stringify(record));
  } else {
    console.log(JSON.stringify(record));
  }
}
