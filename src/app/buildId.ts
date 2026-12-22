/** 전투 iframe 주소에 붙이는 배포 번호. 테스트에서는 빈 값이라 주소가 그대로다. */
export const BUILD_QS: string =
  typeof __BUILD_ID__ !== 'undefined' && __BUILD_ID__ ? `&v=${__BUILD_ID__}` : '';
