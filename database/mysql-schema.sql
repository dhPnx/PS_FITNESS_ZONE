-- PS FITNESS ZONE - MySQL / MariaDB schema (XAMPP).  Import in phpMyAdmin, or just open api/setup.php which does this for you.
-- Create a database first:  CREATE DATABASE ps_fitness CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;  then select it and import this file.

CREATE TABLE IF NOT EXISTS members (
    id          VARCHAR(20)  NOT NULL PRIMARY KEY,
    name        VARCHAR(150) NOT NULL,
    plan        VARCHAR(80)  NOT NULL DEFAULT '',
    expiry_date DATE NULL,
    email       VARCHAR(190) NULL,
    phone       VARCHAR(40)  NULL,
    extra       TEXT NULL,
    created_at  DATETIME NOT NULL,
    updated_at  DATETIME NOT NULL,
    INDEX ix_members_name (name),
    INDEX ix_members_expiry (expiry_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS attendance_logs (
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
    extra         TEXT NULL,
    INDEX ix_logs_time (logged_at),
    INDEX ix_logs_date (log_date),
    INDEX ix_logs_member (member_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS drinks (
    id    VARCHAR(40)  NOT NULL PRIMARY KEY,
    name  VARCHAR(150) NOT NULL,
    qty   INT          NOT NULL DEFAULT 0,
    price DECIMAL(8,2) NOT NULL DEFAULT 0,
    icon  VARCHAR(20)  NULL,
    pos   INT          NOT NULL DEFAULT 0,
    extra TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS walkin_prices (
    id     VARCHAR(40)  NOT NULL PRIMARY KEY,
    name   VARCHAR(150) NOT NULL,
    amount DECIMAL(8,2) NOT NULL DEFAULT 0,
    pos    INT          NOT NULL DEFAULT 0,
    extra  TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS staff_badges (
    code  VARCHAR(190) NOT NULL PRIMARY KEY,
    name  VARCHAR(150) NOT NULL,
    pos   INT          NOT NULL DEFAULT 0,
    extra TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hub_users (
    id         INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name       VARCHAR(40)  NOT NULL,
    email      VARCHAR(190) NOT NULL UNIQUE,
    pass_hash  VARCHAR(255) NOT NULL,
    created_at DATETIME     NOT NULL,
    fails      INT NOT NULL DEFAULT 0,
    lock_until INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hub_identities (
    provider VARCHAR(10) NOT NULL,
    sub      VARCHAR(190) NOT NULL,
    user_id  INT NOT NULL,
    PRIMARY KEY (provider, sub)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hub_sessions (
    token_hash CHAR(64) NOT NULL PRIMARY KEY,
    user_id    INT      NOT NULL,
    expires    INT      NOT NULL,
    INDEX ix_hubsess_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hub_posts (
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
    shares     INT          NOT NULL DEFAULT 0,
    INDEX ix_hubposts_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hub_likes (
    post_id    VARCHAR(40) NOT NULL,
    user_id    INT         NOT NULL,
    created_at DATETIME    NOT NULL,
    PRIMARY KEY (post_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hub_comments (
    id      VARCHAR(40) NOT NULL PRIMARY KEY,
    post_id VARCHAR(40) NOT NULL,
    user_id INT         NOT NULL,
    text    VARCHAR(400) NOT NULL,
    ts      BIGINT      NOT NULL,
    INDEX ix_hubcom_post (post_id, ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
    k VARCHAR(60) NOT NULL PRIMARY KEY,
    v TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

