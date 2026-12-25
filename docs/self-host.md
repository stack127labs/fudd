# Run your own fudd

fudd is for one person. You install it on a computer or server you control. Your payments stay in one file on that machine.

This guide covers:

- [What you need](#what-you-need)
- [Install with Docker Compose](#install-with-docker-compose) (easiest)
- [Install with Node and systemd](#install-with-node-and-systemd)
- [Find the setup code](#find-the-setup-code)
- [Finish setup in the browser](#finish-setup-in-the-browser)
- [Reach fudd from your other devices](#reach-fudd-from-your-other-devices)
- [Connect the Android app](#connect-the-android-app)
- [Connect an AI app over MCP](#connect-an-ai-app-over-mcp)
- [Update to a new version](#update-to-a-new-version)
- [Back up and restore](#back-up-and-restore)
- [Forgot the sign-in key](#forgot-the-sign-in-key)

## What you need

- A Linux machine that stays on: a small VPS, a home server or a Raspberry Pi 4 or newer. macOS works too.
- About 300 MB of memory and a little disk space.
- One of these:
  - Docker with the Compose plugin (`docker compose version` prints 2.24 or newer), or
  - Node.js 22.12 or newer and git.
- To use fudd from your phone or other computers: a domain name with HTTPS, or a private network such as Tailscale. See [Reach fudd from your other devices](#reach-fudd-from-your-other-devices).

You don't need an account anywhere. fudd has no settings you must fill in.

## Install with Docker Compose

1. Get the code:

   ```sh
   git clone https://github.com/stack127labs/fudd.git
   cd fudd
   ```

2. Optional: copy the settings file and set your time zone.

   ```sh
   cp .env.example .env
   ```

   Open `.env` and change `# FUDD_TIMEZONE=Europe/Berlin` to your zone, without the `#`. A container runs in UTC otherwise. Every other line can stay as it is.

3. Build and start:

   ```sh
   docker compose up -d --build
   ```

   The first build takes a few minutes.

4. Check that it runs:

   ```sh
   docker compose ps
   ```

   After a few seconds the `fudd` service shows `healthy`.

fudd now listens on `http://127.0.0.1:8787`, on this machine only. Your data is in the Docker volume `fudd-data`. It survives restarts, updates and `docker compose down`. Only `docker compose down -v` deletes it.

Next: [find the setup code](#find-the-setup-code).

## Install with Node and systemd

These steps use `/opt/fudd` and a user named `fudd`. Use your own folder and user if you like.

1. Make a user and get the code:

   ```sh
   sudo useradd --system --create-home --shell /usr/sbin/nologin fudd
   sudo git clone https://github.com/stack127labs/fudd.git /opt/fudd
   sudo chown -R fudd:fudd /opt/fudd
   ```

2. Build the server and the web app:

   ```sh
   sudo npm install --global pnpm@10
   cd /opt/fudd
   sudo -u fudd pnpm -C apps/api install --frozen-lockfile
   sudo -u fudd pnpm -C apps/api build
   sudo -u fudd pnpm -C apps/web install --frozen-lockfile
   sudo -u fudd pnpm -C apps/web build
   sudo -u fudd mkdir -p apps/api/data
   ```

   fudd uses better-sqlite3, which needs a small native part. It downloads a ready-made one for most systems. If the install says it has to compile, install `python3`, `make` and `g++` and run the install again.

3. Optional: settings. Copy `.env.example` to `/opt/fudd/.env` and remove the `#` in front of the lines you want. The database goes to `apps/api/data/fudd.db` unless you set `FUDD_DB_PATH`.

4. Install the service. The example unit is `deploy/systemd/fudd.service`. Open it and replace `YOUR_USER` with `fudd`. If your folder is not `/opt/fudd`, change the paths too. Check where Node is with `command -v node` and fix `ExecStart` if it is not `/usr/bin/node`. Then:

   ```sh
   sudo cp deploy/systemd/fudd.service /etc/systemd/system/fudd.service
   sudo systemctl daemon-reload
   sudo systemctl enable --now fudd
   systemctl status fudd
   ```

fudd now listens on `http://127.0.0.1:8787`, on this machine only.

## Find the setup code

A new fudd has no sign-in key yet. To prove the server is yours, it prints a setup code in its log every time it starts, until setup is done. The line looks like this:

```
fudd: setup code K7QM-2XPA
```

With Docker:

```sh
docker compose logs fudd | grep "setup code"
```

With systemd:

```sh
journalctl -u fudd | grep "setup code"
```

The code stays the same until you use it. If you see it more than once, they are all the same code.

## Finish setup in the browser

1. Open fudd in a browser.
   - On the same machine: `http://127.0.0.1:8787`.
   - On a server without a screen, forward the port from your computer first, then open `http://127.0.0.1:8787` on your computer:

     ```sh
     ssh -L 8787:127.0.0.1:8787 you@your-server
     ```

   - Or set up your domain or private network first (next section) and open that address.
2. fudd shows the Setup screen. Enter:
   - **Setup code**: the code from the log. Letter case and the dash don't matter.
   - **Sign-in key**: a password you choose, 8 to 200 characters. Write it down somewhere safe. You use it to sign in on every device.
   - **Currency**: the money you spend. You can change it later in Settings. Changing it only changes the symbol; amounts are not converted.
3. Press **Start**. You are signed in.

A browser stays signed in for 90 days after you last used it.

## Reach fudd from your other devices

By default only the machine itself can reach fudd. Pick one of these two ways to open it to your phone and other computers.

### A domain with HTTPS (reverse proxy)

Use this when fudd runs on a server on the internet, or when you want a real web address. A reverse proxy such as Caddy, nginx or Traefik takes the HTTPS connection and passes it to fudd on `127.0.0.1:8787`.

Here is a complete Caddy setup. Caddy gets the HTTPS certificate by itself. Point your domain's DNS at the server first. In `/etc/caddy/Caddyfile`:

```
fudd.example.com {
	reverse_proxy 127.0.0.1:8787
}
```

Then reload Caddy: `sudo systemctl reload caddy`.

The live updates (the screen refreshing by itself when another device changes something) work through Caddy with nothing more to set.

Then tell fudd that a proxy is in front, so it reads the visitor's real address and knows the connection is HTTPS. In `.env`:

```
FUDD_TRUST_PROXY=1
```

Restart fudd after you change `.env` (`docker compose up -d`, or `sudo systemctl restart fudd`).

When to set `FUDD_TRUST_PROXY`:

- **Set it to `1`** only when every request reaches fudd through your proxy. Keep fudd listening on `127.0.0.1` (the default) so nobody can go around the proxy.
- **Leave it at `0`** in every other case. Without a proxy, anyone could send fake `X-Forwarded-For` headers to get around the limit on guessing the sign-in key.

Don't put fudd on the internet over plain `http://`. Your sign-in key would travel unencrypted.

### A private network such as Tailscale

Use this when fudd runs at home and only your own devices should reach it. Tailscale, ZeroTier, WireGuard or your home Wi-Fi all work the same way: fudd listens on the machine's address in that network, and your devices open it by that address.

First find the machine's address in the private network. With Tailscale, `tailscale ip -4` prints it (it starts with `100.`). On home Wi-Fi it usually starts with `192.168.`. The examples use `100.64.0.5`; put your own address in its place.

- With Docker, in `compose.yaml`, change the `ports` line to `"100.64.0.5:8787:8787"`. Then run `docker compose up -d`.
- With Node, set `HOST=100.64.0.5` in `.env`. Then run `sudo systemctl restart fudd`.

Open `http://100.64.0.5:8787` from your other devices, or use the machine's Tailscale name in place of the address. Leave `FUDD_TRUST_PROXY` at `0`.

Use the private address, not `0.0.0.0` and not a bare `"8787:8787"`. Those open fudd on every network the machine is on. On a VPS that includes its public internet address, over plain `http://`, even when you only meant Tailscale. Docker also opens published ports past firewalls such as `ufw`, so a firewall rule alone does not close it.

Only do this on a network you trust. Tailscale encrypts the traffic between your devices; plain home Wi-Fi does not. If other people use the network, use HTTPS instead.

## Connect the Android app

1. Download the latest `fudd.apk` from the [Releases page](https://github.com/stack127labs/fudd/releases/latest) and install it. Android asks you to allow installing apps from your browser the first time.
2. Finish setup in the browser first. The app can't do setup.
3. Open the app. On the **Connect** screen, enter:
   - **Server address**: your fudd address, for example `https://fudd.example.com` or `http://my-server:8787`. Type it the way it finally opens in a browser: the app does not follow a redirect from `http://` to `https://`.
   - **Sign-in key**: the key you chose at setup.
4. Tap **Sign in**.

The app stays signed in until you sign out, change the sign-in key, or don't use it for 90 days. It checks the Releases page for new versions by itself.

## Connect an AI app over MCP

fudd has an MCP endpoint, so an AI app such as Claude can add and read your payments.

1. In the fudd web app, open **Settings** (the gear in the top bar).
2. Under **Keys for AI apps**, press **New**, type a name such as `Claude` and press **Save**.
3. Copy the key. It starts with `fudd_k_`. fudd shows it only once.
4. Add fudd to your AI app as a remote MCP server ("Streamable HTTP"):
   - URL: your fudd address followed by `/mcp`, for example `https://fudd.example.com/mcp`.
   - Header: `Authorization: Bearer fudd_k_…` (your key).

For example, in Claude Code:

```sh
claude mcp add --transport http fudd https://fudd.example.com/mcp --header "Authorization: Bearer fudd_k_..."
```

Apps that use a JSON file usually take this shape:

```json
{
  "mcpServers": {
    "fudd": {
      "type": "http",
      "url": "https://fudd.example.com/mcp",
      "headers": { "Authorization": "Bearer fudd_k_..." }
    }
  }
}
```

A key can read and change payments and categories. It can't change the sign-in key, the currency or other keys. Delete a key in Settings and it stops working at once. You can have up to 10 keys.

Times the AI app gives without a time zone are read in `FUDD_TIMEZONE`. Set it if your server's zone is not yours (a Docker container's is UTC).

## Update to a new version

fudd upgrades its database by itself when it starts. Take a [backup](#back-up-and-restore) first anyway.

With Docker:

```sh
cd fudd
git pull
docker compose up -d --build
```

With Node and systemd:

```sh
cd /opt/fudd
sudo -u fudd git pull
sudo -u fudd pnpm -C apps/api install --frozen-lockfile
sudo -u fudd pnpm -C apps/api build
sudo -u fudd pnpm -C apps/web install --frozen-lockfile
sudo -u fudd pnpm -C apps/web build
sudo systemctl restart fudd
```

Update the Android app from the Releases page, or tap the download button the app shows when a new version is out.

## Back up and restore

Everything is in one SQLite database: payments, categories, the currency, the sign-in key (as a hash) and the keys for AI apps (as hashes). One backup file holds all of it.

Use fudd's `backup` command. It makes a consistent copy while fudd runs. Don't copy `fudd.db` by hand while fudd runs: recent changes sit in a second file (`fudd.db-wal`) and a plain copy can miss them. The command never overwrites a file.

### Back up with Docker

```sh
docker compose exec fudd node dist/cli.js backup /data/fudd-backup.db
docker compose cp fudd:/data/fudd-backup.db ./fudd-$(date +%F).db
docker compose exec fudd rm /data/fudd-backup.db
```

### Back up with Node

```sh
cd /opt/fudd/apps/api
sudo -u fudd node dist/cli.js backup /opt/fudd/apps/api/data/fudd-$(date +%F).db
```

Then copy that file somewhere else: another machine, an external disk or cloud storage. A backup on the same disk doesn't help if the disk dies. If you changed `.env`, keep a copy of it too. It has no secrets.

To back up every night, put the backup line in a cron job or a systemd timer, with a new file name each time.

### Restore

Restoring replaces everything with the backup. Stop fudd first.

With Docker, from the folder with `compose.yaml` and your backup file (`fudd-2026-12-25.db` here):

```sh
docker compose stop fudd
docker compose run --rm --no-deps -v "$PWD/fudd-2026-12-25.db:/restore.db:ro" --entrypoint sh fudd \
  -c 'cp /restore.db /data/fudd.db && rm -f /data/fudd.db-wal /data/fudd.db-shm'
docker compose start fudd
```

With Node:

```sh
sudo systemctl stop fudd
cd /opt/fudd/apps/api/data
sudo -u fudd cp /path/to/fudd-2026-12-25.db fudd.db
sudo -u fudd rm -f fudd.db-wal fudd.db-shm
sudo systemctl start fudd
```

The sign-in key and the keys for AI apps are the ones from the time of the backup.

## Forgot the sign-in key

The `reset-key` command removes the sign-in key and signs out every browser and phone. Payments, categories, the currency and the keys for AI apps stay. It prints a new setup code. It works while fudd runs.

With Docker:

```sh
docker compose exec fudd node dist/cli.js reset-key
```

With Node:

```sh
cd /opt/fudd/apps/api
sudo -u fudd node dist/cli.js reset-key
```

Then open fudd in the browser. It shows the Setup screen again. Enter the new setup code and a new sign-in key. Setup doesn't ask for the currency this time; it keeps the one you had. Then sign in again on your phone. Keys for AI apps start working again as soon as setup is done.
