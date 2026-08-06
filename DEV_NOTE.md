# DEV_NOTE - 开发笔记

本文档记录需要长期关注的架构决策、踩过的坑，以及项目积累的基建知识。定期 review，作为日常知识储备。

## 架构决策

- **Cloudflare Containers 需要 Workers Paid 计划**：部署 WordPress 容器前需确认账号已升级到 Workers Paid，否则 Containers 功能不可用。
- **镜像基底固定官方 `wordpress:apache` tag**：不使用 `latest`，避免基础镜像升级导致的不可控变更；升级需显式修改 Dockerfile 中的 tag 并测试。
- **插件固化进镜像，禁止在线安装**：所有必装插件（WooCommerce、Advanced Media Offloader、TiDB Compatibility 等）在构建镜像时下载并打包，运行时不允许通过 wp-admin 在线安装/更新插件，保证容器可重复构建、可回滚。
- **DB 配置全 env 化**：`WORDPRESS_DB_HOST` / `WORDPRESS_DB_USER` / `WORDPRESS_DB_PASSWORD` / `WORDPRESS_DB_NAME` / `WP_DB_SSL` 等全部通过环境变量注入，便于在本地 MySQL 和 TiDB Cloud Serverless 之间无缝切换。
- **R2 媒体插件选择 Advanced Media Offloader**：WP Offload Media 不支持自定义 S3 endpoint，无法对接 R2；Advanced Media Offloader 支持自定义 endpoint，因此选用后者。
- **TiDB 需要 TLS + PingCAP TiDB Compatibility 插件**：TiDB Cloud Serverless 强制要求 TLS 连接；WordPress/WooCommerce 部分查询使用 `SQL_CALC_FOUND_ROWS` 等 MySQL 专有语法，需要 PingCAP 提供的 TiDB Compatibility 插件做兼容处理。

## 踩坑记录

- **全新安装后 `/wp-json/*` 返回 404**：WordPress 默认使用「朴素」永久链接，REST API 路由不生效（`?rest_route=/...` 可用）。解决：安装后执行 `wp rewrite structure '/%postname%/' --hard`。生产环境初始化时不要遗漏这一步。
- **`DB_COLLATE` 不能放进 `WORDPRESS_CONFIG_EXTRA`**：官方 wp-config-docker.php 在 eval 之前已无条件 define，重复 define 只会产生 warning 且不生效。应使用镜像原生的 `WORDPRESS_DB_COLLATE` 环境变量。
- **官方 WordPress 镜像的 ENTRYPOINT 在 Cloudflare Containers 上启动即死**：`docker-entrypoint.sh` 直接作 PID1 时，容器在 Firecracker 上启动后数秒退出（`startAndWaitForPorts` 端口探测撞上已停止的容器，Worker 侧表现为 fetch 抛 "The container is not running"），本地 Docker、QEMU 跑 amd64 镜像、`wrangler dev` 均无法复现。对照实验（新 digest + 官方 ENTRYPOINT 仍死；bash 包装则稳定）排除镜像推送损坏。解决：Dockerfile 里 `ENTRYPOINT []` + `CMD bash -c "docker-entrypoint.sh apache2-foreground 2>&1 | tee /tmp/boot.log; ..."`，bash 作为 PID1。平台侧机制未知，Containers 出 GA 后可回归验证。
- **排障技巧：容器 stdout 拿不到时的「黑匣子」**：临时把 CMD 包装成 `entrypoint | tee /tmp/boot.log; php -S 0.0.0.0:80 -t /tmp`——entrypoint 崩溃后由 php -S 接管 80 端口，通过 Worker 直接 curl `/boot.log` 读崩溃现场，不需要任何平台日志权限。
- **`biome.json` 是严格 JSON，不能写 `//` 注释**：写了注释会导致配置解析失败，而 biome **不会报错退出**，是静默回落到默认风格（tab 缩进 + 双引号），一次 `biome check --write` 就会把全仓库重新格式化。需要注释请改用 `biome.jsonc`。

## 基建知识

- **本地冷启动参考值**：官方镜像 entrypoint 把 /usr/src/wordpress 同步到 /var/www/html 后，本机从容器启动到 80 端口可响应约 1.2s（Apple Silicon，本地镜像），远低于 Cloudflare `startAndWaitForPorts` 的 20s 窗口；生产实测待阶段 2。
- **容器内临时 wp-cli**：`docker compose exec wordpress` 下载 wp-cli.phar 后可用 `php wp-cli.phar --allow-root --path=/var/www/html ...` 执行插件激活、rewrite 等操作，无需把 wp-cli 打进镜像。
- **Worker 类型走 `wrangler types` 生成**：`pnpm --filter @woc/gateway run cf-typegen` 生成 `worker-configuration.d.ts`（已提交，改完 wrangler.jsonc 要重新生成）。它只能从 wrangler.jsonc 推导 vars 和 bindings，**感知不到 secret**，所以 secret 的类型手写在 `src/env.d.ts` 里，通过 `declare global` 接口声明合并叠加到全局 `Env` 上。该生成文件已在 biome 的 includes 里排除，不参与格式化和 lint。
- **gateway 拆两份 tsconfig**：`tsconfig.json` 管 `src/`（Workers 运行时类型），`tsconfig.scripts.json` 管 `scripts/`（Node 类型）。两套全局类型（`process` vs Workers 的 `fetch`/`crypto`）混在同一个 program 里会互相冲突，所以 `typecheck` 串行跑两次 tsc。
- **`wrangler deploy --dry-run` 会真的构建镜像**：需要本机 Docker 在跑，但不需要登录 Cloudflare、也不会上传任何东西。它能一并验证 `image` 路径和 `image_build_context` 是否正确（Dockerfile 里的 `COPY` 能否找到文件），是改完容器配置后最省事的自检手段。
