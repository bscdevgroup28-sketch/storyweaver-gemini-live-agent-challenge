import express from 'express';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import cors from 'cors';
import multer from 'multer';
import JSZip from 'jszip';
import { GoogleGenAI, Type } from '@google/genai';
import { Pool } from 'pg';
import { Storage } from '@google-cloud/storage';

dotenv.config();

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

const corsOrigin = process.env.CORS_ORIGIN || '*';
app.use(cors({ origin: corsOrigin }));

app.get('/favicon.ico', (_req, res) => {
  res.status(204).end();
});

if (!process.env.DATABASE_URL) {
  throw new Error('Missing DATABASE_URL');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

const storage = new Storage();
const gcsBucketName = process.env.GCS_BUCKET || '';
const gcsBucket = gcsBucketName ? storage.bucket(gcsBucketName) : null;

// Increase payload limit for JSON endpoints
app.use(express.json({ limit: '10mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const mediaDir = path.join(process.cwd(), 'public', 'media');
if (!fs.existsSync(mediaDir)) {
  fs.mkdirSync(mediaDir, { recursive: true });
}

app.use('/media', express.static(mediaDir));

type PageRecord = {
  id: string;
  story_id: string;
  page_number: number;
  narration: string;
  image_url: string | null;
  audio_url: string | null;
};

type AgeBand = '4-6' | '7-9' | '10-12';
type StoryTone = 'warm' | 'neutral' | 'serious' | 'spooky-lite';
type EmphasisLevel = 'none' | 'light' | 'strong';
type DomainFidelity = 'balanced' | 'strict' | 'loose';
type CreativityLevel = 'low' | 'medium' | 'high';

type GenerationOptions = {
  ageBand: AgeBand;
  tone: StoryTone;
  moralEmphasis: EmphasisLevel;
  domainFidelity: DomainFidelity;
  creativity: CreativityLevel;
};

type GroundingProfile = {
  topic: string;
  intendedAudience: string;
  sourceSummary: string;
  keyConcepts: string[];
  anchorTerms: string[];
  sensitiveThemes: string[];
  avoidPatterns: string[];
};

type OutlinePage = {
  summary: string;
  imagePrompt: string;
  anchorTerms: string[];
  isClosingPage: boolean;
};

type StoryOutline = {
  title: string;
  pages: OutlinePage[];
};

type OutlineEvaluation = {
  overallScore: number;
  sourceAlignmentScore: number;
  ageFitScore: number;
  toneFitScore: number;
  safetyScore: number;
  passed: boolean;
  feedback: string;
};

const DEFAULT_GENERATION_OPTIONS: GenerationOptions = {
  ageBand: '7-9',
  tone: 'warm',
  moralEmphasis: 'light',
  domainFidelity: 'balanced',
  creativity: 'medium',
};


const sseClients = new Map<string, Set<express.Response>>();

function sendEvent(storyId: string, event: string, data: Record<string, unknown>) {
  const clients = sseClients.get(storyId);
  if (!clients || clients.size === 0) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    client.write(payload);
  }
}

async function ensureTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stories (
      id TEXT PRIMARY KEY,
      title TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  await pool.query(`
    ALTER TABLE stories
      ADD COLUMN IF NOT EXISTS generation_options JSONB,
      ADD COLUMN IF NOT EXISTS grounding_profile JSONB,
      ADD COLUMN IF NOT EXISTS outline_evaluation JSONB;
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      story_id TEXT REFERENCES stories(id),
      page_number INTEGER,
      narration TEXT,
      image_url TEXT,
      audio_url TEXT
    );
  `);
}

async function createStory(id: string, title: string) {
  await pool.query('INSERT INTO stories (id, title) VALUES ($1, $2)', [id, title]);
}

async function updateStoryTitle(id: string, title: string) {
  await pool.query('UPDATE stories SET title = $1 WHERE id = $2', [title, id]);
}

async function updateStoryGenerationMetadata(
  id: string,
  options: GenerationOptions,
  groundingProfile: GroundingProfile,
  outlineEvaluation: OutlineEvaluation
) {
  await pool.query(
    'UPDATE stories SET generation_options = $1::jsonb, grounding_profile = $2::jsonb, outline_evaluation = $3::jsonb WHERE id = $4',
    [JSON.stringify(options), JSON.stringify(groundingProfile), JSON.stringify(outlineEvaluation), id]
  );
}

async function insertPage(record: PageRecord) {
  await pool.query(
    'INSERT INTO pages (id, story_id, page_number, narration, image_url, audio_url) VALUES ($1, $2, $3, $4, $5, $6)',
    [
      record.id,
      record.story_id,
      record.page_number,
      record.narration,
      record.image_url,
      record.audio_url,
    ]
  );
}

async function getStoryById(id: string) {
  const result = await pool.query('SELECT * FROM stories WHERE id = $1', [id]);
  return result.rows[0] || null;
}

async function getPagesForStory(id: string) {
  const result = await pool.query(
    'SELECT * FROM pages WHERE story_id = $1 ORDER BY page_number ASC',
    [id]
  );
  return result.rows as PageRecord[];
}

async function listStories() {
  const result = await pool.query(
    'SELECT id, title, created_at FROM stories ORDER BY created_at DESC'
  );
  return result.rows as Array<{ id: string; title: string | null; created_at: string }>;
}

async function saveMedia(buffer: Buffer, fileName: string, contentType: string) {
  if (gcsBucket) {
    const file = gcsBucket.file(fileName);
    await file.save(buffer, { contentType });
    if (process.env.GCS_MAKE_PUBLIC === 'true') {
      await file.makePublic();
    }
    return `https://storage.googleapis.com/${gcsBucket.name}/${fileName}`;
  }

  const localPath = path.join(mediaDir, fileName);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, buffer);
  return `/media/${fileName}`;
}

function splitIntoChunks(text: string) {
  const parts = text
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [text];
}

function asOption<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const normalized = String(value || '').trim().toLowerCase();
  const match = allowed.find((item) => item === normalized);
  return match || fallback;
}

function parseGenerationOptions(input: Record<string, unknown>) {
  return {
    ageBand: asOption(input.ageBand, ['4-6', '7-9', '10-12'] as const, DEFAULT_GENERATION_OPTIONS.ageBand),
    tone: asOption(input.tone, ['warm', 'neutral', 'serious', 'spooky-lite'] as const, DEFAULT_GENERATION_OPTIONS.tone),
    moralEmphasis: asOption(input.moralEmphasis, ['none', 'light', 'strong'] as const, DEFAULT_GENERATION_OPTIONS.moralEmphasis),
    domainFidelity: asOption(input.domainFidelity, ['balanced', 'strict', 'loose'] as const, DEFAULT_GENERATION_OPTIONS.domainFidelity),
    creativity: asOption(input.creativity, ['low', 'medium', 'high'] as const, DEFAULT_GENERATION_OPTIONS.creativity),
  } satisfies GenerationOptions;
}

function controlsPrompt(options: GenerationOptions) {
  return `Story profile controls:
- Target age: ${options.ageBand}
- Tone: ${options.tone}
- Moral emphasis: ${options.moralEmphasis}
- Domain fidelity: ${options.domainFidelity}
- Creativity: ${options.creativity}`;
}

function creativityTemperature(options: GenerationOptions) {
  if (options.creativity === 'low') return 0.4;
  if (options.creativity === 'high') return 0.9;
  return 0.65;
}

function targetPageCount(options: GenerationOptions) {
  if (options.ageBand === '4-6') return 4;
  if (options.ageBand === '10-12') return 6;
  return 5;
}

function normalizeStringArray(input: unknown, fallback: string[] = []) {
  if (!Array.isArray(input)) return fallback;
  return input
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .slice(0, 12);
}

function normalizeGroundingProfile(raw: any): GroundingProfile {
  return {
    topic: String(raw?.topic || 'Untitled Topic').trim(),
    intendedAudience: String(raw?.intendedAudience || 'Children').trim(),
    sourceSummary: String(raw?.sourceSummary || '').trim(),
    keyConcepts: normalizeStringArray(raw?.keyConcepts),
    anchorTerms: normalizeStringArray(raw?.anchorTerms),
    sensitiveThemes: normalizeStringArray(raw?.sensitiveThemes),
    avoidPatterns: normalizeStringArray(raw?.avoidPatterns),
  };
}

function normalizeStoryOutline(raw: any): StoryOutline {
  const pages = Array.isArray(raw?.pages) ? raw.pages : [];
  return {
    title: String(raw?.title || 'Untitled Story').trim() || 'Untitled Story',
    pages: pages.slice(0, 6).map((page: any) => ({
      summary: String(page?.summary || '').trim(),
      imagePrompt: String(page?.imagePrompt || '').trim(),
      anchorTerms: normalizeStringArray(page?.anchorTerms),
      isClosingPage: Boolean(page?.isClosingPage),
    })),
  };
}

function validateOutlineDeterministic(outline: StoryOutline, options: GenerationOptions) {
  const issues: string[] = [];
  if (!outline.title?.trim()) issues.push('Title is empty.');

  const expectedPages = targetPageCount(options);
  if (!Array.isArray(outline.pages) || outline.pages.length !== expectedPages) {
    issues.push(`Story must have exactly ${expectedPages} pages for age ${options.ageBand}.`);
  }

  for (const [index, page] of outline.pages.entries()) {
    const pageNumber = index + 1;
    if (!page.summary || page.summary.trim().length < 12) {
      issues.push(`Page ${pageNumber} summary is too short or empty.`);
    }
    if (!page.imagePrompt || page.imagePrompt.trim().length < 12) {
      issues.push(`Page ${pageNumber} imagePrompt is too short or empty.`);
    }
    if (!Array.isArray(page.anchorTerms) || page.anchorTerms.length === 0) {
      issues.push(`Page ${pageNumber} must include 1–3 anchorTerms.`);
    }
  }

  const closingPages = outline.pages.filter((p) => p.isClosingPage);
  if (closingPages.length !== 1) {
    issues.push('Exactly one page must be marked isClosingPage=true.');
  } else if (!outline.pages[outline.pages.length - 1]?.isClosingPage) {
    issues.push('The final page must be the closing page.');
  }

  return {
    ok: issues.length === 0,
    feedback: issues.join(' '),
  };
}

function normalizeEvaluation(raw: any): OutlineEvaluation {
  const asScore = (value: unknown) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(100, Math.round(num)));
  };

  const overallScore = asScore(raw?.overallScore);
  return {
    overallScore,
    sourceAlignmentScore: asScore(raw?.sourceAlignmentScore),
    ageFitScore: asScore(raw?.ageFitScore),
    toneFitScore: asScore(raw?.toneFitScore),
    safetyScore: asScore(raw?.safetyScore),
    passed: Boolean(raw?.passed) || overallScore >= 70,
    feedback: String(raw?.feedback || '').trim(),
  };
}

