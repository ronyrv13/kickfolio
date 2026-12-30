# Action items

Waiting on the owner
- [ ] Forwarder fees for both Shout! Dunks and Doggy Runner Otto (when they arrive)
- [ ] Second Shout! (UK 9.5): real price paid, and an asking price if wanted
- [ ] 2025 story, About text; check the SNKRS story and the ten Holy Grails (my picks, editable in the admin)
- [ ] Site name: an iOS app called KickFolio (sneaker collections too) already exists. Keep or rename before going public
- [x] Google VM: public IP, all incoming traffic blocked (decided)
- [x] "Through a freight forwarder" removed from the pop-ups and from the public data; only the SNKRS story mentions it, and that story no longer mentions customs
- [x] Admin accepts iPhone HEIC photos (server/heic.js)
- [x] Private photo gallery: general photos, sign-in needed (admin > Gallery, server/gallery.js, files in data/gallery)
- [x] Likes, comments (approved first) and replies on gallery photos (admin > Notes)
- [x] Live at https://kickfolio.ronylabs.net through the Cloudflare tunnel (user confirmed)
- [x] Google sign-in on that address works, app published (user confirmed)
- [ ] Own photos. Hide stock photos in Settings before going public, unless permitted

Research
- [x] First ten shoes researched and added (doubts are under "unsure" in db/content.json)
- [x] Stories for 50 more shoes and materials for 65, written from the saved shop text (71 of 95 have a story, 76 have materials)
- [x] First 10 of the 21 special pairs researched and added
- [x] Other 11 special pairs researched and added; research finished
- [x] Stories for Jordan Trunner, Dunk Low Wizard, Ava Rover (from the owner): every shoe has a story
- [x] Materials for every shoe (last 11 from the owner)
- [x] Dunk High renamed Light Bone; GEL-NYC is the atmos "Iceberg" (Hyouzan)
- [x] AJ1 High "Game Royal" renamed Air Jordan 1 High OG "Royal"
- [x] Nathan Bell: bought December 2021, Amazon India (confirmed)
- [x] Missing colorways (given by the owner 2026-12-23)
- [x] Gully Labs style code GL1_BAA_ECO_M (given by the owner)

Build
- [x] Every shoe in side view, toe pointing left (applied by the server once, at its next start)
- [x] Brand marks on the month boxes, two more title animations (shoelace bow, running pair)
- [x] Tests: price cannot be opened from the browser; uploads lose all metadata
- [x] Runs on the homelab through HAProxy (temporary)
- [x] Google VM: publish the latest images, fresh backup from the homelab, Cloudflare tunnel, admin through IAP
- [ ] Full test there: sign-in, price request, offer, admin, visitor log
- [x] /admin gives 404 publicly; Cloudflare bot protection, HTTPS and anti-spoofing DNS records on (user confirmed)
- [ ] Confirm two-step login on Google, Cloudflare and Docker Hub
- [x] Google sign-in app: public redirect address added, app published
- [x] Old copies and the first sketch removed from the Mac folder
- [ ] Confirm kickfolio-*.tgz is deleted on the Google VM and the homelab (gone from the Mac)
- [x] Telegram messages for offers, notes, comments, requests and likes (server/notify.js); needs the two values in .env
- [ ] Decide: list the site in Google Search? It asks not to be listed today (robots.txt, meta tag, X-Robots-Tag)
- [ ] Admin from the phone over Tailscale: tag the VM, one rule in, none out
- [x] Code in a private GitHub repo, homelab refreshed
- [ ] True 3D models (.glb) for the grails: upload works, models still to be made
- [x] Google sign-in works with real credentials (on the Mac)
- [ ] Background cleanup for phone photos inside the container (works on the Mac; the container handles plain backgrounds only)
- [ ] Gully Labs logo (its name is set in type)
