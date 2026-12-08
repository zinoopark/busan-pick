// 쓰는 OpenAI 모델(비우면 gpt-6-luna). 비교: scripts/bench-ai.ts
export const DEFAULT_MODEL = "gpt-6-luna";
export const aiModel = () => process.env.OPENAI_MODEL || DEFAULT_MODEL;