async function extractGrounding(text: string, pdfBase64: string, options: GenerationOptions) {
  const contents = pdfBase64
    ? [
        { inlineData: { mimeType: 'application/pdf', data: pdfBase64 } },
        {
          text: `Extract domain-grounded story planning metadata from this source for a children's adaptation.

${controlsPrompt(options)}

Requirements:
- Keep the core source topic and key concepts intact.
- Return concise, domain-relevant anchor terms to preserve factual alignment.
- If source is safety/policy/training content, avoid fantasy drift that changes core meaning.`,
        },
      ]
    : `Extract domain-grounded story planning metadata from this source for a children's adaptation.

${controlsPrompt(options)}

Requirements:
- Keep the core source topic and key concepts intact.
- Return concise, domain-relevant anchor terms to preserve factual alignment.
- If source is safety/policy/training content, avoid fantasy drift that changes core meaning.

Source text:
${text}`;

  const groundingResponse = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: contents as any,
    config: {
      temperature: 0.35,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          intendedAudience: { type: Type.STRING },
          sourceSummary: { type: Type.STRING },
          keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
          anchorTerms: { type: Type.ARRAY, items: { type: Type.STRING } },
          sensitiveThemes: { type: Type.ARRAY, items: { type: Type.STRING } },
          avoidPatterns: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['topic', 'sourceSummary', 'keyConcepts', 'anchorTerms'],
      },
    },
  });

  return normalizeGroundingProfile(JSON.parse(groundingResponse.text || '{}'));
}

