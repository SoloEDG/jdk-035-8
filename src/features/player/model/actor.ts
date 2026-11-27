import { addCell, directions, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Command, Footstep, Level, LockerSide, Stance } from "@/shared/world";
import { isWalkable, terrainAt, terrainRules } from "@/features/map";
import {
  canEnterLocker,
  canLeaveLocker,
  canReachDoor,
  canToggleDoor,
  doorSideAt,
  isLockerCell,
  toggleDoor,
  type LockerState
} from "@/features/locker";
import { stances } from "./stances";

export interface Actor {
  readonly cell: Cell;
  readonly facing: Direction;
  readonly stance: Stance;
  /** 玩家是否藏身于柜内过渡格。 */
  readonly hidden: boolean;
}

export interface HidePlan {
  readonly exit: LockerSide;
  readonly cover: Cell;
}

export interface Movement {
  readonly actor: Actor;
  readonly crossed: readonly Cell[];
  readonly footsteps: readonly Footstep[];
  readonly locker: LockerState;
  readonly plan: HidePlan | null;
}

export function createActor(start: Cell): Actor {
  return { cell: start, facing: "east", stance: "crouch", hidden: false };
}

/** 普通地面移动（藏在柜内时禁止走动，只能等待或离开）。 */
function resolveMove(
  level: Level,
  actor: Actor,
  direction: Direction,
  occupied: readonly Cell[],
  locker: LockerState
): Movement | null {
  if (actor.hidden) return null;
  const stance = stances[actor.stance];
  const crossed: Cell[] = [];
  const footsteps: Footstep[] = [];
  let cell = actor.cell;
  for (let step = 0; step < stance.stride; step++) {
    const next = addCell(cell, directions[direction]);
    if (!isWalkable(level, next)) break;
    // 柜内格不能用普通移动踏入，必须走“钻入”指令。
    if (isLockerCell(level, next)) break;
    // 关闭的门格不可穿过；打开的门格视为普通走廊格。
    const door = doorSideAt(level, next);
    if (door !== null && !locker.doors[door]) break;
    cell = next;
    crossed.push(cell);
    const volume = Math.max(0, stance.volume + terrainRules[terrainAt(level, cell)].noise);
    if (volume > 0) footsteps.push({ cell, volume });
    if (occupied.some((position) => sameCell(position, cell))) break;
  }
  if (!crossed.length) return null;
  return { actor: { ...actor, cell, facing: direction, hidden: false }, crossed, footsteps, locker, plan: null };
}

function resolveToggle(level: Level, actor: Actor, locker: LockerState, side: LockerSide): Movement | null {
  // 柜内玩家可扳动任意一侧；走廊玩家站在门格上或与门格正交相邻即可操作。
  const reachable = canReachDoor(level, actor.cell, actor.hidden, side);
  if (!reachable || !canToggleDoor(locker, side)) return null;
  const next = toggleDoor(locker, side);
  if (next === locker) return null;
  // 柜门动作无声、不位移、不留足迹。
  return { actor, crossed: [], footsteps: [], locker: next, plan: null };
}

function resolveHide(
  level: Level,
  actor: Actor,
  exit: LockerSide,
  cover: Cell,
  occupied: readonly Cell[],
  locker: LockerState
): Movement | null {
  if (actor.hidden || !canEnterLocker(level, actor.cell, locker)) return null;
  if (occupied.some((position) => sameCell(position, level.locker.cell))) return null;
  const plan: HidePlan = { exit, cover };
  // 钻入柜内过渡格；无声、不留足迹。
  return {
    actor: { ...actor, cell: level.locker.cell, hidden: true },
    crossed: [level.locker.cell],
    footsteps: [],
    locker,
    plan
  };
}

function resolveLeave(
  level: Level,
  actor: Actor,
  side: LockerSide,
  occupied: readonly Cell[],
  locker: LockerState
): Movement | null {
  if (!actor.hidden || !canLeaveLocker(level, locker, side)) return null;
  const target = level.locker.doors[side];
  if (occupied.some((position) => sameCell(position, target))) return null;
  return {
    actor: { ...actor, cell: target, facing: side, hidden: false },
    crossed: [target],
    footsteps: [],
    locker,
    plan: null
  };
}

export function resolveCommand(
  level: Level,
  actor: Actor,
  command: Command,
  occupied: readonly Cell[],
  locker: LockerState
): Movement | null {
  switch (command.type) {
    case "wait":
      return { actor, crossed: [], footsteps: [], locker, plan: null };
    case "move":
      return resolveMove(level, actor, command.direction, occupied, locker);
    case "toggleDoor":
      return resolveToggle(level, actor, locker, command.side);
    case "hide":
      return resolveHide(level, actor, command.exit, command.cover, occupied, locker);
    case "leave":
      return resolveLeave(level, actor, command.side, occupied, locker);
    default:
      return null;
  }
}
