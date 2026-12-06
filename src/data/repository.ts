import { currentTrainerId } from '../domain/actor';
import { todayIso, weekdayMonday0 } from '../domain/dates';
import { addPlanExercise, assignTemplate, fillMissingPlanSessions, pauseOtherPlans, removePlanExercise, replaceClientPlan, updatePlanTarget } from '../domain/assignPlan';
import { plannedStrength } from '../domain/strength';
import { createId, createIdFactory } from '../domain/ids';
import { completeSessionsFromLogs, createSessionLog, type LogDraftExercise } from '../domain/sessionLog';
import { buildSeed } from '../domain/seed';
import { blankSnapshot, snapshotFromCloud, type CloudBundle } from '../domain/account';
import { createInviteCode } from '../domain/access';
import { explainSyncError, sortSyncOps } from '../domain/syncError';
import { SYNC_ATTEMPT_LIMIT, applyPendingDeletes, enqueue, pendingOps, toCollections, mergeSnapshots, type SyncOp } from '../domain/sync';
import { TRAINER_ID, type CardioTarget, type DataCollections, type Exercise, type Invite, type SessionFeeling, type Snapshot, type StrengthTarget, type Template } from '../domain/types';
import type { Storage } from './storage';

export interface RemoteStore {
  name: 'hub' | 'supabase';
  pull(options?: { incremental?: boolean; cursors?: Record<string, string> }): Promise<DataCollections | null>;
  push(data: DataCollections): Promise<void>;
  pushPending?(snapshot: Snapshot, ops: SyncOp[]): Promise<void>;
}

export class Repository {
  flushing = false;
  private flushChain: Promise<unknown> = Promise.resolve();

  constructor(
    private storage: Storage,
    public snapshot: Snapshot,
    public queue: SyncOp[],
    public remote: RemoteStore | null = null,
  ) {}

  static async load(storage: Storage, remote: RemoteStore | null = null): Promise<Repository> {
    let snapshot = await storage.loadSnapshot();
    let queue = await storage.loadQueue();
    if (!snapshot) {
      snapshot = buildSeed(new Date());
      queue = [];
      await storage.saveSnapshot(snapshot);
      await storage.saveQueue(queue);
    }
    const repo = new Repository(storage, snapshot, queue, remote);
    if (repo.repairLoggedSessions()) await repo.persist();
    return repo;
  }

  /** Un registre ja desat marca la sessió com a feta i la torna a enviar. */
  private repairLoggedSessions(): boolean {
    const sessions = completeSessionsFromLogs(this.snapshot.sessions, this.snapshot.logs);
    if (sessions === this.snapshot.sessions) return false;
    const previous = new Map(this.snapshot.sessions.map((session) => [session.id, session.status]));
    this.snapshot = { ...this.snapshot, sessions };
    for (const session of sessions) {
      if (previous.get(session.id) !== 'done' && session.status === 'done') this.requeueSession(session.id);
    }
    return true;
  }

  private requeueSession(id: string): void {
    const stuck = this.queue.find((op) => op.entity === 'session' && op.entityId === id && op.status !== 'synced');
    if (stuck) {
      this.queue = this.queue.map((op) =>
        op.id === stuck.id ? { ...op, op: 'upsert', status: 'pending', attempts: 0, lastError: null } : op,
      );
      return;
    }
    this.touchQueue('session', id);
  }

  private async persist(): Promise<void> {
    await this.storage.saveSnapshot(this.snapshot);
    await this.storage.saveQueue(this.queue);
  }

  private touchQueue(entity: SyncOp['entity'], entityId: string, op: SyncOp['op'] = 'upsert'): void {
    if (op !== 'delete' && this.queue.some((item) => item.entity === entity && item.entityId === entityId && item.status !== 'synced')) return;
    this.queue = enqueue(this.queue, {
      id: createId('op'),
      entity,
      entityId,
      op,
      payload: { id: entityId },
      createdAt: new Date().toISOString(),
    });
  }

  /** Torna a posar a la cua els elements que ja han fallat, sense esborrar-los de l'aparell. */
  retryPending(): void {
    this.queue = this.queue.map((op) =>
      op.status === 'pending' || op.status === 'failed' ? { ...op, status: 'pending', attempts: 0, lastError: null } : op,
    );
  }

