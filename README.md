# WordPress on Cloudflare

Headless WooCommerce：WordPress + WooCommerce 跑在 Cloudflare Containers，数据库使用 TiDB Cloud Serverless，媒体存储使用 Cloudflare R2，前台由 Next.js Storefront（规划中）通过 WooCommerce REST/Store API 消费数据。

## 架构

```
                      ┌───────────────────────┐
   浏览器  ────────▶  │  Cloudflare Worker/CDN │
                      └───────────┬────────────┘
                                  │
                 ┌────────────────┴────────────────┐
                 │                                  │
     ┌───────────▼───────────┐         ┌────────────▼────────────┐
     │  Next.js Storefront   │         │   WordPress Container    │
     │      （未来）          │  REST/  │  (WordPress + WooCommerce)│
     │                        │  Store  │                          │
     │                        │  API    │                          │
     └────────────────────────┘         └────────────┬─────────────┘
                                                       │
                                    ┌──────────────────┼──────────────────┐
                                    │                                     │
                          ┌─────────▼─────────┐              ┌───────────▼──────────┐
                          │  TiDB Cloud        │              │  Cloudflare R2        │
                          │  Serverless（数据库）│              │  （媒体存储）          │
                          └─────────────────────┘              └───────────────────────┘
```

## Monorepo 目录说明

```
.
├── apps/
│   ├── wordpress/      # WordPress 容器镜像：html（站点代码）、mu-plugins（必装插件）
│   ├── gateway/         # Cloudflare Worker 网关：路由到 Container、Cron 唤醒等
│   └── storefront/      # Next.js Storefront（规划中，尚未搭建）
├── docs/                # 项目专属文档（如 TiDB 兼容性清单）
├── PRD.md               # 产品需求文档
├── WIP.md               # 当前开发计划（阶段任务分解）
└── DEV_NOTE.md           # 开发过程中的架构决策与踩坑记录
```

## 快速开始

```bash
# 安装依赖
pnpm install

# 代码格式化 / 检查
pnpm run format
pnpm run lint

# 类型检查 / 测试
pnpm run typecheck
pnpm run test
```

### 本地开发

本地通过 docker-compose 启动 WordPress + MySQL（占位，详见阶段 1 完成后的说明）。

### 部署

详见 `DEPLOYMENT.md`（占位，待阶段 2 完成后补充）。
