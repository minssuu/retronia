/**
 * 전투 iframe 정리. 그냥 remove()만 하면 모바일 브라우저(특히 iOS Safari)가
 * 본편이 들고 있던 그림 메모리(스테이지당 수백 MB)를 늦게 놓아 전투를 오갈수록 쌓인다.
 * 먼저 about:blank로 비워 문서를 내린 뒤 제거한다.
 */
export function releaseIframe(iframe: HTMLIFrameElement): void {
  try {
    iframe.src = "about:blank";
  } catch {
    /* 이미 분리된 경우 무시 */
  }
  iframe.remove();
}
