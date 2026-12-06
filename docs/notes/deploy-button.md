# Deploy to Cloudflare button: what it does (checked 2026-12-06)

Source: developers.cloudflare.com/workers/platform/deploy-buttons/ (plus the
changelog posts from 2025-04-08 and 2025-07-01).

**(a) Git history: shared or a fresh copy?** Not stated. The docs say
"Cloudflare clones your source repository into the user's GitHub/GitLab
account where they can continue development after deploying." It is not a
GitHub fork, and the docs don't say whether history is kept.
→ Design: automatic updates don't rely on shared history. They download the
release the shop is on and the newest release, and apply the differences file
by file (`scripts/update-plan.mjs`, `scripts/apply-update.mjs`). This works
whether history is shared or not, and also for shop-computer installs that
were downloaded as a ZIP.

**(b) Does it write resource IDs into the copy's wrangler config?** Yes:
"During deployment, Cloudflare will provision any necessary resources and
update the Wrangler configuration where applicable for newly created
resources (e.g. database IDs and namespace IDs)."
→ The shop's `wrangler.jsonc` will differ from the original. The file-by-file
update keeps the shop's copy unless a release also changes `wrangler.jsonc`;
then it stops and opens an "Update needs attention" issue instead of guessing.
Releases should avoid changing `wrangler.jsonc` unless they must.

**(c) Which command deploys?** "If you are using custom `build` and `deploy`
scripts in your package.json ... Cloudflare will automatically detect and
pre-populate the build and deploy fields." Without a deploy script it uses
`npx wrangler deploy`. Migrations are not run automatically; the docs suggest
running them inside the `deploy` script.
→ `npm run deploy` = `scripts/deploy.mjs` (build, D1 bookmark, migrations,
deploy). There is no separate `build` step needed; deploy builds.

**Secrets:** listed in `.dev.vars.example` are prompted for on the deploy
screen. `SETUP_CODE` is there, so the owner types their setup code once.

**Workflow files:** the default `GITHUB_TOKEN` can't push changes to
`.github/workflows/*`, so the updater never writes them; if a release changes
one, the Action opens an issue asking the owner to copy it by hand.

**Not verified here (needs a public repo and a Cloudflare account):** the
button flow end to end, and whether Workers Builds redeploys on a push made by
the Action's `GITHUB_TOKEN` (expected: yes, since Workers Builds listens to
GitHub pushes through its own GitHub App, not through Actions events).
