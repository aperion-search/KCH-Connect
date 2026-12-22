# Deploying KCH Connect on Render

Follow these simple steps to deploy your KCH Connect application on [Render](https://render.com):

## Step 1: Push your code to GitHub
Make sure your repository is pushed to GitHub (including `render.yaml`, `package.json`, `server.js`, `sync.js`, and the `frontend` folder).

## Step 2: Create a Web Service on Render
1. Log in to your [Render Dashboard](https://dashboard.render.com).
2. Click on **New +** and select **Web Service**.
3. Connect your GitHub repository (`KCH_Connect`).

## Step 3: Configure Service Settings
Render will automatically detect settings from `render.yaml`, but verify the following settings:
- **Name**: `kch-connect`
- **Environment**: `Node`
- **Build Command**: `npm run build`
- **Start Command**: `npm start`

## Step 4: Add Environment Variables
In the Render dashboard under **Environment Variables**, add your Mega credentials:
- `MEGA_EMAIL` = `your-mega-email@gmail.com`
- `MEGA_PASSWORD` = `your-mega-password`
- `NODE_ENV` = `production`
- `ADMIN_ID` and `ADMIN_PASSWORD` = configure the initial administrator account. Use a unique password; the legacy local fallback is `admin`.
- `AUTH_TOKEN_SECRET` = a long random secret used to sign sessions.
- `ADMIN_RECOVERY_KEY` = a separate long random secret for the explicit admin recovery form. Recovery is disabled when unset.
- `DEFAULT_MUHAFFEZ_PASSWORD` = initial/reset password for Muhaffez accounts (defaults to `hifz515253`).
- `DEFAULT_TEACHER_PASSWORD` = initial/reset password for teacher accounts (defaults to `School5253`).
- `BASE_URL` = the public site URL, without a trailing slash (for example `https://your-service.onrender.com`).

### Absentee email configuration

Use an SMTP provider and an address on a domain that provider has verified. Set `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, and `EMAIL_PASSWORD`. Set `EMAIL_FROM`, `EMAIL_SENDER`, and `EMAIL_REPLY_TO` to addresses on the verified domain; do not use a forged display-domain address. The app sends plain-text and minimal HTML alternatives and uses a stable Message-ID per student/date.

Publish the provider-issued SPF record for the sending domain, enable DKIM signing and publish its DNS keys, and publish a DMARC TXT record at `_dmarc.<domain>`. Start DMARC with a monitoring policy (`p=none`) and review aggregate reports before moving to quarantine/reject. Ensure the visible From domain aligns with the SPF or DKIM authenticated domain. DNS records must be added at your domain registrar/DNS host; application environment variables cannot publish or verify them.

## Step 5: Deploy
Click **Create Web Service**. Render will automatically install root and frontend dependencies, build the React frontend, start the Node.js server, and sync your data with Mega cloud storage!

## Android app download

Place the signed release APK at `public/KCH-Connect.apk` before deployment. The download route serves it as `application/vnd.android.package-archive`; if the file is absent, the route returns 404 rather than an HTML page. The source repository does not include a built APK.
