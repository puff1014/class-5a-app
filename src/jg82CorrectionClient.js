export async function requestJg82Correction(input, teacherUser) {
  const headers = {'Content-Type':'application/json'};
  if (teacherUser) {
    if (teacherUser.isAnonymous) throw new Error('教師登入狀態已失效。');
    headers.Authorization = 'Bearer ' + await teacherUser.getIdToken();
  }

  const response = await fetch('/api/jg82-correction', {
    method:'POST',
    credentials:'same-origin',
    headers,
    body:JSON.stringify(input),
  });
  const output = await response.json().catch(() => null);
  if (response.ok && output) return output;

  const message = response.status === 409
    ? (output?.conflicts?.includes('insufficientCoins')
      ? '這筆訂正需扣回先前發放的錢幣，剩餘錢幣不足，請找老師協助。'
      : output?.conflicts?.includes('futureAssignment')
        ? '作業日期還沒到，當天起可登記完成。'
        : '訂正或結算資料已有變更，請確認最新畫面後再操作。')
    : response.status === 401 || response.status === 403
      ? '登入身分未通過驗證，請重新登入後再試。'
      : '無法儲存訂正或結算資料，請稍後再試。';
  throw new Error(message);
}
