# Kickfolio

One program, one container, two doors:

| Door | Port | Who |
| --- | --- | --- |
| Site | 3000 | Visitors |
| Admin | 3001 | You, from home or Tailscale only |

Everything it remembers (database, photos) is in `data/`. Back up that folder. It holds purchase prices.

## Run it on the Mac

    npm install
    npm run build
    npm start

Site: http://localhost:3000. Admin: http://localhost:3001/admin.
The first start prints an admin password once. Change it under Settings.

Tests: `npm test`

## Run it in containers on the Mac

Rancher Desktop must use the `dockerd (moby)` engine (Preferences, Container Engine).

    # 1. stop the copy running outside Docker, it uses the same admin port
    # 2. put a clean copy of the data into a volume (only the first time)
    sqlite3 data/kickfolio.db ".backup data/move.db"
    docker volume create kickfolio-data
    docker run --rm -v kickfolio-data:/to -v "$PWD/data":/from:ro alpine sh -c \
      'cp /from/move.db /to/kickfolio.db && cp -R /from/media /to/ && chown -R 1000:1000 /to'
    # 3. build and start
    docker compose up -d --build
    docker compose ps

Site: http://localhost:8080. Admin: http://localhost:3001/admin (same password as before).
From then on the volume is the real data. `data/` in this folder stays behind as an old copy.

| Container | Job | Can be reached from |
| --- | --- | --- |
| `proxy` | nginx: rate limits, size limits, fixed files, no `/admin` | this machine, port 8080 |
| `app` | the site and the admin | the proxy; admin on this machine, port 3001 |
| `tunnel` | cloudflared, only with `--profile public` | nothing. It dials out |

**After an update:** `docker compose up -d --build`. The data stays in its volume, and new tables and columns are added at the first start.
Make a backup first.

**Who visited what.** The proxy writes one line of JSON per request: time, visitor IP, country, host name, method, path, status, duration, browser.

    docker compose logs -f --no-log-prefix proxy
    docker compose logs --no-log-prefix proxy | grep '^{' | jq -r '[.time,.ip,.host,.method,.path,.status] | @tsv'

Anything after `?` is left out on purpose, because Google sign-in codes travel there. On the Mac the IP is Docker's own address.
The visitor's real IP and country show up once traffic comes through Cloudflare. The newest 30 MB is kept.

The app's own log has one line per action (likes, notes, offers, sign-ins, admin changes), Telegram messages and errors:
`docker compose logs -f --no-log-prefix app`. It never holds names, emails or amounts.

Useful: `docker compose logs -f`, `docker compose down` (keeps the data), `docker compose up -d --build` after changes.
Backup:

    docker compose stop app
    docker run --rm -v kickfolio-data:/from:ro -v "$PWD":/to alpine tar czf /to/kickfolio-backup.tgz -C /from .
    docker compose start app

## Move it to a server through Docker Hub

| What | Where it lives | In the image? |
| --- | --- | --- |
| The program | the two images | yes |
| Database and photos | the volume `kickfolio-data` | no, moved with a backup file |
| Google ID and secret, Telegram and tunnel tokens | `.env` on each machine | no, read when the containers start |

The free Docker plan has one private repository. It can be shared with another project, because the tags differ:
`NAME/REPO:kickfolio-app` and `NAME/REPO:kickfolio-proxy`. The other project's tags are not touched.

On the Mac:

    docker login
    scripts/publish.sh NAME/REPO:kickfolio
    docker compose stop app
    docker run --rm -v kickfolio-data:/from:ro -v "$PWD":/to alpine tar czf /to/kickfolio-backup.tgz -C /from .
    docker compose start app
    ssh USER@SERVER 'mkdir -p kickfolio'
    scp docker-compose.yml env.example kickfolio-backup.tgz USER@SERVER:kickfolio/

On the server, the first time:

    cd ~/kickfolio && mv env.example .env && chmod 600 .env && nano .env
    docker login
    docker volume create kickfolio-data
    docker run --rm -v kickfolio-data:/to -v "$PWD":/from:ro alpine tar xzf /from/kickfolio-backup.tgz -C /to
    docker compose pull && docker compose up -d --no-build

Later updates: `scripts/publish.sh NAME/REPO:kickfolio` on the Mac, then the last line on the server. The data is not touched.
The backup file holds purchase prices and visitors' email addresses. Delete the copies when the move is done.

**Opening it.** Both ports answer only on the server itself. From the Mac:

    ssh -L 8080:127.0.0.1:8080 -L 3001:127.0.0.1:3001 USER@SERVER

Then http://localhost:8080 and http://localhost:3001/admin (run `docker compose down` on the Mac first, it uses the same ports).
Google sign-in works this way without changes. Google refuses plain http and bare IP addresses, except localhost. For a proper
address, let HAProxy serve it over https, set `SITE_BIND` and `PUBLIC_URL` in `.env`, and add `<PUBLIC_URL>/auth/callback` in the Google console.
HAProxy must set `X-Forwarded-Proto: https`. Never point it at port 3001.

## Put it on the internet: a small cloud VM and a Cloudflare tunnel

