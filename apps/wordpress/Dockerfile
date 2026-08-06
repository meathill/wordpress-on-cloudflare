# syntax=docker/dockerfile:1
# =============================================================================
# WordPress + WooCommerce 镜像
#
# 部署目标是 Cloudflare Containers：磁盘是临时的，容器随时可能被销毁重建，
# 所以本镜像遵循「一切固化进镜像」原则：
#   - 插件在构建期下载固定版本 zip 并解压进镜像，生产环境禁止后台在线安装/更新；
#   - 数据库（TiDB Cloud Serverless / 本地 MySQL）、媒体（R2）都在容器外部，
#     容器本身不保存任何唯一数据；
#   - 所有运行期差异（本地 vs 生产、是否强制 TLS 等）通过环境变量控制，
#     本地 docker-compose 和生产 Container 共用同一份镜像。
# =============================================================================

# 基底固定为官方 WordPress Apache 镜像的完整 tag（wordpress:<wp版本>-php8.3-apache），
# 避免 latest/滚动 tag 导致的不可复现构建。版本核对方式：
#   WordPress 稳定版：https://api.wordpress.org/core/version-check/1.7/ 的 "current" 字段
#   Docker Hub tag 存在性：https://hub.docker.com/_/wordpress/tags
FROM wordpress:7.0.2-php8.3-apache

# -----------------------------------------------------------------------------
# 插件版本集中管理
# 三个插件都从 wordpress.org 官方插件仓库获取固定版本号，构建时对照以下
# 插件信息 API 的 "version" 字段核实是否需要升级：
#   WooCommerce              https://api.wordpress.org/plugins/info/1.0/woocommerce.json
#   TiDB Compatibility        https://api.wordpress.org/plugins/info/1.0/tidb-compatibility.json
#   Advanced Media Offloader  https://api.wordpress.org/plugins/info/1.0/advanced-media-offloader.json
# 需要升级时只改这里的 ARG 默认值（或通过 --build-arg 覆盖），无需改动其余逻辑。
# -----------------------------------------------------------------------------
ARG WOOCOMMERCE_VERSION=11.0.0
ARG TIDB_COMPATIBILITY_VERSION=1.0.2
ARG ADVANCED_MEDIA_OFFLOADER_VERSION=4.4.4

