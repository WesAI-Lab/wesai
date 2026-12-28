# WesAI Firebase Auth Branding & Setup Template

Reusable checklist and copy-paste template for personalizing **WesAI**'s Google Sign-In popup, custom auth domain, and Firebase Authentication email templates. Fill in the `[PLACEHOLDER]` fields once you have a production domain.

---

## 1. Project Reference

| Setting | Current Value |
| :--- | :--- |
| **Project name** | `WesAI` |
| **Public-facing name** | `WesAI` |
| **Project ID** | `gen-lang-client-0445803348` |
| **Project number** | `34548594856` |
| **Environment type** | `Production` |
| **Current `authDomain`** | `gen-lang-client-0445803348.firebaseapp.com` |
| **Live production URL** | `https://wesai.onrender.com` (`/privacy` · `/terms` · `/healthz`) |
| **Firestore database ID** | `ai-studio-wesai-83ea679a-1261-4c03-9bbf-91c98c1126e6` |
| **Support email** | `nocapjustcarry@gmail.com` |
| **Brand assets** | [`public/logo.svg`](../public/logo.svg) · [`public/LOGO.png`](../public/LOGO.png) (see [Brand Kit](./BRAND-KIT.md)) |
| **App auth code** | [`services/authService.ts`](../services/authService.ts) · [`LoginPage.tsx`](../LoginPage.tsx) |

---

## 2. Google Auth Platform Branding (Controls the Sign-In Popup)

Open: `https://console.cloud.google.com/auth/branding?project=gen-lang-client-0445803348`

### Local Dev / Testing (No Deployed Domain Required)

- **App name**: `WesAI`
- **User support email**: `nocapjustcarry@gmail.com`
- **Developer contact email**: `nocapjustcarry@gmail.com`
- **Publishing status**: `Testing`
- **Test users** (`Audience → Test users`): Add every email you want to test with (for example, your primary and secondary admin accounts).

### Production Launch (Live on Render)

| Field | Template Value |
| :--- | :--- |
| **App name** | `WesAI` |
| **App logo** | Square PNG export of [`public/logo.svg`](../public/logo.svg) (at least `120 × 120 px`, recommended `512 × 512 px`, ≤ 1 MB) |
| **App home page** | `https://wesai.onrender.com` |
| **Privacy policy link** | `https://wesai.onrender.com/privacy` |
| **Terms of service link** | `https://wesai.onrender.com/terms` |
| **Authorized domains** | `wesai.onrender.com` |
| **Publishing status** | `In production` (submit for Google brand verification so the name and logo appear for all external users) |

> **Important:** Google does not allow replacing the callback domain from app code for anti-phishing reasons. Until a verified custom domain is configured, the popup will show `gen-lang-client-0445803348.firebaseapp.com`.

---

## 3. Custom Auth Domain Migration (Optional — Replaces `firebaseapp.com` in the Popup)

Complete these steps later if you buy a custom domain and want to show `auth.[YOUR_CUSTOM_DOMAIN]` or `[YOUR_CUSTOM_DOMAIN]` instead of `gen-lang-client-0445803348.firebaseapp.com`.

1. **Connect your domain to Firebase Hosting**
   - In **Firebase Console → Hosting → Add custom domain**, add `auth.[YOUR_CUSTOM_DOMAIN]` (or `[YOUR_CUSTOM_DOMAIN]`) and verify the DNS records.
2. **Add Authorized Domains in Firebase Authentication**
   - Open **Firebase Console → Authentication → Settings → Authorized domains**.
   - Keep `localhost`, `wesai.onrender.com`, and your AI Studio dev/shared domains while testing:
     - `wesai.onrender.com`
     - `ais-dev-6rhpvaqw5cjq37blfwm7om-52704196845.asia-east1.run.app`
     - `ais-pre-6rhpvaqw5cjq37blfwm7om-52704196845.asia-east1.run.app`
   - Add (when switching to a custom domain):
     - `[YOUR_CUSTOM_DOMAIN]`
     - `auth.[YOUR_CUSTOM_DOMAIN]` (if using a subdomain)
3. **Update OAuth 2.0 Client Settings**
   - Open **Google Cloud Console → Google Auth Platform → Clients** for project `gen-lang-client-0445803348`.
   - Select the web client (`34548594856-mpmg7p36h2lr53siovj6loitbrbvoral.apps.googleusercontent.com`).
   - Add to **Authorized JavaScript origins**:
     - `https://wesai.onrender.com`
     - `https://[YOUR_CUSTOM_DOMAIN]` *(optional later)*
     - `https://auth.[YOUR_CUSTOM_DOMAIN]` *(if using a subdomain)*
   - Add to **Authorized redirect URIs**:
     - `https://auth.[YOUR_CUSTOM_DOMAIN]/__/auth/handler` (or `https://[YOUR_CUSTOM_DOMAIN]/__/auth/handler`)
     - Keep `https://gen-lang-client-0445803348.firebaseapp.com/__/auth/handler` until the switch is verified.
