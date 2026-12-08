import type { Dict } from "../core";

// 여러 화면이 같이 쓰는 글(띠, 틀, 오류, 단위, 언어·AI 모드)
export const common: Dict = {
  "해커톤 시연용 가상 시나리오입니다": [
    "Hackathon demo · fictional scenario",
    "ハッカソン用デモ・架空のシナリオです",
    "黑客松展示用虛擬情境",
  ],
  "뒤로": ["Back", "戻る", "返回"],
  "문제가 생겼어요": ["Something went wrong", "問題が発生しました", "發生問題"],
  "잠시 뒤 다시 시도해 주세요.": ["Please try again in a moment.", "しばらくしてからもう一度お試しください。", "請稍後再試。"],
  "찾는 화면이 없어요": ["Page not found", "ページが見つかりません", "找不到頁面"],
  "주소를 다시 확인해 주세요.": ["Please check the address.", "アドレスをご確認ください。", "請確認網址。"],
  "처음 화면으로": ["Go to start", "最初の画面へ", "回到首頁"],
  "화면을 불러오지 못했어요": ["Couldn't load this screen", "画面を読み込めませんでした", "無法載入畫面"],
  "잠시 뒤 다시 시도해 주세요. 시연 단계는 그대로예요.": [
    "Please try again shortly. Your demo step is unchanged.",
    "しばらくしてから再度お試しください。デモの段階はそのままです。",
    "請稍後再試，展示進度不受影響。",
  ],
  "다시 시도": ["Retry", "再試行", "重試"],
  "지갑으로": ["To wallet", "ウォレットへ", "前往錢包"],
  "언어": ["Language", "言語", "語言"],
  "언어와 모드": ["Language & mode", "言語とモード", "語言與模式"],
  "AI 모드": ["AI mode", "AIモード", "AI 模式"],
  "AI 모드 켜기": ["Turn on AI mode", "AIモードをオンにする", "開啟 AI 模式"],
  "AI 모드 끄기": ["Turn off AI mode", "AIモードをオフにする", "關閉 AI 模式"],
  "대화로 환전·결제·청약·매매를 해요. 화면은 AI가 A2UI로 그려요.": [
    "Exchange, pay, subscribe and trade by chatting. The AI draws the screens with A2UI.",
    "会話で両替・決済・申込・売買ができます。画面はAIがA2UIで描きます。",
    "用對話完成換匯、付款、認購與交易，畫面由 AI 以 A2UI 繪製。",
  ],
  "원": [" KRW", "ウォン", "韓元"],
  "개": [" tokens", "枚", "枚"],
  "AI가 답하지 못했어요. 잠시 뒤 다시 해 주세요.": [
    "The AI couldn't answer. Please try again shortly.",
    "AIが応答できませんでした。しばらくしてから再度お試しください。",
    "AI 無法回應，請稍後再試。",
  ],
  "AI 모드를 쓰려면 서버에 OpenAI API 키가 있어야 해요.": [
    "AI mode needs an OpenAI API key on the server.",
    "AIモードを使うにはサーバーにOpenAI APIキーが必要です。",
    "使用 AI 模式需要在伺服器設定 OpenAI API 金鑰。",
  ],
  "AI 화면을 준비하는 중": ["Preparing AI screen", "AI画面を準備中", "正在準備 AI 畫面"],
  "AI가 화면을 그리는 중": ["AI is drawing the screen", "AIが画面を作成中", "AI 正在繪製畫面"],
  "새 대화": ["New chat", "新しい会話", "新對話"],
  "예: 100 USDC를 원화로 바꿔 줘": [
    "e.g. Exchange 100 USDC to KRW",
    "例：100 USDCをウォンに両替して",
    "例如：把 100 USDC 換成韓元",
  ],
  "AI에게 말하기": ["Message the AI", "AIにメッセージ", "傳訊息給 AI"],
  "보내기": ["Send", "送信", "傳送"],
  "다시 로그인해 주세요.": ["Please sign in again.", "もう一度ログインしてください。", "請重新登入。"],
  "알 수 없는 요청이에요.": ["Unknown request.", "不明なリクエストです。", "無法辨識的請求。"],
  "거래하기": ["Trade", "取引する", "交易"],
};
