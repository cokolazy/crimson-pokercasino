import { CLASSES, TURN_TIMER_SECONDS, type Card, type ClassId, type PlayerState } from '@crimson-holdem/shared';
import { SpritePortrait } from '../shared/SpritePortrait';
import { PixelCard } from '../shared/PixelCard';
import { EMOTE_MAP, type PlayerChatBubble } from '../shared/emoteConfig';

export interface FloatingCombatText {
  text: string;
  tone: 'damage' | 'heal' | 'status' | 'eliminated';
  key: number;
}

interface OpponentPanelProps {
  player: PlayerState;
  isDealer: boolean;
  isActiveTurn: boolean;
  isThinking?: boolean;
  isWinner?: boolean;
  secondsLeft: number;
  isHit?: boolean;
  floatingText?: FloatingCombatText | null;
  chatBubble?: PlayerChatBubble | null;
  selectableForSkill?: boolean;
  peekedCard?: Card | null;
  revealedCards?: Card[] | null;
  onSelectOpponentCard?: (playerId: string, cardIndex: number) => void;
  angle?: 'left' | 'center' | 'right';
  compactMobile?: boolean;
}

export function OpponentPanel({
  player,
  isDealer,
  isActiveTurn,
  isThinking = false,
  isWinner = false,
  secondsLeft,
  isHit = false,
  floatingText = null,
  chatBubble = null,
  selectableForSkill = false,
  peekedCard = null,
  revealedCards = null,
  onSelectOpponentCard,
  angle = 'center',
  compactMobile = false,
}: OpponentPanelProps) {
  const classId: ClassId = player.classId ?? 'pyromancer';
  const classDef = CLASSES[classId];
  const hpPct = Math.max(0, Math.min(100, (player.hp / Math.max(1, player.maxHp)) * 100));
  const mpPct = Math.max(0, Math.min(100, (player.mana / Math.max(1, classDef.baseMana)) * 100));
  const timerPct = Math.max(0, Math.min(100, (secondsLeft / TURN_TIMER_SECONDS) * 100));
  const isUrgent = secondsLeft <= 5;
  const isFolded = player.status === 'folded';
  const isKO = player.status === 'eliminated' || player.hp <= 0;
  const isAllIn = !isKO && !isFolded && player.hp <= 1;
  const hasSkillCd = player.skillCooldownLeft > 0;

  const cardTilt =
    angle === 'left'
      ? 'sm:-rotate-12'
      : angle === 'right'
        ? 'sm:rotate-12'
        : 'rotate-0';

  const hasStatusIcons = player.armor > 0 || player.burnDamage > 0 || hasSkillCd;
  const combatFloat = floatingText && floatingText.tone !== 'status' ? floatingText : null;
  const actionBadge = floatingText && floatingText.tone === 'status' ? floatingText : null;

  return (
    <div className="relative min-w-0 w-full sm:flex-1 sm:max-w-[340px] flex flex-col items-center gap-0.5 sm:gap-2">
      {/* Floating Damage / Heal / ELIMINATED Callout (never used for action status badges) */}
      {combatFloat && (
        <div
          key={`opp-float-${combatFloat.key}`}
          className={`pointer-events-none absolute left-1/2 -top-2 z-50 font-pixel-title whitespace-nowrap animate-float-damage ${
            combatFloat.tone === 'eliminated'
              ? 'bg-[#991B1B] border-[3px] border-[#090B12] px-2.5 py-0.5 text-[10px] sm:text-xs text-[#FFF5F5] shadow-[0_3px_0_#000]'
              : combatFloat.tone === 'damage'
                ? 'pixel-text-outline text-xs sm:text-base text-[#FF4D4D] drop-shadow-[0_0_8px_rgba(255,77,77,0.75)]'
                : 'pixel-text-outline text-xs sm:text-base text-[#4ADE80] drop-shadow-[0_0_8px_rgba(74,222,128,0.75)]'
          }`}
        >
          {combatFloat.text}
        </div>
      )}

      {/* Brief 16-bit Chat / Emote Reaction Bubble near Opponent Panel */}
      {chatBubble && (() => {
        const em = chatBubble.emote ? EMOTE_MAP[chatBubble.emote] : null;
        return (
          <div
            key={`opp-bubble-${chatBubble.key}`}
            className="pointer-events-none absolute right-0 -bottom-1 translate-y-full z-50 max-w-[180px] sm:max-w-[220px] border-[3px] border-[#090B12] px-2 py-1 shadow-[0_4px_0_#000] animate-showdown-card-in"
            style={{
              backgroundColor: em ? em.bg : '#191E30',
              borderColor: em ? em.border : '#FFE45E',
            }}
          >
            <div className="flex items-center gap-1.5 leading-tight">
              {em && (
                <span
                  className="font-pixel-title text-[10px] sm:text-xs shrink-0"
                  style={{ color: em.text }}
                >
                  {em.face}
                </span>
              )}
              <span className="font-pixel-ui text-[9px] sm:text-[10px] font-bold text-[#F8FAFC] break-words">
                {chatBubble.text ?? em?.label}
              </span>
            </div>
          </div>
        );
      })()}

      {/* Active Turn Countdown Bar cleanly above panel (with subtle THINKING... status when AI is deciding) */}
      {isActiveTurn && !isKO && (
        <div
          className={`relative w-full h-3.5 sm:h-4 bg-[#10131C] border-2 border-[#090B12] overflow-hidden shadow-[0_2px_0_#000] ${
            isUrgent ? 'animate-timer-urgent-shake' : ''
          }`}
        >
          <div
            className={`h-full transition-all duration-300 ${
              isUrgent ? 'animate-timer-urgent' : 'bg-gradient-to-r from-[#C87D20] to-[#FFE45E]'
            }`}
            style={{ width: `${timerPct}%` }}
          />
          {isThinking && !isFolded && (
            <span className="pixel-text-outline absolute inset-0 flex items-center justify-center font-pixel-title text-[6px] sm:text-[8px] text-[#FFFBEB] tracking-widest animate-pulse">
              THINKING...
            </span>
          )}
        </div>
      )}

      {/* Main Opponent HUD Box — compact anti-wrap on mobile (<640px), horizontal on sm+ */}
      <div
        className={`relative w-full ${compactMobile ? 'p-1' : 'p-1.5'} sm:p-2.5 transition-all ${
          isWinner && !isKO
            ? 'pixel-panel-active ring-2 ring-[#FFE45E]'
            : isActiveTurn && !isKO
              ? `pixel-panel-active ${
                  isUrgent
                    ? 'animate-timer-urgent-shake'
                    : isThinking
                      ? 'ring-2 ring-[#FFE45E]/85 shadow-[0_0_16px_rgba(255,228,94,0.45)]'
                      : ''
                }`
              : 'pixel-panel'
        } ${isKO ? 'opacity-65 saturate-50' : isFolded ? 'opacity-65 saturate-75' : ''}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5">
          {/* Top Mobile Row (Portrait + Single-Line Truncated Name/Class) / Desktop Left Portrait */}
          <div className="flex items-center gap-1 sm:contents min-w-0">
            <SpritePortrait
              classId={classId}
              hit={isHit}
              eliminated={isKO}
              sizeClass={`${compactMobile ? 'w-6 h-6' : 'w-8 h-8'} sm:w-14 sm:h-14 lg:w-16 lg:h-16`}
            />

            {/* Mobile-only Name + Class Name (strictly single-line truncate, never vertical char breaks) */}
            <div className="min-w-0 flex-1 overflow-hidden flex flex-col leading-none gap-0.5 sm:hidden">
              <span
                className={`pixel-text-outline font-pixel-ui font-bold text-[#F8F9FA] leading-tight whitespace-nowrap truncate ${
                  compactMobile ? 'text-[8px]' : 'text-[9px]'
                }`}
              >
                {player.nickname}
              </span>
              <span
                className={`pixel-text-outline font-pixel-title text-[#FFE45E] leading-tight whitespace-nowrap truncate ${
                  compactMobile ? 'text-[6px]' : 'text-[7px]'
                }`}
              >
                {classDef.name.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Middle Info Column: Desktop Name/Class + Full-Width HP & MP Bars */}
          <div className="min-w-0 flex-1 flex flex-col gap-0.5 sm:gap-1.5">
            {/* Desktop Name directly above Full Class Name (never truncated with ...) */}
            <div className="hidden sm:flex flex-col leading-none gap-0.5">
              <span className="pixel-text-outline font-pixel-ui text-xs font-bold text-[#F8F9FA] tracking-wide leading-tight">
                {player.nickname}
              </span>
              <span className="pixel-text-outline font-pixel-title text-[10px] lg:text-xs text-[#FFE45E] tracking-wide leading-tight">
                {classDef.name.toUpperCase()}
              </span>
            </div>

            {/* HP Bar with crisp pixelated icon & clear numbers */}
            <div className="flex items-center gap-1 sm:gap-1.5">
              <img
                src="/assets/ui/icon_hp.png"
                alt="HP"
                draggable={false}
                className={`${compactMobile ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} sm:w-4 sm:h-4 pixelated shrink-0`}
              />
              <div
                className={`relative ${compactMobile ? 'h-3' : 'h-3.5'} sm:h-[18px] flex-1 bg-[#0E1018] border-2 border-[#06070C]`}
              >
                <div
                  className="h-full bg-[#D92525] shadow-[inset_0_2px_0_#FF6B6B,inset_0_-2px_0_#8F1414]"
                  style={{ width: `${hpPct}%` }}
                />
                <span
                  className={`pixel-text-outline absolute inset-0 flex items-center justify-center font-bold text-white whitespace-nowrap ${
                    compactMobile ? 'text-[7px]' : 'text-[8px]'
                  } sm:text-[10px]`}
                >
                  {player.hp}/{player.maxHp}
                </span>
              </div>
            </div>

            {/* MP Bar with crisp pixelated icon & clear numbers */}
            <div className="flex items-center gap-1 sm:gap-1.5">
              <img
                src="/assets/ui/icon_mp.png"
                alt="MP"
                draggable={false}
                className={`${compactMobile ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} sm:w-4 sm:h-4 pixelated shrink-0`}
              />
              <div
                className={`relative ${compactMobile ? 'h-3' : 'h-3.5'} sm:h-[18px] flex-1 bg-[#0E1018] border-2 border-[#06070C]`}
              >
                <div
                  className="h-full bg-[#2574DB] shadow-[inset_0_2px_0_#7AD7FF,inset_0_-2px_0_#16488C]"
                  style={{ width: `${mpPct}%` }}
                />
                <span
                  className={`pixel-text-outline absolute inset-0 flex items-center justify-center font-bold text-white whitespace-nowrap ${
                    compactMobile ? 'text-[7px]' : 'text-[8px]'
                  } sm:text-[10px]`}
                >
                  {player.mana}/{classDef.baseMana}
                </span>
              </div>
            </div>

            {/* Mobile compact inline status strip (Shield / Burn / Cooldown Lock) */}
            {hasStatusIcons && (
              <div className="flex sm:hidden items-center gap-1.5 pt-0.5 overflow-hidden">
                {player.armor > 0 && (
                  <span className="pixel-text-outline flex items-center gap-0.5 text-[7px] font-bold text-[#F2B84B] whitespace-nowrap">
                    <img src="/assets/ui/icon_armor.png" alt="Shield" className="w-2.5 h-2.5 pixelated" />
                    {player.armor}
                  </span>
                )}
                {player.burnDamage > 0 && (
                  <span className="pixel-text-outline flex items-center gap-0.5 text-[7px] font-bold text-[#FF6B1A] whitespace-nowrap">
                    <img src="/assets/ui/icon_burn.png" alt="Burn" className="w-2.5 h-2.5 pixelated animate-pulse" />
                    -{player.burnDamage}
                  </span>
                )}
                {hasSkillCd && (
                  <span className="pixel-text-outline flex items-center gap-0.5 text-[7px] font-bold text-[#7DD3FC] whitespace-nowrap">
                    <img src="/assets/ui/icon_lock.png" alt="CD" className="w-2.5 h-2.5 pixelated" />
                    {player.skillCooldownLeft}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Desktop Right Status Column (Shield / Burn / Skill Cooldown Lock) — cleanly separated from HP/MP */}
          {hasStatusIcons && (
            <div className="hidden sm:flex flex-col items-center justify-center gap-1 pl-1.5 border-l-2 border-[#2A3248] shrink-0">
              {player.armor > 0 && (
                <div className="flex flex-col items-center" title={`Shield ${player.armor}`}>
                  <img
                    src="/assets/ui/icon_armor.png"
                    alt="Shield"
                    draggable={false}
                    className="w-6 h-6 lg:w-7 lg:h-7 pixelated drop-shadow-[0_2px_0_#000]"
                  />
                  <span className="pixel-text-outline text-[9px] sm:text-[10px] font-bold text-[#F2B84B] leading-none mt-0.5">
                    {player.armor}
                  </span>
                </div>
              )}
              {player.burnDamage > 0 && (
                <div className="flex flex-col items-center" title={`Burn -${player.burnDamage}/rd`}>
                  <img
                    src="/assets/ui/icon_burn.png"
                    alt="Burn"
                    draggable={false}
                    className="w-6 h-6 lg:w-7 lg:h-7 pixelated animate-pulse drop-shadow-[0_2px_0_#000]"
                  />
                  <span className="pixel-text-outline text-[9px] sm:text-[10px] font-bold text-[#FF6B1A] leading-none mt-0.5">
                    -{player.burnDamage}
                  </span>
                </div>
              )}
              {hasSkillCd && player.burnDamage === 0 && (
                <div className="flex flex-col items-center" title={`Skill CD ${player.skillCooldownLeft}`}>
                  <img
                    src="/assets/ui/icon_lock.png"
                    alt="Skill CD"
                    draggable={false}
                    className="w-5 h-5 pixelated drop-shadow-[0_2px_0_#000]"
                  />
                  <span className="pixel-text-outline text-[8px] font-bold text-[#7DD3FC] leading-none mt-0.5">
                    CD{player.skillCooldownLeft}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Folded / K.O. Bold Pixel Stamps */}
        {isFolded && !isKO && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#090C14]/38">
            <span className="-rotate-12 bg-[#CBD5E1] text-[#11141E] border-[3px] border-[#0A0C12] px-2.5 sm:px-3.5 py-0.5 sm:py-1 font-pixel-title text-[10px] sm:text-base tracking-widest shadow-[0_4px_0_#000]">
              FOLD
            </span>
          </div>
        )}

        {isKO && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60">
            <span className="-rotate-8 bg-[#B81D24] text-[#FFF5F5] border-[3px] border-[#0E0E14] px-2.5 sm:px-3.5 py-0.5 sm:py-1 font-pixel-title text-[9px] sm:text-xs tracking-widest shadow-[0_4px_0_#000] animate-eliminated-stamp">
              ELIMINATED
            </span>
          </div>
        )}
      </div>

      {/* On-Table Zone: Compact cards + BET tucked tightly below cards on mobile (no Dealer collision), roomy horizontal on sm+ */}
      {!isKO && (
        <div className="mt-0.5 sm:mt-1.5 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-3 max-w-full">
          <div className="flex items-center justify-center gap-1 sm:gap-2.5">
            {isDealer && (
              <img
                src="/assets/ui/dealer_coin.png"
                alt="Dealer"
                title="Dealer"
                draggable={false}
                className={`${compactMobile ? 'w-4 h-4' : 'w-6 h-6'} sm:w-9 sm:h-9 pixelated drop-shadow-[0_2px_0_rgba(0,0,0,0.8)] shrink-0`}
              />
            )}

            <div
              className={`flex items-center gap-0.5 sm:gap-1 ${cardTilt} ${
                isFolded ? 'opacity-45 saturate-50' : ''
              }`}
            >
              {(() => {
                const card0 = revealedCards?.[0] ?? peekedCard ?? null;
                const card1 = revealedCards?.[1] ?? null;
                const cardSizeClass = compactMobile
                  ? '!w-[22px] !h-[32px] sm:!w-[50px] sm:!h-[70px]'
                  : '!w-7 !h-[40px] sm:!w-[50px] sm:!h-[70px]';
                return (
                  <>
                    <PixelCard
                      card={card0}
                      faceDown={!card0}
                      size="sm"
                      animate={card0 ? 'flip' : 'none'}
                      selectable={selectableForSkill && !isFolded}
                      onClick={
                        selectableForSkill && !isFolded && onSelectOpponentCard
                          ? () => onSelectOpponentCard(player.id, 0)
                          : undefined
                      }
                      className={cardSizeClass}
                    />
                    <PixelCard
                      card={card1}
                      faceDown={!card1}
                      size="sm"
                      animate={card1 ? 'flip' : 'none'}
                      selectable={selectableForSkill && !isFolded}
                      onClick={
                        selectableForSkill && !isFolded && onSelectOpponentCard
                          ? () => onSelectOpponentCard(player.id, 1)
                          : undefined
                      }
                      className={cardSizeClass}
                    />
                  </>
                );
              })()}
            </div>
          </div>

          {/* Dedicated Bottom Slot inline with BET: shows current bet & last action badge cleanly without overlapping HUD */}
          {((player.currentBet > 0 && !isFolded) || actionBadge) && (
            <div className="flex flex-wrap items-center justify-center gap-1 max-w-full">
              {player.currentBet > 0 && !isFolded && (
                <div className="flex items-center gap-0.5 sm:gap-1.5 bg-[#141724]/95 border-[2px] sm:border-[3px] border-[#0A0C12] px-1 sm:px-2.5 py-0.5 sm:py-1 shadow-[inset_0_1px_0_#313A54,0_2px_0_#000] shrink-0">
                  <img
                    src="/assets/ui/chip_stack.png"
                    alt="Bet Chips"
                    draggable={false}
                    className="w-3 h-2.5 sm:w-7 sm:h-6 pixelated drop-shadow-[0_1px_0_#000]"
                  />
                  <span
                    className={`pixel-text-outline font-pixel-title font-bold text-[#F8F9FA] whitespace-nowrap ${
                      compactMobile ? 'text-[7px]' : 'text-[8px]'
                    } sm:text-xs`}
                  >
                    {isAllIn ? (
                      <span className="text-[#FF6B6B]">ALL-IN {player.currentBet}</span>
                    ) : (
                      <>
                        BET: <span className="text-[#FFE45E] sm:text-sm">{player.currentBet}</span>
                      </>
                    )}
                  </span>
                </div>
              )}

              {actionBadge && (
                <span
                  key={`opp-act-${actionBadge.key}`}
                  className={`pointer-events-none bg-[#231438]/95 border-2 border-[#C084FC] px-1.5 sm:px-2 py-0.5 font-pixel-title text-[#F5D0FE] leading-none whitespace-nowrap shadow-[0_2px_0_#000] animate-showdown-card-in ${
                    compactMobile ? 'text-[6px]' : 'text-[7px]'
                  } sm:text-[9px]`}
                >
                  {actionBadge.text}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
