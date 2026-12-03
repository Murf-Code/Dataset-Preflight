// Vision capability is documented by the providers/OpenRouter. This is not
// a live availability or mature-content certification from Civitai.
// https://github.com/civitai/civitai-developer-docs/blob/main/orchestration/recipes/chat-completion.md
export const MODEL_PRESETS = Object.freeze([
 {id:'x-ai/grok-4.1-fast',name:'Grok 4.1 Fast',use:'General grading',cost:'Low',mature:'unverified'},
 {id:'qwen/qwen3.8-flash',name:'Qwen3.8 Flash',use:'Fast vision',cost:'Low',mature:'unverified'},
 {id:'google/gemini-3.1-flash-lite',name:'Gemini 3.1 Flash Lite',use:'Large datasets',cost:'Low',mature:'unverified'},
 {id:'openai/gpt-4.1-mini',name:'GPT-4.1 Mini',use:'Structured grading',cost:'Low',mature:'unverified'},
 {id:'qwen/qwen3-vl-32b-instruct',name:'Qwen3 VL 32B',use:'Detailed captioning',cost:'Low',mature:'unverified'},
 {id:'mistralai/mistral-small-3.2-24b-instruct',name:'Mistral Small 3.2',use:'Budget vision',cost:'Low',mature:'unverified'},
 {id:'openai/gpt-4o',name:'GPT-4o',use:'Image assessment',cost:'Medium',mature:'unverified'},
 {id:'anthropic/claude-haiku-4.5',name:'Claude Haiku 4.5',use:'Prose captions',cost:'Medium',mature:'unverified'},
 {id:'qwen/qwen4-max',name:'Qwen4 Max',use:'Advanced vision',cost:'High',mature:'unverified'},
 {id:'anthropic/claude-sonnet-4.6',name:'Claude Sonnet 4.6',use:'Detailed grading',cost:'High',mature:'unverified'},
].map(Object.freeze));
export function matureModelStatus(id){return MODEL_PRESETS.find(m=>m.id===id)?.mature??'unverified'}
export function modelsAllowed(models,mature){return models.length>0&&models.every(id=>MODEL_PRESETS.some(m=>m.id===id))&&(!mature||models.every(id=>matureModelStatus(id)==='verified'))}
export const MATURE_BLOCK_MESSAGE='NSFW compatibility is not verified for the selected model(s). Paid grading is disabled in this mode; local review and export remain available.';
