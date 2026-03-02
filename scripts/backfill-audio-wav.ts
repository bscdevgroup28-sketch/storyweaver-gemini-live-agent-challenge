import { Storage } from '@google-cloud/storage';

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean | number> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;

    const key = token.slice(2);
    const next = argv[i + 1];

    if (next == null || next.startsWith('--')) {
      args[key] = true;
      continue;
    }

    // number-ish flags
    if (key === 'limit' || key === 'concurrency') {
      args[key] = Number(next);
    } else {
      args[key] = next;
    }
    i++;
  }
  return args;
}

function looksLikeWav(buffer: Buffer) {
  if (buffer.length < 12) return false;
  return (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  );
}

function wrapPcm16leToWav(pcm: Buffer, sampleRateHz: number, channels: number) {
  const bitsPerSample = 16;
  const blockAlign = (channels * bitsPerSample) / 8;
  const byteRate = sampleRateHz * blockAlign;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRateHz, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

async function pooledMap<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>
) {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function worker() {
    while (true) {
      const current = index;
      index++;
      if (current >= items.length) return;
      results[current] = await fn(items[current], current);
    }
  }

  const workers = Array.from({ length: Math.max(1, concurrency) }, () => worker());
  await Promise.all(workers);
  return results;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const bucketName = String(args.bucket || '');
  if (!bucketName) {
    throw new Error('Missing --bucket');
  }

  const prefix = String(args.prefix || 'stories/');
  const dryRun = args['dry-run'] === true || args.dryRun === true;
  const limit = typeof args.limit === 'number' && !Number.isNaN(args.limit) ? args.limit : Infinity;
  const concurrency =
    typeof args.concurrency === 'number' && !Number.isNaN(args.concurrency)
      ? Math.max(1, args.concurrency)
      : 4;

  // default true unless explicitly set false
  const makePublic = args['make-public'] === false ? false : true;

  const storage = new Storage();
  const bucket = storage.bucket(bucketName);

  console.log(JSON.stringify({ bucket: bucketName, prefix, dryRun, limit, concurrency, makePublic }));

  const [files] = await bucket.getFiles({ prefix });
  const wavFiles = files.filter((f) => f.name.toLowerCase().endsWith('.wav'));

  console.log(`Found ${wavFiles.length} .wav objects under ${prefix}`);

  const targets = wavFiles.slice(0, Number.isFinite(limit) ? (limit as number) : wavFiles.length);

  let wrappedCount = 0;
  let skippedCount = 0;
  let errorCount = 0;

  await pooledMap(targets, concurrency, async (file) => {
    try {
      const [metadata] = await file.getMetadata();
      const contentType = String(metadata.contentType || '');

      const [data] = await file.download();
      if (looksLikeWav(data)) {
        skippedCount++;
        return;
      }

      // For the old broken objects, contentType was often audio/wav or audio/L16;codec=pcm;rate=24000.
      const normalized = contentType.toLowerCase();
      const rateMatch = normalized.match(/rate=(\d+)/);
      const sampleRateHz = rateMatch ? parseInt(rateMatch[1], 10) : 24000;

      const wav = wrapPcm16leToWav(data, Number.isFinite(sampleRateHz) ? sampleRateHz : 24000, 1);

      const note = {
        object: file.name,
        originalContentType: contentType || null,
        bytesIn: data.length,
        bytesOut: wav.length,
        sampleRateHz,
      };

      if (dryRun) {
        console.log('DRY_RUN wrap', note);
        wrappedCount++;
        return;
      }

      await file.save(wav, { contentType: 'audio/wav', resumable: false });

      if (makePublic) {
        try {
          await file.makePublic();
        } catch (err) {
          // If uniform bucket-level access is enabled, ACL ops will fail; keep going.
          console.warn('makePublic failed (continuing)', { object: file.name, message: (err as any)?.message });
        }
      }

      console.log('WRAPPED', note);
      wrappedCount++;
    } catch (err) {
      errorCount++;
      console.error('ERROR', { object: file.name, message: (err as any)?.message });
    }
  });

  console.log(JSON.stringify({ wrappedCount, skippedCount, errorCount, scanned: targets.length }));

  if (errorCount > 0) {
    process.exitCode = 1;
  }
}

void main();
