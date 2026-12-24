const taipei = new Intl.DateTimeFormat('sv-SE', {
  timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});

export const GAME_COIN_LABELS = Object.freeze({gold:'金幣',silver:'銀幣',bronze:'銅幣'});
export const GAME_COIN_LIMIT = 9999;
export const DEFAULT_GAME_PRIZE = Object.freeze({gold:0,silver:0,bronze:30});
export const EMPTY_GAME_PRIZE = Object.freeze({gold:0,silver:0,bronze:0});
export const GAME_VARIANTS = Object.freeze({
  flag1:'brick', flag2:'brick', flag3:'brick', flag4:'brick', flag5:'brick', flag6:'brick', flag7:'brick',
  coin1:'coin', coin2:'coin', coin3:'coin', coin4:'coin',
});
export const GAME_ANIMATIONS = Object.freeze(['vid1','vid2','vid3']);
// The original shipped brick challenge uses a fixed flag. The original
// coin challenge uses a sine-wave rise. Old settings/receipts retain them.
export const DEFAULT_GAME_VARIANTS = Object.freeze({brick:'flag1',coin:'coin2'});

export function parseGameSelection(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const {kind} = value;
  if (!['brick','coin','off'].includes(kind)) return null;
  const variant = value.variant === undefined ? (DEFAULT_GAME_VARIANTS[kind] ?? 'off') : value.variant;
  const animation = value.animation === undefined ? 'off' : value.animation;
  if (typeof variant !== 'string' || (kind === 'off' ? variant !== 'off' : GAME_VARIANTS[variant] !== kind)) return null;
  if (animation !== 'off' && !GAME_ANIMATIONS.includes(animation)) return null;
  return {kind,variant,animation};
}

export function parseGamePrize(value = DEFAULT_GAME_PRIZE) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const coins = {};
  for (const coin of Object.keys(GAME_COIN_LABELS)) {
    const amount = value[coin];
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > GAME_COIN_LIMIT) return null;
    coins[coin] = amount;
  }
  return coins;
}

export function formatGamePrize(prize) {
  return Object.entries(GAME_COIN_LABELS)
    .filter(([coin]) => prize[coin] > 0)
    .map(([coin,label]) => `${prize[coin]} ${label}`)
    .join('、');
}
export const GAME_RESERVATION_MS = 5 * 60 * 1000;

export function validGameAttemptId(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

// A missing or malformed setting is always off. The game's class-wide
// cutoff is independent of the student's individual homework deadline.
export function eligibleGameKind(rule, date, now) {
  const game = rule?.gameReward;
  const selection = parseGameSelection(game);
  if (!selection || (selection.kind === 'off' && selection.animation === 'off') ||
      typeof game.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(game.time)) return null;
  const local = taipei.format(now);
  if (local.slice(0,10) !== date || local.slice(11) > game.time) return null;
  return selection.kind === 'off' ? 'animation' : selection.kind;
}

export function ordinaryGreen(task, studentId) {
  return task?.submissionStatus?.[studentId] === true && task?.deadlineMissed?.[studentId] !== true;
}

// Read the real date's tasks, not IDs submitted by the browser. In a teacher
// cycle whose already-issued regular reward requires this same query, reuse
// the snapshot instead of charging for it twice. No additional reads on a
// disabled, expired, non-green, or unhinted game. Only once every task is
// proven green do we need to read the student's wallet/one-time receipt.
export async function reserveGameReward(transaction, assignments, {
  rule, getWallet, day, date, now, studentId, assignmentId, attemptId,
  current, currentMissed, next, missed,
}) {
  const kind = eligibleGameKind(rule,date,now);
  if (!kind || !validGameAttemptId(attemptId) ||
      (current === true && currentMissed !== true) || next !== true || missed === true) return null;
  const prize = parseGamePrize(rule.gameReward.prize);
  if (!prize) return null;
  const {variant,animation} = parseGameSelection(rule.gameReward);
  const entries = day ?? await transaction.get(assignments.where('assignmentDate','==',date));
  const docs = entries.docs;
  if (!docs.length || !docs.some(row=>row.id===assignmentId) ||
      !docs.every(row=>row.id===assignmentId || ordinaryGreen(row.data(),studentId))) return null;
  const wallet=await getWallet();
  if (wallet.gameRewards?.[date] != null) return null;
  const reservedAt = now.getTime();
  // An animation-only celebration is consumed immediately with no prize.
  // No finish request or second Firestore write is required for a video.
  if (kind === 'animation') return {
    state:'settled', attemptId, kind, variant, animation, date, studentId,
    prize:EMPTY_GAME_PRIZE, passed:false, ...EMPTY_GAME_PRIZE, reservedAt,
    expiresAt:reservedAt+GAME_RESERVATION_MS, finishedAt:reservedAt,
  };
  return {
    state:'reserved', attemptId, kind, variant, animation, date, studentId, prize,
    reservedAt, expiresAt:reservedAt+GAME_RESERVATION_MS,
  };
}

// Only actual completion outcomes count. Existing five-grade gameplay is
// unchanged; its flag/partial-coin scoring is not used for this class.
export function gamePassed(kind,outcome) {
  if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome)) return null;
  if (kind === 'coin') {
    const count = outcome.coinsCollected;
    if (!Number.isInteger(count) || count < 0 || count > 6) return null;
    return count === 6;
  }
  if (kind === 'brick') {
    if (typeof outcome.hit !== 'boolean' || typeof outcome.timedOut !== 'boolean' ||
        !Number.isInteger(outcome.flagBonus) || outcome.flagBonus < 0 || outcome.flagBonus > 2 ||
        (outcome.timedOut && outcome.flagBonus !== 0)) return null;
    return outcome.hit && !outcome.timedOut;
  }
  return null;
}
