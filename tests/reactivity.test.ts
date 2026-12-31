import { describe, expect, it, vi } from 'vitest';
import {
  batch,
  computed,
  effect,
  flush,
  isComputed,
  isReactive,
  isSignal,
  signal,
  untracked,
} from 'scionjs';

describe('ScionJS reactivity engine', () => {
  it('tracks signals, computed values, and coalesces microtask effect flushes', async () => {
    const count = signal(2);
    const doubled = computed(() => count.value * 2);
    const seen: number[] = [];

    expect(isSignal(count)).toBe(true);
    expect(isComputed(doubled)).toBe(true);
    expect(isReactive(count)).toBe(true);
    expect(isReactive(doubled)).toBe(true);

    const dispose = effect(() => {
      seen.push(doubled.value);
    });

    expect(seen).toEqual([4]);

    count.value = 3;
    count.value = 4;
    count.update((n) => n + 1);
    expect(seen).toEqual([4]);

    await Promise.resolve();
    expect(seen).toEqual([4, 10]);

    dispose();
    count.value = 99;
    flush();
    expect(seen).toEqual([4, 10]);
  });

  it('prevents glitches in diamond dependency graphs and skips unchanged computed cutoffs', () => {
    const base = signal(2);
    const left = computed(() => base.value * 2);
    const right = computed(() => base.value + 10);
    const combined = computed(() => `${left.value}:${right.value}`);
    const isEven = computed(() => base.value % 2 === 0);

    const combinedRuns: string[] = [];
    const parityRuns = vi.fn(() => {
      void isEven.value;
    });

    const d1 = effect(() => {
      combinedRuns.push(combined.value);
    });
    const d2 = effect(parityRuns);

    expect(combinedRuns).toEqual(['4:12']);
    expect(parityRuns).toHaveBeenCalledTimes(1);

    base.value = 4;
    flush();
    expect(combinedRuns).toEqual(['4:12', '8:14']);
    expect(parityRuns).toHaveBeenCalledTimes(1);

    base.value = 5;
    flush();
    expect(combinedRuns).toEqual(['4:12', '8:14', '10:15']);
    expect(parityRuns).toHaveBeenCalledTimes(2);

    d1();
    d2();
  });

  it('supports batch, peek, untracked, cleanup hooks, and Symbol.dispose', () => {
    const a = signal(1);
    const b = signal(2);
    const cleanup = vi.fn();
    let runs = 0;

    const handle = effect(() => {
      runs += 1;
      const sum = a.value + untracked(() => b.value);
      expect(sum).toBeGreaterThan(0);
      return cleanup;
    });

    expect(runs).toBe(1);
    expect(a.peek()).toBe(1);

    b.value = 20;
    flush();
    expect(runs).toBe(1);

    batch(() => {
      a.value = 2;
      a.value = 3;
    });
    flush();
    expect(runs).toBe(2);
    expect(cleanup).toHaveBeenCalledTimes(1);

    handle[Symbol.dispose]();
    expect(cleanup).toHaveBeenCalledTimes(2);
  });

  it('detects circular computed dependencies', () => {
    const a: { value: number } = computed(() => b.value + 1);
    const b: { value: number } = computed(() => a.value + 1);
    expect(() => a.value).toThrow(/Circular computed dependency/);
  });
});
