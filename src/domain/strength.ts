import type { Exercise, ExerciseOverride, SessionLog, SetLog } from './types';

export const DEFAULT_SESSION_TYPES = ['Peses', 'Força', 'Cardio', 'Mobilitat'] as const;

export const EQUIPMENT = [
  { id: 'bodyweight', ca: 'Pes corporal', es: 'Peso corporal', en: 'Bodyweight' },
  { id: 'mat', ca: 'Esterilla', es: 'Esterilla', en: 'Mat' },
  { id: 'dumbbell', ca: 'Manuelles', es: 'Mancuernas', en: 'Dumbbells' },
  { id: 'band', ca: 'Gomes elàstiques', es: 'Gomas elásticas', en: 'Bands' },
  { id: 'kettlebell', ca: 'Kettlebell', es: 'Kettlebell', en: 'Kettlebell' },
  { id: 'chair', ca: 'Cadira o graó', es: 'Silla o step', en: 'Chair or step' },
  { id: 'pullup', ca: 'Barra de dominades', es: 'Barra de dominadas', en: 'Pull-up bar' },
  { id: 'bench', ca: 'Banc', es: 'Banco', en: 'Bench' },
  { id: 'barbell', ca: 'Barra', es: 'Barra', en: 'Barbell' },
  { id: 'machine', ca: 'Màquina', es: 'Máquina', en: 'Machine' },
] as const;

export const LOAD_TYPES = [
  { id: 'bodyweight', ca: 'Pes corporal', es: 'Peso corporal', en: 'Bodyweight' },
  { id: 'dumbbell', ca: 'Manuelles', es: 'Mancuernas', en: 'Dumbbells' },
  { id: 'band', ca: 'Gomes', es: 'Gomas', en: 'Bands' },
  { id: 'kettlebell', ca: 'Kettlebell', es: 'Kettlebell', en: 'Kettlebell' },
  { id: 'barbell', ca: 'Barra', es: 'Barra', en: 'Barbell' },
  { id: 'machine', ca: 'Màquina', es: 'Máquina', en: 'Machine' },
] as const;

export function locationLabel(location: 'gym' | 'home' | undefined, lang: 'ca' | 'es' | 'en' = 'ca'): string {
  if (location === 'home') return lang === 'en' ? 'Home' : lang === 'es' ? 'Casa' : 'Casa';
  return lang === 'en' ? 'Gym' : lang === 'es' ? 'Gimnasio' : 'Gimnàs';
}

export function missingEquipment(exercise: Pick<Exercise, 'equipment'>, owned: string[]): string[] {
  return (exercise.equipment ?? []).filter((item) => item !== 'bodyweight' && !owned.includes(item));
}

/** A casa només s'ofereixen els exercicis compatibles. Al gimnàs, tot. */
export function exerciseFits(exercise: Pick<Exercise, 'equipment'>, location: 'gym' | 'home' | undefined, owned: string[]): boolean {
  if (location !== 'home') return true;
  return missingEquipment(exercise, owned).length === 0;
}

export function videoForExercise(exercise: Exercise, overrides: ExerciseOverride[], trainerId: string): string | null {
  const own = overrides.find((item) => item.exerciseId === exercise.id && item.trainerId === trainerId && item.videoUrl);
  return own?.videoUrl ?? exercise.videoUrl;
}

export function libraryOf(exercise: Pick<Exercise, 'shared'>): 'ritme' | 'mine' {
  return exercise.shared ? 'ritme' : 'mine';
}

/** Valors inicials d'una línia de força, segons si l'exercici es mesura en reps o en temps. */
export function plannedStrength(exercise: Pick<Exercise, 'type' | 'measure' | 'equipment'>): import('./types').StrengthTarget | null {
  if (exercise.type !== 'strength') return null;
  const timed = exercise.measure === 'time';
  const load = (exercise.equipment ?? []).find((id) => !['bodyweight', 'mat', 'bench', 'chair'].includes(id));
  return {
    sets: 3,
    reps: timed ? 0 : 8,
    seconds: timed ? 30 : null,
    weightKg: timed || !load ? 0 : 20,
    restSec: 60,
    loadType: load ?? 'bodyweight',
  };
}

function isBodyweight(loadType: string | undefined, weightKg: number): boolean {
  return loadType === 'bodyweight' || weightKg <= 0;
}

/** Màxim d'una sessió: el millor pes, o reps/segons si és pes corporal o temps. */
export function setMax(sets: SetLog[], measure: 'reps' | 'time', loadType?: string): number {
  if (sets.length === 0) return 0;
  if (measure === 'time') return Math.max(...sets.map((set) => set.seconds ?? 0));
  const weighted = sets.some((set) => !isBodyweight(loadType, set.weightKg));
  if (!weighted) return Math.max(...sets.map((set) => set.reps));
  return Math.max(...sets.map((set) => set.weightKg));
}

/** Volum: sèries × reps × kg. Pes corporal: reps totals. Temps: segons totals. */
export function setVolume(sets: SetLog[], measure: 'reps' | 'time', loadType?: string): number {
  if (measure === 'time') return sets.reduce((sum, set) => sum + (set.seconds ?? 0), 0);
  return sets.reduce((sum, set) => {
    if (isBodyweight(loadType, set.weightKg)) return sum + set.reps;
    return sum + set.reps * set.weightKg;
  }, 0);
}

export function progressPoints(
  logs: SessionLog[],
  sessionDates: Map<string, string>,
  exerciseId: string,
  mode: 'max' | 'volume',
): { date: string; value: number }[] {
  const points: { date: string; value: number }[] = [];
  for (const log of logs) {
    const date = sessionDates.get(log.plannedSessionId);
    if (!date) continue;
    const exercise = log.exercises.find((item) => item.exerciseId === exerciseId);
    const sets = exercise?.sets ?? [];
    if (sets.length === 0) continue;
    const measure = sets.some((set) => (set.seconds ?? 0) > 0) && sets.every((set) => set.reps === 0) ? 'time' : 'reps';
    const loadType = sets.every((set) => set.weightKg <= 0) ? 'bodyweight' : undefined;
    points.push({
      date,
      value: mode === 'max' ? setMax(sets, measure, loadType) : setVolume(sets, measure, loadType),
    });
  }
  return points.sort((a, b) => a.date.localeCompare(b.date));
}
