import type { Cell } from "@/shared/grid";
import type { Level, Terrain } from "@/shared/world";

// 两条水平走廊（上区 1-3 行 / 下区 5-10 行）被第 4 行的整道隔墙分开，
// 藏身柜 L(9,4) 是唯一的纵向连通点，两扇门分别通向 (9,3) 与 (9,5)。
const blueprint = [
  "##################",
  "#................#",
  "#.SS..MMM.....T..#",
  "#......MMM.......#",
  "#########L########",
  "#................#",
  "#.MM.............#",
  "#.MM....###....SS#",
  "#.......#......SS#",
  "#...~~~.........E#",
  "#P...............#",
  "##################"
];

const terrainByCode: Record<string, Terrain> = {
  "#": "wall", "S": "shelf", "M": "metal", "~": "mat", "L": "locker"
};

function findMarker(code: string): Cell {
  for (const [y, row] of blueprint.entries()) {
    const x = row.indexOf(code);
    if (x >= 0) return { x, y };
  }
  throw new Error(`Missing map marker: ${code}`);
}

const columns = blueprint[0].length;
if (blueprint.some((row) => row.length !== columns)) throw new Error("Map rows must have equal widths");

// 藏身柜过渡格与两扇门各自通向的走廊格。
const lockerCell = findMarker("L");

export const archive: Level = {
  name: "静默档案馆",
  columns,
  rows: blueprint.length,
  tiles: blueprint.flatMap((row) => Array.from(row, (code) => terrainByCode[code] ?? "floor")),
  start: findMarker("P"),
  objective: findMarker("T"),
  exit: findMarker("E"),
  routes: [
    { id: "A", label: "回廊岗", facing: "east", points: [{ x: 8, y: 5 }, { x: 12, y: 5 }, { x: 12, y: 9 }, { x: 4, y: 9 }, { x: 4, y: 6 }] },
    { id: "B", label: "档案岗", facing: "east", points: [{ x: 9, y: 2 }, { x: 13, y: 2 }, { x: 13, y: 3 }, { x: 9, y: 3 }] }
  ],
  locker: {
    cell: lockerCell,
    doors: {
      north: { x: lockerCell.x, y: lockerCell.y - 1 },
      south: { x: lockerCell.x, y: lockerCell.y + 1 }
    }
  }
};
