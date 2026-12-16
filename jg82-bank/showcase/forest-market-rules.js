export function importForestMarket(catalog, configuration) {
  if (configuration.classId !== 'JG82' || configuration.schemaVersion !== 1
    || configuration.rules.purchaseLimits.period !== 'calendar_month'
    || configuration.rules.purchaseLimits.timeZone !== 'Asia/Taipei') {
    throw new Error('這份商品設定不適用於 JG82 六甲森林市集。');
  }
  const key = name => name.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const names = new Set();
  const externalIds = new Set();
  const usedIds = new Set(catalog.map(item => item.id));
  if (usedIds.size !== catalog.length) throw new Error('現有商品 ID 重複。');
  const edits = configuration.products.map(item => {
    const name = key(item.name);
    if (!name || names.has(name) || externalIds.has(item.id) || !/^[a-z0-9-]+$/.test(item.id)
      || ![item.stock, item.price, item.monthlyStock, item.monthlyLimit].every(value => Number.isSafeInteger(value) && value >= 0)
      || !Number.isInteger(item.minLevel) || item.minLevel < 1 || item.minLevel > 10
      || typeof item.active !== 'boolean' || !item.category || !item.description
      || !['on_site', 'same_day_morning', 'previous_school_day', 'after_assignment_before_dismissal'].includes(item.application?.mode)
      || !item.application.label || !item.application.when
      || (item.usageGroup && !Object.hasOwn(configuration.rules.usageGroups, item.usageGroup))) {
      throw new Error('商品設定有重複或無效欄位。');
    }
    names.add(name);
    externalIds.add(item.id);
    const matches = catalog.filter(existing => key(existing.name) === name);
    if (matches.length > 1) throw new Error('同名商品需要先確認 ID：' + item.name);
    let id = item.id;
    for (let suffix = 1; usedIds.has(id) && !matches.length; suffix++) {
      id = 'jg82-' + item.id + (suffix > 1 ? '-' + suffix : '');
    }
    const existing = matches[0];
    if (!existing) usedIds.add(id);
    return {existing, added: existing ? null : {id, stock: item.stock, expiry: '無期限'}, fields: {
      name: item.name,
      category: item.category,
      price: item.price,
      minLevel: item.minLevel,
      monthlyStock: item.monthlyStock,
      limit: item.monthlyLimit,
      period: '每月',
      live: item.active,
      description: item.description,
      rules: item.application.when,
      application: {...item.application},
      usageGroup: item.usageGroup ?? '',
      mode: '核准後待使用',
      forestMarket: true,
    }};
  });
  for (const {existing, added, fields} of edits) {
    Object.assign(existing ?? added, fields);
    if (added) catalog.push(added);
  }
}

export function forestPurchaseCounts(product, date, allRewards, owned) {
  const month = date.slice(0, 7);
  const purchasedThisMonth = reward => reward.id === product.id && reward.purchased?.slice(0, 7) === month;
  const stored = product.monthlySold?.[month];
  return {
    classSold: stored ?? allRewards.filter(reward => purchasedThisMonth(reward)
      && !(reward.status === '已退款' && reward.monthlyRestored)).length,
    studentBought: owned.filter(reward => purchasedThisMonth(reward) && reward.status !== '已退款').length,
  };
}

export function adjustForestMonthlySold(product, date, change) {
  const month = date.slice(0, 7);
  if (product.monthlySold && Object.hasOwn(product.monthlySold, month)) {
    product.monthlySold[month] = Math.max(0, product.monthlySold[month] + change);
  }
}

export function forestPurchaseProblem(item, level, balance, counts) {
  if (level < item.minLevel) return 'Lv.' + item.minLevel + ' 開放';
  if (counts.classSold >= item.monthlyStock) return '本月已售完';
  if (counts.studentBought >= item.limit) return '已達個人月限購';
  if (balance < item.price) return '餘額不足';
  return '';
}

export function forestUseProblem(group, limits, date, studentId, usedCards) {
  if (!group) return '';
  const same = usedCards.filter(({item}) => item.status === '已使用' && item.usedOn === date && item.appliedUsageGroup === group);
  if (same.length >= limits.dailyClassLimit) return '今天的全班用卡名額已滿，下次可再使用。';
  if (limits.dailyPerStudentLimit && same.filter(({p}) => p.id === studentId).length >= limits.dailyPerStudentLimit) {
    return '這位學生今天的用卡名額已滿，下次可再使用。';
  }
  return '';
}
