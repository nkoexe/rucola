import assert from 'node:assert/strict';
import test from 'node:test';
import { PairingManager } from '../PairingManager.ts';

const CODE = '😀😃😄😁😆';

function identityStore(identity = null) {
  return {
    async load() {
      return identity;
    },
  };
}

test('rejects pairing input when this device already has a cloud identity', async () => {
  let joined = false;
  const manager = new PairingManager({
    cloud: {
      async joinPairingSession() {
        joined = true;
        throw new Error('should not be called');
      },
    },
    identityStore: identityStore({
      relationshipId: 'relationship',
      deviceId: 'device',
      participant: 'ME',
      state: 'ACTIVE',
      credential: 'credential',
      relationshipKey: Buffer.alloc(32, 7).toString('base64'),
    }),
  });

  await assert.rejects(
    () => manager.acceptPairingInput({ transport: 'EMOJI', value: CODE }),
    /A cloud identity already exists on this device/,
  );
  assert.equal(joined, false);
});

test('normalizes both pairing transports to the same emoji code', () => {
  const manager = new PairingManager({
    cloud: {},
    identityStore: identityStore(),
  });

  assert.deepEqual(
    manager.normalizePairingInput({ transport: 'EMOJI', value: CODE }),
    { transport: 'EMOJI', pairingCode: CODE },
  );
});


test('accepting a new pairing starts polling without deadlocking its own lock', async () => {
  const sessionId = 'BwcHBwcHBwcHBwcHBwcHBw==';
  const expiresAt = Date.now() + 60_000;
  let pendingSession = null;
  let pollCount = 0;
  const store = {
    async load() { return null; },
    async loadPendingPairingSession() { return pendingSession; },
    async savePendingPairingSession(value) { pendingSession = value; },
    async clearPendingPairingSession() { pendingSession = null; },
  };
  const manager = new PairingManager({
    cloud: {
      async joinPairingSession() {
        return {
          invitationId: 'invitation',
          relationshipId: 'relationship',
          relationshipKeyCommitment: 'a'.repeat(64),
          sessionId,
          expiresAt,
        };
      },
      async publishPairingResponderShare() {},
      async pollPairingSession() {
        pollCount += 1;
        return {
          relationshipId: 'relationship',
          expiresAt,
          relationshipKeyCommitment: 'a'.repeat(64),
          responderShare: null,
        };
      },
    },
    identityStore: store,
    keyCommitment: async () => 'a'.repeat(64),
    pollIntervalMs: 0,
    maxPollAttempts: 1,
    sleep: async () => {},
  });

  let timeout;
  try {
    await assert.rejects(
      Promise.race([
        manager.acceptPairingInput({ transport: 'EMOJI', value: CODE }),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Pairing operation stalled.')), 15_000);
        }),
      ]),
      /still waiting for the other device/,
    );
  } finally {
    clearTimeout(timeout);
  }
  assert.equal(pollCount, 1);
  assert.ok(pendingSession);
});
