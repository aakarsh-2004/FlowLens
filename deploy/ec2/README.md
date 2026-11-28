# Simple EC2 deployment with PM2

Use your existing SSH login user for the repository and **both app processes**.
No extra application user, API systemd unit, permission groups, or copying files
to `/var/www` is needed. Nginx remains the system service handling domains/HTTPS.

These commands target Ubuntu 22.04/24.04 with Node.js 24 and the existing Neon
database. They have not been run on your EC2 instance by this agent.

```text
flowlens.aakarshh.xyz     → Nginx → PM2 flowlens-web :8080 → client/dist
api.flowlens.aakarshh.xyz → Nginx → PM2 flowlens-api :3000 → Neon
```

## 1. Install the tools

Over SSH, install missing tools on Ubuntu:

```bash
sudo apt update
sudo apt install -y nginx git curl ca-certificates build-essential dnsutils
curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/nodesource_setup.sh
sudo bash /tmp/nodesource_setup.sh
sudo apt install -y nodejs
sudo npm install -g pnpm@10.33.0 pm2
sudo systemctl enable --now nginx
```

Use `sudo` for OS/global installations, but run all `pm2 start`, `stop`, `restart`,
`logs`, and `save` commands as your normal SSH user. Do not use `sudo pm2 start`:
that would create a separate root-owned PM2 process list.

## 2. Open your checkout

If the project is already cloned, `cd` into that checkout. Otherwise:

```bash
git clone YOUR_REPOSITORY_URL ~/FlowLens
cd ~/FlowLens
```

The PM2 configuration resolves paths from its own location, so the checkout can
be in your home directory or your existing `/opt/flowlens` folder. Run subsequent
commands from the repository root unless a command changes directories. Transfer
or push/pull the latest deployment files before using them on EC2.

If you installed the previous API service, stop it once before starting PM2:

```bash
# Only needed if you installed the earlier systemd setup:
sudo systemctl disable --now flowlens-api
```

This prevents two API processes from competing for port 3000. The old `flowlens`
account can remain unused; there is no need to delete it or move the checkout.

## 3. Configure backend environment

If `api/.env` already has the correct database URL and secret, **keep it** and
edit only the needed settings. Otherwise copy the blank template:

```bash
cp deploy/ec2/api.env.example api/.env
nano api/.env
chmod 600 api/.env
```

```dotenv
DATABASE_URL="YOUR_NEON_POSTGRES_CONNECTION_STRING"
JWT_SECRET="YOUR_RANDOM_SECRET"
PORT=3000
CLIENT_ORIGIN="https://flowlens.aakarshh.xyz"
```

Generate a fresh secret if necessary:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keep Neon's SSL parameters. The API loads `.env` from `api/`; the PM2 config sets
the working directory automatically. No database credentials go in the PM2
config or frontend environment. The PM2 config fixes the API port to 3000 and
production CORS origin to `https://flowlens.aakarshh.xyz`.

## 4. Build both apps

From the repository root:

```bash
cd api
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm exec prisma migrate deploy

cd ../client
npm ci
VITE_API_URL=https://api.flowlens.aakarshh.xyz/api/v1 npm run build
cd ..
```

The tracked `client/.env.production` also contains this API URL. The explicit
build variable prevents an old shell setting from overriding it. Build on Linux;
do not copy Windows node_modules to EC2. Keep development dependencies installed
during the build because TypeScript, Vite, and Prisma need them.

PM2 serves the built frontend using its own static SPA server. It does not run
the Vite development or preview server. The API runs compiled `dist/src/server.js`.

## 5. Start both apps with PM2

From the repository root, as your normal SSH user:

```bash
pm2 start deploy/ec2/ecosystem.config.js
pm2 status
pm2 save
curl -fsS http://127.0.0.1:3000/health
curl -I http://127.0.0.1:8080/
```

You should see `flowlens-api` and `flowlens-web` online. The health endpoint
returns `{"status":"ok"}` and the frontend returns HTTP 200. Opening a project
after login additionally checks the database connection.

For automatic recovery after an EC2 reboot:

```bash
pm2 startup
# Run the exact sudo command PM2 prints for your current SSH user.
pm2 save
```

PM2 generates its own boot integration. You do not need to write or maintain a
custom systemd unit. This does not replace Nginx, which remains enabled separately.

## 6. Domains and Nginx

Associate an Elastic IP with EC2 and add these records in the authoritative DNS
zone for `aakarshh.xyz` (Hostinger if that is where your nameservers point):

| Type | Name | Value |
| --- | --- | --- |
| A | flowlens | EC2 Elastic IPv4 address |
| A | api.flowlens | The same EC2 Elastic IPv4 address |

