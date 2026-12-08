export function selectPlacement(rect: {top:number;bottom:number;left:number;width:number}, viewport: {width:number;height:number}) {
  const margin = 12, gap = 6;
  const width = Math.min(Math.max(rect.width, 180), Math.max(0, viewport.width - 2*margin));
  const below = Math.max(0, viewport.height - rect.bottom - margin - gap);
  const above = Math.max(0, rect.top - margin - gap);
  const up = below < 240 && above > below;
  return { left: Math.max(margin, Math.min(rect.left, viewport.width - margin - width)), width,
    top: up ? undefined : rect.bottom + gap,
    bottom: up ? viewport.height - rect.top + gap : undefined,
    maxHeight: Math.min(330, up ? above : below) };
}
