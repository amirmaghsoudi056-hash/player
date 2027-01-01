# ARKA Player — Instagram Reels Downloader

## Files
- `reels.html`: standalone Persian downloader page for GitHub Pages.
- `reels-api/server.js`: Node.js API.
- `reels-api/Dockerfile`: deployable image with FFmpeg and yt-dlp.

## Deploy the API
1. Push the `reels-api` folder to a GitHub repository.
2. Create a Render **Web Service** from that repository.
3. Set **Root Directory** to `reels-api`.
4. Set **Environment** to Docker.
5. Add environment variable:
   - `ALLOWED_ORIGINS=https://amirmaghsoudi056-hash.github.io`
   - Add any other exact origin you use, comma-separated.
6. Deploy. Test `https://YOUR-SERVICE.onrender.com/health`.
7. Open `reels.html`, expand **تنظیم آدرس سرور**, and enter the Render service URL.

## GitHub Pages
Put `reels.html` in the root of the `main` branch. It will be available at:
`https://amirmaghsoudi056-hash.github.io/player/reels.html`

## Limits and notes
- Public Instagram Reel URLs only (`/reel/` or `/reels/`).
- No Instagram login, cookies, private content access, or access-control bypass.
- 100 MB maximum output; 90-second processing timeout; 8 requests per 15 minutes per IP.
- Instagram may change its delivery mechanisms and public posts may fail to resolve.
- Use only for content you own or have permission to save. Respect copyright and Instagram terms.
- This is a starter deployment, not a high-volume production service. Add monitoring, persistent abuse controls, and a queue before public scale.
