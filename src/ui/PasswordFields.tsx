import { useState } from 'react';
import { View } from 'react-native';
import { passwordError } from '../domain/password';
import { updatePassword } from '../sync/auth';
import { useT } from './language';
import { colors } from './theme';
import { Button, Field, T } from './ui';

export function PasswordFields({ onSaved }: { onSaved?: () => void }) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const problem = password.length > 0 || confirmation.length > 0 ? passwordError(password, confirmation) : 'La contrasenya ha de tenir almenys 6 caràcters';
  return (
    <View style={{ gap: 10 }}>
      <Field label={t('Nova contrasenya')} value={password} onChangeText={setPassword} placeholder="Mínim 6 caràcters" secure />
      <Field label={t('Repeteix la contrasenya')} value={confirmation} onChangeText={setConfirmation} secure />
      {problem && (password.length > 0 || confirmation.length > 0) ? <T color={colors.bad}>{t(problem)}</T> : null}
      {error ? <T color={colors.bad}>{t(error)}</T> : null}
      {done ? <T color={colors.good}>{t('Contrasenya canviada')}</T> : null}
      <Button
        label={t('Canvia la contrasenya')}
        disabled={problem != null || busy}
        onPress={() => {
          const invalid = passwordError(password, confirmation);
          if (invalid) {
            setError(invalid);
            return;
          }
          setBusy(true);
          setError(null);
          updatePassword(password)
            .then(() => {
              setDone(true);
              setPassword('');
              setConfirmation('');
              onSaved?.();
            })
            .catch((cause: unknown) => {
              setDone(false);
              setError(cause instanceof Error ? cause.message : 'No s\'ha pogut canviar la contrasenya');
            })
            .finally(() => setBusy(false));
        }}
      />
    </View>
  );
}
