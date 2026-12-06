import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { EQUIPMENT } from '../../src/domain/strength';
import { storageObjectPath, storageVideoUrl } from '../../src/domain/video';
import type { Exercise, ExerciseType } from '../../src/domain/types';
import { uploadExerciseVideo } from '../../src/sync/videoStorage';
import { videoForExercise } from '../../src/domain/strength';
import { useApp, useSnapshot } from '../../src/state/store';
import { useT } from '../../src/ui/language';
import { PageIntro, Screen } from '../../src/ui/shell';
import { colors } from '../../src/ui/theme';
import { Button, Card, ExerciseGlyph, Field, Pill, T } from '../../src/ui/ui';

const empty = { name: '', type: 'strength' as ExerciseType, category: '', description: '', imageUrl: '', videoUrl: '', measure: 'reps' as 'reps' | 'time', equipment: ['bodyweight'] as string[], shared: false };

export default function ExercisesScreen() {
  const snapshot = useSnapshot();
  const { saveExercise, deleteExercise, accounts, saveExerciseOverride } = useApp();
  const t = useT();
  const [library, setLibrary] = useState<'all' | 'ritme' | 'mine'>('all');
  const [draft, setDraft] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);

  const start = (exercise?: Exercise) => {
    if (!exercise) {
      setEditing('nou');
      setDraft(empty);
      return;
    }
    const trainerId = snapshot.settings.userId ?? snapshot.settings.trainerId ?? '';
    setEditing(exercise.id);
    setDraft({
      name: exercise.name,
      type: exercise.type,
      category: exercise.category,
      description: exercise.description,
      imageUrl: exercise.imageUrl ?? '',
      videoUrl: videoForExercise(exercise, snapshot.exerciseOverrides ?? [], trainerId) ?? '',
      measure: exercise.measure ?? 'reps',
      equipment: exercise.equipment ?? [],
      shared: exercise.shared === true,
    });
  };

  const upload = async () => {
    if (editing === 'nou' || !editing || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const trainerId = snapshot.settings.userId ?? snapshot.settings.trainerId;
    if (!trainerId) return;
    const file = await new Promise<File | null>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'video/mp4,video/webm,video/quicktime';
      input.onchange = () => resolve(input.files?.[0] ?? null);
      input.click();
    });
    if (!file) return;
    if (file.size > 40 * 1024 * 1024) {
      setVideoError('El vídeo és massa gran. Fes-lo més curt de 40 MB.');
      return;
    }
    const path = storageObjectPath(trainerId, editing, file.name);
    setVideoError(null);
    try {
      await uploadExerciseVideo(path, file, file.type || 'video/mp4');
      setDraft((current) => ({ ...current, videoUrl: storageVideoUrl(path) }));
    } catch (cause) {
      setVideoError(cause instanceof Error ? cause.message : 'No s’ha pogut pujar el vídeo');
    }
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <PageIntro eyebrow="Biblioteca" title="Exercicis" detail="Força amb sèries, reps i pes. Cardio amb temps, distància i ritme." />
        <Button label="Nou exercici" onPress={() => start()} />
      </View>
      {editing ? (
        <Card style={{ gap: 12 }}>
          <Field label="Nom" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
          <T variant="label">Tipus</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => setDraft({ ...draft, type: 'strength' })}>
              <Pill label="Força" tone={draft.type === 'strength' ? 'accent' : 'neutral'} />
            </Pressable>
            <Pressable onPress={() => setDraft({ ...draft, type: 'cardio' })}>
              <Pill label="Cardio" tone={draft.type === 'cardio' ? 'cardio' : 'neutral'} />
            </Pressable>
          </View>
          <Field label="Categoria" value={draft.category} onChangeText={(category) => setDraft({ ...draft, category })} placeholder="Cames, empenta, resistència…" />
          <Field label="Com es fa" value={draft.description} onChangeText={(description) => setDraft({ ...draft, description })} multiline />
          <Field label="Imatge (URL, opcional)" value={draft.imageUrl} onChangeText={(imageUrl) => setDraft({ ...draft, imageUrl })} placeholder="https://" />
          {draft.shared && snapshot.settings.role !== 'admin' ? (
            <T color={colors.muted}>{t('El vídeo de Ritme no es canvia. Aquest enllaç només el veuen els teus clients.')}</T>
          ) : null}
          <T variant="label">{t('Mesura')}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => setDraft({ ...draft, measure: 'reps' })}><Pill label={t('Reps')} tone={draft.measure === 'reps' ? 'accent' : 'neutral'} /></Pressable>
            <Pressable onPress={() => setDraft({ ...draft, measure: 'time' })}><Pill label={t('Temps')} tone={draft.measure === 'time' ? 'accent' : 'neutral'} /></Pressable>
          </View>
          <T variant="label">{t('Material')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {EQUIPMENT.map((item) => (
              <Pressable key={item.id} onPress={() => setDraft({ ...draft, equipment: draft.equipment.includes(item.id) ? draft.equipment.filter((id) => id !== item.id) : [...draft.equipment, item.id] })}>
                <Pill label={t(item.ca)} tone={draft.equipment.includes(item.id) ? 'accent' : 'neutral'} />
              </Pressable>
            ))}
          </View>
          {snapshot.settings.role === 'admin' ? (
            <Pressable onPress={() => setDraft({ ...draft, shared: !draft.shared })}>
              <Pill label={draft.shared ? t('Biblioteca Ritme') : t('Només meu')} tone={draft.shared ? 'accent' : 'neutral'} />
            </Pressable>
          ) : null}
          <Field label="Vídeo (enllaç de YouTube, Vimeo o mp4)" value={draft.videoUrl.startsWith('storage:') ? '' : draft.videoUrl} onChangeText={(videoUrl) => setDraft({ ...draft, videoUrl })} placeholder="https://" />
          {draft.videoUrl.startsWith('storage:') ? <T variant="small">Hi ha un vídeo pujat. Desa l’exercici perquè el client el vegi, o enganxa un altre enllaç per substituir-lo.</T> : null}
          {draft.videoUrl ? <Button label="Treu el vídeo" tone="ghost" onPress={() => setDraft({ ...draft, videoUrl: '' })} /> : null}
          {accounts && Platform.OS === 'web' ? (
            <Button label="Puja un vídeo curt" tone="secondary" disabled={!editing || editing === 'nou'} onPress={() => { upload().catch(() => undefined); }} />
          ) : null}
          {videoError ? <T color={colors.bad}>{videoError}</T> : null}
          {accounts && editing === 'nou' ? <T variant="small">Desa l'exercici primer. Després podràs pujar el fitxer.</T> : null}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button
              label={draft.shared && snapshot.settings.role !== 'admin' ? t('Desa com a vídeo meu') : "Desa l'exercici"}
              disabled={!draft.name.trim()}
              onPress={() => {
                if (draft.shared && snapshot.settings.role !== 'admin' && editing && editing !== 'nou') {
                  saveExerciseOverride(editing, draft.videoUrl || null).then(() => setEditing(null));
                  return;
                }
                saveExercise({
                  id: editing === 'nou' ? undefined : editing,
                  name: draft.name,
                  type: draft.type,
                  category: draft.category,
                  description: draft.description,
                  imageUrl: draft.imageUrl || null,
                  videoUrl: draft.shared && snapshot.settings.role !== 'admin' ? null : draft.videoUrl || null,
                  equipment: draft.equipment,
                  measure: draft.measure,
                  shared: draft.shared,
                }).then(() => setEditing(null));
              }}
            />
            <Button label="Cancel·la" tone="ghost" onPress={() => setEditing(null)} />
          </View>
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={() => setLibrary('all')}><Pill label={t('Tots')} tone={library === 'all' ? 'accent' : 'neutral'} /></Pressable>
        <Pressable onPress={() => setLibrary('ritme')}><Pill label={t('Ritme')} tone={library === 'ritme' ? 'accent' : 'neutral'} /></Pressable>
        <Pressable onPress={() => setLibrary('mine')}><Pill label={t('Meus')} tone={library === 'mine' ? 'accent' : 'neutral'} /></Pressable>
      </View>
      <View style={{ gap: 10 }}>
        {snapshot.exercises.filter((exercise) => {
          if (library === 'ritme') return exercise.shared === true;
          if (library === 'mine') return exercise.shared !== true;
          return true;
        }).map((exercise) => (
          <Card key={exercise.id}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <ExerciseGlyph type={exercise.type} />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <T style={{ fontWeight: '600' }}>{exercise.name}</T>
                  <Pill label={exercise.type === 'strength' ? 'Força' : 'Cardio'} tone={exercise.type === 'strength' ? 'accent' : 'cardio'} />
                </View>
                <T variant="small">{exercise.category}{exercise.videoUrl ? ' · amb vídeo' : ''}</T>
                <T color={colors.muted}>{exercise.description}</T>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                  <Button label="Edita" tone="secondary" onPress={() => start(exercise)} />
                  {exercise.shared && snapshot.settings.role !== 'admin' ? <Pill label={t('Ritme')} tone="accent" /> : <Button label="Esborra" tone="ghost" onPress={() => deleteExercise(exercise.id)} />}
                </View>
              </View>
            </View>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