  async setProfile(role: 'trainer' | 'client' | 'admin' | null, clientId: string | null): Promise<void> {
    const trainerId = role === 'client'
      ? (this.snapshot.clients.find((client) => client.id === clientId)?.trainerId ?? null)
      : (this.snapshot.settings.userId ?? this.snapshot.trainers.find((trainer) => trainer.id === TRAINER_ID)?.id ?? this.snapshot.settings.trainerId);
    this.snapshot = {
      ...this.snapshot,
      settings: { ...this.snapshot.settings, role, trainerId, clientId },
    };
    await this.persist();
  }

  async setOffline(offline: boolean): Promise<void> {
    this.snapshot = {
      ...this.snapshot,
      settings: { ...this.snapshot.settings, offline },
    };
    await this.persist();
    if (!offline) await this.flush();
  }

  async setReminderTime(reminderTime: string): Promise<void> {
    this.snapshot = {
      ...this.snapshot,
      settings: { ...this.snapshot.settings, reminderTime },
    };
    await this.persist();
  }

  async resetDemo(): Promise<void> {
    const deviceId = this.snapshot.settings.deviceId;
    this.snapshot = buildSeed(new Date());
    this.snapshot = {
      ...this.snapshot,
      settings: { ...this.snapshot.settings, deviceId, mode: 'demo', userId: null },
    };
    this.queue = [];
    if (this.remote?.name === 'supabase') this.remote = null;
    await this.persist();
    if (this.remote) await this.remote.push(toCollections(this.snapshot));
  }

  async addClient(name: string, email: string): Promise<string> {
    if (this.snapshot.settings.mode === 'account') return this.createInvite(name, email);
    const id = createId('cli');
    const stamp = new Date().toISOString();
    const trainerId = currentTrainerId(this.snapshot);
    if (!trainerId) throw new Error('Entra com a entrenador');
    this.snapshot = {
      ...this.snapshot,
      clients: [
        ...this.snapshot.clients,
        { id, trainerId, name: name.trim(), email: email.trim(), status: 'active', createdAt: stamp, updatedAt: stamp },
      ],
    };
    this.touchQueue('client', id);
    await this.persist();
    await this.flush();
    return id;
  }

  async createInvite(name: string, email: string, kind: 'client' | 'trainer' = 'client'): Promise<string> {
    const trainerId = currentTrainerId(this.snapshot);
    if (!trainerId) throw new Error('Entra com a entrenador per convidar un client');
    const stamp = new Date().toISOString();
    const invite: Invite = {
      id: createId('inv'),
      trainerId,
      name: name.trim() || email.trim(),
      email: email.trim(),
      code: createInviteCode(),
      kind,
      clientId: null,
      usedAt: null,
      createdAt: stamp,
      updatedAt: stamp,
    };
    this.snapshot = {
      ...this.snapshot,
      invites: [...(this.snapshot.invites ?? []), invite],
    };
    this.touchQueue('invite', invite.id);
    await this.persist();
    if (!this.remote || this.snapshot.settings.offline) {
      await this.dropInvite(invite.id);
      throw new Error('Sense connexió: el codi no s’ha desat. Torna-ho a provar.');
    }
    const result = await this.flush();
    const stillPending = pendingOps(this.queue).some((op) => op.entityId === invite.id);
    if (result !== 'synced' || stillPending) {
      const queued = this.queue.find((op) => op.entityId === invite.id);
      await this.dropInvite(invite.id);
      throw new Error(queued?.lastError || 'No s’ha pogut desar el codi d’invitació');
    }
    return invite.code;
  }

  private async dropInvite(id: string): Promise<void> {
    this.snapshot = {
      ...this.snapshot,
      invites: (this.snapshot.invites ?? []).filter((item) => item.id !== id),
    };
    this.queue = this.queue.filter((op) => op.entityId !== id);
    await this.persist();
  }

  async adoptAccount(bundle: CloudBundle, userId: string): Promise<void> {
    const pendingInvites = (this.snapshot.invites ?? []).filter((invite) => !invite.usedAt);
    const sameUser = this.snapshot.settings.mode === 'account' && this.snapshot.settings.userId === userId;
    if (!sameUser) {
      this.snapshot = snapshotFromCloud(bundle, userId, this.snapshot.settings.deviceId || createId('dev'));
      this.queue = [];
    } else {
      const next = snapshotFromCloud(bundle, userId, this.snapshot.settings.deviceId, this.snapshot.settings);
      this.snapshot = mergeSnapshots(this.snapshot, {
        trainers: next.trainers,
        clients: next.clients,
        exercises: next.exercises,
        templates: next.templates,
        plans: next.plans,
        sessions: next.sessions,
        logs: next.logs,
        messages: [],
        notifications: [],
        invites: next.invites,
      });
      this.snapshot = { ...this.snapshot, settings: next.settings };
    }
    this.keepUnsentInvites(pendingInvites);
    await this.persist();
  }

