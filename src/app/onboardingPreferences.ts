import { expoSecureValueStore } from '../cloud/expoSecureStore';

const LOCAL_ONLY_SETUP_KEY = 'rucola.onboarding.local-only-setup.v1';

export async function loadLocalOnlySetupStarted(): Promise<boolean> {
  return (await expoSecureValueStore.getItem(LOCAL_ONLY_SETUP_KEY)) === 'true';
}

export async function markLocalOnlySetupStarted(): Promise<void> {
  await expoSecureValueStore.setItem(LOCAL_ONLY_SETUP_KEY, 'true');
}

export async function clearLocalOnlySetupStarted(): Promise<void> {
  await expoSecureValueStore.deleteItem(LOCAL_ONLY_SETUP_KEY);
}
