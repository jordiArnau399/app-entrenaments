import { describe, expect, it } from 'vitest';
import { exerciseFits, missingEquipment, plannedStrength, progressPoints, setMax, setVolume, videoForExercise } from './strength';
import type { Exercise, ExerciseOverride, SessionLog } from './types';

const goblet = { equipment: ['dumbbell'] } as Exercise;
const plank = { equipment: ['bodyweight', 'mat'] } as Exercise;

describe('força', () => {
  it('a casa filtra pel material i al gimnàs no', () => {
    expect(exerciseFits(goblet, 'gym', [])).toBe(true);
    expect(exerciseFits(goblet, 'home', ['mat'])).toBe(false);
    expect(missingEquipment(goblet, ['mat'])).toEqual(['dumbbell']);
    expect(exerciseFits(goblet, 'home', ['dumbbell'])).toBe(true);
    expect(exerciseFits(plank, 'home', ['mat'])).toBe(true);
  });

  it('el vídeo propi no substitueix el de Ritme a la fitxa compartida', () => {
    const shared = { id: 'ex_ritme', trainerId: 'admin', shared: true, videoUrl: 'https://youtu.be/abcdefghijk' } as Exercise;
    const override: ExerciseOverride = {
      id: 'ov1',
      trainerId: 'trn_oriol',
      exerciseId: 'ex_ritme',
      videoUrl: 'storage:exercise-videos/oriol/ex_ritme/meu.mp4',
      updatedAt: '2026-12-05T00:00:00.000Z',
    };
    expect(videoForExercise(shared, [override], 'trn_oriol')).toContain('meu.mp4');
    expect(videoForExercise(shared, [override], 'trn_adria')).toBe('https://youtu.be/abcdefghijk');
    expect(shared.videoUrl).toBe('https://youtu.be/abcdefghijk');
  });

  it('el màxim és el pes i el volum és sèries × reps × kg; el pes corporal suma reps', () => {
    const sets = [
      { weightKg: 12, reps: 10 },
      { weightKg: 12, reps: 8 },
    ];
    expect(setMax(sets, 'reps', 'dumbbell')).toBe(12);
    expect(setVolume(sets, 'reps', 'dumbbell')).toBe(216);
    const body = [
      { weightKg: 0, reps: 8 },
      { weightKg: 0, reps: 6 },
    ];
    expect(setMax(body, 'reps', 'bodyweight')).toBe(8);
    expect(setVolume(body, 'reps', 'bodyweight')).toBe(14);
    expect(setMax([{ weightKg: 0, reps: 0, seconds: 40 }, { weightKg: 0, reps: 0, seconds: 30 }], 'time')).toBe(40);
    expect(setVolume([{ weightKg: 0, reps: 0, seconds: 40 }, { weightKg: 0, reps: 0, seconds: 30 }], 'time')).toBe(70);
  });

  it('una planxa es planifica en segons i un esquat amb barra en reps', () => {
    const plank = plannedStrength({ type: 'strength', measure: 'time', equipment: ['bodyweight', 'mat'] });
    expect(plank?.seconds).toBe(30);
    expect(plank?.loadType).toBe('bodyweight');
    const squat = plannedStrength({ type: 'strength', measure: 'reps', equipment: ['barbell'] });
    expect(squat?.reps).toBe(8);
    expect(squat?.loadType).toBe('barbell');
    expect(plannedStrength({ type: 'cardio', measure: 'time', equipment: [] })).toBeNull();
  });

  it('el progrés ordena les sessions per data', () => {
    const log = {
      plannedSessionId: 'ses_1',
      exercises: [{ exerciseId: 'ex_goblet', sets: [{ weightKg: 12, reps: 10 }] }],
    } as SessionLog;
    const points = progressPoints([log], new Map([['ses_1', '2026-12-08']]), 'ex_goblet', 'volume');
    expect(points).toEqual([{ date: '2026-12-08', value: 120 }]);
  });
});
