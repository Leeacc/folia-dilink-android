import { afterEach, describe, expect, it, vi } from 'vitest';
import { installWebViewCompat } from '@/platform/webviewCompat';

// Old engines need the new cancellation APIs without replacing modern native behavior.
const timeout = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout')!;
const throwing = Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'throwIfAborted')!;
afterEach(() => {
    Object.defineProperty(AbortSignal, 'timeout', timeout);
    Object.defineProperty(AbortSignal.prototype, 'throwIfAborted', throwing);
    vi.useRealTimers();
});
describe('WebView 95 cancellation compatibility', () => {
    it('preserves native implementations', () => {
        installWebViewCompat();
        expect(AbortSignal.timeout).toBe(timeout.value);
        expect(AbortSignal.prototype.throwIfAborted).toBe(throwing.value);
    });
    it('stops old-engine visualizer construction only after cancellation', () => {
        Object.defineProperty(AbortSignal.prototype, 'throwIfAborted', { configurable: true, value: undefined });
        installWebViewCompat();
        const controller = new AbortController();
        expect(() => controller.signal.throwIfAborted()).not.toThrow();
        controller.abort();
        expect(() => controller.signal.throwIfAborted()).toThrow();
    });
    it('limits source image requests where static timeout is unavailable', () => {
        vi.useFakeTimers();
        Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: undefined });
        installWebViewCompat();
        const signal = AbortSignal.timeout(8000);
        expect(signal.aborted).toBe(false);
        vi.advanceTimersByTime(8000);
        expect(signal.aborted).toBe(true);
        expect(() => AbortSignal.timeout(-1)).toThrow(RangeError);
    });
});