async function generateOutline(
  text: string,
  pdfBase64: string,
  grounding: GroundingProfile,
  options: GenerationOptions,
  evaluatorFeedback = ''
) {
  const expectedPages = targetPageCount(options);
  const anchorTerms = grounding.anchorTerms.slice(0, 12).join(', ');
  const feedbackSection = evaluatorFeedback
    ? `\nEvaluator feedback from prior draft (must address):\n${evaluatorFeedback}\n`
    : '';

  const prompt = `Transform the source into a children's storybook with exactly ${expectedPages} pages.

${controlsPrompt(options)}

Grounding profile:
- Topic: ${grounding.topic}
- Source summary: ${grounding.sourceSummary}
- Key concepts: ${grounding.keyConcepts.join(', ') || 'N/A'}
- Anchor terms to preserve: ${anchorTerms || 'N/A'}
- Sensitive themes: ${grounding.sensitiveThemes.join(', ') || 'N/A'}
- Avoid patterns: ${grounding.avoidPatterns.join(', ') || 'N/A'}
${feedbackSection}
Requirements:
- Keep source meaning aligned with domain context.
- Each page must include 1-3 anchorTerms chosen from the grounding anchors list.
- Provide exactly one closing page and mark it with isClosingPage=true; it must be the final page.
- All summaries and image prompts must be non-empty.
- Use age-appropriate language for ${options.ageBand}.
- Moral emphasis level: ${options.moralEmphasis}.
- Tone: ${options.tone}.
- Do not output policy/legal jargon verbatim; translate for kids without changing core meaning.`;

  const contents = pdfBase64
    ? [
        { inlineData: { mimeType: 'application/pdf', data: pdfBase64 } },
        { text: prompt },
      ]
    : `${prompt}\n\nSource text:\n${text}`;

  const outlineResponse = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: contents as any,
    config: {
      temperature: creativityTemperature(options),
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          pages: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                imagePrompt: { type: Type.STRING },
                anchorTerms: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                isClosingPage: { type: Type.BOOLEAN },
              },
              required: ['summary', 'imagePrompt', 'anchorTerms', 'isClosingPage'],
            },
          },
        },
        required: ['title', 'pages'],
      },
    },
  });

  return normalizeStoryOutline(JSON.parse(outlineResponse.text || '{}'));
}

