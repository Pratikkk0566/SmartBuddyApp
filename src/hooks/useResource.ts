import { useCallback, useEffect, useRef, useState } from "react";
export function useResource<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const id = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const result = await loader();
      if (generation.current === id) setData(result);
    } catch (e) {
      if (generation.current === id) {
        setData(null);
        setError(e instanceof Error ? e.message : "Unable to load records.");
      }
    } finally {
      if (generation.current === id) setLoading(false);
    }
  }, [loader]);
  useEffect(() => {
    let disposed = false;
    const counter = generation;
    void Promise.resolve().then(() => {
      if (!disposed) void reload();
    });
    return () => {
      disposed = true;
      counter.current++;
    };
  }, [reload]);
  return { data, loading, error, reload };
}
