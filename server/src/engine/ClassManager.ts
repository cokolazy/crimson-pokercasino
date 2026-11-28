import {
  CLASSES,
  type ClassDefinition,
  type ClassId,
  type PlayerState,
  type RoomState,
  type VfxEventPayload,
} from '@crimson-holdem/shared';
import type { Deck } from './Deck';
import { applyDamageWithShield } from './CombatSystem';

const ALL_CLASS_IDS: readonly ClassId[] = [
  'pyromancer',
  'rogue',
  'vanguard',
  'chronomancer',
  'warlock',
  'trickster',
];

const PYROMANCER_SKILL_DAMAGE = 6;
const PYROMANCER_BURN_STACK = 8;
const ROGUE_SLASH_DAMAGE = 5;
const VANGUARD_SHIELD_ARMOR = 6;
const WARLOCK_DRAIN_AMOUNT = 8;
const TRICKSTER_MIRAGE_DAMAGE = 4;

export interface UseSkillContext {
  targetPlayerId?: string;
  targetCardIndex?: number;
  deck?: Deck;
  peekGrants?: Map<string, Set<string>>;
}

export class ClassManager {
  /**
   * Memilih kelas karakter secara acak dari 6 kelas, sebisa mungkin menghindari daftar kelas yang dikecualikan.
   */
  public rollRandomClass(excludeClassIds: readonly (ClassId | null | undefined)[] = []): ClassDefinition {
    const excluded = new Set(excludeClassIds.filter((c): c is ClassId => Boolean(c)));
    const preferred = ALL_CLASS_IDS.filter((id) => !excluded.has(id));
    const pool = preferred.length > 0 ? preferred : ALL_CLASS_IDS;
    const chosenId = pool[Math.floor(Math.random() * pool.length)] ?? 'pyromancer';
    return CLASSES[chosenId];
  }

  /**
   * Menerapkan baseHp, baseMana, dan baseArmor kelas ke PlayerState.
   */
  public applyClassStats(player: PlayerState, classId: ClassId): PlayerState {
    const def = CLASSES[classId];
    player.classId = classId;
    player.hp = def.baseHp;
    player.maxHp = def.baseHp;
    player.mana = def.baseMana;
    player.armor = def.baseArmor;
    player.burnDamage = 0;
    player.skillCooldownLeft = 0;
    return player;
  }

  /**
   * Fitur 1x Reroll Class di fase LOBBY sebelum pertandingan dimulai.
   */
  public rerollClass(player: PlayerState, otherTakenClasses: readonly (ClassId | null)[] = []): PlayerState {
    if (player.hasRerolledClass) {
      throw new Error('Reroll class hanya dapat digunakan 1 kali per pertandingan.');
    }

    const nextDef = this.rollRandomClass([player.classId, ...otherTakenClasses]);
    this.applyClassStats(player, nextDef.id);
    player.hasRerolledClass = true;
    return player;
  }

  /**
   * Mereset armor sementara (mis. bonus Vanguard Shield) kembali ke baseArmor saat ronde baru.
   */
  public resetRoundArmor(player: PlayerState): void {
    if (!player.classId) return;
    player.armor = CLASSES[player.classId].baseArmor;
  }

