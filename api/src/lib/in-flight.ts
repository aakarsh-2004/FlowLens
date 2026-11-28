// Share work only while it is running. Completed results and failures are never cached.
export function shareInFlight<Key, Value>(load: (key: Key) => Promise<Value>) {
  const pending = new Map<Key, Promise<Value>>();
  return (key: Key): Promise<Value> => {
    const existing = pending.get(key);
    if (existing) return existing;
    const request = load(key).finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  };
}
