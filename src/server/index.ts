import express from 'express';
import {
  UploadResponse,
  ListUploadsResponse,
  DeleteResponse,
  UploadedAsset,
  ImageMimeType,
  VideoMimeType,
  AudioMimeType,
  MediaMimeType,
} from '../shared/types/api';
import { createServer, context, getServerPort } from '@devvit/web/server';
import { createPost } from './core/post';
import { media, redis } from '@devvit/web/server';

const app = express();

// Supported media types
const IMAGE_TYPES: ImageMimeType[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const VIDEO_TYPES: VideoMimeType[] = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'];
const AUDIO_TYPES: AudioMimeType[] = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/mp4'];
const ALL_MEDIA_TYPES = [...IMAGE_TYPES, ...VIDEO_TYPES, ...AUDIO_TYPES];

// Middleware for JSON body parsing
app.use(express.json());
// Middleware for URL-encoded body parsing
app.use(express.urlencoded({ extended: true }));
// Middleware for plain text body parsing
app.use(express.text());
// Middleware for raw binary parsing for media uploads
app.use(
  // Only parse raw bodies when a supported content-type is provided
  express.raw({
    type: (req) => {
      const ct = req.headers['content-type'];
      return ALL_MEDIA_TYPES.includes(ct as MediaMimeType);
    },
    // 10MB limit for video/audio uploads
    limit: '10mb',
  })
);

const router = express.Router();

// Removed counter routes (/api/init, /api/increment, /api/decrement)

router.post('/internal/on-app-install', async (_req, res): Promise<void> => {
  try {
    const post = await createPost();

    res.json({
      status: 'success',
      message: `Post created in subreddit ${context.subredditName} with id ${post.id}`,
    });
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to create post',
    });
  }
});

router.post('/internal/menu/post-create', async (_req, res): Promise<void> => {
  try {
    const post = await createPost();

    res.json({
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
    });
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to create post',
    });
  }
});

router.get<Record<string, never>, ListUploadsResponse | { status: string; message: string }>(
  '/api/my-images',
  async (_req, res): Promise<void> => {
    try {
      if (!context.userId) {
        res.status(401).json({ status: 'error', message: 'Unauthorized' });
        return;
      }
      const entries = await redis.hGetAll(context.userId);
      const assets: UploadedAsset[] = Object.values(entries || {})
        .map((raw) => {
          try {
            return JSON.parse(raw) as UploadedAsset;
          } catch {
            return null;
          }
        })
        .filter((a): a is UploadedAsset => Boolean(a))
        .sort((a, b) => (a.date < b.date ? 1 : -1));
      res.json({ type: 'listUploads', assets });
    } catch (error) {
      console.error('List uploads error:', error);
      res.status(400).json({ status: 'error', message: 'Failed to fetch uploads' });
    }
  }
);

router.delete<Record<string, never>, DeleteResponse | { status: string; message: string }>(
  '/api/delete-media',
  async (req, res): Promise<void> => {
    try {
      if (!context.userId) {
        res.status(401).json({ status: 'error', message: 'Unauthorized' });
        return;
      }

      // Get mediaUrl from query parameter (URL encoded)
      const mediaUrl = req.query.mediaUrl as string | undefined;
      if (!mediaUrl || typeof mediaUrl !== 'string') {
        res.status(400).json({ status: 'error', message: 'Missing mediaUrl query parameter' });
        return;
      }

      // Check if the asset exists for this user
      const existing = await redis.hGet(context.userId, mediaUrl);
      if (!existing) {
        res.status(404).json({ status: 'error', message: 'Media not found' });
        return;
      }

      // Delete from Redis
      await redis.hDel(context.userId, [mediaUrl]);

      res.json({ type: 'delete', mediaUrl });
    } catch (error) {
      console.error('Delete error:', error);
      res.status(400).json({ status: 'error', message: 'Failed to delete media' });
    }
  }
);

// Simple magic number checks to validate media formats
const isPng = (buf: Buffer): boolean =>
  buf.length >= 8 &&
  buf[0] === 0x89 &&
  buf[1] === 0x50 &&
  buf[2] === 0x4e &&
  buf[3] === 0x47 &&
  buf[4] === 0x0d &&
  buf[5] === 0x0a &&
  buf[6] === 0x1a &&
  buf[7] === 0x0a;

const isJpeg = (buf: Buffer): boolean =>
  buf.length >= 4 &&
  buf[0] === 0xff &&
  buf[1] === 0xd8 &&
  buf[buf.length - 2] === 0xff &&
  buf[buf.length - 1] === 0xd9;

const isGif = (buf: Buffer): boolean =>
  buf.length >= 6 &&
  buf[0] === 0x47 && // G
  buf[1] === 0x49 && // I
  buf[2] === 0x46 && // F
  buf[3] === 0x38 && // 8
  (buf[4] === 0x37 || buf[4] === 0x39) && // 7 or 9
  buf[5] === 0x61; // a

const isWebp = (buf: Buffer): boolean =>
  buf.length >= 12 &&
  // RIFF
  buf[0] === 0x52 &&
  buf[1] === 0x49 &&
  buf[2] === 0x46 &&
  buf[3] === 0x46 &&
  // skip 4 bytes (file size)
  buf[8] === 0x57 && // W
  buf[9] === 0x45 && // E
  buf[10] === 0x42 && // B
  buf[11] === 0x50; // P

// Video format magic number checks
const isMp4 = (buf: Buffer): boolean =>
  buf.length >= 12 &&
  // ftyp box at offset 4
  buf[4] === 0x66 && // f
  buf[5] === 0x74 && // t
  buf[6] === 0x79 && // y
  buf[7] === 0x70; // p

