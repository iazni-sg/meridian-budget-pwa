import { describe, expect, it } from 'vitest';
import {
  createSwipeGesture,
  resolveSwipeOutcome,
  SWIPE_DIRECTION_LOCK_PX,
  SWIPE_DISTANCE_THRESHOLD_PX,
  updateSwipeGesture,
} from '../swipeGesture';

describe('swipeGesture (Track F9b)', () => {
  it('reveals on a horizontal left swipe past the 48px threshold', () => {
    let state = createSwipeGesture(300, 200);
    state = updateSwipeGesture(state, 240, 204);
    expect(state.direction).toBe('horizontal');
    expect(SWIPE_DISTANCE_THRESHOLD_PX).toBe(48);
    expect(resolveSwipeOutcome(state, false)).toBe('reveal');
  });

  it('does not reveal below the distance threshold or before direction lock', () => {
    let tiny = createSwipeGesture(300, 200);
    tiny = updateSwipeGesture(tiny, 300 - SWIPE_DIRECTION_LOCK_PX + 2, 202);
    expect(tiny.direction).toBeNull();
    expect(resolveSwipeOutcome(tiny, false)).toBeNull();

    let shortSwipe = createSwipeGesture(300, 200);
    shortSwipe = updateSwipeGesture(shortSwipe, 270, 202);
    expect(shortSwipe.direction).toBe('horizontal');
    expect(resolveSwipeOutcome(shortSwipe, false)).toBeNull();
  });

  it('locks vertical direction and cancels even if the finger later moves left', () => {
    let state = createSwipeGesture(300, 200);
    state = updateSwipeGesture(state, 300, 240);
    expect(state.direction).toBe('vertical');
    state = updateSwipeGesture(state, 220, 240);
    expect(state.direction).toBe('vertical');
    expect(resolveSwipeOutcome(state, false)).toBeNull();
  });

  it('supports right-swipe collapse only for a selected row', () => {
    let state = createSwipeGesture(100, 200);
    state = updateSwipeGesture(state, 170, 202);
    expect(state.direction).toBe('horizontal');
    expect(resolveSwipeOutcome(state, false)).toBeNull();
    expect(resolveSwipeOutcome(state, true)).toBe('collapse');
  });

  it('supports a custom threshold for callers', () => {
    let state = createSwipeGesture(100, 100);
    state = updateSwipeGesture(state, 65, 100);
    expect(resolveSwipeOutcome(state, false, 30)).toBe('reveal');
  });
});
