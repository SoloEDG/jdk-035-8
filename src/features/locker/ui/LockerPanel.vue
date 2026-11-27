<script setup lang="ts">
import { computed } from "vue";
import { DoorClosed, DoorOpen, ShieldQuestion, Waypoints, AlertTriangle, CheckCircle2, Loader2 } from "lucide-vue-next";
import type { Cell } from "@/shared/grid";
import type { LockerSide } from "@/shared/world";
import type { Actor, HidePlan } from "@/features/player";
import type { Rehearsal } from "../model/planner";
import type { LockerCrossing, LockerState } from "../model/locker";
import { doorSideAt, canEnterLocker, canReachDoor } from "../model/locker";

const props = defineProps<{
  level: import("@/shared/world").Level;
  actor: Actor;
  locker: LockerState;
  plan: HidePlan | null;
  rehearsal: Rehearsal | null;
  cover: Cell | null;
}>();

const emit = defineEmits<{
  toggle: [LockerSide];
  hide: [{ exit: LockerSide; cover: Cell }];
  leave: [LockerSide];
  pickCover: [Cell];
  rehearse: [{ exit: LockerSide; cover: Cell }];
}>();

const onDoorCell = computed(() => doorSideAt(props.level, props.actor.cell));
const canHideNow = computed(() => canEnterLocker(props.level, props.actor.cell, props.locker));
const entranceSide = computed<LockerSide | null>(() => onDoorCell.value);
const exitSide = computed<LockerSide | null>(() => (entranceSide.value === "north" ? "south" : entranceSide.value === "south" ? "north" : null));
const crossing = computed<LockerCrossing | null>(() => props.locker.crossing);

const sideLabel: Record<LockerSide, string> = { north: "北门", south: "南门" };

function doorButton(side: LockerSide) {
  const open = props.locker.doors[side];
  const locked = crossing.value !== null && (crossing.value!.enter === side || crossing.value!.exit === side);
  const reachable = canReachDoor(props.level, props.actor.cell, props.actor.hidden, side);
  return { side, open, locked, reachable };
}

function confirmHide() {
  if (!exitSide.value || !props.cover) return;
  emit("hide", { exit: exitSide.value, cover: props.cover });
}

function runRehearsal() {
  if (!exitSide.value || !props.cover) return;
  emit("rehearse", { exit: exitSide.value, cover: props.cover });
}
</script>

