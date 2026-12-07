// 시나리오별 테스트(docs/TESTING.md). 기본 대상은 프로덕션 busanpick.vercel.app.
//   pnpm test:e2e            모든 화면 테스트(iPhone 15 WebKit + Pixel 7 Chromium)
//   pnpm test:chain          devnet 체인 테스트(토큰 이름, PRD 1.4)
//   BASE_URL=http://localhost:5173 pnpm test:e2e   로컬 서버에 대고
//   pnpm test:unit           브라우저 없이 서버 모듈을 LiteSVM(체인) + PGlite(DB)에 대고(tests/support/harness.ts). SOL·네트워크 안 씀
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// --project=unit만 골랐으면 .env.local과 globalSetup(devnet·Neon을 읽는다) 없이 돈다. 그래서 .env.local이 없어도 된다.
const selected = process.argv.flatMap((a, i, all) =>
  a.startsWith("--project=") ? [a.slice("--project=".length)] : a === "--project" ? [all[i + 1] ?? ""] : [],
);
const unitOnly = selected.length > 0 && selected.every((p) => p === "unit");

if (!unitOnly && existsSync(".env.local")) process.loadEnvFile(".env.local");

// 테스트는 한 컴퓨터(한 IP)에서 가입·단계를 많이 하므로 남용 막기의 횟수 제한을 건너뛴다(app/.server/limits.ts).
// 토큰은 서버 비밀값에서 만들어 밖에서는 알 수 없다. SOL 하한은 테스트에도 그대로 걸린다.
const limitBypass = createHash("sha256").update(`${process.env.SESSION_SECRET ?? ""}:limit-bypass`).digest("hex");

const FAKE_CAMERA = "test-results/pay-qr.y4m";

export default defineConfig({
  timeout: 6 * 60_000,
  expect: { timeout: 45_000 },
  fullyParallel: false,
  workers: 3,
  retries: 0,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
    ["json", { outputFile: "test-results/results.json" }],
  ],
  globalSetup: unitOnly ? undefined : "./tests/global-setup.ts",
  use: {
    baseURL: process.env.BASE_URL ?? "https://busanpick.vercel.app",
    locale: "ko-KR",
    extraHTTPHeaders: { "x-busanpick-limit-bypass": limitBypass },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    actionTimeout: 30_000,
    navigationTimeout: 45_000,
  },
  projects: [
    {
      name: "iphone",
      testDir: "./tests/e2e",
      testIgnore: /camera\.spec\.ts/,
      use: { ...devices["iPhone 15"], browserName: "webkit" },
    },
    {
      // 시나리오 전체와 카메라 QR만 크롬에서도 돌린다
      name: "pixel",
      testDir: "./tests/e2e",
      testMatch: /(01-scenario|07-camera)\.spec\.ts/,
      use: {
        ...devices["Pixel 7"],
        browserName: "chromium",
        permissions: ["camera"],
        launchOptions: {
          args: [
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
            `--use-file-for-fake-video-capture=${FAKE_CAMERA}`,
          ],
        },
      },
    },
    {
      name: "chain",
      testDir: "./tests/chain",
    },
    {
      // 브라우저 없음(page를 쓰지 않는다). 워커마다 하네스 하나: tests/support/harness.ts
      name: "unit",
      testDir: "./tests/unit",
      timeout: 120_000,
    },
  ],
});
