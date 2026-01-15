import { useCallback, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { UploadResponse } from '../shared/types/api';
import { History } from './History';

type View = 'home' | 'history';
type MediaType = 'image' | 'video' | 'audio';

export const App = () => {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [mediaType, setMediaType] = useState<MediaType | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [serverInfo, setServerInfo] = useState<UploadResponse | null>(null);
  
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const isMobile = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Android|iPhone|iPad|iPod|iOS/i.test(navigator.userAgent);
  }, []);

  const imageTypes = useMemo(
    () => ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const,
    []
  );

  const videoTypes = useMemo(
    () => ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'] as const,
    []
  );

  const audioTypes = useMemo(
    () => ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/mp4'] as const,
    []
  );


  const resetPreview = useCallback(() => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSelectedFile(null);
    setMediaType(null);
    setServerInfo(null);
  }, [previewUrl]);

  const getMediaType = useCallback(
    (mimeType: string): MediaType | null => {
      if (imageTypes.includes(mimeType as (typeof imageTypes)[number])) return 'image';
      if (videoTypes.includes(mimeType as (typeof videoTypes)[number])) return 'video';
      if (audioTypes.includes(mimeType as (typeof audioTypes)[number])) return 'audio';
      return null;
    },
    [imageTypes, videoTypes, audioTypes]
  );

  const validateFile = useCallback(
    (file: File, expectedType?: MediaType): string | null => {
      const detectedType = getMediaType(file.type);
      
      if (!detectedType) {
        return 'Unsupported file type. Please use images (PNG, JPEG, GIF, WEBP), videos (MP4, WebM, OGG), or audio (MP3, WAV, OGG).';
      }
      
      if (expectedType && detectedType !== expectedType) {
        return `Expected ${expectedType} file but got ${detectedType}.`;
      }

      const maxSize = detectedType === 'video' ? 50 * 1024 * 1024 : 
                      detectedType === 'audio' ? 20 * 1024 * 1024 : 
                      4 * 1024 * 1024;
      const sizeLabel = detectedType === 'video' ? '50MB' : 
                        detectedType === 'audio' ? '20MB' : '4MB';
      
      if (file.size > maxSize) {
        return `${detectedType.charAt(0).toUpperCase() + detectedType.slice(1)} must be under ${sizeLabel}.`;
      }
      return null;
    },
    [getMediaType]
  );

  // Upload a single file
  // duplicate definition below removed

  const onDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  }, []);

  const onDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  }, []);

  const uploadFile = useCallback(async (file: File) => {
    try {
      setUploading(true);
      setMessage(null);
      setServerInfo(null);
      const arrayBuffer = await file.arrayBuffer();
      const res = await fetch('/api/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': file.type,
          'X-File-Name': file.name,
        },
        body: arrayBuffer,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Upload failed with ${res.status}`);
      }
      const data: UploadResponse = await res.json();
      setServerInfo(data);
      setMessage('Upload successful');
      // History view will fetch on demand
    } catch (err) {
      console.error(err);
      setMessage('Upload failed. Please try another file.');
      setServerInfo(null);
    } finally {
      setUploading(false);
    }
  }, []);

  const handleFiles = useCallback(
    (files: FileList | null, expectedType?: MediaType) => {
      if (!files || files.length === 0) return;
      const file = files[0]!;
      const err = validateFile(file, expectedType);
      if (err) {
        setMessage(err);
        resetPreview();
        return;
      }
      setMessage(null);
      setSelectedFile(file);
      const detectedType = getMediaType(file.type);
      setMediaType(detectedType);
      setServerInfo(null);
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      void uploadFile(file);
    },
    [validateFile, resetPreview, uploadFile, getMediaType]
  );

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      handleFiles(e.dataTransfer.files);
    },
    [handleFiles]
  );

  const [view, setView] = useState<View>('home');

  return (
    <div className="flex relative flex-col justify-start items-center h-full gap-4 p-4 overflow-hidden">
      {view === 'home' ? (
        <section className="w-full max-w-screen-sm mx-auto mt-6 flex-1 flex flex-col min-h-0">
          <div
            className={
              `mt-4 rounded-lg border-2 border-dashed transition-colors flex-1 max-h-full min-h-48 ` +
              (dragActive ? 'border-[#d93900] bg-[#fff4f0]' : 'border-gray-300 bg-white')
            }
            onDrop={!isMobile ? onDrop : undefined}
            onDragOver={!isMobile ? onDragOver : undefined}
            onDragLeave={!isMobile ? onDragLeave : undefined}
          >
            <div className="flex flex-col items-center justify-center p-6 gap-3 h-full">
              {previewUrl && mediaType === 'image' && (
                <img
                  src={previewUrl}
                  alt={selectedFile?.name || 'preview'}
                  className="max-h-full w-full object-contain rounded"
                />
              )}
              {previewUrl && mediaType === 'video' && (
                <video
                  src={previewUrl}
                  controls
                  className="max-h-full w-full object-contain rounded"
                />
              )}
              {previewUrl && mediaType === 'audio' && (
                <div className="flex flex-col items-center gap-4 w-full">
                  <div className="text-6xl">🎵</div>
                  <p className="text-sm text-gray-600 truncate max-w-full">{selectedFile?.name}</p>
                  <audio src={previewUrl} controls className="w-full max-w-md" />
                </div>
              )}
              {!previewUrl && (
                <div className="flex flex-col items-center gap-2 text-center">
                  <div className="text-5xl">📁</div>
                  {isMobile ? (
                    <p className="text-sm text-gray-700">Tap a button below to select a file.</p>
                  ) : (
                    <p className="text-sm text-gray-700">
                      Drag & drop a file here, or choose below
                    </p>
                  )}
                </div>
              )}

              <div
                className={`flex flex-wrap gap-3 w-full justify-center ${previewUrl ? 'mt-auto' : ''}`}
              >
                <button
                  className="px-4 py-2 rounded bg-blue-100 text-blue-800 text-sm disabled:opacity-50 hover:bg-blue-200 transition-colors"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading && mediaType === 'image' ? 'Uploading…' : '🖼️ Choose Image'}
                </button>
                <button
                  className="px-4 py-2 rounded bg-purple-100 text-purple-800 text-sm disabled:opacity-50 hover:bg-purple-200 transition-colors"
                  onClick={() => videoInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading && mediaType === 'video' ? 'Uploading…' : '🎬 Choose Video'}
                </button>
                <button
                  className="px-4 py-2 rounded bg-green-100 text-green-800 text-sm disabled:opacity-50 hover:bg-green-200 transition-colors"
                  onClick={() => audioInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading && mediaType === 'audio' ? 'Uploading…' : '🎵 Choose Audio'}
                </button>
                {selectedFile && (
                  <button
                    className="px-4 py-2 rounded bg-gray-100 text-gray-800 text-sm disabled:opacity-50 hover:bg-gray-200 transition-colors"
                    onClick={resetPreview}
                    disabled={uploading}
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                ref={imageInputRef}
                type="file"
                accept={imageTypes.join(',')}
                className="hidden"
                onChange={(e) => {
                  handleFiles(e.target.files, 'image');
                  e.target.value = '';
                }}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept={videoTypes.join(',')}
                className="hidden"
                onChange={(e) => {
                  handleFiles(e.target.files, 'video');
                  e.target.value = '';
                }}
              />
              <input
                ref={audioInputRef}
                type="file"
                accept={audioTypes.join(',')}
                className="hidden"
                onChange={(e) => {
                  handleFiles(e.target.files, 'audio');
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {message ? <p className="text-center mt-3 text-sm text-gray-700">{message}</p> : null}
          {serverInfo ? (
            <div className="mt-3 text-xs text-gray-600 text-center">
              <div>Server accepted: {serverInfo.mimeType}</div>
              <div>Size: {(serverInfo.bytes / 1024).toFixed(1)} KB</div>
              {serverInfo.fileName ? <div>File: {serverInfo.fileName}</div> : null}
            </div>
          ) : null}
        </section>
      ) : (
        <History />
      )}

      <div className="mt-4 flex justify-center">
        {view === 'home' ? (
          <button
            className="px-4 py-2 rounded bg-[#d93900] text-white text-sm"
            onClick={() => setView('history')}
          >
            History
          </button>
        ) : (
          <button
            className="px-4 py-2 rounded bg-gray-800 text-white text-sm"
            onClick={() => setView('home')}
          >
            Home
          </button>
        )}
      </div>
    </div>
  );
};
