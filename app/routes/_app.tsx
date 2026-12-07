// 가입 뒤 화면들의 틀: 시연 띠, 시연 조작(S21), 아래 탭. 로그인과 본인확인을 마친 사람만.
import { Outlet, useNavigation } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { BottomTabs } from "~/components/bottom-tabs";
import { DemoProvider } from "~/components/demo";
import { DemoBanner } from "~/components/demo-banner";
import { PhoneFrame } from "~/components/phone-frame";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/_app";

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const demo = await service.getDemoState(viewer.id);
  return { viewer, demo };
}

export default function AppLayout({ loaderData }: Route.ComponentProps) {
  return (
    <PhoneFrame>
      <DemoProvider state={loaderData.demo}>
        <DemoBanner />
        <NavProgress />
        <main className="flex flex-1 flex-col">
          <Outlet />
        </main>
        <BottomTabs />
      </DemoProvider>
    </PhoneFrame>
  );
}

/** 화면을 불러오는 동안 띠 아래의 얇은 보라 줄 */
function NavProgress() {
  const navigation = useNavigation();
  const active = navigation.state !== "idle";
  return (
    <div aria-hidden className="pointer-events-none sticky top-(--banner-h) z-50 h-0">
      <div
        className={cn(
          "h-0.5 bg-brand transition-[width,opacity] ease-out",
          active ? "w-4/5 opacity-100 duration-[2000ms]" : "w-full opacity-0 duration-300",
        )}
      />
    </div>
  );
}
