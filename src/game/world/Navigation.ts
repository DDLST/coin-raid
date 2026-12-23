import { GRID_CELL, TERRAIN_LAYOUTS } from '../Constants';

export type Point = { x: number; y: number };
export type Terrain = Point & {
  kind: 'tree' | 'stump' | 'puddle' | 'rock' | 'ruin';
  radius: number;
};
export type Bounds = {
  width: number;
  height: number;
  margin: number;
  top: number;
  left?: number;
  gates?: number[];
};
export type NavGrid = {
  cell: number;
  cols: number;
  rows: number;
  free: boolean[];
  bounds: Bounds;
  originX: number;
};

// Координаты в долях поля: каждый уровень имеет своё расположение препятствий.

export function makeTerrain(level: number, bounds: Bounds, unit: number): Terrain[] {
  return TERRAIN_LAYOUTS[level % TERRAIN_LAYOUTS.length].map(([kind, x, y]) => ({
    kind,
    x: x * bounds.width,
    y: bounds.top + y * (bounds.height - bounds.top - bounds.margin),
    radius: (kind === 'tree' ? 25 : kind === 'stump' ? 21 : 46) * unit,
  }));
}

// Проём пропускает героя в обе стороны. За пределами проёма он скользит вдоль стены.
export const GATE_HALF_HEIGHT = 96;
const wallRadius = 35;
function inWall(x: number, y: number, bounds: Bounds): number | undefined {
  if (!bounds.gates || Math.abs(y - bounds.height / 2) <= GATE_HALF_HEIGHT) return;
  return bounds.gates.find((edge) => Math.abs(x - edge) < wallRadius);
}
// При рывке решаем столкновение со стороны предыдущей позиции.
// Внутри прохода ограничиваем Y, чтобы диагональный шаг не вытолкнул героя за стену.
function sweepWalls(from: Point, to: Point, bounds: Bounds): Point {
  if (!bounds.gates) return clampPoint(to, bounds);
  const mid = bounds.height / 2;
  let { x, y } = to;
  for (const wall of bounds.gates) {
    if (Math.abs(from.x - wall) < wallRadius) {
      y = Math.min(mid + GATE_HALF_HEIGHT, Math.max(mid - GATE_HALF_HEIGHT, y));
    } else if (Math.max(Math.abs(from.y - mid), Math.abs(y - mid)) > GATE_HALF_HEIGHT) {
      x = from.x < wall ? Math.min(x, wall - wallRadius) : Math.max(x, wall + wallRadius);
    }
  }
  return clampPoint({ x, y }, bounds);
}
export function clampPoint(p: Point, bounds: Bounds): Point {
  const x = Math.max(bounds.left ?? bounds.margin, Math.min(bounds.width - bounds.margin, p.x));
  const y = Math.max(bounds.top, Math.min(bounds.height - bounds.margin, p.y));
  const wall = inWall(x, y, bounds);
  return { x: wall === undefined ? x : wall + (x < wall ? -wallRadius : wallRadius), y };
}

export function freePoint(p: Point, radius: number, terrain: Terrain[], bounds: Bounds): boolean {
  if (
    inWall(p.x, p.y, bounds) !== undefined ||
    p.x < (bounds.left ?? bounds.margin) ||
    p.x > bounds.width - bounds.margin ||
    p.y < bounds.top ||
    p.y > bounds.height - bounds.margin
  ) {
    return false;
  }
  for (const obstacle of terrain) {
    const x = p.x - obstacle.x;
    const y = p.y - obstacle.y;
    const minimum = radius + obstacle.radius + 1;
    if (obstacle.kind !== 'puddle' && x * x + y * y < minimum * minimum) {
      return false;
    }
  }
  return true;
}

