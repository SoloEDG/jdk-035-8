import { sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Command, Level, LockerSide } from "@/shared/world";
import { canEnterLocker, isLockerCell } from "./locker";
import { canSee } from "@/features/alert/lib/vision";
import { simulateStep, type SimState, type SimStep } from "@/app/session";

export interface RehearsalConflict {
  /** 冲突发生在第几个推演回合（从 1 开始）。 */
  readonly turn: number;
  /** 玩家主动走子阶段，或随后的守卫推进阶段。 */
  readonly segment: "player-turn" | "guard-turn";
  /** 发生接触的格子。 */
  readonly cell: Cell;
  /** 接触的守卫编号（视野拉满时可能为空）。 */
  readonly guardId: string | null;
  /** 触发原因：同格接触 / 视野暴露。 */
  readonly reason: "collision" | "exposure";
}

export interface RehearsalSequence {
  /** 钻入后的开关顺序标识。 */
  readonly id: "close-entrance-first" | "open-exit-first";
  readonly label: string;
  /** 该顺序每一步的指令（钻入之后）。 */
  readonly commands: readonly Command[];
  /** 最终两侧门是否都关闭（两种顺序都可能以双门关闭收尾，但声视接触不同）。 */
  readonly finalDoors: LockerDoors;
  /** 最终是否成功从选定出口离开。 */
  readonly escaped: boolean;
  /** 出口是否被堵（守卫占据门格 / 门未开）；玩家仍留在柜内等待，不会被移到走廊。 */
  readonly exitBlocked: boolean;
  /** 沿途发生的全部接触，按回合排序。 */
  readonly conflicts: readonly RehearsalConflict[];
  /** 推演结束时玩家是否仍藏在柜内。 */
  readonly remainsHidden: boolean;
  /** 要保护的路线在本顺序推演中是否始终未进入任何守卫视野。 */
  readonly coverHeld: boolean;
}

export interface Rehearsal {
  /** 钻入入口侧。 */
  readonly entrance: LockerSide;
  /** 玩家选定的出口侧。 */
  readonly exit: LockerSide;
  /** 玩家要保护的未暴露路线。 */
  readonly cover: Cell;
  /** 两种开关顺序的对照结果。 */
  readonly sequences: readonly RehearsalSequence[];
  /** 至少存在一种可避开全部接触的顺序。 */
  readonly hasSafeSequence: boolean;
  /** 若所有顺序都会接触，指出首个冲突落在哪段。 */
  readonly unavoidable: RehearsalConflict | null;
  /** 保护路线在全部可行顺序中是否始终未被守卫看见。 */
  readonly coverHeld: boolean;
  /** 预演前提不满足时的说明。 */
  readonly error: string | null;
}

interface LockerDoors {
  readonly north: boolean;
  readonly south: boolean;
}

/** 离开柜体后的额外观察回合数：验证守卫穿柜与等待安全性。 */
const HORIZON = 12;

function cloneSim(state: SimState): SimState {
  return {
    turn: state.turn,
    actor: { ...state.actor },
    guards: state.guards.map((guard) => ({ ...guard })),
    readings: state.readings.map((reading) => ({ ...reading })),
    locker: {
      doors: { ...state.locker.doors },
      crossing: state.locker.crossing ? { ...state.locker.crossing } : null
    },
    plan: state.plan ? { ...state.plan } : null
  };
}

function conflictFromStep(step: SimStep, turn: number): RehearsalConflict | null {
  if (!step.caught) return null;
  if (step.collisionCell) {
    const [x, y] = step.collisionCell.split(",").map(Number);
    return {
      turn,
      segment: step.collisionSegment ?? "guard-turn",
      cell: { x, y },
      guardId: step.contactGuard,
      reason: "collision"
    };
  }
  return {
    turn,
    segment: "guard-turn",
    cell: { ...step.state.actor.cell },
    guardId: null,
    reason: "exposure"
  };
}

/** 保护路线格当前是否进入任一守卫视野（柜内格不受影响）。 */
function coverExposed(level: Level, state: SimState, cover: Cell): boolean {
  return state.guards.some((guard) =>
    canSee(level, guard.cell, guard.facing as Direction, cover, false));
}

interface SequenceResult {
  readonly sequence: RehearsalSequence;
  readonly state: SimState;
}

