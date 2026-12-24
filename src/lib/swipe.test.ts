import { describe, expect, it } from "vitest";
import { deckState, reelState, missionPath, swipeDirection } from "./swipe";

describe("mission gestures", () => {
  it("dismisses a left swipe", () => expect(swipeDirection(-105, 12)).toBe("skip"));
  it("opens the selected post on a right swipe", () => {
    expect(swipeDirection(95, -12)).toBe("like");
    expect(missionPath("abc-123")).toBe("/missions/abc-123");
  });
  it("ignores vertical scrolling and diagonal drags", () => {
    expect(swipeDirection(110, -300)).toBeNull();
    expect(swipeDirection(-95, 90)).toBeNull();
  });
  it("ignores taps and short movements", () => {
    expect(swipeDirection(0, 0)).toBeNull();
    expect(swipeDirection(65, 0)).toBeNull();
  });
});

describe("single mission deck",()=>{
  const cards=[{id:"a"},{id:"b"},{id:"c",initial:"like"}];
  it("advances after a pass and restores the dismissed card on undo",()=>{
    expect(deckState(cards,{}).current).toBe(0);
    expect(deckState(cards,{a:"skip"})).toEqual({current:1,count:1,saved:[2]});
    expect(deckState(cards,{a:"reset"}).current).toBe(0);
  });
  it("keeps liked cards out of discovery after returning from the post",()=>{
    expect(deckState(cards,{a:"like",b:"skip"})).toEqual({current:null,count:0,saved:[0,2]});
    expect(deckState(cards,{a:"like",b:"skip",c:"reset"}).current).toBe(2);
  });
});

it("replays all four saved reels in order without changing votes", () => {
  const cards = ["a","b","c","d"].map(id=>({id, initial:"like"}));
  const deck = deckState(cards,{});
  expect([0,1,2,3,4].map(i=>reelState(deck,i).index)).toEqual([0,1,2,3,0]);
  expect(deck.saved).toEqual([0,1,2,3]);
  expect(reelState(deckState(cards,{a:"reset"}),3).replay).toBe(false);
  expect(reelState(deckState(cards,{a:"skip",b:"skip",c:"skip",d:"skip"}),0).index).toBeNull();
});

it("keeps saved top matches in score order until advanced in this visit",()=>{
  const ranked=[{id:"best",initial:"like"},{id:"second"},{id:"third",initial:"skip"}];
  expect(deckState(ranked,{},new Set())).toEqual({current:0,count:2,saved:[0]});
  expect(deckState(ranked,{},new Set(["best"]))).toEqual({current:1,count:1,saved:[0]});
});
