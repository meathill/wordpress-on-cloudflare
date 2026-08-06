import { describe, expect, it } from 'vitest';
import { buildLogRecord, describeError } from './logging.js';

describe('describeError', () => {
  it('Error 保留类型与 message', () => {
    expect(describeError(new TypeError('port not ready'))).toBe('TypeError: port not ready');
  });

  it('非 Error 抛出物也能转成可读字符串', () => {
    expect(describeError('boom')).toBe('boom');
    expect(describeError(undefined)).toBe('undefined');
  });
});

describe('buildLogRecord', () => {
  it('固定带上事件名与时间戳', () => {
    const record = buildLogRecord('cron.success', {}, '2026-08-06T00:00:00.000Z');

    expect(record).toEqual({
      event: 'cron.success',
      timestamp: '2026-08-06T00:00:00.000Z',
    });
  });

  it('合并附加字段', () => {
    const record = buildLogRecord(
      'request.failed',
      { requestId: 'req-1', durationMs: 42, error: 'Error: nope' },
      '2026-08-06T00:00:00.000Z',
    );

    expect(record.requestId).toBe('req-1');
    expect(record.durationMs).toBe(42);
    expect(record.error).toBe('Error: nope');
  });

  it('省略未提供的字段，避免日志里出现一堆 undefined', () => {
    const record = buildLogRecord('cron.failed', {
      cron: '0 * * * *',
      status: undefined,
    });

    expect(record).not.toHaveProperty('status');
    expect(record.cron).toBe('0 * * * *');
  });

  it('结果可被 JSON 序列化，Workers Logs 才能按字段索引', () => {
    const record = buildLogRecord('container.error', { error: 'Error: boom' });

    expect(() => JSON.stringify(record)).not.toThrow();
    expect(JSON.parse(JSON.stringify(record)).event).toBe('container.error');
  });
});
