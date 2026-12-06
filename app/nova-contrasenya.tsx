import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { RECOVERY_HREF_KEY, homeForRole, readRecoveryLink, recoveryRedirectUrl, takeRecoveryHref } from '../src/domain/password';
import { establishRecovery } from '../src/sync/auth';
import { useApp } from '../src/state/store';
import { PasswordFields } from '../src/ui/PasswordFields';
import { DoorFrame } from '../src/ui/AccountDoor';
import { useT } from '../src/ui/language';
import { colors } from '../src/ui/theme';
import { Button, Card, Notice, T } from '../src/ui/ui';

type Phase = 'wait' | 'form' | 'missing' | 'expired';

export default function NewPasswordScreen() {
  const t = useT();
  const { continueSignedIn, notice } = useApp();
  const [phase, setPhase] = useState<Phase>('wait');
  const [detail, setDetail] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const href = takeRecoveryHref(window.sessionStorage, window.location.href);
    const link = readRecoveryLink(href);
    if (link.kind === 'none') {
      setPhase('missing');
      return;
    }
    const clean = recoveryRedirectUrl(window.location.origin, window.location.pathname);
    window.history.replaceState(null, '', clean);
    window.sessionStorage.removeItem(RECOVERY_HREF_KEY);
    establishRecovery(link)
      .then(() => setPhase('form'))
      .catch((cause: unknown) => {
        setDetail(cause instanceof Error ? cause.message : null);
        setPhase('expired');
      });
  }, []);
  return (
    <DoorFrame>
      <Card style={{ gap: 12 }}>
        <Notice message={notice} />
        <T variant="section">{t('Nova contrasenya')}</T>
        {phase === 'wait' ? <T color={colors.muted}>{t('S’està obrint…')}</T> : null}
        {phase === 'missing' ? <T color={colors.muted}>{t("Obre l'enllaç del correu per triar-ne una de nova.")}</T> : null}
        {phase === 'expired' ? <T color={colors.bad}>{t(detail || "Aquest enllaç ha caducat. Demana'n un altre.")}</T> : null}
        {phase === 'form' ? (
          <PasswordFields
            onSaved={() => {
              continueSignedIn().then((role) => {
                if (role) router.replace(homeForRole(role));
              });
            }}
          />
        ) : null}
        {phase !== 'form' && phase !== 'wait' ? (
          <Button label={t("Torna a l'entrada")} tone="ghost" onPress={() => router.replace('/')} />
        ) : null}
      </Card>
    </DoorFrame>
  );
}