<template>
  <section class="status-section locker-section" aria-labelledby="locker-heading">
    <div class="section-heading">
      <h2 id="locker-heading">藏身柜</h2>
      <span v-if="actor.hidden" class="locker-badge in">柜内潜伏</span>
      <span v-else-if="onDoorCell" class="locker-badge at-door">位于门格</span>
    </div>

    <div class="locker-doors">
      <button v-for="side in (['north', 'south'] as LockerSide[])" :key="side" type="button"
        class="door-toggle" :class="{ open: locker.doors[side], locked: doorButton(side).locked }"
        :disabled="doorButton(side).locked || !doorButton(side).reachable"
        :title="`${sideLabel[side]}（${locker.doors[side] ? '开' : '关'}），Q/E 快捷键`"
        @click="emit('toggle', side)">
        <component :is="locker.doors[side] ? DoorOpen : DoorClosed" :size="15" />
        <span>{{ sideLabel[side] }}·{{ locker.doors[side] ? '开' : '关' }}</span>
      </button>
    </div>

    <p v-if="crossing" class="locker-note crossing-note">
      <Loader2 :size="13" class="spin" />守卫 {{ crossing.guardId }} 正在穿柜（{{ sideLabel[crossing.enter] }} → {{ sideLabel[crossing.exit] }}），柜门锁定
    </p>

    <!-- 站在入口门格：选择保护路线并钻入 -->
    <div v-if="!actor.hidden && onDoorCell" class="locker-entry">
      <p class="locker-note">
        <ShieldQuestion :size="13" />点击地图格指定要保护的未暴露路线，再选择出口钻入。
      </p>
      <div class="locker-form">
        <div class="form-row">
          <span>出口</span>
          <b>{{ exitSide ? sideLabel[exitSide] : '—' }}</b>
        </div>
        <div class="form-row">
          <span>保护路线</span>
          <b :class="{ unset: !cover }">{{ cover ? `${String.fromCharCode(65 + cover.y)}${cover.x + 1}` : '未选择' }}</b>
        </div>
      </div>
      <div class="locker-actions">
        <button type="button" class="primary" :disabled="!canHideNow || !cover || !!crossing" @click="confirmHide">
          <Waypoints :size="14" />钻入藏身柜
        </button>
        <button type="button" :disabled="!cover" @click="runRehearsal">
          <ShieldQuestion :size="14" />预演两种顺序
        </button>
      </div>
    </div>

    <!-- 已在柜内：选择离开的门 -->
    <div v-else-if="actor.hidden" class="locker-inside">
      <p class="locker-note">已潜伏于柜内过渡格，可继续等待或从打开的门离开。</p>
      <div class="locker-actions">
        <button v-for="side in (['north', 'south'] as LockerSide[])" :key="side" type="button"
          :disabled="!locker.doors[side]" @click="emit('leave', side)">
          <DoorOpen :size="14" />从{{ sideLabel[side] }}离开
        </button>
      </div>
      <p v-if="plan" class="locker-note plan-note">
        既定出口：{{ sideLabel[plan.exit] }} · 保护路线 {{ String.fromCharCode(65 + plan.cover.y) }}{{ plan.cover.x + 1 }}
      </p>
    </div>

    <!-- 预演结果 -->
    <div v-if="rehearsal && !rehearsal.error" class="rehearsal">
      <div class="rehearsal-head" :class="{ safe: rehearsal.hasSafeSequence, danger: !rehearsal.hasSafeSequence }">
        <component :is="rehearsal.hasSafeSequence ? CheckCircle2 : AlertTriangle" :size="15" />
        <span>{{ rehearsal.hasSafeSequence ? '存在可避开接触的开关顺序' : '所有顺序都会发生接触' }}</span>
      </div>
      <ul class="sequence-list">
        <li v-for="sequence in rehearsal.sequences" :key="sequence.id" :class="{ bad: sequence.conflicts.length }">
          <div class="sequence-title">
            <b>{{ sequence.label }}</b>
            <span class="doors-state">
              终态 北门{{ sequence.finalDoors.north ? '开' : '关' }} / 南门{{ sequence.finalDoors.south ? '开' : '关' }}
            </span>
          </div>
          <p v-if="sequence.conflicts.length" class="conflict-line">
            <AlertTriangle :size="12" />
            冲突于第 {{ sequence.conflicts[0].turn }} 回合 ·
            {{ sequence.conflicts[0].segment === 'player-turn' ? '玩家走子段' : '守卫推进段' }} ·
            {{ sequence.conflicts[0].reason === 'collision' ? '同格接触' : '视野暴露' }}
            <template v-if="sequence.conflicts[0].guardId"> · 守卫 {{ sequence.conflicts[0].guardId }}</template>
          </p>
          <p v-else class="conflict-line ok">
            <CheckCircle2 :size="12" />全程无声视接触
            <template v-if="sequence.escaped"> · 已从出口离开</template>
            <template v-else-if="sequence.exitBlocked"> · 出口受阻，玩家仍留在柜内等待</template>
          </p>
          <p class="cover-line" :class="{ broken: !sequence.coverHeld }">
            保护路线：{{ sequence.coverHeld ? '始终未暴露' : '曾进入守卫视野' }}
          </p>
        </li>
      </ul>
    </div>
    <p v-else-if="rehearsal && rehearsal.error" class="locker-note error-note">
      <AlertTriangle :size="13" />{{ rehearsal.error }}
    </p>
  </section>
</template>
