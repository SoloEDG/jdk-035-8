<script setup lang="ts">
import { computed } from "vue";
import { ChevronUp, Cpu, Flag, Radio, ScanLine, DoorClosed, DoorOpen, ShieldQuestion } from "lucide-vue-next";
import { cellKey, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { GuardMode, Level, LockerSide } from "@/shared/world";
import { doorSideAt, isLockerCell, type LockerState } from "@/features/locker";

const props = defineProps<{
  level: Level;
  player: { cell: Cell; facing: Direction; hidden: boolean };
  guards: readonly { id: string; cell: Cell; facing: Direction; mode: GuardMode; target: Cell | null }[];
  visibility: Set<string>;
  secured: boolean;
  locker: LockerState;
  cover: Cell | null;
}>();

const emit = defineEmits<{ "cell-click": [Cell] }>();

function select(cell: Cell) {
  emit("cell-click", cell);
}

const facingAngle: Record<Direction, number> = { north: 0, east: 90, south: 180, west: 270 };
const cells = computed(() => props.level.tiles.map((tile, i) => {
  const cell = { x: i % props.level.columns, y: Math.floor(i / props.level.columns) };
  const key = cellKey(cell);
  const doorSide = doorSideAt(props.level, cell);
  return {
    key,
    tile,
    cell,
    guard: props.guards.find((guard) => sameCell(guard.cell, cell)),
    signal: props.guards.some((guard) => guard.target && sameCell(guard.target, cell)),
    visible: props.visibility.has(key),
    player: sameCell(props.player.cell, cell),
    objective: !props.secured && sameCell(props.level.objective, cell),
    exit: sameCell(props.level.exit, cell),
    lockerCell: isLockerCell(props.level, cell),
    doorSide,
    doorOpen: doorSide ? props.locker.doors[doorSide as LockerSide] : false,
    crossingGuard: props.locker.crossing && sameCell(props.level.locker.cell, cell),
    cover: props.cover !== null && sameCell(props.cover, cell)
  };
}));

function doorLabel(side: LockerSide) {
  return side === "north" ? "北门" : "南门";
}
</script>

<template>
  <div class="map-frame">
    <div class="map-ruler map-ruler-x" aria-hidden="true">
      <span v-for="column in level.columns" :key="column">{{ String(column).padStart(2, '0') }}</span>
    </div>
    <div class="map-ruler map-ruler-y" aria-hidden="true">
      <span v-for="row in level.rows" :key="row">{{ String.fromCharCode(64 + row) }}</span>
    </div>
    <div class="map-grid" :style="{ '--columns': level.columns }" role="img" :aria-label="`行动地图，玩家位于 ${String.fromCharCode(65 + player.cell.y)}${player.cell.x + 1}`">
      <div v-for="cell in cells" :key="cell.key" class="tile" :class="[cell.tile, { 'in-sight': cell.visible,
        'door-open': cell.doorOpen, 'door-shut': cell.doorSide && !cell.doorOpen, 'crossing': cell.crossingGuard,
        'cover-cell': cell.cover }]"
        :data-cell="cell.key" :data-terrain="cell.tile" :data-visible="cell.visible || undefined"
        role="button" tabindex="-1" @click="select(cell.cell)">
        <i v-if="cell.tile === 'shelf'" class="shelf-lines" aria-hidden="true" />
        <i v-if="cell.lockerCell" class="locker-core" aria-hidden="true" />
        <ShieldQuestion v-if="cell.cover" class="tile-icon cover-marker" title="要保护的未暴露路线" />
        <DoorOpen v-if="cell.doorSide && cell.doorOpen" class="tile-icon door-icon open" :title="`${doorLabel(cell.doorSide)}·开`" />
        <DoorClosed v-else-if="cell.doorSide" class="tile-icon door-icon shut" :title="`${doorLabel(cell.doorSide)}·关`" />
        <ScanLine v-if="cell.exit" class="tile-icon exit-marker" :class="{ ready: secured }" />
        <Flag v-if="cell.exit" class="tile-icon exit-flag" :class="{ ready: secured }" />
        <Cpu v-if="cell.objective" class="tile-icon objective-marker" />
        <Radio v-if="cell.signal" class="tile-icon clue-marker" />
        <div v-if="cell.guard" class="unit guard" :class="cell.guard.mode" :data-guard="cell.guard.id"
          :style="{ '--facing': `${facingAngle[cell.guard.facing]}deg` }">
          <ChevronUp class="indicator" aria-hidden="true" /><span>{{ cell.guard.id }}</span>
        </div>
        <div v-if="cell.player" class="unit player" :class="{ hidden: player.hidden }"
          :style="{ '--facing': `${facingAngle[player.facing]}deg` }" data-player>
          <ChevronUp class="indicator" aria-hidden="true" /><span />
        </div>
      </div>
    </div>
  </div>
</template>
