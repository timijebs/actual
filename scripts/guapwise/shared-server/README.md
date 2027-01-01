# The server all GuapWise users share

People can use GuapWise without it: their budget then stays in their browser.
Whoever signs in with an email address gets the same budget on every device.
This server also hands out the app itself and the demo.

It is the ordinary GuapWise image with `GUAPWISE_SHARED=true`. That turns off
everything that has a key, a setting or a right for the whole server: bank
links, prices, AI, API keys, admins. It is never the machine that holds
somebody's own server.

## Set it up (about 20 minutes)

1. A fresh Ubuntu 24.04 machine with ports 80 and 443 open. Oracle's always
   free `VM.Standard.E2.1.Micro` is enough for the beta.
2. A key of the mail service (Resend, "Sending access", only for
   `guapwise.eu`). Type it on the machine; never send it to anyone.
3. Copy this folder to the machine and run
   `sudo bash setup.sh app.guapwise.eu`. It asks for the key, an invitation
   code and the number of places, and starts the app.
4. When it says so, change the DNS record `A`, `app.guapwise.eu`, to the
   address it shows. It waits for that and then opens the doors. Whatever was
   at the address keeps serving until then, and a little longer for people
   whose network still has the old record. Budgets saved in a browser stay,
   because the address stays the same.

The home page guapwise.eu can live here too: copy its files to
`/opt/guapwise/site`, then `sudo bash add-home-page.sh` (again after each
`setup.sh`, which rewrites the Caddy settings).

Invite people with `https://app.guapwise.eu/?invite=<code>`.

Settings are in `/opt/guapwise/shared.env`. After a change:
`cd /opt/guapwise && sudo docker compose up -d`.

| Setting                      | What it does                           | Default              |
| ---------------------------- | -------------------------------------- | -------------------- |
| `GUAPWISE_SHARED_PLACES`     | How many people can have an account    | 30                   |
| `GUAPWISE_SHARED_INVITE`     | Code a new person needs; empty: anyone | empty                |
| `GUAPWISE_SHARED_STORAGE_MB` | Room for each person                   | 200                  |
| `GUAPWISE_MAIL_KEY`          | Key of the mail service                |                      |
| `GUAPWISE_MAIL_FROM`         | Who the emails with the code are from  | see `load-config.js` |

## Copies

Every night at 03:00 UTC the app stops for a few seconds and everything is
copied. Copies are deleted after 14 days: the privacy page promises that.

To also keep them outside the machine, in Oracle's storage (free up to 20 GB):

1. Make a private bucket, for example `guapwise-shared-backups`.
2. Make a dynamic group, `guapwise-shared-vm`, with the rule
   `instance.id = '<the OCID of this machine>'`.
3. Make a policy that lets that group use that bucket and nothing else:

   ```
   Allow dynamic-group guapwise-shared-vm to read buckets in tenancy where target.bucket.name='guapwise-shared-backups'
   Allow dynamic-group guapwise-shared-vm to manage objects in tenancy where target.bucket.name='guapwise-shared-backups'
   ```

4. `sudo bash storage.sh guapwise-shared-backups <namespace> eu-paris-1`

## Putting a copy back

`sudo guapwise-restore` lists the copies, `sudo guapwise-restore <name>` puts
one back. What was there is kept, and returns by itself when the copy does not
run. Accounts that were deleted after the copy was made stay deleted.

The machine is lost: change the OCID in the dynamic group, do the set-up on a
new one, and stop it (Ctrl+C) when it asks for the DNS record. Run `storage.sh`,
`sudo guapwise-restore <name>`, and then the set-up again for the address.
In this one case the server does not know which accounts were deleted since
that copy.

## Updates

It follows the same `:live` label as Ibk's own server: "Go live" puts a build
on both. It copies everything first and goes back when the new one won't run.

## Try it

```bash
yarn build:browser --skip-translations
yarn workspace @actual-app/sync-server build
node scripts/guapwise/try-shared-server.mjs                 # two people, two devices each
node scripts/guapwise/shared-server/try-backup.mjs          # a copy, and putting it back
```
