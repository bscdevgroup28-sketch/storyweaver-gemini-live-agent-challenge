import { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Sparkles } from 'lucide-react';

type LivePage = {
  narration: string;
  imageUrl?: string;
  audioUrl?: string;
};

type GenerationOptions = {
  ageBand: '4-6' | '7-9' | '10-12';
  tone: 'warm' | 'neutral' | 'serious' | 'spooky-lite';
  moralEmphasis: 'none' | 'light' | 'strong';
  domainFidelity: 'balanced' | 'strict' | 'loose';
  creativity: 'low' | 'medium' | 'high';
};

const DEFAULT_GENERATION_OPTIONS: GenerationOptions = {
  ageBand: '7-9',
  tone: 'warm',
  moralEmphasis: 'light',
  domainFidelity: 'balanced',
  creativity: 'medium',
};

export default function Generate() {
  const location = useLocation();
  const navigate = useNavigate();
  const file = location.state?.file as File;
  const generationOptions =
    (location.state?.generationOptions as GenerationOptions | undefined) ||
    DEFAULT_GENERATION_OPTIONS;

  const apiBase = (import.meta as any).env?.VITE_API_BASE || '';
  const apiUrl = (path: string) => `${apiBase.replace(/\/$/, '')}${path}`;
  
  const [status, setStatus] = useState('Reading presentation...');
  const [progress, setProgress] = useState(0);
  const [storyTitle, setStoryTitle] = useState('');
  const [totalPages, setTotalPages] = useState(0);
  const [pages, setPages] = useState<Record<number, LivePage>>({});
  const [storyId, setStoryId] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  const [outlineScore, setOutlineScore] = useState<number | null>(null);
  const hasStarted = useRef(false);
  const eventsRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!file) {
      navigate('/');
      return;
    }
    
    if (hasStarted.current) return;
    hasStarted.current = true;

    const processFile = async () => {
      try {
        setStatus('Uploading your file...');
        setProgress(5);

        const formData = new FormData();
        formData.append('file', file);
        formData.append('ageBand', generationOptions.ageBand);
        formData.append('tone', generationOptions.tone);
        formData.append('moralEmphasis', generationOptions.moralEmphasis);
        formData.append('domainFidelity', generationOptions.domainFidelity);
        formData.append('creativity', generationOptions.creativity);

        const createRes = await fetch(apiUrl('/api/stories:generate'), {
          method: 'POST',
          body: formData,
        });

        if (!createRes.ok) {
          throw new Error('Failed to start generation');
        }

        const { id } = await createRes.json();
        setStoryId(id);
        setStatus('Planning story...');
        setProgress(10);

        const events = new EventSource(apiUrl(`/api/stories/${id}/events`));
        eventsRef.current = events;

        events.addEventListener('status', (event) => {
          const data = JSON.parse((event as MessageEvent).data);
          setStatus(data.message);
        });

        events.addEventListener('story_title', (event) => {
          const data = JSON.parse((event as MessageEvent).data);
          setStoryTitle(data.title || '');
        });

        events.addEventListener('story_plan', (event) => {
          const data = JSON.parse((event as MessageEvent).data);
          setTotalPages(data.totalPages || 0);
        });

        events.addEventListener('outline_evaluation', (event) => {
          const data = JSON.parse((event as MessageEvent).data);
          if (typeof data?.overallScore === 'number') {
            setOutlineScore(data.overallScore);
          }
        });

        events.addEventListener('page_text_delta', (event) => {
          const data = JSON.parse((event as MessageEvent).data);
          setPages((prev) => {
            const current = prev[data.pageNumber] || { narration: '' };
            const nextDelta = String(data.delta || '');
            const narration = current.narration
              ? `${current.narration}${current.narration.endsWith(' ') || nextDelta.startsWith(' ') ? '' : ' '}${nextDelta}`
              : nextDelta;
            return {
              ...prev,
              [data.pageNumber]: { ...current, narration },
            };
          });
        });

        events.addEventListener('page_image_ready', (event) => {
          const data = JSON.parse((event as MessageEvent).data);
          setPages((prev) => ({
            ...prev,
            [data.pageNumber]: {
              ...(prev[data.pageNumber] || { narration: '' }),
              imageUrl: data.imageUrl,
            },
          }));
        });

        events.addEventListener('page_audio_ready', (event) => {
          const data = JSON.parse((event as MessageEvent).data);
          setPages((prev) => ({
            ...prev,
            [data.pageNumber]: {
              ...(prev[data.pageNumber] || { narration: '' }),
              audioUrl: data.audioUrl,
            },
          }));
        });

        events.addEventListener('page_committed', (event) => {
          const data = JSON.parse((event as MessageEvent).data);
          const total = data.totalPages || 1;
          const progressValue = Math.min(95, 10 + (data.pageNumber / total) * 85);
          setProgress(progressValue);
        });

        events.addEventListener('done', () => {
          setStatus('Done!');
          setProgress(100);
          setIsDone(true);
          events.close();
          eventsRef.current = null;
        });

        events.addEventListener('error', (event) => {
          const messageEvent = event as MessageEvent;
          let errorMessage = 'An error occurred. Please try again.';
          if (messageEvent?.data) {
            try {
              const data = JSON.parse(messageEvent.data);
              errorMessage = data.message || errorMessage;
            } catch {
              errorMessage = messageEvent.data;
            }
          }
          setStatus(errorMessage);
          events.close();
          eventsRef.current = null;
        });
      } catch (error) {
        console.error(error);
        setStatus('An error occurred. Please try again.');
      }
    };

    processFile();
    return () => {
      if (eventsRef.current) {
        eventsRef.current.close();
        eventsRef.current = null;
      }
    };
  }, [file, generationOptions, navigate]);

  const pageNumbers = Object.keys(pages)
    .map((key) => Number(key))
    .sort((a, b) => a - b);

  return (
    <div className="min-h-screen bg-stone-100 flex flex-col items-center justify-center p-6">
      <div className="max-w-3xl w-full bg-white rounded-3xl shadow-xl p-10 text-center">
        <div className="relative w-24 h-24 mx-auto mb-8">
          <div className="absolute inset-0 border-4 border-stone-100 rounded-full"></div>
          <div className="absolute inset-0 flex items-center justify-center">
            <Sparkles className="w-8 h-8 text-indigo-500 animate-pulse" />
          </div>
        </div>
        
        <h2 className="text-2xl font-bold text-stone-800 mb-2">{status}</h2>
        {storyTitle && (
          <p className="text-stone-600 text-sm mb-4">{storyTitle}</p>
        )}
        <p className="text-stone-500 text-xs mb-2">
          Profile: Age {generationOptions.ageBand} • Tone {generationOptions.tone} • Moral {generationOptions.moralEmphasis} • Fidelity {generationOptions.domainFidelity} • Creativity {generationOptions.creativity}
        </p>
        {outlineScore !== null && (
          <p className="text-stone-500 text-xs mb-3">Grounding score: {outlineScore}/100</p>
        )}
        <div className="w-full bg-stone-100 rounded-full h-2 mb-4 overflow-hidden">
          <div 
            className="bg-indigo-500 h-2 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${progress}%` }}
          ></div>
        </div>
        <p className="text-stone-500 text-sm">This might take a minute or two. We are generating unique illustrations and voiceovers for your story.</p>

        {pageNumbers.length > 0 && (
          <div className="mt-8 text-left">
            <h3 className="text-sm font-semibold text-stone-500 uppercase tracking-widest mb-4">Live Preview</h3>
            <div className="space-y-6">
              {pageNumbers.map((pageNumber) => {
                const page = pages[pageNumber];
                return (
                  <div key={pageNumber} className="rounded-2xl border border-stone-200 p-4">
                    <div className="text-xs font-semibold text-stone-500 uppercase tracking-widest mb-2">Page {pageNumber}</div>
                    {page.imageUrl && (
                      <div className="w-full aspect-[4/3] bg-stone-100 rounded-xl mb-3 overflow-hidden flex items-center justify-center">
                        <img
                          src={page.imageUrl}
                          alt={`Page ${pageNumber}`}
                          loading="lazy"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    )}
                    <p className="text-stone-700 text-sm leading-relaxed whitespace-pre-wrap break-words">{page.narration || '...'}</p>
                    {page.audioUrl && (
                      <audio controls preload="none" src={page.audioUrl} className="mt-3 w-full" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {isDone && storyId && (
          <button
            onClick={() => navigate(`/story/${storyId}`)}
            className="mt-8 w-full bg-indigo-600 text-white py-3 rounded-full font-semibold hover:bg-indigo-700 transition-colors"
          >
            Open the book
          </button>
        )}
      </div>
    </div>
  );
}
