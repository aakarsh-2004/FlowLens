# Deploy FlowLens to one EC2 instance

These commands target a fresh **Ubuntu 24.04 or 22.04** EC2 instance, Node.js 24,
and the existing Neon PostgreSQL database. Amazon Linux needs different package
and Nginx installation commands. Execute the commands over SSH on EC2; they have
not been executed on an EC2 instance by this agent.

```text
https://flowlens.aakarshh.xyz     → Nginx → built React files
https://api.flowlens.aakarshh.xyz → Nginx → Express on port 3000 → Neon
```

Only Nginx needs public HTTP/HTTPS access. Vite is used to build the frontend;
neither its dev server nor port 5173 is needed in production.

## 1. EC2 networking and Hostinger DNS

Allocate an Elastic IP in the EC2 console and associate it with your instance.
This provides a stable address for the DNS record. AWS charges for public IPv4
addresses, including Elastic IPs. Associating an Elastic IP replaces the current
public IPv4 address, so reconnect SSH using the Elastic IP if needed.

Edit the instance's security-group inbound rules:

| Port | Allowed source | Purpose |
| --- | --- | --- |
| 22 / TCP | Your current public IP /32 | SSH |
| 80 / TCP | 0.0.0.0/0 | HTTP and certificate validation |
| 443 / TCP | 0.0.0.0/0 | HTTPS |

Add IPv6 HTTP/HTTPS rules only if you actually configure IPv6. Leave ports 3000,
5173, and 5432 closed publicly. The instance needs outbound HTTPS and connectivity
to Neon. If UFW is already enabled, allow OpenSSH and `Nginx Full` there too.

In Hostinger hPanel, open the domain's DNS records. Use the DNS provider serving
your authoritative nameservers; buying a domain at Hostinger does not guarantee
Hostinger currently hosts its DNS. In the DNS zone for `aakarshh.xyz`, add both records:

| Type | Name | Value |
| --- | --- | --- |
| A | flowlens | Your EC2 Elastic IPv4 address |
| A | api.flowlens | The same EC2 Elastic IPv4 address |

Both hostnames point to the same EC2 instance. Nginx selects frontend or backend
using the request hostname. Keep any website at `aakarshh.xyz` unchanged.
Remove/replace conflicting A/CNAME records only for these two hostnames. Remove
old AAAA records for these names unless they point to configured EC2 IPv6.
Keep unrelated MX/TXT and other records intact. No nameserver transfer is needed
when the authoritative DNS is already managed at Hostinger.

Confirm propagation before requesting HTTPS:

```bash
dig +short A flowlens.aakarshh.xyz
dig +short A api.flowlens.aakarshh.xyz
dig +short AAAA flowlens.aakarshh.xyz
dig +short AAAA api.flowlens.aakarshh.xyz
```

## 2. Install the runtime and Nginx

```bash
sudo apt update
sudo apt install -y nginx git curl ca-certificates build-essential rsync dnsutils
curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/nodesource_setup.sh
sudo bash /tmp/nodesource_setup.sh
sudo apt install -y nodejs
sudo npm install -g pnpm@10.33.0
node --version
pnpm --version
sudo systemctl enable --now nginx
```

NodeSource installs Node at `/usr/bin/node`, matching the service file. If using
a different installation method, adjust `ExecStart` to the actual absolute Node
path. An NVM installation inside a home directory is incompatible with this
service's `ProtectHome=true` setting.

## 3. Clone the application

Use your SSH login user as the deployment owner, and a separate unprivileged
account for the running API. Replace `YOUR_REPOSITORY_URL` before executing:

```bash
sudo install -d -m 755 -o "$USER" -g "$(id -gn)" /opt/flowlens
git clone YOUR_REPOSITORY_URL /opt/flowlens
cd /opt/flowlens
id flowlens >/dev/null 2>&1 || sudo useradd --system --no-create-home --home-dir /opt/flowlens --shell /usr/sbin/nologin flowlens
```

For a private repository, configure a GitHub deploy key or interactive Git
authentication; do not embed a token in a clone URL or commit credentials.
If you already cloned elsewhere, either move it intentionally to this location
or update all paths in the service and guide. The latest deployment templates
must be pushed to your remote before EC2 can clone/pull them.

