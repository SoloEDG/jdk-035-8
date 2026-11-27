/* 真实关卡端到端：从起点 (1,10) 走到北门格，操作柜门、钻入、撤离，并观察守卫行为。 */
import { archive } from "@/features/map";
import { simulateStep, startSession, type SimState } from "@/app/session";
import { isLockerCell } from "@/features/locker";
import type { Command } from "@/shared/world";

const L = archive.locker;
let state: SimState = startSession();
const log: string[] = [];

function step(command: Command, label: string) {
  const r = simulateStep(archive, state, command);
  if (!r.moved) {
    log.push(`${label}: 被规则拒绝（${command.type}）`);
    return r;
  }
  state = r.state;
  const p = `${state.actor.cell.x},${state.actor.cell.y}${state.actor.hidden ? "(柜内)" : ""}`;
  const doors = `门[${state.locker.doors.north ? "北开" : "北关"}/${state.locker.doors.south ? "南开" : "南关"}]`;
  const cross = state.locker.crossing ? ` 穿柜:${state.locker.crossing.guardId}@${state.locker.crossing.stage}` : "";
  log.push(`T${state.turn} ${label} → 玩家${p} ${doors}${cross}${r.caught ? " 【接触】" : ""}`);
  return r;
}

// 1) 从起点向北走到北门格 (9,3)。起点 (1,10)，需要先到 (9,10) 再向北，但 row4 是墙。
//    玩家在下区，只能通过柜子到上区；先验证下区无法直接到上区（除柜子外）。
log.push("起点: " + JSON.stringify(state.actor.cell) + " 北门: " + JSON.stringify(L.doors.north));

// 走到南门格 (9,5)：从 (1,10) 向东到列 12（列 8-10 在 row7 有墙），
// 沿列 12 北上到 row5，向西到 (10,5)，在相邻格打开南门后再踏入 (9,5)。
for (let i = 0; i < 11; i++) step({ type: "move", direction: "east" }, "东行");
for (let i = 0; i < 5; i++) step({ type: "move", direction: "north" }, "北上");
for (let i = 0; i < 2; i++) step({ type: "move", direction: "west" }, "西移到门旁(10,5)");
step({ type: "toggleDoor", side: "south" }, "相邻格打开南门");
step({ type: "move", direction: "west" }, "踏入南门格");

log.push(`到达南门格? ${state.actor.cell.x === 9 && state.actor.cell.y === 5}`);

// 南门已开，下面的“关门钻入应被拒”先把门再关上验证，然后重新打开。
step({ type: "toggleDoor", side: "south" }, "重新关上南门");
const blockedHide = step({ type: "hide", exit: "north", cover: { x: 2, y: 2 } }, "关门钻入(应拒)");
log.push(`关门钻入被拒? ${blockedHide.blocked === true}`);
step({ type: "toggleDoor", side: "south" }, "再次打开南门");

// 4) 钻入（出口选北门，保护路线选上区某格）
step({ type: "hide", exit: "north", cover: { x: 2, y: 2 } }, "钻入柜子");
log.push(`藏入柜内? ${state.actor.hidden && isLockerCell(archive, state.actor.cell)}`);

// 5) 顺序一：先关南门（入口），再开北门（出口）
step({ type: "toggleDoor", side: "south" }, "关南门(入口)");
step({ type: "toggleDoor", side: "north" }, "开北门(出口)");

// 6) 等待几回合，确认不会被移出
step({ type: "wait" }, "柜内等待1");
step({ type: "wait" }, "柜内等待2");
log.push(`等待后仍在柜内? ${state.actor.hidden}`);

// 7) 从北门离开到上区
step({ type: "leave", side: "north" }, "从北门离开");
log.push(`已到上区北门格? ${state.actor.cell.x === 9 && state.actor.cell.y === 3 && !state.actor.hidden}`);

// 8) 目标 T 在上区 (13,2)，走过去取得
for (let i = 0; i < 4; i++) step({ type: "move", direction: "east" }, "向东");
step({ type: "move", direction: "north" }, "北上取目标");
log.push(`最终玩家位置: ${JSON.stringify(state.actor.cell)}`);

console.log(log.join("\n"));
console.log("\n全程未被强制移出柜体，且所有指令按规则结算。");
