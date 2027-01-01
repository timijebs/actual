# Set up your own GuapWise server (free), with bank sync and your own AI

This guide takes you from nothing to a GuapWise server of your own, reachable from your laptop and phone, with automatic bank sync and, if you like, your own Claude or ChatGPT to ask about it. You do not need to have done anything like this before. Every step says what it is, why you do it, and what to expect.

**How long:** about 1 to 2 hours, plus waiting time if Oracle has no free server available (see Part 1).
**Cost:** nothing, if you stay inside the free limits described below. Check them again on the day you start; they change.

## Read this first: is this for you?

GuapWise works without any server. Your budget then lives in your browser on one device. A server is worth it only if you want:

- the same budget on your laptop and your phone, kept in step automatically,
- automatic bank sync (payments arrive by themselves),
- your own AI linked to it, to ask where your money went or to add a receipt from a photo, or
- live prices for your shares, funds and coins.

If you only want to try GuapWise, skip this guide.

**What you will have at the end**

```
 your laptop / phone  --https-->  your address (mybudget.duckdns.org)
                                       |
                              your small free server
                      (GuapWise + Caddy for HTTPS, one folder of data)
                                       |
                      Enable Banking  -->  your bank (read-only)
                      your own AI     -->  only if you link it (Part 6)
```

**Honest limits**

- You are the administrator. If the server breaks, you fix it or restore a backup. This guide covers the common cases.
- Bank access is granted by you at your bank and expires, often after 90 to 180 days. You renew it with two clicks. GuapWise shows a banner before it runs out.
- Bank sync here uses Enable Banking's free mode for **your own accounts only**. It cannot be shared with other people.
- No new person has followed this guide from start to finish yet. The author's own working setup is the model, and the script was adapted from it. Where a provider's page may have changed, the text says so. If a screen looks different, trust the screen and the provider's current instructions, then tell us what changed.

**Words you will meet**

- **Server**: a computer that is always on, somewhere else, that holds your budget and answers your devices.
- **VM** (virtual machine): a slice of a big computer rented out as a small server.
- **SSH**: a safe way to type commands on the server from your own computer.
- **DNS**: the internet's phone book. It turns a name like `mybudget.duckdns.org` into the server's number (its IP address).
- **HTTPS**: the padlock. It scrambles traffic so nobody on the way can read it. Needed by browsers and by Enable Banking.
- **Docker**: a tool that runs programs in tidy boxes (containers) so installing them is one command.

---

## Part 1. Get a free server

Any small always-on Linux server works (Ubuntu 22.04 or 24.04, 1 GB memory is enough). Oracle Cloud's "Always Free" tier is the only well-known one that costs nothing, so the steps below use it. If you already have a server or a cheap VPS, skip to Part 2.

### What Oracle gives for free (checked against Oracle's page on 30 Dec 2026)

- Up to **2 small AMD servers** ("E2.1.Micro": 1/8 of a CPU that can burst, 1 GB memory). One is plenty for GuapWise.
- Arm servers ("A1"): **2 CPUs and 12 GB in total** as of June 2026. They were 4 CPUs and 24 GB before that; guides older than mid-2026 may say otherwise. You do not need these for GuapWise.
- 200 GB of disk in total, 20 GB of file storage, for as long as the account exists.
- The servers must be in your **home region**, chosen when you sign up. It cannot be changed afterwards, so choose carefully.

### Two warnings before you start

1. **Free servers can be out of stock in popular regions.** In the author's own sign-up, Paris (France Central) had no free Arm capacity at all, and the AMD one took a while too. Oracle shows "Out of host capacity". It is a shortage, not a mistake of yours. Choose a less crowded home region if you have a choice, and try again at different times of day. Waiting a few days is normal.
2. **Oracle may delete idle free servers.** A free server counts as idle if over 7 days its CPU, and its network use, both stay below 20%. A budget app on its own can look idle. If Oracle reclaims it, you restore from a backup onto a new server (Part 7). So make backups and keep a copy off the server.

