<?php

/**
 * 独立健康检查脚本。
 *
 * 有意不 require wp-load.php：Cloudflare Containers 需要一个极轻量、
 * 不依赖 WordPress 是否已完成安装/能否连库的探测端点，用来确认
 * Apache + PHP 本身是否存活；数据库连通性作为可选的第二档检查。
 *
 * 用法：
 *   GET /health.php        -> 200 "ok"     仅证明 Apache/PHP 存活
 *   GET /health.php?db=1   -> 200 "db ok"   额外验证数据库可连接
 *                          -> 503 "db error <mysqli 错误码>"  连接失败
 */

declare(strict_types=1);

header('Content-Type: text/plain; charset=utf-8');

// 无 db 参数：只证明 Apache + PHP 存活，不做任何 I/O。
if (!isset($_GET['db'])) {
    http_response_code(200);
    echo 'ok';
    exit;
}

// 与 WordPress 自身使用同一批 WORDPRESS_DB_* 环境变量，
// 确保健康检查反映的是站点实际会用到的数据库连接参数。
$dbHostRaw = getenv('WORDPRESS_DB_HOST') ?: '';
$dbUser = getenv('WORDPRESS_DB_USER') ?: '';
$dbPassword = getenv('WORDPRESS_DB_PASSWORD') ?: '';
$dbName = getenv('WORDPRESS_DB_NAME') ?: '';
$useSsl = getenv('WP_DB_SSL') === '1';

// WORDPRESS_DB_HOST 可能带端口，例如 TiDB Cloud 的
// gateway01.xxx.prod.aws.tidbcloud.com:4000，这里拆出 host/port。
$host = $dbHostRaw;
$port = 3306;
if (str_contains($dbHostRaw, ':')) {
    [$host, $portStr] = explode(':', $dbHostRaw, 2);
    $port = (int) $portStr;
}

// 连接方式与 wp-includes/class-wpdb.php 的 db_connect() 保持一致：
// 仅通过 MYSQLI_CLIENT_SSL flag 声明使用 TLS，不额外调用 mysqli_ssl_set()，
// 这样健康检查反映的连接行为才和 WordPress 实际使用的一致。
// PHP 8.1+ 默认 MYSQLI_REPORT_ERROR|STRICT：连接失败抛异常而不是返回 false，
// @ 压制不住异常，会变成 500。这里显式关闭，让失败走返回值分支输出 503。
mysqli_report(MYSQLI_REPORT_OFF);

$mysqli = mysqli_init();
$flags = $useSsl ? MYSQLI_CLIENT_SSL : 0;

$connected = @mysqli_real_connect($mysqli, $host, $dbUser, $dbPassword, $dbName, $port, null, $flags);

if (!$connected) {
    // 只暴露 mysqli 错误码，不输出账号、密码等敏感信息。
    http_response_code(503);
    echo 'db error ' . mysqli_connect_errno();
    exit;
}

mysqli_close($mysqli);

http_response_code(200);
echo 'db ok';
