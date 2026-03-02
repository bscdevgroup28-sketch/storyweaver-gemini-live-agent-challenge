import { useEffect, useState, useRef } from 'react';
import { useParams } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Pause, ChevronLeft, ChevronRight, Share2 } from 'lucide-react';

export default function Story() {
  const { id } = useParams();
  const [story, setStory] = useState<any>(null);
  const [pages, setPages] = useState<any[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const apiBase = (import.meta as any).env?.VITE_API_BASE || '';
  const apiUrl = (path: string) => `${apiBase.replace(/\/$/, '')}${path}`;

  useEffect(() => {
    fetch(apiUrl(`/api/stories/${id}`))
      .then(res => res.json())
      .then(data => {
        setStory(data.story);
        setPages(data.pages);
        setIsLoading(false);
      })
      .catch(err => {
        console.error(err);
        setIsLoading(false);
      });
  }, [id]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  }, [currentPage]);

  const toggleAudio = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        const playPromise = audioRef.current.play();
        if (playPromise && typeof (playPromise as any).catch === 'function') {
          (playPromise as Promise<void>).catch((err) => {
            console.error('Audio playback failed:', err);
            setIsPlaying(false);
          });
        }
      }
      setIsPlaying(!isPlaying);
    }
  };

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    alert('Link copied to clipboard!');
  };

  if (isLoading) {
    return <div className="min-h-screen bg-stone-100 flex items-center justify-center">Loading story...</div>;
  }

  if (!story || pages.length === 0) {
    return <div className="min-h-screen bg-stone-100 flex items-center justify-center">Story not found.</div>;
  }

  const page = pages[currentPage];

  return (
    <div className="min-h-screen bg-stone-100 flex flex-col items-center justify-center p-4 md:p-8">
      
      <div className="w-full max-w-5xl flex justify-between items-center mb-6">
        <h1 className="text-2xl font-serif font-bold text-stone-800">{story.title}</h1>
        <button onClick={handleShare} className="flex items-center gap-2 px-4 py-2 bg-white rounded-full shadow-sm text-stone-600 hover:text-stone-900 transition-colors">
          <Share2 className="w-4 h-4" />
          <span className="text-sm font-medium">Share</span>
        </button>
      </div>

      <div className="w-full max-w-5xl bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col md:flex-row aspect-[4/3] md:aspect-[2/1] relative">
        
        <AnimatePresence mode="wait">
          <motion.div 
            key={currentPage}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.5 }}
            className="flex-1 min-h-0 flex flex-col md:flex-row w-full h-full"
          >
            {/* Left Page - Image */}
            <div className="w-full md:w-1/2 h-1/2 md:h-full bg-stone-200 relative">
              {page.image_url ? (
                <img
                  src={page.image_url}
                  alt="Illustration"
                  loading="lazy"
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-stone-400">No image</div>
              )}
            </div>

            {/* Right Page - Text */}
            <div className="w-full md:w-1/2 h-1/2 md:h-full p-5 sm:p-6 md:p-10 flex min-h-0 flex-col relative bg-stone-50">
              <div className="flex-1 min-h-0 overflow-y-auto">
                <p className="text-base sm:text-lg md:text-xl lg:text-2xl font-serif text-stone-800 leading-relaxed whitespace-pre-wrap break-words">
                  {page.narration}
                </p>
              </div>

              <div className="mt-6 flex items-center justify-between">
                <button
                  onClick={toggleAudio}
                  disabled={!page.audio_url}
                  className="w-12 h-12 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center hover:bg-indigo-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-1" />}
                </button>
                <span className="text-sm font-medium text-stone-400 uppercase tracking-widest">
                  Page {currentPage + 1} of {pages.length}
                </span>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Navigation Controls */}
        <button 
          onClick={() => setCurrentPage(p => Math.max(0, p - 1))}
          disabled={currentPage === 0}
          className="absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/80 backdrop-blur shadow-lg flex items-center justify-center text-stone-800 disabled:opacity-0 transition-all hover:bg-white"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        
        <button 
          onClick={() => setCurrentPage(p => Math.min(pages.length - 1, p + 1))}
          disabled={currentPage === pages.length - 1}
          className="absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/80 backdrop-blur shadow-lg flex items-center justify-center text-stone-800 disabled:opacity-0 transition-all hover:bg-white"
        >
          <ChevronRight className="w-6 h-6" />
        </button>

      </div>

      {page?.audio_url && (
        <audio 
          ref={audioRef} 
          src={page.audio_url} 
          onEnded={() => setIsPlaying(false)}
          className="hidden"
        />
      )}
    </div>
  );
}
