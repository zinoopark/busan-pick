// 시나리오별 테스트(docs/TESTING.md). 기본 대상은 프로덕션 busanpick.vercel.app.
//   pnpm test:e2e            모든 화면 테스트(iPhone 15 WebKit + Pixel 7 Chromium)
//   pnpm test:chain          devnet 체인 테스트(토큰 이름, PRD 1.4)
//   BASE_URL=http://localhost:5173 pnpm test:e2e   로컬 서버에 대고
import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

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
  globalSetup: "./tests/global-setup.ts",
  use: {
    baseURL: process.env.BASE_URL ?? "https://busanpick.vercel.app",
    locale: "ko-KR",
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
  ],
});
