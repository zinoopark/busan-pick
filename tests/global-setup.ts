// 크롬의 가짜 카메라가 보여 줄 영상: 이재모피자 본점 결제 QR(솔라나 페이)
import { mkdirSync, writeFileSync } from "node:fs";
import QRCode from "qrcode";

import { createRealService } from "../app/.server/real/service";

function writeQrY4m(text: string, path: string) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const W = 640;
  const H = 480;
  const quiet = 4;
  const scale = Math.floor((Math.min(W, H) * 0.85) / (n + quiet * 2));
  const size = (n + quiet * 2) * scale;
  const ox = Math.floor((W - size) / 2);
  const oy = Math.floor((H - size) / 2);
  const Y = Buffer.alloc(W * H, 200);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mx = Math.floor(x / scale) - quiet;
      const my = Math.floor(y / scale) - quiet;
      const dark = mx >= 0 && my >= 0 && mx < n && my < n && qr.modules.data[my * n + mx] === 1;
      Y[(oy + y) * W + (ox + x)] = dark ? 16 : 235;
    }
  }
  const UV = Buffer.alloc((W / 2) * (H / 2), 128);
  const frame = Buffer.concat([Buffer.from("FRAME\n"), Y, UV, UV]);
  const header = Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`);
  writeFileSync(path, Buffer.concat([header, ...Array.from({ length: 10 }, () => frame)]));
}

export default async function globalSetup() {
  mkdirSync("test-results", { recursive: true });

  // SOL이 드는 테스트(@sol)는 서버 ops 지갑이 수수료와 계정 임대료를 낸다. 모자라면 시작하지 않는다.
  if (process.env.REQUIRE_SOL === "1") {
    const { connection } = await import("../app/.server/real/chain/connection");
    const { opsKeypair } = await import("../app/.server/real/chain/keys");
    const sol = (await connection().getBalance(opsKeypair().publicKey)) / 1e9;
    console.log(`ops 지갑 ${opsKeypair().publicKey.toBase58()}: ${sol.toFixed(3)} SOL`);
    if (sol < 1) throw new Error(`ops 지갑 SOL이 ${sol.toFixed(3)}개로 1개보다 적습니다. faucet.solana.com에서 채운 뒤 다시 돌리세요.`);
  }

  const target = await createRealService().demoPayTarget();
  writeQrY4m(target.qrPayload, "test-results/pay-qr.y4m");
}