  /**
   * Validasi biaya MP & cooldown lalu mengeksekusi efek skill aktif sesuai kelas caster.
   */
  public useSkill(
    room: RoomState,
    casterId: string,
    context: UseSkillContext = {}
  ): VfxEventPayload {
    const caster = room.players.find((p) => p.id === casterId);
    if (!caster) {
      throw new Error('Pemain caster tidak ditemukan di room.');
    }
    if (caster.status !== 'active') {
      throw new Error('Hanya pemain aktif yang dapat menggunakan skill.');
    }
    if (!caster.classId) {
      throw new Error('Pemain belum memiliki kelas karakter.');
    }

    const def = CLASSES[caster.classId];
    if (caster.skillCooldownLeft > 0) {
      throw new Error(`Skill ${def.skillName} masih cooldown (${caster.skillCooldownLeft} ronde).`);
    }
    if (caster.mana < def.skillManaCost) {
      throw new Error(`Mana tidak cukup untuk ${def.skillName} (butuh ${def.skillManaCost} MP).`);
    }

    const activeOpponents = room.players.filter(
      (p) => p.id !== caster.id && p.status === 'active'
    );
    const pickTarget = (): PlayerState | undefined => {
      if (context.targetPlayerId) {
        const explicit = activeOpponents.find((p) => p.id === context.targetPlayerId);
        if (explicit) return explicit;
      }
      return activeOpponents[0];
    };

    // Validasi target sebelum memotong MP & cooldown (khusus skill yang wajib target)
    const chosenTarget = pickTarget();
    if (caster.classId === 'rogue' && !chosenTarget) {
      throw new Error('Pilih lawan aktif untuk Shadow Peek.');
    }

    // Potong MP & aktifkan cooldown
    caster.mana = Math.max(0, caster.mana - def.skillManaCost);
    caster.skillCooldownLeft = def.skillCooldown;

    switch (caster.classId) {
      case 'pyromancer': {
        const target = chosenTarget;
        if (!target) {
          return {
            casterId: caster.id,
            classId: caster.classId,
            skillName: def.skillName,
            callout: 'IGNITE!',
          };
        }
        const applied = applyDamageWithShield(target, PYROMANCER_SKILL_DAMAGE);
        target.burnDamage += PYROMANCER_BURN_STACK;
        return {
          casterId: caster.id,
          classId: caster.classId,
          skillName: def.skillName,
          targetPlayerId: target.id,
          damage: applied.totalApplied,
          callout: `IGNITE -${applied.totalApplied} & BURN!`,
        };
      }

      case 'rogue': {
        const target = chosenTarget!;
        const applied = applyDamageWithShield(target, ROGUE_SLASH_DAMAGE);
        if (context.peekGrants) {
          let targets = context.peekGrants.get(caster.id);
          if (!targets) {
            targets = new Set<string>();
            context.peekGrants.set(caster.id, targets);
          }
          targets.add(target.id);
        }
        return {
          casterId: caster.id,
          classId: caster.classId,
          skillName: def.skillName,
          targetPlayerId: target.id,
          damage: applied.totalApplied,
          callout: 'SHADOW PEEK!',
        };
      }

      case 'vanguard': {
        caster.armor += VANGUARD_SHIELD_ARMOR;
        return {
          casterId: caster.id,
          classId: caster.classId,
          skillName: def.skillName,
          callout: `+${VANGUARD_SHIELD_ARMOR} SHIELD!`,
        };
      }

      case 'chronomancer': {
        const idx =
          typeof context.targetCardIndex === 'number' &&
          context.targetCardIndex >= 0 &&
          context.targetCardIndex <= 4
            ? Math.floor(context.targetCardIndex)
            : Math.min(4, room.communityCards.length);
        room.lockedCardIndex = idx;
        return {
          casterId: caster.id,
          classId: caster.classId,
          skillName: def.skillName,
          targetCardIndex: idx,
          callout: `LOCK SLOT #${idx + 1}!`,
        };
      }

      case 'warlock': {
        const target = pickTarget();
        if (!target) {
          return {
            casterId: caster.id,
            classId: caster.classId,
            skillName: def.skillName,
            callout: 'SOUL SIPHON!',
          };
        }
        const applied = applyDamageWithShield(target, WARLOCK_DRAIN_AMOUNT);
        const heal = Math.max(0, Math.min(caster.maxHp - caster.hp, applied.totalApplied));
        caster.hp = Math.min(caster.maxHp, caster.hp + heal);
        return {
          casterId: caster.id,
          classId: caster.classId,
          skillName: def.skillName,
          targetPlayerId: target.id,
          damage: applied.totalApplied,
          heal,
          callout: `DRAIN -${applied.totalApplied} / +${heal} HP!`,
        };
      }

      case 'trickster': {
        if (context.deck && context.deck.remaining() > 0 && caster.holeCards && caster.holeCards.length > 0) {
          const swapIdx = context.targetCardIndex === 1 && caster.holeCards.length > 1 ? 1 : 0;
          const drawn = context.deck.draw(1)[0];
          if (drawn) {
            caster.holeCards[swapIdx] = drawn;
          }
        }
        const target = pickTarget();
        let dmg: number | undefined;
        if (target) {
          const applied = applyDamageWithShield(target, TRICKSTER_MIRAGE_DAMAGE);
          dmg = applied.totalApplied;
        }
        return {
          casterId: caster.id,
          classId: caster.classId,
          skillName: def.skillName,
          targetPlayerId: target?.id,
          damage: dmg,
          callout: 'MIRAGE SWAP!',
        };
      }
    }
  }
}