4. **Update `authDomain` in app config**
   - Point `authDomain` to `auth.[YOUR_CUSTOM_DOMAIN]` (or `[YOUR_CUSTOM_DOMAIN]`) in your deployment config / Firebase config once DNS and SSL are active.
5. **Verify**
   - Open a private browser window, click **Sign in with Google** (and **Settings → Account → Switch account**), and confirm the popup shows **WesAI** and your custom domain.

---

## 4. Firebase Auth Email Templates (Copy-Paste Ready)

Open **Firebase Console → Authentication → Templates** (Project: `gen-lang-client-0445803348`).

### Sender Settings (Shared Across Templates)

- **Sender name**: `WesAI`
- **Reply-to email**: `nocapjustcarry@gmail.com`
- **From address (default)**: `noreply@gen-lang-client-0445803348.firebaseapp.com` (switch to `noreply@[YOUR_CUSTOM_DOMAIN]` after verifying a custom domain in **Customize domain**).
- **Action URL (optional later)**: `https://wesai.onrender.com/__/auth/action`

### A. Email Address Verification

- **Subject**: `Verify your email for WesAI`
- **Body**:

```text
Hi %DISPLAY_NAME%,

Confirm your email address to finish setting up your WesAI account.

%LINK%

If you didn't request this email, you can safely ignore it.

— WesAI (The Generalist Codex)
Support: nocapjustcarry@gmail.com
```

### B. Password Reset

- **Subject**: `Reset your WesAI password`
- **Body**:

```text
Hi,

We received a request to reset the password for your WesAI account (%EMAIL%).

Use the link below to choose a new password:
%LINK%

If you didn't request a password reset, you can safely ignore this email—your account remains secure.

— WesAI (The Generalist Codex)
Support: nocapjustcarry@gmail.com
```

### C. Email Address Change

- **Subject**: `Your WesAI sign-in email was changed`
- **Body**:

```text
Hi %DISPLAY_NAME%,

The email address associated with your WesAI account was changed to %NEW_EMAIL%.

If you didn't make this change, click the link below to recover your account:
%LINK%

— WesAI (The Generalist Codex)
Support: nocapjustcarry@gmail.com
```

### D. Multi-Factor Enrollment Notice

- **Subject**: `Two-step verification enabled on WesAI`
- **Body**:

```text
Hi %DISPLAY_NAME%,

Two-step verification was added to your WesAI account (%EMAIL%) using %SECOND_FACTOR%.

If you didn't authorize this change, use the link below to remove it immediately:
%LINK%

— WesAI (The Generalist Codex)
Support: nocapjustcarry@gmail.com
```

---

## 5. Pre-Auth In-App Copy Template (Shown Before the Popup Opens)

Use consistent microcopy on [`LoginPage.tsx`](../LoginPage.tsx) and any sign-in / account-switch surface so users immediately recognize the Google popup belongs to **WesAI**:

- **Heading**: `Sign in to WesAI`
- **Subtitle**: `The Generalist Codex — your AI-powered partner for deep work.`
- **Primary button**: `Continue with Google`
- **Helper note (optional while using `firebaseapp.com`)**: `Google sign-in securely authenticates through gen-lang-client-0445803348.firebaseapp.com.`
- **Account switch note**: `Choose another Google account to switch your WesAI workspace.`

---

## 6. Quick Launch Checklist

- [x] Deploy live app (`https://wesai.onrender.com`), `/privacy`, `/terms`, and `/healthz` (`{"status":"ok","geminiConfigured":true}`).
- [ ] Set **App name** = `WesAI` and **Support email** = `nocapjustcarry@gmail.com` in Google Auth Platform Branding.
- [ ] Upload square PNG logo exported from [`public/logo.svg`](../public/logo.svg).
- [ ] Add `https://wesai.onrender.com`, `https://wesai.onrender.com/privacy`, and `https://wesai.onrender.com/terms` URLs in Google Auth Platform Branding.
- [ ] Ensure `wesai.onrender.com` is listed in **Firebase Authorized domains** (and add your custom domain later if you migrate).
- [ ] Keep only the 3 non-sensitive scopes checked (`userinfo.email`, `userinfo.profile`, `openid`).
- [ ] Apply the email templates above in **Firebase Console → Authentication → Templates**.
- [ ] Switch publishing status from **Testing** to **In production** and submit brand verification.
- [ ] *(Optional later)* Connect a custom domain, update the OAuth 2.0 Web Client origins/redirect URI, update `authDomain`, and remove any temporary `firebaseapp.com` helper note.