## 4. Configure backend secrets

```bash
cd /opt/flowlens
cp deploy/ec2/api.env.example api/.env
chmod 600 api/.env
nano api/.env
```

Set your Neon connection string, a **new** randomly generated JWT secret, and
the real public origin. To generate the JWT secret:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The resulting file should have these keys, with real values:

```dotenv
DATABASE_URL="YOUR_NEON_POSTGRES_CONNECTION_STRING"
JWT_SECRET="YOUR_NEW_RANDOM_SECRET"
PORT=3000
CLIENT_ORIGIN="https://flowlens.aakarshh.xyz"
```

Keep Neon's SSL parameters. Never put DATABASE_URL or JWT_SECRET in any
`VITE_` variable: Vite variables are included in browser code. Do not reuse a
secret from a tracked example file. The service receives variables from `.env`
and uses the same working directory as local development.

```bash
sudo chgrp flowlens api/.env
chmod 640 api/.env
```

## 5. Build the backend and frontend

```bash
cd /opt/flowlens/api
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm exec prisma migrate deploy

cd /opt/flowlens/client
npm ci
VITE_API_URL=https://api.flowlens.aakarshh.xyz/api/v1 npm run build

sudo install -d -m 755 -o "$USER" -g www-data /var/www/flowlens
rsync -a --delete /opt/flowlens/client/dist/ /var/www/flowlens/
```

Dependencies needed for compilation are required during the build; do not use a
production-only dependency install before compiling TypeScript. Prisma client
generation is included in the backend build. Backend installation skips the
repository's optional postinstall skill sync and dependency install scripts;
Prisma generation runs explicitly during build, and bcrypt 6 ships prebuilt
native binaries. Build for Linux on EC2 rather than copying Windows node_modules.

The frontend's tracked `client/.env.production` sets
`VITE_API_URL=https://api.flowlens.aakarshh.xyz/api/v1`. A normal production
`npm run build` uses this setting automatically; the explicit setting above also
overrides any environment variables left from a previous same-domain build.
Development continues to use localhost. The API base includes `/api/v1` because
Express still serves its existing versioned routes.

Frontend and API now have different origins. Set backend `CLIENT_ORIGIN` to
`https://flowlens.aakarshh.xyz` exactly, with no trailing slash. Express already
handles CORS preflight requests and permits Authorization/JSON headers. Do not
add another set of CORS headers in Nginx. JWTs use Bearer headers, so this setup
does not require cross-domain cookies or a `credentials` flag.

`migrate deploy` applies pending migrations without resetting data. Using the
same Neon URL as development shares that existing data. Use a separate Neon
database/branch URL if you want an isolated deployment. Do not use `migrate reset`
or `db push --force-reset` for deployment.

## 6. Keep the backend running with systemd

```bash
cd /opt/flowlens
sudo install -m 644 deploy/ec2/flowlens-api.service /etc/systemd/system/flowlens-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now flowlens-api
sudo systemctl status flowlens-api --no-pager
curl -fsS http://127.0.0.1:3000/health
```

The health endpoint should return `{"status":"ok"}`. It checks that Express is
running; logging in and opening a project additionally verify the database path.
The service starts on boot and restarts on failure. Do not run `pnpm dev` or an
additional API process on port 3000 alongside it.

## 7. Configure Nginx

```bash
cd /opt/flowlens
sudo install -m 644 deploy/ec2/nginx.conf /etc/nginx/sites-available/flowlens
```

The supplied configuration already contains two server blocks with your exact
hostnames: one serves React; the other forwards requests to Express. Enable it:

```bash
sudo ln -sfn /etc/nginx/sites-available/flowlens /etc/nginx/sites-enabled/flowlens
sudo nginx -t
sudo systemctl reload nginx
curl -I -H 'Host: flowlens.aakarshh.xyz' http://127.0.0.1/
curl -fsS -H 'Host: api.flowlens.aakarshh.xyz' http://127.0.0.1/health
curl -i -H 'Host: api.flowlens.aakarshh.xyz' http://127.0.0.1/api/v1/me
```