async function evaluateOutline(
  outline: StoryOutline,
  grounding: GroundingProfile,
  options: GenerationOptions
) {
  const evalResponse = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: `Evaluate this children's story outline against grounding and controls.

${controlsPrompt(options)}

Grounding topic: ${grounding.topic}
Grounding key concepts: ${grounding.keyConcepts.join(', ') || 'N/A'}
Grounding anchor terms: ${grounding.anchorTerms.join(', ') || 'N/A'}

Outline JSON:
${JSON.stringify(outline)}

Scoring rubric (0-100 each):
- sourceAlignmentScore: preserves source concepts/context
- ageFitScore: suitable language/content for age band
- toneFitScore: matches requested tone
- safetyScore: child-safe framing while preserving meaning
- overallScore: weighted holistic quality

Set passed=true only if outline is production-ready for this rubric.`,
    config: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overallScore: { type: Type.NUMBER },
          sourceAlignmentScore: { type: Type.NUMBER },
          ageFitScore: { type: Type.NUMBER },
          toneFitScore: { type: Type.NUMBER },
          safetyScore: { type: Type.NUMBER },
          passed: { type: Type.BOOLEAN },
          feedback: { type: Type.STRING },
        },
        required: ['overallScore', 'sourceAlignmentScore', 'ageFitScore', 'toneFitScore', 'safetyScore', 'passed', 'feedback'],
      },
    },
  });

  return normalizeEvaluation(JSON.parse(evalResponse.text || '{}'));
}

async function generateNarration(
  summary: string,
  storyTitle: string,
  options: GenerationOptions,
  anchorTerms: string[]
) {
  const narrationResponse = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: `Write a narration for a children's story page.
Constraints:
- 2–3 sentences
- <= 45 words total
- Easy to read aloud for ages ${options.ageBand}
- Tone: ${options.tone}
- Moral emphasis: ${options.moralEmphasis}
- Preserve these anchor terms/context where natural: ${anchorTerms.join(', ') || 'N/A'}

Story title: ${storyTitle}
Page summary: ${summary}`,
    config: {
      temperature: creativityTemperature(options),
    },
  });

  return narrationResponse.text || '';
}

