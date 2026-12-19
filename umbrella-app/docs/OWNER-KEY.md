# Owner key (local verification bypass)

AuroraForge checks for a locally installed owner key in the Electron main
process before it opens the access-gate page. A valid key opens the app without
contacting the Patreon verifier. A missing, empty, malformed, mismatched, or
unreadable key changes nothing: the existing verifier/access-gate path runs
exactly as before.

This is an owner-only convenience. The owner key is not part of the repository,
the installer, or any source archive.

## Path

- Default: `C:\ProgramData\AuroraForge\owner.key`
- Override: set `AURORA_OWNER_KEY` to a different absolute file path.
- Trust anchor: `electron/owner-public-key.js` (public key only). This file is
  generated locally by the owner and is gitignored.

The key file contains an Ed25519 signature made with a private key that stays
with the owner. The app contains only the matching public key. The signed
payload is also bound to the machine/user ID already used by the existing
Patreon verifier, so copying `owner.key` to another PC does not work.

## Key format

```json
{
  "format": "aurora-owner-key-v1",
  "owner": "Owner display name",
  "issued": "2026-11-01T00:00:00.000Z",
  "machine": "<64 lowercase hex characters>",
  "signature": "<base64 Ed25519 signature>"
}
```

The signature covers exactly:

```text
aurora-owner-key-v1
<owner>
<issued>
<machine>
```

`machine` must match the local machine/user ID. A key signed for another PC or
another Windows user is rejected.

## Owner procedure

Run the helper as the same Windows user that will run AuroraForge (UAC
elevation from that account is fine). Use an elevated shell for the `sign` step
if `C:\ProgramData` is not writable.

```powershell
cd C:\nt100-codebasemain\umbrella-app

# 1. Generate the Ed25519 key pair. The private key goes outside the repo.
node scripts/owner-key.js keygen

# 2. Install only the public key into the app source. It is gitignored.
node scripts/owner-key.js install-public-key

# 3. Create the machine-bound owner key at the default ProgramData path.
node scripts/owner-key.js sign --owner "Your Name"
```

Restart AuroraForge. On a valid key the local log contains:

```text
owner key accepted
```

On a missing or invalid key the log contains one line explaining why, without
printing file contents:

```text
owner key ignored: owner key file not found
```

The app then opens the normal access gate.

The default key-pair location is
`%APPDATA%\AuroraForge\owner-secrets\owner-private.pem` (private) and
`%APPDATA%\AuroraForge\owner-secrets\owner-public.pem` (public). The helper
refuses to write a private key or an `owner.key` anywhere inside the repository.

To verify an installed key without printing it:

```powershell
node scripts/owner-key.js verify
```

For a different PC or Windows user, generate and sign a key on that PC. The
machine binding intentionally prevents copying a key file between PCs.

## Tests

The test suite generates ephemeral Ed25519 keys in a temporary directory at
test time. No real owner key or private key is committed.

```powershell
cd C:\nt100-codebasemain\umbrella-app
npm run test:owner-key
```

## Security notes

- The bypass is a local main-process check. A determined local administrator
  can still patch an Electron application; this prevents casual key copying and
  key forgery, not binary tampering.
- The private key must never be committed, packaged, copied into the app
  directory, or shared. Only `owner.key` is distributed, and only to the owner.
- `owner.key` is intentionally outside the app source and build staging
  directories (`C:\ProgramData\...`), so normal packaging does not include it.
- `electron/owner-public-key.js` contains a public key only and is gitignored.
  If it is absent, the bypass is disabled and the existing verifier remains the
  only way into the app.
- The existing `AURORA_OWNER_BUILD=1` owner-build marker/env path is separate
  from this key-file check. If that env convenience is not wanted in public
  builds, restrict it to development or owner builds in a follow-up.
