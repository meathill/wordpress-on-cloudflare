import { describe, expect, it } from 'vitest';
import { buildContainerEnvVars, type ContainerEnvSource } from './container-env.js';

/** 一份最小可用的 Env：只有必填的 secrets，vars 与 R2 全部缺失 */
function makeMinimalEnv(overrides: Partial<ContainerEnvSource> = {}): ContainerEnvSource {
  return {
    WORDPRESS_DB_HOST: 'gateway01.example.prod.aws.tidbcloud.com:4000',
    WORDPRESS_DB_USER: 'wp_user',
    WORDPRESS_DB_PASSWORD: 'secret-password',
    WORDPRESS_DB_NAME: 'wordpress',
    WP_HOME: 'https://shop.example.com',
    ...overrides,
  };
}

describe('buildContainerEnvVars', () => {
  it('原样透传数据库与站点配置', () => {
    const envVars = buildContainerEnvVars(makeMinimalEnv());

    expect(envVars.WORDPRESS_DB_HOST).toBe('gateway01.example.prod.aws.tidbcloud.com:4000');
    expect(envVars.WORDPRESS_DB_USER).toBe('wp_user');
    expect(envVars.WORDPRESS_DB_PASSWORD).toBe('secret-password');
    expect(envVars.WORDPRESS_DB_NAME).toBe('wordpress');
    expect(envVars.WP_HOME).toBe('https://shop.example.com');
  });

  it('vars 缺失时套用与本地一致的默认值', () => {
    const envVars = buildContainerEnvVars(makeMinimalEnv());

    expect(envVars.WORDPRESS_DB_COLLATE).toBe('utf8mb4_general_ci');
    expect(envVars.WP_DB_SSL).toBe('1');
    expect(envVars.WP_DISABLE_CRON).toBe('1');
    expect(envVars.WP_DISALLOW_FILE_MODS).toBe('1');
  });

  it('vars 显式配置时以配置为准', () => {
    const envVars = buildContainerEnvVars(
      makeMinimalEnv({
        WORDPRESS_DB_COLLATE: 'utf8mb4_unicode_ci',
        WP_DB_SSL: '0',
        WP_DISABLE_CRON: '0',
        WP_DISALLOW_FILE_MODS: '0',
      }),
    );

    expect(envVars.WORDPRESS_DB_COLLATE).toBe('utf8mb4_unicode_ci');
    // '0' 是有意义的取值，不能被空串兜底逻辑吃掉
    expect(envVars.WP_DB_SSL).toBe('0');
    expect(envVars.WP_DISABLE_CRON).toBe('0');
    expect(envVars.WP_DISALLOW_FILE_MODS).toBe('0');
  });

  // 回归：secret 未注入时，值为 undefined 的键会被库原样塞进 startConfig.env，
  // 导致容器在 Cloudflare 上启动数秒即退出。任何情况下返回值都不能含 undefined。
  it('secrets 全缺失时只返回 vars 兜底项', () => {
    const envVars = buildContainerEnvVars({});

    expect(envVars).toEqual({
      WORDPRESS_DB_COLLATE: 'utf8mb4_general_ci',
      WP_DB_SSL: '1',
      WP_DISABLE_CRON: '1',
      WP_DISALLOW_FILE_MODS: '1',
    });
  });

  it('secrets 全缺失时返回对象里没有任何 undefined 值', () => {
    const envVars = buildContainerEnvVars({});

    expect(Object.values(envVars).every((value) => typeof value === 'string')).toBe(true);
    for (const key of ['WORDPRESS_DB_HOST', 'WORDPRESS_DB_USER', 'WP_HOME']) {
      expect(envVars).not.toHaveProperty(key);
    }
  });

  it('secrets 部分缺失时只传已注入的那几个', () => {
    const envVars = buildContainerEnvVars({
      WORDPRESS_DB_HOST: 'db.example.com:4000',
      WP_HOME: 'https://shop.example.com',
    });

    expect(envVars.WORDPRESS_DB_HOST).toBe('db.example.com:4000');
    expect(envVars.WP_HOME).toBe('https://shop.example.com');
    expect(envVars).not.toHaveProperty('WORDPRESS_DB_USER');
    expect(envVars).not.toHaveProperty('WORDPRESS_DB_PASSWORD');
    expect(envVars).not.toHaveProperty('WORDPRESS_DB_NAME');
  });

  it('secret 为空串时视为未注入，不传给容器', () => {
    const envVars = buildContainerEnvVars(makeMinimalEnv({ WP_HOME: '', WORDPRESS_DB_USER: '' }));

    expect(envVars).not.toHaveProperty('WP_HOME');
    expect(envVars).not.toHaveProperty('WORDPRESS_DB_USER');
    expect(envVars.WORDPRESS_DB_HOST).toBe('gateway01.example.prod.aws.tidbcloud.com:4000');
  });

  it('未配置 R2 时完全不传 ADVMO_* 变量', () => {
    const envVars = buildContainerEnvVars(makeMinimalEnv());

    const advmoKeys = Object.keys(envVars).filter((key) => key.startsWith('ADVMO_'));
    expect(advmoKeys).toEqual([]);
  });

  it('配置 R2 后透传全部 ADVMO_* 变量', () => {
    const envVars = buildContainerEnvVars(
      makeMinimalEnv({
        ADVMO_CLOUDFLARE_R2_KEY: 'r2-key',
        ADVMO_CLOUDFLARE_R2_SECRET: 'r2-secret',
        ADVMO_CLOUDFLARE_R2_BUCKET: 'media',
        ADVMO_CLOUDFLARE_R2_DOMAIN: 'https://media.example.com',
        ADVMO_CLOUDFLARE_R2_ENDPOINT: 'https://acc.r2.cloudflarestorage.com',
      }),
    );

    expect(envVars.ADVMO_CLOUDFLARE_R2_KEY).toBe('r2-key');
    expect(envVars.ADVMO_CLOUDFLARE_R2_SECRET).toBe('r2-secret');
    expect(envVars.ADVMO_CLOUDFLARE_R2_BUCKET).toBe('media');
    expect(envVars.ADVMO_CLOUDFLARE_R2_DOMAIN).toBe('https://media.example.com');
    expect(envVars.ADVMO_CLOUDFLARE_R2_ENDPOINT).toBe('https://acc.r2.cloudflarestorage.com');
  });

  it('R2 变量为空串时视为未配置，不传给容器', () => {
    const envVars = buildContainerEnvVars(
      makeMinimalEnv({
        ADVMO_CLOUDFLARE_R2_KEY: '',
        ADVMO_CLOUDFLARE_R2_BUCKET: 'media',
      }),
    );

    expect(envVars).not.toHaveProperty('ADVMO_CLOUDFLARE_R2_KEY');
    expect(envVars.ADVMO_CLOUDFLARE_R2_BUCKET).toBe('media');
  });

  it('部分配置 R2 时只传已配置的项，不补空串', () => {
    const envVars = buildContainerEnvVars(makeMinimalEnv({ ADVMO_CLOUDFLARE_R2_BUCKET: 'media' }));

    expect(Object.keys(envVars).filter((key) => key.startsWith('ADVMO_'))).toEqual([
      'ADVMO_CLOUDFLARE_R2_BUCKET',
    ]);
  });
});
