import type { Cell, Direction } from "./grid";

export type Terrain = "floor" | "wall" | "shelf" | "metal" | "mat" | "locker";

/** 藏身柜的两个开口朝向。 */
export type LockerSide = "north" | "south";

/** 柜门状态：true 表示打开，false 表示关闭。 */
export type LockerDoors = Readonly<Record<LockerSide, boolean>>;

export interface LockerSpec {
  /** 柜内过渡格。 */
  readonly cell: Cell;
  /** 每扇门打开后通向的走廊格。 */
  readonly doors: Readonly<Record<LockerSide, Cell>>;
}

export interface GuardRoute {
  readonly id: string;
  readonly label: string;
  readonly facing: Direction;
  readonly points: readonly Cell[];
}

export interface Level {
  readonly name: string;
  readonly columns: number;
  readonly rows: number;
  readonly tiles: readonly Terrain[];
  readonly start: Cell;
  readonly objective: Cell;
  readonly exit: Cell;
  readonly routes: readonly GuardRoute[];
  readonly locker: LockerSpec;
}

export type Stance = "crouch" | "walk" | "dash";
export type Command =
  | { type: "move"; direction: Direction }
  | { type: "wait" }
  | { type: "toggleDoor"; side: LockerSide }
  | { type: "hide"; exit: LockerSide; cover: Cell }
  | { type: "leave"; side: LockerSide };
export type GuardMode = "patrol" | "investigate" | "search" | "return";

export interface Clue {
  readonly cell: Cell;
  readonly source: "sight" | "sound";
}

export interface Footstep {
  readonly cell: Cell;
  readonly volume: number;
}

export interface GuardPerception {
  readonly id: string;
  readonly points: number;
  readonly sawPlayer: boolean;
  readonly heard: number;
  readonly clue: Clue | null;
}

export type MissionPhase = "retrieve" | "extract" | "escaped" | "caught";

export interface RunEvent {
  readonly turn: number;
  readonly tone: "neutral" | "alert" | "objective";
  readonly text: string;
}

export const oppositeSide = (side: LockerSide): LockerSide => (side === "north" ? "south" : "north");
