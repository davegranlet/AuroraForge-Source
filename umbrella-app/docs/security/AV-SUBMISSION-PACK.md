# Antivirus / VirusTotal submission pack

Status: 2026-11-09. Applies to the 2-Series **2.2.6** artifacts.

The public, user-facing version of this is https://auroraforge.live/security.html (umbrella-app/website/security.html). That page carries the per-file verdicts, the VirusTotal links, the checksum instructions and the source-code pointer; this document is the internal record behind it.

## 1. What we are submitting
| Artifact | Size (bytes) | SHA-256 | Signature |
|---|---:|---|---|
| `AuroraForge-NT100-Setup-2.2.6-x64.exe` | 313,603,811 | `D14750172F74A389397FDEF231C68166A90C6F876786B61466606087D71F0563` | **Not signed** |
| `AuroraForge-NT100.exe` (payload inside the installer) | 225,685,504 | `2305227ED3794FA61645C75F341AD67DE0D13535148CDF6F936D478CE4599E52` | **Not signed** |
| `AuroraForge-WWE2K26-Loaders-Setup-2.2.6.exe` | 1,768,040 | `1E5670628DC2569F9FF11EB2C0DE8E24A13D0B014F4F79BC82527CCE9FFA0BBE` | **Not signed** |

Local baseline: Windows Defender (engine `1.1.26100.4`, signatures `1.463.210.0`) custom-scanned the 2.2.6 installer and reported **no threats**.

Every artifact is unsigned. That is the single largest contributor to heuristic
false positives and SmartScreen warnings for a small-vendor Electron app. Signing
is the durable fix; vendor submissions are the short-term one.

## 2. VirusTotal Ã¢â‚¬â€ the report you want

VirusTotal runs ~70 engines in one pass, which covers the whole "top 10" list:
Microsoft Defender, Bitdefender, Kaspersky, ESET, Avast, AVG, McAfee, Norton,
Sophos, Trend Micro, plus Malwarebytes and F-Secure.

### Size limits (2026)

- Free **API** upload: **32 MB** maximum.
- `/files/upload_url` endpoint: up to **650 MB**, but documented under private
  scanning; files over 200 MB "tend to be" problematic.
- **Web upload**: 650 MB. This is the practical route for our 313 MB installer.

Our installer (313 MB) and payload exe (225 MB) exceed the free API limit, so:

1. Sign in at https://www.virustotal.com (free account).
2. **Choose file** and pick `AuroraForge-NT100-Setup-2.2.6-x64.exe`.
3. Upload the payload `AuroraForge-NT100.exe` and the loaders installer as separate
   files Ã¢â‚¬â€ engines often flag the inner binary independently of the installer.
4. Each completed scan gets a permalink of the form
   `https://www.virustotal.com/gui/file/<sha256>`. Save all three links.

Uploads are public and VirusTotal shares samples with its security partners. That
is usually an advantage here: it is how a false positive gets reclassified without
you chasing every vendor individually.

### Reading the result

- `0/70` or `1-2/70` from minor engines: normal for an unsigned NSIS/Electron
  build. Record it.
- Anything from Microsoft, Bitdefender, Kaspersky, ESET, Avast/AVG, Sophos,
  Trend Micro, McAfee or Norton: submit the false positive to that vendor using
  section 3, quoting the permalink.
- Re-scan after each new release; engines only clear a hash after they reanalyse
  that exact file, not the family.

## 3. False-positive submissions per vendor

| Vendor | Where |
|---|---|
| Microsoft Defender | https://aka.ms/wdsi (file submission, "incorrectly detected as malware") |
| Kaspersky | https://opentip.kaspersky.com/ , or email `newvirus@kaspersky.com` |
| ESET | https://support.eset.com/en/kb141 |
| Avast / AVG | https://www.avast.com/submit-a-sample (choose "false positive") |
| Bitdefender | https://www.bitdefender.com/business/support/en/77209-343057-submitting-sample-files-and-websites-for-analysis.html |
| Sophos, Trend Micro, McAfee, Malwarebytes, Norton | the vendor's own "report a false positive" / "submit a sample" page; include the VirusTotal permalink, which most of them accept directly |

When a form asks for a category, choose **false positive / incorrectly detected**,
not "submit a sample for analysis".

### Copy for the vendor forms

```
Product : AuroraForge NT100 2.2.6 (free 2-Series build)
Vendor  : Aurora Forge
Type    : Electron desktop application, NSIS installer, unsigned
Purpose : Offline WWE 2K26 modding workspace. It reads and writes the user's own
          game files (CAK archives, JSFB tables, SDB) inside the game folder and
          their own project folders. It does not download or execute code from
          the internet, install browser extensions, modify system settings, or
          persist outside %APPDATA% and the chosen project/game folders.
Symptom : Heuristic detection on the unsigned NSIS installer and/or the packed
          Electron executable.
Links   : https://auroraforge.live
          https://github.com/davegranlet/AuroraForge-NT100-2-Series-Releases
          VirusTotal permalink: <paste the gui/file/<sha256> link>
```

## 4. The durable fix: code signing

An unsigned installer will keep producing both SmartScreen warnings and periodic
heuristic detections no matter how many false positives are cleared, because every
new build is a new unsigned hash.

- **OV certificate** (~USD 200Ã¢â‚¬â€œ400/yr): signs the exe and installer; reputation
  builds over time.
- **EV certificate** (~USD 300Ã¢â‚¬â€œ600/yr, hardware token or cloud HSM): immediately
  establishes publisher identity and materially reduces SmartScreen friction.
