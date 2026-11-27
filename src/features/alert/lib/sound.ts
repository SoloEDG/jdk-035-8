import { cellKey, type Cell } from "@/shared/grid";
import type { Footstep, Level } from "@/shared/world";
import { doorSideAt, isLockerCell, type LockerState } from "@/features/locker";
import { neighbors, terrainAt, terrainRules } from "@/features/map";

/**
 * 跨越柜门的声传播判定：
 * 从走廊门格进入柜内、或从柜内走到门格时，只有那一侧的门打开才允许声音通过；
 * 两侧门都关时柜内被完全隔声，只开一侧时另一侧走廊听不到柜内声响。
 */
function doorBlocks(level: Level, from: Cell, to: Cell, locker: LockerState): boolean {
  const fromLocker = isLockerCell(level, from);
  const toLocker = isLockerCell(level, to);
  const fromSide = doorSideAt(level, from);
  const toSide = doorSideAt(level, to);
  if (fromLocker && toSide !== null) return !locker.doors[toSide];
  if (toLocker && fromSide !== null) return !locker.doors[fromSide];
  return false;
}

export function soundField(level: Level, origin: Footstep, locker: LockerState) {
  const best = new Map<string, number>([[cellKey(origin.cell), origin.volume]]);
  const queue: Cell[] = [origin.cell];
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    const volume = best.get(cellKey(cell)) ?? 0;
    for (const neighbor of neighbors(level, cell)) {
      if (doorBlocks(level, cell, neighbor, locker)) continue;
      const nextVolume = volume - terrainRules[terrainAt(level, neighbor)].dampening;
      const key = cellKey(neighbor);
      if (nextVolume <= (best.get(key) ?? 0)) continue;
      best.set(key, nextVolume);
      queue.push(neighbor);
    }
  }
  return best;
}
