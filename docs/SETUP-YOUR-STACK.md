# Set up your stack, step by step

"Stack" just means the handful of free services that run your app. For
Monument Orders that's two accounts: **GitHub** (stores your copy of the app's
files) and **Cloudflare** (runs the app on the internet). Neither costs
anything for a shop this size, and you never copy passwords or keys from one
to the other.

Allow about 15 minutes the first time.

## 1. Make a GitHub account

1. Go to [github.com](https://github.com) and press **Sign up**.
2. Use your shop email. Pick a username (people may see it, so something like
   `hillside-memorials` is good).
3. Confirm your email when GitHub sends you a code.

## 2. Make a Cloudflare account

1. Go to [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up).
2. Use the same shop email and a strong password.
3. Confirm your email. The free plan is all you need; you don't have to enter
   a card.

## 3. Press Deploy

1. Open the Monument Orders page on GitHub and press the
   **Deploy to Cloudflare** button in the README.
2. Log in to Cloudflare if it asks.
3. When it asks to connect to GitHub, press **Connect** and allow it. This
   lets Cloudflare make your own copy of the app in your GitHub account and
   republish the app whenever that copy changes (for example, automatic
   updates).
4. **SETUP_CODE:** make up a code of at least 12 characters, like
   `maple-granite-river-42`. Type it in
   and **write it down** somewhere safe. You'll need it in a minute, and again
   if you ever forget the Owner password.
5. Leave everything else as it is and press **Create and deploy**.
6. Wait a minute or two until it says it's done, then open the web address it
   shows (it ends in `.workers.dev`). Bookmark it on every computer and phone
   the shop uses.

## 4. First login

1. The app shows **Set up your shop**.
2. Enter your setup code, your shop's name, check the timezone, then your
   name, email and a password (at least 8 characters).
3. You're in, as the shop's **Owner**.
4. Add your staff: **Users** → **Add staff**. Tell each person their starting
   password in person.
5. Make your first backup soon: **Backup** → **Download backup**.

That's it. The app keeps itself up to date (see "Updates" in the README).

## 5. (Optional) Change the app by asking in plain English

**Claude Code** is an AI helper that can change your copy of the app for you.
You describe what you want in plain English; it makes the change, checks it,
and you publish it. It needs a paid Claude plan from Anthropic, so it's
entirely optional.

1. Install it: follow the steps at
   [claude.com/claude-code](https://claude.com/claude-code).
2. Get your copy of the app onto your computer: in your GitHub account, open
   your `monument-orders` copy → green **Code** button → copy the address.
   Then in a command window type `git clone ` followed by that address. (Or
   ask Claude Code: "Clone my monument-orders repository from GitHub.")
3. Open a command window in that folder and type `claude`.
4. Ask for what you want. For example:
   - "Add a status called Lettering after Proof Approved."
   - "Add a vase color field to orders."
   - "Rename the status Ready to Set to Ready for Setting."
   - "Add Bronze Plaque to the product types."
   - "Show the cemetery name on the dashboard cards."
5. When it's done and the checks pass, ask it to "commit and push". Cloudflare
   republishes your app in a minute or two.

The file `AGENTS.md` in the app tells Claude Code the house rules (never lose
shop data when changing the database, keep money in cents, use shop words
like "Balance Due", and run the tests before finishing), so you don't have to.

**Tip:** make a backup (Backup → Download backup) before asking for big changes.
