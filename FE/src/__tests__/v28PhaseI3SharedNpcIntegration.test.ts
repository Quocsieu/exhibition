import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const FE_SRC = path.resolve(process.cwd(), 'FE/src');

describe('Grand Expo V28 Phase I3 — Shared Audio NPC & Admin Inventory Integration', () => {
  it('plays company_intro once per company session in useNpcConsultationSession', () => {
    const src = fs.readFileSync(path.join(FE_SRC, 'hooks/useNpcConsultationSession.ts'), 'utf8');
    expect(src).toContain('playedCompanyIntroRef');
    expect(src).toContain("slotKey: 'company_intro'");
    expect(src).toContain('!playedCompanyIntroRef.current.has(booth.companyId)');
    expect(src).toContain('playedCompanyIntroRef.current.add(booth.companyId)');
  });

  it('displays sharedCompanyReadyCount in Admin AudioManagementPanel and v28Api', () => {
    const apiSrc =
      fs.readFileSync(path.join(FE_SRC, 'services/v28Api.ts'), 'utf8') +
      '\n' +
      fs.readFileSync(path.join(FE_SRC, 'services/v28/audioApi.ts'), 'utf8');
    const panelSrc = fs.readFileSync(path.join(FE_SRC, 'components/adminV28/AudioManagementPanel.tsx'), 'utf8');
    expect(apiSrc).toContain('sharedCompanyReadyCount?: number');
    expect(panelSrc).toContain('sharedCompanyReadyCount: ov.sharedCompanyReadyCount ?? 0');
    expect(panelSrc).toContain('Dùng chung: {overviewStats.sharedCompanyReadyCount}');
  });
});
