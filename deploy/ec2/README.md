# Deploy FlowLens on Ubuntu EC2

FlowLens uses one Ubuntu EC2 instance and the `ubuntu` SSH account. The checkout is at `~/FlowLens`. Two PM2 processes serve the app, and Nginx routes requests by hostname. The API uses the existing Neon PostgreSQL database.

```mermaid
flowchart LR
    Browser["Browser"] -->|"flowlens.aakarshh.xyz"| Nginx["Nginx on EC2"]
    Browser -->|"api.flowlens.aakarshh.xyz"| Nginx
    Nginx -->|"127.0.0.1:8080"| Web["PM2 flowlens-web · client/dist"]
    Nginx -->|"127.0.0.1:3000"| API["PM2 flowlens-api · Express"]
    API --> DB[("Neon PostgreSQL")]
```

The EC2 terminal showed both PM2 processes online and a successful API health request through Nginx. The frontend initially returned a 404. Commit `4084388` fixes the PM2 homepage setting and was verified with PM2's static server. The steps below include DNS and TLS checks so you can verify the public endpoints from your instance.

## 1. Prepare EC2 and DNS

On the EC2 security group, allow TCP **80** and **443** from the internet. Limit TCP **22** to your SSH IP. The internal app ports **3000** and **8080** stay out of the inbound rules. If the instance also has UFW enabled, allow SSH and HTTP/HTTPS there. [AWS security group examples](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html)

