// 방문 기록(app/.server/visit-log.ts): 요청 종류 가르기와 브라우저 정보 읽기
import { expect, test } from "@playwright/test";

import { parseUa, visitKind } from "../../app/.server/visit-log";

test("요청 종류: 주소로 열기 · 앱 안 이동 · 폼 동작 · API", () => {
  expect(visitKind("GET", "/places", false)).toBe("page");
  expect(visitKind("GET", "/places", true)).toBe("nav");
  expect(visitKind("POST", "/verify", false)).toBe("action");
  expect(visitKind("POST", "/api/ai", false)).toBe("api");
  expect(visitKind("GET", "/api/quote", true)).toBe("api");
});

test("브라우저 정보: 폰·PC·봇과 카카오톡 인앱", () => {
  const iphoneKakao =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.0";
  expect(parseUa(iphoneKakao)).toEqual({ device: "mobile", browser: "카카오톡", os: "iOS" });
  const macChrome =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
  expect(parseUa(macChrome)).toEqual({ device: "desktop", browser: "Chrome", os: "macOS" });
  const galaxy =
    "Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36";
  expect(parseUa(galaxy)).toEqual({ device: "mobile", browser: "삼성 인터넷", os: "Android" });
  expect(parseUa("Mozilla/5.0 (compatible; Googlebot/2.1)").device).toBe("bot");
  expect(parseUa("Mozilla/5.0 HeadlessChrome/140.0").device).toBe("bot");
});
