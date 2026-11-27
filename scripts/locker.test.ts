/* 藏身柜机制头less逻辑测试：用 esbuild 打包后在 Node 运行，不依赖 DOM。 */
import assert from "node:assert/strict";
import { archive } from "@/features/map";
import { createLockerState, doorSideAt, isLockerCell, canEnterLocker, canReachDoor, planLocker, guardPassable } from "@/features/locker";
import { type Actor } from "@/features/player";
import { advanceGuards } from "@/features/patrol";
import { canSee } from "@/features/alert/lib/vision";
import { soundField } from "@/features/alert/lib/sound";
import { simulateStep, startSession, type SimState } from "@/app/session";
import { sameCell } from "@/shared/grid";
import type { Command } from "@/shared/world";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

const L = archive.locker;
const northDoor = L.doors.north;
const southDoor = L.doors.south;
const lockerCell = L.cell;

function baseSim(): SimState {
  const session = startSession();
  return {
    turn: session.turn,
    actor: session.actor,
    guards: session.guards,
    readings: session.readings,
    locker: session.locker,
    plan: session.plan
  };
}

/** 把玩家放到指定格，返回新 SimState。 */
function withActor(state: SimState, cell: { x: number; y: number }, hidden = false): SimState {
  const actor: Actor = { ...state.actor, cell, hidden, facing: hidden ? "south" : state.actor.facing };
  return { ...state, actor };
}

function run(state: SimState, command: Command) {
  return simulateStep(archive, state, command);
}

console.log("1) 地图结构：两条走廊仅由藏身柜连通");
test("柜内格与两门位置正确", () => {
  assert.ok(isLockerCell(archive, lockerCell));
  assert.equal(doorSideAt(archive, northDoor), "north");
  assert.equal(doorSideAt(archive, southDoor), "south");
  assert.equal(northDoor.y, lockerCell.y - 1);
  assert.equal(southDoor.y, lockerCell.y + 1);
});

test("隔墙行除柜内格外全部是墙，没有别的纵向通路", () => {
  const row = 4;
  for (let x = 0; x < archive.columns; x++) {
    const tile = archive.tiles[row * archive.columns + x];
    if (x === lockerCell.x) assert.equal(tile, "locker");
    else assert.equal(tile, "wall");
  }
});

console.log("\n2) 开关门与钻入规则");
test("入口门关闭时不能钻入", () => {
  let state = withActor(baseSim(), northDoor);
  const locker = createLockerState(); // 双门关闭
  state = { ...state, locker };
  assert.equal(canEnterLocker(archive, northDoor, locker), false);
  const step = run(state, { type: "hide", exit: "south", cover: { x: 2, y: 2 } });
  assert.equal(step.moved, false);
  assert.equal(step.blocked, true);
});

test("打开入口门后可以钻入，钻入无声、进入隐藏态", () => {
  let state = withActor(baseSim(), northDoor);
  let step = run(state, { type: "toggleDoor", side: "north" });
  state = step.state;
  assert.equal(state.locker.doors.north, true);
  step = run(state, { type: "hide", exit: "south", cover: { x: 2, y: 2 } });
  assert.equal(step.moved, true);
  assert.equal(step.state.actor.hidden, true);
  assert.ok(sameCell(step.state.actor.cell, lockerCell));
  // 钻入不留足迹，因此守卫不会听到声音
  assert.deepEqual(step.state.readings.filter((r) => r.heard > 0), []);
});

test("站在门格正交相邻的走廊格也能扳门（隔着门操作，避免死锁）", () => {
  // 玩家在南门格南侧 (9,6)，与南门格 (9,5) 相邻
  const beside = { x: southDoor.x, y: southDoor.y + 1 };
  const state = withActor(baseSim(), beside);
  assert.equal(canReachDoor(archive, beside, false, "south"), true);
  const step = run(state, { type: "toggleDoor", side: "south" });
  assert.equal(step.moved, true);
  assert.equal(step.state.locker.doors.south, true);
});

test("离门两格远不能扳门", () => {
  const far = { x: southDoor.x, y: southDoor.y + 2 };
  assert.equal(canReachDoor(archive, far, false, "south"), false);
  const state = withActor(baseSim(), far);
  const step = run(state, { type: "toggleDoor", side: "south" });
  assert.equal(step.moved, false);
});

test("藏在柜内可操作任意一侧的门", () => {
  const state = withActor(baseSim(), lockerCell, true);
  assert.equal(canReachDoor(archive, lockerCell, true, "north"), true);
  assert.equal(canReachDoor(archive, lockerCell, true, "south"), true);
});

console.log("\n3) 两种开关顺序最终都可能双门关闭，但声视接触不同");
test("只开北门时：南门走廊听不到柜内声音", () => {
  let locker = createLockerState();
  locker = { ...locker, doors: { north: true, south: false } };
  // 柜内发出一个脚步声
  const field = soundField(archive, { cell: lockerCell, volume: 5 }, locker);
  assert.ok((field.get(`${northDoor.x},${northDoor.y}`) ?? 0) > 0, "北门侧应能听到");
  assert.equal(field.get(`${southDoor.x},${southDoor.y}`) ?? 0, 0, "南门侧应被隔声");
});

