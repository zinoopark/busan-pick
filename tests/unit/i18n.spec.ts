// 번역 빠짐: 코드의 t("…")가 모두 사전에 있고, 사전이 세 언어(en, ja, zh-TW)를 다 갖췄는지.
// DB 맛집 이름까지 보려면 pnpm i18n:check
import { expect, test } from "@playwright/test";

import { DICT } from "../../app/lib/i18n/dict";
import { checkCodeAndDict } from "../../scripts/lib/i18n-check";

test("화면 글이 모두 영어·일본어·번체 중국어로 옮겨져 있다", () => {
  const problems = checkCodeAndDict(process.cwd(), DICT);
  expect(problems.map((p) => `${p.kind} "${p.key}" ${p.detail}`)).toEqual([]);
});
