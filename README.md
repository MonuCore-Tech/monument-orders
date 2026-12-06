# Monument Orders

A free order tracker for a monument (headstone) shop. Keep track of families,
the loved one each stone is for, the cemetery, every order's status from
**New** to **Complete**, deposits and final payments, proofs and photos, and
what's still owed.

It runs in a web browser: the front desk computer, the office, and phones out
in the yard.

![The dashboard: open orders by status, Balance Due, and proofs waiting on approval](docs/screenshots/dashboard-desktop.png)

- **Dashboard:** open orders by status, everything with a Balance Due (and the
  total), and orders waiting on proof approval.
- **Orders:** change the status right from the list. Each order has its money
  box (Total, Paid, Balance Due), payments, proofs and photos, and a dated
  activity log of every change and who made it.
- **Customers:** search by name or phone number (any format). Each customer
  can have several loved ones, each with their own cemetery and section/lot.
- **Owner and Staff logins.** Staff can't manage users, delete anything, or
  make backups.

Free and open source (MIT license). No subscription, no card payments, no
emails sent to customers.

---

## Put it online (recommended)

Your shop gets its own copy, on your own free Cloudflare account, reachable
from anywhere. You need two free accounts: **GitHub** (where your copy of the
app's files lives) and **Cloudflare** (which runs it). Never set either up
before? Follow [docs/SETUP-YOUR-STACK.md](docs/SETUP-YOUR-STACK.md) step by step.

1. Press this button:

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/MonuCore-Tech/monument-orders)

2. Log in to Cloudflare and connect your GitHub account when it asks.
3. It shows a box called **SETUP_CODE**. Make up a code of at least 12
   characters, like `maple-granite-river-42`, type it in, and **write it
   down**. The setup code
   is how you prove the shop is yours the first time you open it, and how you
   get back in if the Owner forgets their password.
