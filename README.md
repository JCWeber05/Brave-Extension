# Home Tab

A clean, private, data-rich new tab page for **Brave** (and any Chromium browser).

![Home Tab screenshot](screenshot.png)

## Features

- **Tech news ticker**: live headlines from Hacker News, Ars Technica, The Verge, BleepingComputer and The Hacker News, scrolling across the top. Hover to pause, click to read. Refreshes every 15 minutes.
- **Homelab server status**: up/down, latency and uptime for your Proxmox nodes, AdGuard, NAS or anything else with a web UI. Checked every minute.
- **Weather**: current conditions, high/low, wind and humidity via [Open-Meteo](https://open-meteo.com) (no API key, no account).
- **System stats**: live CPU and RAM usage, battery, and CPU model.
- **Today**: day progress ring, day of year, ISO week, days left in the year, connection status.
- **Brave Search** bar and **quick-link tiles** with site icons.
- **Backgrounds**: animated gradient themes, any solid color, an image/GIF/video link, or upload your own image, GIF or video. Dim and blur sliders keep the text readable.

## Install

1. Download or clone this repo.
2. Open `brave://extensions` (or `chrome://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Open a new tab. If Brave asks whether to keep the new tab page, choose **Keep**.

Open settings with the ⚙ button in the bottom-right corner to set your name, city, background, news sources, servers and quick links.

## Server status

In settings, under **Servers**, add a name and an address such as `192.168.1.20:8006`, `http://adguard.lan` or a Tailscale IP. The extension asks for permission for each host the first time you add it, so it never has blanket access to your network.

A server counts as **up** if it returns *any* HTTP response (even a login page or a 401). If you leave off `http://`/`https://`, Home Tab guesses (port 8006 → https) and automatically tries the other scheme if the first fails. When a server is down the card says why: **timed out** (wrong address or not on the same network), **refused / blocked**, or **cert not trusted?** (see below). Details are logged to the new tab's DevTools console with the prefix `[Home Tab]`.

> **Proxmox note:** Proxmox serves its web UI on `https://…:8006` with a self-signed certificate. Browsers refuse background requests to untrusted certificates, so the node will show as unreachable even when it's up. To fix this, trust the Proxmox CA: download `pve-root-ca.pem` from the node (`/etc/pve/pve-root-ca.pem`) and import it under `brave://settings/certificates` → **Authorities**. Alternatively, use your own certificate (e.g. Let's Encrypt or Tailscale HTTPS).

## Privacy

- No analytics, no tracking and no accounts.
- Settings are saved in your browser's extension storage. Uploaded backgrounds stay on your machine (IndexedDB).
- The extension only makes network requests to the news feeds listed above, Open-Meteo, and the servers you add yourself.

## Permissions

| Permission | Why |
|---|---|
| `storage`, `unlimitedStorage` | Save settings and uploaded background videos |
| `favicon` | Show site icons on quick-link tiles without contacting a third-party icon service |
| `system.cpu`, `system.memory` | CPU and RAM meters |
| Host access to news and weather sites | Fetch headlines and weather |
| Optional host access (requested per server) | Server status checks |

## License

[MIT](LICENSE)