# ca-certificates：TiDB Cloud Serverless 强制 TLS，mysqli 通过 MYSQL_CLIENT_FLAGS
# 声明使用 SSL 时依赖系统信任库校验证书链；unzip 用于解压插件包。
# 官方 wordpress 镜像基于 Debian，已自带 curl 和 ca-certificates，这里显式声明
# 是为了不依赖基底镜像未来变化，同时补上 unzip。
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates unzip; \
    rm -rf /var/lib/apt/lists/*

# -----------------------------------------------------------------------------
# 固化插件到镜像
#
# 官方 entrypoint（docker-entrypoint.sh）启动时会把 /usr/src/wordpress 用 tar
# 同步到 /var/www/html，且已存在的文件/目录不会被覆盖（--skip-existing 语义），
# 所以把插件解压到 /usr/src/wordpress/wp-content/plugins/ 即可：容器首次启动
# 时会自动落地到运行目录，不需要额外的 entrypoint 脚本。
#
# 用 curl -fSL 下载，-f 保证 HTTP 4xx/5xx 时非零退出、配合 set -e 中断构建，
# 避免静默拿到一个错误页面 zip。装完立即清理 zip，不留在镜像层里。
# -----------------------------------------------------------------------------
RUN set -eux; \
    plugins_dir=/usr/src/wordpress/wp-content/plugins; \
    mkdir -p "$plugins_dir"; \
    tmp_dir="$(mktemp -d)"; \
    curl -fSL -o "$tmp_dir/woocommerce.zip" \
        "https://downloads.wordpress.org/plugin/woocommerce.${WOOCOMMERCE_VERSION}.zip"; \
    curl -fSL -o "$tmp_dir/tidb-compatibility.zip" \
        "https://downloads.wordpress.org/plugin/tidb-compatibility.${TIDB_COMPATIBILITY_VERSION}.zip"; \
    curl -fSL -o "$tmp_dir/advanced-media-offloader.zip" \
        "https://downloads.wordpress.org/plugin/advanced-media-offloader.${ADVANCED_MEDIA_OFFLOADER_VERSION}.zip"; \
    unzip -q "$tmp_dir/woocommerce.zip" -d "$plugins_dir"; \
    unzip -q "$tmp_dir/tidb-compatibility.zip" -d "$plugins_dir"; \
    unzip -q "$tmp_dir/advanced-media-offloader.zip" -d "$plugins_dir"; \
    rm -rf "$tmp_dir"; \
    chown -R www-data:www-data "$plugins_dir"

# 独立健康检查脚本，不依赖 WordPress 是否安装完成（见文件内注释）。
COPY html/health.php /usr/src/wordpress/health.php

# -----------------------------------------------------------------------------
# 运行期 wp-config 扩展逻辑，烤进镜像的 ENV，由官方 wp-config-docker.php 在
# 文件末尾 eval($configExtra) 执行。行为完全由 getenv() 结果驱动，本地/生产
# 使用同一个镜像，只是环境变量取值不同。
#
# 注意：DB_COLLATE 没有放在这里处理。官方 wp-config-docker.php 在本段代码
# 执行之前已经无条件 `define('DB_COLLATE', getenv_docker('WORDPRESS_DB_COLLATE', ''))`，
# PHP 常量不可重复定义，此处再 define 同名常量只会触发
# "Constant DB_COLLATE already defined" 的 warning 且不会生效。所以
# WP_DB_COLLATE 改为在 docker-compose / 生产环境变量里直接映射成官方镜像原生
# 支持的 WORDPRESS_DB_COLLATE，效果等价且没有副作用（详见 docker-compose.yml
# 与 .env.example 注释）。
#
# 各段逻辑：
#   1. WP_DB_SSL=1        -> 声明 mysqli 用 SSL 连接（TiDB Cloud 强制 TLS）
#   2. WP_HOME 非空        -> 覆盖 WP_HOME / WP_SITEURL（供反代域名场景使用）
#   3. WP_DISABLE_CRON=1  -> 关闭 WP 内置伪 cron，改由外部 Cron 触发 wp-cron.php
#   4. WP_DISALLOW_FILE_MODS=1 -> 生产环境禁止后台在线安装/编辑插件与主题
#   5. ADVMO_* 五个变量非空时才 define 对应常量，供 Advanced Media Offloader
#      对接 R2 使用；本地未配置 R2 时留空，插件常量不会被定义，插件自身会
#      按未配置处理。
# Cloudflare 反代下的 HTTPS 识别（X-Forwarded-Proto）官方 wp-config-docker.php
# 已经处理，这里不重复实现。
# -----------------------------------------------------------------------------
LABEL org.opencontainers.image.source="https://github.com/meathill/wordpress-on-cloudflare"

# ---------------------------------------------------------------------------
# 启动方式：bash 包装官方 entrypoint，而不是让 docker-entrypoint.sh 直接当 PID1。
#
# 实测（2026-08）：官方 ENTRYPOINT/CMD 组合在 Cloudflare Containers（Firecracker）
# 上会让容器启动后数秒内退出，且本地 Docker / wrangler dev 均无法复现；
# 改为 bash 作为 PID1、entrypoint 输出经管道 tee 后则稳定运行（对照实验确认，
# 与镜像 digest 无关）。具体平台机制未知（疑似 PID1 信号处理或 console stdout
# 写入问题），在平台修复前保持此包装。启动日志留在 /tmp/boot.log 供事后排查。
# ---------------------------------------------------------------------------
ENTRYPOINT []
CMD ["bash", "-c", "set -o pipefail; docker-entrypoint.sh apache2-foreground 2>&1 | tee /tmp/boot.log; code=$?; echo \"ENTRYPOINT_EXIT=$code\" >> /tmp/boot.log; exit $code"]

ENV WORDPRESS_CONFIG_EXTRA="if (getenv('WP_DB_SSL') === '1') { define('MYSQL_CLIENT_FLAGS', MYSQLI_CLIENT_SSL); } if (getenv('WP_HOME')) { define('WP_HOME', getenv('WP_HOME')); define('WP_SITEURL', getenv('WP_HOME')); } if (getenv('WP_DISABLE_CRON') === '1') { define('DISABLE_WP_CRON', true); } if (getenv('WP_DISALLOW_FILE_MODS') === '1') { define('DISALLOW_FILE_MODS', true); } if (getenv('ADVMO_CLOUDFLARE_R2_KEY')) { define('ADVMO_CLOUDFLARE_R2_KEY', getenv('ADVMO_CLOUDFLARE_R2_KEY')); } if (getenv('ADVMO_CLOUDFLARE_R2_SECRET')) { define('ADVMO_CLOUDFLARE_R2_SECRET', getenv('ADVMO_CLOUDFLARE_R2_SECRET')); } if (getenv('ADVMO_CLOUDFLARE_R2_BUCKET')) { define('ADVMO_CLOUDFLARE_R2_BUCKET', getenv('ADVMO_CLOUDFLARE_R2_BUCKET')); } if (getenv('ADVMO_CLOUDFLARE_R2_DOMAIN')) { define('ADVMO_CLOUDFLARE_R2_DOMAIN', getenv('ADVMO_CLOUDFLARE_R2_DOMAIN')); } if (getenv('ADVMO_CLOUDFLARE_R2_ENDPOINT')) { define('ADVMO_CLOUDFLARE_R2_ENDPOINT', getenv('ADVMO_CLOUDFLARE_R2_ENDPOINT')); }"
