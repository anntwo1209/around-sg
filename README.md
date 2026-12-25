# Around SG
Singapore public transport routes and live bus arrivals, installable on a phone.

## Put it online
1. Put these files in a GitHub repository and import it in Vercel (no build settings needed).
2. In Vercel: Project > Settings > Environment Variables, add `LTA_ACCOUNT_KEY`, `ONEMAP_EMAIL` and `ONEMAP_PASSWORD`.
3. Redeploy, then open the site on your phone and add it to the Home Screen.

## Check the code
Run `npm test` (Node 20 or newer, nothing to install).

## Good to know
- Bus times are live from LTA; timetable times are labelled on the Bus tab and marked `~` in routes. Train times in routes are estimates from the timetable.
- `mrt-map.svg` is a reviewed copy of Aforl's map on Wikimedia Commons (CC BY-SA 3.0). Replace it by hand when the network changes.
- `vendor/` holds Leaflet 1.9.4 (BSD 2-Clause).
- Server functions limit requests per visitor and refuse calls from other websites.

Never put keys or passwords in any file here.
