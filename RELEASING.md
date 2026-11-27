# Releasing Anchor

Once set up: **push app code to `main`, and about ten minutes later your phone
updates from the Play Store.** The workflow is
`.github/workflows/android-release.yml`. It runs the tests, builds the app,
signs it with your upload key, and sends it to Google Play's internal testing
track, with the commit title as the release notes. Website-only changes
(`web/`) never start it; Vercel deploys those on its own.

The setup below happens once. Expect about an hour and a half, most of it
waiting on Google's pages. Step 1 can take days if Google wants to verify your
identity, so start it first.

---

## Before you start

- A computer with Java installed (Android Studio includes it), for `keytool`.
- The Google account you want to own the app.
- Your phone, signed in to the Play Store with a Google account you can add
  as a tester (it can be the same one).

---

## 1. Google Play developer account (15 min, then possibly days of waiting)

1. Go to <https://play.google.com/console/signup>, choose **Yourself**
   (a personal account), and pay the one-time US$25 fee.
2. Complete identity verification. Google sometimes approves this at once
   and sometimes takes a few days. Nothing below step 3 can happen until it is
   done, but steps 2 and 5 can.

## 2. The upload key (5 min)

The key proves an update comes from you. **If you lose it, Google can reset
it, but only through support, which takes days.** Keep the file and the
passwords in a password manager.

In a terminal, in a folder outside the repository:

```bash
keytool -genkeypair -v -keystore anchor-upload.jks -alias anchor-upload -keyalg RSA -keysize 4096 -validity 10000
```

It asks for a password twice and some name questions (any answers are fine).
Use the same password when it asks for the key's password. Write down:

- the store password
- the alias: `anchor-upload`
- the key password (the same one, if you pressed Enter)

## 3. Create the app and upload the first build by hand (20 min)

Google only lets the automatic upload work for an app that already has one
build, so the first one goes up by hand.

1. In the Play Console: **Create app**. Name *Anchor: lessons, habits, money*,
   language English, **App**, **Free**. Tick the declarations.
2. Build the first bundle on your computer. In the repository root, make a
   file called `keystore.properties` (it is git-ignored; see
   `keystore.properties.example`):

   ```
   storeFile=/full/path/to/anchor-upload.jks
   storePassword=...
   keyAlias=anchor-upload
   keyPassword=...
   ```

   Then:

   ```bash
   ./gradlew :app:bundleRelease
   ```

   The file is `app/build/outputs/bundle/release/app-release.aab`.
3. **Testing → Internal testing → Create new release.** Accept Play App
   Signing when asked (Google keeps the app's real signing key; yours is only
   the upload key). Upload the `.aab`, give it a name such as *0.7*, then
   **Save → Review release → Start rollout to Internal testing**.
4. If the Console asks you to finish setup questions first (privacy policy,
   app access, ads, content rating, target audience, data safety), the answers
   are in `play/LISTING.md`. The privacy policy URL is your website's
   `/privacy` page.
5. **Testers** tab: create an email list with your own Gmail address, save,
   and copy the **opt-in link**. Open it on your phone, accept, and install
   Anchor from the Play Store link it shows.

## 4. Let GitHub upload for you: a service account (20 min)

A service account is a robot Google account that GitHub uses to upload.

1. Open <https://console.cloud.google.com/>, create a project (name it
   *anchor-release*).
2. **APIs & Services → Library**, search **Google Play Android Developer
   API**, and press **Enable**.
3. **IAM & Admin → Service accounts → Create service account.** Name it
   *github-release*. Skip the optional role steps and press **Done**.
4. Open the new account, **Keys → Add key → Create new key → JSON**. A file
   downloads. Treat it like a password.
5. Copy the account's email address (it ends in `iam.gserviceaccount.com`).
6. Back in the Play Console: **Users and permissions → Invite new users**.
   Paste that email. Under **App permissions**, add Anchor and tick
   **Release to testing tracks** (and **Release apps to production**, if you
   want the workflow able to ship there later). **Invite user.** It can take
   a few minutes before Google accepts uploads from it.

## 5. Put the five secrets into GitHub (10 min)

On GitHub: the repository → **Settings → Secrets and variables → Actions →
New repository secret**. Add each of these:

| Secret name | What to paste |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | The `.jks` file as text (command below) |
| `ANDROID_KEYSTORE_PASSWORD` | The store password from step 2 |
| `ANDROID_KEY_ALIAS` | `anchor-upload` |
| `ANDROID_KEY_PASSWORD` | The key password from step 2 |
| `PLAY_SERVICE_ACCOUNT_JSON` | The whole JSON file from step 4, opened in a text editor |

To turn the key into text:

- macOS: `base64 -i anchor-upload.jks | pbcopy` (it is now on your clipboard)
- Windows (PowerShell): `[Convert]::ToBase64String([IO.File]::ReadAllBytes("anchor-upload.jks")) | Set-Clipboard`
- Linux: `base64 -w0 anchor-upload.jks`

## 6. The first automatic release (10 min)

1. Get the workflow onto `main`: merge the pull request for this branch (or
   ask Claude to open one).
2. On GitHub: **Actions → Android release → Run workflow**. Watch it go
   green; it takes about ten minutes.
3. Google keeps uploads from a brand-new app as **drafts** until the app has
   been reviewed once. In the Play Console, open **Internal testing**, find
   the new release, and press **Review release → Start rollout**. Your phone
   updates.
4. Once the app is out of draft (the Console no longer calls it a draft app),
   go to GitHub **Settings → Secrets and variables → Actions → Variables** and
   add `PLAY_RELEASE_STATUS` with the value `completed`. From then on, a
   release reaches your phone with no tap in the Console.

That is the whole setup. From here: **push to `main`, and the app updates.**

---

## The website side (same evening, 15 min)

The Jar's new tables and the price watcher need these on Vercel
(**Project → Settings → Environment Variables**), then a redeploy:

| Variable | Value |
| --- | --- |
| `CRON_SECRET` | Any long random string. The nightly price check will not run without it. |
| `ANTHROPIC_API_KEY` | Optional. Lets the price check read shop pages that hide their price. |
| `ANCHOR_CONTACT_EMAIL` | The email shown on the privacy and account-deletion pages. |

Then, once, from your computer (with `.env.local` pulled by `vercel env pull`):

```bash
cd web && npm install && npm run init-db
```

This creates the Jar's tables. Until it runs, the Jar on the website, phone
sync of goals, and account deletion all fail.

---

## Day to day

- **Ship an update:** push to `main`. Each release is numbered 0.7.N, where N
  is the workflow's run number, so every upload is higher than the last.
- **Ship without a code change:** Actions → Android release → Run workflow.
- **A release failed:** open the run on the Actions tab. The first step names
  any missing secret; a red test step means nothing was uploaded.
- **Find an old build:** every run keeps its `.aab` for 90 days, under the
  run's **Artifacts**.
- **Going public later:** Google requires new personal accounts to run a
  closed test with at least 12 testers for 14 days before production. That
  is a Play Console step; the workflow can then target `alpha` (closed
  testing) or `production` from the Run workflow menu.
