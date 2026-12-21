import { StatusBar } from 'expo-status-bar';
import { AppState, Linking, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';
import { getRepository } from '../data/repository';
import { recoverPendingPickerResult } from '../data/pendingPicker';
import type { Relationship } from '../domain/models';
import { GetRelationship } from '../domain/useCases';
import { CalendarScreen } from '../screens/Calendar/CalendarScreen';
import { HistoryScreen } from '../screens/History/HistoryScreen';
import { HomeScreen } from '../screens/Home/HomeScreen';
import { PairingScreen } from '../screens/Pairing/PairingScreen';
import { SettingsScreen } from '../screens/Settings/SettingsScreen';
import { SetupScreen } from '../screens/Setup/SetupScreen';
import { cloudRuntime } from '../cloud/CloudRuntime';
import { createPairingShareUrl, parsePairingDeepLink, type PairingInput } from '../cloud/pairingTransport';
import { checkCloudRuntime } from '../cloud/runtime';
import { selectAppFlow } from './onboarding';
import { clearLocalOnlySetupStarted, loadLocalOnlySetupStarted, markLocalOnlySetupStarted } from './onboardingPreferences';

type AppScreen = 'home' | 'history' | 'calendar' | 'settings' | 'pairing';
type RepositoryPromise = ReturnType<typeof getRepository>;

export default function App() {
  const [repositoryPromise, setRepositoryPromise] = useState<RepositoryPromise>(() => getRepository());
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const [cloudIdentityState, setCloudIdentityState] = useState<'PAIRING' | 'ACTIVE' | null>(null);
  const [localSetupStarted, setLocalSetupStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingPairingInput, setPendingPairingInput] = useState<PairingInput | null>(null);

  useEffect(() => {
    let mounted = true;

    const capture = (url: string | null) => {
      if (!url || !mounted) return;
      try {
        const pairingCode = parsePairingDeepLink(url);
        setPendingPairingInput({
          transport: 'SHARE_LINK',
          value: createPairingShareUrl(pairingCode),
        });
      } catch {
        // Ignore unrelated or malformed links. They do not belong to the pairing flow.
      }
    };

    void Linking.getInitialURL().then(capture).catch(() => {});
    const subscription = Linking.addEventListener('url', ({ url }) => capture(url));

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    void checkCloudRuntime().then((status) => {
      if (!status.reachable) console.warn(`[rucola] production cloud is unreachable: ${status.baseUrl}`);
    });

    let mounted = true;
    setReady(false);
    setError(null);

    void repositoryPromise
      .then(async (repository) => {
        const currentRelationship = await new GetRelationship(repository).execute();
        if (currentRelationship) await recoverPendingPickerResult(repository);

        const localIdentity = await cloudRuntime.loadIdentity();
        let identity = localIdentity;
        if (localIdentity) {
          try {
            identity = await cloudRuntime.refreshRelationshipState();
          } catch (cause) {
            console.warn('[rucola] startup cloud refresh failed:', cause instanceof Error ? cause.message : 'unknown error');
          }
        }

        let savedLocalSetupStarted = false;
        try {
          savedLocalSetupStarted = await loadLocalOnlySetupStarted();
        } catch (cause) {
          console.warn('[rucola] could not restore local-only setup state:', cause instanceof Error ? cause.message : 'unknown error');
        }

        if (currentRelationship || identity?.state === 'ACTIVE') {
          if (savedLocalSetupStarted) {
            void clearLocalOnlySetupStarted().catch(() => {});
          }
          savedLocalSetupStarted = false;
        }

        if (identity?.state === 'ACTIVE' && currentRelationship) {
          void cloudRuntime.sync(repository).catch((cause) => {
            console.warn('[rucola] startup sync failed:', cause instanceof Error ? cause.message : 'unknown error');
          });
        }

        return {
          relationship: currentRelationship,
          identityState: identity?.state ?? null,
          localSetupStarted: savedLocalSetupStarted,
        };
      })
      .then((value) => {
        if (!mounted) return;
        setRelationship(value.relationship);
        setCloudIdentityState(value.identityState);
        setLocalSetupStarted(value.localSetupStarted);
        setReady(true);
      })
      .catch((cause) => {
        if (!mounted) return;
        setError(cause instanceof Error ? cause.message : 'Could not initialize Rucola.');
        setReady(true);
      });

    return () => { mounted = false; };
  }, [repositoryPromise]);

  useEffect(() => {
    if (!relationship || cloudIdentityState !== 'ACTIVE') return;

    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void repositoryPromise
        .then((repository) => cloudRuntime.refreshAndSync(repository))
        .then(() => cloudRuntime.loadIdentity())
        .then((identity) => setCloudIdentityState(identity?.state ?? null))
        .catch((cause) => {
          console.warn('[rucola] foreground sync failed:', cause instanceof Error ? cause.message : 'unknown error');
        });
    });

    return () => subscription.remove();
  }, [relationship, cloudIdentityState, repositoryPromise]);

  const retry = () => {
    setRelationship(null);
    setCloudIdentityState(null);
    setLocalSetupStarted(false);
    setRepositoryPromise(getRepository());
  };

  const completePairing = () => {
    setPendingPairingInput(null);
    setCloudIdentityState('ACTIVE');
    void clearLocalOnlySetupStarted().catch(() => {});
  };

  const continueLocally = async () => {
    await cloudRuntime.cancelPendingPairing();
    await markLocalOnlySetupStarted();
    setPendingPairingInput(null);
    setCloudIdentityState(null);
    setLocalSetupStarted(true);
  };

  const completeSetup = (value: Relationship) => {
    setPendingPairingInput(null);
    setRelationship(value);
    setLocalSetupStarted(false);
    void clearLocalOnlySetupStarted().catch(() => {});
    if (cloudIdentityState === 'ACTIVE') {
      void repositoryPromise
        .then((repository) => cloudRuntime.sync(repository))
        .catch((cause) => {
          console.warn('[rucola] post-setup sync failed:', cause instanceof Error ? cause.message : 'unknown error');
        });
    }
  };

  const resetToSetup = () => {
    setRelationship(null);
    setCloudIdentityState(null);
    setLocalSetupStarted(false);
    void clearLocalOnlySetupStarted().catch(() => {});
  };

  if (!ready) return <LoadingScreen />;
  if (error && !relationship) return <ErrorScreen message={error} onRetry={retry} />;

  const flow = selectAppFlow({
    hasRelationship: Boolean(relationship),
    identityState: cloudIdentityState,
    localSetupStarted,
    hasPendingPairingInput: Boolean(pendingPairingInput),
  });

  if (flow === 'pairing') {
    return (
      <PairingScreen
        relationship={relationship ?? undefined}
        onComplete={completePairing}
        onContinueLocally={continueLocally}
        initialPairingInput={pendingPairingInput}
        onPairingInputHandled={() => setPendingPairingInput(null)}
      />
    );
  }

  if (!relationship) {
    return <SetupScreen repositoryPromise={repositoryPromise} onComplete={completeSetup} />;
  }

  return (
    <MainApp
      relationship={relationship}
      repositoryPromise={repositoryPromise}
      onRelationshipDeleted={resetToSetup}
      onPairingCompleted={completePairing}
    />
  );
}

