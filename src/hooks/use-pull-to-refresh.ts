import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, GestureResponderEvent, NativeScrollEvent, NativeSyntheticEvent, Platform } from 'react-native';

const PULL_THRESHOLD = 64;

/** DOM TouchEvents (web) only carry position on `touches`/`changedTouches`,
 * unlike native RN's touch events which also set it at the top level. */
function touchY(e: GestureResponderEvent): number | null {
  const touches = (e.nativeEvent as unknown as { touches?: { pageY: number }[] }).touches;
  if (touches && touches.length > 0) return touches[0].pageY;
  return e.nativeEvent.pageY ?? null;
}

/**
 * Makes a screen refetch on tab focus, on returning from the background, and
 * via pull-to-refresh — the three things a plain mount effect misses:
 *  - the tabs layout keeps every visited tab mounted (just hidden) rather
 *    than unmounting it, so a mount effect never re-fires on tab switch-back;
 *  - iOS keeps a home-screen PWA's JS alive in the background instead of
 *    reloading it, so switching back to the app doesn't refocus any screen;
 *  - react-native-web's RefreshControl is a stub that ignores onRefresh, so
 *    the web/PWA build needs a hand-rolled touch gesture for pull-to-refresh
 *    (native iOS/Android get the real thing via the RefreshControl prop).
 *
 * Callers own their own `loading`/`refreshing` state (each screen's data
 * shape differs), and just pass a stable `refresh` callback in.
 */
export function usePullToRefresh(refresh: () => void) {
  const [pullDistance, setPullDistance] = useState(0);
  const touchStartY = useRef<number | null>(null);
  const scrollOffsetY = useRef(0);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetY.current = e.nativeEvent.contentOffset.y;
  }, []);

  const handleTouchStart = useCallback((e: GestureResponderEvent) => {
    if (Platform.OS !== 'web' || scrollOffsetY.current > 0) return;
    touchStartY.current = touchY(e);
  }, []);

  const handleTouchMove = useCallback((e: GestureResponderEvent) => {
    if (Platform.OS !== 'web' || touchStartY.current === null) return;
    const y = touchY(e);
    if (y === null) return;
    const delta = y - touchStartY.current;
    if (delta > 0) setPullDistance(Math.min(delta, PULL_THRESHOLD * 1.5));
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (Platform.OS !== 'web' || touchStartY.current === null) return;
    if (pullDistance >= PULL_THRESHOLD) refresh();
    touchStartY.current = null;
    setPullDistance(0);
  }, [pullDistance, refresh]);

  return {
    pullDistance,
    scrollViewProps: {
      onScroll: handleScroll,
      onTouchStart: handleTouchStart,
      onTouchMove: handleTouchMove,
      onTouchEnd: handleTouchEnd,
      scrollEventThrottle: 16,
    },
  };
}