function runSequence(
  level: Level,
  initial: SimState,
  exit: LockerSide,
  cover: Cell,
  id: RehearsalSequence["id"],
  label: string,
  postHide: readonly Command[]
): SequenceResult {
  let state = cloneSim(initial);
  const conflicts: RehearsalConflict[] = [];
  let coverHeld = true;
  let escaped = false;
  let exitBlocked = false;

  // 第一步：钻入柜内（入口门已开、无穿柜进行中，由 validate 保证）。
  const hideStep = simulateStep(level, state, { type: "hide", exit, cover });
  state = hideStep.state;
  const hideConflict = conflictFromStep(hideStep, state.turn);
  if (hideConflict) conflicts.push(hideConflict);
  if (coverExposed(level, state, cover)) coverHeld = false;

  // 依次执行开关门与离开指令。
  for (const command of postHide) {
    if (conflicts.length) break;
    const step = simulateStep(level, state, command);
    state = step.state;
    const conflict = conflictFromStep(step, state.turn);
    if (conflict) conflicts.push(conflict);
    if (step.blocked && command.type === "leave") exitBlocked = true;
    if (command.type === "leave" && step.moved && !step.state.actor.hidden) escaped = true;
    if (coverExposed(level, state, cover)) coverHeld = false;
  }

  // 离开后继续观察若干回合，覆盖守卫完成已开始的穿柜动作；
  // 若仍未离开，则验证“已躲进柜内可继续等待”，并在出口打通后重试离开，
  // 玩家始终不会因为出口不通而被移到走廊。
  for (let wait = 0; wait < HORIZON && conflicts.length === 0; wait++) {
    if (!escaped && state.actor.hidden && state.locker.doors[exit]) {
      // 出口门已开：尝试离开；门格被占时本回合留下继续等。
      const leaveStep = simulateStep(level, state, { type: "leave", side: exit });
      state = leaveStep.state;
      const leaveConflict = conflictFromStep(leaveStep, state.turn);
      if (leaveConflict) {
        conflicts.push(leaveConflict);
        break;
      }
      if (leaveStep.moved && !state.actor.hidden) {
        escaped = true;
        if (coverExposed(level, state, cover)) coverHeld = false;
        break;
      }
      if (!leaveStep.moved) exitBlocked = true;
    } else {
      const step = simulateStep(level, state, { type: "wait" });
      state = step.state;
      const conflict = conflictFromStep(step, state.turn);
      if (conflict) conflicts.push(conflict);
      if (coverExposed(level, state, cover)) coverHeld = false;
      // 尚未离开却已不在柜内，说明被异常移出柜体（规则上不应发生）。
      if (!state.actor.hidden && !escaped) exitBlocked = true;
    }
  }

  const sequence: RehearsalSequence = {
    id,
    label,
    commands: postHide,
    finalDoors: { ...state.locker.doors },
    escaped,
    exitBlocked,
    conflicts,
    remainsHidden: state.actor.hidden,
    coverHeld
  };
  return { sequence, state };
}

function validate(level: Level, state: SimState, entrance: LockerSide, exit: LockerSide, cover: Cell): string | null {
  if (state.actor.hidden) return "玩家已经藏身于柜内";
  if (!sameCell(state.actor.cell, level.locker.doors[entrance])) return "玩家没有站在入口门格上";
  if (!canEnterLocker(level, state.actor.cell, state.locker)) return "入口门尚未打开，无法钻入";
  if (state.locker.crossing) return "守卫正在穿柜，现在不能钻入";
  if (exit === entrance) return "出口不能与入口同侧";
  if (isLockerCell(level, cover)) return "保护路线不能选柜内过渡格";
  if (cover.x < 0 || cover.y < 0 || cover.x >= level.columns || cover.y >= level.rows) return "保护路线坐标无效";
  return null;
}

/**
 * 藏身柜预演：对照所有可行的开关顺序（先关入口再开出口 / 先开出口再离开），
 * 让守卫能够完成它已开始的穿柜动作，又不会与玩家占据同一过渡格。
 */
export function planLocker(
  level: Level,
  initial: SimState,
  entrance: LockerSide,
  exit: LockerSide,
  cover: Cell
): Rehearsal {
  const error = validate(level, initial, entrance, exit, cover);
  if (error) {
    return { entrance, exit, cover, sequences: [], hasSafeSequence: false, unavoidable: null, coverHeld: false, error };
  }

  // 顺序一：先关入口，再开出口，最后从出口离开。
  const closeFirst: readonly Command[] = [
    { type: "toggleDoor", side: entrance },
    { type: "toggleDoor", side: exit },
    { type: "leave", side: exit }
  ];
  // 顺序二：先开出口，再关上入口，最后从出口离开（两序最终都可能双门关闭）。
  const openFirst: readonly Command[] = [
    { type: "toggleDoor", side: exit },
    { type: "toggleDoor", side: entrance },
    { type: "leave", side: exit }
  ];

  const first = runSequence(level, initial, exit, cover, "close-entrance-first", "先关入口·再开出口", closeFirst);
  const second = runSequence(level, initial, exit, cover, "open-exit-first", "先开出口·再关入口", openFirst);
  const sequences = [first.sequence, second.sequence];

  const safe = sequences.filter((sequence) => sequence.conflicts.length === 0);
  const unavoidable = safe.length === 0
    ? sequences.flatMap((sequence) => sequence.conflicts).sort((a, b) => a.turn - b.turn)[0] ?? null
    : null;

  return {
    entrance,
    exit,
    cover,
    sequences,
    hasSafeSequence: safe.length > 0,
    unavoidable,
    coverHeld: sequences.every((sequence) => sequence.coverHeld),
    error: null
  };
}
