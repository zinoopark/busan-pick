import type { Route } from "./+types/_index";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "부산픽 Busan Pick" },
    { name: "description", content: "부산 여행 지갑과 맛집 토큰 투자" },
  ];
}

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[430px] items-center justify-center">
      <h1 className="text-3xl font-bold">부산픽</h1>
    </main>
  );
}
