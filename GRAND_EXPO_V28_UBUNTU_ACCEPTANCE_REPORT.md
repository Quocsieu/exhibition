# GRAND EXPO V28 — UBUNTU ACCEPTANCE REPORT

- **Date**: `2026-12-03`
- **Dataset Tested**: Actual Ubuntu SQLite (`BE/data/expo_v28_dev.db`, `ver-855da84256`, `30` active booths, `144` slot-assigned products, `90/288` product MP3s)

| Area | Result | Evidence |
|---|---|---|
| **U0 Environment & Git** | **PASS** | Ubuntu 26.04, Kernel `7.0.0-44-generic`, i5-13400, 14Gi RAM, Intel UHD 730 (`/dev/dri/renderD128`), Chrome `151.0.7922.137`, Node `v22.23.2`, `release/v28-dual-voice-audio` (`37e417f`) |
| **U1 DB Integrity & Inventory** | **PARTIAL (Dataset incomplete)** | `PRAGMA integrity_check = ok`, `FK = 0`; `90/288` MP3 READY (`45` North, `45` South), `198` MISSING, `0` corrupt/duplicate; `599` DB WAV preserved |
| **U2–U4 Audio Delivery & Decode** | **PARTIAL** | Backend streams valid `audio/mpeg` (`200 OK`) & Chrome `AudioContext` (`running`) decodes cleanly (`10.08s`); fails on `198` missing items & live voice switch replay |
| **U5 Ubuntu PipeWire Output** | **PASS** | PipeWire `1.6.2`, `Headset H340 Analog Stereo [vol: 0.41]`, `gst-play-1.0` local MP3 playback confirmed |
| **U7 Visitor 3D / Map / Mobile** | **PASS** | 3D canvas + `Bản đồ · 0/30` + booth focus + product detail modal & image + NPC panel + mobile `390x844` (`u7_mobile_390x844.png`) all render with `0` page errors |
| **Release Decision on Ubuntu** | **HOLD** | Blocked until Windows `288/288` dataset/audio sync + live voice switch verification pass |
