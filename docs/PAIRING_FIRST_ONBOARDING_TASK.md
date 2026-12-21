# Implementation brief: pairing-first onboarding

This is a focused implementation task for the next agent. The product spec already defines the intended order; the current screen wiring does not follow it.

## Goal

On a fresh install, show the pairing flow **before** asking for names or relationship details.

Target order:

```text
Rucola opening
      ↓
Pairing
  ├─ create invitation (five emojis / share link)
  └─ join invitation (five emojis / incoming share link)
      ↓
Relationship setup
  ├─ partner's name
  ├─ your name
  └─ together-since date (optional)
      ↓
Home
```

Each person completes this flow on their own phone. Pairing establishes the two-device relationship; names and the date are local profile/setup information collected afterwards.

## What exists today

- `src/app/App.tsx` currently renders `SetupScreen` whenever there is no local `Relationship`.
- `src/screens/Setup/SetupScreen.tsx` currently collects partner name, own name, and together-since date, then renders `PairingScreen`.
- `src/screens/Pairing/PairingScreen.tsx` currently requires a `Relationship` prop and uses `relationship.partnerNickname` in its choice screen.
- `App.tsx` captures incoming pairing deep links, but currently passes them to Setup first.
- Pairing credentials and identity are already persisted by `CloudRuntime`; do not recreate or bypass that machinery.
- The intended product order is already documented in `AGENTS.md`, `docs/PRODUCT_SPEC.md`, and `docs/DEVELOPMENT_ROADMAP.md`.

## Implementation direction

Keep this small. Reuse the existing screens and pairing manager; do not introduce a navigation framework, new state library, or a new onboarding abstraction just for this change.

1. Make the initial app flow choose **Pairing** first when there is no active paired identity and no completed local setup.
2. Decouple the first-run `PairingScreen` from `Relationship`. Its initial copy should be generic (for example, “connect with your person”), since names are not known yet. Keep the existing five-emoji and share-link transports.
3. When pairing succeeds, transition to `SetupScreen`; do not jump to Home and do not ask for names before pairing.
4. Remove the post-setup transition back into `PairingScreen`. Saving setup should finish onboarding and open Home.
5. Handle an incoming HTTPS pairing link immediately on launch, before setup. Do not make the user enter names first.
6. Preserve restart/recovery behavior:
   - If the app is closed while pairing is pending, reopen into the existing pairing recovery flow.
   - If pairing completed but setup was not saved yet, reopen at setup; do not ask the user to pair again.
   - If setup is complete and the relationship is active, reopen Home as today.
7. Preserve the existing Settings → pairing flow for an already set-up relationship. It may still use the partner's saved name.
8. Preserve the current “keep using it on this phone” option unless there is a clear existing product decision to remove local-only use. If selected, continue to setup without pretending the device is paired.

Be careful with the distinction between:
- a cloud identity that has successfully paired; and
- a local `Relationship` row containing the user's names/date.

They are separate pieces of state. A paired identity with no local relationship means “continue setup”, not “start pairing again”.

## Acceptance criteria

- [ ] Fresh install shows pairing choices before any name/date fields.
- [ ] Creator can show the five emojis or share a link; partner can enter the five emojis or open the link.
- [ ] Both devices reach setup only after pairing succeeds.
- [ ] Each device can enter partner name, own name, and optionally skip the together-since date.
- [ ] Saving setup opens Home.
- [ ] Relaunch during pending pairing resumes pairing.
- [ ] Relaunch after successful pairing but before setup resumes setup without a second pairing.
- [ ] Relaunch after setup opens Home.
- [ ] Existing Settings pairing still works.
- [ ] Local-only continuation remains available if currently supported.
- [ ] Add focused tests for the app's onboarding routing/state decisions and keep existing pairing/setup tests passing.

## Scope / non-goals

- No visual redesign or Figma pass.
- No changes to the five-emoji credential, CPace/cryptographic protocol, Worker API, database schema, or relationship-key handling.
- No avatar/tutorial screen.
- No new navigation or state-management dependency.
- Do not alter the existing post-pairing setup fields or their validation beyond what is needed to change the order.

## Validation

Run the full CI workflow, including Node tests, TypeScript checks, and the Android build. Do not claim real two-device validation unless both Android devices are actually exercised.