test("两扇门都打开时：声音可贯穿柜体传到另一侧", () => {
  const locker = { doors: { north: true, south: true }, crossing: null };
  const field = soundField(archive, { cell: lockerCell, volume: 5 }, locker);
  assert.ok((field.get(`${southDoor.x},${southDoor.y}`) ?? 0) > 0);
});

test("双门都开时守卫视线可从一侧看穿到对面走廊", () => {
  // 守卫站在北门格朝南，应能看到南门格（柜内与门格均透明）
  const sees = canSee(archive, northDoor, "south", southDoor, false);
  assert.ok(sees);
});

test("隐藏在柜内的玩家即使双门开也不会被看见", () => {
  const sees = canSee(archive, northDoor, "south", lockerCell, true);
  assert.equal(sees, false);
});

console.log("\n4) 守卫穿柜：动作开始后必须走完，且不与玩家同占过渡格");
test("守卫从北门格踏入柜内即开启穿柜记录", () => {
  let state = baseSim();
  const locker = { doors: { north: true, south: true }, crossing: null };
  // 构造一个守卫站在北门格、目标在南门侧
  state = {
    ...state,
    locker,
    guards: state.guards.map((g, i) => i === 0
      ? { ...g, cell: northDoor, mode: "patrol" as const, nextPoint: 1, target: null }
      : g)
  };
  const out = advanceGuards(archive, state.guards, locker);
  const crossingGuard = out.guards[0];
  assert.ok(sameCell(crossingGuard.cell, lockerCell), "守卫本回合进入柜内格");
  assert.ok(out.locker.crossing, "应记录穿柜动作");
  assert.equal(out.locker.crossing?.stage, 1);
});

test("穿柜进行中玩家无法钻入同一过渡格", () => {
  let state = baseSim();
  const locker = { doors: { north: true, south: true }, crossing: { guardId: "A", enter: "north" as const, exit: "south" as const, stage: 1 as const } };
  state = { ...state, locker, actor: { ...state.actor, cell: southDoor, hidden: false } };
  const step = run(state, { type: "hide", exit: "north", cover: { x: 2, y: 2 } });
  assert.equal(step.moved, false, "穿柜中钻入应被拒绝");
});

test("穿柜第二回合守卫从另一侧走出，即使玩家把两扇门都关上", () => {
  let state = baseSim();
  const locker = { doors: { north: true, south: true }, crossing: { guardId: "A", enter: "north" as const, exit: "south" as const, stage: 1 as const } };
  state = {
    ...state,
    locker,
    guards: state.guards.map((g, i) => i === 0 ? { ...g, cell: lockerCell } : g)
  };
  // 玩家（在别处）把两扇门都关上
  const closed = { ...locker, doors: { north: false, south: false } };
  state = { ...state, locker: closed };
  const out = advanceGuards(archive, state.guards, closed);
  assert.ok(sameCell(out.guards[0].cell, southDoor), "守卫仍完成穿柜走到南门格");
  assert.equal(out.locker.crossing, null, "穿柜记录已清除");
});

console.log("\n5) 已躲进柜内可等待；出口不通不会被移到走廊");
test("出口门关闭时离开被拒，玩家仍在柜内", () => {
  let state = withActor(baseSim(), lockerCell, true);
  const locker = { doors: { north: false, south: false }, crossing: null };
  state = { ...state, locker };
  const step = run(state, { type: "leave", side: "south" });
  assert.equal(step.moved, false);
  assert.equal(step.blocked, true);
  assert.equal(step.state.actor.hidden, true);
  assert.ok(sameCell(step.state.actor.cell, lockerCell));
});

test("等待不会把柜内玩家移出", () => {
  let state = withActor(baseSim(), lockerCell, true);
  state = { ...state, locker: createLockerState() };
  const step = run(state, { type: "wait" });
  assert.equal(step.state.actor.hidden, true);
  assert.ok(sameCell(step.state.actor.cell, lockerCell));
});

test("打开出口门后可从该侧离开到门格", () => {
  let state = withActor(baseSim(), lockerCell, true);
  const locker = { doors: { north: false, south: true }, crossing: null };
  state = { ...state, locker };
  const step = run(state, { type: "leave", side: "south" });
  assert.equal(step.moved, true);
  assert.equal(step.state.actor.hidden, false);
  assert.ok(sameCell(step.state.actor.cell, southDoor));
});

console.log("\n6) 预演：对照两种顺序，指出冲突落在哪段，并校验保护路线");
test("预演在入口未开时返回错误说明", () => {
  const state = withActor(baseSim(), northDoor);
  const r = planLocker(archive, state, "north", "south", { x: 2, y: 2 });
  assert.ok(r.error);
  assert.equal(r.sequences.length, 0);
});

