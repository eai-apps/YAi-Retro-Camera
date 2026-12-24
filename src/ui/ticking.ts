import { useEffect, useState } from 'react';

/** Milliseconds since the recording began, 0 when nothing is recorded. Redraws only the component that asks. */
export function useElapsed(since: number, everyMs = 200): number {
    const [, tick] = useState(0);
    useEffect(() => {
        if (!since) return;
        const timer = setInterval(() => tick(v => v + 1), everyMs);
        return () => clearInterval(timer);
    }, [since, everyMs]);
    return since ? Math.max(0, Date.now() - since) : 0;
}