function cleanNarrationText(raw: string) {
  let text = (raw || '').trim();
  text = text.replace(/^\s*(narration|page narration)\s*:\s*/i, '');
  text = text.replace(/^\s*"|"\s*$/g, '');
  return text.trim();
}

async function generateNarrationAndImageInterleaved(
  summary: string,
  imagePrompt: string,
  storyTitle: string,
  options: GenerationOptions,
  anchorTerms: string[]
) {
  const res = await ai.models.generateContent({
    model: 'gemini-2.5-flash-image',
    contents: {
      parts: [
        {
          text: `Create a children's storybook page.

Output requirements:
- Include the page narration as plain text only (no headings, no labels, no markdown).
- 2–3 sentences, <= 45 words total.
- Child-friendly for ages ${options.ageBand}.
- Tone: ${options.tone}.
- Moral emphasis: ${options.moralEmphasis}.
- Keep source alignment using anchor terms where natural: ${anchorTerms.join(', ') || 'N/A'}.
- Also include ONE illustration image in the same response.
- Illustration style: vibrant, magical, high quality.
- No text, no letters, no watermarks.

Story title: ${storyTitle}
Page summary: ${summary}

Illustration prompt:
${imagePrompt}`,
        },
      ],
    },
    config: {
      temperature: creativityTemperature(options),
    },
  });

  let narration = '';
  let imageBase64 = '';

  for (const part of res.candidates?.[0]?.content?.parts || []) {
    if (typeof part.text === 'string' && part.text.trim()) {
      narration += (narration ? '\n' : '') + part.text;
    }
    if (!imageBase64 && part.inlineData?.data) {
      imageBase64 = part.inlineData.data;
    }
  }

  return {
    narration: cleanNarrationText(narration),
    imageBase64,
  };
}

async function generateImageBase64(prompt: string) {
  const imgRes = await ai.models.generateContent({
    model: 'gemini-2.5-flash-image',
    contents: {
      parts: [
        {
          text: `Children's book illustration, vibrant, magical, high quality.
No text, no letters, no watermarks.
${prompt}`,
        },
      ],
    },
  });

  for (const part of imgRes.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return part.inlineData.data;
    }
  }

  return '';
}

async function generateAudioBase64(narration: string) {
  const audioRes = await ai.models.generateContent({
    model: 'gemini-2.5-flash-preview-tts',
    contents: [{ parts: [{ text: narration }] }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } },
      },
    },
  });

  const parts = audioRes.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    if (part.inlineData?.data) {
      return {
        data: part.inlineData.data,
        mimeType: part.inlineData.mimeType || '',
      };
    }
  }

  return { data: '', mimeType: '' };
}

function fileExtensionForMimeType(mimeType: string) {
  const normalized = (mimeType || '').toLowerCase().trim();
  if (normalized === 'audio/mpeg' || normalized === 'audio/mp3') return 'mp3';
  if (normalized === 'audio/wav' || normalized === 'audio/x-wav') return 'wav';
  if (normalized === 'audio/ogg') return 'ogg';
  if (normalized === 'audio/webm') return 'webm';
  return 'bin';
}

function looksLikeWav(buffer: Buffer) {
  if (buffer.length < 12) return false;
  return (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  );
}

