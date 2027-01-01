import { isDeepStrictEqual } from 'node:util';
import { readFileSync } from 'node:fs';
import { planForestMarketV1 } from '../jg82-bank/showcase/forest-market-rules.js';

export const marketV1 = JSON.parse(readFileSync(
  new URL('../jg82-bank/showcase/forest-market-jg82.json', import.meta.url),
  'utf8',
));

const legacyUsageGroups = {
  nap: { dailyClassLimit: 2, dailyPerStudentLimit: 1, note: '三種午休卡共用名額。早上先確認 20 分鐘和整段午休，有空位再受理 10 分鐘卡。' },
  'lunch-music': { dailyClassLimit: 1 },
};

export function marketUsesV1(market) {
  return market.get('policyVersion') === marketV1.policyVersion
    && market.get('catalogVersion') === marketV1.catalogVersion;
}

export function marketUsageGroups(market) {
  return marketUsesV1(market) ? marketV1.rules.usageGroups : legacyUsageGroups;
}

export function auditMarketCatalog(documents) {
  const current = documents.map(doc => ({ ...doc.data(), id: doc.id }));
  const byId = new Map(current.map(item => [item.id, item]));
  const result = planForestMarketV1(current, marketV1);
  const plan = result.plan.map(item => {
    const official = byId.get(item.id);
    if (!official) return item;
    const fields = Object.fromEntries(Object.entries(item.fields)
      .filter(([key, value]) => !isDeepStrictEqual(value, official[key])));
    return { ...item, fields, operation: Object.keys(fields).length ? item.operation : 'unchanged' };
  });
  return { ...result, plan };
}
