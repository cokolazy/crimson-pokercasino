export type ClassId =
  | 'pyromancer'
  | 'rogue'
  | 'vanguard'
  | 'chronomancer'
  | 'warlock'
  | 'trickster';

export interface ClassDefinition {
  id: ClassId;
  name: string;
  baseHp: number;
  baseMana: number;
  baseArmor: number;
  skillName: string;
  skillManaCost: number;
  skillCooldown: number;
  description: string;
}
