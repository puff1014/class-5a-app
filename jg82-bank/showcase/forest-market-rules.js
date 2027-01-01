const normalizeProductName = name => typeof name === 'string'
  ? name.normalize('NFKC').replace(/\s+/gu, '')
  : '';

function forestMarketV1Fields(product) {
  return {
    productKey: product.id,
    sortOrder: product.sortOrder,
    name: product.name,
    category: product.category,
    price: product.price,
    minLevel: product.minLevel,
    monthlyStock: product.monthlyStock,
    limit: product.monthlyLimit,
    period: '每月',
    live: product.active,
    archived: false,
    expiry: product.expiry,
    description: product.description,
    rules: product.application.when,
    application: product.application,
    usageGroup: product.usageGroup ?? '',
    mode: '核准後待使用',
    forestMarket: true,
  };
}

export function planForestMarketV1(catalog, configuration) {
  if (configuration.classId !== 'JG82' || configuration.schemaVersion !== 1
    || configuration.policyVersion !== '1.0' || configuration.rules.purchaseLimits.period !== 'calendar_month'
    || configuration.rules.purchaseLimits.timeZone !== 'Asia/Taipei'
    || configuration.products.length !== 15
    || configuration.products.reduce((total, product) => total + product.monthlyStock, 0) !== 82
    || configuration.products.some(product => product.active !== true)) {
    throw new Error('這份商品設定不適用於 JG82 六甲森林市集 V1。');
  }
  const { updateExisting, newProductIds, retireOnly } = configuration.migration;
  const expectedIds = [...updateExisting.map(item => item.id), ...newProductIds, ...retireOnly.map(item => item.id)];
  const byId = new Map(catalog.map(item => [item.id, item]));
  const specifications = new Map(configuration.products.map(item => [item.id, item]));
  if (byId.size !== catalog.length || new Set(expectedIds).size !== expectedIds.length
    || specifications.size !== configuration.products.length
    || specifications.size !== updateExisting.length + newProductIds.length
    || [...updateExisting.map(item => item.id), ...newProductIds].some(id => !specifications.has(id))) {
    throw new Error('商品 ID 或商品對照設定不一致。');
  }

  const plan = [];
  const conflicts = [];
  const assigned = new Set();

  function issue(productKey, reason, documents) {
    conflicts.push({
      productKey, reason,
      documents: documents.map(({ id, name }) => ({ productId: id, name })),
    });
  }

  function matchesFor(productKey, names) {
    const keys = new Set(names.map(normalizeProductName));
    const candidates = catalog.filter(item => keys.has(normalizeProductName(item.name))
      || item.productKey === productKey);
    if (candidates.length > 1) {
      issue(productKey, 'ambiguous-product-name', candidates);
      return null;
    }
    const item = candidates[0];
    if (item && (!keys.has(normalizeProductName(item.name))
      || (item.productKey && item.productKey !== productKey) || assigned.has(item.id))) {
      issue(productKey, 'product-identity-conflict', [item]);
      return null;
    }
    return item;
  }

  for (const { id, previousName } of updateExisting) {
    const product = specifications.get(id);
    const item = matchesFor(id, [previousName, product.name]);
    if (item === null) continue;
    if (!item) {
      issue(id, 'existing-product-missing', byId.has(id) ? [byId.get(id)] : []);
      continue;
    }
    assigned.add(item.id);
    plan.push({
      id: item.id, productKey: id, name: product.name, previousName: item.name,
      exists: true, operation: 'update', fields: forestMarketV1Fields(product),
    });
  }

  for (const id of newProductIds) {
    const product = specifications.get(id);
    const item = matchesFor(id, [product.name]);
    if (item === null) continue;
    const occupied = byId.get(id);
    if ((occupied && occupied !== item) || (item && item.productKey !== id)) {
      issue(id, 'new-product-id-conflict', [...new Set([item, occupied].filter(Boolean))]);
      continue;
    }
    const officialId = item?.id ?? id;
    assigned.add(officialId);
    plan.push({
      id: officialId, productKey: id, name: product.name, previousName: item?.name ?? null,
      exists: Boolean(item), operation: item ? 'update' : 'create',
      fields: { ...forestMarketV1Fields(product), ...(!item && { stock: product.stock }) },
    });
  }

  for (const { id, previousName } of retireOnly) {
    const item = matchesFor(id, [previousName]);
    if (item === null) continue;
    if (!item) {
      issue(id, 'retired-product-missing', byId.has(id) ? [byId.get(id)] : []);
      continue;
    }
    assigned.add(item.id);
    plan.push({
      id: item.id, productKey: id, name: item.name, previousName: item.name,
      exists: true, operation: 'archive', fields: { live: false, archived: true },
    });
  }

  const unknownProducts = catalog.filter(item => !assigned.has(item.id))
    .map(({ id, name, live, archived }) => ({ productId: id, name, live: live === true, archived: archived === true }));
  return { plan, conflicts, unknownProducts };
}

export function importForestMarket(catalog, configuration) {
  if (configuration.policyVersion === '1.0') {
    const { plan, conflicts } = planForestMarketV1(catalog, configuration);
    if (conflicts.length) throw new Error('商品 ID 與名稱對照有衝突，需要先確認。');
    for (const { id, fields, exists } of plan) {
      if (exists) Object.assign(catalog.find(item => item.id === id), fields);
      else catalog.push({ id, ...fields });
    }
    return;
  }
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
