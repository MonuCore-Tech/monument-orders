# Where attachments are stored (checked 2026-12-06)

**Question (plan, Task 6):** does turning on R2 need a payment method on file,
even inside the free allowance?

**What the docs say:**
- R2 get started (developers.cloudflare.com/r2/get-started/): "You need a
  Cloudflare account with an R2 subscription. If you do not have one: ...
  Complete the checkout flow to add an R2 subscription to your account."
- Cloudflare's R2 marketing page says "no credit card required", but
  third-party setup guides report that the first R2 bucket triggers a prompt
  to add a payment method. The official docs don't say either way; they do
  require a separate "checkout flow".

**Decision:** treat R2 as needing a billing step. Attachments go in **Workers
KV** instead (binding `FILES`), which every free account has with no checkout.
- KV value limit: 25 MiB (free and paid), so the 20 MB upload cap fits.
- KV free plan: 1,000 writes a day and 1 GB stored. A shop adds a few files a
  day, so this is plenty. A restore of a backup with more than ~1,000 files
  would need to be spread over more than one day (the restore screen says so).
- The `attachments.r2_key` column keeps its name (renaming would need a table
  rebuild) and now holds the KV key.

If a future version wants R2, add an R2 binding and copy the files across;
don't remove the KV binding until every file has moved.
