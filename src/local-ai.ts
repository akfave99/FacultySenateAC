export type ModelState = 'missing' | 'ready' | 'unsupported';
export const modelLabel = 'SmolLM2 360M';
export const modelMegabytes = 271;
export const modelPage = 'https://huggingface.co/bartowski/SmolLM2-360M-Instruct-GGUF';

export function modelState(): ModelState { return 'unsupported'; }
export async function downloadModel(): Promise<void> { throw new Error('Use the iPhone or Android app.'); }
export async function removeModel(): Promise<void> { throw new Error('Use the iPhone or Android app.'); }
export async function selectPassages(_question: string, _passages: { text: string }[]): Promise<string> { return ''; }
