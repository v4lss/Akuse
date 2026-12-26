import { useCallback, useEffect, useState } from 'react';

const loaded = new Map<string, unknown>();

/**
 * Loads something for a page. Coming back to the page shows at once what was
 * there before, and it is asked again in the background.
 */
const useLoad = <T>(key: string, load: () => Promise<T>) => {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: T; failed: boolean }>();
  // of another key: it belongs to what was shown before
  const current = result?.key === key ? result : undefined;
  const data = current?.data ?? (loaded.get(key) as T | undefined);

  useEffect(() => {
    let alive = true;
    load().then(
      (answer) => {
        loaded.set(key, answer);
        if (alive) setResult({ key, data: answer, failed: false });
      },
      (error) => {
        console.log(`${key}: ${error?.message ?? error}`);
        if (alive) setResult({ key, data: loaded.get(key) as T | undefined, failed: true });
      },
    );
    return () => {
      alive = false;
    };
  }, [key, attempt]);

  const reload = useCallback(() => {
    setResult((last) => last && { ...last, failed: false });
    setAttempt((count) => count + 1);
  }, []);

  return {
    data,
    /** it could not be loaded, and there is nothing to show instead */
    failed: !!current?.failed && data === undefined,
    reload,
  };
};

export default useLoad;
