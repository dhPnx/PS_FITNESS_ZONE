# PS FITNESS ZONE – Gym Attendance, Kiosk & Fitness Hub

A full gym management web system: a self-service **check-in kiosk**, **staff QR verification**, **drinks / walk-in sales**, an **admin panel with audit logs**, and a members-only **Fitness Hub** (posts, photos/videos, likes, comments).

**Designed and developed by Denesh** during industrial training (internship) at Unotech Technology, for the client PS FITNESS ZONE.

> **Live demo (static preview):** `https://dhpnx.github.io/PS_FITNESS_ZONE/`
> GitHub Pages can only host static files, so the demo runs in **local preview mode** (data stays in your own browser, no server).
> Demo admin passcode: `preview-only`.  The full version needs PHP + MySQL (see below).

## Features
- Kiosk check-in / check-out with member lookup and walk-in visitors (cash price list)
- Staff verification by **QR scan** (camera) or **badge picture upload**, with a decoder tuned for branded / dotted QR codes
- Drinks inventory and sales, attendance logs, search and filters, heat-map, activity ticker
- Admin panel: members, staff QRs, prices, drinks stock, backup download, password change
- **Fitness Hub**: member accounts (email + password, Google sign-in via Firebase Authentication), chunked large-file upload (photos & videos), likes, comments, admin moderation
- Responsive layout for phone, tablet, laptop and desktop

## Tech stack
HTML, CSS (Tailwind via CDN), vanilla JavaScript · PHP 8 (PDO) · MySQL / MariaDB (XAMPP) · Firebase Authentication (login only) · jsQR / html5-qrcode

## Security design
- Admin password and member passwords are stored **hashed** (`password_hash`); login lock-out after repeated failures
- PHP sessions, same-origin request header check, uploads folder blocks script execution, MIME-type checked uploads
- Google sign-in tokens are verified **server-side** (RS256 signature, issuer, audience, expiry, verified email)

## Run it yourself (XAMPP)
1. Copy this folder to `C:\xampp\htdocs\ps-fitness-zone`
2. Start **Apache** and **MySQL** in XAMPP
3. Open `http://localhost/ps-fitness-zone/api/setup.php` once ("Database ready")
4. Open `http://localhost/ps-fitness-zone/` – admin starting password is `ChangeMe-12345` (you are asked to change it)

## Live demo

**Try it here:** https://psfitnesszone.vercel.app

| What | Value |
|---|---|
| Admin passcode (demo) | `preview-only` |

This demo is a static preview, so there is no server or database. Everything you do is saved only in your own browser, and nobody else can see it. The full version needs PHP + MySQL (see "Run it yourself" below).

More guides: `XAMPP-SETUP.txt`, `DREAMWEAVER-SETUP.txt`, `FIREBASE-LOGIN-SETUP.txt`, `GO-LIVE.txt`.

## Author
**Denesh** – https://github.com/dhPnx
