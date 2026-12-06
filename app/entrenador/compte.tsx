import { useSnapshot } from '../../src/state/store';
import { PasswordFields } from '../../src/ui/PasswordFields';
import { PageIntro, Screen } from '../../src/ui/shell';
import { useT } from '../../src/ui/language';
import { colors } from '../../src/ui/theme';
import { Card, T } from '../../src/ui/ui';

export default function TrainerAccount() {
  const t = useT();
  const snapshot = useSnapshot();
  return (
    <Screen narrow>
      <PageIntro title={t('Canvia la contrasenya')} detail={t('Escriu-la dues vegades. Mínim 6 caràcters.')} />
      {snapshot.settings.mode === 'account' ? (
        <Card style={{ gap: 12 }}>
          <PasswordFields />
        </Card>
      ) : (
        <T color={colors.muted}>Això és de la demostració. La contrasenya es canvia amb un compte real.</T>
      )}
    </Screen>
  );
}
