// PRD 6: 토큰마다 이름 정보를 붙여, 탐색기에서 주소 대신 "USDC", "KRW", "이재모피자" 같은 이름이 보이게.
// devnet의 Metaplex 메타데이터를 읽어 이름·심볼을 확인하고, 가게 토큰의 발행 권한이 계약(ITO PDA)에만 있는지 본다.
import { Metadata } from "@metaplex-foundation/mpl-token-metadata";
import { getMint } from "@solana/spl-token";
import { Connection, PublicKey } from "@solana/web3.js";
import { expect, test } from "@playwright/test";

import { metadataPda } from "../../app/.server/real/chain/tokens";
import { BUNDLE, SHARED_SHOPS, TOKEN_META } from "../../app/.server/real/config";
import { itoPda } from "../../app/.server/real/program";
import { loadRegistry } from "../../app/.server/real/registry";

const conn = new Connection(process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com", "confirmed");
const clean = (s: string) => s.replace(/\0/g, "").trim();

async function nameOf(mint: string) {
  const md = await Metadata.fromAccountAddress(conn, metadataPda(new PublicKey(mint)));
  return { name: clean(md.data.name), symbol: clean(md.data.symbol) };
}

test("6 USDC·KRW 토큰 이름과 소수 자리", async () => {
  const reg = await loadRegistry(true);
  expect(await nameOf(reg.usdcMint)).toEqual({ name: TOKEN_META.usdc.name, symbol: TOKEN_META.usdc.symbol });
  expect(await nameOf(reg.krwMint)).toEqual({ name: TOKEN_META.krw.name, symbol: TOKEN_META.krw.symbol });
  expect((await getMint(conn, new PublicKey(reg.usdcMint))).decimals).toBe(6);
  expect((await getMint(conn, new PublicKey(reg.krwMint))).decimals).toBe(0);
});

test("6 가게 토큰·묶음 상품 이름(한글), 심볼은 10바이트 안", async () => {
  const reg = await loadRegistry(true);
  const expected = [
    ...SHARED_SHOPS.filter((s) => reg.shared[s.key as "bonjeon"]).map((s) => ({ mint: reg.shared[s.key as "bonjeon"]!.mint, name: s.tokenName, symbol: s.symbol })),
    { mint: reg.shared.hotteok!.mint, name: BUNDLE.tokenName, symbol: BUNDLE.symbol },
  ];
  expect(expected.length).toBeGreaterThanOrEqual(4);
  for (const e of expected) {
    expect(await nameOf(e.mint), e.name).toEqual({ name: e.name, symbol: e.symbol });
    expect(Buffer.byteLength(e.symbol)).toBeLessThanOrEqual(10);
    expect((await getMint(conn, new PublicKey(e.mint))).decimals).toBe(0);
  }
});

test("6·7.1 STO: 가게 토큰은 계약(ITO PDA)만 발행할 수 있다", async () => {
  const reg = await loadRegistry(true);
  for (const key of ["bonjeon", "choryang", "kalguksu"] as const) {
    const mint = new PublicKey(reg.shared[key]!.mint);
    const info = await getMint(conn, mint);
    expect(info.mintAuthority?.toBase58(), key).toBe(itoPda(mint).toBase58());
  }
});