### If Oracle has no free server for you

This is common, so plan for it. Try again at different times of day for a few days. If it still fails and you do not want to wait, a small paid server does the same job. Example: Hetzner Cloud's cheapest plan starts at about 5.49 euros a month excluding VAT, with servers in Germany and Finland (check [hetzner.com/cloud](https://www.hetzner.com/cloud/) for today's price and plan sizes; 1 GB of memory is enough, 2 GB is more comfortable). Create it with Ubuntu 24.04 and an SSH key, then continue at Part 2; Part 1 step 6 (Oracle's ingress rules) does not apply, but if the provider has its own firewall, open ports 80 and 443 there.

Managed hosts that only run the standard Actual Budget app (for example PikaPods, from about 2 dollars a month) are **not** a GuapWise server: they cannot run the GuapWise image, so you would lose GuapWise's own screens and features.

### Steps (Oracle sign-up; screens change, so follow the labels)

1. Go to `cloud.oracle.com/free` and create an account. Oracle asks for a payment card to prove you are a real person. With the free tier it is not charged.
2. Pick your **home region** (see above). Not tried from scratch for this guide: check Oracle's current sign-up page.
3. Create a **server**: Menu, then Compute, then Instances, then Create instance.
   - Image: **Ubuntu 24.04** (or 22.04).
   - Shape: choose the AMD "VM.Standard.E2.1.Micro" labelled Always Free.
   - Networking: keep "assign a public IPv4 address" on.
   - SSH keys: choose "generate a key pair" and **download the private key**. This file is the only way to log in. Keep it safe and never share it.
4. If you see "Out of host capacity", try again later (or another availability domain if the page offers one).
5. When it is running, write down the **public IP address** shown on the instance page.
6. Open the server's network door for web visitors: Networking, then your virtual network, then your subnet, then Security List, then add two **ingress rules** from source `0.0.0.0/0`, TCP, destination ports `80` and `443`. Why: Oracle blocks everything except SSH until you open ports. 80 is used once to prove to a certificate authority that the address is yours; 443 is the padlocked web.

## Part 2. Give the server a name

Browsers and Enable Banking need a name with HTTPS, not a bare number.

**Free option:** DuckDNS. Sign in at `duckdns.org`, choose a name such as `mybudget`, and paste the server's public IP next to it. Your address becomes `mybudget.duckdns.org`. DuckDNS has been free for years; confirm on their page that it still is.

**If you own a domain:** add an `A` record pointing a name such as `budget.yourdomain.com` at the server's IP. Same result.

## Part 3. Install GuapWise on the server

1. Log in with SSH. On Windows 10/11, macOS and Linux a terminal already has it. Replace the path and IP with yours:

   ```
   ssh -i path/to/your-private-key.key ubuntu@YOUR_SERVER_IP
   ```

   On the first connection it asks about a fingerprint: answer `yes`. On Windows, if it complains the key file is too open, right-click the key, Properties, Security, and remove every user except yourself.

2. Download the setup script and run it (replace the address with yours):

   ```
   curl -fsSLO https://raw.githubusercontent.com/timijebs/guapwise/master/scripts/guapwise/server/setup-own-server.sh
   sudo bash setup-own-server.sh mybudget.duckdns.org
   ```

   It does seven things, and prints each: checks your name points at this server, adds spare memory (small servers run short), installs Docker, opens ports 80 and 443 on the server's own firewall, writes the app's settings to `/opt/guapwise`, sets up a nightly backup, and starts everything. The first download is about 300 MB, so give it a few minutes.

   Near the end it asks you to **choose the server password** (at least 12 characters; a few random words is best). Store it in a password manager. Why here and not in the browser: a new address is noticed by strangers within minutes, and an open server without a password belongs to whoever gets there first.

3. At the end it says `SUCCESS`. Open `https://mybudget.duckdns.org` in your browser. You should see the GuapWise sign-in page with the padlock. Sign in with the password you chose.
4. There is no email reset. If you lose the password, set a new one on the server: `cd /opt/guapwise && sudo docker compose exec actual node build/scripts/reset-password.js`. Your data stays; every device and connected AI has to sign in again.

**If it does not say SUCCESS**

- "does not point at this machine yet": the DNS step is not finished. Wait ten minutes, check the IP in DuckDNS, run again.
- Page does not load but the script was fine: the Oracle ingress rules (Part 1, step 6) are the usual cause.
- Certificate error: Caddy needs up to a minute. Check with `cd /opt/guapwise && sudo docker compose logs caddy`.

The script can be run again at any time; it never touches your data.

## Part 4. Move your data in

- **From your previous budgeting app:** choose **Bring my budget over**, then **Online budgeting app**, and paste a personal access token created in that app's account settings. The screen shows how to get one. This is the easiest path.
- **From a GuapWise budget in your browser:** open it, go to Settings, General, and press **Export data**. Then on the server's page choose **Bring my budget over**, then **GuapWise backup**.
- Do this on the server's address, not on app.guapwise.eu, otherwise the budget stays in that browser.

Then sign in on your phone with the same address and password and open the budget there. On iPhone, use Share, then Add to Home Screen, for an app icon.

## Part 5. Bank sync with Enable Banking (free, your own accounts)

Enable Banking is a regulated company that connects apps to European banks. In its free "restricted production" mode you can link **your own** accounts to an app you register yourself. Check that your bank is on their list for your country first: `enablebanking.com`, then the country list.

1. Create an account at `enablebanking.com/cp/` (it signs you in by emailed link).
2. **Applications, then Register a new application.** Choose **Production** (not Sandbox, which has fake banks).
   - Name: anything, such as `My budget`.
   - **Redirect URL**: exactly `https://mybudget.duckdns.org/enablebanking/auth_callback` with your address. Why: after you approve at your bank, Enable Banking sends you back here. It must be `https://` and match to the letter.
   - Privacy policy and terms links: if you fill them in, include the full `https://`.
3. Registering downloads a **private key file (.pem)**. Treat it like a password: do not email it or put it in a shared folder. It is also what proves your server is the app you registered.
4. Copy the **Application ID** shown on the app.
5. In the control panel's **Link accounts** for that app, add each bank account you want to sync, and approve at your bank. Why: restricted mode can only read accounts you have linked here first. If you skip it, GuapWise will show no banks.
6. In GuapWise, open Settings, then Bank connections, then the Enable Banking card, Set up: paste the Application ID and choose the .pem file. **Use a normal browser (Chrome, Edge, Firefox, Safari), not an app wrapper**; the redirect needs a normal web address.
7. Link an account: open an account, Link bank, pick your country and bank, approve in your bank's app, then for each account choose Create new account (or match an existing one) and confirm.
8. Use one Enable Banking app per server. Registering a second one replaces the first, and links made through the first stop working.

**Renewing:** your bank decides how long access lasts, often 90 to 180 days. When it is close, GuapWise shows a banner. Click Reconnect and approve again at your bank. Nothing else is lost.

## Part 6. Link your own AI (optional)

Ask Claude or ChatGPT "where did my money go this month?" or send it a photo of a receipt and say "add this". Allow changes, and it can also sort your payments, set up bills and targets, and tidy your categories, payees and rules. It asks you first before it removes, merges or closes anything. It works from your real budget, with the AI account you already have.

1. In GuapWise, open Settings, then **Connect your AI**, and switch it on.
2. **Claude:** press **Connect Claude** and confirm there. Its free plan takes one linked app.
   **ChatGPT:** copy the address and follow the steps shown under it, on the ChatGPT website. Not every plan allows it.
   **Gemini:** Google allows this only in the US for now, for adults, in English. Nobody has tried it with GuapWise yet.
3. Sign in on the page that opens (it is your own server), choose the budget, and choose **Only look** or **Look and change**.

You stay in charge: hide any account from it, see every change it made and undo it, or disconnect it, all in the same place. What it looks up goes to the company behind that AI. An AI can be wrong, so check anything that matters.

## Part 7. Backups, updates and recovery

**Backups.** The script makes one backup every night at about 02:30 UTC in `/opt/guapwise/backups` (the last 14 are kept). That protects against a mistake, **not** against losing the server. Copy a backup to your own computer now and then (or set a reminder monthly):

On the server, put the newest one where you can fetch it (only the administrator can open the backups folder, because your whole budget is in it):

```
sudo sh -c 'cp "$(ls -1t /opt/guapwise/backups/*.tar.gz | head -1)" /home/ubuntu/ && chown ubuntu /home/ubuntu/guapwise-data-*.tar.gz && chmod 600 /home/ubuntu/guapwise-data-*.tar.gz'
```

On your own computer:

```
scp -i path/to/your-private-key.key ubuntu@YOUR_SERVER_IP:guapwise-data-*.tar.gz .
```

Then remove that extra copy on the server: `rm ~/guapwise-data-*.tar.gz`.

(Newer GuapWise versions can also write copies of your budget to a folder on your own computer; that is a good second copy.)

**Run a backup now:** `sudo /usr/local/bin/guapwise-backup`.

**Update GuapWise** when a new version is published:

```
cd /opt/guapwise && sudo /usr/local/bin/guapwise-backup && sudo docker compose pull && sudo docker compose up -d
```

It backs up first, downloads the new version, and restarts in a few seconds.

**Restore on a new server.** Do Parts 1 to 3 on the new machine, then:

```
cd /opt/guapwise && sudo docker compose stop actual
sudo tar -xzf ~/guapwise-data-YYYY-MM-DD_HHMMSS.tar.gz -C /opt/guapwise
sudo docker compose start actual
```

Then point your DuckDNS name at the new IP. The password is the one from the old server again. Bank links come back with the data. If your bank asks, reconnect it.

**Check it is healthy:** `https://your-address/health` should show `{"status":"UP"}`.

## Part 8. Keeping it safe and free

- Keep the Oracle SSH key and the Enable Banking .pem in a password manager or a private folder, not in email.
- The backups in `/opt/guapwise/backups` hold your whole budget and your bank key, and are not encrypted. Keep the copies you download somewhere only you can open.
- Update about once a month (Part 7). It also updates Caddy, the program that faces the internet.
- If a phone or laptop is lost, sign it out from another device: Settings, General, **Signed-in devices**. If someone may know the password, change it too: click the cloud at the top right, then **Change password**. That signs out every device and every connected AI at once.
- Do not share your server address and password. This server is for you; bank access is yours alone.
- Free-tier warning signs: an email from Oracle about an idle server, or the Oracle console showing the server stopped. Log in once a month.
- Cost watch: in Oracle's billing page set a **budget alert** of 1 euro, so you hear about any charge. A pure free-tier setup should show 0.

## What was and was not checked

- **Checked on 30 Dec 2026 against provider pages:** Oracle's Always Free limits and idle rule; Enable Banking's restricted production mode and redirect-URL rule (their page and Actual's setup page).
- **Taken from the author's own working setup (Dec 2026):** the script's steps, the firewall and swap details, the nightly backup, the Enable Banking flow.
- **Tried on 31 Dec 2026 on a clean Ubuntu 24.04 machine** (not an Oracle one, and with the address check and the Docker install skipped because that machine already had Docker): spare memory, firewall rules, folders, download of the image, the password prompt (set once, then the server is closed to strangers), sign-in with that password, a backup, and a restore from that backup all worked. The `reset-password.js` script mentioned in Part 3 exists in the image.
- **Still not tried from scratch by a new user:** Oracle sign-up screens, creating a server there, DuckDNS sign-up, the address check (step 1 of the script), the HTTPS certificate on a real address, Enable Banking sign-up and bank linking, linking an AI, and the Hetzner example above. Treat the first person to follow this as a tester.
- **Checked on 31 Dec 2026:** the GuapWise server image the script downloads is public, so it can be pulled without signing in.
