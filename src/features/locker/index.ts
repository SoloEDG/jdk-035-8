export {
  beginCrossing,
  canEnterLocker,
  canLeaveLocker,
  canReachDoor,
  canToggleDoor,
  continueCrossing,
  createLockerState,
  doorSideAt,
  guardPassable,
  isLockerCell,
  lockerBlocks,
  toggleDoor,
  type CrossingStep,
  type LockerCrossing,
  type LockerState
} from "./model/locker";
export { planLocker, type Rehearsal, type RehearsalConflict, type RehearsalSequence } from "./model/planner";
export { default as LockerPanel } from "./ui/LockerPanel.vue";
