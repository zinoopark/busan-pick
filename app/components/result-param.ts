// 끝난 화면(S08 결제 완료, S19 거래 완료)에 결과를 넘기는 주소 값.
// action이 결과를 base64url JSON으로 담아 리다이렉트하고, 끝난 화면의 loader가 읽는다.
// 새로 고쳐도 같은 화면이 나오고, 서버에 따로 저장하지 않는다.

function toBase64Url(text: string) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string) {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeResult(value: unknown): string {
  return toBase64Url(JSON.stringify(value));
}

/** 읽지 못하면 null */
export function decodeResult<T>(value: string | null, isValid: (v: unknown) => v is T): T | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(value));
    return isValid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Tx 배열인지(끝난 화면의 "검증 기록 보기"용) */
export function isTxList(v: unknown): v is { signature: string; label: string; explorerUrl: string }[] {
  return (
    Array.isArray(v) &&
    v.every(
      (t) =>
        t &&
        typeof t === "object" &&
        typeof (t as Record<string, unknown>).signature === "string" &&
        typeof (t as Record<string, unknown>).label === "string" &&
        typeof (t as Record<string, unknown>).explorerUrl === "string" &&
        /^https:\/\//.test((t as Record<string, string>).explorerUrl),
    )
  );
}
