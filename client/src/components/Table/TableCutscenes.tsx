import { CLASSES, type ClassId } from '@crimson-holdem/shared';
import { CLASS_VFX_ASSETS } from '../../utils/soundManager';
import { PlayerNameTag } from '../shared/PlayerNameTag';
import { CLASS_VFX_THEMES } from '../ShowdownModal/VictoryFinisher';

export interface AllInCutsceneState {
  playerName: string;
  classId: ClassId;
  betAmount: number;
  potEnergy: number;
  key: number;
}

export interface RoundStartCutsceneState {
  roundNumber: number;
  dealerName: string;
  phaseLabel: string;
  key: number;
}

export interface SkillCutsceneState {
  casterName: string;
  classId: ClassId;
  skillName: string;
  callout: string;
  key: number;
}

interface TableCutscenesProps {
  allInCutscene: AllInCutsceneState | null;
  roundStartCutscene: RoundStartCutsceneState | null;
  skillCutscene?: SkillCutsceneState | null;
}

export function TableCutscenes({
  allInCutscene,
  roundStartCutscene,
  skillCutscene = null,
}: TableCutscenesProps) {
  return (
    <>
      {/* 16-bit ROUND START Transition Cutscene */}
      {roundStartCutscene && (
        <div
          key={`round-cutscene-${roundStartCutscene.key}`}
          className="pointer-events-none fixed left-1/2 top-[43%] z-40 w-[92vw] max-w-[440px] animate-cutscene-round"
          aria-live="polite"
        >
          <div className="relative bg-gradient-to-b from-[#23192F]/96 via-[#151220]/98 to-[#0E0C16]/96 border-[4px] border-[#F2B84B] px-4 py-3 sm:px-6 sm:py-3.5 text-center shadow-[inset_0_0_0_2px_#7C4A12,0_0_28px_rgba(242,184,75,0.55),0_7px_0_#08090F]">
            {/* Top decorative pixel gold bar */}
            <div className="mx-auto mb-1.5 flex items-center justify-center gap-2">
              <span className="h-[3px] w-8 sm:w-12 bg-[#F2B84B]" />
              <span className="font-pixel-title text-[8px] sm:text-[10px] text-[#7DD3FC] tracking-[0.22em]">
                RONDE DIMULAI
              </span>
              <span className="h-[3px] w-8 sm:w-12 bg-[#F2B84B]" />
            </div>

            <div
              className="font-pixel-title text-lg sm:text-2xl text-[#FFE45E] tracking-[0.14em] leading-none"
              style={{
                textShadow:
                  '2px 0 0 #090B12, -2px 0 0 #090B12, 0 2px 0 #090B12, 0 -2px 0 #090B12, 0 4px 0 #7C2D12',
              }}
            >
              ROUND {roundStartCutscene.roundNumber}
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-[9px] sm:text-[11px] font-pixel-ui font-bold text-[#F1F5F9]">
              <span className="inline-flex items-center gap-1.5 bg-[#1E2438] border-2 border-[#3B445E] px-2 py-0.5">
                <img
                  src="/assets/ui/dealer_coin.png"
                  alt="Dealer"
                  draggable={false}
                  className="w-4 h-4 pixelated"
                />
                <span className="font-pixel-title text-[8px] text-[#94A3B8]">DEALER</span>
                <span className="bg-[#10182E] border border-[#FFE45E] px-1.5 py-0.5 font-pixel-title text-[9px] sm:text-[10px] text-[#FFE45E] min-w-[18px] text-center">
                  {roundStartCutscene.dealerName}
                </span>
              </span>
              <span className="bg-[#123726] border-2 border-[#2F7A46] px-2 py-0.5 font-pixel-title text-[8px] sm:text-[9px] text-[#86EFAC]">
                {roundStartCutscene.phaseLabel}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 16-bit ALL-IN Dramatic Notification Cutscene */}
      {allInCutscene && (
        <div
          key={`allin-cutscene-${allInCutscene.key}`}
          className="pointer-events-none fixed left-1/2 top-[47%] z-40 w-[92vw] max-w-[460px] animate-cutscene-allin"
          aria-live="assertive"
        >
          {(() => {
            const theme = CLASS_VFX_THEMES[allInCutscene.classId];
            const className = CLASSES[allInCutscene.classId].name.toUpperCase();
            return (
              <div className="relative bg-gradient-to-b from-[#450A0A]/96 via-[#1F0B16]/98 to-[#120810]/96 border-[4px] px-4 py-3 sm:px-5 sm:py-3.5 animate-allin-border-flash">
                <div className="flex items-center justify-center gap-3 sm:gap-4">
                  {/* Player Class Portrait */}
                  <div
                    className="relative shrink-0 w-12 h-12 sm:w-16 sm:h-16 border-[3px] border-[#FFE45E] bg-[#120C14] overflow-hidden shadow-[0_3px_0_#000]"
                    style={{ boxShadow: `0 0 14px ${theme.glowColor}, 0 3px 0 #000` }}
                  >
                    <img
                      src={`/assets/portraits/${allInCutscene.classId}.png`}
                      alt={className}
                      draggable={false}
                      className="h-full w-full object-cover pixelated"
                    />
                  </div>

                  {/* ALL-IN Banner Text */}
                  <div className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-1.5">
                      <img
                        src="/assets/ui/chip_stack.png"
                        alt="Chips"
                        draggable={false}
                        className="w-6 h-5 sm:w-7 sm:h-6 pixelated drop-shadow-[0_2px_0_#000]"
                      />
                      <span
                        className="font-pixel-title text-lg sm:text-2xl text-[#FFE45E] tracking-[0.12em] leading-none"
                        style={{
                          textShadow:
                            '2px 0 0 #090B12, -2px 0 0 #090B12, 0 2px 0 #090B12, 0 -2px 0 #090B12, 0 4px 0 #991B1B',
                        }}
                      >
                        ALL IN!
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 leading-tight">
                      <PlayerNameTag
                        nickname={allInCutscene.playerName}
                        classId={allInCutscene.classId}
                        prefix="PLAYER"
                        highlight
                      />
                    </div>

                    <div className="mt-1.5 flex items-center gap-2 font-pixel-title text-[9px] sm:text-[10px]">
                      <span className="bg-[#0F131F] border border-[#F2B84B] px-2 py-0.5 text-[#FFE45E]">
                        BET: {allInCutscene.betAmount}
                      </span>
                      <span className="bg-[#0F131F] border border-[#EF4444] px-2 py-0.5 text-[#FCA5A5]">
                        POT: {allInCutscene.potEnergy}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
      {/* 16-bit CLASS SKILL CAST Cut-In Cutscene (~1.15s, non-blocking) */}
      {skillCutscene && (() => {
        const theme = CLASS_VFX_THEMES[skillCutscene.classId];
        const classDef = CLASSES[skillCutscene.classId];
        return (
          <div
            key={`skill-cutscene-${skillCutscene.key}`}
            className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
            aria-live="polite"
          >
            {/* Subtle class-colored screen impact flash */}
            <div
              className="absolute inset-0 animate-impact-flash"
              style={{ background: theme.flashBg }}
            />

            {/* Sweeping Energy Speed Ribbon behind the Cut-In Box */}
            <div
              className="absolute left-[-8%] top-[46%] h-12 sm:h-16 w-[116%] animate-skill-cutin-streak"
              style={{
                background: theme.beamGradient,
                boxShadow: `0 0 28px ${theme.glowColor}`,
              }}
            />

            {/* Centered 16-bit Dark-Fantasy Skill Cut-In Frame */}
            <div className="absolute left-1/2 top-[46%] w-[92vw] max-w-[460px] animate-cutscene-skill">
              <div
                className="relative bg-gradient-to-r from-[#140F1F]/96 via-[#1B172B]/98 to-[#120E1D]/96 border-[4px] px-3 py-2.5 sm:px-4 sm:py-3 overflow-hidden"
                style={{
                  borderColor: theme.ringBorder,
                  boxShadow: `inset 0 0 0 2px #090B12, 0 0 26px ${theme.glowColor}, 0 6px 0 #090A10`,
                }}
              >
                {/* Corner Pixel Sparkles */}
                <span
                  className="pointer-events-none absolute left-2 top-1 font-pixel-title text-[9px] text-[#FFE45E] animate-sparkle-twinkle"
                  style={{ animationDelay: '0ms' }}
                >
                  ✦
                </span>
                <span
                  className="pointer-events-none absolute right-2 bottom-1 font-pixel-title text-[9px] animate-sparkle-twinkle"
                  style={{ color: theme.accentText, animationDelay: '220ms' }}
                >
                  ✦
                </span>

                <div className="relative z-10 flex items-center justify-between gap-2.5 sm:gap-3.5">
                  {/* Left: Class Portrait + Expanding Energy Ring */}
                  <div className="relative shrink-0">
                    <div
                      className="absolute left-1/2 top-1/2 h-16 w-16 sm:h-20 sm:w-20 rounded-full border-[3px] animate-energy-wave"
                      style={{
                        borderColor: theme.ringBorder,
                        boxShadow: `0 0 16px ${theme.glowColor}`,
                      }}
                    />
                    <div
                      className="relative z-10 w-13 h-13 sm:w-16 sm:h-16 bg-[#120C14] border-[3px] border-[#FFE45E] overflow-hidden"
                      style={{ boxShadow: `0 0 14px ${theme.glowColor}, 0 3px 0 #000` }}
                    >
                      <img
                        src={`/assets/portraits/${skillCutscene.classId}.png`}
                        alt={classDef.name}
                        draggable={false}
                        className="h-full w-full object-cover pixelated"
                      />
                    </div>
                  </div>

                  {/* Center: Caster Name + Class + Skill Name + Effect Callout */}
                  <div className="min-w-0 flex-1 flex flex-col items-start gap-1 text-left">
                    <PlayerNameTag
                      nickname={skillCutscene.casterName}
                      classId={skillCutscene.classId}
                      highlight
                    />

                    <div
                      className="font-pixel-title text-xs sm:text-base tracking-wider leading-tight truncate max-w-full"
                      style={{
                        color: theme.accentText,
                        textShadow:
                          '2px 0 0 #090B12, -2px 0 0 #090B12, 0 2px 0 #090B12, 0 -2px 0 #090B12, 0 3px 0 #000',
                      }}
                    >
                      {skillCutscene.skillName.toUpperCase()}!
                    </div>

                    {skillCutscene.callout && (
                      <span
                        className="inline-block border-2 border-[#090B12] px-2 py-0.5 font-pixel-title text-[8px] sm:text-[9px] tracking-wider shadow-[0_2px_0_#000] truncate max-w-full"
                        style={{
                          backgroundColor: theme.badgeBg,
                          color: '#FFFFFF',
                        }}
                      >
                        {skillCutscene.callout}
                      </span>
                    )}
                  </div>

                  {/* Right: Class VFX Sprite Pop & Glow */}
                  <div className="relative shrink-0 w-14 h-14 sm:w-20 sm:h-20 flex items-center justify-center">
                    <img
                      src={CLASS_VFX_ASSETS[skillCutscene.classId]}
                      alt={`${classDef.name} VFX`}
                      draggable={false}
                      className="w-14 h-14 sm:w-20 sm:h-20 object-contain pixelated animate-skill-cutin-vfx"
                      style={{
                        filter: `drop-shadow(0 0 16px ${theme.glowColor})`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
