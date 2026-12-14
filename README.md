# Westie Ada — stroller leash

Serve dist/ at the domain root. The current checkout is Stripe sandbox only. No shipping charge, email automation or fulfillment. The archived guide stays outside the web root.

Use Node 22.13+ and npm ci. Supply STRIPE_SECRET_KEY, STRIPE_PUBLIC_KEY and STRIPE_WEBHOOK_SECRET via a private service environment. Run node server/catalog-setup.mjs with the sandbox key to provision the product and fixed prices in dist/prices.json. Keep generated server/price-ids.json on the server. Deploy dist/catalog.mjs and dist/prices.json alongside the backend, matching the public files. Run npm run test:integration and npm start. Proxy /api to the loopback server and set X-Forwarded-For on the trusted proxy. Use DATA_DIR for persistent SQLite storage.

The endpoint /api/stripe/webhook handles checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed and checkout.session.expired. Only a signed webhook updates the paid status. The selected destination determines currency. Other destinations use EUR without a shipping address in this test flow. Restrict destinations to shipping zones before selling.

Place DB-IP Country Lite at /opt/pet-guide/country.mmdb or set COUNTRY_DB. Refresh from https://db-ip.com/db/download/ip-to-country-lite monthly. The footer includes attribution.
