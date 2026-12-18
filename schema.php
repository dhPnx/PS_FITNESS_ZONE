<?php
// Table definitions (single source of truth). Used by setup.php and to build database/mysql-schema.sql.
function ps_schema($driver) {
    $mysql = $driver === 'mysql';
    $end = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
    $ix = fn($s) => $mysql ? ",\n    $s" : '';
    $ai = $mysql ? 'INT NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    return [
"CREATE TABLE IF NOT EXISTS members (
    id          VARCHAR(20)  NOT NULL PRIMARY KEY,
    name        VARCHAR(150) NOT NULL,
    plan        VARCHAR(80)  NOT NULL DEFAULT '',
    expiry_date DATE NULL,
    email       VARCHAR(190) NULL,
    phone       VARCHAR(40)  NULL,
    extra       TEXT NULL,
    created_at  DATETIME NOT NULL,
    updated_at  DATETIME NOT NULL" . $ix('INDEX ix_members_name (name)') . $ix('INDEX ix_members_expiry (expiry_date)') . "
)$end",
"CREATE TABLE IF NOT EXISTS attendance_logs (
    id            VARCHAR(40)  NOT NULL PRIMARY KEY,
    logged_at     DATETIME(3)  NOT NULL,
    log_date      DATE         NOT NULL,
    log_time      TIME         NOT NULL,
    type          VARCHAR(20)  NOT NULL,
    name          VARCHAR(150) NOT NULL,
    member_id     VARCHAR(20)  NULL,
    status_info   VARCHAR(80)  NULL,
    payment_info  VARCHAR(200) NULL,
    counter_staff VARCHAR(200) NULL,
    details       TEXT NULL,
    checkout_at   DATETIME NULL,
    extra         TEXT NULL" . $ix('INDEX ix_logs_time (logged_at)') . $ix('INDEX ix_logs_date (log_date)') . $ix('INDEX ix_logs_member (member_id)') . "
)$end",
"CREATE TABLE IF NOT EXISTS drinks (
    id    VARCHAR(40)  NOT NULL PRIMARY KEY,
    name  VARCHAR(150) NOT NULL,
    qty   INT          NOT NULL DEFAULT 0,
    price DECIMAL(8,2) NOT NULL DEFAULT 0,
    icon  VARCHAR(20)  NULL,
    pos   INT          NOT NULL DEFAULT 0,
    extra TEXT NULL
)$end",
"CREATE TABLE IF NOT EXISTS walkin_prices (
    id     VARCHAR(40)  NOT NULL PRIMARY KEY,
    name   VARCHAR(150) NOT NULL,
    amount DECIMAL(8,2) NOT NULL DEFAULT 0,
    pos    INT          NOT NULL DEFAULT 0,
    extra  TEXT NULL
)$end",
"CREATE TABLE IF NOT EXISTS staff_badges (
    code  VARCHAR(190) NOT NULL PRIMARY KEY,
    name  VARCHAR(150) NOT NULL,
    pos   INT          NOT NULL DEFAULT 0,
    extra TEXT NULL
)$end",
"CREATE TABLE IF NOT EXISTS hub_users (
    id         $ai,
    name       VARCHAR(40)  NOT NULL,
    email      VARCHAR(190) NOT NULL UNIQUE,
    pass_hash  VARCHAR(255) NOT NULL,
    created_at DATETIME     NOT NULL,
    fails      INT NOT NULL DEFAULT 0,
    lock_until INT NOT NULL DEFAULT 0
)$end",
"CREATE TABLE IF NOT EXISTS hub_identities (
    provider VARCHAR(10) NOT NULL,
    sub      VARCHAR(190) NOT NULL,
    user_id  INT NOT NULL,
    PRIMARY KEY (provider, sub)
)$end",
"CREATE TABLE IF NOT EXISTS hub_sessions (
    token_hash CHAR(64) NOT NULL PRIMARY KEY,
    user_id    INT      NOT NULL,
    expires    INT      NOT NULL" . $ix('INDEX ix_hubsess_user (user_id)') . "
)$end",
"CREATE TABLE IF NOT EXISTS hub_posts (
    id         VARCHAR(40)  NOT NULL PRIMARY KEY,
    type       VARCHAR(10)  NOT NULL,
    mime       VARCHAR(60)  NOT NULL,
    title      VARCHAR(200) NOT NULL DEFAULT '',
    caption    TEXT NULL,
    created_at DATETIME     NOT NULL,
    pinned     TINYINT      NOT NULL DEFAULT 0,
    ratio      VARCHAR(8)   NOT NULL DEFAULT 'auto',
    fit        VARCHAR(8)   NOT NULL DEFAULT 'contain',
    w          INT          NOT NULL DEFAULT 0,
    h          INT          NOT NULL DEFAULT 0,
    size       BIGINT       NOT NULL DEFAULT 0,
    file       VARCHAR(80)  NOT NULL,
    shares     INT          NOT NULL DEFAULT 0" . $ix('INDEX ix_hubposts_time (created_at)') . "
)$end",
"CREATE TABLE IF NOT EXISTS hub_likes (
    post_id    VARCHAR(40) NOT NULL,
    user_id    INT         NOT NULL,
    created_at DATETIME    NOT NULL,
    PRIMARY KEY (post_id, user_id)
)$end",
"CREATE TABLE IF NOT EXISTS hub_comments (
    id      VARCHAR(40) NOT NULL PRIMARY KEY,
    post_id VARCHAR(40) NOT NULL,
    user_id INT         NOT NULL,
    text    VARCHAR(400) NOT NULL,
    ts      BIGINT      NOT NULL" . $ix('INDEX ix_hubcom_post (post_id, ts)') . "
)$end",
"CREATE TABLE IF NOT EXISTS settings (
    k VARCHAR(60) NOT NULL PRIMARY KEY,
    v TEXT NULL
)$end",
    ];
}

