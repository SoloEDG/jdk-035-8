import { cellKey, sameCell, type Cell } from "@/shared/grid";
import type { Command, GuardPerception, RunEvent } from "@/shared/world";
import { archive } from "@/features/map";
import { createLockerState, type LockerState } from "@/features/locker";
import { createActor, resolveCommand, stances, type Actor, type HidePlan } from "@/features/player";
import { advanceGuards, createGuards, respondToClues, type Guard } from "@/features/patrol";
import { measure } from "@/features/alert";
import { describeTurn, initialEvent, markObjective, type Objective } from "@/features/mission";

export interface Session {
  readonly turn: number;
  readonly actor: Actor;
  readonly guards: readonly Guard[];
  readonly readings: readonly GuardPerception[];
  readonly objective: Objective;
  readonly log: readonly RunEvent[];
  readonly locker: LockerState;
  readonly plan: HidePlan | null;
}

export function startSession(): Session {
  return {
    turn: 0,
    actor: createActor(archive.start),
    guards: createGuards(archive),
    readings: [],
    objective: { phase: "retrieve", securedAt: null },
    log: [initialEvent],
    locker: createLockerState(),
    plan: null
  };
}

export interface SimState {
  readonly turn: number;
  readonly actor: Actor;
  readonly guards: readonly Guard[];
  readonly readings: readonly GuardPerception[];
  readonly locker: LockerState;
  readonly plan: HidePlan | null;
}

export interface SimStep {
  readonly state: SimState;
  readonly trace: readonly Cell[];
  readonly moved: boolean;
  readonly blocked: boolean;
  readonly caught: boolean;
  readonly collisionCell: string | null;
  readonly collisionSegment: "player-turn" | "guard-turn" | null;
  readonly contactGuard: string | null;
}

/**
 * 纯函数单回合结算，主会话与藏身柜预演共用同一套规则，
 * 保证预演结论与真实走子完全一致。
 */
export function simulateStep(level: typeof archive, state: SimState, command: Command): SimStep {
  const occupied = state.guards.map((guard) => guard.cell);
  const movement = resolveCommand(level, state.actor, command, occupied, state.locker);
  if (!movement) {
    return {
      state,
      trace: [],
      moved: false,
      blocked: true,
      caught: false,
      collisionCell: null,
      collisionSegment: null,
      contactGuard: null
    };
  }

  // 玩家藏在柜内时，柜内过渡格对守卫封闭，避免双方占据同一格。
  const blockedCells = new Set<string>();
  if (movement.actor.hidden) blockedCells.add(cellKey(level.locker.cell));

  // 玩家走子段的同格接触有两种：
  // 1) 起步即与守卫同格（例如从守卫脚边钻入柜体，不能靠位移逃脱）；
  // 2) 位移终点落在守卫所在格。
  const startingContact = state.guards.find((guard) => sameCell(guard.cell, state.actor.cell));
  const endingContact = state.guards.find((guard) => sameCell(guard.cell, movement.actor.cell));
  const contactGuard0 = startingContact ?? endingContact;
  const contactBefore = !!contactGuard0;
  let collisionCell: string | null = null;
  let contactGuard: string | null = null;
  let segment: SimStep["collisionSegment"] = null;
  if (contactBefore) {
    collisionCell = cellKey(startingContact ? state.actor.cell : movement.actor.cell);
    contactGuard = contactGuard0.route.id;
    segment = "player-turn";
  }

  const outcome = advanceGuards(level, state.guards, movement.locker, blockedCells);
  const sensors = outcome.guards.map((guard) => ({ id: guard.route.id, cell: guard.cell, facing: guard.facing }));
  const trace = movement.crossed.length ? movement.crossed : [movement.actor.cell];
  const readings = measure(
    level,
    sensors,
    trace,
    movement.footsteps,
    state.readings,
    stances[movement.actor.stance].sightGain,
    outcome.locker,
    movement.actor.hidden
  );

  // 守卫回合内踏入玩家所在格（含玩家离开柜体的过渡格）。
  const guardContact = outcome.guards.find((guard) => sameCell(guard.cell, movement.actor.cell));
  if (!collisionCell && guardContact) {
    collisionCell = cellKey(movement.actor.cell);
    contactGuard = guardContact.route.id;
    segment = "guard-turn";
  }

  const seen = readings.some((reading) => reading.points >= 100);
  const caught = !!collisionCell || seen;

  return {
    state: {
      turn: state.turn + 1,
      actor: movement.actor,
      guards: outcome.guards,
      readings,
      locker: outcome.locker,
      plan: movement.plan ?? state.plan
    },
    trace,
    moved: true,
    blocked: false,
    caught,
    collisionCell,
    collisionSegment: segment,
    contactGuard
  };
}

export function applyCommand(session: Session, command: Command): Session {
  if (session.objective.phase === "escaped" || session.objective.phase === "caught") return session;
  const step = simulateStep(archive, session, command);
  if (!step.moved) return session;

  const turn = step.state.turn;
  const guards = respondToClues(step.state.guards, step.state.readings);
  const objective = markObjective(archive, session.objective, step.trace, step.caught, turn);
  const identified = guards
    .filter((guard, index) => guard.mode === "investigate" && step.state.guards[index].mode !== guard.mode)
    .map((guard) => guard.route.id);
  const crossingStarted = session.locker.crossing === null && step.state.locker.crossing !== null;
  const log = describeTurn({
    turn,
    before: session.objective,
    after: objective,
    observations: step.state.readings,
    identified,
    command,
    hiddenBefore: session.actor.hidden,
    hiddenAfter: step.state.actor.hidden,
    crossingStarted,
    crossingGuardId: crossingStarted ? step.state.locker.crossing!.guardId : null
  });
  return {
    turn,
    actor: step.state.actor,
    guards,
    readings: step.state.readings,
    objective,
    log: [...session.log, ...log].slice(-24),
    locker: step.state.locker,
    plan: step.state.plan
  };
}
