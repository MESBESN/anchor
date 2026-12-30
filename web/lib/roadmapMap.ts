import type { CategoryView, RoadmapView } from "@/lib/roadmap";

// Where everything sits when a roadmap is drawn as a mind map: the plan in the
// centre, its categories around it as branches, and the steps of the open ones
// beyond them.
//
// The boxes are ordinary HTML and the text in them wraps, so only the browser
// knows how tall each one is. It is asked for the heights and nothing else;
// widths and positions are decided here, and the lines are drawn from the same
// numbers. Everything is pure, so the check script can lay out a plan without
// a browser and assert that nothing overlaps or runs off the side.

/** Below this there is no room for two sides, and the map becomes a tree. */
export const SIDES_MIN_WIDTH = 820;

const ROOT = "root";

/** Space between two steps, and between two branches. */
const STEP_GAP = 8;
const BRANCH_GAP = 20;
/** How far each level of the narrow tree steps in. */
const INDENT = 18;
/**
 * How far down a parent may sit from the top of its own children. Centring is
 * what makes a mind map read as one, but a branch of thirty steps would centre
 * its own title off the screen.
 */
const MAX_DROP = 150;

export type MapMode = "sides" | "tree";

export type MapBox = { id: string; x: number; y: number; width: number; height: number };
export type MapEdge = { id: string; path: string };
export type MapLayout = {
  mode: MapMode;
  width: number;
  height: number;
  root: MapBox;
  branches: MapBox[];
  steps: MapBox[];
  edges: MapEdge[];
};

/** One branch as drawn: a closed one is passed with no steps. */
export type MapBranch = { id: string; stepIds: string[] };

export type MapWidths = { mode: MapMode; root: number; branch: number; step: number; gap: number };

/** A step shared by two categories is drawn in both, so its box needs both ids. */
export const stepBoxId = (branchId: string, nodeId: string) => `${branchId}/${nodeId}`;

export const rootBoxId = ROOT;

/** How wide each kind of box is. Known before the heights, which follow from it. */
export function mapWidths(width: number): MapWidths {
  if (width < SIDES_MIN_WIDTH) {
    return { mode: "tree", root: width, branch: width - INDENT, step: width - INDENT * 2, gap: INDENT };
  }
  const gap = width < 1000 ? 28 : 40;
  const room = width - gap * 4;
  const root = Math.floor(room * 0.18);
  const branch = Math.floor(room * 0.19);
  return { mode: "sides", root, branch, step: Math.floor((room - root - branch * 2) / 2), gap };
}

const sum = (values: number[], gap: number) =>
  values.reduce((s, v) => s + v, 0) + gap * Math.max(0, values.length - 1);

/** A level line leaving one box and arriving at another. */
function curve(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
}

/** Down the side of the tree and across to a child, with the corner rounded. */
function elbow(x: number, y1: number, x2: number, y2: number): string {
  const r = Math.min(6, x2 - x, y2 - y1);
  return `M ${x} ${y1} V ${y2 - r} Q ${x} ${y2} ${x + r} ${y2} H ${x2}`;
}

export function layoutMap(params: {
  width: number;
  branches: MapBranch[];
  /** Measured height of a box by its id. */
  heightOf: (id: string) => number;
}): MapLayout {
  const widths = mapWidths(params.width);
  return widths.mode === "sides" ? layoutSides(params, widths) : layoutTree(params, widths);
}

type LayoutParams = Parameters<typeof layoutMap>[0];

