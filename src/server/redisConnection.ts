// MOCKED — in-memory Redis client for single-process AI Studio runtime (data lost on container sleep)
const store = new Map<string, string>();
const expirations = new Map<string, number>();

function isExpired(key: string): boolean {
  const expiresAt = expirations.get(key);
  if (expiresAt !== undefined && Date.now() > expiresAt) {
    store.delete(key);
    expirations.delete(key);
    return true;
  }
  return false;
}

export interface MockRedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: (string | number)[]): Promise<'OK' | null>;
  del(key: string): Promise<number>;
  incr(key: string): Promise<number>;
  quit(): Promise<'OK'>;
}

export const redis: MockRedisClient = {
  async get(key: string): Promise<string | null> {
    if (isExpired(key)) return null;
    return store.get(key) ?? null;
  },
  async set(key: string, value: string, ...args: (string | number)[]): Promise<'OK' | null> {
    isExpired(key);
    const hasNx = args.some((a) => String(a).toUpperCase() === 'NX');
    if (hasNx && store.has(key)) {
      return null;
    }
    const exIdx = args.findIndex((a) => String(a).toUpperCase() === 'EX');
    if (exIdx !== -1 && typeof args[exIdx + 1] === 'number') {
      expirations.set(key, Date.now() + Number(args[exIdx + 1]) * 1000);
    } else {
      expirations.delete(key);
    }
    store.set(key, value);
    return 'OK';
  },
  async del(key: string): Promise<number> {
    expirations.delete(key);
    return store.delete(key) ? 1 : 0;
  },
  async incr(key: string): Promise<number> {
    if (isExpired(key)) {
      store.delete(key);
    }
    const next = Number(store.get(key) || 0) + 1;
    store.set(key, String(next));
    return next;
  },
  async quit(): Promise<'OK'> {
    return 'OK';
  },
};

export function createRedisConnection(): MockRedisClient {
  return redis;
}
