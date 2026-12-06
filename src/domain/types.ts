/**
 * Model de dades de Ritme.
 * Cada registre penja d'un entrenador (directament o via el client).
 * Els registres creats al dispositiu porten id local i syncStatus.
 * Missatges i notificacions estan al model per a la fase 2; el MVP no en té pantalla.
 */

export type SyncStatus = 'pending' | 'synced';

export type ExerciseType = 'strength' | 'cardio';

export type SessionStatus = 'pending' | 'done' | 'skipped';

export type SessionFeeling = 'molt_be' | 'be' | 'normal' | 'dur' | 'molt_dur';

export type Trainer = {
  id: string;
  name: string;
  email: string;
  status?: 'active' | 'inactive';
  timezone?: string;
  language?: 'ca' | 'es' | 'en' | null;
  version?: number;
  createdAt: string;
  updatedAt: string;
};

export type Client = {
  id: string;
  trainerId: string;
  name: string;
  email: string;
  status: 'active' | 'inactive';
  timezone?: string;
  language?: 'ca' | 'es' | 'en' | null;
  version?: number;
  createdAt: string;
  updatedAt: string;
};

export type Exercise = {
  id: string;
  trainerId: string;
  name: string;
  type: ExerciseType;
  category: string;
  description: string;
  /** Imatge (MVP). Una URL http o buida; les il·lustracions de sèrie es dibuixen a l'app. */
  imageUrl: string | null;
  /** Fase 2: vídeo. El camp hi és; l'editor del MVP no el demana. */
  videoUrl: string | null;
  /** Material necessari. Buit vol dir que es pot fer sense res. */
  equipment?: string[];
  /** reps o time. Els exercicis antics són de repeticions. */
  measure?: 'reps' | 'time';
  /** Biblioteca comuna de Ritme. Només l'administrador la modifica. */
  shared?: boolean;
  version?: number;
  createdAt: string;
  updatedAt: string;
};

export type StrengthTarget = {
  sets: number;
  reps: number;
  weightKg: number;
  /** Si l'exercici es mesura en temps, segons per sèrie. */
  seconds?: number | null;
  restSec?: number;
  tempo?: string;
  /** pes corporal, manuelles, gomes, kettlebell, barra, màquina… */
  loadType?: string;
  loadLabel?: string;
};

export type CardioTarget = {
  durationSec: number;
  distanceM: number;
  paceSecPerKm: number | null;
};

/** Una línia d'exercici dins d'un dia de plantilla, pla o sessió. */
export type ExerciseTarget = {
  id: string;
  exerciseId: string;
  /** A les sessions, id de la línia del pla de la qual prové. Serveix per personalitzar el futur. */
  sourceItemId?: string;
  sortOrder: number;
  notes: string;
  strength: StrengthTarget | null;
  cardio: CardioTarget | null;
};

export type PlanDay = {
  id: string;
  /** 0 dilluns … 6 diumenge */
  weekday: number;
  name: string;
  /** Peses, Força, Cardio, Mobilitat, o un tipus propi de l'entrenador. */
  sessionType?: string;
  /** Gimnàs o casa. El filtre de material només s'aplica a casa. */
  location?: 'gym' | 'home';
  exercises: ExerciseTarget[];
};

export type Template = {
  id: string;
  trainerId: string;
  name: string;
  description: string;
  days: PlanDay[];
  version?: number;
  createdAt: string;
  updatedAt: string;
};

export type AssignedPlan = {
  id: string;
  clientId: string;
  trainerId: string;
  sourceTemplateId: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'paused' | 'completed';
  /** Còpia independent de la plantilla. */
  days: PlanDay[];
  version?: number;
  createdAt: string;
  updatedAt: string;
};

export type PlannedSession = {
  id: string;
  planId: string;
  clientId: string;
  trainerId: string;
  date: string;
  name: string;
  status: SessionStatus;
  sessionType?: string;
  location?: 'gym' | 'home';
  exercises: ExerciseTarget[];
  version?: number;
  updatedAt: string;
};

export type SetLog = {
  weightKg: number;
  reps: number;
  seconds?: number | null;
};

export type ExerciseLog = {
  id: string;
  exerciseId: string;
  plannedExerciseId: string;
  sets: SetLog[] | null;
  durationSec: number | null;
  distanceM: number | null;
  paceSecPerKm: number | null;
  /** Objectiu copiat en el moment de registrar. Canviar el pla després no el reescriu. */
  plannedSets: number | null;
  plannedReps: number | null;
  plannedWeightKg: number | null;
  plannedDurationSec: number | null;
  plannedDistanceM: number | null;
};

export type SessionLog = {
  id: string;
  plannedSessionId: string;
  clientId: string;
  trainerId: string;
  startedAt: string;
  endedAt: string;
  feeling: SessionFeeling;
  rpe: number;
  notes: string;
  exercises: ExerciseLog[];
  syncStatus: SyncStatus;
  deviceId: string;
  version?: number;
  updatedAt: string;
};

/** Fase 2. */
export type Message = {
  id: string;
  trainerId: string;
  clientId: string;
  senderId: string;
  recipientId: string;
  text: string;
  sentAt: string;
  status: 'sent' | 'received' | 'read';
  syncStatus: SyncStatus;
  updatedAt: string;
};

/** Fase 2: avisos a l'entrenador i recordatoris. */
export type AppNotification = {
  id: string;
  trainerId: string;
  recipientId: string;
  type: 'reminder' | 'session_completed' | 'session_skipped' | 'message';
  refId: string | null;
  createdAt: string;
  read: boolean;
};

export type SessionTypeDef = {
  id: string;
  trainerId: string;
  name: string;
  updatedAt: string;
  version?: number;
};

export type ExerciseOverride = {
  id: string;
  trainerId: string;
  exerciseId: string;
  videoUrl: string | null;
  updatedAt: string;
  version?: number;
};

export type ClientEquipment = {
  id: string;
  clientId: string;
  trainerId: string;
  items: string[];
  updatedAt: string;
  version?: number;
};

export type Invite = {
  id: string;
  trainerId: string;
  name: string;
  email: string;
  code: string;
  /** client: alta de client. trainer: alta d'entrenador, només la crea l'administrador. */
  kind?: 'client' | 'trainer';
  clientId: string | null;
  usedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Settings = {
  offline: boolean;
  reminderTime: string;
  role: 'trainer' | 'client' | 'admin' | null;
  trainerId: string | null;
  clientId: string | null;
  deviceId: string;
  /** Sense Supabase, la demostració. Amb compte, les dades del núvol. */
  mode?: 'demo' | 'account';
  userId?: string | null;
  /** Fus del compte. Les dates de sessió es llegeixen en el fus del client. */
  timezone?: string | null;
  language?: 'ca' | 'es' | 'en' | null;
  syncCursors?: Record<string, string>;
};

export type DataCollections = {
  trainers: Trainer[];
  clients: Client[];
  exercises: Exercise[];
  templates: Template[];
  plans: AssignedPlan[];
  sessions: PlannedSession[];
  logs: SessionLog[];
  messages: Message[];
  notifications: AppNotification[];
  invites: Invite[];
  sessionTypes?: SessionTypeDef[];
  exerciseOverrides?: ExerciseOverride[];
  clientEquipment?: ClientEquipment[];
};

export type Snapshot = DataCollections & {
  settings: Settings;
};

export const TRAINER_ID = 'trn_jordi';
export const CLIENT_MARTA = 'cli_marta';
export const CLIENT_PAU = 'cli_pau';
export const TEMPLATE_STRENGTH = 'tpl_forca3';
export const TEMPLATE_MIXED = 'tpl_forca_cardio';
