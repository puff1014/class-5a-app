import { dailyHomeworkReward } from './jg82-homework-reward.js';

// Keep the status indicator and existing supplement button on the same
// eligibility predicate as the settlement flow. Pure: no database access.
export function pendingHomeworkCount(settlement, assignments, students) {
  if (!settlement?.isSettled || !assignments?.length) return 0;
  return students.filter(({ id }) =>
    !settlement.silverRewardClaimed?.[id] && dailyHomeworkReward(assignments, id)
  ).length;
}

export function settlementDisplayStatus({ settlement, assignments, students, teacher, settlementsReady, homeworkReady }) {
  if (!settlementsReady) return undefined;
  if (!settlement?.isSettled) return 'unpublished';
  if (!teacher) return 'published';
  if (!homeworkReady) return undefined;
  return pendingHomeworkCount(settlement, assignments, students) ? 'pending' : 'published';
}
export const settlementStatusLabel = {
  published: '已發布',
  pending: '待補發',
  unpublished: '尚未發布',
};
