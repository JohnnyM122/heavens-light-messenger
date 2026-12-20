# Windows 11 Smart App Control — Code Signing Setup Guide

Windows 11 **Smart App Control** blocks any unsigned `.exe`. The fastest and most affordable way to get immediate trust from both **Smart App Control** and **Microsoft Defender SmartScreen** is **Microsoft Azure Trusted Signing** (~$9.99/month, Basic tier).

---

## Step 1: Set Up Microsoft Azure Trusted Signing (~10 minutes)

1. Sign into the [Azure Portal](https://portal.azure.com) (using a Business / Organization or Individual Developer account).
2. Search for **Trusted Signing Accounts** → **Create**:
   - **Region:** `East US` (endpoint `https://eus.codesigning.azure.net`) or `West US 2` (`https://wus2.codesigning.azure.net`)
   - **Pricing Tier:** `Basic` (~$9.99/month, includes 5,000 signatures/month)
3. Inside your new Trusted Signing Account → **Identity validations** → **New identity validation**:
   - Choose **Public** (for public Windows distribution trusted by Smart App Control) and complete identity verification for your organization or individual developer profile.
4. Once Identity Validation is **Completed**, go to **Certificate profiles** → **Create**:
   - **Certificate type:** `Public Trust`
   - Select your validated identity and save the **Certificate Profile Name** (e.g., `heavenslight-public-trust`).
5. Create an Entra ID App Registration (for `electron-builder` / GitHub Actions):
   - Go to **Microsoft Entra ID → App registrations → New registration** (e.g., `heavens-light-messenger-signer`).
   - Copy **Application (client) ID** (`AZURE_CLIENT_ID`) and **Directory (tenant) ID** (`AZURE_TENANT_ID`).
   - Go to **Certificates & secrets → New client secret** and copy the secret value (`AZURE_CLIENT_SECRET`).
6. Grant signing permission:
   - Go back to your **Trusted Signing Account → Access control (IAM) → Add role assignment**.
   - Assign role **`Trusted Signing Certificate Profile Signer`** to your app registration (`heavens-light-messenger-signer`).

---

## Step 2A: Build & Sign Locally on Windows

1. Copy `.env.signing.example` to `.env.signing` in `heavens-light-messenger-desktop/`.
2. Fill in your 7 `AZURE_*` values (or `CSC_LINK` + `CSC_KEY_PASSWORD` if using a `.pfx` certificate).
3. Run:
   ```powershell
   .\scripts\build-signed.ps1 -DeployToServer
   ```
   This builds **both** the signed installer (`HeavensLight-Messenger-Setup.exe`) and signed portable executable (`HeavensLight-Messenger-Windows.exe`), verifies `Status=Valid` via `Get-AuthenticodeSignature`, and uploads them directly to `https://heavenslight.online/downloads/`.

---

## Step 2B: Or Build & Sign Automatically via GitHub Actions

Add those same 7 secrets under **GitHub Repo (`JohnnyM122/heavens-light-messenger`) → Settings → Secrets and variables → Actions**:
- `AZURE_TENANT_ID`
- `AZURE_CLIENT_ID`
- `AZURE_CLIENT_SECRET`
- `AZURE_SIGNING_ENDPOINT`
- `AZURE_SIGNING_ACCOUNT`
- `AZURE_CERT_PROFILE`
- `AZURE_PUBLISHER_NAME`

Then go to **Actions → Build Signed Windows Desktop App → Run workflow** to produce signed `HeavensLight-Messenger-Setup.exe` & `HeavensLight-Messenger-Windows.exe` releases automatically!
