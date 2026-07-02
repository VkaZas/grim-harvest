import type { GodId } from './blessingTypes';

export interface GodDef {
  id: GodId;
  nameZh: string;
  title: string;
  color: number;
  portrait: string;
  signatureStatus: 'wither' | 'burn' | 'jolt' | 'chill';
}

export const GODS: GodDef[] = [
  { id: 'mors', nameZh: '莫尔斯', title: '收割之神', color: 0x9b7bd4, portrait: 'god_mors', signatureStatus: 'wither' },
  { id: 'vulkan', nameZh: '伏尔甘', title: '燃烬之神', color: 0xe8622c, portrait: 'god_vulkan', signatureStatus: 'burn' },
  { id: 'kaelano', nameZh: '凯拉诺', title: '雷霆之神', color: 0x53c8e8, portrait: 'god_kaelano', signatureStatus: 'jolt' },
  { id: 'vesta', nameZh: '薇丝塔', title: '守护之神', color: 0x9fd6e0, portrait: 'god_vesta', signatureStatus: 'chill' },
];

export const GOD_BY_ID = new Map(GODS.map((g) => [g.id, g]));
