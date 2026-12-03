# GRAND EXPO V28 — WINDOWS VS UBUNTU RECONCILIATION REPORT

- **Date**: `2026-12-03`
- **Ubuntu Workspace**: `/home/binhphan/Downloads/exhibition-github`

| Dimension | Windows Accepted Baseline (Reported) | Ubuntu Actual (Verified) | Sync Status |
|---|---|---|---|
| **Git HEAD** | Post-Phase 13 | `release/v28-dual-voice-audio` (`37e417f`) | Source synced (uncommitted Windows diffs `NOT VERIFIED`) |
| **FE Build / Mode** | Production `FE/dist` | Vite dev server (`:5173`) | Different runtime mode |
| **BE Mode** | Node BE | `tsx watch src/server.ts` (`:4000`) | Dev watch mode |
| **FFmpeg** | Installed | `NO_FFMPEG` on PATH | Not needed for playback; needed only for new synthesis |
| **Active Company** | `company-b646a2b5` | `company-booth-aether-tech` | **NOT SYNCED** |
| **Published Version** | `ver-9e7fbcfaca` (`48` booths: `27` occupied, `21` empty, `8` zones) | `ver-855da84256` (`30` active booths, `30` occupied, `26` zones) | **NOT SYNCED** |
| **Draft Version** | `ver-d21dad3b03` | None (`4` versions: v4 published, v1–v3 archived) | **NOT SYNCED** |
| **Active Products** | `144` | `154` total (`144` slot-assigned active) | Same product count, different company/version IDs |
| **Product Audio READY** | `288 / 288` (`144` North + `144` South) | **`90 / 288`** (`45` North + `45` South, `44` pairs, `198` MISSING) | **NOT SYNCED** |
| **Storage Adapter** | Local disk | `LocalAudioStorageAdapter` (`BE/data/v28_audio`) | Match |
| **Audio Files on Disk** | `288+` MP3 | `90` MP3 + `1,571` WAV (`972` orphan) | **NOT SYNCED** |
| **API URL / Proxy** | Same-origin / API | Vite proxy `/api` → `http://localhost:4000` | Healthy (`HTTP 200`) |
| **HTTP Audio Stream** | `200/304` `audio/mpeg` | `200` `audio/mpeg` (`ID3`, `48000 Hz` mono) for existing `90` MP3 | Healthy for existing files |
| **Browser Playback** | PASS | READY product (`prod-0498d24f-6`) plays; `198` missing products silent; live voice switch stuck in `SWITCHING` | Partial |
| **System Audio Output** | Working | PipeWire `1.6.2`, `Headset H340 [vol: 0.41]`, `gst-play-1.0` PASS | Healthy |