// Which JSON key of the app goes to which column.  type: str | int | num | date (DD/MM/YYYY) | dt (ISO time)
function ps_collections() {
    return [
        'members' => ['table' => 'members', 'key' => 'id', 'cols' => [
            'id' => ['id', 'str', 20], 'name' => ['name', 'str', 150], 'plan' => ['plan', 'str', 80],
            'expiryDate' => ['expiry_date', 'date'], 'email' => ['email', 'str', 190], 'phone' => ['phone', 'str', 40]]],
        'logs' => ['table' => 'attendance_logs', 'key' => 'id', 'cols' => [
            'id' => ['id', 'str', 40], 'timestamp' => ['logged_at', 'dt'], 'type' => ['type', 'str', 20], 'name' => ['name', 'str', 150],
            'memberId' => ['member_id', 'str', 20], 'statusInfo' => ['status_info', 'str', 80], 'paymentInfo' => ['payment_info', 'str', 200],
            'counterStaff' => ['counter_staff', 'str', 200], 'details' => ['details', 'str', 4000], 'checkoutTime' => ['checkout_at', 'dt']]],
        'drinks' => ['table' => 'drinks', 'key' => 'id', 'cols' => [
            'id' => ['id', 'str', 40], 'name' => ['name', 'str', 150], 'qty' => ['qty', 'int'], 'price' => ['price', 'num'],
            'icon' => ['icon', 'str', 20], '_pos' => ['pos', 'int']]],
        'prices' => ['table' => 'walkin_prices', 'key' => 'id', 'cols' => [
            'id' => ['id', 'str', 40], 'name' => ['name', 'str', 150], 'amount' => ['amount', 'num'], '_pos' => ['pos', 'int']]],
        'staff' => ['table' => 'staff_badges', 'key' => 'code', 'cols' => [
            'code' => ['code', 'str', 190], 'name' => ['name', 'str', 150], '_pos' => ['pos', 'int']]],
    ];
}
