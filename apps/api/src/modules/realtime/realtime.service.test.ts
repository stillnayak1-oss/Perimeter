import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { io as ioClient } from 'socket.io-client';
import { loadEnv, resetEnvCache } from '../../config/env.js';
import { AuthService } from '../auth/auth.service.js';
import { PrivacyPolicyService } from '../privacy/privacy.service.js';
import { RealtimeService } from './realtime.service.js';

describe('RealtimeService (/realtime)', () => {
  it('authenticates with access token, delivers user events, and replays missed events on reconnect', async () => {
    resetEnvCache();
    const env = loadEnv({ NODE_ENV: 'test' });

    const fakePrisma: any = {
      user: {
        findFirst: async () => null,
        create: async ({ data }: any) => ({
          id: 'u-rt-1',
          email: data.email,
          username: data.username,
          displayName: data.displayName,
          avatarUrl: null,
          passwordHash: data.passwordHash,
          level: 1,
          xp: 0,
          streakDays: 0,
          deletedAt: null,
        }),
      },
      session: { create: async () => ({}) },
    };
    const auth = new AuthService(
      env,
      fakePrisma,
      { record: async () => {} } as any,
      { send: async () => {} },
    );
    const reg = await auth.register(
      {
        email: 'rt@perimeter.game',
        username: 'rt_runner',
        displayName: 'RT Runner',
        password: 'StrongPassword123!',
      },
      {},
    );

    const httpServer = createServer();
    const realtime = new RealtimeService(auth, new PrivacyPolicyService(), ['*']);
    realtime.attach(httpServer);

    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as { port: number }).port;

    const client = ioClient(`http://127.0.0.1:${port}/realtime`, {
      auth: { token: reg.accessToken },
      transports: ['websocket'],
    });

    await new Promise<void>((resolve, reject) => {
      client.on('connect', () => resolve());
      client.on('connect_error', reject);
    });

    const received = new Promise<any>((resolve) => {
      client.once('capture:progress', resolve);
    });

    const sent = realtime.emitToUser('u-rt-1', 'capture:progress', { progressPct: 55 });
    const msg = await received;
    expect(msg.eventId).toBe(sent.eventId);
    expect(msg.payload.progressPct).toBe(55);

    client.disconnect();

    // Emit another event while offline, then reconnect with lastEventId
    realtime.emitToUser('u-rt-1', 'capture:state', { state: 'nearly_complete' });

    const client2 = ioClient(`http://127.0.0.1:${port}/realtime`, {
      auth: { token: reg.accessToken, lastEventId: sent.eventId },
      transports: ['websocket'],
    });

    const replayed = new Promise<any>((resolve) => {
      client2.once('capture:state', resolve);
    });

    const replayedMsg = await replayed;
    expect(replayedMsg.payload.state).toBe('nearly_complete');

    client2.disconnect();
    await realtime.close();
    httpServer.close();
  });
});
