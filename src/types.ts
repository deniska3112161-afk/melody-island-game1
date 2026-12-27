export type CreatureKind = 'bell' | 'hum' | 'pluck' | 'drum' | 'sprout';

export interface CreatureData {
  id: string;
  name: string;
  kind: CreatureKind;
  x: number;
  z: number;
  level: number;
  muted: boolean;
}

export interface DecorationData {
  type: 'flower' | 'mushroom' | 'lamp';
  x: number;
  z: number;
}

export interface EggData {
  readyAt: number;
  kind: CreatureKind;
}

export interface SaveData {
  coins: number;
  food: number;
  creatures: CreatureData[];
  decorations: DecorationData[];
  egg: EggData | null;
}