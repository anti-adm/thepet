# Westie Ada — stroller leash

Serve dist/ at the domain root. Checkout defaults to sandbox. The live service uses deploy/stripe-live.conf, a separate restricted key and server/price-ids-live.json. Keep live credentials outside the repository. Stripe receives receipt_email for live payments. Carrier booking is manual. The archived guide stays outside the web root.

Use Node 22.13+ and npm ci. Supply STRIPE_SECRET_KEY, STRIPE_PUBLIC_KEY and STRIPE_WEBHOOK_SECRET via a private service environment. Run node server/catalog-setup.mjs with the sandbox key to provision the product and fixed prices in dist/prices.json. Keep generated server/price-ids.json on the server. Deploy dist/catalog.mjs and dist/prices.json alongside the backend, matching the public files. Run npm run test:integration and npm start. Proxy /api to the loopback server and set X-Forwarded-For on the trusted proxy. Use DATA_DIR for persistent SQLite storage.

The endpoint /api/stripe/webhook handles checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed and checkout.session.expired. The signed webhook, customer return and live reconciliation worker retrieve the session from Stripe and verify its mode, order ID, product, currency, shipping and total before queuing fulfillment. The selected destination determines currency. Choose a specific destination before checkout.

## Fixed-rate shipping

POST /api/shipping returns estimates by country, postal code and quantity. Checkout revalidates the address fields, selected method and total on the server. DK 2980 is the dispatch postcode. Each unit adds 500 g to a single parcel, capped at 20 kg with a lower PostNord quantity cap of 15. No inventory is tracked.

