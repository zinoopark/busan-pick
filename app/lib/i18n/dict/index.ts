// 사전 모음. 파일마다 맡은 화면이 다르다(겹치면 뒤의 것이 이긴다).
import type { Dict } from "../core";
import { common } from "./common";
import { invest } from "./invest";
import { market } from "./market";
import { places } from "./places";
import { server } from "./server";
import { wallet } from "./wallet";

export const DICT: Dict = Object.assign({}, places, server, wallet, invest, market, common);
