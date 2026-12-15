import { createAdapter } from '@socket.io/redis-adapter';
import type { Server as HttpServer } from 'node:http';
import type { Redis } from 'ioredis';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import type { AuthService } from '../auth/auth.service.js';
import type { PrivacyPolicyService } from '../privacy/privacy.service.js';

export interface RealtimeEventEnvelope {
  eventId: number;
  event: string;
  payload: unknown;
  timestamp: string;
}

export class RealtimeService {
  private io: SocketIOServer | null = null;
  private eventSeq = 0;
  private readonly recentEvents = new Map<string, RealtimeEventEnvelope[]>();
  private readonly lastLocationAt = new Map<string, number>();

  constructor(
    private readonly authService: AuthService,
    private readonly privacy: PrivacyPolicyService,
    private readonly corsOrigins: string[],
  ) {}

  attach(httpServer: HttpServer, pubClient?: Redis, subClient?: Redis): SocketIOServer {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: this.corsOrigins.includes('*') ? true : this.corsOrigins,
        credentials: true,
      },
    });

    if (pubClient && subClient) {
      this.io.adapter(createAdapter(pubClient, subClient));
    }

    const ns = this.io.of('/realtime');

    ns.use(async (socket, next) => {
      try {
        const token =
          (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
          socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');
        if (!token) {
          return next(new Error('Unauthorized'));
        }
        const claims = await this.authService.verifyAccessToken(token);
        socket.data.userId = claims.sub;
        socket.data.username = claims.username;
        next();
      } catch {
        next(new Error('Unauthorized'));
      }
    });

    ns.on('connection', (socket: Socket) => {
      const userId = socket.data.userId as string;
      const userRoom = `user:${userId}`;
      void socket.join(userRoom);

      // Replay missed events if client reconnects with lastEventId
      const lastEventId = Number(socket.handshake.auth?.lastEventId ?? 0);
      if (Number.isFinite(lastEventId) && lastEventId > 0) {
        const buffered = this.recentEvents.get(userRoom) ?? [];
        for (const item of buffered) {
          if (item.eventId > lastEventId) {
            socket.emit(item.event, item);
          }
        }
      }

      socket.on('map:subscribe', (payload: { tileIds?: string[]; bbox?: string }) => {
        const rooms = payload.tileIds?.length
          ? payload.tileIds.slice(0, 12).map((t) => `tile:${t}`)
          : payload.bbox
            ? [`tile:${this.bboxToTileRoom(payload.bbox)}`]
            : [];
        for (const room of rooms) {
          void socket.join(room);
        }
      });

      socket.on('map:unsubscribe', (payload: { tileIds?: string[]; bbox?: string }) => {
        const rooms = payload.tileIds?.length
          ? payload.tileIds.map((t) => `tile:${t}`)
          : payload.bbox
            ? [`tile:${this.bboxToTileRoom(payload.bbox)}`]
            : [];
        for (const room of rooms) {
          void socket.leave(room);
        }
      });

      // Rate-limited live location ping (~1 per 2s)
      socket.on(
        'location:update',
        (payload: {
          activityId: string;
          lat: number;
          lng: number;
          distanceM?: number;
          paceSecPerKm?: number;
          liveLocationAllowed?: boolean;
        }) => {
          const now = Date.now();
          const prev = this.lastLocationAt.get(userId) ?? 0;
          if (now - prev < 2000) {
            return;
          }
          this.lastLocationAt.set(userId, now);

          this.emitToUser(userId, 'activity:metrics', {
            activityId: payload.activityId,
            distanceM: payload.distanceM ?? 0,
            paceSecPerKm: payload.paceSecPerKm ?? null,
          });

          if (payload.liveLocationAllowed !== false) {
            const coarse = this.privacy.coarsenCoordinates(payload.lat, payload.lng);
            const tileRoom = `tile:${Math.floor(coarse.lat * 10)}_${Math.floor(coarse.lng * 10)}`;
            ns.to(tileRoom).emit('nearby:players', {
              players: [
                {
                  id: userId,
                  username: socket.data.username,
                  lat: coarse.lat,
                  lng: coarse.lng,
                  isActive: true,
                },
              ],
            });
          }
        },
      );
    });

    return this.io;
  }

  private bboxToTileRoom(bbox: string): string {
    const [minLng = 0, minLat = 0] = bbox.split(',').map(Number);
    return `${Math.floor(minLat * 10)}_${Math.floor(minLng * 10)}`;
  }

  emitToUser(userId: string, event: string, payload: unknown): RealtimeEventEnvelope {
    const envelope: RealtimeEventEnvelope = {
      eventId: ++this.eventSeq,
      event,
      payload,
      timestamp: new Date().toISOString(),
    };

    const room = `user:${userId}`;
    const list = this.recentEvents.get(room) ?? [];
    list.push(envelope);
    if (list.length > 50) list.shift();
    this.recentEvents.set(room, list);

    if (this.io) {
      this.io.of('/realtime').to(room).emit(event, envelope);
    }
    return envelope;
  }

  emitToAllMapSubscribers(event: string, payload: unknown): void {
    if (this.io) {
      this.io.of('/realtime').emit(event, {
        eventId: ++this.eventSeq,
        event,
        payload,
        timestamp: new Date().toISOString(),
      });
    }
  }

  async close(): Promise<void> {
    if (this.io) {
      await new Promise<void>((resolve) => {
        this.io!.close(() => resolve());
      });
      this.io = null;
    }
  }
}