Point both DNS names at the same EC2 public IPv4 address. An associated Elastic IP gives you a stable address and is billed as a public IPv4 address. In Hostinger, open the DNS zone for `aakarshh.xyz`. Make these changes at the authoritative DNS provider if the domain uses different nameservers. [AWS Elastic IP documentation](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/elastic-ip-addresses-eip.html) · [Hostinger DNS instructions](https://www.hostinger.com/support/1583227-how-to-point-a-domain-to-your-vps-at-hostinger/)

| Type | Name | Value |
| --- | --- | --- |
| A | `flowlens` | EC2 public IPv4 address |
| A | `api.flowlens` | The same EC2 public IPv4 address |

Replace conflicting records for those two names. If an old AAAA record exists for either name, keep it only if it points to IPv6 configured on EC2.

## 2. Install the tools and clone the repository

If these tools are already installed, skip to the build. The following is the Ubuntu bootstrap for Node.js 24. [NodeSource installation reference](https://github.com/nodesource/distributions)

```bash
sudo apt update
sudo apt install -y nginx git curl ca-certificates build-essential dnsutils
curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/nodesource_setup.sh
sudo bash /tmp/nodesource_setup.sh
sudo apt install -y nodejs
sudo npm install -g pnpm@10.33.0 pm2
sudo systemctl enable --now nginx
```

Clone the repository once. For the existing deployment, open the checkout directly.

```bash
git clone https://github.com/aakarsh-2004/FlowLens.git ~/FlowLens
cd ~/FlowLens
```

Use the `ubuntu` account for builds and PM2 commands. Installing OS packages and reloading Nginx requires `sudo`. Running PM2 as root would use a different process list.

## 3. Set the environment and build both apps

If `api/.env` is missing, copy the [deployment example](api.env.example). If the file already exists, edit it in place to retain the database URL and JWT secret.

```bash
cd ~/FlowLens
test -f api/.env || install -m 600 deploy/ec2/api.env.example api/.env
nano api/.env
chmod 600 api/.env
```

```dotenv
DATABASE_URL="YOUR_NEON_POSTGRES_CONNECTION_STRING"
JWT_SECRET="YOUR_GENERATED_SECRET"
PORT=3000
CLIENT_ORIGIN="https://flowlens.aakarshh.xyz"
```

Keep Neon's SSL parameters in the connection string. For a new install, run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` to generate the secret. Prisma applies pending migrations to the database in `DATABASE_URL`.

```bash
cd ~/FlowLens/api
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
pnpm exec prisma migrate deploy

cd ~/FlowLens/client
npm ci
npm run build
```

The tracked [frontend production settings](../../client/.env.production) put `https://api.flowlens.aakarshh.xyz/api/v1` into the browser bundle. The API allows requests from the frontend origin through CORS. Rebuild if the API URL changes. Restart the API if its `.env` changes. The [PM2 configuration](ecosystem.config.js) sets the production port and allowed frontend origin when starting the API.

## 4. Start PM2 and check both local ports

```bash
cd ~/FlowLens
pm2 start deploy/ec2/ecosystem.config.js
pm2 status
pm2 save

curl -fsS http://127.0.0.1:3000/health
curl -I http://127.0.0.1:8080/
```

Expect `{"status":"ok"}` from Express and `200 OK` from the frontend. PM2 serves the React build from `client/dist` and runs the compiled API from `api/dist/src/server.js`. For boot recovery, run `pm2 startup` as `ubuntu`, run the exact `sudo` command it prints, then run `pm2 save` again. [PM2 static server](https://pm2.keymetrics.io/docs/usage/expose/) · [PM2 startup](https://pm2.keymetrics.io/docs/usage/startup/)

If port 3000 is already in use because you enabled the earlier FlowLens API system service, stop that service with `sudo systemctl disable --now flowlens-api` before starting the PM2 API.

## 5. Route both names through Nginx

For a fresh HTTP setup, install the [Nginx configuration](nginx.conf). If Certbot already configured HTTPS, preserve the existing TLS and redirect settings and apply any proxy changes to that config in place.

```bash
cd ~/FlowLens
sudo install -m 644 deploy/ec2/nginx.conf /etc/nginx/sites-available/flowlens
sudo ln -sfn /etc/nginx/sites-available/flowlens /etc/nginx/sites-enabled/flowlens
sudo nginx -t && sudo systemctl reload nginx

curl -I -H 'Host: flowlens.aakarshh.xyz' http://127.0.0.1/
curl -fsS -H 'Host: api.flowlens.aakarshh.xyz' http://127.0.0.1/health
```

The Host header selects the correct site before DNS is ready. Nginx sends the frontend to port 8080 and the API to port 3000. The proxy preserves the full API path, including `/api/v1/`.

## 6. Enable and verify HTTPS

Verify both DNS answers point to EC2 before requesting certificates. For a fresh Ubuntu setup using the Certbot snap, run the following commands. [Certbot for Nginx](https://certbot.eff.org/instructions?os=snap&ws=nginx)

```bash
dig +short A flowlens.aakarshh.xyz
dig +short A api.flowlens.aakarshh.xyz
sudo apt install -y snapd
sudo snap install --classic certbot
sudo /snap/bin/certbot --nginx --redirect \
  -d flowlens.aakarshh.xyz -d api.flowlens.aakarshh.xyz
sudo /snap/bin/certbot renew --dry-run

curl -I https://flowlens.aakarshh.xyz/
curl -fsS https://api.flowlens.aakarshh.xyz/health
```

Open [the dashboard](https://flowlens.aakarshh.xyz), sign in, and open a project. The health endpoint checks the HTTP process. Opening a project also checks that the frontend can reach the API and that the API can query Neon.

## Update a running deployment

```bash
cd ~/FlowLens
git pull --ff-only

cd api
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
pnpm exec prisma migrate deploy

cd ../client
npm ci
npm run build

cd ..
pm2 startOrRestart deploy/ec2/ecosystem.config.js
pm2 save
```

Routine app updates use the existing Nginx configuration. For daily process control, use the commands below with `flowlens-api` or `flowlens-web`. [PM2 process management](https://pm2.keymetrics.io/docs/usage/process-management/)

| Task | Command example |
| --- | --- |
| Check both processes | `pm2 status` |
| Read logs | `pm2 logs flowlens-api --lines 50` |
| Stop a process | `pm2 stop flowlens-web` |
| Start it again | `pm2 start flowlens-web` |
| Restart the API after editing `api/.env` | `pm2 restart flowlens-api` |

| Symptom | What to check |
| --- | --- |
| PM2 is online, but port 8080 returns 404 | Check `client/dist/index.html`. The homepage value must be `/index.html`. PM2 appends it to the directory, so `./index.html` can become `client/dist./index.html`. Apply the corrected file with `pm2 restart deploy/ec2/ecosystem.config.js --only flowlens-web --update-env`, then run `pm2 save` |
| Nginx returns 502 | Request each local port directly. Check PM2 status and `sudo tail -n 50 /var/log/nginx/error.log` |
| API works locally, but sign-in or project loading fails in the browser | Check HTTPS on both names, the frontend API URL in the browser Network panel, and the API logs for CORS or Neon errors |
| Certbot cannot validate a name | Check that both A records point to the instance, any AAAA records match its IPv6 setup, and port 80 is publicly reachable |
