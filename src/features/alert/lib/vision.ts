import { directions, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Level } from "@/shared/world";
import { terrainAt, terrainRules } from "@/features/map";
import { isLockerCell } from "@/features/locker";

function occluded(level: Level, start: Cell, end: Cell) {
  let { x, y } = start;
  const dx = Math.abs(end.x - x);
  const dy = Math.abs(end.y - y);
  const sx = Math.sign(end.x - x);
  const sy = Math.sign(end.y - y);
  let crossedX = 0;
  let crossedY = 0;
  const opaque = (px: number, py: number) => terrainRules[terrainAt(level, { x: px, y: py })].opaque;
  while (!sameCell({ x, y }, end)) {
    const comparison = (1 + 2 * crossedX) * dy - (1 + 2 * crossedY) * dx;
    if (comparison === 0) {
      if (opaque(x + sx, y) || opaque(x, y + sy)) return true;
      x += sx;
      y += sy;
      crossedX++;
      crossedY++;
    } else if (comparison < 0) {
      x += sx;
      crossedX++;
    } else {
      y += sy;
      crossedY++;
    }
    if (opaque(x, y)) return true;
  }
  return false;
}

export function canSee(level: Level, origin: Cell, facing: Direction, target: Cell, hidden = false) {
  // 藏身于柜内过渡格的玩家在任何视线条件下都不会被看见。
  if (hidden && isLockerCell(level, target)) return false;
  const facingVector = directions[facing];
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const forward = dx * facingVector.x + dy * facingVector.y;
  const side = dx * facingVector.y - dy * facingVector.x;
  return forward > 0 && Math.abs(side) <= forward && dx ** 2 + dy ** 2 <= 25
    && !occluded(level, origin, target);
}
