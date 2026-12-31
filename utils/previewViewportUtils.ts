export type PreviewViewportMode = 'desktop' | 'tablet' | 'mobile';

export interface PreviewViewportPreset {
  id: PreviewViewportMode;
  label: string;
  widthPx: number | null;
  widthLabel: string;
}

export const PREVIEW_VIEWPORT_ORDER: readonly PreviewViewportMode[] = [
  'desktop',
  'tablet',
  'mobile',
];

export const PREVIEW_VIEWPORT_PRESETS: Record<PreviewViewportMode, PreviewViewportPreset> = {
  desktop: {
    id: 'desktop',
    label: 'Desktop',
    widthPx: null,
    widthLabel: 'Full width',
  },
  tablet: {
    id: 'tablet',
    label: 'Tablet',
    widthPx: 768,
    widthLabel: '768px',
  },
  mobile: {
    id: 'mobile',
    label: 'Mobile',
    widthPx: 390,
    widthLabel: '390px',
  },
};

export function normalizePreviewViewportMode(value: unknown): PreviewViewportMode {
  if (value === 'tablet' || value === 'mobile') {
    return value;
  }
  return 'desktop';
}

export function getPreviewViewportPreset(mode?: PreviewViewportMode | null): PreviewViewportPreset {
  return PREVIEW_VIEWPORT_PRESETS[normalizePreviewViewportMode(mode)];
}
