/**
 * 把仓库根 .env 里的敏感配置批量注入成 Worker secret。
 *
 * 用法（在 apps/gateway 目录下，Node 24 可直接跑 .ts）：
 *   node scripts/put-secrets.ts
 *   node scripts/put-secrets.ts --dry-run   # 只打印将要注入哪些 key，不实际执行
 *
 * 说明：
 *   - 值通过子进程 stdin 传给 `wrangler secret put`，不会出现在命令行参数里，
 *     也就不会进 shell history 或进程列表；脚本本身也不打印任何值。
 *   - 必填项缺失会直接报错退出；R2 五项是阶段 4 才需要的，缺失时静默跳过。
 *   - 需要先 `wrangler login`（或设置 CLOUDFLARE_API_TOKEN）。
 */

import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 必填 secret，缺一个 WordPress 就起不来 */
const REQUIRED_KEYS = [
  'WORDPRESS_DB_HOST',
  'WORDPRESS_DB_USER',
  'WORDPRESS_DB_PASSWORD',
  'WORDPRESS_DB_NAME',
  'WP_HOME',
] as const;

/** R2 媒体相关，阶段 4 才配置，存在才注入 */
const OPTIONAL_KEYS = [
  'ADVMO_CLOUDFLARE_R2_KEY',
  'ADVMO_CLOUDFLARE_R2_SECRET',
  'ADVMO_CLOUDFLARE_R2_BUCKET',
  'ADVMO_CLOUDFLARE_R2_DOMAIN',
  'ADVMO_CLOUDFLARE_R2_ENDPOINT',
] as const;

/**
 * 解析 .env。只支持最常见的 KEY=VALUE 形式：
 * 跳过空行和 # 注释，去掉整体包裹的成对引号，不做变量插值。
 */
export function parseEnvFile(content: string): Map<string, string> {
  const result = new Map<string, string>();

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;

    const separatorIndex = line.indexOf('=');
    if (separatorIndex <= 0) continue;

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    const isQuoted =
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")));
    if (isQuoted) {
      value = value.slice(1, -1);
    }

    result.set(key, value);
  }

  return result;
}

/** 调一次 `wrangler secret put <key>`，值走 stdin，不回显 */
function putSecret(key: string, value: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('pnpm', ['exec', 'wrangler', 'secret', 'put', key], {
      // stdin 由我们写入，stdout/stderr 直通终端方便看 wrangler 的提示
      stdio: ['pipe', 'inherit', 'inherit'],
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`wrangler secret put ${key} 退出码 ${code}`));
      }
    });

    child.stdin.end(value);
  });
}

async function main(): Promise<void> {
  const isDryRun = process.argv.includes('--dry-run');
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const envPath = path.resolve(scriptDir, '../../../.env');

  let content: string;
  try {
    content = await readFile(envPath, 'utf8');
  } catch {
    throw new Error(`读不到 ${envPath}，请先从 .env.example 复制一份并填好真实值`);
  }

  const values = parseEnvFile(content);

  const missing = REQUIRED_KEYS.filter((key) => !values.get(key));
  if (missing.length > 0) {
    throw new Error(`.env 中以下必填项为空：${missing.join(', ')}`);
  }

  const targets: string[] = [...REQUIRED_KEYS];
  for (const key of OPTIONAL_KEYS) {
    if (values.get(key)) {
      targets.push(key);
    } else {
      console.log(`跳过 ${key}（.env 中未配置）`);
    }
  }

  if (isDryRun) {
    console.log(`\n[dry-run] 将注入 ${targets.length} 个 secret：${targets.join(', ')}`);
    return;
  }

  for (const key of targets) {
    console.log(`\n注入 ${key} ...`);
    // 逐个串行执行：wrangler 对同一个 Worker 并发改配置会冲突
    await putSecret(key, values.get(key) as string);
  }

  console.log(`\n完成，共注入 ${targets.length} 个 secret。`);
}

// 作为脚本直接执行时才跑 main，被测试 import 时不执行
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
