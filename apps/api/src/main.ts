import { serve } from "@hono/node-server";
import { ConfigError, loadConfig, VERSION } from "./config.js";
import { openDatabase } from "./db.js";
import { createApp } from "./http/app.js";
import { createServices } from "./services/index.js";

function main(): void {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`fudd: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }

  const db = openDatabase(config.dbPath);
  const services = createServices(db, { timezone: config.timezone });
  const app = createApp({
    services,
    trustProxy: config.trustProxy,
    version: VERSION,
    webDist: config.webDist,
    appDir: config.appDir,
  });

  // Until setup is done, the person reads this code from the log to prove the server is theirs.
  const setupCode = services.auth.pendingSetupCode();
  if (setupCode) console.log(`fudd: setup code ${setupCode}`);

  const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
    console.log(`fudd ${VERSION} listening on http://${config.host}:${info.port} (db ${config.dbPath})`);
  });

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    console.log(`fudd: ${signal} received, shutting down`);
    const force = setTimeout(() => {
      console.error("fudd: forced exit after 5s");
      db.close();
      process.exit(1);
    }, 5000);
    force.unref();
    // Live streams never go idle; end them so the server can close.
    services.changes.close();
    server.close(() => {
      db.close();
      console.log("fudd: stopped");
      process.exit(0);
    });
    if ("closeIdleConnections" in server) {
      server.closeIdleConnections();
      // A connection whose stream was just ended goes idle a moment later.
      const idle = () => server.closeIdleConnections();
      setTimeout(idle, 100).unref();
      setTimeout(idle, 1000).unref();
    }
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main();
