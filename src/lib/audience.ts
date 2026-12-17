const ACTOR_KEY = 'north-pole-stream-actor-v1';

export function getActorKey() {
  let value = localStorage.getItem(ACTOR_KEY);
  if (!value || !/^[a-zA-Z0-9-]{12,80}$/.test(value)) {
    value = typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'guest-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(ACTOR_KEY, value);
  }
  return value;
}