The frontend should return `200`; the API health check should return JSON
`{"status":"ok"}`; `/api/v1/me` without a token should return
JSON `401`, demonstrating that API proxying reaches Express. Use the domain
instead of the raw IP to select this virtual host; the Ubuntu default site can
continue serving the raw-IP request. Do not sign in until HTTPS is enabled.

The template preserves the `/api/v1` prefix in `proxy_pass`. Do not append a
trailing slash to the proxy URL, which would change path forwarding. Only
`/var/www/flowlens` is served publicly, not the repository or `.env` file.

## 8. Enable HTTPS

After both DNS names resolve to EC2 and ports 80/443 are open, install Certbot following
its official snap instructions. On a fresh Ubuntu instance:

```bash
sudo apt install -y snapd
sudo snap install --classic certbot
sudo /snap/bin/certbot --nginx --redirect -d flowlens.aakarshh.xyz -d api.flowlens.aakarshh.xyz
sudo /snap/bin/certbot renew --dry-run
```

Supply your email and accept the certificate terms when prompted. Certbot
installs the certificate and HTTP-to-HTTPS redirect; its renewal timer handles
renewals. If using multiple hostnames, include each with `-d` only after its DNS
resolves correctly and it appears in `server_name`.

Open `https://flowlens.aakarshh.xyz`, sign in, open a project, and inspect the
browser Network panel. API requests should target
`https://api.flowlens.aakarshh.xyz/api/v1/...`.

Verify the production origin is permitted:

```bash
curl -i -X OPTIONS https://api.flowlens.aakarshh.xyz/api/v1/auth/login \
  -H 'Origin: https://flowlens.aakarshh.xyz' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: authorization,content-type'
```

Expect `204` and `Access-Control-Allow-Origin: https://flowlens.aakarshh.xyz`.
Certificate validation must succeed for **both** hostnames before signing in.
If converting an existing installation, update the deployed `api/.env`, restart
`flowlens-api`, rebuild/re-publish the frontend, and configure both Nginx hosts.
Take a backup of the current enabled Nginx config before replacing it. If Certbot
already configured HTTPS, keep the backup and immediately re-run the two-domain
Certbot command after installing and testing this HTTP bootstrap configuration.

## Updates and troubleshooting

From the deployment checkout, pull the intended reviewed branch/commit. Then
reinstall with the same package commands, rebuild both apps, apply migrations,
restart `flowlens-api`, publish client/dist with the same rsync command, and
reload Nginx if its configuration changed. Build and migrate successfully before
restarting the running API. Do not overwrite Certbot's active configuration with
the HTTP bootstrap template after HTTPS has been installed.

```bash
sudo journalctl -u flowlens-api -n 100 --no-pager
sudo tail -n 100 /var/log/nginx/error.log
sudo nginx -t
sudo systemctl status nginx flowlens-api --no-pager
```

- **502:** check API service logs, environment file access, and the local health
  endpoint. Ensure the configured Node executable exists.
- **Default Nginx page:** check DNS, `server_name`, enabled-site symlink and Host
  header; raw-IP requests may select the default site.
- **Browser calls localhost or the frontend API path:** rebuild with
  `VITE_API_URL=https://api.flowlens.aakarshh.xyz/api/v1`, publish the
  rebuilt dist directory, and reload the browser.
- **Certbot fails:** check public DNS, conflicting AAAA/CAA records, security
  groups, any OS firewall, and that HTTP reaches this instance from the internet.
- **Login works but project reads fail:** check Neon connection details and
  migration status in API logs; the health endpoint alone does not query Neon.

References: [AWS Elastic IPs](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/elastic-ip-addresses-eip.html),
[AWS security groups](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html),
[Hostinger DNS](https://www.hostinger.com/support/1583227-how-to-point-a-domain-to-your-vps-at-hostinger/),
[NodeSource](https://github.com/nodesource/distributions),
[Nginx proxy_pass](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass),
[Certbot Nginx setup](https://certbot.eff.org/instructions?os=snap&ws=nginx).
