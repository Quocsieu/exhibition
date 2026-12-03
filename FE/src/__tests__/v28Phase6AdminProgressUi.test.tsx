import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { WebsiteProductPreviewPanel } from '../components/adminV28/WebsiteProductPreviewPanel';

describe('Phase 6 — Admin Progress UI & Removal of Budget Confirmation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('G6.04-G6.05: WebsiteProductPreviewPanel no longer renders manual audioBudgetConfirmed checkbox', () => {
    const html = renderToStaticMarkup(
      <WebsiteProductPreviewPanel
        ownerCompanyName="Test Co"
        siteUrl="https://example.com"
        discoveryStatus="DISCOVERY_COMPLETE"
        note="OK"
        items={[
          {
            localId: '1',
            selected: true,
            name: 'SP 1',
            sku: 'SKU-1',
            brand: '',
            price: 100000,
            priceStatus: 'listed',
            priceDisplay: '100.000đ',
            currency: 'VND',
            category: 'Tech',
            description: 'Desc',
            images: [],
            videoUrl: '',
            modelUrl: '',
            sourceUrl: 'https://example.com/1',
            inStock: true,
            alreadyInCatalog: false,
          },
        ]}
        duplicateStrategy="skip"
        onChangeDuplicateStrategy={() => {}}
        onChangeItems={() => {}}
        onConfirmSave={() => {}}
        onCancel={() => {}}
        audioEstimate={{
          totalProducts: 1,
          totalAudioIdentities: 2,
          northReady: 0,
          southReady: 0,
          totalAudioNeeded: 2,
          estimatedRequests: 2,
          estimatedTimeSec: 42,
          estimatedCostUsd: 0.006,
          quotaStatus: { geminiConfigured: true, tierVerified: true, note: 'OK' },
        }}
      />
    );
    expect(html).not.toContain('v28-import-audio-budget-checkbox');
    expect(html).toContain('không cần xác nhận chi phí');
  });
});
