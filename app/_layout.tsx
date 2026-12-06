import { Stack, router, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { RECOVERY_HREF_KEY, readRecoveryLink } from '../src/domain/password';
import { AppProvider } from '../src/state/store';
import { colors } from '../src/ui/theme';

function RecoveryRedirect() {
  const pathname = usePathname();
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (pathname.includes('/nova-contrasenya')) return;
    const current = window.location.href;
    const stashed = window.sessionStorage.getItem(RECOVERY_HREF_KEY);
    const link = readRecoveryLink(stashed || current);
    if (link.kind === 'none') return;
    if (!stashed) window.sessionStorage.setItem(RECOVERY_HREF_KEY, current);
    router.replace('/nova-contrasenya');
  }, [pathname]);
  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <RecoveryRedirect />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }} />
      </AppProvider>
    </SafeAreaProvider>
  );
}
