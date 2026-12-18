PS FITNESS ZONE - Gym Attendance & Staff Audit System
=================================================

HOW TO OPEN (Adobe Dreamweaver + XAMPP)
1. Install XAMPP, start Apache and MySQL, copy this folder to  C:\xampp\htdocs\ps-fitness
2. Open  http://localhost/ps-fitness/api/setup.php  once (creates the database).
3. Dreamweaver: Site > New Site, local folder = C:\xampp\htdocs\ps-fitness (full steps: DREAMWEAVER-SETUP.txt).
4. Browse the system at  http://localhost/ps-fitness/   (database guide: XAMPP-SETUP.txt)

FOLDER STRUCTURE
  index.html                 Page layout (kiosk + admin panel + modals)
  css/style.css              Custom styles
  js/app.js                  Main logic (check-in, staff QR scan, pricing, Excel export, drinks)
  js/hub.js                  Fitness Hub (upload, feed, likes, comments, share, sign-in box)
  js/hub-cloud.js            Hub connection to the MySQL database (accounts, posts, likes, comments, upload)
  api/                       PHP files for XAMPP (database access)   uploads/hub  Hub photos/videos
  XAMPP-SETUP.txt            Database install guide
  assets/images/logo.png     Logo (PS FITNESS ZONE)
  assets/images/favicon.png  Browser tab icon
  DREAMWEAVER-SETUP.txt      How to open/edit/test in Adobe Dreamweaver
  FIREBASE-LOGIN-SETUP.txt    How to switch on Google / Apple sign-in (Firebase, login only)
  GO-LIVE.txt                 Steps to put the website online on a real domain (hosting + https)

PAGES
  Kiosk          Walk-in, member check-in, Drinks list (read-only)
  Fitness Hub    Scroll-down feed (like a notice board): each post shows title, photo/video, caption with 'Read full post...', and Like / Comment / Share. Posted by the admin only. Filters: All / Photos / Videos, Latest / Most Liked
  Admin Panel    Stats, Quick Expiry Alerts (3d/7d/14d), Peak Hours Heatmap, staff cash audit, Drinks Inventory (add / edit / delete / quantity), members, logs, Excel export

NOTES
- Animations: page fades, popup pops, staggered lists, count-up stats (all in css/style.css; turned off automatically if the device has 'reduce motion' on).
- Drinks: 10 drinks come pre-loaded with prices and stock 0. Set the real stock in Admin Panel > Drinks Inventory.
  The Add/Edit Drink form has a price field and an icon-only picker.
- Walk-in with drinks: on the kiosk, choose the walk-in category, then add drinks with + / -. The total (entry + drinks)
  is used for Cash/QR payment, stock is reduced on check-in, and drink sales count in walk-in revenue and the staff cash audit.
- Walk-in categories: Standard Walk-In (plus any rate you add in Admin). Student Pass and Day Pass + Locker were removed.
  A built-in "Drinks (no entry)" option is also in the list. On the kiosk, TAP A DRINK to buy drinks only (the category
  switches to Drinks automatically - for customers who already walked in). Use the + / - buttons for a normal walk-in
  (entry + drinks). Drinks-only sales show in Admin > Attendance Logs under the "Drinks" filter (not "Walk-Ins"), count in
  revenue and the cash audit, but not as a gym visitor / Inside Now.
- Older saved data is updated once automatically: missing drinks are added, prices set, sample stock of 20 reset to 0.
- "Inside Now" in the header = check-ins in the last 2 hours (change INSIDE_WINDOW_MIN in js/app.js).
- Fitness Hub sign-in: clicking Fitness Hub shows a sign-in / create-account pop-up (email + password, plus Google and Apple once you add your Firebase keys - see FIREBASE-LOGIN-SETUP.txt; saved in MySQL, needs XAMPP). It shows every time the Hub is opened unless already signed in; "Continue as guest" only closes it. Comments show the account name.
- Fitness Hub: ONLY the admin uploads (Admin Panel > Fitness Hub Manager: original-quality photos/videos up to 100 GB per file - limited by free disk space; choose Portrait/Square/Landscape + Whole/Fill framing, changeable later; pin, delete; admin can also delete comments). Visitors can't upload. Like = one per device; comments show a MEMBER badge when the name matches a registered member, otherwise GUEST.
- With XAMPP running, Hub posts, photos/videos, likes and comments are shared by every device (database + uploads/hub). Without the PHP server (file preview) the Hub falls back to this browser only.
- Needs internet on first load (Tailwind, Font Awesome icons, Excel + camera-scan libraries come from CDNs).
- Camera scanning only works on https:// or http://localhost (browser rule).
- Admin: click the PS FITNESS ZONE logo and enter the admin password (set in api/setup.php; you can change it in Admin Panel > Database & Security).
- Starts empty: no members and no logs. Add members in Admin > Add Member.
- Authorized Staff QRs start empty. Import each staff member's QR image in Admin > Authorized Staff QRs (needed for cash walk-ins).
- Live Entrance Ticker and the heatmap's "Today" view start fresh every day at 11:00 pm (change DAY_RESET_HOUR in js/app.js). This only changes what is displayed - attendance logs are never deleted. Heatmap also has This Week / All Time.
- Opening hours used by the heatmap: Mon-Sat 09:00-22:30, Sun 09:00-19:00 (OPEN_HOURS in js/app.js).
- Data is saved in the browser (localStorage), not on a server.

Fitness Hub sign-in: the sign-in box pops up EVERY time the Hub is opened (click, reload, coming back from another page) unless the person is already signed in. "Continue as guest" only closes it for that visit. Comments show the signed-in account name.

Dreamweaver: see DREAMWEAVER-SETUP.txt (site setup, testing through XAMPP, publishing).

DATABASE (XAMPP / MySQL): see XAMPP-SETUP.txt - install steps, backups, security checklist and known limits. Fitness Hub is not on MySQL yet.
