import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { locationLabel, videoForExercise } from '../../../src/domain/strength';
import { useApp, useSnapshot } from '../../../src/state/store';
import { ExerciseVideo } from '../../../src/ui/ExerciseVideo';
import { useLang, useT } from '../../../src/ui/language';
import { Screen } from '../../../src/ui/shell';
import { colors } from '../../../src/ui/theme';
import { Button, Card, Field, T } from '../../../src/ui/ui';
import type { SessionFeeling } from '../../../src/domain/types';

type SetDraft = { reps: string; kg: string; seconds: string; done: boolean };

export default function StrengthSession() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const snapshot = useSnapshot();
  const { logSession } = useApp();
  const t = useT();
  const lang = useLang();
  const session = snapshot.sessions.find((item) => item.id === id);
  const lines = session?.exercises.filter((item) => item.strength) ?? [];
  const [index, setIndex] = useState(0);
  const [rest, setRest] = useState(0);
  const [rpe, setRpe] = useState(6);
  const [drafts, setDrafts] = useState<SetDraft[][]>(() =>
    lines.map((line) =>
      Array.from({ length: line.strength?.sets ?? 1 }, () => ({
        reps: '',
        kg: '',
        seconds: '',
        done: false,
      })),
    ),
  );
  useEffect(() => {
    if (rest <= 0) return;
    const timer = setTimeout(() => setRest((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [rest]);
  if (!session || session.clientId !== snapshot.settings.clientId) {
    return (
      <Screen narrow>
        <T>{t('No s’ha trobat la sessió.')}</T>
        <Button label={t('Torna a avui')} onPress={() => router.replace('/client')} />
      </Screen>
    );
  }
  const trainerId = session.trainerId;
  const line = lines[index];
  const exercise = line ? snapshot.exercises.find((item) => item.id === line.exerciseId) : undefined;
  const video = exercise ? videoForExercise(exercise, snapshot.exerciseOverrides ?? [], trainerId) : null;
  const timed = (exercise?.measure ?? 'reps') === 'time' || (line?.strength?.seconds ?? 0) > 0;
  const sets = drafts[index] ?? [];
  const typeName = session.sessionType || 'Força';
  const place = locationLabel(session.location, lang);
  const patchSet = (setIndex: number, patch: Partial<SetDraft>) => {
    setDrafts((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index ? row.map((set, i) => (i === setIndex ? { ...set, ...patch } : set)) : row,
      ),
    );
  };
  const finish = () => {
    logSession({
      sessionId: session.id,
      feeling: 'be' as SessionFeeling,
      rpe,
      notes: '',
      exercises: session.exercises.map((planned) => {
        const lineIndex = lines.findIndex((item) => item.id === planned.id);
        const logged = lineIndex >= 0 ? drafts[lineIndex] : undefined;
        if (!planned.strength || !logged) {
          return {
            plannedExerciseId: planned.id,
            sets: planned.strength ? logged?.map((set) => ({ weightKg: Number(set.kg) || 0, reps: Number(set.reps) || 0, seconds: Number(set.seconds) || null })) ?? null : null,
            durationSec: planned.cardio?.durationSec ?? null,
            distanceM: planned.cardio?.distanceM ?? null,
          };
        }
        return {
          plannedExerciseId: planned.id,
          sets: logged.map((set) => ({
            weightKg: Number(set.kg) || planned.strength?.weightKg || 0,
            reps: timed ? 0 : Number(set.reps) || planned.strength?.reps || 0,
            seconds: timed ? Number(set.seconds) || planned.strength?.seconds || 0 : null,
          })),
          durationSec: null,
          distanceM: null,
        };
      }),
    }).then((ok) => {
      if (ok) router.replace('/client');
    });
  };
  return (
    <Screen narrow>
      <Pressable onPress={() => (index === 0 ? router.replace('/client') : setIndex((value) => value - 1))}>
        <T>← {t('Avui')}</T>
      </Pressable>
      <T variant="title">{t(`${typeName} d'avui`)}</T>
      <T color={colors.muted}>{session.name} · {place}</T>
      {!line ? (
        <Card style={{ gap: 10 }}>
          <T>{t('No hi ha exercicis de força en aquesta sessió.')}</T>
          <T variant="label">{t('Esforç percebut')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((value) => (
              <Pressable key={value} onPress={() => setRpe(value)}>
                <T style={{ fontWeight: rpe === value ? '700' : '400' }}>{value}</T>
              </Pressable>
            ))}
          </View>
          <Button label={t('Marca la sessió com a feta')} onPress={finish} />
        </Card>
      ) : (
        <Card style={{ gap: 10 }}>
          <T variant="section">{exercise?.name ?? t('Exercici')}</T>
          <ExerciseVideo videoUrl={video}>{(cue) => cue}</ExerciseVideo>
          {exercise?.description ? <T color={colors.muted}>{exercise.description}</T> : null}
          <T variant="small" color={colors.muted}>{t('Planificat (només lectura)')}</T>
          <T>
            {timed
              ? `${line.strength?.sets} × ${line.strength?.seconds ?? 0} s`
              : `${line.strength?.sets} × ${line.strength?.reps}`}
            {' · '}
            {line.strength?.loadLabel || `${line.strength?.weightKg ?? 0} kg`}
            {' · '}
            {t('descans')} {line.strength?.restSec ?? 60} s
            {line.strength?.tempo ? ` · ${t('tempo')} ${line.strength.tempo}` : ''}
          </T>
          {rest > 0 ? (
            <View style={{ alignItems: 'center', gap: 8 }}>
              <T variant="title">{Math.floor(rest / 60)}:{String(rest % 60).padStart(2, '0')}</T>
              <Button label="+15 s" tone="secondary" onPress={() => setRest((value) => value + 15)} />
              <Button label={t('Salta')} tone="ghost" onPress={() => setRest(0)} />
            </View>
          ) : null}
          {sets.map((set, setIndex) => (
            <View key={`${line.id}-${setIndex}`} style={{ gap: 6 }}>
              <T variant="label">{t('Sèrie')} {setIndex + 1}</T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Field
                    label={timed ? t('Segons') : t('Reps')}
                    value={timed ? set.seconds : set.reps}
                    keyboard="numeric"
                    onChangeText={(value) => patchSet(setIndex, timed ? { seconds: value } : { reps: value })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Kg" value={set.kg} keyboard="decimal-pad" onChangeText={(value) => patchSet(setIndex, { kg: value })} />
                </View>
              </View>
            </View>
          ))}
          <Button
            label={`${t('Comença descans')} · ${line.strength?.restSec ?? 60} s`}
            tone="secondary"
            disabled={rest > 0}
            onPress={() => setRest(line.strength?.restSec ?? 60)}
          />
          <T variant="small" color={colors.muted}>{t('El descans no s’engega sol. El prems quan vulguis.')}</T>
          {index < lines.length - 1 ? (
            <Button label={t('Següent exercici')} onPress={() => { setIndex((value) => value + 1); setRest(0); }} />
          ) : (
            <Button label={t('Marca la sessió com a feta')} onPress={finish} />
          )}
        </Card>
      )}
    </Screen>
  );
}