The tables in server/shipping.mjs use [GLS](https://gls-group.com/DK/da/gls-prisliste-fra-pakkeshop/) and [PostNord](https://www.postnord.dk/siteassets/pdf/priser/2026/prisark-pakker-udl---maj-2026-v2.pdf) public prices and fixed conversion factors rounded up to whole currency units. Run node server/shipping-test.mjs and node server/orders-test.mjs. Before live use, confirm the destination list, outer package dimensions, carrier service availability, exceptions, fees, currency conversion and rates. These estimates do not validate street addresses or book shipments.

Place DB-IP Country Lite at /opt/pet-guide/country.mmdb or set COUNTRY_DB. Refresh from https://db-ip.com/db/download/ip-to-country-lite monthly. The footer includes attribution.

## Order desk

The signed checkout webhook verifies orders with Stripe and records fulfillment and one outbox job per authorized private chat in the same SQLite transaction. The mail worker sends payment and shipping updates for live orders only. Test orders are labelled in Telegram and never trigger a physical shipment. The operator must manually confirm tracking and delivery. A status change updates original notifications on a best-effort basis. Reopen the card for authoritative state. Refunds and disputes still require manual review in Stripe.

Set ADA_ADMINS to comma-separated numeric IDs in /etc/westie-ada/admins.env and ADA_BOT_TOKEN in /etc/westie-ada/orders.env (root-only). Install deploy/ada-admins.conf as a pet-guide.service drop-in and deploy/ada-orders.service as the polling worker. Restart both units after changing admins. Run only one poller per token. Each operator starts the bot in private. Use /start, /waiting, /sent, /cancel or send WA-00001. Failed jobs retry up to 12 attempts. /start requeues undelivered jobs for that operator. If Telegram accepts a message but times out before its response arrives, the retry may produce a duplicate card, not a second order.

Run node server/orders-test.mjs before deploying. Keep the bot token outside the repository and web root.


## Order emails

Install deploy/ada-mail.service and supply RESEND_API_KEY, EMAIL_FROM and EMAIL_REPLY_TO in /etc/westie-ada/mail.env (root-only). Verify the sending domain in Resend. The separate Stripe receipt remains enabled. Run node server/orders-test.mjs before deploying changes to the queue.

The same transaction that records a paid order inserts the paid email job. Confirming dispatch with a tracking number creates a shipped job. The worker uses one Resend idempotency key per order and event and retries up to 24 attempts with backoff. An accepted API request is not proof of inbox delivery. Check the Resend dashboard for bounces. After correcting sender configuration, requeue only failed, unaccepted jobs and check for prior submissions before retrying outside the Resend 24-hour deduplication window. The Telegram order card shows current email status on refresh.

## Withdrawals and incident handling

The form at /returns.html posts to /api/withdraw. Requests matching a paid live order and checkout email enqueue an acknowledgement and one Telegram job per operator. The public response deliberately hides whether an order exists. Check /returns, verify the quantity against the order and process the decision in Stripe. Closing a request leaves a held order on hold. Release it only after verifying the outcome. Use /start to refresh the keyboard.

Configure the existing live Stripe destination to also receive payment_intent.payment_failed, charge.dispute.created and charge.refunded for incident reporting. In Resend subscribe https://westieada.com/api/resend/webhook to email.delivered, email.delivery_delayed, email.bounced, email.failed, email.suppressed and email.complained. Load RESEND_WEBHOOK_SECRET from /etc/westie-ada/resend-webhook.env via an optional EnvironmentFile drop-in on pet-guide.service, then restart it. Use the Resend signing secret for that destination only. Without it, the application rejects all delivery events and the monitor can only report queue failures.

## Operations

Install deploy/backup.py and deploy/monitor.py in /opt/pet-guide/ops and the four matching service and timer files in /etc/systemd/system. Pre-create /var/backups/westie-ada with mode 0700. After the application migrates the database, run systemctl daemon-reload, systemctl start ada-backup.service and systemctl enable --now ada-backup.timer ada-monitor.timer. Check journalctl -u ada-backup -u ada-monitor.

Snapshots run every six hours UTC. Each is restored to a temporary file and checked before rotation (56 copies on the same host). For disaster recovery, maintain a separate encrypted off-site copy. To recover, stop the API and both workers, preserve the current database including WAL and SHM, and restore a verified snapshot to a clean orders.sqlite with the original ownership and permissions. Reconcile intervening orders against Stripe and check the notification queue for duplicate sends before restarting workers. The two-minute on-host monitor cannot report a total host or network outage. Use an independent HTTPS monitor for that case.

## Private panel at /desk/

Install the desk directory alongside server and dist on Vultr. Run npm ci --omit=dev --ignore-scripts in desk and node desk/test.mjs from the project root. Install deploy/ada-desk.service, include deploy/desk.caddy in the westieada.com site block before the public file server, validate and reload Caddy. Deploy the matching server/bot.mjs and server/desk-auth.mjs, restart ada-orders and enable ada-desk. The desk shares the orders database and ADA_ADMINS with the bot. Keep the bot token and Stripe credentials out of the web service. Use port 8793 on loopback only. Start the new service before enabling the updated backup checks.

The sign-in button links to @WestiaAdaBot with a single-use request. The operator checks the four digits against their own browser and approves in a private chat. A separate HttpOnly browser cookie is required to redeem approval. Login attempts expire after three minutes. Sessions expire after an hour idle or twelve hours total. /desk opens the panel. /logout in the bot revokes that operator's sessions. Removing an administrator requires updating the shared allowlist and restarting the desk, bot and checkout services.

All approved operators can read and reply to westieada@westieada.com using a Gmail app password stored as GMAIL_APP_PASSWORD in /etc/westie-ada/gmail.env, mode 0600. Revoke it in Google when rotating. Inbox view fetches 20 messages per page over TLS and renders plain text. Open large messages and attachments in Gmail. Marking a message read is explicit. Check Sent in Gmail after ambiguous SMTP failures. The desk stores fingerprints to block repeated identical replies and does not archive message bodies.

The dashboard refreshes orders every eight seconds while visible. Shipment, review, hold and return actions share the bot's state machine. Database triggers enqueue edits to original Telegram cards. Only the initial dispatch queues a shipping email. Real refunds remain manual in Stripe. Run the existing orders and shipping tests plus desk/test.mjs after changing shared logic. The monitor also checks /desk/ and ada-desk. Backups exclude active login requests and sessions.
