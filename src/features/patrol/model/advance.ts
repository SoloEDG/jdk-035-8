import { cellKey, facingBetween, sameCell, type Direction } from "@/shared/grid";
import type { GuardPerception, Level } from "@/shared/world";
import { beginCrossing, continueCrossing, isLockerCell, type LockerState } from "@/features/locker";
import type { Guard } from "./guards";
import { nextStep } from "../lib/path";

const sweep: readonly Direction[] = ["north", "east", "south", "west"];

export interface AdvanceOutcome {
  readonly guards: readonly Guard[];
  readonly locker: LockerState;
}

function advanceOne(
  level: Level,
  guard: Guard,
  occupied: Set<string>,
  locker: LockerState,
  blocked: ReadonlySet<string>
): { guard: Guard; locker: LockerState } {
  // 已开始的穿柜动作优先结算：守卫必须走完，不受巡逻目标变更影响。
  const crossingStep = continueCrossing(level, locker, guard.route.id, occupied);
  if (crossingStep) {
    const next: Guard = { ...guard, cell: crossingStep.cell, facing: crossingStep.facing };
    return { guard: next, locker: { ...locker, crossing: crossingStep.crossing } };
  }

  if (guard.mode === "search") {
    const facing = sweep[(sweep.indexOf(guard.facing) + 1) % sweep.length];
    if (guard.searchLeft > 1) return { guard: { ...guard, facing, searchLeft: guard.searchLeft - 1 }, locker };
    return { guard: { ...guard, mode: "return", facing, target: null, searchLeft: 0 }, locker };
  }
  const patrolling = guard.mode === "patrol";
  const investigating = guard.mode === "investigate";
  const destination = (investigating ? guard.target : guard.route.points[guard.nextPoint]) ?? guard.cell;
  const cell = nextStep(level, guard.cell, destination, occupied, locker, blocked);
  const facing = sameCell(guard.cell, cell) ? guard.facing : facingBetween(guard.cell, cell);
  // 踏入柜内过渡格：开启一次完整的穿柜动作（本回合进入，下回合从另一侧走出）。
  if (isLockerCell(level, cell)) {
    const crossing = beginCrossing(level, guard.route.id, guard.cell);
    return { guard: { ...guard, cell, facing }, locker: { ...locker, crossing } };
  }
  if (!sameCell(cell, destination)) return { guard: { ...guard, cell, facing }, locker };
  if (investigating) return { guard: { ...guard, cell, facing, mode: "search", searchLeft: 2 }, locker };
  return {
    guard: { ...guard, cell, facing, mode: "patrol", nextPoint: (guard.nextPoint + 1) % guard.route.points.length,
      target: patrolling ? guard.target : null },
    locker
  };
}

export function advanceGuards(
  level: Level,
  guards: readonly Guard[],
  locker: LockerState,
  blocked: ReadonlySet<string> = new Set()
): AdvanceOutcome {
  const occupied = new Set(guards.map((guard) => cellKey(guard.cell)));
  let state = locker;
  const nextGuards = guards.map((guard) => {
    occupied.delete(cellKey(guard.cell));
    const result = advanceOne(level, guard, occupied, state, blocked);
    state = result.locker;
    occupied.add(cellKey(result.guard.cell));
    return result.guard;
  });
  return { guards: nextGuards, locker: state };
}

export function respondToClues(guards: readonly Guard[], readings: readonly GuardPerception[]): Guard[] {
  return guards.map((guard) => {
    const clue = readings.find((reading) => reading.id === guard.route.id)?.clue;
    if (!clue || (guard.mode === "search" && sameCell(guard.cell, clue.cell))) return guard;
    return { ...guard, mode: "investigate", target: clue.cell, searchLeft: 0 };
  });
}
