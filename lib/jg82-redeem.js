// Internal JG82 service function. The caller must derive studentId from the
// verified bank session and its server-side roster binding before calling.
const academicYear = '115';
const projectId = 'class-5a-app';
const localProject = 'demo-jg82-bank';
const studentsPath = 'artifacts/class-5a-app/public/data';
const requestKeyPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

class RedemptionError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const isCount = count => Number.isSafeInteger(count) && count >= 0;

export async function redeemCoins(db, studentId, {gold, silver, requestKey} = {}, preview = false) {
  if (db.projectId !== (preview ? localProject : projectId)) throw new RedemptionError('wrong-project');
  if (typeof studentId !== 'string' || !/^\d{1,2}$/.test(studentId)) {
    throw new RedemptionError('unbound-student');
  }
  if (![gold,silver].every(count => isCount(count) && count <= 9999)
    || gold + silver === 0 || typeof requestKey !== 'string' || !requestKeyPattern.test(requestKey)) {
    throw new RedemptionError('invalid-amount');
  }
  const accountRef = db.doc(`jg82_bank_accounts/${academicYear}-${studentId}`);
  const walletRef = db.doc(`${studentsPath}/student_bank/${studentId}`);
  const receiptRef = accountRef.collection('exchanges').doc(requestKey);
  const amount = gold * 100 + silver * 10;
  const issuedAt = new Date();

  return db.runTransaction(async transaction => {
    const receipt = await transaction.get(receiptRef);
    if (receipt.exists) {
      const previous = receipt.data();
      if (previous.gold !== gold || previous.silver !== silver) {
        throw new RedemptionError('request-key-conflict');
      }
      return previous;
    }

    const wallet = await transaction.get(walletRef);
    const account = await transaction.get(accountRef);
    const coins = wallet.data()?.years?.[academicYear];
    if (!coins || !account.exists || account.get('studentId') !== studentId) {
      throw new RedemptionError('unbound-student');
    }
    const availableGold = coins.gold ?? 0;
    const availableSilver = coins.silver ?? 0;
    const bankBalance = account.get('balance');
    if (![availableGold,availableSilver,bankBalance,bankBalance + amount].every(isCount)) {
      throw new RedemptionError('invalid-account-balance');
    }
    if (gold > availableGold || silver > availableSilver) {
      throw new RedemptionError('insufficient-coins');
    }

    const balanceAfter = bankBalance + amount;
    const exchange = {gold,silver,amount,balanceAfter,createdAt:issuedAt.getTime()};
    transaction.update(walletRef, {
      [`years.${academicYear}.gold`]:availableGold - gold,
      [`years.${academicYear}.silver`]:availableSilver - silver,
      [`years.${academicYear}.updatedAt`]:issuedAt,
    });
    transaction.update(accountRef, {balance:balanceAfter,updatedAt:issuedAt});
    transaction.create(receiptRef,exchange);
    return exchange;
  });
}
