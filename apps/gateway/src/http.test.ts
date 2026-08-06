import { describe, expect, it } from 'vitest';
import {
  buildCronRequestUrl,
  buildServiceUnavailableResponse,
  RETRY_AFTER_SECONDS,
  resolveRequestId,
} from './http.js';

describe('resolveRequestId', () => {
  it('优先使用 cf-ray，便于和 Cloudflare 侧日志对账', () => {
    const request = new Request('https://shop.example.com/', {
      headers: { 'cf-ray': '8f2c1d4e5a6b7c8d-SJC' },
    });

    expect(resolveRequestId(request)).toBe('8f2c1d4e5a6b7c8d-SJC');
  });

  it('没有 cf-ray 时回退到随机 UUID', () => {
    const request = new Request('https://shop.example.com/');
    const requestId = resolveRequestId(request);

    expect(requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it('每次回退生成的 ID 互不相同', () => {
    const makeId = () => resolveRequestId(new Request('https://shop.example.com/'));
    expect(makeId()).not.toBe(makeId());
  });
});

describe('buildCronRequestUrl', () => {
  it('指向 wp-cron.php 并带上 doing_wp_cron 参数', () => {
    const url = new URL(buildCronRequestUrl());

    expect(url.pathname).toBe('/wp-cron.php');
    expect(url.searchParams.has('doing_wp_cron')).toBe(true);
  });
});

describe('buildServiceUnavailableResponse', () => {
  it('返回 503 与 Retry-After，提示客户端稍后重试', () => {
    const response = buildServiceUnavailableResponse('req-1');

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe(String(RETRY_AFTER_SECONDS));
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toContain('text/html');
  });

  it('把请求编号同时放进响应头和页面正文', async () => {
    const response = buildServiceUnavailableResponse('req-abc');

    expect(response.headers.get('x-request-id')).toBe('req-abc');
    await expect(response.text()).resolves.toContain('req-abc');
  });

  it('转义请求编号，避免请求头把标签注入页面', async () => {
    const response = buildServiceUnavailableResponse('<img src=x onerror=alert(1)>');
    const body = await response.text();

    expect(body).not.toContain('<img');
    expect(body).toContain('&lt;img');
  });
});
