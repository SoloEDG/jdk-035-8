/* 守卫寻路集成：双门开时 A* 会借道柜子跨区，双门关时找不到穿柜路径。 */
import assert from "node:assert/strict";
import { archive } from "@/features/map";
import { createLockerState, guardPassable } from "@/features/locker";
import { nextStep } from "@/features/patrol/lib/path";

const L = archive.locker;
const occupied = new Set<string>();

// 守卫在下区 (9,6)，目标在上区 (9,2)，双门开
const open = { doors: { north: true, south: true }, crossing: null };
const from = { x: 9, y: 6 };
const to = { x: 9, y: 2 };
let cur = from;
const path: string[] = [];
for (let i = 0; i < 12; i++) {
  const next = nextStep(archive, cur, to, occupied, open);
  path.push(`${next.x},${next.y}`);
  if (next.x === to.x && next.y === to.y) break;
  cur = next;
}
console.log("双门开时守卫路径:", path.join(" → "));
assert.ok(path.some((p) => p === `${L.cell.x},${L.cell.y}`), "路径应经过柜内过渡格");
assert.ok(path.includes(`${L.doors.north.x},${L.doors.north.y}`), "路径应经过北门格");

// 双门关闭：柜内格与门格都不可通行，守卫无法跨区
const closed = createLockerState();
assert.equal(guardPassable(archive, L.cell, closed), false);
const stuck = nextStep(archive, from, to, occupied, closed);
console.log("双门关时守卫下一步:", `${stuck.x},${stuck.y}`, "(原地不动表示无可达路径)");
assert.equal(stuck.x, from.x);
assert.equal(stuck.y, from.y);

console.log("\n守卫寻路集成断言通过。");
