import type { Config } from "@react-router/dev/config";
import { vercelPreset } from "@vercel/react-router/vite";

export default {
  ssr: true,
  // 요청마다 바깥 API 기록 정보(참가자, 주소)를 붙이는 미들웨어(root.tsx)
  future: { v8_middleware: true },
  presets: [vercelPreset()],
} satisfies Config;
