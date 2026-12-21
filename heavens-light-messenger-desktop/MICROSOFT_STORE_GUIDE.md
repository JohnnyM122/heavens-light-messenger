# Publishing Heaven's Light Messenger to the Microsoft Store (Smart App Control Trusted)

When you upload an `.appx` / `.msix` package to the **Microsoft Store**, Microsoft automatically signs it with the **Microsoft Store Root Certificate** — making it **100% trusted by Windows 11 Smart App Control** with zero annual code-signing certificate fees!

---

## Step 1: Create Your Microsoft Partner Center Account & Reserve Name
1. Go to **https://partner.microsoft.com/dashboard** and sign in with your Microsoft account (individual developer onboarding is free in supported regions, or a one-time registration fee).
2. Click **Apps and games → New product → MSIX or PWA app**.
3. Reserve the app name: **`Heaven's Light Messenger`**.

## Step 2: Copy Your 3 Product Identity Values
1. Inside your app in Partner Center, go to **Product management → Product Identity**.
2. Copy these 3 exact values:
   - **Package/Identity/Name** → `MS_STORE_IDENTITY_NAME`
   - **Package/Identity/Publisher** (`CN=...`) → `MS_STORE_PUBLISHER`
   - **Package/Properties/PublisherDisplayName** → `MS_STORE_PUBLISHER_DISPLAY_NAME`
3. In `heavens-light-messenger-desktop/`, copy `.env.msstore.example` to `.env.msstore` and paste those 3 values.

## Step 3: Build Your Microsoft Store Package
Run from `heavens-light-messenger-desktop/`:
```powershell
.\scripts\build-msstore.ps1
```
This outputs **`dist-win\HeavensLight-Messenger-Store.appx`** (with all required 44×44, 50×50, 150×150, 310×150, and 620×300 Store visual assets already included).

*(Important: Microsoft Store requires uploaded `.appx`/`.msix` packages to be **unsigned** — Microsoft signs them automatically during Store certification!)*

## Step 4: Submit to Microsoft Partner Center
1. In Partner Center → **Start your submission**:
   - **Pricing and availability:** Free
   - **Properties:** Category `Social` or `Communication`
   - **Packages:** Upload **`dist-win\HeavensLight-Messenger-Store.appx`**
   - **Store listings:** Description of Heaven's Light Messenger + link to your privacy policy (`https://heavenslight.online`) & open-source AGPL-3.0 repo (`https://github.com/JohnnyM122/heavens-light-messenger`).
   - **Age ratings:** Complete the quick IARC questionnaire.
2. Click **Submit to the Store**. Certification typically completes within **1–3 business days**.
3. Once approved, grab your Microsoft Store URL (`https://apps.microsoft.com/detail/<PRODUCT_ID>`) and update the **Install Desktop App** button on `https://heavenslight.online/chat` to point straight to your official Microsoft Store listing!
