export interface HashEntity {
  id: number;
  x: number;
  y: number;
}

/**
 * 空间哈希网格（review §8：敌群分离不用 Arcade 物理）。
 * 每帧 rebuild + query 邻近实体，用于敌间斥力和 AOE 目标查询。
 */
export class SpatialHash<T extends HashEntity> {
  private cells = new Map<number, T[]>();

  constructor(private cellSize = 64) {}

  private key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  rebuild(entities: Iterable<T>): void {
    this.cells.clear();
    for (const e of entities) {
      const cx = Math.floor(e.x / this.cellSize);
      const cy = Math.floor(e.y / this.cellSize);
      const k = this.key(cx, cy);
      const list = this.cells.get(k);
      if (list) list.push(e);
      else this.cells.set(k, [e]);
    }
  }

  query(x: number, y: number, radius: number): T[] {
    const out: T[] = [];
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCy = Math.floor((y - radius) / this.cellSize);
    const maxCy = Math.floor((y + radius) / this.cellSize);
    const r2 = radius * radius;
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = this.cells.get(this.key(cx, cy));
        if (!list) continue;
        for (const e of list) {
          const dx = e.x - x;
          const dy = e.y - y;
          if (dx * dx + dy * dy <= r2) out.push(e);
        }
      }
    }
    return out;
  }
}