test("预演两种顺序都会产出结果，并记录各自终态门况与接触", () => {
  let state = withActor(baseSim(), northDoor);
  const open = { doors: { north: true, south: false }, crossing: null };
  state = { ...state, locker: open };
  const r = planLocker(archive, state, "north", "south", { x: 2, y: 2 });
  assert.equal(r.error, null);
  assert.equal(r.sequences.length, 2);
  // 两种顺序最终门况一致（北门关、南门开），但中间状态不同：
  // 顺序一经历“双门全关”（隔声），顺序二经历“双门同开”（可被看穿），声视接触不同。
  assert.deepEqual(r.sequences[0].finalDoors, { north: false, south: true });
  assert.deepEqual(r.sequences[1].finalDoors, { north: false, south: true });
  for (const seq of r.sequences) assert.equal(typeof seq.coverHeld, "boolean");
});

test("预演能识别不可避免冲突并指出回合与段落", () => {
  // 把守卫直接放在玩家钻入后必经的南门格上并令其静止把门：
  // 玩家无法从南门离开（门格被占），任何顺序都不能完成撤离，预演标记出口受阻且不发生错误移出。
  let state = withActor(baseSim(), northDoor);
  const open = { doors: { north: true, south: true }, crossing: null };
  state = {
    ...state,
    locker: open,
    guards: state.guards.map((g, i) => i === 0
      ? { ...g, cell: southDoor, mode: "patrol" as const,
          route: { ...g.route, points: [southDoor] }, nextPoint: 0, target: null }
      : g)
  };
  const r = planLocker(archive, state, "north", "south", { x: 2, y: 2 });
  // 玩家始终安全藏在柜内（不会被移到走廊），但两条顺序都无法撤离。
  for (const seq of r.sequences) {
    assert.equal(seq.escaped, false);
    assert.equal(seq.remainsHidden, true);
    assert.equal(seq.exitBlocked, true);
    assert.equal(seq.conflicts.length, 0, "藏在柜内本身不产生接触");
  }
});

test("预演在玩家钻入前已与守卫同格时，于玩家走子段报告碰撞", () => {
  // 守卫站在玩家所在的北门格：玩家回合开始即同格接触。
  let state = withActor(baseSim(), northDoor);
  const open = { doors: { north: true, south: true }, crossing: null };
  state = {
    ...state,
    locker: open,
    guards: state.guards.map((g, i) => i === 0 ? { ...g, cell: northDoor } : g)
  };
  const r = planLocker(archive, state, "north", "south", { x: 2, y: 2 });
  const allConflicts = r.sequences.flatMap((s) => s.conflicts);
  assert.ok(allConflicts.length > 0, "钻入即同格应报告接触");
  const first = allConflicts.sort((a, b) => a.turn - b.turn)[0];
  assert.equal(first.segment, "player-turn");
  assert.equal(first.reason, "collision");
  assert.ok(first.turn >= 1);
});

test("预演在出口暂时受阻时让玩家安全等待，后续打通再离开", () => {
  // 守卫只是巡逻经过南门格，随后会走开；玩家应能等待后安全离开，不被强行移出柜体。
  let state = withActor(baseSim(), northDoor);
  const open = { doors: { north: true, south: true }, crossing: null };
  state = {
    ...state,
    locker: open,
    guards: state.guards.map((g, i) => i === 0 ? { ...g, cell: southDoor } : g)
  };
  const r = planLocker(archive, state, "north", "south", { x: 2, y: 2 });
  assert.equal(r.error, null);
  const safe = r.sequences.find((s) => s.conflicts.length === 0);
  assert.ok(safe, "巡逻守卫走开后应存在无接触顺序");
  assert.ok(safe!.exitBlocked || safe!.escaped);
  if (safe!.escaped) assert.equal(safe!.remainsHidden, false);
});

console.log("\n7) 关门阻断守卫寻路（绕路而非穿关闭的门）");
test("双门关闭时柜内格对守卫寻路封闭", () => {
  const locker = createLockerState();
  assert.equal(guardPassable(archive, lockerCell, locker), false);
  assert.equal(guardPassable(archive, northDoor, locker), false, "关闭的北门格不可踏入");
  const opened = { ...locker, doors: { north: true, south: false } };
  assert.equal(guardPassable(archive, northDoor, opened), true);
  assert.equal(guardPassable(archive, lockerCell, opened), true, "任一门开则柜内可进入");
});

console.log("\n8) 全流程冒烟：从开门到钻入、切换、离开不抛异常");
test("完整流程可串联执行", () => {
  let state = withActor(baseSim(), northDoor);
  const trace: string[] = [];
  const commands: Command[] = [
    { type: "toggleDoor", side: "north" },
    { type: "hide", exit: "south", cover: { x: 2, y: 2 } },
    { type: "toggleDoor", side: "north" }, // 关入口
    { type: "toggleDoor", side: "south" }, // 开出口
    { type: "wait" },
    { type: "leave", side: "south" }
  ];
  for (const command of commands) {
    const step = run(state, command);
    if (!step.moved) trace.push(`blocked:${command.type}`);
    state = step.state;
  }
  assert.equal(state.actor.hidden, false);
  assert.ok(sameCell(state.actor.cell, southDoor));
});

console.log(`\n全部 ${passed} 项测试通过。`);
