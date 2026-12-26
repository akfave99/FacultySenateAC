import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const edition = '7be6f65f1db715fe5dc5a4634c0d459b4eed42ec';
const filename = 'SmolLM2-360M-Instruct-Q4_K_M.gguf';
const url = 'https://huggingface.co/bartowski/SmolLM2-360M-Instruct-GGUF/resolve/' + edition + '/' + filename;
const expectedBytes = 270590880;
const expectedSha256 = '2fa3f013dcdd7b99f9b237717fa0b12d75bbb89984cc1274be1471a465bac9c2';
const modelDirectory = new URL('../assets/models/', import.meta.url);
const destination = fileURLToPath(new URL(filename, modelDirectory));
const staging = destination + '.' + process.pid + '.partial';

async function verified(path) {
  const info = await stat(path).catch(error => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (info?.size !== expectedBytes) return false;

  const hash = createHash('sha256');
  for await (const data of createReadStream(path)) hash.update(data);
  return hash.digest('hex') === expectedSha256;
}

await mkdir(modelDirectory, { recursive: true });
if (await verified(destination)) {
  console.log('Bundled AI model already verified.');
} else {
  console.log('Preparing and verifying the AI model for the native app bundle…');
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok || !response.body) throw new Error(`Model request failed (HTTP ${response.status})`);
    await pipeline(response.body, createWriteStream(staging, { flags: 'wx' }));
    if (!(await verified(staging))) throw new Error('Bundled AI model failed its size or SHA-256 check.');
    await rename(staging, destination);
    console.log('Verified the model for offline installation.');
  } finally {
    await rm(staging, { force: true });
  }
}