Nothing at home is involved. If the VM is ever broken into, there is no path from it to the home network. Do not join it to the
home Tailscale network without a rule that stops it from starting connections.

1. **VM.** Google Cloud, `e2-micro`, region `us-west1`, `us-central1` or `us-east1`, 30 GB *standard* disk, Debian. Set a budget alert.
   The VM itself is in the free tier. The tunnel only dials out, but dialling out still needs a route. Pick one:
   - **Own public address, everything inbound blocked:** about 3.65 USD a month. Simplest.
   - **No public address, Cloud NAT:** about 4.67 USD a month plus 0.045 USD per GB. Nothing on the internet can even address the VM.
     Create the VM with "External IPv4: None", then:
     `gcloud compute routers create kick-router --network default --region REGION`
     `gcloud compute routers nats create kick-nat --router kick-router --region REGION --auto-allocate-nat-external-ips --nat-all-subnet-ip-ranges`
   Prices checked December 2026: cloud.google.com/nat/pricing and cloud.google.com/vpc/network-pricing.
2. **Firewall.** Delete the default rules that allow SSH and RDP from anywhere. Add one: allow TCP 22 from `35.235.240.0/20`
   (Google's own SSH relay). No web ports. SSH works with or without a public address:
   `gcloud compute ssh VM_NAME --zone ZONE --tunnel-through-iap` (your Google account needs the role `roles/iap.tunnelResourceAccessor`).
3. **Swap**, because 1 GB of memory is tight for the build:
   `sudo fallocate -l 2G /swap && sudo chmod 600 /swap && sudo mkswap /swap && sudo swapon /swap && echo '/swap none swap sw 0 0' | sudo tee -a /etc/fstab`
4. Install Docker from docker.com's Debian guide. Copy this folder over without `node_modules`, `data` and `Notes`.
   (Or skip the build and pull the images, see the section above.) Copy the backup and unpack it into the volume:
   `docker volume create kickfolio-data && docker run --rm -v kickfolio-data:/to -v "$PWD":/from:ro alpine tar xzf /from/kickfolio-backup.tgz -C /to`
5. **Tunnel.** Cloudflare dashboard, Zero Trust, Networks, Tunnels: create one, copy its token, add a public hostname that points to `http://proxy:8080`.
6. `.env` beside `docker-compose.yml`, then `chmod 600 .env`:

        PUBLIC_URL=https://your-address
        TUNNEL_TOKEN=...
        GOOGLE_CLIENT_ID=...
        GOOGLE_CLIENT_SECRET=...

7. `docker compose --profile public up -d --build`

**The admin on the VM.** It is never public, so there is nothing to switch on and off. When you want it, open a private line:

    gcloud compute ssh VM_NAME --zone ZONE --tunnel-through-iap -- -L 3001:127.0.0.1:3001

Then open http://localhost:3001/admin on the Mac. Close the terminal and it is gone. (Stop any local copy first, it uses the same port.)

**Forgot the admin password:** stop the app, delete the row `admin_hash` from the `settings` table, start it, read the new one with `docker compose logs app`.

## Google sign-in (asking to see the total, and offers)

1. Google Cloud console, APIs and Services, Credentials, Create OAuth client ID, Web application.
2. Redirect address: `<PUBLIC_URL>/auth/callback`
   For a test on the Mac in containers: `http://localhost:8080/auth/callback`
3. Put the ID and secret in `.env` and restart.
4. Anyone can sign in. That alone shows no prices. They press "Ask to see it", and you approve or decline under "Who sees prices".
   You can also add an address there yourself.

## Telegram messages

Make a bot with @BotFather, press Start in its chat, and put `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in `.env`. Then `docker compose up -d --no-build`.
Settings in the admin has a test button. Offers, notes, comments and requests arrive within seconds, likes are collected for two minutes,
and there is never more than one message a minute. Email addresses and purchase prices are never sent.

## Selling a pair

Open the shoe in the admin, tick "This pair is for sale" and save. It gets a yellow tag on its box and a place under "Up for grabs".
The asking price and condition are public. Offers are private and arrive under "Offers". Tick "Sold" to take a pair off the site;
what you paid for it stays in the total.

## True 3D models

A shoe's admin page takes a `.glb` file. With one, the shoe turns all the way round. Without one, its photo gets depth and turns part way.
Export without Draco, Meshopt or KTX2 compression, up to 25 MB.

## Stock photos

They belong to the shops and brands. Each photo's source page is kept in the database.
Settings has a switch that hides all of them. Use it before the site goes public, unless you have permission or your own photos.

`scripts/fetch-stock.mjs` and `scripts/fetch-news.mjs` look for photos by style code, and `scripts/import-content.mjs` adds what they find.

## Shoes without a background

Each new photo gets a second copy with the background removed, which rises out of the box. On a Mac this uses the built-in
Vision framework (build it once: `swiftc -O tools/cutout.swift -o data/tools/cutout`). In the container only plain, even
backgrounds can be removed. For photos with a busy background, upload on the Mac, or run `node scripts/cut-photos.mjs` there.
