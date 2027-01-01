const timeZone = 'Asia/Taipei';
const dateInTaipei = new Intl.DateTimeFormat('sv-SE', { timeZone });
const calendarDate = /^\d{4}-\d{2}-\d{2}$/;
const termIdPattern = /^(\d{3})-(S[12])$/;
const oneDay = 86400000;
const taipeiOffset = 8 * 60 * 60 * 1000;

export function marketDateValid(date) {
  return typeof date === 'string' && calendarDate.test(date)
    && Number.isFinite(Date.parse(date + 'T00:00:00Z'))
    && new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) === date;
}

export function marketTaipeiDate(value = new Date()) {
  if (typeof value === 'string') return marketDateValid(value) ? value : null;
  const instant = value instanceof Date ? value
    : typeof value === 'number' ? new Date(value)
      : typeof value?.toDate === 'function' ? value.toDate() : null;
  return instant instanceof Date && Number.isFinite(instant.getTime()) ? dateInTaipei.format(instant) : null;
}

export function marketTermBounds(academicYear, semesterId) {
  if (!/^\d{3}$/.test(academicYear) || !['S1', 'S2'].includes(semesterId)) return null;
  const year = Number(academicYear) + 1911;
  return semesterId === 'S1'
    ? { startDate: year + '-08-01', lastAllowedEndDate: (year + 1) + '-01-31' }
    : { startDate: (year + 1) + '-02-01', lastAllowedEndDate: (year + 1) + '-07-31' };
}

export function marketPurchaseTermId(purchased) {
  const date = marketTaipeiDate(purchased);
  if (!date) return null;
  const [year, month] = date.split('-').map(Number);
  const academicYear = month >= 8 ? year - 1911 : year - 1912;
  const semesterId = month >= 8 || month === 1 ? 'S1' : 'S2';
  return academicYear + '-' + semesterId;
}

export function marketTermReference(root, purchased) {
  const termId = marketPurchaseTermId(purchased);
  return termId && root.collection('terms').doc(termId);
}

export function marketTermEndValid(academicYear, semesterId, endDate) {
  const bounds = marketTermBounds(academicYear, semesterId);
  return Boolean(bounds && marketDateValid(endDate)
    && endDate >= bounds.startDate && endDate <= bounds.lastAllowedEndDate);
}

export function marketTermExpiry(semesterEndDate) {
  return Date.parse(semesterEndDate + 'T00:00:00Z') - taipeiOffset + oneDay;
}

export function resolveMarketPurchaseTerm(purchased, termRecord) {
  const date = marketTaipeiDate(purchased);
  const identity = marketPurchaseTermId(date)?.match(termIdPattern);
  if (!identity) return null;
  const [, academicYear, semesterId] = identity;
  const semesterEndDate = termRecord?.endDate;
  if (termRecord?.academicYear !== academicYear || termRecord?.semesterId !== semesterId
    || !marketTermEndValid(academicYear, semesterId, semesterEndDate) || date > semesterEndDate) {
    return null;
  }
  return { academicYear, semesterId, semesterEndDate, expiresAt: marketTermExpiry(semesterEndDate) };
}

export function resolveMarketCardTerm(card, termRecord) {
  const date = marketTaipeiDate(card.purchased);
  const hasSnapshot = ['academicYear', 'semesterId', 'semesterEndDate', 'expiresAt']
    .some(field => card[field] != null);
  if (hasSnapshot) {
    const { academicYear, semesterId, semesterEndDate, expiresAt } = card;
    const verified = resolveMarketPurchaseTerm(date, { academicYear, semesterId, endDate: semesterEndDate });
    if (!verified || expiresAt !== verified.expiresAt) return null;
    return verified;
  }
  if (card.catalogVersion === '2027-01-01') return null;
  return resolveMarketPurchaseTerm(date, termRecord && {
    ...termRecord,
    endDate: termRecord.legacyEndDate ?? termRecord.endDate,
  });
}

export function marketCardValidity(card, termRecord, now = new Date()) {
  const term = resolveMarketCardTerm(card, termRecord);
  if (!term) return { status: 'term-unverified', term: null };
  const instant = now instanceof Date ? now.getTime() : now;
  return { status: instant >= term.expiresAt ? 'expired' : 'valid', term };
}

export function marketUseDateWithinTerm(date, card, term) {
  const purchased = marketTaipeiDate(card.purchased);
  return Boolean(term && purchased && marketDateValid(date)
    && date >= purchased && date <= term.semesterEndDate
    && marketPurchaseTermId(date) === term.academicYear + '-' + term.semesterId);
}
