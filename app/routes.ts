import { type RouteConfig } from "@react-router/dev/routes";
import { flatRoutes } from "@react-router/fs-routes";

// 파일 기반 라우팅: app/routes/ 아래 파일 이름이 곧 주소다.
// 예) app/routes/_index.tsx → "/", app/routes/design.tsx → "/design",
//     app/routes/api.demo.next.ts → "/api/demo/next"
export default flatRoutes() satisfies RouteConfig;
