// Vision capability is documented by the providers/OpenRouter. This is not
// a live availability or mature-content certification from Civitai.
// https://github.com/civitai/civitai-developer-docs/blob/main/orchestration/recipes/chat-completion.md
export const MODEL_PRESETS = Object.freeze([
 {id:'google/gemini-3.1-flash-lite',name:'Gemini 3.1 Flash Lite',use:'Successful live rating · recommended',cost:'Low',mature:'unverified'},
 {id:'google/gemini-3.5-flash',name:'Gemini 3.5 Flash',use:'Vision · Civitai untested',cost:'Medium',mature:'unverified'},
 {id:'google/gemini-3.5-flash-lite',name:'Gemini 3.5 Flash Lite',use:'Newer budget vision · Civitai untested',cost:'Low',mature:'unverified'},
 {id:'google/gemini-3.8-flash',name:'Gemini 3.8 Flash',use:'Newer Flash · Civitai untested',cost:'Medium',mature:'unverified'},
 {id:'x-ai/grok-4.1-fast',older:true,name:'Grok 4.1 Fast',use:'Prior failure: no price available',cost:'Low',mature:'unverified'},
 {id:'x-ai/grok-4.20',name:'Grok 4.20',use:'Vision · Civitai untested',cost:'Medium',mature:'unverified'},
 {id:'x-ai/grok-4.5',name:'Grok 4.5',use:'Vision · Civitai untested',cost:'High',mature:'unverified'},
 {id:'x-ai/grok-4.6',name:'Grok 4.6',use:'Vision · Civitai untested',cost:'High',mature:'unverified'},
 {id:'x-ai/grok-4.7',name:'Grok 4.7',use:'Newer vision · Civitai untested',cost:'High',mature:'unverified'},
 {id:'qwen/qwen3-vl-32b-instruct',older:true,name:'Qwen3 VL 32B',use:'Earlier vision model · Civitai untested',cost:'Low',mature:'unverified'},
 {id:'qwen/qwen3.8-flash',name:'Qwen3.8 Flash',use:'Vision · prior assessment failed',cost:'Low',mature:'unverified'},
 {id:'qwen/qwen3.8-omni-flash',name:'Qwen3.8 Omni Flash',use:'Multimodal · Civitai untested',cost:'Low',mature:'unverified'},
 {id:'qwen/qwen3.8-27b',name:'Qwen3.8 27B',use:'Vision-language · Civitai untested',cost:'Medium',mature:'unverified'},
 {id:'qwen/qwen4-max',name:'Qwen4 Max',use:'Recent vision · Civitai untested',cost:'High',mature:'unverified'},
 {id:'openai/gpt-4o',older:true,name:'GPT-4o',use:'Earlier vision model · Civitai untested',cost:'Medium',mature:'unverified'},
 {id:'openai/gpt-4.1-mini',older:true,name:'GPT-4.1 Mini',use:'Earlier vision model · Civitai untested',cost:'Low',mature:'unverified'},
 {id:'openai/gpt-6-luna',name:'GPT-6 Luna',use:'Fast vision · Civitai untested',cost:'Medium',mature:'unverified'},
 {id:'openai/gpt-6.2-sol',name:'GPT-6.2 Sol',use:'Detailed vision · Civitai untested',cost:'High',mature:'unverified'},
 {id:'openai/gpt-6.2-astra',name:'GPT-6.2 Astra',use:'Latest flagship · Civitai untested',cost:'High',mature:'unverified'},
 {id:'anthropic/claude-haiku-4.5',older:true,name:'Claude Haiku 4.5',use:'Earlier vision model · Civitai untested',cost:'Medium',mature:'unverified'},
 {id:'anthropic/claude-haiku-5.5',name:'Claude Haiku 5.5',use:'Fast vision · Civitai untested',cost:'Medium',mature:'unverified'},
 {id:'anthropic/claude-sonnet-4.6',older:true,name:'Claude Sonnet 4.6',use:'Earlier vision model · Civitai untested',cost:'High',mature:'unverified'},
 {id:'anthropic/claude-sonnet-5.5',name:'Claude Sonnet 5.5',use:'Detailed vision · Civitai untested',cost:'High',mature:'unverified'},
 {id:'anthropic/claude-opus-5.5',name:'Claude Opus 5.5',use:'Latest Opus · Civitai untested',cost:'High',mature:'unverified'},
 {id:'mistralai/mistral-small-3.2-24b-instruct',older:true,name:'Mistral Small 3.2',use:'Earlier vision model · Civitai untested',cost:'Low',mature:'unverified'},
 {id:'mistralai/mistral-small-2603',name:'Mistral Small 4',use:'Budget vision · Civitai untested',cost:'Low',mature:'unverified'},
].map(Object.freeze));
export function matureModelStatus(id){return MODEL_PRESETS.find(m=>m.id===id)?.mature??'unverified'}
export function modelsAllowed(models,mature){return models.length>0&&models.every(id=>MODEL_PRESETS.some(m=>m.id===id))&&(!mature||models.every(id=>matureModelStatus(id)==='verified'))}
export const MATURE_BLOCK_MESSAGE='NSFW compatibility is not verified for the selected model(s). Paid grading is disabled in this mode; local review and export remain available.';
