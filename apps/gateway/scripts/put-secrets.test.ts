import { describe, expect, it } from 'vitest';
import { parseEnvFile } from './put-secrets.js';

describe('parseEnvFile', () => {
  it('解析基本的 KEY=VALUE', () => {
    const values = parseEnvFile('WORDPRESS_DB_USER=wp_user\nWORDPRESS_DB_NAME=wordpress\n');

    expect(values.get('WORDPRESS_DB_USER')).toBe('wp_user');
    expect(values.get('WORDPRESS_DB_NAME')).toBe('wordpress');
  });

  it('跳过空行与注释', () => {
    const values = parseEnvFile('# 数据库\n\nWP_HOME=https://shop.example.com\n');

    expect(values.size).toBe(1);
    expect(values.get('WP_HOME')).toBe('https://shop.example.com');
  });

  it('去掉成对包裹的引号', () => {
    const values = parseEnvFile(`A="双引号"\nB='单引号'\n`);

    expect(values.get('A')).toBe('双引号');
    expect(values.get('B')).toBe('单引号');
  });

  it('保留值内部的等号，密码里常见', () => {
    const values = parseEnvFile('WORDPRESS_DB_PASSWORD=p@ss=w0rd==\n');

    expect(values.get('WORDPRESS_DB_PASSWORD')).toBe('p@ss=w0rd==');
  });

  it('保留未配对的引号，避免把值改错', () => {
    const values = parseEnvFile(`A="半个引号\n`);

    expect(values.get('A')).toBe('"半个引号');
  });

  it('空值会被解析成空串，供调用方判定为未配置', () => {
    const values = parseEnvFile('ADVMO_CLOUDFLARE_R2_KEY=\n');

    expect(values.get('ADVMO_CLOUDFLARE_R2_KEY')).toBe('');
  });

  it('忽略没有等号或以等号开头的畸形行', () => {
    const values = parseEnvFile('JUST_A_WORD\n=novalue\nOK=1\n');

    expect(values.size).toBe(1);
    expect(values.get('OK')).toBe('1');
  });
});
