import React from "react";
import { useSyncExternalStore } from "use-sync-external-store/shim";
import { useSubscriptionContext } from "./SubscriptionContext";
import type { FormState } from "./types";

const { useRef } = React;

/**
 * Select a slice of the form state and subscribe to changes in that slice.
 * Default equality uses Object.is. Pass a custom equality for arrays/objects
 * (e.g., shallowEqual) to avoid unnecessary notifications.
 */
export function useFormSelector<TSelected>(
  selector: (s: FormState<any>) => TSelected,
  equalityFn: (a: TSelected, b: TSelected) => boolean = Object.is
): TSelected {
  const { subscribe, getState } = useSubscriptionContext<any>();

  const lastSelectedRef = useRef<TSelected | undefined>(undefined);

  const subscribeFn = (onStoreChange: () => void) => {
    if (subscribe) {
      // Gate notifications by selector/equality so consumers only re-render when needed
      return subscribe(() => {
        const state = getState() as FormState<any>;
        const nextSelected = selector(state);
        const prevSelected = lastSelectedRef.current;
        if (
          prevSelected === undefined ||
          !equalityFn(prevSelected, nextSelected)
        ) {
          lastSelectedRef.current = nextSelected;
          onStoreChange();
        }
      });
    }
    // Fallback: no-op unsubscribe if no provider subscribe is available
    return () => {};
  };

  const getSnapshot = () => {
    const state = getState() as FormState<any>;
    const nextSelected = selector(state);
    const prevSelected = lastSelectedRef.current;
    if (prevSelected !== undefined && equalityFn(prevSelected, nextSelected)) {
      return prevSelected;
    }
    lastSelectedRef.current = nextSelected;
    return nextSelected;
  };

  const getServerSnapshot = getSnapshot;

  return useSyncExternalStore(subscribeFn, getSnapshot, getServerSnapshot);
}
