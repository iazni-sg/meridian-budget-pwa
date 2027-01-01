export const SWIPE_DISTANCE_THRESHOLD_PX = 48;
export const SWIPE_DIRECTION_LOCK_PX = 10;

export type SwipeDirection = 'horizontal' | 'vertical' | null;
export type SwipeOutcome = 'reveal' | 'collapse' | null;

export interface SwipeGestureState {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  direction: SwipeDirection;
}

export function createSwipeGesture(
  startX: number,
  startY: number,
): SwipeGestureState {
  return {
    startX,
    startY,
    currentX: startX,
    currentY: startY,
    direction: null,
  };
}

export function updateSwipeGesture(
  state: SwipeGestureState,
  currentX: number,
  currentY: number,
): SwipeGestureState {
  const deltaX = currentX - state.startX;
  const deltaY = currentY - state.startY;
  let direction = state.direction;
  if (
    !direction &&
    Math.max(Math.abs(deltaX), Math.abs(deltaY)) >= SWIPE_DIRECTION_LOCK_PX
  ) {
    direction = Math.abs(deltaX) > Math.abs(deltaY) ? 'horizontal' : 'vertical';
  }
  return {
    ...state,
    currentX,
    currentY,
    direction,
  };
}

export function resolveSwipeOutcome(
  state: SwipeGestureState,
  selected: boolean,
  threshold = SWIPE_DISTANCE_THRESHOLD_PX,
): SwipeOutcome {
  if (state.direction !== 'horizontal') return null;
  const deltaX = state.currentX - state.startX;
  if (deltaX <= -threshold) return 'reveal';
  if (deltaX >= threshold && selected) return 'collapse';
  return null;
}
