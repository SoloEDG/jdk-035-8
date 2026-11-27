import { Path } from "rot-js";
import { cellKey, sameCell, type Cell } from "@/shared/grid";
import type { Level } from "@/shared/world";
import { guardPassable, type LockerState } from "@/features/locker";

export function nextStep(
  level: Level,
  from: Cell,
  to: Cell,
  occupied: Set<string>,
  locker: LockerState,
  blocked: ReadonlySet<string> = new Set()
): Cell {
  if (sameCell(from, to) || occupied.has(cellKey(to))) return from;
  const path: Cell[] = [];
  const finder = new Path.AStar(to.x, to.y, (x, y) => {
    const cell = { x, y };
    return guardPassable(level, cell, locker)
      && !occupied.has(cellKey(cell))
      && !blocked.has(cellKey(cell));
  }, { topology: 4 });
  finder.compute(from.x, from.y, (x, y) => path.push({ x, y }));
  return path[1] ?? from;
}
