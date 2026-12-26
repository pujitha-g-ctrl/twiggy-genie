import type { Response } from 'express';

export type GroupSyncEventType =
  | 'connected'
  | 'user:joined'
  | 'user:left'
  | 'item:added'
  | 'item:updated'
  | 'item:removed'
  | 'invite:regenerated'
  | 'group:ordered'
  | 'group:cancelled';

interface GroupSubscriber {
  id: string;
  userId: string;
  res: Response;
}

const rooms = new Map<string, Set<GroupSubscriber>>();

function writeSse(res: Response, event: string, data: unknown): void {
  try {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Subscriber likely disconnected; cleanup runs on req 'close'
  }
}

export function subscribeToGroup(
  codeRaw: string,
  userId: string,
  res: Response,
  initialPayload: unknown
): () => void {
  const code = codeRaw.trim().toUpperCase();
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sub: GroupSubscriber = {
    id: `${userId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    userId,
    res,
  };

  let set = rooms.get(code);
  if (!set) {
    set = new Set();
    rooms.set(code, set);
  }
  set.add(sub);

  writeSse(res, 'connected', {
    event: 'connected',
    group_code: code,
    group: initialPayload,
    timestamp: Date.now(),
  });

  const heartbeat = setInterval(() => {
    try {
      res.write(': keep-alive\n\n');
    } catch {
      cleanup();
    }
  }, 25000);

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    const current = rooms.get(code);
    if (current) {
      current.delete(sub);
      if (current.size === 0) {
        rooms.delete(code);
      }
    }
    try {
      res.end();
    } catch {
      // Ignore already-ended response
    }
  };

  return cleanup;
}

export function broadcastGroupEvent(
  codeRaw: string,
  event: GroupSyncEventType,
  actorUserId: string,
  group: unknown
): void {
  const code = codeRaw.trim().toUpperCase();
  const set = rooms.get(code);
  if (!set || set.size === 0) return;

  const payload = {
    event,
    group_code: code,
    actor_user_id: actorUserId,
    group,
    timestamp: Date.now(),
  };

  for (const sub of Array.from(set)) {
    writeSse(sub.res, event, payload);
  }
}

export function getActiveGroupSubscriberCount(codeRaw: string): number {
  const code = codeRaw.trim().toUpperCase();
  return rooms.get(code)?.size ?? 0;
}
