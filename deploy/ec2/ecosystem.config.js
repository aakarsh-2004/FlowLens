const path = require("node:path");
const root = path.resolve(__dirname, "../..");

module.exports = {
  apps: [
    {
      name: "flowlens-api",
      cwd: path.join(root, "api"),
      script: "dist/src/server.js",
      interpreter: "node",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      restart_delay: 2000,
      kill_timeout: 10000,
      time: true,
      env: {
        NODE_ENV: "production",
        PORT: "3000",
        CLIENT_ORIGIN: "https://flowlens.aakarshh.xyz",
      },
    },
    {
      name: "flowlens-web",
      script: "serve",
      autorestart: true,
      restart_delay: 2000,
      time: true,
      env: {
        PM2_SERVE_PATH: path.join(root, "client", "dist"),
        PM2_SERVE_PORT: 8080,
        PM2_SERVE_SPA: "true",
        // PM2 appends this URL path to PM2_SERVE_PATH; it needs a leading slash.
        PM2_SERVE_HOMEPAGE: "/index.html",
      },
    },
  ],
};
