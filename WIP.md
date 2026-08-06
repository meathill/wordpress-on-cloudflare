# WIP - 开发计划

当前进度：**阶段 2 gateway Worker + Cloudflare Containers（代码与配置已完成，待部署验证）**

## 阶段 0：仓库初始化

- [x] 创建 pnpm workspace 骨架（`pnpm-workspace.yaml` + 根 `package.json`）
- [x] 配置 biome（format / lint）
- [x] 配置 `.gitignore`、`.env.example`
- [x] 创建 `apps/wordpress`、`apps/gateway`、`apps/storefront`、`docs` 目录骨架
- [x] 编写 README.md、WIP.md、DEV_NOTE.md
- [x] `pnpm install` / `pnpm run lint` 验证通过，提交初始化 commit

## 阶段 1：WordPress 镜像 + 本地 docker-compose

- [x] 编写 `apps/wordpress/Dockerfile`（基于官方 `wordpress:7.0.2-php8.3-apache` 固定 tag）
- [x] 固化必装插件（WooCommerce 11.0.0、TiDB Compatibility 1.0.2、Advanced Media Offloader 4.4.4）到镜像
- [x] 编写 `docker-compose.yml`（本地 MySQL 8.0 + WordPress，全部走 env 变量，不依赖 .env 也能跑）
- [x] DB 配置全 env 化（`WORDPRESS_CONFIG_EXTRA` 烤进镜像，运行期行为由 getenv 驱动），安装向导跑通（后续人工完成实际安装/登录 wp-admin）
- [ ] 编写 `apps/wordpress/mu-plugins` 中的必装 mu-plugin（DB SSL、常量注入等）—— 当前直接用 `WORDPRESS_CONFIG_EXTRA` 覆盖，暂不需要 mu-plugin，视后续需求决定是否补充
- [ ] 本地跑通 WooCommerce 基本下单流程（不属于本阶段，留待安装完成后验证）

## 阶段 2：gateway Worker + Cloudflare Containers 部署

- [x] `apps/gateway` 补齐 wrangler 配置与依赖，接入 Cloudflare Containers
- [x] Worker 路由请求到 Container（固定实例 `wordpress-main`），健康检查走 `health.php`，
      容器起不来时降级成 503 提示页；`wrangler deploy --dry-run` 已验证配置与镜像构建可通过
- [ ] 配置 Workers Paid 账号下的 Container 部署（image push、部署脚本）
- [ ] 验证生产环境可访问 wp-admin 与前台页面
- [ ] 补充部署文档 `DEPLOYMENT.md`

## 阶段 3：TiDB 兼容性验证

- [ ] 梳理 TiDB 与 MySQL 差异清单（十项），形成 `docs/tidb-compatibility.md`
- [ ] 验证 WooCommerce 核心表结构在 TiDB 下可正常创建/迁移
- [ ] 验证 `SQL_CALC_FOUND_ROWS` 等 TiDB Compatibility 插件覆盖的场景
- [ ] 验证事务、外键、字符集在 TiDB 下的行为
- [ ] 压测常见查询（商品列表、订单查询）在 TiDB 下的性能
- [ ] 记录清单结论与规避方案

## 阶段 4：R2 媒体（Advanced Media Offloader）

- [ ] 配置 Advanced Media Offloader 插件对接 R2（自定义 endpoint）
- [ ] 验证媒体上传自动同步到 R2 并可通过自定义域访问
- [ ] 验证媒体删除/替换在 R2 侧同步
- [ ] 配置 R2 自定义域 + 缓存策略

## 阶段 5：Cron

- [x] 配置 Cloudflare Cron Trigger 定时唤醒 Container（随阶段 2 一起落地，`0 * * * *`）
- [x] Cron 触发调用 `wp-cron.php`（`scheduled` handler，失败只记结构化日志不抛出）
- [ ] 验证 WooCommerce 定时任务（库存、邮件队列等）正常执行
- [ ] 监控与告警（Cron 失败时通知）

## 阶段 6：测试、文档、验收（PRD 13.1）

- [ ] 补齐单元测试与集成测试（vitest）
- [ ] 按 PRD 13.1 验收标准逐项自测
- [ ] 更新 README.md / DEPLOYMENT.md / TESTING.md
- [ ] 清理 WIP.md，重要事项归档到 DEV_NOTE.md
- [ ] 上线前最终检查清单
