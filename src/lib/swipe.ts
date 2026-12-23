export function swipeDirection(dx: number, dy: number) {
  if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.6) return null;
  return dx > 0 ? "like" : "skip";
}

export function missionPath(id: string) {
  return "/missions/" + encodeURIComponent(id);
}

export function deckState(cards: {id:string; initial?:string}[], votes: Record<string,string>, advanced?: ReadonlySet<string>) {
  const remaining:number[]=[], saved:number[]=[];
  cards.forEach(({id,initial},index)=>{
    const vote=votes[id] ?? initial;
    if(vote==="like") saved.push(index);
    if (vote !== "skip" && (vote !== "like" || (advanced && !advanced.has(id)))) remaining.push(index);
  });
  return {current:remaining[0] ?? null, count:remaining.length, saved};
}

export function reelState(deck: ReturnType<typeof deckState>, cursor: number) {
  const replay = deck.current === null && deck.saved.length > 0;
  const position = replay ? cursor % deck.saved.length : 0;
  return { replay, position, index: replay ? deck.saved[position] : deck.current };
}