Keep unrelated website/email records. Replace conflicting A/CNAME records only
for these hostnames; remove old AAAA records unless EC2 IPv6 is configured.
Elastic/public IPv4 addresses incur AWS charges. Associating an Elastic IP can
change the IP you use for SSH.

Allow ports **80 and 443** publicly in the EC2 security group, and restrict
port **22** to your IP. Keep **3000, 8080, 5173, and 5432 closed publicly**.
If UFW is already enabled, allow OpenSSH and Nginx Full there as well.

Install the Nginx template from the repository root:

```bash
sudo install -m 644 deploy/ec2/nginx.conf /etc/nginx/sites-available/flowlens
sudo ln -sfn /etc/nginx/sites-available/flowlens /etc/nginx/sites-enabled/flowlens
sudo nginx -t
sudo systemctl reload nginx
curl -I -H 'Host: flowlens.aakarshh.xyz' http://127.0.0.1/
curl -fsS -H 'Host: api.flowlens.aakarshh.xyz' http://127.0.0.1/health
```

The template sends frontend traffic to port 8080 and API traffic to port 3000.
It preserves `/api/v1/...`; Express manages API routing and CORS.

If Certbot already configured HTTPS on this machine, do not overwrite its active
server blocks blindly. Back up `/etc/nginx/sites-available/flowlens`, change only
the frontend `location /` to `proxy_pass http://127.0.0.1:8080;`, and remove old
frontend `root`, `index`, `try_files`, `/assets/`, and `= /index.html` locations.
Keep Certbot's certificate/redirect settings and the existing API server block.
Test with `sudo nginx -t` before reloading.

## 7. Enable HTTPS on a new installation

Once both DNS records resolve to EC2 and HTTP is reachable:

```bash
dig +short A flowlens.aakarshh.xyz
dig +short A api.flowlens.aakarshh.xyz
sudo apt install -y snapd
sudo snap install --classic certbot
sudo /snap/bin/certbot --nginx --redirect -d flowlens.aakarshh.xyz -d api.flowlens.aakarshh.xyz
sudo /snap/bin/certbot renew --dry-run
```

Now visit `https://flowlens.aakarshh.xyz`. Browser API requests should go to
`https://api.flowlens.aakarshh.xyz/api/v1/...`. Both hostnames need valid HTTPS.

## Daily commands

Run these from the same SSH user:

```bash
pm2 status
pm2 logs flowlens-api --lines 100
pm2 logs flowlens-web --lines 100

pm2 stop flowlens-api
pm2 start flowlens-api
pm2 restart flowlens-api

pm2 stop flowlens-web
pm2 start flowlens-web
pm2 restart flowlens-web

# Manage both FlowLens apps together, without affecting other PM2 apps:
pm2 stop deploy/ec2/ecosystem.config.js
pm2 startOrRestart deploy/ec2/ecosystem.config.js
pm2 save
```

After editing `api/.env`, restart `flowlens-api` so dotenv reloads it. After
changing frontend code or the API URL, rebuild `client/` and restart
`flowlens-web`. Restarting alone does not rebuild either app.

For updates, pull the reviewed commit, repeat the build/migration steps, then:

```bash
pm2 startOrRestart deploy/ec2/ecosystem.config.js
pm2 save
```

No rsync or Nginx file changes are needed for normal frontend updates. If Nginx
returns 502, check `pm2 status`, the two local curl checks, and
`sudo tail -n 100 /var/log/nginx/error.log`.

If port 8080 returns **404** despite `flowlens-web` being online, verify that
`client/dist/index.html` exists and that `PM2_SERVE_HOMEPAGE` is `/index.html`
(with a leading slash, not `./index.html`). PM2 concatenates this URL path with
the static directory, so the dot-prefixed form can resolve to `client/dist./index.html`.
After correcting the ecosystem file, apply its environment again:

```bash
ls -l client/dist/index.html
pm2 restart deploy/ec2/ecosystem.config.js --only flowlens-web --update-env
pm2 save
curl -I http://127.0.0.1:8080/
curl -I -H 'Host: flowlens.aakarshh.xyz' http://127.0.0.1/
```

Both checks should return 200. Restart from the ecosystem file rather than only
by process name, so PM2 picks up the corrected static-server environment.

References: [PM2 static SPA server](https://pm2.keymetrics.io/docs/usage/expose/),
[PM2 startup/save](https://pm2.keymetrics.io/docs/usage/startup/),
[PM2 process management](https://pm2.keymetrics.io/docs/usage/process-management/),
[Hostinger DNS](https://www.hostinger.com/support/1583227-how-to-point-a-domain-to-your-vps-at-hostinger/),
[Certbot](https://certbot.eff.org/instructions?os=snap&ws=nginx).
