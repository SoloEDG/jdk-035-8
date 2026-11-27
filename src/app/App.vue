<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from "vue";
import { Aperture, RotateCcw } from "lucide-vue-next";
import { archive, MapLegend, SceneMap } from "@/features/map";
import { keyboardIntent, PlayerControls } from "@/features/player";
import { PatrolPanel } from "@/features/patrol";
import { AlertPanel, visibleCells } from "@/features/alert";
import { EventLog, MissionPanel, phaseLabels } from "@/features/mission";
import { LockerPanel, planLocker, doorSideAt, type Rehearsal } from "@/features/locker";
import type { Cell } from "@/shared/grid";
import type { Command, LockerSide, Stance } from "@/shared/world";
import { applyCommand, startSession, type SimState } from "./session";

const session = shallowRef(startSession());
const cover = shallowRef<Cell | null>(null);
const rehearsal = shallowRef<Rehearsal | null>(null);
const finished = computed(() => session.value.objective.phase === "escaped" || session.value.objective.phase === "caught");
const mapGuards = computed(() => session.value.guards.map((guard) => ({
  id: guard.route.id, cell: guard.cell, facing: guard.facing, mode: guard.mode, target: guard.target
})));
const visibility = computed(() => visibleCells(archive, mapGuards.value));
const simState = computed<SimState>(() => ({
  turn: session.value.turn,
  actor: session.value.actor,
  guards: session.value.guards,
  readings: session.value.readings,
  locker: session.value.locker,
  plan: session.value.plan
}));

function send(command: Command) {
  // 预演是对未来开关顺序的离线推演，作为参考保留，仅在重开时清空。
  session.value = applyCommand(session.value, command);
}

function setStance(stance: Stance) {
  if (finished.value) return;
  session.value = { ...session.value, actor: { ...session.value.actor, stance } };
}

function toggleDoor(side: LockerSide) {
  send({ type: "toggleDoor", side });
}

function onMapCell(cell: Cell) {
  // 仅当玩家站在藏身柜门格、尚未钻入时，允许指定保护路线。
  const atDoor = doorSideAt(archive, session.value.actor.cell) !== null;
  if (atDoor && !session.value.actor.hidden) cover.value = cell;
}

function doHide(payload: { exit: LockerSide; cover: Cell }) {
  send({ type: "hide", exit: payload.exit, cover: payload.cover });
}

function leave(side: LockerSide) {
  const command: Command = { type: "leave", side };
  send(command);
}

function runRehearsal(payload: { exit: LockerSide; cover: Cell }) {
  const entrance = doorSideAt(archive, session.value.actor.cell);
  if (entrance === null) return;
  rehearsal.value = planLocker(archive, simState.value, entrance, payload.exit, payload.cover);
}

function onKeydown(event: KeyboardEvent) {
  const intent = keyboardIntent(event);
  if (!intent?.command && !intent?.stance) return;
  event.preventDefault();
  if (intent.command) send(intent.command);
  if (intent.stance) setStance(intent.stance);
}

function reset() {
  session.value = startSession();
  cover.value = null;
  rehearsal.value = null;
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onUnmounted(() => window.removeEventListener("keydown", onKeydown));
</script>

<template>
  <header class="masthead">
    <div class="masthead-inner">
      <div class="wordmark"><Aperture :size="23" /><span>NIGHT CIRCUIT</span><small>午夜回路</small></div>
      <button class="reset" type="button" @click="reset"><RotateCcw :size="15" />重开</button>
    </div>
  </header>
  <main class="workspace">
    <div class="heading">
      <h1>{{ archive.name }}</h1>
      <span class="turn" data-turn>回合 <b>{{ String(session.turn).padStart(2, '0') }}</b></span>
    </div>
    <div class="workspace-columns">
      <section class="board" aria-label="行动区">
        <SceneMap :level="archive" :player="session.actor" :guards="mapGuards" :visibility="visibility"
          :secured="session.objective.securedAt !== null" :locker="session.locker" :cover="cover" @cell-click="onMapCell" />
        <MapLegend />
        <PlayerControls :actor="session.actor" :finished="finished" @command="send" @stance="setStance" />
        <p v-if="finished" class="outcome" :class="session.objective.phase" role="status">{{ phaseLabels[session.objective.phase] }}</p>
      </section>
      <aside class="telemetry" aria-label="任务情报">
        <MissionPanel :objective="session.objective" />
        <LockerPanel :level="archive" :actor="session.actor" :locker="session.locker" :plan="session.plan"
          :rehearsal="rehearsal" :cover="cover"
          @toggle="toggleDoor" @hide="doHide" @leave="leave" @pick-cover="onMapCell" @rehearse="runRehearsal" />
        <AlertPanel :readings="session.readings" />
        <PatrolPanel :guards="session.guards" />
        <EventLog :events="session.log" />
      </aside>
    </div>
  </main>
</template>
