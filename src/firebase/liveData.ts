import { useSyncExternalStore } from 'react';

export type LiveDataObserver<T> = (value: T) => void;
export type LiveDataEquality<T> = (prev: T, next: T) => boolean;
export type LiveDataUpdater<T> = T | ((prev: T) => T);

export interface LiveData<T> {
  getValue: () => T;
  observe: (
    observer: LiveDataObserver<T>,
    options?: { emitImmediately?: boolean },
  ) => () => void;
  subscribe: (listener: () => void) => () => void;
}

/**
 * Reactive LiveData container for React backed by synchronous listener notification
 * (compatible with useSyncExternalStore) so Firebase `onDataChange` snapshots update
 * the UI and chessboard immediately without redundant renders on unchanged payloads.
 */
export class MutableLiveData<T> implements LiveData<T> {
  private value: T;
  private readonly initialValue: T;
  private readonly isEqual: LiveDataEquality<T>;
  private readonly observers = new Set<LiveDataObserver<T>>();
  private readonly storeListeners = new Set<() => void>();

  constructor(initialValue: T, isEqual: LiveDataEquality<T> = Object.is) {
    this.value = initialValue;
    this.initialValue = initialValue;
    this.isEqual = isEqual;
  }

  getValue = (): T => this.value;

  setValue = (next: LiveDataUpdater<T>): boolean => {
    const resolved =
      typeof next === 'function'
        ? (next as (prev: T) => T)(this.value)
        : next;
    if (this.isEqual(this.value, resolved)) {
      return false;
    }
    this.value = resolved;
    this.observers.forEach((observer) => {
      observer(resolved);
    });
    this.storeListeners.forEach((listener) => {
      listener();
    });
    return true;
  };

  postValue = (next: LiveDataUpdater<T>): boolean => this.setValue(next);

  onDataChange = (next: LiveDataUpdater<T>): boolean => this.setValue(next);

  reset = (): boolean => this.setValue(this.initialValue);

  observe = (
    observer: LiveDataObserver<T>,
    options?: { emitImmediately?: boolean },
  ): (() => void) => {
    this.observers.add(observer);
    if (options?.emitImmediately) {
      observer(this.value);
    }
    return () => {
      this.observers.delete(observer);
    };
  };

  subscribe = (listener: () => void): (() => void) => {
    this.storeListeners.add(listener);
    return () => {
      this.storeListeners.delete(listener);
    };
  };

  clear = (): void => {
    this.observers.clear();
    this.storeListeners.clear();
  };
}

export function useLiveData<T>(liveData: LiveData<T>): T {
  return useSyncExternalStore(
    liveData.subscribe,
    liveData.getValue,
    liveData.getValue,
  );
}
