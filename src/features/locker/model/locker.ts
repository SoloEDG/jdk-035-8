import { cellKey, facingBetween, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Level, LockerDoors, LockerSide } from "@/shared/world";
import { oppositeSide } from "@/shared/world";
import { isWalkable } from "@/features/map";

/** 柜门开关状态与守卫穿柜进度。 */
export interface LockerState {
  readonly doors: LockerDoors;
  /** 正在进行的穿柜动作；null 表示当前没有守卫穿行。 */
  readonly crossing: LockerCrossing | null;
}

export interface LockerCrossing {
  readonly guardId: string;
  /** 穿柜入口侧（守卫从哪扇门进入）。 */
  readonly enter: LockerSide;
  /** 穿柜出口侧。 */
  readonly exit: LockerSide;
  /** 1=守卫已占据柜内过渡格，2=已迈到出口侧门格，随即结束。 */
  readonly stage: 1 | 2;
}

export interface CrossingStep {
  readonly cell: Cell;
  readonly facing: Direction;
  readonly crossing: LockerCrossing | null;
}

export function createLockerState(): LockerState {
  return { doors: { north: false, south: false }, crossing: null };
}

export function isLockerCell(level: Level, cell: Cell): boolean {
  return sameCell(level.locker.cell, cell);
}

/** 若该格是某扇门对应的走廊门格，返回其侧别。 */
export function doorSideAt(level: Level, cell: Cell): LockerSide | null {
  if (sameCell(level.locker.doors.north, cell)) return "north";
  if (sameCell(level.locker.doors.south, cell)) return "south";
  return null;
}

function orthogonallyAdjacent(first: Cell, second: Cell): boolean {
  const dx = Math.abs(first.x - second.x);
  const dy = Math.abs(first.y - second.y);
  return dx + dy === 1;
}

/**
 * 玩家能否操作指定侧的门：藏在柜内可操作任意一侧；
 * 在走廊里需站在该门格上，或与该门格正交相邻（隔着门也能伸手扳动）。
 */
export function canReachDoor(level: Level, cell: Cell, hidden: boolean, side: LockerSide): boolean {
  if (hidden) return isLockerCell(level, cell);
  const doorCell = level.locker.doors[side];
  return sameCell(cell, doorCell) || orthogonallyAdjacent(cell, doorCell);
}

/** 玩家能否从所在走廊格钻入柜内：站在打开的门旁，且没有守卫正在穿柜。 */
export function canEnterLocker(level: Level, cell: Cell, state: LockerState): boolean {
  const side = doorSideAt(level, cell);
  return side !== null && state.doors[side] && state.crossing === null;
}

/** 玩家能否从柜内从指定侧离开：该侧门打开且门格可通行。 */
export function canLeaveLocker(level: Level, state: LockerState, side: LockerSide): boolean {
  return state.doors[side] && isWalkable(level, level.locker.doors[side]);
}

/** 穿柜进行中时，入口与出口两侧的门都被锁住，任何人不能再扳动。 */
export function canToggleDoor(state: LockerState, side: LockerSide): boolean {
  const crossing = state.crossing;
  if (!crossing) return true;
  return side !== crossing.enter && side !== crossing.exit;
}

export function toggleDoor(state: LockerState, side: LockerSide): LockerState {
  if (!canToggleDoor(state, side)) return state;
  return { ...state, doors: { ...state.doors, [side]: !state.doors[side] } };
}

/** 两扇门都关上时，柜内过渡格对守卫寻路封闭。 */
export function lockerBlocks(state: LockerState): boolean {
  return !state.doors.north && !state.doors.south;
}

/** 守卫寻路视角下某格是否可踏入（柜门会封锁门格与柜内格）。 */
export function guardPassable(level: Level, cell: Cell, state: LockerState): boolean {
  if (!isWalkable(level, cell)) return false;
  if (isLockerCell(level, cell)) return !lockerBlocks(state);
  const side = doorSideAt(level, cell);
  return side === null || state.doors[side];
}

/**
 * 推进一个已经开始的穿柜动作。动作一旦开始就必须走完，
 * 即使玩家随后把两侧门都关上；返回 null 表示该守卫当前没有穿柜任务。
 */
export function continueCrossing(
  level: Level,
  state: LockerState,
  guardId: string,
  occupied: Set<string>
): CrossingStep | null {
  const crossing = state.crossing;
  if (!crossing || crossing.guardId !== guardId) return null;

  if (crossing.stage === 1) {
    const target = level.locker.doors[crossing.exit];
    const facing = facingBetween(level.locker.cell, target);
    // 出口门格被占时，守卫在柜内等待，但穿柜动作不取消。
    if (occupied.has(cellKey(target))) {
      return { cell: level.locker.cell, facing, crossing };
    }
    // 迈到出口侧门格，穿柜动作完成并释放柜门。
    return { cell: target, facing, crossing: null };
  }

  // stage 2 是完成态，记录已在 stage 1 清空，理论上不可达。
  return null;
}

/** 守卫从门格踏入柜内时开启穿柜记录。 */
export function beginCrossing(level: Level, guardId: string, entranceDoorCell: Cell): LockerCrossing {
  const enter = doorSideAt(level, entranceDoorCell);
  if (enter === null) throw new Error("Guard entered locker without a door side");
  return { guardId, enter, exit: oppositeSide(enter), stage: 1 };
}
