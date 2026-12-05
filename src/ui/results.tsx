import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { formatShortDate } from '../domain/dates';
import type { ClientReport } from '../domain/report';
import { progressPoints } from '../domain/strength';
import type { Exercise, PlannedSession, SessionLog } from '../domain/types';
import { useT } from './language';
import { colors } from './theme';
import { BarChart, ChartCard, LineChart } from './charts';
import { Card, Pill, T } from './ui';

export function ResultsPanel({ report, exercises, logs = [], sessions = [] }: { report: ClientReport; exercises: Exercise[]; logs?: SessionLog[]; sessions?: PlannedSession[] }) {
  const strength = exercises.filter((exercise) => exercise.type === 'strength');
  const withData = strength.filter((exercise) => (report.weights[exercise.id]?.length ?? 0) > 0);
  const initial = withData[0]?.id ?? strength[0]?.id ?? '';
  const [exerciseId, setExerciseId] = useState(initial);
  const [mode, setMode] = useState<'max' | 'volume'>('max');
  const selected = exerciseId || initial;
  const series = report.weights[selected] ?? [];
  const dates = new Map(sessions.map((session) => [session.id, session.date]));
  const computed = progressPoints(logs, dates, selected, mode);
  const points = computed.length > 0 ? computed : mode === 'max' ? series.map((point) => ({ date: point.date, value: point.weightKg })) : [];
  const name = exercises.find((exercise) => exercise.id === selected)?.name ?? 'Exercici';
  const t = useT();
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(withData.length > 0 ? withData : strength).map((exercise) => (
          <Pressable key={exercise.id} accessibilityRole="button" onPress={() => setExerciseId(exercise.id)}>
            <Pill label={exercise.name} tone={exercise.id === selected ? 'accent' : 'neutral'} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={() => setMode('max')}><Pill label={t('Màxim')} tone={mode === 'max' ? 'accent' : 'neutral'} /></Pressable>
        <Pressable onPress={() => setMode('volume')}><Pill label={t('Volum')} tone={mode === 'volume' ? 'accent' : 'neutral'} /></Pressable>
      </View>
      <ChartCard title={mode === 'max' ? `${t('Màxim')} · ${name}` : `${t('Volum')} · ${name}`} detail={mode === 'max' ? t('El millor pes, repeticions o temps de cada sessió.') : t('Sèries × reps × kg. En pes corporal, el total de repeticions o segons.')}>
        <LineChart
          color={colors.accent}
          empty={t('Encara no hi ha sèries de força registrades.')}
          points={points.map((point) => ({ label: formatShortDate(point.date), value: point.value }))}
        />
      </ChartCard>
      <ChartCard title="Sessions fetes" detail="Percentatge de cada setmana, sobre les sessions ja vençudes.">
        <BarChart
          empty="Sense sessions en aquest període."
          points={report.weekly.map((week) => ({ label: formatShortDate(week.weekStart), value: week.percent }))}
        />
      </ChartCard>
      <ChartCard title="Esforç percebut" detail={report.rpeAvg != null ? `Mitjana ${String(report.rpeAvg).replace('.', ',')} de 10.` : 'De l’1 al 10, al final de cada sessió.'}>
        <LineChart
          color={colors.cardio}
          empty="Encara no hi ha esforç registrat."
          points={report.rpe.map((point) => ({ label: formatShortDate(point.date), value: point.rpe }))}
        />
      </ChartCard>
      <Card>
        <T>{report.reading}</T>
      </Card>
    </View>
  );
}