  /** Una recàrrega baixa el núvol i, si la cua es creia buida, esborrava el codi abans d'enviar-lo. */
  private keepUnsentInvites(local: Invite[]): void {
    const have = new Set((this.snapshot.invites ?? []).map((invite) => invite.id));
    const missing = local.filter((invite) => !invite.usedAt && !have.has(invite.id));
    if (missing.length === 0) return;
    this.snapshot = { ...this.snapshot, invites: [...(this.snapshot.invites ?? []), ...missing] };
  }

  async signOutAccount(): Promise<void> {
    const deviceId = this.snapshot.settings.deviceId || createId('dev');
    const next = blankSnapshot(deviceId);
    next.settings.mode = undefined;
    next.settings.role = null;
    next.settings.userId = null;
    next.settings.trainerId = null;
    next.settings.clientId = null;
    this.snapshot = next;
    this.queue = [];
    this.remote = null;
    await this.persist();
  }

  async saveExercise(input: Omit<Exercise, 'id' | 'createdAt' | 'updatedAt' | 'trainerId'> & { id?: string }): Promise<string> {
    const stamp = new Date().toISOString();
    const trainerId = currentTrainerId(this.snapshot);
    if (!trainerId) throw new Error('Entra com a entrenador');
    const existing = input.id ? this.snapshot.exercises.find((exercise) => exercise.id === input.id) : undefined;
    const id = existing?.id ?? createId('ex');
    if (existing?.shared && this.snapshot.settings.role !== 'admin') {
      throw new Error('La biblioteca de Ritme només la canvia l’administrador. Desa un vídeo teu sense tocar l’original.');
    }
    const exercise: Exercise = {
      id,
      trainerId: existing?.shared ? existing.trainerId : trainerId,
      name: input.name.trim(),
      type: input.type,
      category: input.category.trim() || 'General',
      description: input.description.trim(),
      imageUrl: input.imageUrl?.trim() ? input.imageUrl.trim() : null,
      videoUrl: input.videoUrl?.trim() ? input.videoUrl.trim() : null,
      equipment: input.equipment ?? [],
      measure: input.measure ?? 'reps',
      shared: this.snapshot.settings.role === 'admin' ? input.shared === true : false,
      createdAt: existing?.createdAt ?? stamp,
      updatedAt: stamp,
    };
    this.snapshot = {
      ...this.snapshot,
      exercises: existing
        ? this.snapshot.exercises.map((item) => (item.id === id ? exercise : item))
        : [...this.snapshot.exercises, exercise],
    };
    this.touchQueue('exercise', id);
    await this.persist();
    await this.flush();
    return id;
  }

  async saveExerciseOverride(exerciseId: string, videoUrl: string | null): Promise<void> {
    const trainerId = currentTrainerId(this.snapshot);
    if (!trainerId) throw new Error('Entra com a entrenador');
    const stamp = new Date().toISOString();
    const existing = (this.snapshot.exerciseOverrides ?? []).find((item) => item.exerciseId === exerciseId && item.trainerId === trainerId);
    const override = {
      id: existing?.id ?? createId('ov'),
      trainerId,
      exerciseId,
      videoUrl: videoUrl?.trim() ? videoUrl.trim() : null,
      updatedAt: stamp,
      version: existing?.version,
    };
    this.snapshot = {
      ...this.snapshot,
      exerciseOverrides: existing
        ? (this.snapshot.exerciseOverrides ?? []).map((item) => (item.id === override.id ? override : item))
        : [...(this.snapshot.exerciseOverrides ?? []), override],
    };
    this.touchQueue('exercise_override', override.id);
    await this.persist();
    await this.flush();
  }

  async saveClientEquipment(clientId: string, items: string[]): Promise<void> {
    const trainerId = this.snapshot.settings.role === 'client' ? this.snapshot.settings.trainerId : currentTrainerId(this.snapshot);
    if (!trainerId) throw new Error('No s’ha trobat l’entrenador');
    const stamp = new Date().toISOString();
    const existing = (this.snapshot.clientEquipment ?? []).find((item) => item.clientId === clientId);
    const row = {
      id: existing?.id ?? clientId,
      clientId,
      trainerId,
      items,
      updatedAt: stamp,
      version: existing?.version,
    };
    this.snapshot = {
      ...this.snapshot,
      clientEquipment: existing
        ? (this.snapshot.clientEquipment ?? []).map((item) => (item.clientId === clientId ? row : item))
        : [...(this.snapshot.clientEquipment ?? []), row],
    };
    this.touchQueue('client_equipment', row.id);
    await this.persist();
    await this.flush();
  }