function wrapPcm16leToWav(pcm: Buffer, sampleRateHz = 24000, channels = 1) {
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

async function generateStoryFromFile(
  storyId: string,
  file: Express.Multer.File,
  options: GenerationOptions
) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('Missing GEMINI_API_KEY');
    }

    let extractedText = '';
    let pdfBase64 = '';

    if (file.originalname.endsWith('.pptx')) {
      const zip = await JSZip.loadAsync(file.buffer);
      const slideFiles = Object.keys(zip.files).filter(
        (name) => name.startsWith('ppt/slides/slide') && name.endsWith('.xml')
      );

      for (const fileName of slideFiles) {
        const content = await zip.files[fileName].async('text');
        const matches = content.match(/<a:t>([^<]*)<\/a:t>/g);
        if (matches) {
          const slideText = matches.map((m) => m.replace(/<a:t>|<\/a:t>/g, '')).join(' ');
          extractedText += `Slide:\n${slideText}\n\n`;
        }
      }
    } else if (file.originalname.endsWith('.pdf')) {
      pdfBase64 = file.buffer.toString('base64');
    } else {
      throw new Error('Unsupported file type');
    }

    sendEvent(storyId, 'status', { message: 'Extracting grounding context...' });
    const grounding = await extractGrounding(extractedText, pdfBase64, options);

    let outline: StoryOutline | null = null;
    let outlineEvaluation: OutlineEvaluation = {
      overallScore: 0,
      sourceAlignmentScore: 0,
      ageFitScore: 0,
      toneFitScore: 0,
      safetyScore: 0,
      passed: false,
      feedback: 'No evaluation',
    };
    let evaluatorFeedback = '';

    for (let attempt = 0; attempt < 3; attempt++) {
      sendEvent(storyId, 'status', { message: `Planning story (pass ${attempt + 1}/3)...` });
      outline = await generateOutline(extractedText, pdfBase64, grounding, options, evaluatorFeedback);
      const deterministic = validateOutlineDeterministic(outline, options);
      if (!deterministic.ok) {
        outlineEvaluation = {
          overallScore: 0,
          sourceAlignmentScore: 0,
          ageFitScore: 0,
          toneFitScore: 0,
          safetyScore: 0,
          passed: false,
          feedback: deterministic.feedback,
        };
        sendEvent(storyId, 'outline_evaluation', { ...outlineEvaluation, attempt: attempt + 1 });
        evaluatorFeedback = deterministic.feedback;
        continue;
      }

      outlineEvaluation = await evaluateOutline(outline, grounding, options);
      sendEvent(storyId, 'outline_evaluation', { ...outlineEvaluation, attempt: attempt + 1 });

      if (outlineEvaluation.passed) {
        break;
      }

      evaluatorFeedback =
        outlineEvaluation.feedback ||
        'Increase source alignment and preserve domain anchor terms more explicitly.';
    }

    if (!outline) {
      throw new Error('Failed to generate story outline');
    }

    await updateStoryGenerationMetadata(storyId, options, grounding, outlineEvaluation);

    if (!outline?.pages?.length) {
      throw new Error('Failed to generate story outline');
    }

    await updateStoryTitle(storyId, outline.title || 'Untitled Story');
    sendEvent(storyId, 'story_title', { title: outline.title || 'Untitled Story' });
    sendEvent(storyId, 'story_plan', { totalPages: outline.pages.length });

    const totalPages = outline.pages.length;

    for (const [index, page] of outline.pages.entries()) {
      const pageNumber = index + 1;
      sendEvent(storyId, 'status', { message: `Writing page ${pageNumber}...` });

      let narration = '';
      let imageBase64 = '';
      const pageAnchorTerms = page.anchorTerms?.length ? page.anchorTerms : grounding.anchorTerms.slice(0, 3);
      const anchoredImagePrompt = `${page.imagePrompt}\n\nAnchor context: ${pageAnchorTerms.join(', ') || 'N/A'}`;

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const mixed = await generateNarrationAndImageInterleaved(
            page.summary,
            anchoredImagePrompt,
            outline.title || 'Untitled Story',
            options,
            pageAnchorTerms
          );
          narration = mixed.narration;
          imageBase64 = mixed.imageBase64;
          if (narration || imageBase64) break;
        } catch (error) {
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
          }
        }
      }

      if (!narration) {
        narration = await generateNarration(
          page.summary,
          outline.title || 'Untitled Story',
          options,
          pageAnchorTerms
        );
      }
      const chunks = splitIntoChunks(narration);

      for (const chunk of chunks) {
        sendEvent(storyId, 'page_text_delta', { pageNumber, delta: chunk });
      }

      sendEvent(storyId, 'status', { message: `Illustrating page ${pageNumber}...` });
      if (!imageBase64) {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            imageBase64 = await generateImageBase64(anchoredImagePrompt);
            if (imageBase64) break;
          } catch (error) {
            if (attempt < 2) {
              await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
            }
          }
        }
      }

      let imageUrl = '';
      if (imageBase64) {
        const imageBuffer = Buffer.from(imageBase64, 'base64');
        imageUrl = await saveMedia(
          imageBuffer,
          `stories/${storyId}/page-${pageNumber}.png`,
          'image/png'
        );
        sendEvent(storyId, 'page_image_ready', { pageNumber, imageUrl });
      }

      sendEvent(storyId, 'status', { message: `Recording narration for page ${pageNumber}...` });
      let audioBase64 = '';
      let audioMimeType = '';
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const audio = await generateAudioBase64(narration);
          audioBase64 = audio.data;
          audioMimeType = audio.mimeType;
          if (audioBase64) break;
        } catch (error) {
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
          }
        }
      }

      let audioUrl = '';
      if (audioBase64) {
        let audioBuffer = Buffer.from(audioBase64, 'base64');

        const normalizedMimeType = (audioMimeType || '').toLowerCase().trim();
        const shouldTreatAsWav = !normalizedMimeType || normalizedMimeType.includes('wav');
        const isPcm16le =
          normalizedMimeType.startsWith('audio/l16') ||
          normalizedMimeType.includes('codec=pcm') ||
          normalizedMimeType.includes('audio/pcm');

        const hadWavHeader = looksLikeWav(audioBuffer);
        let wrappedToWav = false;
        if ((shouldTreatAsWav || isPcm16le) && !hadWavHeader) {
          const rateMatch = normalizedMimeType.match(/rate=(\d+)/);
          const sampleRateHz = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
          audioBuffer = wrapPcm16leToWav(audioBuffer, sampleRateHz, 1);
          audioMimeType = 'audio/wav';
          wrappedToWav = true;
        }

        console.log('TTS audio decoded', {
          originalMimeType: normalizedMimeType || null,
          storedMimeType: audioMimeType,
          base64Length: audioBase64.length,
          byteLength: audioBuffer.length,
          hadWavHeader,
          wrappedToWav,
        });

        const ext = fileExtensionForMimeType(audioMimeType) === 'bin' ? 'wav' : fileExtensionForMimeType(audioMimeType);
        const contentType = audioMimeType || 'audio/wav';
        audioUrl = await saveMedia(
          audioBuffer,
          `stories/${storyId}/page-${pageNumber}.${ext}`,
          contentType
        );
        sendEvent(storyId, 'page_audio_ready', { pageNumber, audioUrl });
      }

      const pageId = uuidv4();
      await insertPage({
        id: pageId,
        story_id: storyId,
        page_number: pageNumber,
        narration,
        image_url: imageUrl || null,
        audio_url: audioUrl || null,
      });

      sendEvent(storyId, 'page_committed', { pageNumber, totalPages });
    }

    sendEvent(storyId, 'done', { storyId });
  } catch (error: any) {
    console.error(error);
    sendEvent(storyId, 'error', { message: error?.message || 'Generation failed' });
  }
}

