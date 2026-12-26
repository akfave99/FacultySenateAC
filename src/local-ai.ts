export const hasOnDeviceAI = false;
export const modelLabel = 'SmolLM2 360M';
export const modelPage = 'https://huggingface.co/bartowski/SmolLM2-360M-Instruct-GGUF';

export async function selectPassages(_question: string, _passages: { text: string }[]): Promise<string> {
  return '';
}
