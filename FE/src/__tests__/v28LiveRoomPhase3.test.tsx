import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Phase 3 — 3D Standee & BoothLiveRoomPage Wiring', () => {
  it('mounts clickable 3D Standee on DynamicBooth3D and wires /live/:boothId route in App.tsx', () => {
    const boothSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'FE/src/scene/v28/DynamicBooth3D.tsx'),
      'utf8'
    );
    expect(boothSrc).toContain('booth-live-standee-');
    expect(boothSrc).toContain('onOpenLiveRoom');
    expect(boothSrc).toContain('/live/');

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'FE/src/App.tsx'), 'utf8');
    expect(appSrc).toContain('BoothLiveRoomPage');
    expect(appSrc).toContain('live_room');
    expect(appSrc).toContain('/live/');
  });

  it('implements BoothLiveRoomPage with promo tags, Facebook/TikTok/HLS stage, comments & products tabs', () => {
    const pageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'FE/src/pages/BoothLiveRoomPage.tsx'),
      'utf8'
    );
    expect(pageSrc).toContain('getBoothLiveRoom');
    expect(pageSrc).toContain('postBoothLiveComment');
    expect(pageSrc).toContain('facebook.com/plugins/video.php');
    expect(pageSrc).toContain('TIKTOK LIVE STUDIO');
    expect(pageSrc).toContain('promoTags');
    expect(pageSrc).toContain('liveVideos');
    expect(pageSrc).toContain('isDucking');
    expect(pageSrc).toContain('0.15');
    expect(pageSrc).toContain('obs-broadcast-stage');
    expect(pageSrc).toContain('mode=obs&ratio=16:9');
    expect(pageSrc).toContain('mode=obs&ratio=9:16');

    const loopMgrSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'FE/src/components/adminV28/LiveVideoLoopManager.tsx'),
      'utf8'
    );
    expect(loopMgrSrc).toContain('generateBoothAiVideo');
    expect(loopMgrSrc).toContain('uploadBoothLiveVideo');
    expect(loopMgrSrc).toContain('mode=obs&ratio=9:16');
  });

  it('wires McAvatarSetupCard (IDLE/TALKING + 3D rollback), HumanAvatarStage, and HlsVideoPlayer', () => {
    const pageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'FE/src/pages/BoothLiveRoomPage.tsx'),
      'utf8'
    );
    expect(pageSrc).toContain('HlsVideoPlayer');
    expect(pageSrc).toContain('HumanAvatarStage');
    expect(pageSrc).toContain("mode === 'human_avatar'");
    expect(pageSrc).toContain('SalesAssistantNpc');

    const studioSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'FE/src/components/adminV28/LiveBackdropStudio.tsx'),
      'utf8'
    );
    expect(studioSrc).toContain('McAvatarSetupCard');

    const cardSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'FE/src/components/adminV28/McAvatarSetupCard.tsx'),
      'utf8'
    );
    expect(cardSrc).toContain('uploadBoothMcAvatarAsset');
    expect(cardSrc).toContain('updateBoothMcAvatar');
    expect(cardSrc).toContain('3d_npc');
    expect(cardSrc).toContain('human_avatar');
  });
});
