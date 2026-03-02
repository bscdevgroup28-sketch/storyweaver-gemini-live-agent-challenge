import { useEffect, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { useNavigate } from 'react-router';
import { Upload, FileText, Presentation } from 'lucide-react';

type GenerationOptions = {
  ageBand: '4-6' | '7-9' | '10-12';
  tone: 'warm' | 'neutral' | 'serious' | 'spooky-lite';
  moralEmphasis: 'none' | 'light' | 'strong';
  domainFidelity: 'balanced' | 'strict' | 'loose';
  creativity: 'low' | 'medium' | 'high';
};

const EXAMPLE_STORIES = [
  {
    title: 'Academic article → Children\'s interactive story (Health)',
    description:
      'An example of turning academic writing into a kid-friendly, illustrated story with narration.',
    pdfUrl:
      'https://storage.googleapis.com/storyweaver-frontend-gen-lang-client-0883328200/examples/IDOSR-JCIAH-6167-74-2020.pdf',
    storyUrl:
      'https://storyweaver-backend-scasthrw3a-ue.a.run.app/story/827370d2-5cad-4fbd-9ec7-ffe92f154c5d',
  },
  {
    title: 'Evolution → Children\'s interactive story (Science)',
    description: 'A complex science topic transformed into an engaging story experience for kids.',
    pdfUrl:
      'https://storage.googleapis.com/storyweaver-frontend-gen-lang-client-0883328200/examples/evolution-the-process-of-lifes-transformation.pdf',
    storyUrl:
      'https://storyweaver-backend-scasthrw3a-ue.a.run.app/story/4a05f8ac-3ed9-4d67-b055-4b206f25b0fb',
  },
  {
    title: 'Software development processes → Children\'s interactive story (Technology)',
    description: 'A technical topic re-told as a playful story with images and read-aloud audio.',
    pdfUrl:
      'https://storage.googleapis.com/storyweaver-frontend-gen-lang-client-0883328200/examples/software_dev_processes.pdf',
    storyUrl:
      'https://storyweaver-backend-scasthrw3a-ue.a.run.app/story/6e24ffba-8acd-4036-a771-311eb1c22b0a',
  },
  {
    title: 'Poshtrng → Children\'s interactive story',
    description: 'A newly added demo transformation from your uploaded POSHTRNG document.',
    pdfUrl: '/examples/poshtrng.pdf',
    storyUrl:
      'https://storyweaver-backend-scasthrw3a-ue.a.run.app/story/1b4cd0a9-177b-48bd-a429-2c8502dc0ea6',
  },
] as const;

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [generationOptions, setGenerationOptions] = useState<GenerationOptions>({
    ageBand: '7-9',
    tone: 'warm',
    moralEmphasis: 'light',
    domainFidelity: 'balanced',
    creativity: 'medium',
  });
  const navigate = useNavigate();

  const apiBase = (import.meta as any).env?.VITE_API_BASE || '';
  const fallbackStoryOrigin = (() => {
    try {
      return new URL(EXAMPLE_STORIES[0].storyUrl).origin;
    } catch {
      return '';
    }
  })();

  const [libraryStories, setLibraryStories] = useState<
    Array<{ id: string; title: string | null; created_at?: string }> | null
  >(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryStoryBase, setLibraryStoryBase] = useState<string>('');

  const joinApiPath = (base: string, route: string) => {
    if (!base) return route;
    return `${base.replace(/\/$/, '')}${route}`;
  };

  const normalizeStoriesPayload = (data: any) => {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.stories)) return data.stories;
    return null;
  };

  const fetchLibraryStories = async (signal: AbortSignal) => {
    const candidateBases = [
      apiBase,
      '',
      typeof window !== 'undefined' ? window.location.origin : '',
      fallbackStoryOrigin,
    ].filter((value, index, arr) => Boolean(value) && arr.indexOf(value) === index);

    for (const base of candidateBases) {
      const targetUrl = joinApiPath(base, '/api/stories');
      const res = await fetch(targetUrl, { signal });
      if (!res.ok) continue;

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('application/json')) continue;

      const data = await res.json();
      const stories = normalizeStoriesPayload(data);
      if (!stories) continue;

      const storyBase = base || (typeof window !== 'undefined' ? window.location.origin : '');
      return { stories, storyBase };
    }

    throw new Error('Failed to load library');
  };

  const storyHref = (storyId: string) => {
    if (!libraryStoryBase) return `/story/${storyId}`;
    return `${libraryStoryBase.replace(/\/$/, '')}/story/${storyId}`;
  };

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      try {
        setLibraryError(null);
        const { stories, storyBase } = await fetchLibraryStories(controller.signal);
        setLibraryStories(stories);
        setLibraryStoryBase(storyBase);
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setLibraryError('Could not load the library.');
        setLibraryStories([]);
      }
    };

    void load();
    return () => controller.abort();
  }, [apiBase]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  const handleStart = () => {
    if (!file) return;
    navigate('/generate', { state: { file, generationOptions } });
  };

  return (
    <div className="min-h-screen bg-stone-100 flex flex-col items-center justify-center p-6">
      <div className="max-w-2xl w-full bg-white rounded-3xl shadow-xl p-10 text-center">
        <h1 className="text-4xl font-bold text-stone-800 mb-4 font-serif">StoryWeaver</h1>
        <p className="text-stone-500 mb-8 text-lg">Transform any PowerPoint or PDF into a magical, interactive children's book.</p>
        
        <div 
          className={`border-4 border-dashed rounded-2xl p-12 transition-colors ${isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-stone-200 hover:border-stone-300'}`}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <input type="file" id="file-upload" className="hidden" accept=".pptx,.pdf" onChange={handleFileChange} />
          <label htmlFor="file-upload" className="cursor-pointer flex flex-col items-center">
            {file ? (
              <>
                {file.name.endsWith('.pdf') ? <FileText className="w-16 h-16 text-indigo-500 mb-4" /> : <Presentation className="w-16 h-16 text-orange-500 mb-4" />}
                <span className="text-xl font-medium text-stone-700">{file.name}</span>
                <span className="text-sm text-stone-400 mt-2">Click to change file</span>
              </>
            ) : (
              <>
                <Upload className="w-16 h-16 text-stone-300 mb-4" />
                <span className="text-xl font-medium text-stone-600">Drop your presentation here</span>
                <span className="text-sm text-stone-400 mt-2">Supports .PPTX and .PDF</span>
              </>
            )}
          </label>
        </div>

        <button 
          onClick={handleStart}
          disabled={!file}
          className="mt-8 w-full py-4 bg-indigo-600 text-white rounded-xl font-semibold text-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
        >
          Create Magic
        </button>

        <div className="mt-6 rounded-2xl border border-stone-200 p-4 text-left">
          <p className="text-xs font-semibold text-stone-500 uppercase tracking-widest mb-3">Story Controls</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="text-sm text-stone-600">
              Target age
              <select
                value={generationOptions.ageBand}
                onChange={(e) => setGenerationOptions((prev) => ({ ...prev, ageBand: e.target.value as GenerationOptions['ageBand'] }))}
                className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-stone-700"
              >
                <option value="4-6">4-6</option>
                <option value="7-9">7-9</option>
                <option value="10-12">10-12</option>
              </select>
            </label>

            <label className="text-sm text-stone-600">
              Tone
              <select
                value={generationOptions.tone}
                onChange={(e) => setGenerationOptions((prev) => ({ ...prev, tone: e.target.value as GenerationOptions['tone'] }))}
                className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-stone-700"
              >
                <option value="warm">Warm</option>
                <option value="neutral">Neutral</option>
                <option value="serious">Serious</option>
                <option value="spooky-lite">Spooky-lite</option>
              </select>
            </label>

            <label className="text-sm text-stone-600">
              Moral emphasis
              <select
                value={generationOptions.moralEmphasis}
                onChange={(e) => setGenerationOptions((prev) => ({ ...prev, moralEmphasis: e.target.value as GenerationOptions['moralEmphasis'] }))}
                className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-stone-700"
              >
                <option value="none">None</option>
                <option value="light">Light</option>
                <option value="strong">Strong</option>
              </select>
            </label>

            <label className="text-sm text-stone-600">
              Domain fidelity
              <select
                value={generationOptions.domainFidelity}
                onChange={(e) => setGenerationOptions((prev) => ({ ...prev, domainFidelity: e.target.value as GenerationOptions['domainFidelity'] }))}
                className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-stone-700"
              >
                <option value="balanced">Balanced</option>
                <option value="strict">Strict</option>
                <option value="loose">Loose</option>
              </select>
            </label>

            <label className="text-sm text-stone-600 md:col-span-2">
              Creativity
              <select
                value={generationOptions.creativity}
                onChange={(e) => setGenerationOptions((prev) => ({ ...prev, creativity: e.target.value as GenerationOptions['creativity'] }))}
                className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-stone-700"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      <div className="max-w-5xl w-full mt-10">
        <div className="text-center mb-6">
          <h2 className="text-2xl font-serif font-bold text-stone-800">Try our example transformations</h2>
          <p className="text-stone-500 mt-2">
            These are pre-generated interactive story experiences created from academic PDFs.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {EXAMPLE_STORIES.map((ex) => (
            <div key={ex.storyUrl} className="bg-white rounded-3xl shadow-xl p-6">
              <h3 className="text-lg font-semibold text-stone-800">{ex.title}</h3>
              <p className="text-sm text-stone-500 mt-2">{ex.description}</p>

              <div className="mt-5 flex flex-col gap-3">
                <a
                  href={ex.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 px-4 bg-white border border-stone-200 rounded-xl font-semibold text-stone-700 hover:border-stone-300 transition-colors"
                >
                  Read the Article (PDF)
                </a>
                <a
                  href={ex.storyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 px-4 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 transition-colors"
                >
                  View the Interactive Story
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="max-w-5xl w-full mt-10">
        <div className="text-center mb-6">
          <h2 className="text-2xl font-serif font-bold text-stone-800">Library</h2>
          <p className="text-stone-500 mt-2">Browse all generated storybooks.</p>
        </div>

        <div className="bg-white rounded-3xl shadow-xl p-6">
          {libraryError && (
            <p className="text-sm text-stone-500">{libraryError}</p>
          )}

          {!libraryError && libraryStories === null && (
            <p className="text-sm text-stone-500">Loading…</p>
          )}

          {!libraryError && libraryStories && libraryStories.length === 0 && (
            <p className="text-sm text-stone-500">No stories yet. Generate one above!</p>
          )}

          {!libraryError && libraryStories && libraryStories.length > 0 && (
            <div className="space-y-2">
              {libraryStories.map((story) => (
                <a
                  key={story.id}
                  href={storyHref(story.id)}
                  className="block w-full rounded-xl border border-stone-200 px-4 py-3 text-stone-700 hover:border-stone-300 transition-colors"
                >
                  {story.title?.trim() ? story.title : 'Untitled Story'}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
