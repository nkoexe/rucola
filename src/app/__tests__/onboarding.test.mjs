import assert from 'node:assert/strict';
import test from 'node:test';
import { selectAppFlow } from '../onboarding.ts';

const defaults = {
  hasRelationship: false,
  identityState: null,
  localSetupStarted: false,
  hasPendingPairingInput: false,
};

const cases = [
  ['fresh install starts with pairing', {}, 'pairing'],
  ['pending creator invitation resumes pairing', { identityState: 'PAIRING' }, 'pairing'],
  ['incoming share link is handled before setup', { hasPendingPairingInput: true }, 'pairing'],
  ['paired identity without a local relationship continues to setup', { identityState: 'ACTIVE' }, 'setup'],
  ['relaunch after pairing but before setup resumes setup', { identityState: 'ACTIVE' }, 'setup'],
  ['explicit local-only choice continues to setup', { localSetupStarted: true }, 'setup'],
  ['saved local-only relationship opens Home after restart', { hasRelationship: true }, 'home'],
  ['paired relationship opens Home', { hasRelationship: true, identityState: 'ACTIVE' }, 'home'],
  ['existing relationship with pending pairing resumes pairing', { hasRelationship: true, identityState: 'PAIRING' }, 'pairing'],
  ['incoming link can start pairing for a local-only relationship', { hasRelationship: true, hasPendingPairingInput: true }, 'pairing'],
  ['an active relationship ignores a second incoming pairing link', { hasRelationship: true, identityState: 'ACTIVE', hasPendingPairingInput: true }, 'home'],
];

for (const [name, overrides, expected] of cases) {
  test(name, () => {
    assert.equal(selectAppFlow({ ...defaults, ...overrides }), expected);
  });
}
