// Feature-detected cancellation APIs used by new source modules and visualizers on WebView 95.
export function installWebViewCompat(): void {
    if (typeof AbortSignal === 'undefined') return;
    if (typeof AbortSignal.prototype.throwIfAborted !== 'function') {
        Object.defineProperty(AbortSignal.prototype, 'throwIfAborted', {
            configurable: true, writable: true,
            value(this: AbortSignal) {
                if (this.aborted) throw this.reason ?? new DOMException('Aborted', 'AbortError');
            },
        });
    }
    if (typeof AbortSignal.timeout !== 'function') {
        Object.defineProperty(AbortSignal, 'timeout', {
            configurable: true, writable: true,
            value(milliseconds: number): AbortSignal {
                if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) throw new RangeError('Invalid timeout');
                const controller = new AbortController();
                setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), milliseconds);
                return controller.signal;
            },
        });
    }
}
