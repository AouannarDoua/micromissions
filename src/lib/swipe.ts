export function swipeDirection(dx: number, dy: number) {
  if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.6) return null;
  return dx > 0 ? "like" : "skip";
}

export function missionPath(id: string) {
  return "/missions/" + encodeURIComponent(id);
}