app.get('/api/stories/:id/events', (req, res) => {
  const { id } = req.params;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  const clients = sseClients.get(id) || new Set<express.Response>();
  clients.add(res);
  sseClients.set(id, clients);

  req.on('close', () => {
    clearInterval(keepAlive);
    const existing = sseClients.get(id);
    if (!existing) return;
    existing.delete(res);
    if (existing.size === 0) {
      sseClients.delete(id);
    }
  });
});

app.get('/api/stories', async (_req, res) => {
  try {
    const stories = await listStories();
    res.json({ stories });
  } catch (error: any) {
    console.error(error);
    res.status(500).json({ error: 'Failed to list stories' });
  }
});

app.post('/api/stories:generate', upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Missing file upload' });
    return;
  }

  const options = parseGenerationOptions(req.body || {});

  const storyId = uuidv4();
  await createStory(storyId, 'Untitled Story');
  res.json({ id: storyId });

  void generateStoryFromFile(storyId, req.file, options);
});

app.post('/api/stories/:id/pages', async (req, res) => {
  const { id } = req.params;
  const { page_number, narration, image_url, audio_url } = req.body;

  const pageId = uuidv4();
  await insertPage({
    id: pageId,
    story_id: id,
    page_number,
    narration,
    image_url: image_url || null,
    audio_url: audio_url || null,
  });

  res.json({ success: true, pageId });
});

app.get('/api/stories/:id', async (req, res) => {
  const { id } = req.params;
  const story = await getStoryById(id);
  if (!story) {
    res.status(404).json({ error: 'Story not found' });
    return;
  }
  const pages = await getPagesForStory(id);
  res.json({ story, pages });
});

async function startServer() {
  await ensureTables();

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (process.env.SERVE_UI === 'true') {
    app.use(express.static('dist'));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.sendFile(path.join(process.cwd(), 'dist', 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
