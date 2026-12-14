# Westie Ada — stroller leash

Serve dist/ at the domain root. The shop prepares an email request for a 300 DKK item. No card is charged. Keep archive/guide outside the web root. The historical guide checkout is disabled unless GUIDE_CHECKOUT=enabled.

Replace dist/assets/leash-{1,2,3}.webp with square photos and update alt text in index.html. Check GLS Denmark rates in shop.js before changing shipping terms. These are estimates for one parcel up to 1 kg, not purchased labels.

Run npm ci with Node 22.13+ and the existing sandbox environment. Proxy /api to the loopback server with a trusted proxy setting X-Forwarded-For. Place DB-IP Country Lite at /opt/pet-guide/country.mmdb or set COUNTRY_DB. Refresh from https://db-ip.com/db/download/ip-to-country-lite monthly. The footer includes attribution. The market endpoint refreshes ECB rates every six hours. dist/rates.json is the dated fallback. Browser locale and manual country selection work without the database.