// Небольшие подшаги не позволяют рывку проскочить сквозь дерево.
export function moveCircle(
  p: Point,
  dx: number,
  dy: number,
  radius: number,
  terrain: Terrain[],
  bounds: Bounds,
): Point {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(4, radius * 0.5)));
  let result = { x: p.x, y: p.y };
  for (let step = 0; step < steps; step++) {
    result = sweepWalls(result, { x: result.x + dx / steps, y: result.y + dy / steps }, bounds);
    for (let pass = 0; pass < 3; pass++) {
      let shifted = false;
      for (const t of terrain) {
        if (t.kind === 'puddle') {
          continue;
        }
        const x = result.x - t.x;
        const y = result.y - t.y;
        const distanceSquared = x * x + y * y;
        const min = radius + t.radius + 1;
        if (distanceSquared < min * min) {
          const d = Math.sqrt(distanceSquared);
          const nx = d > 0.001 ? x / d : 1;
          const ny = d > 0.001 ? y / d : 0;
          result = sweepWalls(result, { x: t.x + nx * min, y: t.y + ny * min }, bounds);
          shifted = true;
        }
      }
      if (!shifted) {
        break;
      }
    }
  }
  return result;
}

export function makeGrid(
  terrain: Terrain[],
  bounds: Bounds,
  unit: number,
  radius: number,
): NavGrid {
  const cell = GRID_CELL * unit;
  const originX = bounds.left ?? 0;
  const cols = Math.ceil((bounds.width - originX) / cell);
  const rows = Math.ceil(bounds.height / cell);
  const free = Array.from({ length: cols * rows }, (_, i) =>
    freePoint(
      {
        x: originX + ((i % cols) + 0.5) * cell,
        y: (Math.floor(i / cols) + 0.5) * cell,
      },
      radius + cell * 0.3,
      terrain,
      bounds,
    ),
  );
  // Узкий зазор может дать одиночную клетку без выхода. Навигация использует
  // крупнейшую связную область, а не предлагает волку такую ложную цель.
  const visited = new Uint8Array(free.length);
  let largest: number[] = [];
  for (let start = 0; start < free.length; start++) {
    if (!free[start] || visited[start]) {
      continue;
    }
    const component = [start];
    visited[start] = 1;
    for (let at = 0; at < component.length; at++) {
      const current = component[at];
      const x = current % cols;
      const y = Math.floor(current / cols);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) {
            continue;
          }
          const nx = x + dx;
          const ny = y + dy;
          const next = ny * cols + nx;
          if (nx < 0 || nx >= cols || ny < 0 || ny >= rows || !free[next] || visited[next]) {
            continue;
          }
          if (dx && dy && (!free[y * cols + nx] || !free[ny * cols + x])) {
            continue;
          }
          visited[next] = 1;
          component.push(next);
        }
      }
    }
    if (component.length > largest.length) {
      largest = component;
    }
  }
  const connected = new Set(largest);
  for (let i = 0; i < free.length; i++) {
    free[i] = free[i] && connected.has(i);
  }
  return { cell, cols, rows, free, bounds, originX };
}

function nearestCell(p: Point, grid: NavGrid): number {
  let best = -1;
  let distance = Infinity;
  for (let i = 0; i < grid.free.length; i++) {
    if (grid.free[i]) {
      const x = grid.originX + ((i % grid.cols) + 0.5) * grid.cell;
      const y = (Math.floor(i / grid.cols) + 0.5) * grid.cell;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < distance) {
        best = i;
        distance = d;
      }
    }
  }
  return best;
}

