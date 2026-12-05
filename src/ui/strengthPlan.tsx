import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { DEFAULT_SESSION_TYPES, EQUIPMENT, LOAD_TYPES, exerciseFits } from '../domain/strength';
import type { Exercise, StrengthTarget } from '../domain/types';
import { useApp, useSnapshot } from '../state/store';
import { useT } from './language';
import { colors } from './theme';
import { Button, Card, Field, Pill, Stepper, T } from './ui';

const KNOWN_TYPES = DEFAULT_SESSION_TYPES as readonly string[];

export function DayTags({
  sessionType,
  location,
  extraTypes,
  onType,
  onLocation,
  onAdd,
}: {
  sessionType?: string;
  location?: 'gym' | 'home';
  extraTypes: string[];
  onType: (name: string) => void;
  onLocation: (location: 'gym' | 'home') => void;
  onAdd?: (name: string) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState('');
  const names = [...KNOWN_TYPES, ...extraTypes.filter((name) => !KNOWN_TYPES.includes(name))];
  const current = sessionType || 'Força';
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {names.map((name) => (
          <Pressable key={name} onPress={() => onType(name)}>
            <Pill label={t(name)} tone={current === name ? 'accent' : 'neutral'} />
          </Pressable>
        ))}
        {!names.includes(current) ? <Pill label={current} tone="accent" /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={() => onLocation('gym')}>
          <Pill label={t('Gimnàs')} tone={location === 'home' ? 'neutral' : 'accent'} />
        </Pressable>
        <Pressable onPress={() => onLocation('home')}>
          <Pill label={t('Casa')} tone={location === 'home' ? 'accent' : 'neutral'} />
        </Pressable>
      </View>
      {onAdd ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Field label={t('Nou tipus de sessió')} value={draft} onChangeText={setDraft} placeholder="Hipertrofia" />
          </View>
          <Button
            label={t('Afegeix')}
            tone="secondary"
            disabled={!draft.trim()}
            onPress={() => {
              onAdd(draft.trim());
              setDraft('');
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function StrengthTargetEditor({
  value,
  timed,
  onChange,
}: {
  value: StrengthTarget;
  timed: boolean;
  onChange: (next: StrengthTarget) => void;
}) {
  const t = useT();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Stepper label={t('Sèries')} value={value.sets} min={1} max={12} onChange={(sets) => onChange({ ...value, sets })} />
        {timed ? (
          <Stepper label={t('Segons')} value={value.seconds ?? 30} min={5} max={600} step={5} suffix="s" onChange={(seconds) => onChange({ ...value, seconds, reps: 0 })} />
        ) : (
          <Stepper label={t('Reps')} value={value.reps} min={1} max={50} onChange={(reps) => onChange({ ...value, reps, seconds: null })} />
        )}
        <Stepper label="Kg" value={value.weightKg} step={2.5} max={400} suffix="kg" onChange={(weightKg) => onChange({ ...value, weightKg })} />
        <Stepper label={t('Descans')} value={value.restSec ?? 60} min={0} max={300} step={15} suffix="s" onChange={(restSec) => onChange({ ...value, restSec })} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {LOAD_TYPES.map((item) => (
          <Pressable key={item.id} onPress={() => onChange({ ...value, loadType: item.id, weightKg: item.id === 'bodyweight' ? 0 : value.weightKg })}>
            <Pill label={t(item.ca)} tone={value.loadType === item.id ? 'accent' : 'neutral'} />
          </Pressable>
        ))}
      </View>
      <Field label={t('Tempo')} value={value.tempo ?? ''} onChangeText={(tempo) => onChange({ ...value, tempo })} placeholder="3-1-1-0" />
    </View>
  );
}

export function ExerciseChoices({
  location,
  owned,
  onPick,
}: {
  location?: 'gym' | 'home';
  /** Null si encara no hi ha un client: la plantilla no filtra. */
  owned: string[] | null;
  onPick: (exercise: Exercise) => void;
}) {
  const snapshot = useSnapshot();
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const home = location === 'home' && owned != null;
  const choices = snapshot.exercises.filter((exercise) => showAll || !home || exerciseFits(exercise, 'home', owned ?? []));
  return (
    <View style={{ gap: 8 }}>
      {home ? (
        <Pressable onPress={() => setShowAll((value) => !value)}>
          <Pill label={showAll ? t('Només els que pot fer a casa') : t('Mostra també els que no pot fer')} tone="neutral" />
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {choices.map((exercise) => {
          const fits = exerciseFits(exercise, home ? 'home' : 'gym', owned ?? []);
          return (
            <Pressable key={exercise.id} onPress={() => onPick(exercise)}>
              <Pill
                label={fits ? exercise.name : `${exercise.name} · ${t('no el pot fer')}`}
                tone={fits ? (exercise.type === 'cardio' ? 'cardio' : 'neutral') : 'warn'}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function HomeEquipment({ clientId }: { clientId: string }) {
  const snapshot = useSnapshot();
  const { saveClientEquipment } = useApp();
  const t = useT();
  const owned = (snapshot.clientEquipment ?? []).find((item) => item.clientId === clientId)?.items ?? ['bodyweight'];
  const toggle = (id: string) => {
    const next = owned.includes(id) ? owned.filter((item) => item !== id) : [...owned, id];
    saveClientEquipment(clientId, next);
  };
  return (
    <Card style={{ gap: 8 }}>
      <T variant="section">{t('Material de casa')}</T>
      <T variant="small" color={colors.muted}>{t('Només filtra les sessions marcades com a Casa.')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {EQUIPMENT.map((item) => (
          <Pressable key={item.id} onPress={() => toggle(item.id)}>
            <Pill label={t(item.ca)} tone={owned.includes(item.id) ? 'accent' : 'neutral'} />
          </Pressable>
        ))}
      </View>
    </Card>
  );
}
