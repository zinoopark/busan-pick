import type { Dict } from "../core";

// 서버가 만든 글(app/.server/, app/routes/api.*.ts). 화면은 t(서버 글)로 지난다.
// 숫자·이름이 섞인 글은 {자리} 틀로: 잡힌 값(가게 이름 등)도 이 사전에서 다시 번역된다.
export const server: Dict = {
  // ─── 가게·종목 이름(config.ts JAEMO·SHARED_SHOPS·BUNDLE, 카카오 표기) ───
  "이재모피자": ["Lee Jae-mo Pizza", "イ・ジェモピザ", "李在模披薩"],
  "이재모피자 본점": ["Lee Jae-mo Pizza (Main)", "イ・ジェモピザ 本店", "李在模披薩 總店"],
  "본전돼지국밥": ["Bonjeon Pork Rice Soup", "ポンジョン豚クッパ", "本錢豬肉湯飯"],
  "초량밀면": ["Choryang Milmyeon", "チョリャン・ミルミョン", "草梁小麥冷麵"],
  "해운대31cm해물칼국수": ["Haeundae 31cm Seafood Kalguksu", "海雲台31cm海鮮カルグクス", "海雲台31cm海鮮刀切麵"],
  "해운대31cm해물칼국수 본점": [
    "Haeundae 31cm Seafood Kalguksu (Main)",
    "海雲台31cm海鮮カルグクス 本店",
    "海雲台31cm海鮮刀切麵 總店",
  ],
  "남포삼계탕": ["Nampo Samgyetang", "南浦参鶏湯", "南浦蔘雞湯"],
  "남포삼계탕 남포동점": ["Nampo Samgyetang (Nampo-dong)", "南浦参鶏湯 南浦洞店", "南浦蔘雞湯 南浦洞店"],
  "씨앗호떡 바스켓": ["Seed Hotteok Basket", "シアッホットク・バスケット", "堅果糖餅組合"],
  "승기씨앗호떡": ["Seunggi Seed Hotteok", "スンギ・シアッホットク", "勝基堅果糖餅"],
  "아저씨 씨앗호떡": ["Ajeossi Seed Hotteok", "アジョシ・シアッホットク", "大叔堅果糖餅"],
  "남포동 원조 찹쌀호떡 본점": [
    "Nampo-dong Original Sticky Rice Hotteok (Main)",
    "南浦洞元祖もち米ホットク 本店",
    "南浦洞元祖糯米糖餅 總店",
  ],
  "{name} 본점": ["{name} (Main)", "{name} 本店", "{name} 總店"],
  "DB증권": ["DB Securities", "DB証券", "DB證券"],
  "부산": ["Busan", "釜山", "釜山"],

  // ─── 가게 분류(카카오 분류의 마지막 칸, config.ts category) ───
  "피자": ["Pizza", "ピザ", "披薩"],
  "국밥": ["Rice soup", "クッパ", "湯飯"],
  "돼지국밥": ["Pork rice soup", "豚クッパ", "豬肉湯飯"],
  "밀면": ["Milmyeon", "ミルミョン", "小麥冷麵"],
  "냉면": ["Naengmyeon", "冷麺", "冷麵"],
  "칼국수": ["Kalguksu", "カルグクス", "刀切麵"],
  "국수": ["Noodles", "麺料理", "麵食"],
  "삼계탕": ["Samgyetang", "参鶏湯", "蔘雞湯"],
  "호떡": ["Hotteok", "ホットク", "糖餅"],
  "한식": ["Korean", "韓国料理", "韓式料理"],
  "양식": ["Western", "洋食", "西式料理"],
  "일식": ["Japanese", "和食", "日式料理"],
  "중식": ["Chinese", "中華料理", "中式料理"],
  "분식": ["Snack food", "粉食", "韓式小吃"],
  "간식": ["Snacks", "軽食", "點心"],
  "카페": ["Cafe", "カフェ", "咖啡廳"],
  "커피전문점": ["Coffee shop", "コーヒー専門店", "咖啡專賣店"],
  "디저트카페": ["Dessert cafe", "デザートカフェ", "甜點咖啡廳"],
  "제과,베이커리": ["Bakery", "ベーカリー", "烘焙坊"],
  "치킨": ["Chicken", "チキン", "炸雞"],
  "패스트푸드": ["Fast food", "ファストフード", "速食"],
  "햄버거": ["Burgers", "ハンバーガー", "漢堡"],
  "해물,생선": ["Seafood", "海鮮・魚料理", "海鮮"],
  "회": ["Raw fish", "刺身", "生魚片"],
  "초밥,롤": ["Sushi", "寿司", "壽司"],
  "육류,고기": ["Meat", "肉料理", "肉類"],
  "곱창,막창": ["Gopchang", "コプチャン", "烤腸"],
  "갈비": ["Galbi", "カルビ", "排骨"],
  "삼겹살": ["Samgyeopsal", "サムギョプサル", "五花肉"],
  "족발,보쌈": ["Jokbal & bossam", "チョッパル・ポッサム", "豬腳・菜包肉"],
  "떡볶이": ["Tteokbokki", "トッポッキ", "辣炒年糕"],
  "어묵": ["Fish cake", "おでん", "魚板"],
  "순대": ["Sundae", "スンデ", "血腸"],
  "해장국": ["Haejang-guk", "ヘジャングク", "解酒湯"],
  "감자탕": ["Gamjatang", "カムジャタン", "馬鈴薯排骨湯"],
  "찌개,전골": ["Stew & hot pot", "チゲ・鍋", "燉湯・火鍋"],
  "돈까스,우동": ["Tonkatsu & udon", "とんかつ・うどん", "炸豬排・烏龍麵"],
  "아시아음식": ["Asian", "アジア料理", "亞洲料理"],
  "술집": ["Bar", "居酒屋", "酒館"],
  "뷔페": ["Buffet", "ビュッフェ", "自助餐"],
  "음식점": ["Restaurant", "飲食店", "餐廳"],

  // ─── 시연 단계 글(plan.ts STEP_TEXT) ───
  "좋아요 모으는 중": ["Collecting likes", "いいね集め中", "集讚中"],
  "시연용 충전과 환전을 한 뒤, {name}에서 QR로 결제하고 좋아요를 눌러 보세요.": [
    "Top up the demo wallet and exchange, then pay by QR at {name} and tap Like.",
    "デモ用チャージと両替をしてから、{name}でQR決済していいねを押してみてください。",
    "完成展示用儲值與換匯後，在{name}用 QR 付款並按讚。",
  ],
  "좋아요가 모이고 DB증권이 {name}에 ITO를 제안해요. 우선 청약이 열리고 시연용 지갑들이 먼저 청약해요.": [
    "Likes pile up and DB Securities proposes an ITO to {name}. Priority subscription opens and the demo wallets subscribe first.",
    "いいねが集まり、DB証券が{name}にITOを提案します。優先申込が始まり、デモ用ウォレットが先に申し込みます。",
    "按讚累積後，DB證券向{name}提出 ITO。優先認購開放，展示用錢包先行認購。",
  ],
  "우선 청약 중": ["Priority subscription", "優先申込中", "優先認購中"],
  "알림이나 투자 탭의 ITO 공고에서 우선 청약을 해 보세요(예: {n}개).": [
    "Try a priority subscription from the alert or the ITO notice in the Invest tab (e.g. {n}).",
    "お知らせか投資タブのITO公告から優先申込をしてみてください（例：{n}個）。",
    "從通知或投資分頁的 ITO 公告進行優先認購（例：{n} 個）。",
  ],
  "우선 청약이 끝나고 일반 청약이 열려요. 시연용 지갑들이 남은 물량을 딱 맞게 채워요.": [
    "Priority subscription ends and general subscription opens. The demo wallets fill exactly the remaining amount.",
    "優先申込が終わり、一般申込が始まります。デモ用ウォレットが残りの数量をぴったり埋めます。",
    "優先認購結束，一般認購開放。展示用錢包剛好認滿剩餘數量。",
  ],
  "일반 청약 중": ["General subscription", "一般申込中", "一般認購中"],
  "누구나 청약할 수 있어요. 공고에서 진행률을 확인해 보세요.": [
    "Anyone can subscribe. Check the progress in the notice.",
    "誰でも申し込めます。公告で進捗を確認してみてください。",
    "任何人都能認購。請在公告查看進度。",
  ],
  "배정하고 남은 청약금을 돌려준 뒤, 토큰을 발행해 마켓에 공모가 {price}으로 상장해요.": [
    "After allocation and refunding the rest of the deposits, tokens are issued and listed on the market at the offer price of {price}.",
    "割当と残りの申込金の返金のあと、トークンを発行して公募価格{price}でマーケットに上場します。",
    "配售並退還剩餘認購款後，發行代幣並以公開發行價 {price} 在市場上市。",
  ],
  "마켓에서 거래 중": ["Trading on the market", "マーケットで取引中", "市場交易中"],
  "떠나기 전이에요. 남은 KRW로 씨앗호떡 바스켓을 사 보고, 나머지는 USDC로 바꿔 보세요.": [
    "Before you leave: buy the Seed Hotteok Basket with your remaining KRW and exchange the rest to USDC.",
    "出発前です。残りのKRWでシアッホットク・バスケットを買い、残りはUSDCに両替してみてください。",
    "離開前，用剩下的 KRW 買堅果糖餅組合，其餘換成 USDC。",
  ],
  "귀국 뒤 한 달이 지나요. {name} 값이 오르고 첫 달 배당이 들어와요.": [
    "A month passes after you return home. {name} rises in price and the first monthly dividend arrives.",
    "帰国して1か月が経ちます。{name}の価格が上がり、初月の配当が入ります。",
    "回國一個月後，{name}價格上漲，首月配息入帳。",
  ],
  "한 달 뒤": ["One month later", "1か月後", "一個月後"],
  "내 자산에서 지금 값과 받은 배당을 확인해 보세요. [처음으로]로 다시 할 수 있어요.": [
    "Check the current price and your dividend in My Assets. Tap [Start over] to try again.",
    "マイ資産で現在の価格と受け取った配当を確認してみてください。[最初から]でやり直せます。",
    "在我的資產查看目前價格與已收配息。可按［重新開始］再試一次。",
  ],
  // demo.ts: 단계가 중간에 멈췄을 때(괄호 안은 체인 오류 원문)
  "중간에 멈췄어요. [다음 단계로]를 다시 누르면 이어서 해요. ({err})": [
    "Stopped partway. Tap [Next step] again to continue. ({err})",
    "途中で止まりました。[次のステップへ]をもう一度押すと続きから進みます。（{err}）",
    "中途停止。再按一次［下一步］即可接續。（{err}）",
  ],
  "이재모피자 공고를 준비하는 중이에요. 잠시 뒤 다시 눌러 주세요.": [
    "Preparing the Lee Jae-mo Pizza notice. Please tap again in a moment.",
    "イ・ジェモピザの公告を準備中です。しばらくしてからもう一度押してください。",
    "正在準備李在模披薩的公告，請稍後再按一次。",
  ],

  // ─── 진행 상황(demo.ts stage.progress) ───
  "시작하는 중": ["Starting", "開始しています", "開始中"],
  "시연용 지갑들의 좋아요가 모이고 DB증권이 ITO를 제안하는 중": [
    "Demo wallets are liking and DB Securities is proposing an ITO",
    "デモ用ウォレットのいいねが集まり、DB証券がITOを提案中",
    "展示用錢包按讚中，DB證券正在提出 ITO",
  ],
  "시연용 지갑이 우선 청약하는 중": [
    "Demo wallets are making priority subscriptions",
    "デモ用ウォレットが優先申込中",
    "展示用錢包優先認購中",
  ],
  "우선 청약 알림을 보내는 중": ["Sending priority subscription alerts", "優先申込のお知らせを送信中", "正在發送優先認購通知"],
  "우선 청약을 마감하고 일반 청약을 여는 중": [
    "Closing priority subscription and opening general subscription",
    "優先申込を締め切り、一般申込を開始中",
    "正在截止優先認購並開放一般認購",
  ],
  "일반 청약을 채웠어요": ["General subscription filled", "一般申込が埋まりました", "一般認購已認滿"],
  "청약을 마감하고 배정하는 중": ["Closing subscription and allocating", "申込を締め切り、割当中", "正在截止認購並配售"],
  "남은 청약금을 돌려주고 대금을 나누는 중": [
    "Refunding leftover deposits and distributing proceeds",
    "残りの申込金を返金し、代金を分配中",
    "正在退還剩餘認購款並分配款項",
  ],
  "상장했어요": ["Listed", "上場しました", "已上市"],
  "한 달 동안 사람들이 이재모피자 토큰을 사는 중, 가게가 배당금을 내는 중": [
    "Over a month, people buy Lee Jae-mo Pizza tokens and the shop pays in the dividend",
    "1か月の間に人々がイ・ジェモピザのトークンを買い、お店が配当金を払い込み中",
    "一個月內大家買進李在模披薩代幣，店家正在撥入配息",
  ],
  "계약이 보유 수량대로 배당을 나누는 중": [
    "The contract is paying dividends by holdings",
    "コントラクトが保有数量に応じて配当を分配中",
    "合約正依持有數量分配配息",
  ],
  "배당을 나눴어요": ["Dividends paid", "配当を分配しました", "已分配配息"],

  // ─── 거래 이름(Tx.label: service.ts·onchain.ts·demo.ts) ───
  "시연용 충전": ["Demo top-up", "デモ用チャージ", "展示用儲值"],
  "환전": ["Exchange", "両替", "換匯"],
  "결제": ["Payment", "決済", "付款"],
  "청약": ["Subscription", "申込", "認購"],
  "배정": ["Allocation", "割当", "配售"],
  "환불": ["Refund", "返金", "退款"],
  "마켓 거래": ["Market trade", "マーケット取引", "市場交易"],
  "배당": ["Dividend", "配当", "配息"],
  "배당 지급": ["Dividend payout", "配当支払い", "配息發放"],
  "첫 달 배당": ["First monthly dividend", "初月の配当", "首月配息"],
  "토큰 만들기·ITO 공고": ["Token creation · ITO notice", "トークン作成・ITO公告", "建立代幣・ITO 公告"],
  "우선 청약 대상·시연용 지갑 우선 청약": [
    "Priority eligibility · demo wallet priority subscriptions",
    "優先申込対象・デモ用ウォレットの優先申込",
    "優先認購資格・展示用錢包優先認購",
  ],
  "우선 청약 마감·시연용 지갑 일반 청약": [
    "Priority close · demo wallet general subscriptions",
    "優先申込締切・デモ用ウォレットの一般申込",
    "優先認購截止・展示用錢包一般認購",
  ],
  "시연용 지갑 일반 청약": ["Demo wallet general subscriptions", "デモ用ウォレットの一般申込", "展示用錢包一般認購"],
  "청약 마감·배정·발행": ["Subscription close · allocation · issuance", "申込締切・割当・発行", "認購截止・配售・發行"],
  "대금 나누기·마켓 상장(DB증권이 가게에게서 빌린 유동성으로)": [
    "Proceeds split · market listing (with liquidity DB Securities borrowed from the shop)",
    "代金分配・マーケット上場（DB証券がお店から借りた流動性で）",
    "分配款項・市場上市（以 DB證券向店家借入的流動性）",
  ],
  "시연용 지갑 매수": ["Demo wallet purchases", "デモ用ウォレットの購入", "展示用錢包買進"],
  "배당 선언(1,000만 원)": [
    "Dividend declared (₩10,000,000)",
    "配当宣言（1,000万ウォン）",
    "宣告配息（1,000 萬韓元）",
  ],

  // ─── 알림 띠(plan.ts NOTICE_TEXT) ───
  "{name} 우선 청약 대상이에요": [
    "You're eligible for {name} priority subscription",
    "{name}の優先申込対象です",
    "您符合{name}優先認購資格",
  ],
  "좋아요를 먼저 누른 분께 청약 물량의 {pct}%를 먼저 배정해요.": [
    "Those who liked early get first allocation of {pct}% of the offering.",
    "先にいいねを押した方へ、申込数量の{pct}%を優先して割り当てます。",
    "先按讚的人可優先配售認購數量的 {pct}%。",
  ],
  "{name} ITO가 열렸어요": ["{name} ITO is open", "{name}のITOが始まりました", "{name} ITO 已開放"],
  "누구나 청약할 수 있어요.": ["Anyone can subscribe.", "誰でも申し込めます。", "任何人都能認購。"],
  "{name} 일반 청약 중이에요": [
    "{name} general subscription is open",
    "{name}の一般申込中です",
    "{name}一般認購中",
  ],
  "{name}가 마켓에 상장됐어요": ["{name} is listed on the market", "{name}がマーケットに上場しました", "{name}已在市場上市"],
  "{name}이 마켓에 상장됐어요": ["{name} is listed on the market", "{name}がマーケットに上場しました", "{name}已在市場上市"],
  "공모가 {price}에서 거래를 시작해요.": [
    "Trading starts at the offer price of {price}.",
    "公募価格{price}から取引が始まります。",
    "以公開發行價 {price}開始交易。",
  ],
  "{name} 첫 달 배당이 들어왔어요": [
    "{name} first monthly dividend has arrived",
    "{name}の初月の配当が入りました",
    "{name}首月配息已入帳",
  ],
  "토큰 1개에 {amount}씩 받았어요.": [
    "You received {amount} per token.",
    "トークン1個につき{amount}を受け取りました。",
    "每個代幣獲得 {amount}。",
  ],
  // won()이 만든 금액(템플릿 안에서 잡힌 값으로 다시 번역된다)
  "10,000원": ["₩10,000", "10,000ウォン", "10,000 韓元"],
  "100원": ["₩100", "100ウォン", "100 韓元"],

  // ─── ITO·마켓 화면 값(onchain.ts) ───
  "지분증권": ["Equity security", "持分証券", "股權證券"],
  "DB증권(가게가 물량 대여)": [
    "DB Securities (shop lends tokens)",
    "DB証券（お店が数量を貸与）",
    "DB證券（店家出借數量）",
  ],
  "가게 직접": ["Shop directly", "お店が直接", "店家直接提供"],
  "시연용으로 공고와 진행률만 보여 드려요.": [
    "For the demo, only the notice and progress are shown.",
    "デモのため、公告と進捗のみ表示しています。",
    "展示用，僅顯示公告與進度。",
  ],
  "이 기간에는 이미 청약했어요. 한 지갑은 기간마다 한 번 청약해요.": [
    "You've already subscribed in this period. Each wallet can subscribe once per period.",
    "この期間はすでに申し込みました。1つのウォレットは期間ごとに1回申し込めます。",
    "本期間已認購。每個錢包每期只能認購一次。",
  ],
  "우선 청약은 ITO 제안 전에 좋아요를 누른 분만 할 수 있어요. 일반 청약을 기다려 주세요.": [
    "Priority subscription is only for those who liked before the ITO proposal. Please wait for general subscription.",
    "優先申込はITO提案前にいいねを押した方のみ可能です。一般申込をお待ちください。",
    "優先認購僅限 ITO 提案前按讚的人。請等候一般認購。",
  ],
  "시연용으로 막아 둔 공고예요.": [
    "This notice is locked for the demo.",
    "デモのためロックされた公告です。",
    "此公告為展示用，已鎖定。",
  ],
  "수량을 1개 이상 넣어 주세요.": ["Enter a quantity of 1 or more.", "数量を1個以上入力してください。", "請輸入 1 個以上的數量。"],
  "아직 열리지 않은 ITO예요.": ["This ITO isn't open yet.", "まだ始まっていないITOです。", "此 ITO 尚未開放。"],
  "지금은 청약할 수 없어요.": ["You can't subscribe right now.", "現在は申し込めません。", "目前無法認購。"],
  "KRW가 모자라요. 청약에 {amount}원이 필요해요.": [
    "Not enough KRW. Subscribing needs {amount} KRW.",
    "KRWが足りません。申込に{amount}ウォンが必要です。",
    "KRW 不足。認購需要 {amount} 韓元。",
  ],
  "KRW가 모자라요. {amount}원이 필요해요.": [
    "Not enough KRW. You need {amount} KRW.",
    "KRWが足りません。{amount}ウォンが必要です。",
    "KRW 不足。需要 {amount} 韓元。",
  ],
  "마켓에 없는 종목이에요.": ["This item isn't on the market.", "マーケットにない銘柄です。", "市場上沒有此標的。"],
  "풀이 아직 없어요.": ["There's no pool yet.", "プールがまだありません。", "尚無流動性池。"],
  "가진 수량보다 많이 팔 수 없어요.": [
    "You can't sell more than you hold.",
    "保有数量より多くは売れません。",
    "賣出數量不能超過持有數量。",
  ],
  "ITO를 읽지 못했어요": ["Couldn't read the ITO", "ITOを読み込めませんでした", "無法讀取 ITO"],

  // ─── 서비스 오류(service.ts) ───
  "참가자나 시연 회차가 없습니다": [
    "No participant or demo session found",
    "参加者またはデモの回がありません",
    "找不到參與者或展示場次",
  ],
  "시연 회차가 없습니다": ["No demo session found", "デモの回がありません", "找不到展示場次"],
  "참가자가 없습니다": ["No participant found", "参加者がいません", "找不到參與者"],
  "잔액이 모자라요.": ["Insufficient balance.", "残高が足りません。", "餘額不足。"],
  "USDC 잔액이 모자라요.": ["Insufficient USDC balance.", "USDCの残高が足りません。", "USDC 餘額不足。"],
  "KRW 잔액이 모자라요.": ["Insufficient KRW balance.", "KRWの残高が足りません。", "KRW 餘額不足。"],
  "요청이 몰려서 잠시 막혔어요. 조금 뒤 다시 해 주세요.": [
    "Too many requests right now. Please try again shortly.",
    "リクエストが集中して一時的に制限されています。少し後でもう一度お試しください。",
    "請求過多，暫時受限。請稍後再試。",
  ],
  "처리하지 못했어요. 잠시 뒤 다시 해 주세요.": [
    "Couldn't process this. Please try again in a moment.",
    "処理できませんでした。しばらくしてからもう一度お試しください。",
    "無法處理，請稍後再試。",
  ],
  "금액을 넣어 주세요.": ["Enter an amount.", "金額を入力してください。", "請輸入金額。"],
  "알 수 없는 가게예요.": ["Unknown shop.", "不明なお店です。", "無法辨識的店家。"],
  "먼저 가게를 검색해 주세요.": ["Search for the shop first.", "先にお店を検索してください。", "請先搜尋店家。"],
  "카카오 검색 실패 {status}: {body}": [
    "Kakao search failed {status}: {body}",
    "カカオ検索に失敗しました {status}: {body}",
    "Kakao 搜尋失敗 {status}: {body}",
  ],
  "거래를 보내지 못했어요(계속 만료되거나 겹쳐요). 잠시 뒤 다시 해 주세요.": [
    "Couldn't send the transaction (it keeps expiring or colliding). Please try again shortly.",
    "取引を送信できませんでした（期限切れや重複が続いています）。しばらくしてからもう一度お試しください。",
    "無法送出交易（持續逾期或重複）。請稍後再試。",
  ],
  "새 블록해시를 받지 못했어요": ["Couldn't get a new blockhash", "新しいブロックハッシュを取得できませんでした", "無法取得新的區塊雜湊"],

  // ─── 남용 막기(limits.ts) ───
  "잠시 뒤 다시 해 주세요. 짧은 시간에 요청이 많아 시연을 잠깐 쉬어 가요.": [
    "Please try again shortly. Too many requests in a short time, so the demo is pausing briefly.",
    "しばらくしてからもう一度お試しください。短時間にリクエストが多いため、デモを少し休止しています。",
    "請稍後再試。短時間內請求過多，展示暫時休息一下。",
  ],
  "시연에 쓰는 시험용 SOL이 거의 떨어져서 잠깐 멈췄어요. 곧 채워 둘게요.": [
    "The test SOL used for the demo is almost out, so it's paused. We'll refill it soon.",
    "デモで使うテスト用SOLが残りわずかのため一時停止しています。まもなく補充します。",
    "展示用的測試 SOL 快用完了，暫時停止。我們很快會補充。",
  ],

  // ─── API·화면 액션 오류(app/routes/api.*.ts, 라우트 action) ───
  "값의 흐름을 읽지 못했어요.": ["Couldn't load the price history.", "値動きを読み込めませんでした。", "無法讀取價格走勢。"],
  "다시 로그인해 주세요.": ["Please log in again.", "もう一度ログインしてください。", "請重新登入。"],
  "처리하지 못했어요. ({message})": [
    "Couldn't process this. ({message})",
    "処理できませんでした。（{message}）",
    "無法處理。（{message}）",
  ],
  "알 수 없는 요청이에요.": ["Unknown request.", "不明なリクエストです。", "無法辨識的請求。"],
  "수량을 넣어 주세요.": ["Enter a quantity.", "数量を入力してください。", "請輸入數量。"],
  "값을 계산하지 못했어요.": ["Couldn't calculate the price.", "価格を計算できませんでした。", "無法計算價格。"],
  "청약 수량을 넣어 주세요.": ["Enter a subscription quantity.", "申込数量を入力してください。", "請輸入認購數量。"],
  "마켓에 없는 상품이에요.": ["This product isn't on the market.", "マーケットにない商品です。", "市場上沒有此商品。"],
  "모르는 가게예요. QR을 다시 찍어 주세요.": [
    "Unknown shop. Please scan the QR again.",
    "不明なお店です。QRをもう一度読み取ってください。",
    "無法辨識的店家，請重新掃描 QR。",
  ],
  "결제 금액을 넣어 주세요.": ["Enter the payment amount.", "決済金額を入力してください。", "請輸入付款金額。"],
  "바꿀 금액을 넣어 주세요.": ["Enter the amount to exchange.", "両替する金額を入力してください。", "請輸入換匯金額。"],
};