function MainApp({ relationship, repositoryPromise, onRelationshipDeleted, onPairingCompleted }: {
  relationship: Relationship;
  repositoryPromise: RepositoryPromise;
  onRelationshipDeleted: () => void;
  onPairingCompleted: () => void;
}) {
  const [screen, setScreen] = useState<AppScreen>('home');
  const [revision, setRevision] = useState(0);

  const refresh = () => {
    setRevision((value) => value + 1);
    void repositoryPromise
      .then((repository) => cloudRuntime.sync(repository))
      .catch((cause) => {
        console.warn('[rucola] after-send sync failed:', cause instanceof Error ? cause.message : 'unknown error');
      });
  };

  return (
    <SafeAreaView style={styles.safe}>
      {screen === 'home' && <HomeScreen relationship={relationship} repositoryPromise={repositoryPromise} onOpenHistory={() => setScreen('history')} onOpenCalendar={() => setScreen('calendar')} onOpenSettings={() => setScreen('settings')} onChanged={refresh} revision={revision} />}
      {screen === 'history' && <HistoryScreen relationship={relationship} repositoryPromise={repositoryPromise} onBack={() => setScreen('home')} revision={revision} />}
      {screen === 'calendar' && <CalendarScreen relationship={relationship} repositoryPromise={repositoryPromise} onBack={() => setScreen('home')} />}
      {screen === 'settings' && <SettingsScreen relationship={relationship} repositoryPromise={repositoryPromise} onBack={() => setScreen('home')} onRelationshipDeleted={onRelationshipDeleted} onOpenPairing={() => setScreen('pairing')} />}
      {screen === 'pairing' && (
        <PairingScreen
          relationship={relationship}
          onComplete={() => {
            onPairingCompleted();
            setScreen('home');
            void repositoryPromise.then((repository) => cloudRuntime.sync(repository)).catch(() => {});
          }}
          onBack={() => setScreen('settings')}
        />
      )}
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}

function LoadingScreen() {
  return <SafeAreaView style={styles.safe}><View style={styles.loading}><Text style={styles.logo}>rucola</Text><Text>getting things ready...</Text></View><StatusBar style="dark" /></SafeAreaView>;
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.loading}>
        <Text style={styles.logo}>rucola</Text>
        <Text style={styles.error}>Could not start the app.</Text>
        <Text>{message}</Text>
        <Pressable onPress={onRetry} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable>
      </View>
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  logo: { fontSize: 42, fontWeight: '800', marginBottom: 24 },
  error: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  retry: { marginTop: 20, backgroundColor: '#1D2A1B', borderRadius: 14, paddingHorizontal: 20, paddingVertical: 11 },
  retryText: { color: '#F3F6E9', fontWeight: '700' },
});
