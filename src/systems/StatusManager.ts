import { STATUS_DEFS, type StatusId } from '../data/statusDefs';

export interface EnemyFlags {
  noExecute?: boolean;
  noInstakill?: boolean;
  freezeImmune?: boolean;
  ccResist?: boolean;
}

export interface StatusHost {
  id: number;
  flags: EnemyFlags;
  maxHp: number;
  hp: number;
  isElite: boolean;
  isBoss: boolean;
}

export interface TickDamage {
  hostId: number;
  amount: number;
  damageType: 'dot';
}

interface StatusEntry {
  stacks: number;
  expiresAt: number;
}

export class StatusManager {
  private byHost = new Map<number, Map<StatusId, StatusEntry>>();

  /** ON_STATUS_APPLIED 出口，由 EffectEngine 订阅 */
  onApply: ((host: StatusHost, s: StatusId) => void) | null = null;

  apply(host: StatusHost, s: StatusId, stacks: number, now: number): void {
    if (s === 'freeze' && host.flags.freezeImmune) return;
    const def = STATUS_DEFS[s];
    let statuses = this.byHost.get(host.id);
    if (!statuses) {
      statuses = new Map();
      this.byHost.set(host.id, statuses);
    }
    const entry = statuses.get(s);
    const duration = host.flags.ccResist && (s === 'chill' || s === 'freeze') ? def.duration / 2 : def.duration;
    if (entry) {
      entry.stacks = Math.min(def.maxStacks, entry.stacks + stacks);
      entry.expiresAt = now + duration; // 施加刷新时长
    } else {
      statuses.set(s, { stacks: Math.min(def.maxStacks, stacks), expiresAt: now + duration });
    }
    this.onApply?.(host, s);
  }

  stacks(host: StatusHost, s: StatusId): number {
    return this.byHost.get(host.id)?.get(s)?.stacks ?? 0;
  }

  has(host: StatusHost, s: StatusId): boolean {
    return this.stacks(host, s) > 0;
  }

  statusCount(host: StatusHost): number {
    return this.byHost.get(host.id)?.size ?? 0;
  }

  consumeStack(host: StatusHost, s: StatusId): void {
    const statuses = this.byHost.get(host.id);
    const entry = statuses?.get(s);
    if (!entry || !statuses) return;
    entry.stacks -= 1;
    if (entry.stacks <= 0) statuses.delete(s);
  }

  /** 过期清理 + DoT 结算。dtSec 为本次 tick 覆盖的秒数。 */
  tick(hosts: StatusHost[], now: number, dtSec: number): TickDamage[] {
    const out: TickDamage[] = [];
    for (const host of hosts) {
      const statuses = this.byHost.get(host.id);
      if (!statuses) continue;
      let dotTotal = 0;
      let dotCap = Infinity;
      for (const [s, entry] of statuses) {
        if (now >= entry.expiresAt) {
          statuses.delete(s);
          continue;
        }
        const def = STATUS_DEFS[s];
        if (def.dotPctPerStack) {
          dotTotal += host.maxHp * def.dotPctPerStack * entry.stacks;
          if ((host.isElite || host.isBoss) && def.dotCapElite !== undefined) {
            dotCap = Math.min(dotCap, def.dotCapElite);
          }
        }
      }
      if (dotTotal > 0) {
        const perSec = (host.isElite || host.isBoss) && dotCap !== Infinity ? Math.min(dotTotal, dotCap) : dotTotal;
        out.push({ hostId: host.id, amount: perSec * dtSec, damageType: 'dot' });
      }
      if (statuses.size === 0) this.byHost.delete(host.id);
    }
    return out;
  }

  clear(host: StatusHost): void {
    this.byHost.delete(host.id);
  }

  /** 对象池复用前必须调用，防止 id 复用串状态 */
  release(hostId: number): void {
    this.byHost.delete(hostId);
  }
}