  async saveSessionType(name: string): Promise<string> {
    const trainerId = currentTrainerId(this.snapshot);
    if (!trainerId) throw new Error('Entra com a entrenador');
    const clean = name.trim();
    if (!clean) throw new Error('Escriu un nom');
    const existing = (this.snapshot.sessionTypes ?? []).find((item) => item.trainerId === trainerId && item.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing.id;
    const stamp = new Date().toISOString();
    const row = { id: createId('st'), trainerId, name: clean, updatedAt: stamp };
    this.snapshot = { ...this.snapshot, sessionTypes: [...(this.snapshot.sessionTypes ?? []), row] };
    this.touchQueue('session_type', row.id);
    await this.persist();
    await this.flush();
    return row.id;
  }

  async updatePlanDay(planId: string, dayId: string, patch: { name?: string; sessionType?: string; location?: 'gym' | 'home' }): Promise<void> {
    const plan = this.snapshot.plans.find((item) => item.id === planId);
    if (!plan) throw new Error('No s’ha trobat el pla');
    const day = plan.days.find((item) => item.id === dayId);
    if (!day) throw new Error('Aquest dia no és al pla');
    const stamp = new Date().toISOString();
    const nextDay = { ...day, ...patch };
    const days = plan.days.map((item) => (item.id === dayId ? nextDay : item));
    const sessions = this.snapshot.sessions.map((session) => {
      if (session.planId !== planId || session.status !== 'pending') return session;
      const zone = this.snapshot.clients.find((item) => item.id === plan.clientId)?.timezone ?? this.snapshot.settings.timezone;
      if (session.date < todayIso(new Date(), zone)) return session;
      if (weekdayMonday0(session.date) !== day.weekday) return session;
      return { ...session, name: nextDay.name, sessionType: nextDay.sessionType, location: nextDay.location, updatedAt: stamp };
    });
    this.snapshot = {
      ...this.snapshot,
      plans: this.snapshot.plans.map((item) => (item.id === planId ? { ...plan, days, updatedAt: stamp } : item)),
      sessions,
    };
    this.touchQueue('plan', planId);
    for (const session of sessions) {
      if (session.updatedAt === stamp && session.planId === planId) this.touchQueue('session', session.id);
    }
    await this.persist();
    await this.flush();
  }

  async deleteExercise(id: string): Promise<void> {
    const existing = this.snapshot.exercises.find((exercise) => exercise.id === id);
    if (existing?.shared && this.snapshot.settings.role !== 'admin') {
      throw new Error('La biblioteca de Ritme només la canvia l’administrador.');
    }
    const used = this.snapshot.templates.some((template) =>
      template.days.some((day) => day.exercises.some((item) => item.exerciseId === id)),
    ) || this.snapshot.plans.some((plan) => plan.days.some((day) => day.exercises.some((item) => item.exerciseId === id)));
    if (used) throw new Error('Aquest exercici és dins d’una plantilla o d’un pla. Treu-lo abans d’esborrar-lo.');
    this.snapshot = {
      ...this.snapshot,
      exercises: this.snapshot.exercises.filter((exercise) => exercise.id !== id),
    };
    this.touchQueue('exercise', id, 'delete');
    await this.persist();
    await this.flush();
  }

  async saveTemplate(draft: Template): Promise<string> {
    const stamp = new Date().toISOString();
    const existing = this.snapshot.templates.find((template) => template.id === draft.id);
    const id = existing?.id ?? createId('tpl');
    const template: Template = {
      ...draft,
      id,
      trainerId: currentTrainerId(this.snapshot) ?? '',
      name: draft.name.trim(),
      description: draft.description.trim(),
      createdAt: existing?.createdAt ?? stamp,
      updatedAt: stamp,
      days: draft.days.map((day) => ({
        ...day,
        exercises: day.exercises.map((item) => ({
          ...item,
          strength: item.strength ? { ...item.strength } : null,
          cardio: item.cardio ? { ...item.cardio } : null,
        })),
      })),
    };
    this.snapshot = {
      ...this.snapshot,
      templates: existing
        ? this.snapshot.templates.map((item) => (item.id === id ? template : item))
        : [...this.snapshot.templates, template],
    };
    this.touchQueue('template', id);
    await this.persist();
    await this.flush();
    return id;
  }

  async assign(input: { templateId: string; clientId: string; startDate: string; weeks: number }): Promise<string> {
    const template = this.snapshot.templates.find((item) => item.id === input.templateId);
    if (!template) throw new Error('No s’ha trobat la plantilla');
    const stamp = new Date().toISOString();
    const trainerId = currentTrainerId(this.snapshot);
    if (!trainerId) throw new Error('Entra com a entrenador');
    const hasActive = this.snapshot.plans.some((plan) => plan.clientId === input.clientId && plan.status === 'active');
    if (hasActive) {
      const replaced = replaceClientPlan({
        plans: this.snapshot.plans,
        sessions: this.snapshot.sessions,
        logs: this.snapshot.logs,
        template,
        clientId: input.clientId,
        trainerId,
        startDate: input.startDate,
        weeks: input.weeks,
        nowIso: stamp,
      });
      this.snapshot = { ...this.snapshot, plans: replaced.plans, sessions: replaced.sessions };
      for (const plan of replaced.plans) {
        if (plan.updatedAt === stamp) this.touchQueue('plan', plan.id);
      }
      for (const id of replaced.removedSessionIds) this.touchQueue('session', id, 'delete');
      for (const session of replaced.sessions) {
        if (session.planId === replaced.plan.id) this.touchQueue('session', session.id);
      }
      await this.persist();
      await this.flush();
      return replaced.plan.id;
    }
    const assigned = assignTemplate({
      template,
      clientId: input.clientId,
      trainerId,
      startDate: input.startDate,
      weeks: input.weeks,
      nowIso: stamp,
    });
    const paused = pauseOtherPlans(this.snapshot.plans, input.clientId, assigned.plan.id, stamp);
    this.snapshot = {
      ...this.snapshot,
      plans: [...paused, assigned.plan],
      sessions: [...this.snapshot.sessions, ...assigned.sessions],
    };
    for (const plan of paused) {
      if (plan.status === 'paused' && plan.updatedAt === stamp) this.touchQueue('plan', plan.id);
    }
    this.touchQueue('plan', assigned.plan.id);
    for (const session of assigned.sessions) this.touchQueue('session', session.id);
    await this.persist();
    await this.flush();
    return assigned.plan.id;
  }

  async updatePlanExercise(
    planId: string,
    itemId: string,
    patch: { strength?: StrengthTarget | null; cardio?: CardioTarget | null; notes?: string },
  ): Promise<void> {
    const plan = this.snapshot.plans.find((item) => item.id === planId);
    if (!plan) throw new Error('No s’ha trobat el pla');
    const updated = updatePlanTarget({
      plan,
      sessions: this.snapshot.sessions,
      itemId,
      today: localToday(),
      nowIso: new Date().toISOString(),
      ...patch,
    });
    this.replacePlan(updated.plan, updated.sessions);
  }

  async addExerciseToPlan(planId: string, dayId: string, exerciseId: string): Promise<void> {
    const plan = this.snapshot.plans.find((item) => item.id === planId);
    const exercise = this.snapshot.exercises.find((item) => item.id === exerciseId);
    if (!plan || !exercise) throw new Error('No s’ha trobat el pla o l’exercici');
    const updated = addPlanExercise({
      plan,
      sessions: this.snapshot.sessions,
      dayId,
      exerciseId,
      strength: plannedStrength(exercise),
      cardio: exercise.type === 'cardio' ? { durationSec: 20 * 60, distanceM: 3000, paceSecPerKm: 400 } : null,
      today: localToday(),
      nowIso: new Date().toISOString(),
      ids: createIdFactory(),
    });
    this.replacePlan(updated.plan, updated.sessions);
  }

  async removeExerciseFromPlan(planId: string, itemId: string): Promise<void> {
    const plan = this.snapshot.plans.find((item) => item.id === planId);
    if (!plan) throw new Error('No s’ha trobat el pla');
    const updated = removePlanExercise({
      plan,
      sessions: this.snapshot.sessions,
      itemId,
      today: localToday(),
      nowIso: new Date().toISOString(),
    });
    this.replacePlan(updated.plan, updated.sessions);
  }

  private async replacePlan(plan: Snapshot['plans'][number], sessions: Snapshot['sessions']): Promise<void> {
    const sessionIds = new Set(sessions.filter((session) => session.planId === plan.id).map((session) => session.id));
    this.snapshot = {
      ...this.snapshot,
      plans: this.snapshot.plans.map((item) => (item.id === plan.id ? plan : item)),
      sessions: [
        ...this.snapshot.sessions.filter((session) => session.planId !== plan.id),
        ...sessions.filter((session) => sessionIds.has(session.id)),
      ],
    };
    this.touchQueue('plan', plan.id);
    for (const session of sessions) {
      if (session.planId === plan.id) this.touchQueue('session', session.id);
    }
    await this.persist();
    await this.flush();
  }

  async skipSession(sessionId: string): Promise<void> {
    const session = this.snapshot.sessions.find((item) => item.id === sessionId);
    if (!session) throw new Error('No s’ha trobat la sessió');
    if (session.status === 'done') throw new Error('Aquesta sessió ja està feta');
    const stamp = new Date().toISOString();
    this.snapshot = {
      ...this.snapshot,
      sessions: this.snapshot.sessions.map((item) =>
        item.id === sessionId ? { ...item, status: 'skipped', updatedAt: stamp } : item,
      ),
    };
    this.touchQueue('session', sessionId);
    await this.persist();
    if (!this.snapshot.settings.offline) await this.flush();
  }

  async logSession(input: {
    sessionId: string;
    exercises: LogDraftExercise[];
    feeling: SessionFeeling;
    rpe: number;
    notes: string;
  }): Promise<string> {
    const session = this.snapshot.sessions.find((item) => item.id === input.sessionId);
    if (!session) throw new Error('No s’ha trobat la sessió');
    const existing = this.snapshot.logs.find((log) => log.plannedSessionId === session.id);
    if (existing) throw new Error('Aquesta sessió ja està registrada');
    const stamp = new Date().toISOString();
    const created = createSessionLog({
      session,
      exercises: input.exercises,
      feeling: input.feeling,
      rpe: input.rpe,
      notes: input.notes,
      deviceId: this.snapshot.settings.deviceId,
      endedAt: stamp,
      ids: createIdFactory(),
    });
    this.snapshot = {
      ...this.snapshot,
      logs: [...this.snapshot.logs, created.log],
      sessions: this.snapshot.sessions.map((item) => (item.id === created.session.id ? created.session : item)),
    };
    this.touchQueue('session', created.session.id);
    this.touchQueue('session_log', created.log.id);
    await this.persist();
    if (!this.snapshot.settings.offline) await this.flush();
    return created.log.id;
  }

  async flush(mode: 'full' | 'incremental' = 'full'): Promise<'synced' | 'offline' | 'local' | 'error'> {
    const run = this.flushChain.then(() => this.flushOnce(mode));
    this.flushChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async flushOnce(mode: 'full' | 'incremental'): Promise<'synced' | 'offline' | 'local' | 'error'> {
    if (this.snapshot.settings.offline) return 'offline';
    if (!this.remote) {
      await this.settleLocalQueue();
      return 'local';
    }
    this.flushing = true;
    const hadPending = pendingOps(this.queue).length > 0;
    try {
      const remoteData = await this.remote.pull({ incremental: mode === 'incremental', cursors: this.snapshot.settings.syncCursors });
      const untouched = pendingOps(this.queue).length === 0;
      if (mode === 'full' && remoteData && remoteData.clients.length > 0 && untouched) {
        const settings = this.snapshot.settings;
        const localInvites = this.snapshot.invites ?? [];
        this.snapshot = { ...this.snapshot, ...remoteData, settings };
        const remoteInviteIds = new Set((remoteData.invites ?? []).map((invite) => invite.id));
        const missingInvites = localInvites.filter((invite) => !invite.usedAt && !remoteInviteIds.has(invite.id));
        if (missingInvites.length > 0) {
          this.snapshot = { ...this.snapshot, invites: [...(this.snapshot.invites ?? []), ...missingInvites] };
        }
      } else {
        this.snapshot = mergeSnapshots(this.snapshot, remoteData);
        this.snapshot = applyPendingDeletes(this.snapshot, this.queue);
      }
      this.restoreMissingSessions(remoteData);
      this.repairLoggedSessions();
      this.rememberCursors(remoteData);
      const toPush = sortSyncOps(pendingOps(this.queue)).filter((op) => op.attempts < SYNC_ATTEMPT_LIMIT);
      let failed = false;
      if (this.remote.pushPending) {
        for (const op of toPush) {
          try {
            await this.remote.pushPending(this.payloadFor(op), [op]);
            this.noteSynced(op);
          } catch (error) {
            failed = true;
            const attempts = op.attempts + 1;
            const message = explainSyncError(error instanceof Error ? error.message : 'Error de sincronització');
            this.queue = this.queue.map((item) =>
              item.id === op.id ? { ...item, attempts, lastError: message, status: attempts >= SYNC_ATTEMPT_LIMIT ? 'failed' : 'pending' } : item,
            );
          }
        }
      } else if (toPush.length > 0) {
        const prepared = {
          ...this.snapshot,
          logs: this.snapshot.logs.map((log) =>
            toPush.some((op) => op.entity === 'session_log' && op.entityId === log.id && op.op !== 'delete')
              ? { ...log, syncStatus: 'synced' as const }
              : log,
          ),
        };
        await this.remote.push(toCollections(prepared));
        for (const op of toPush) this.noteSynced(op);
      }
      await this.persist();
      return failed ? 'error' : 'synced';
    } catch (error) {
      if (hadPending) {
        const message = error instanceof Error ? error.message : 'Error de sincronització';
        this.queue = this.queue.map((op) => {
          if (op.status !== 'pending' && op.status !== 'failed') return op;
          const attempts = op.attempts + 1;
          return { ...op, attempts, lastError: message, status: attempts >= SYNC_ATTEMPT_LIMIT ? 'failed' : 'pending' };
        });
        await this.storage.saveQueue(this.queue);
      }
      return 'error';
    } finally {
      this.flushing = false;
    }
  }

  private payloadFor(op: SyncOp): Snapshot {
    if (op.entity !== 'session_log' || op.op === 'delete') return this.snapshot;
    return {
      ...this.snapshot,
      logs: this.snapshot.logs.map((log) => (log.id === op.entityId ? { ...log, syncStatus: 'synced' as const } : log)),
    };
  }

  /** El registre només es marca sincronitzat quan el núvol ha acceptat aquesta operació. */
  private noteSynced(op: SyncOp): void {
    this.queue = this.queue.map((item) => (item.id === op.id ? { ...item, status: 'synced', lastError: null } : item));
    if (op.op === 'delete') return;
    const bump = <T extends { id: string; version?: number }>(list: T[]): T[] =>
      list.map((item) => (item.id === op.entityId && item.version != null ? { ...item, version: item.version + 1 } : item));
    if (op.entity === 'session_log') {
      this.snapshot = {
        ...this.snapshot,
        logs: this.snapshot.logs.map((log) =>
          log.id === op.entityId ? { ...log, syncStatus: 'synced', version: log.version != null ? log.version + 1 : log.version } : log,
        ),
      };
    } else if (op.entity === 'exercise') this.snapshot = { ...this.snapshot, exercises: bump(this.snapshot.exercises) };
    else if (op.entity === 'template') this.snapshot = { ...this.snapshot, templates: bump(this.snapshot.templates) };
    else if (op.entity === 'plan') this.snapshot = { ...this.snapshot, plans: bump(this.snapshot.plans) };
    else if (op.entity === 'session') this.snapshot = { ...this.snapshot, sessions: bump(this.snapshot.sessions) };
  }

  private rememberCursors(remote: DataCollections | null): void {
    if (!remote) return;
    const cursors = { ...(this.snapshot.settings.syncCursors ?? {}) };
    const take = (key: string, items: { updatedAt: string }[]) => {
      for (const item of items) {
        if (item.updatedAt > (cursors[key] ?? '')) cursors[key] = item.updatedAt;
      }
    };
    take('profiles', [...remote.trainers, ...remote.clients]);
    take('invites', remote.invites ?? []);
    take('exercises', remote.exercises);
    take('templates', remote.templates);
    take('plans', remote.plans);
    take('sessions', remote.sessions);
    take('session_logs', remote.logs);
    take('session_types', remote.sessionTypes ?? []);
    take('exercise_video_overrides', remote.exerciseOverrides ?? []);
    take('client_equipment', remote.clientEquipment ?? []);
    this.snapshot = { ...this.snapshot, settings: { ...this.snapshot.settings, syncCursors: cursors } };
  }

  async setLanguage(language: 'ca' | 'es' | 'en'): Promise<void> {
    const id = this.snapshot.settings.userId;
    this.snapshot = {
      ...this.snapshot,
      settings: { ...this.snapshot.settings, language },
      trainers: this.snapshot.trainers.map((trainer) => (trainer.id === id ? { ...trainer, language } : trainer)),
      clients: this.snapshot.clients.map((client) => (client.id === id ? { ...client, language } : client)),
    };
    if (id && this.snapshot.settings.mode === 'account') this.touchQueue('profile', id);
    await this.persist();
    if (this.snapshot.settings.mode === 'account' && !this.snapshot.settings.offline) await this.flush();
  }

  async setPersonStatus(personId: string, status: 'active' | 'inactive'): Promise<void> {
    const stamp = new Date().toISOString();
    const trainer = this.snapshot.trainers.find((item) => item.id === personId);
    const client = this.snapshot.clients.find((item) => item.id === personId);
    if (!trainer && !client) throw new Error('No s’ha trobat el compte');
    this.snapshot = {
      ...this.snapshot,
      trainers: this.snapshot.trainers.map((item) => (item.id === personId ? { ...item, status, updatedAt: stamp } : item)),
      clients: this.snapshot.clients.map((item) => (item.id === personId ? { ...item, status, updatedAt: stamp } : item)),
    };
    this.touchQueue('profile', personId);
    await this.persist();
    await this.flush();
  }

  async moveClient(clientId: string, trainerId: string): Promise<void> {
    const client = this.snapshot.clients.find((item) => item.id === clientId);
    if (!client) throw new Error('No s’ha trobat el client');
    if (!this.snapshot.trainers.some((item) => item.id === trainerId)) throw new Error('No s’ha trobat l’entrenador');
    const stamp = new Date().toISOString();
    const equipment = (this.snapshot.clientEquipment ?? []).map((item) =>
      item.clientId === clientId ? { ...item, trainerId, updatedAt: stamp } : item,
    );
    this.snapshot = {
      ...this.snapshot,
      clients: this.snapshot.clients.map((item) => (item.id === clientId ? { ...item, trainerId, updatedAt: stamp } : item)),
      clientEquipment: equipment,
    };
    this.touchQueue('profile', clientId);
    for (const item of equipment) {
      if (item.clientId === clientId) this.touchQueue('client_equipment', item.id);
    }
    await this.persist();
    await this.flush();
  }

  /** El client veu el calendari per les sessions. Si només va pujar el pla, es reconstrueixen i, si som l'entrenador, es tornen a enviar. */
  private restoreMissingSessions(remote: DataCollections | null): void {
    if (remote && this.snapshot.settings.role !== 'trainer') {
      const remoteIds = new Set(remote.sessions.map((session) => session.id));
      const plansOnServer = new Set(remote.sessions.map((session) => session.planId));
      const pendingIds = new Set(pendingOps(this.queue).map((op) => op.entityId));
      this.snapshot = {
        ...this.snapshot,
        sessions: this.snapshot.sessions.filter((session) => {
          if (!plansOnServer.has(session.planId)) return true;
          return remoteIds.has(session.id) || pendingIds.has(session.id);
        }),
      };
    }
    const stamp = new Date().toISOString();
    const filled = fillMissingPlanSessions(this.snapshot.plans, this.snapshot.sessions, stamp);
    if (filled !== this.snapshot.sessions) {
      this.snapshot = { ...this.snapshot, sessions: filled };
    }
    if (this.snapshot.settings.role !== 'trainer' || !remote || !this.remote?.pushPending) return;
    const remotePlans = new Set(remote.plans.map((plan) => plan.id));
    const remoteSessions = new Set(remote.sessions.map((session) => session.id));
    const remoteInvites = new Set((remote.invites ?? []).map((invite) => invite.id));
    for (const plan of this.snapshot.plans) {
      if (!remotePlans.has(plan.id)) this.touchQueue('plan', plan.id);
    }
    for (const session of this.snapshot.sessions) {
      if (!remoteSessions.has(session.id)) this.touchQueue('session', session.id);
    }
    for (const invite of this.snapshot.invites ?? []) {
      if (!invite.usedAt && !remoteInvites.has(invite.id)) this.touchQueue('invite', invite.id);
    }
  }

  private async settleLocalQueue(): Promise<void> {
    if (pendingOps(this.queue).length === 0) return;
    const pendingIds = new Set(pendingOps(this.queue).map((op) => op.entityId));
    this.queue = this.queue.map((op) =>
      op.status === 'pending' || op.status === 'failed' ? { ...op, status: 'synced', lastError: null } : op,
    );
    this.snapshot = {
      ...this.snapshot,
      logs: this.snapshot.logs.map((log) =>
        log.syncStatus === 'pending' && pendingIds.has(log.id) ? { ...log, syncStatus: 'synced' } : log,
      ),
    };
    await this.persist();
  }
}

function localToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
