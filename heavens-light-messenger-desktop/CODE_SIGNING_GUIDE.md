# Windows 11 Smart App Control — Code Signing Setup Guide

Windows 11 **Smart App Control** requires Windows `.exe` installers to be digitally signed with a publicly trusted Authenticode certificate.

---

## Option 1 (100% FREE for Open Source): SignPath Foundation

Because **Heaven's Light Messenger** is an OSI-approved open-source (**AGPL-3.0-or-later**) project hosted publicly on GitHub (`https://github.com/JohnnyM122/heavens-light-messenger`), it qualifies for **free publicly trusted Windows code signing** through [SignPath Foundation](https://signpath.org).

### Step 1: Apply to SignPath Foundation
1. Go to **https://signpath.org/open-source/apply** (or https://signpath.org).
2. Fill in your project details:
   - **Project Name:** `Heaven's Light Messenger`
   - **Repository URL:** `https://github.com/JohnnyM122/heavens-light-messenger`
   - **License:** `AGPL-3.0-or-later`
   - **Code Signing Policy URL:** `https://github.com/JohnnyM122/heavens-light-messenger#code-signing-policy` (already added to `README.md`!)
   - **CI System:** `GitHub Actions`
3. Once approved, SignPath will send you your **Organization ID**, **Project Slug** (create `heavens-light-messenger`), **Artifact Configuration** (`zip-installer-and-portable` configured to sign `*.exe` inside the zip), **Signing Policy** (`release-signing`), and a **CI API Token**.

### Step 2: Enable the SignPath GitHub Actions Workflow
1. Copy `heavens-light-messenger-desktop/ci/signpath-release-windows.yml` to `.github/workflows/signpath-release-windows.yml` in `JohnnyM122/heavens-light-messenger` (or paste it via GitHub's Web UI → **Add file → Create new file**).
2. In **GitHub Repo → Settings → Secrets and variables → Actions → Secrets**, add:
   - `SIGNPATH_API_TOKEN`
   - `SIGNPATH_ORGANIZATION_ID`
3. Run **Actions → Release Signed Windows Desktop App (SignPath Foundation) → Run workflow** (or push a tag like `v1.0.0`).
4. SignPath signs `HeavensLight-Messenger-Setup.exe` and `HeavensLight-Messenger-Windows.exe` with a publicly trusted SignPath Foundation certificate, verifies `Status: Valid`, and attaches them to the workflow artifact / GitHub Release.
5. Upload the signed `HeavensLight-Messenger-Setup.exe` and `HeavensLight-Messenger-Windows.exe` to `/opt/heavens-light/server/downloads/` on your OptiPlex so `https://heavenslight.online/chat` serves the Smart App Control-trusted builds!

---

## Option 2 (Commercial CA Cloud HSM — Both Apps): SSL.com eSigner

Publicly trusted Authenticode signing (Individual IV, Organization OV, or EV) stored in SSL.com's cloud HSM — no physical USB dongle required, and works for both **Heaven's Light Messenger** and **Windows Employee App**.

### Step 1: Enroll Your Certificate in SSL.com eSigner
1. Purchase an **Individual (IV)**, **OV**, or **EV** Code Signing certificate from [SSL.com](https://www.ssl.com/certificates/code-signing/) and complete identity validation.
2. In your SSL.com portal, enroll the certificate in **eSigner** (Cloud Code Signing) using an authenticator app / TOTP.
3. Save these 4 values from your SSL.com account:
   - `SSL_COM_ESIGNER_USERNAME` — your SSL.com login email/username
   - `SSL_COM_ESIGNER_PASSWORD` — your SSL.com account password
   - `SSL_COM_ESIGNER_CREDENTIAL_ID` — your certificate's eSigner Credential ID (GUID)
   - `SSL_COM_ESIGNER_TOTP_SECRET` — the base32 TOTP secret shown during eSigner 2FA setup

### Step 2A: Sign Locally on Windows
1. Copy `.env.signing.example` to `.env.signing` inside `heavens-light-messenger-desktop/` and fill in the 4 `SSL_COM_ESIGNER_*` values.
   *(Tip: `windows-employee-app/scripts/build-signed.ps1` automatically reuses `heavens-light-messenger-desktop/.env.signing` and its downloaded `CodeSignTool` if you don't create a separate `.env.signing` in `windows-employee-app/`.)*
2. Run locally on Windows (auto-downloads SSL.com `CodeSignTool` on first run, signs inner `.exe` + installers, and verifies `Status=Valid`):
   ```powershell
   # Heaven's Light Messenger (both NSIS Setup + Portable):
   cd heavens-light-messenger-desktop
   .\scripts\build-signed.ps1 -DeployToServer

   # Or build only one target to conserve monthly eSigner signings:
   .\scripts\build-signed.ps1 -Target nsis

   # Heaven's Light Employee App:
   cd ..\windows-employee-app
   .\scripts\build-signed.ps1
   ```

### Step 2B: Sign Automatically in GitHub Actions CI
1. Copy the workflow(s) to `.github/workflows/`:
   - Messenger: `heavens-light-messenger-desktop/ci/esigner-release-windows.yml`
   - Employee App: `windows-employee-app/ci/esigner-release-windows.yml`
2. In **GitHub Repo → Settings → Secrets and variables → Actions → Secrets**, add:
   - `SSL_COM_ESIGNER_USERNAME`
   - `SSL_COM_ESIGNER_PASSWORD`
   - `SSL_COM_ESIGNER_CREDENTIAL_ID`
   - `SSL_COM_ESIGNER_TOTP_SECRET`
3. Trigger via **Actions → Run workflow** (choosing `all`, `nsis`, or `portable`) or push a release tag (`v*` for Messenger, `employee-v*` for Employee App).

---

## Option 3 (Paid / Instant Approval): Microsoft Azure Trusted Signing

If you prefer immediate Microsoft-managed signing (~$9.99/month Basic tier):
1. Create a **Trusted Signing Account** and **Public Trust** certificate profile in [Azure Portal](https://portal.azure.com).
2. Copy `.env.signing.example` to `.env.signing` in `heavens-light-messenger-desktop/` and fill in your 7 `AZURE_*` values.
3. Run locally on Windows:
   ```powershell
   .\scripts\build-signed.ps1 -DeployToServer
   ```
   This signs both installers, verifies `Status=Valid`, and uploads them straight to `https://heavenslight.online/downloads/`.
