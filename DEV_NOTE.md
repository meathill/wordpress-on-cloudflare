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

（暂无，后续迭代中持续补充）

## 基建知识

（暂无，后续迭代中持续补充）