const isWebm = (buf: Buffer): boolean =>
  buf.length >= 4 &&
  buf[0] === 0x1a &&
  buf[1] === 0x45 &&
  buf[2] === 0xdf &&
  buf[3] === 0xa3;

const isOggVideo = (buf: Buffer): boolean =>
  buf.length >= 4 &&
  buf[0] === 0x4f && // O
  buf[1] === 0x67 && // g
  buf[2] === 0x67 && // g
  buf[3] === 0x53; // S

// Audio format magic number checks
const isMp3 = (buf: Buffer): boolean =>
  buf.length >= 3 &&
  ((buf[0] === 0xff && ((buf[1] ?? 0) & 0xe0) === 0xe0) || // MP3 frame sync
    (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33)); // ID3 tag

const isWav = (buf: Buffer): boolean =>
  buf.length >= 12 &&
  buf[0] === 0x52 && // R
  buf[1] === 0x49 && // I
  buf[2] === 0x46 && // F
  buf[3] === 0x46 && // F
  buf[8] === 0x57 && // W
  buf[9] === 0x41 && // A
  buf[10] === 0x56 && // V
  buf[11] === 0x45; // E

const isOggAudio = isOggVideo; // Same magic number

const isM4a = isMp4; // Same container format

// Validate media by content type and magic number
const validateMediaMagic = (buf: Buffer, contentType: MediaMimeType): boolean => {
  switch (contentType) {
    case 'image/png':
      return isPng(buf);
    case 'image/jpeg':
      return isJpeg(buf);
    case 'image/gif':
      return isGif(buf);
    case 'image/webp':
      return isWebp(buf);
    case 'video/mp4':
    case 'video/quicktime':
      return isMp4(buf);
    case 'video/webm':
      return isWebm(buf);
    case 'video/ogg':
      return isOggVideo(buf);
    case 'audio/mpeg':
      return isMp3(buf);
    case 'audio/wav':
      return isWav(buf);
    case 'audio/ogg':
      return isOggAudio(buf);
    case 'audio/webm':
      return isWebm(buf);
    case 'audio/mp4':
      return isM4a(buf);
    default:
      return false;
  }
};

// Get the media type category from content type
const getMediaCategory = (
  contentType: MediaMimeType
): 'image' | 'gif' | 'video' | 'audio' => {
  if (contentType === 'image/gif') return 'gif';
  if (IMAGE_TYPES.includes(contentType as ImageMimeType)) return 'image';
  if (VIDEO_TYPES.includes(contentType as VideoMimeType)) return 'video';
  return 'audio';
};

router.post<Record<string, never>, UploadResponse | { status: string; message: string }>(
  '/api/upload-image',
  async (req, res): Promise<void> => {
    if (!context.userId) {
      res.status(401).json({ status: 'error', message: 'Unauthorized' });
      return;
    }

    try {
      const contentType = req.headers['content-type'] as MediaMimeType | undefined;
      if (!contentType || !ALL_MEDIA_TYPES.includes(contentType)) {
        res.status(415).json({ status: 'error', message: 'Unsupported Content-Type' });
        return;
      }

      const body = req.body as Buffer | undefined;
      if (!body || !Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ status: 'error', message: 'Empty or invalid request body' });
        return;
      }

      // Validate file size based on media type
      const mediaCategory = getMediaCategory(contentType);
      const maxSize =
        mediaCategory === 'video'
          ? 10 * 1024 * 1024
          : mediaCategory === 'audio'
            ? 10 * 1024 * 1024
            : 4 * 1024 * 1024;

      if (body.length > maxSize) {
        const sizeLabel = mediaCategory === 'video' ? '10MB' : mediaCategory === 'audio' ? '10MB' : '4MB';
        res.status(413).json({ status: 'error', message: `File too large. Maximum size is ${sizeLabel}` });
        return;
      }

      if (!validateMediaMagic(body, contentType)) {
        res.status(415).json({ status: 'error', message: 'Invalid media format' });
        return;
      }

      const fileNameHeader = req.headers['x-file-name'];
      const fileName = Array.isArray(fileNameHeader) ? fileNameHeader[0] : fileNameHeader;

      const baseResponse = {
        type: 'upload' as const,
        mimeType: contentType,
        bytes: body.length,
      };

      // Map to Devvit media types
      const devvitMediaType: 'image' | 'gif' | 'video' =
        mediaCategory === 'gif' ? 'gif' : mediaCategory === 'video' ? 'video' : 'image';

      // For audio, we store as video type since Devvit doesn't have a dedicated audio type
      // but track it separately in our asset data
      const dataUrl = `data:${contentType};base64,${body.toString('base64')}`;
      const asset = await media.upload({
        type: mediaCategory === 'audio' ? 'video' : devvitMediaType,
        url: dataUrl,
      });

      const assetData: UploadedAsset = {
        mediaType: mediaCategory,
        mediaUrl: asset.mediaUrl,
        mediaId: asset.mediaId,
        date: new Date().toISOString(),
      };

      await redis.hSet(context.userId, {
        [asset.mediaUrl]: JSON.stringify(assetData),
      });

      if (fileName) {
        res.json({ ...baseResponse, fileName });
      } else {
        res.json(baseResponse);
      }
    } catch (error) {
      console.error('Upload error:', error);
      res.status(400).json({ status: 'error', message: 'Failed to process media upload' });
    }
  }
);

// Use router middleware
app.use(router);

// Get port from environment variable with fallback
const port = getServerPort();

const server = createServer(app);
server.on('error', (err) => console.error(`server error; ${err.stack}`));
server.listen(port);
