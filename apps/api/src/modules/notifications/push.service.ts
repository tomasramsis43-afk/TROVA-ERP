import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface PushMessage {
  title: string;
  body: string;
  /** Where the phone opens when the notification is tapped. */
  data?: { target: 'today' | 'contracts' | 'sync' | 'alerts' };
}

interface ExpoTicket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

/** Tests (and PUSH_DISABLED=true) never reach Expo. */
export const pushOffline = () => process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined || process.env.PUSH_DISABLED === 'true';

const EXPO_PUSH_URL = process.env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100;

/**
 * Sends push notifications to users' phones through Expo's push service (which relays to Firebase for Android).
 * Never throws: a notification is a courtesy, so a failure is logged and the business action that triggered it stands.
 * In tests nothing leaves the process; the messages are kept in `sent` so a test can check them.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  readonly sent: Array<{ to: string } & PushMessage> = [];

  constructor(private readonly prisma: PrismaService) {}

  async register(userId: string, token: string, platform: string): Promise<void> {
    // A token belongs to one phone; if another user signs in on it, the phone now notifies that user.
    await this.prisma.pushDevice.upsert({ where: { token }, create: { userId, token, platform }, update: { userId, platform } });
  }

  async remove(userId: string, token: string): Promise<void> {
    await this.prisma.pushDevice.deleteMany({ where: { token, userId } });
  }

  async notifyUsers(userIds: string[], message: PushMessage): Promise<number> {
    try {
      const ids = [...new Set(userIds.filter(Boolean))];
      if (!ids.length) return 0;
      const devices = await this.prisma.pushDevice.findMany({ where: { userId: { in: ids } }, select: { token: true } });
      const messages = devices.map((d) => ({ to: d.token, sound: 'default' as const, channelId: 'default', priority: 'high' as const, ...message }));
      for (let i = 0; i < messages.length; i += CHUNK) await this.deliver(messages.slice(i, i + CHUNK));
      return messages.length;
    } catch (err) {
      this.logger.warn(`Push notification not sent: ${(err as Error).message}`);
      return 0;
    }
  }

  private async deliver(messages: Array<{ to: string } & PushMessage>): Promise<void> {
    if (pushOffline()) {
      this.sent.push(...messages);
      return;
    }
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Expo push returned ${res.status}`);
    const tickets = ((await res.json()) as { data?: ExpoTicket[] }).data ?? [];
    const gone: string[] = [];
    tickets.forEach((t, k) => {
      if (t.status !== 'error') return;
      if (t.details?.error === 'DeviceNotRegistered') gone.push(messages[k].to);
      else this.logger.warn(`Push ticket error: ${t.details?.error ?? t.message ?? 'unknown'}`);
    });
    if (gone.length) await this.prisma.pushDevice.deleteMany({ where: { token: { in: gone } } });
  }
}
