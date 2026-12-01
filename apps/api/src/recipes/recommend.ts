/** A recipe the pantry has something for. */
export interface Candidate {
  recipeId: string;
  /** Higher is better, about 0 to 1. */
  score: number;
  /** What it's mostly made of. */
  ingredientIds: string[];
}

/** How much being like an already chosen recipe counts against one. */
const VARIETY = 0.35;

/**
 * The best candidates, without several versions of the same dish: each pick
 * is the one with the best score after taking off for how much it's like the
 * most similar pick so far.
 */
export function pickVaried<T extends Candidate>(
  candidates: T[],
  count: number,
): T[] {
  const left = candidates.map((candidate) => ({
    candidate,
    ingredients: new Set(candidate.ingredientIds),
    closest: 0,
  }));
  const picks: T[] = [];
  while (picks.length < count && left.length > 0) {
    let best = 0;
    left.forEach((entry, i) => {
      if (value(entry) > value(left[best])) best = i;
    });
    const [pick] = left.splice(best, 1);
    if (!pick) break;
    picks.push(pick.candidate);
    for (const entry of left) {
      entry.closest = Math.max(
        entry.closest,
        similarity(entry.ingredients, pick.ingredients),
      );
    }
  }
  return picks;
}

function value(entry: { candidate: Candidate; closest: number }): number {
  return entry.candidate.score - VARIETY * entry.closest;
}

/** Shared ingredients out of all of them, 0 to 1. */
export function similarity(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const id of a) if (b.has(id)) shared++;
  return shared / (a.size + b.size - shared);
}
