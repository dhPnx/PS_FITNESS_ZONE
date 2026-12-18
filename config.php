<?php
// PS FITNESS ZONE - database settings.  XAMPP defaults: user "root", empty password.
// For a real customer install: create a MySQL user just for this app and use a strong password.
return [
    'db_driver' => 'mysql',          // 'mysql' (XAMPP / MariaDB). 'sqlite' is only for automated tests.
    'db_host'   => '127.0.0.1',
    'db_port'   => 3306,
    'db_name'   => 'ps_fitness',
    'db_user'   => 'root',
    'db_pass'   => '',
    'sqlite_file' => __DIR__ . '/../database/test.sqlite',
    'timezone'  => 'Asia/Kuala_Lumpur',   // dates/times are stored in this time zone
    'session_hours' => 8,                 // admin stays logged in for at most this long
    // Fitness Hub "Continue with Google / Apple" runs through Firebase Authentication (login only; no gym data goes to Firebase).
    // Fill these from Firebase console > Project settings > Your apps > Web app. See FIREBASE-LOGIN-SETUP.txt. Leave projectId empty to switch off.
    'firebase' => ['apiKey' => '', 'authDomain' => '', 'projectId' => '', 'appId' => ''],   // see FIREBASE-LOGIN-SETUP.txt
    'firebase_jwks_url' => 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
    // Storage plan. Linked (invisibly) to the provider's Owner Console by api/config.local.php - customers never see this.
    //   owner_url / license_key / secret are given to you by your service provider. default_gb is used until linked (0 = unlimited).
    'storage' => ['owner_url' => '', 'license_key' => '', 'secret' => '', 'default_gb' => 0],
    'public_log_days' => 90,              // how many days of logs the (not logged in) kiosk can read
];
