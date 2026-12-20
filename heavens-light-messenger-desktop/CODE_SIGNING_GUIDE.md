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

## Option 2 (Paid / Instant Approval): Microsoft Azure Trusted Signing

If you prefer immediate Microsoft-managed signing (~$9.99/month Basic tier):
1. Create a **Trusted Signing Account** and **Public Trust** certificate profile in [Azure Portal](https://portal.azure.com).
2. Copy `.env.signing.example` to `.env.signing` in `heavens-light-messenger-desktop/` and fill in your 7 `AZURE_*` values.
3. Run locally on Windows:
   ```powershell
   .\scripts\build-signed.ps1 -DeployToServer
   ```
   This signs both installers, verifies `Status=Valid`, and uploads them straight to `https://heavenslight.online/downloads/`.