function layoutSides({ width, branches, heightOf }: LayoutParams, w: MapWidths): MapLayout {
  // The first half of the branches go down the right and the rest down the
  // left. Split by count rather than by height, so opening a branch never
  // sends another one across the page.
  const half = Math.ceil(branches.length / 2);
  const sides = [
    { right: true, list: branches.slice(0, half) },
    { right: false, list: branches.slice(half) },
  ].map(({ right, list }) => {
    const groups = list.map((b) => {
      const own = heightOf(b.id);
      const stepHeights = b.stepIds.map((id) => heightOf(id));
      const stepsTall = sum(stepHeights, STEP_GAP);
      const height = Math.max(own, stepsTall);
      const drop = Math.min((height - own) / 2, MAX_DROP);
      // Steps shorter than their branch centre on it instead.
      const stepsTop = Math.max(0, (own - stepsTall) / 2);
      return { b, own, stepHeights, height, drop, stepsTop };
    });
    return { right, groups, height: sum(groups.map((g) => g.height), BRANCH_GAP) };
  });

  const rootHeight = heightOf(ROOT);
  const tallest = Math.max(rootHeight, ...sides.map((s) => s.height));
  const middle = Math.min(tallest / 2, MAX_DROP + rootHeight / 2);
  const rootX = (width - w.root) / 2;
  const root = { id: ROOT, x: rootX, y: middle - rootHeight / 2, width: w.root, height: rootHeight };

  const branchBoxes: MapBox[] = [];
  const stepBoxes: MapBox[] = [];
  const edges: MapEdge[] = [];
  let bottom = root.y + root.height;

  for (const side of sides) {
    const branchX = side.right ? rootX + w.root + w.gap : rootX - w.gap - w.branch;
    const stepX = side.right ? branchX + w.branch + w.gap : branchX - w.gap - w.step;
    let top = Math.max(0, middle - side.height / 2);

    for (const g of side.groups) {
      const y = top + g.drop;
      const branchMiddle = y + g.own / 2;
      branchBoxes.push({ id: g.b.id, x: branchX, y, width: w.branch, height: g.own });
      edges.push({
        id: g.b.id,
        path: side.right
          ? curve(rootX + w.root, middle, branchX, branchMiddle)
          : curve(rootX, middle, branchX + w.branch, branchMiddle),
      });

      let stepY = top + g.stepsTop;
      g.b.stepIds.forEach((id, i) => {
        const height = g.stepHeights[i];
        stepBoxes.push({ id, x: stepX, y: stepY, width: w.step, height });
        edges.push({
          id,
          path: side.right
            ? curve(branchX + w.branch, branchMiddle, stepX, stepY + height / 2)
            : curve(branchX, branchMiddle, stepX + w.step, stepY + height / 2),
        });
        stepY += height + STEP_GAP;
      });
      bottom = Math.max(bottom, top + g.height);
      top += g.height + BRANCH_GAP;
    }
  }

  return { mode: "sides", width, height: bottom, root, branches: branchBoxes, steps: stepBoxes, edges };
}

function layoutTree({ width, branches, heightOf }: LayoutParams, w: MapWidths): MapLayout {
  const root = { id: ROOT, x: 0, y: 0, width: w.root, height: heightOf(ROOT) };
  const branchBoxes: MapBox[] = [];
  const stepBoxes: MapBox[] = [];
  const edges: MapEdge[] = [];
  let y = root.height;

  for (const b of branches) {
    y += BRANCH_GAP / 2;
    const branch = { id: b.id, x: INDENT, y, width: w.branch, height: heightOf(b.id) };
    branchBoxes.push(branch);
    edges.push({ id: b.id, path: elbow(INDENT / 2, root.height, INDENT, y + branch.height / 2) });
    y += branch.height;
    for (const id of b.stepIds) {
      y += STEP_GAP;
      const step = { id, x: INDENT * 2, y, width: w.step, height: heightOf(id) };
      stepBoxes.push(step);
      edges.push({ id, path: elbow(INDENT * 1.5, branch.y + branch.height, INDENT * 2, y + step.height / 2) });
      y += step.height;
    }
  }

  return { mode: "tree", width, height: y, root, branches: branchBoxes, steps: stepBoxes, edges };
}

/**
 * The branches open when the map is first drawn: the ones you are working in,
 * or failing that the unfinished one with the nearest deadline. A plan seen
 * all at once is a wall, and this is the part of it that is about today.
 */
export function firstOpenBranches(view: RoadmapView): string[] {
  // Each level is opened on by itself, so each has its own answer.
  if (view.levels.length === 0) return firstOpenAmong(view, view.categories);
  return [null, ...view.levels.map((l) => l.id)].flatMap((id) =>
    firstOpenAmong(view, view.categories.filter((c) => c.levelId === id)),
  );
}

function firstOpenAmong(view: RoadmapView, categories: CategoryView[]): string[] {
  const working = categories.filter((c) =>
    view.nodes.some((n) => n.state === "active" && n.categoryClientId === c.clientId),
  );
  if (working.length > 0) return working.map((c) => c.clientId);
  const next = categories
    .filter((c) => c.doneCount < c.nodeCount)
    .sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
  return next ? [next.clientId] : [];
}