4. Press **Create and deploy** and wait a minute or two.
5. Open the web address it shows you (it ends in `.workers.dev`). You'll see
   **Set up your shop** (see [First login](#first-login)).

6. After you log in, the dashboard shows **Turn on automatic updates**.
   Paste the address of your copy on GitHub, press the button, and press
   **Commit changes** on the GitHub page that opens. One minute, once.

The button makes your own copy of the app on GitHub and creates the app, its
database and its file storage on your Cloudflare account. It leaves out the
small file that checks for updates each day, which is why step 6 adds it.
Everything stays inside Cloudflare's free plan for a shop this size.

## Run it on one shop computer

Fine if you'd rather keep everything in the building. Other computers and
phones on the shop Wi-Fi can still use it while that computer is on.

1. Install **Node.js** (the engine the app runs on): go to
   [nodejs.org](https://nodejs.org), download the version marked **LTS**, and
   install it with the normal options. Works on Windows and Mac.
2. Get the app: on the app's GitHub page, press the green **Code** button,
   then **Download ZIP**, and unzip it somewhere easy like your Documents
   folder. (If you know git: `git clone` works too.)
3. Open a command window in that folder:
   - **Windows:** open the folder, click the address bar, type `cmd`, press Enter.
   - **Mac:** open Terminal, type `cd ` (with a space), drag the folder onto
     the window, press Enter.
4. Type these two commands, pressing Enter after each:

   ```
   npm install
   npm start
   ```

   The first one downloads what the app needs (a few minutes the first time).
   The second starts it. The first time, it prints your **setup code** in a
   box: **write it down**. (It's also saved in a file called `.dev.vars` in the
   folder.)
5. Open `http://localhost:8787` in a web browser on that computer.

**Using it from phones and other computers:** `npm start` prints a line like
`On the shop Wi-Fi: http://192.168.1.23:8787`. Type that address into the
browser on any phone or computer on the same Wi-Fi. If it doesn't print one,
find the computer's address: Windows, type `ipconfig` in the command window
and look for "IPv4 Address"; Mac, System Settings → Wi-Fi → Details → IP
address. Then use `http://<that address>:8787`. Windows may ask whether to
allow Node.js on the network: choose **Private networks** and Allow.

Leave the command window open while the shop is using the app. To stop it,
press Ctrl+C in that window. To start it again later, open a command window in
the folder and type `npm start`.

All your shop's information (the database and uploaded files) is kept in the
`data` folder inside the app's folder.

**Want to look around first?** Before setting up your shop, type
`npm run seed` to load clearly fake demo customers and orders. It prints a demo
login (`owner@example.com` / `demo-password-123`). Only do this on a copy you
are just trying out: demo data only goes into an empty shop.

## First login

The first time anyone opens the app, it shows **Set up your shop**: enter your
setup code, shop name, timezone (filled in from your computer), and your name,
email and password. You become the shop's **Owner**. After that the page is
gone for good.

Then add your staff: **Users** → Add staff. Give them their starting password
in person. Owners can reset a staff member's password or turn their login off
on the same page.

## Backups and restoring

**Make a backup every week or two:** log in as the Owner → **Backup** →
**Download backup**. You get one file named like
`monument-orders-backup-2026-12-06.zip` with all your customers, orders,
payments, the activity log, logins (passwords are scrambled, never readable)
and every attached file. Keep it somewhere safe and private, like a USB stick
or your own cloud drive.

**Restore:** Backup → Restore from a backup → choose the file. This replaces
everything in the shop with what's in the file, so if the shop already has
customers or orders you'll be asked to type `REPLACE` to confirm. Everyone
logs in again afterwards, using the logins from the backup.

**Extra safety nets:**
- Online installs: Cloudflare keeps 30 days of database history
  ("Time Travel"). Each update also prints a restore point in Cloudflare's
  build log. A helper can roll the database back with
  `npx wrangler d1 time-travel restore DB --bookmark=<restore point>`.
- Shop-computer installs: stop the app and copy the whole `data` folder
  somewhere safe, or run `npm run backup:local`, which copies it into the
  `backups` folder with today's date.

## Updates

**Online installs update themselves** once automatic updates are turned on
(the dashboard walks the Owner through it right after the first login). Once a
day, your copy on GitHub checks
for a new version of Monument Orders and brings it in. Cloudflare then
republishes the app by itself. Your own changes (like an edited status list)
are kept. When a new version is out or was just installed, the Owner sees a
small note on the dashboard.

- **Update right now:** on GitHub, open your copy of the app → **Actions**
  tab → **Auto update** → **Run workflow**.
- **Turn automatic updates off:** your copy on GitHub → **Settings** →
  **Secrets and variables** → **Actions** → **Variables** tab →
  **New repository variable**: name `AUTO_UPDATE`, value `off`. Delete the
  variable to turn them back on.
- GitHub pauses daily jobs on copies that haven't changed in 60 days. If the
  dashboard says a new version has been waiting, run it by hand as above.

**Update needs attention:** if a new version changed a file that you also
changed, the update stops without changing anything and opens an issue called
"Update needs attention" in your copy on GitHub (Issues tab), listing the
files. The dashboard says so too. The easiest fix: ask Claude Code (see
[docs/SETUP-YOUR-STACK.md](docs/SETUP-YOUR-STACK.md)) "bring in the latest
Monument Orders release and keep my changes", or ask a helper.

**Shop-computer installs:** the dashboard note tells you when there's a new
version. Stop the app (Ctrl+C), then type `npm run update`. It backs up your
`data` folder first, brings in the new version (keeping your changes), and
updates the database. Then `npm start` again.

## Changing the status list

The statuses (New, Design, Proof Sent, … Complete), their order and colors
live in one file: [`shared/statuses.ts`](shared/statuses.ts). The top of that
file explains each part.

**Online installs:** on GitHub, open your copy of the app, open
`shared/statuses.ts`, press the pencil icon, make your change, and press
**Commit changes**. Cloudflare republishes the app in a minute or two.

- To **rename** a status, change only its `label` (the words people see).
  Never change or delete a `key` that orders are using; orders remember the
  key. (If you do remove one, those orders still show the old key so nothing
  is lost.)
- To **add** a status, copy a line, give it a new key (lowercase letters and
  underscores, like `lettering`) and a label, and put it where it belongs in
  the list.

## Forgot the Owner password

On the login page, press **Forgot password?** Enter your setup code, the
Owner's email, and a new password.

Lost the setup code too?
- Online: Cloudflare dashboard → Workers & Pages → **monument-orders** →
  Settings → **Variables and Secrets** → edit **SETUP_CODE** to a new code you
  choose. Then use Forgot password? with the new code.
- Shop computer: open the `.dev.vars` file in the app's folder with Notepad
  or TextEdit. The code is after `SETUP_CODE=`.

Staff who forget their password: the Owner sets a new one on the **Users** page.

After 10 wrong tries, a login (or the setup code) is locked for 15 minutes.
If that keeps happening when nobody in the shop is guessing, someone may be
trying to get in: change the setup code (above) and use long passwords.

## Custom domain

Want `orders.yourshop.com` instead of the `.workers.dev` address? Your shop's
domain has to be on Cloudflare first (Cloudflare walks you through moving
it). Then: Cloudflare dashboard → Workers & Pages → **monument-orders** →
Settings → **Domains & Routes** → Add → **Custom domain** → type
`orders.yourshop.com`. It works within a few minutes.

## Moving from a shop computer to online

1. On the shop computer: log in as Owner → **Backup** → **Download backup**.
2. Put the app online ([Put it online](#put-it-online-recommended)) and set
   up the new shop with any owner login.
3. In the new online shop: **Backup** → **Restore from a backup** → choose
   the file. It's an empty shop, so it won't ask you to confirm.
4. Log in again with your old logins. Everything is there.

Restoring also brings back the backup's order numbering, so the next new
order continues from the last number in the backup.

Cloudflare's free plan saves up to 1,000 files a day. If your backup has more
attached files than that, run the restore again the next day to finish.

## For helpers and developers

The app is a React web page plus a small server (Hono) in one Cloudflare
Worker, with a D1 (SQLite) database and Workers KV for files.
[AGENTS.md](AGENTS.md) explains how it's built and the rules for changing it
(never lose data in a database change, money in cents, shop language).
`npm test`, `npm run test:e2e`, `npm run typecheck` and `npm run lint` check it.

---

Made by [snickurz.com](https://snickurz.com). MIT license: free to use, change
and share.
