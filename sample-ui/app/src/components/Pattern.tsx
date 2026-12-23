/** The pattern of an address, drawn from the address itself: the same one always looks the same, so it is known again at a glance. */
export function Pattern({ id, size = 15 }: { id: string; size?: number }) {
  let d = ""
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (parseInt(id[2 + y * 3 + x] ?? "0", 16) > 7) for (const at of x < 2 ? [x, 4 - x] : [x]) d += `M${at} ${y}h1v1h-1z`
  return <svg className="pt" width={size} height={size} viewBox="0 0 5 5" shapeRendering="crispEdges" aria-hidden><path d={d} fill="currentColor" /></svg>
}
