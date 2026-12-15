const currencies = ['gold', 'silver', 'bronze'];

function legacyBankYear(raw) {
  const { gold = 0, silver = 0, bronze = 0, claimedSemesters, updatedAt } = raw;
  return {
    gold, silver, bronze,
    ...(claimedSemesters && { claimedSemesters }),
    ...(updatedAt != null && { updatedAt }),
  };
}

export function readJg82BankYear(raw, academicYear) {
  const existing = raw.years?.[academicYear];
  if (existing) return { gold: 0, silver: 0, bronze: 0, ...existing };
  return academicYear === '114' ? legacyBankYear(raw) : { gold: 0, silver: 0, bronze: 0 };
}

export function changeJg82Coins(current, changes, { requireFunds, claimSemester }) {
  const next = {};
  if (requireFunds && currencies.some(coin => changes[coin] < 0 && current[coin] + changes[coin] < 0)) {
    return null;
  }
  const alreadyClaimed = claimSemester && current.claimedSemesters?.[claimSemester] === true;
  for (const coin of currencies) {
    const change = changes[coin];
    if (change && !(coin === 'gold' && change > 0 && alreadyClaimed)) {
      next[coin] = Math.max(0, current[coin] + change);
    }
  }
  if (claimSemester && !alreadyClaimed) next.claimedSemesters = { [claimSemester]: true };
  return next;
}

export function transactJg82BankYear(run, ref, academicYear, buildChanges) {
  return run(async transaction => {
    const snapshot = await transaction.get(ref);
    const raw = snapshot.exists() ? snapshot.data() : {};
    const current = readJg82BankYear(raw, academicYear);
    const changes = buildChanges(current);
    if (!changes) return false;
    if (Object.keys(changes).length === 0) return true;

    // Materialize the legacy wallet on the first 114 write so its other fields remain visible.
    const initial = academicYear === '114' && !raw.years?.[academicYear] ? current : {};
    const yearChanges = { ...initial, ...changes };
    if (initial.claimedSemesters && changes.claimedSemesters) {
      yearChanges.claimedSemesters = { ...initial.claimedSemesters, ...changes.claimedSemesters };
    }
    transaction.set(ref, { years: { [academicYear]: yearChanges } }, { merge: true });
    return true;
  });
}
