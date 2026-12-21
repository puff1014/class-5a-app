// Daily reward for a student whose assignments were all completed that day.
export function dailyHomeworkReward(assignments, studentId) {
  if (!assignments.length || !assignments.every(task => task.submissionStatus?.[studentId] === true)) {
    return null;
  }
  const missedTarget = assignments.some(task => task.deadlineMissed?.[studentId] === true);
  return { silver: 1, bronze: missedTarget ? 0 : 50 };
}

export function paidHomeworkReward(settlement, studentId) {
  if (settlement?.silverRewardClaimed?.[studentId] !== true || settlement.silverRewardUnissued?.[studentId]) {
    return { silver: 0, bronze: 0 };
  }
  return settlement.homeworkRewards?.[studentId] ?? { silver: 2, bronze: 0 };
}
