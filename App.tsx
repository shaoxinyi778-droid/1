import React, { useState, useMemo, useRef } from 'react';
import Sidebar from './components/Sidebar';
import VideoGrid from './components/VideoGrid';
import VideoPlayerModal from './components/VideoPlayerModal';
import { VideoAsset, AnalysisStatus, FilterType, Orientation, ContentType } from './types';
import { generateId, determineOrientation, captureVideoFrame } from './services/videoUtils';
import { analyzeVideoFrame } from './services/objectDetectionService';

function App() {
  const [videos, setVideos] = useState<VideoAsset[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [playingVideo, setPlayingVideo] = useState<VideoAsset | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  // -- Analysis Logic --
  
  const runAnalysis = async (assetsToAnalyze: VideoAsset[]) => {
      // Mark as processing
      setVideos(prev => prev.map(v => 
          assetsToAnalyze.some(a => a.id === v.id) ? { ...v, status: AnalysisStatus.PROCESSING } : v
      ));

      const promises = assetsToAnalyze.map(async (video) => {
          try {
              let base64Image = video.thumbnailUrl;
              
              if (!base64Image) {
                   const frame = await captureVideoFrame(video.url);
                   base64Image = frame.dataUrl;
              }

              const analysis = await analyzeVideoFrame(base64Image);

              return {
                  id: video.id,
                  status: AnalysisStatus.COMPLETED,
                  contentType: analysis.hasHuman ? ContentType.HUMAN : ContentType.NO_HUMAN,
                  description: analysis.description,
                  tags: [
                      analysis.hasHuman ? 'Human' : 'No Human',
                      video.orientation,
                      ...analysis.description.split(', ')
                  ]
              };

          } catch (error) {
              console.error(`Analysis failed for ${video.name}`, error);
              return {
                  id: video.id,
                  status: AnalysisStatus.FAILED
              };
          }
      });

      const results = await Promise.all(promises);

      setVideos(prev => prev.map(v => {
          const result = results.find(r => r.id === v.id);
          if (result) {
              return { ...v, ...result } as VideoAsset;
          }
          return v;
      }));
  };

  // -- Actions --

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      setIsUploading(true);
      const newFiles: File[] = Array.from(event.target.files);
      const newAssets: VideoAsset[] = [];

      for (const file of newFiles) {
        const url = URL.createObjectURL(file);
        
        try {
           const { dataUrl, width, height, duration } = await captureVideoFrame(url);
           
           newAssets.push({
            id: generateId(),
            file,
            url,
            thumbnailUrl: dataUrl,
            name: file.name,
            size: file.size,
            duration,
            width,
            height,
            status: AnalysisStatus.IDLE,
            tags: [],
            orientation: determineOrientation(width, height),
            contentType: ContentType.UNKNOWN,
            createdAt: Date.now()
          });

        } catch (e) {
            console.error("Failed to load video metadata", e);
             newAssets.push({
                id: generateId(),
                file,
                url,
                name: file.name,
                size: file.size,
                duration: 0,
                width: 0,
                height: 0,
                status: AnalysisStatus.FAILED,
                tags: [],
                orientation: Orientation.UNKNOWN,
                contentType: ContentType.UNKNOWN,
                createdAt: Date.now()
             });
        }
      }

      setVideos(prev => [...prev, ...newAssets]);
      setIsUploading(false);
      
      // Reset input
      if (fileInputRef.current) fileInputRef.current.value = '';

      // Automatically trigger analysis for the new valid assets
      const validAssets = newAssets.filter(a => a.status === AnalysisStatus.IDLE);
      if (validAssets.length > 0) {
          runAnalysis(validAssets);
      }
    }
  };

  const handleToggleSelect = (id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const handleDelete = (id: string) => {
    setVideos(prev => prev.filter(v => v.id !== id));
    if (selectedIds.has(id)) {
        const newSet = new Set(selectedIds);
        newSet.delete(id);
        setSelectedIds(newSet);
    }
  };

  const handleBatchDownload = () => {
    if (selectedIds.size === 0) return;
    
    // Check if browser supports recursive download or warn user
    const confirmDownload = window.confirm(`即将开始下载 ${selectedIds.size} 个视频。\n浏览器可能会询问是否允许下载多个文件，请点击“允许”。`);
    if (!confirmDownload) return;

    const videosToDownload = videos.filter(v => selectedIds.has(v.id));
    
    videosToDownload.forEach((video, index) => {
        setTimeout(() => {
            const a = document.createElement('a');
            a.href = video.url;
            a.download = video.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        }, index * 300); // 300ms delay to prevent browser throttling
    });
  };

  // -- Filtering Logic --

  const filteredVideos = useMemo(() => {
    switch (activeFilter) {
      case 'human_portrait':
        return videos.filter(v => v.contentType === ContentType.HUMAN && v.orientation === Orientation.PORTRAIT);
      case 'human_landscape':
        return videos.filter(v => v.contentType === ContentType.HUMAN && v.orientation === Orientation.LANDSCAPE);
      case 'scenery_portrait':
        return videos.filter(v => v.contentType === ContentType.NO_HUMAN && v.orientation === Orientation.PORTRAIT);
      case 'scenery_landscape':
        return videos.filter(v => v.contentType === ContentType.NO_HUMAN && v.orientation === Orientation.LANDSCAPE);
      case 'other':
        return videos.filter(v => 
            v.status === AnalysisStatus.FAILED || 
            v.contentType === ContentType.UNKNOWN ||
            v.orientation === Orientation.UNKNOWN
        );
      case 'all':
      default:
        return videos;
    }
  }, [videos, activeFilter]);

  // -- Select All Logic --
  const isAllSelected = filteredVideos.length > 0 && filteredVideos.every(v => selectedIds.has(v.id));

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
        // Deselect all filtered videos
        const newSet = new Set(selectedIds);
        filteredVideos.forEach(v => newSet.delete(v.id));
        setSelectedIds(newSet);
    } else {
        // Select all filtered videos
        const newSet = new Set(selectedIds);
        filteredVideos.forEach(v => newSet.add(v.id));
        setSelectedIds(newSet);
    }
  };

  const counts = useMemo(() => {
    return {
      all: videos.length,
      human_portrait: videos.filter(v => v.contentType === ContentType.HUMAN && v.orientation === Orientation.PORTRAIT).length,
      human_landscape: videos.filter(v => v.contentType === ContentType.HUMAN && v.orientation === Orientation.LANDSCAPE).length,
      scenery_portrait: videos.filter(v => v.contentType === ContentType.NO_HUMAN && v.orientation === Orientation.PORTRAIT).length,
      scenery_landscape: videos.filter(v => v.contentType === ContentType.NO_HUMAN && v.orientation === Orientation.LANDSCAPE).length,
      other: videos.filter(v => v.status === AnalysisStatus.FAILED || v.contentType === ContentType.UNKNOWN || v.orientation === Orientation.UNKNOWN).length,
    };
  }, [videos]);

  const processingCount = videos.filter(v => v.status === AnalysisStatus.PROCESSING).length;

  const headerTitles: Record<FilterType, string> = {
      'all': '全部视频',
      'human_portrait': '有人像 (9:16)',
      'human_landscape': '有人像 (16:9)',
      'scenery_portrait': '无人像 (9:16)',
      'scenery_landscape': '无人像 (16:9)',
      'other': '其他'
  };

  return (
    <div className="flex h-screen bg-slate-900 text-white font-sans">
      <Sidebar 
        activeFilter={activeFilter} 
        onFilterChange={setActiveFilter}
        counts={counts}
      />

      <main className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-slate-850 border-b border-slate-700 flex items-center justify-between px-6 shrink-0 z-10">
          <div className="flex items-center gap-4">
            {/* Select All Checkbox with Label */}
            <div 
                className={`flex items-center gap-2 px-2 py-1.5 rounded transition-colors ${filteredVideos.length > 0 ? 'hover:bg-slate-800 cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}
                onClick={filteredVideos.length > 0 ? handleToggleSelectAll : undefined}
            >
                 <input 
                    type="checkbox"
                    checked={isAllSelected}
                    readOnly
                    className="w-4 h-4 rounded border-slate-600 bg-slate-700 text-blue-600 focus:ring-offset-slate-800 pointer-events-none"
                 />
                 <span className="text-sm text-slate-400 select-none">全选</span>
            </div>

            <div className="h-6 w-px bg-slate-700 mx-2"></div>

            <h2 className="text-lg font-medium text-white">{headerTitles[activeFilter]}</h2>
            <span className="text-slate-500 text-sm">{filteredVideos.length} 项</span>
          </div>

          <div className="flex items-center gap-3">
             {/* Analysis Status Indicator */}
             {processingCount > 0 && (
                <div className="flex items-center gap-2 px-4 py-2 bg-slate-800 border border-slate-700 text-slate-300 text-sm rounded-lg">
                    <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                    正在自动解析 ({processingCount})...
                </div>
             )}

            {/* Batch Download Button */}
            {selectedIds.size > 0 && (
                <button 
                    onClick={handleBatchDownload}
                    className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-sm font-medium rounded-lg transition-all shadow-lg shadow-blue-900/20"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                    批量下载 ({selectedIds.size})
                </button>
            )}

            {/* Upload Button */}
            <label className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 border border-slate-600 text-white text-sm font-medium rounded-lg cursor-pointer transition-colors">
                {isUploading ? (
                     <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>
                )}
                <span>上传视频</span>
                <input 
                    type="file" 
                    multiple 
                    accept="video/*" 
                    className="hidden" 
                    ref={fileInputRef}
                    onChange={handleFileUpload}
                />
            </label>
          </div>
        </header>

        {/* Content Area */}
        <div className="flex-1 overflow-hidden bg-slate-900 relative">
             <VideoGrid 
                videos={filteredVideos} 
                selectedIds={selectedIds}
                onToggleSelect={handleToggleSelect}
                onPlay={setPlayingVideo}
                onDelete={handleDelete}
             />
        </div>
      </main>

      <VideoPlayerModal 
        video={playingVideo} 
        onClose={() => setPlayingVideo(null)} 
      />
    </div>
  );
}

export default App;