// A*: восемь направлений, без срезания углов заблокированных клеток.
export function findPath(from: Point, to: Point, grid: NavGrid): Point[] {
  const start = nearestCell(from, grid);
  const goal = nearestCell(to, grid);
  if (start < 0 || goal < 0) {
    return [];
  }
  const g = new Float64Array(grid.free.length).fill(Infinity);
  const parent = new Int32Array(grid.free.length).fill(-1);
  const closed = new Uint8Array(grid.free.length);
  const open = [start];
  g[start] = 0;
  const heuristic = (i: number) =>
    Math.hypot(
      (i % grid.cols) - (goal % grid.cols),
      Math.floor(i / grid.cols) - Math.floor(goal / grid.cols),
    );
  while (open.length) {
    let at = 0;
    for (let i = 1; i < open.length; i++) {
      if (g[open[i]] + heuristic(open[i]) < g[open[at]] + heuristic(open[at])) {
        at = i;
      }
    }
    const current = open.splice(at, 1)[0];
    if (current === goal) {
      const path: Point[] = [];
      for (let i = goal; i !== start; i = parent[i]) {
        path.push({
          x: grid.originX + ((i % grid.cols) + 0.5) * grid.cell,
          y: (Math.floor(i / grid.cols) + 0.5) * grid.cell,
        });
      }
      return path.reverse();
    }
    closed[current] = 1;
    const x = current % grid.cols;
    const y = Math.floor(current / grid.cols);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) {
          continue;
        }
        const nx = x + dx;
        const ny = y + dy;
        const next = ny * grid.cols + nx;
        if (
          nx < 0 ||
          nx >= grid.cols ||
          ny < 0 ||
          ny >= grid.rows ||
          !grid.free[next] ||
          closed[next]
        ) {
          continue;
        }
        if (dx && dy && (!grid.free[y * grid.cols + nx] || !grid.free[ny * grid.cols + x])) {
          continue;
        }
        const cost = g[current] + Math.hypot(dx, dy);
        if (cost < g[next]) {
          g[next] = cost;
          parent[next] = current;
          if (!open.includes(next)) {
            open.push(next);
          }
        }
      }
    }
  }
  return [];
}

export function clearLine(
  from: Point,
  to: Point,
  radius: number,
  terrain: Terrain[],
  bounds: Bounds,
): boolean {
  const steps = Math.max(
    1,
    Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / Math.max(5, radius)),
  );
  for (let i = 1; i <= steps; i++) {
    if (
      !freePoint(
        {
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
        },
        radius,
        terrain,
        bounds,
      )
    ) {
      return false;
    }
  }
  return true;
}

// Детали восьми биомов: свободная центральная дорога и боковые участки для боя.
export function regionTerrain(
  index: number,
  start: number,
  width: number,
  height: number,
): Terrain[] {
  const base = makeTerrain(index, { width, height, margin: 65, top: 90 }, 1).map((t) => ({
    ...t,
    x: t.x + start,
  }));
  const extra: Terrain[] = [];
  const add = (kind: Terrain['kind'], x: number, y: number, radius: number) =>
    extra.push({ kind, x: start + x * width, y: y * height, radius });
  for (let i = 0; i < 8; i++) {
    const x = 0.12 + (i % 4) * 0.22;
    const y = i < 4 ? 0.14 + (i % 2) * 0.08 : 0.82 + (i % 2) * 0.06;
    add(index === 1 || index === 3 ? 'ruin' : 'tree', x, y, index === 1 ? 29 : 25);
  }
  for (const [x, y] of [
    [0.15, 0.45],
    [0.84, 0.32],
    [0.8, 0.74],
  ]) {
    add(index === 1 || index === 3 ? 'rock' : 'stump', x, y, 24);
  }
  if (index >= 4) {
    for (let i = 0; i < 6; i++) {
      add(
        index === 5 ? 'ruin' : 'rock',
        0.18 + (i % 3) * 0.28,
        i < 3 ? 0.19 : 0.82,
        26 + index * 2,
      );
    }
  }
  add('ruin', 0.65, 0.25, 54);
  if (index === 2) {
    for (const [x, y] of [
      [0.25, 0.37],
      [0.57, 0.73],
      [0.75, 0.18],
    ]) {
      add('puddle', x, y, 66);
    }
  }
  return [...base, ...extra].filter(
    (t) => !(Math.abs(t.y - height / 2) < 85 && (t.x - start < 200 || t.x - start > width - 200)),
  );
}