- Sign both the installer and `AuroraForge NT100.exe`, plus the loaders installer.
- Configure electron-builder with the signing details so every build is signed
  automatically, and timestamp the signatures.

### Free and low-cost signing routes

| Option | Cost | Notes |
|---|---|---|
| **SignPath Foundation** | free | OV-level certificate for qualifying open-source projects. They verify the binary is built from the public source, and signing happens in their service rather than locally. Fits the 2-Series (GPL, public source); the closed 3-Series does not qualify. Application draft: `SIGNPATH-APPLICATION.md`; CI draft: `signpath-windows.yml`. |
| **Azure Artifact Signing** (formerly Trusted Signing) | $9.99/month | Trusted certificate, individual developers accepted. Works with the local signing path already wired in this repo. |
| Certificate authority open-source programmes | varies | Some CAs discount or waive fees for open-source projects; identity checks and often a hardware token apply. |
| Self-signed certificate | free | No public trust: every other machine still shows an unknown publisher. Only useful for local testing. |

An OV certificate does not immediately clear SmartScreen; reputation still accrues.
What it does remove is the anonymous-unsigned-installer class of heuristic, which is
the one currently reported against the loaders installer.

### Signing is already wired
`umbrella-app/scripts/sign-windows-artifact.js` provides the signing path, and both
`electron-builder.config.cjs` and `electron-builder.2-series.config.cjs` consume it.
Builds stay unsigned until a certificate is configured, so nothing breaks today.
To sign every future build, set these before building:

```powershell
$env:AURORA_SIGN_CERT_FILE     = 'C:\certs\auroraforge.pfx'
$env:AURORA_SIGN_CERT_PASSWORD = '<password>'
# or, for a certificate already installed in the Windows store:
$env:AURORA_SIGN_CERT_SUBJECT  = 'CN=Aurora Forge, O=..., C=US'
```

`AURORA_SIGN_TIMESTAMP_URL` defaults to `http://timestamp.digicert.com`.
The helper signs with SHA-256, RFC 3161 timestamps, then runs `signtool verify /pa`
and fails the build if verification does not pass. The loaders installer
(`npm run dist:loaders`) signs itself through the same helper. No secret is ever
written into the repository.

Until then, keep the SHA-256 list published (`downloads/SHA256SUMS.txt`) so users
can verify what they downloaded, and keep a fresh VirusTotal link per release.

## 5. Per-release checklist

1. Build the release.
2. Confirm the installer and payload are still unsigned (or signed).
3. Run a Defender custom scan on the installer.
4. Upload installer + payload + loaders installer to VirusTotal.
5. Record the three permalinks and detection counts in the release ledger.
6. For any detection from a major engine, submit the false positive with the
   permalink and the copy above.
7. Publish the SHA-256 list on the site.

## 6. Results Ã¢â‚¬â€ 2026-11-09 (VirusTotal, API v3)

| File | Detection | Detail |
|---|---|---|
| `AuroraForge-NT100-Setup-2.2.6-x64.exe` | **0 malicious of 75 engines** | 49 clean, 16 timed out, 1 confirmed timeout, 3 failed, 6 unsupported Ã¢â‚¬â€ re-uploaded, still 0 |
| `AuroraForge NT100.exe` (payload) | **0 malicious of 75 engines** | 68 clean, 1 timeout, 1 failure, 5 unsupported |
| `AuroraForge-WWE2K26-Loaders-Setup-2.2.6.exe` | **1 of 75 engines** | VBA32: `Malware-Cryptor.NSISex.Heur` |

The single detection is a heuristic on the NSIS self-extractor, which is the
best-known false-positive class for NSIS installers (see
https://nsis.sourceforge.io/NSIS_False_Positives). VBA32 is a small engine and is
not part of the mainstream top-ten list. Report it through VirusBlokAda's sample
submission page on https://www.virusblokada.org/, quoting the VirusTotal permalink
and the `NSISex` heuristic name.

Everything mainstream Ã¢â‚¬â€ Defender, Bitdefender, Kaspersky, ESET, Avast, AVG, Norton,
McAfee, Sophos, Trend Micro Ã¢â‚¬â€ reports the installer and the payload clean.

### VBA32 false-positive report (copy this)

The VirusBlokAda site (https://www.virusblokada.org/) was unreachable from the
build machine, so this has to be sent by hand when it is reachable.

```
False positive report - AuroraForge WWE 2K26 Loaders Setup 2.2.6

Detection : Malware-Cryptor.NSISex.Heur
Engine    : VBA32
File      : AuroraForge-WWE2K26-Loaders-Setup-2.2.6.exe
Size      : 1,768,040 bytes
SHA-256   : 1E5670628DC2569F9FF11EB2C0DE8E24A13D0B014F4F79BC82527CCE9FFA0BBE
VirusTotal: https://www.virustotal.com/gui/file/1E5670628DC2569F9FF11EB2C0DE8E24A13D0B014F4F79BC82527CCE9FFA0BBE

This is an NSIS installer that installs three DLL loaders into a user-selected
folder containing WWE2K26_x64.exe. It bundles no downloader and makes no network
requests. The detection name matches the generic NSIS self-extractor heuristic
documented at https://nsis.sourceforge.io/NSIS_False_Positives. Every mainstream
engine on VirusTotal reports the same file clean. Please reclassify.
```

Note: signing the installer (section 4) is what stops this class of heuristic
returning with each new build, because every build is a new unsigned hash.

