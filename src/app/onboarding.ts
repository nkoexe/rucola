export type CloudIdentityState = 'PAIRING' | 'ACTIVE' | null;
export type AppFlow = 'pairing' | 'setup' | 'home';

export function selectAppFlow(input: {
  hasRelationship: boolean;
  identityState: CloudIdentityState;
  localSetupStarted: boolean;
  hasPendingPairingInput: boolean;
}): AppFlow {
  if (input.hasRelationship) {
    if (
      input.identityState === 'PAIRING' ||
      (input.hasPendingPairingInput && input.identityState !== 'ACTIVE')
    ) {
      return 'pairing';
    }
    return 'home';
  }

  if (input.identityState === 'ACTIVE' || input.localSetupStarted) {
    return 'setup';
  }

  return 'pairing';
}
