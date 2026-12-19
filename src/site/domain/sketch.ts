/** Points are fractions (0..1) of the photo's width and height, so they survive any screen size. */
export type Point = [number, number];
export type SketchItem =
  | { kind: 'arrow'; from: Point; to: Point }
  | { kind: 'dimension'; from: Point; to: Point; text: string }
  | { kind: 'label'; at: Point; text: string };

const point = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n));

function valid(item: any): item is SketchItem {
  if (item?.kind === 'arrow') return point(item.from) && point(item.to);
  if (item?.kind === 'dimension') return point(item.from) && point(item.to) && typeof item.text === 'string';
  if (item?.kind === 'label') return point(item.at) && typeof item.text === 'string';
  return false;
}

export function parseSketch(json: string | null): SketchItem[] {
  try {
    const items = JSON.parse(json ?? '[]');
    return Array.isArray(items) ? items.filter(valid) : [];
  } catch {
    return [];
  }
}
