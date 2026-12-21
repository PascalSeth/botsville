'use client';

import { useEffect, useState } from 'react';
import { Check, Layers, Scissors, Sparkles, Star, X } from 'lucide-react';
import type { FixtureTemplateMeta } from './templates/types';
import TemplateThumbnail from './TemplateThumbnail';
import styles from './fixtures.module.css';

interface TemplateGalleryModalProps {
  open: boolean;
  templates: FixtureTemplateMeta[];
  activeTemplateId: string;
  activeThemeId: string;
  onSelect: (templateId: string, themeId?: string) => void;
  onClose: () => void;
}

export default function TemplateGalleryModal({
  open,
  templates,
  activeTemplateId,
  activeThemeId,
  onSelect,
  onClose,
}: TemplateGalleryModalProps) {
  const [hoveredThemes, setHoveredThemes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className={styles.modalBackdrop} role="dialog" aria-modal="true" aria-labelledby="template-gallery-title" onClick={onClose}>
      <div className={styles.modalShell} onClick={event => event.stopPropagation()}>
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.eyebrow}><Sparkles size={11} /> Matchday Studio Library</span>
            <h2 id="template-gallery-title">Choose a Fixture Graphic Template</h2>
            <p>Preview each template’s real layout, aspect ratio, and color palettes before applying it to your schedule.</p>
          </div>
          <button type="button" className={styles.modalClose} onClick={onClose} aria-label="Close template gallery">
            <X size={16} />
          </button>
        </header>

        <div className={styles.galleryGrid}>
          {templates.map(tpl => {
            const isSelected = tpl.id === activeTemplateId;
            const previewTheme =
              hoveredThemes[tpl.id] ??
              (isSelected && tpl.themes.some(t => t.id === activeThemeId) ? activeThemeId : tpl.themes[0]?.id);

            return (
              <article key={tpl.id} className={styles.galleryCard} data-selected={isSelected}>
                <div className={styles.galleryStage}>
                  <div
                    className={styles.galleryArtworkFrame}
                    data-orientation={tpl.dimensions.width > tpl.dimensions.height ? 'landscape' : 'portrait'}
                    style={{
                      aspectRatio: `${tpl.dimensions.width} / ${tpl.dimensions.height}`,
                    }}
                  >
                    <TemplateThumbnail template={tpl} themeId={previewTheme} />
                  </div>
                  <span className={styles.galleryFormatBadge}>{tpl.dimensions.aspectLabel}</span>
                  {isSelected && (
                    <span className={styles.galleryActiveBadge}>
                      <Check size={11} /> Active
                    </span>
                  )}
                </div>

                <div className={styles.galleryBody}>
                  <div className={styles.galleryTitleRow}>
                    <div>
                      <span className={styles.galleryEyebrow}>{tpl.eyebrow}</span>
                      <h3>{tpl.name}</h3>
                    </div>
                    <span className={styles.galleryDim}>{tpl.dimensions.width} × {tpl.dimensions.height}</span>
                  </div>

                  <p className={styles.galleryDesc}>{tpl.description}</p>
                  <p className={styles.galleryBestFor}><strong>Best for:</strong> {tpl.bestFor}</p>

                  <div className={styles.gallerySpecs}>
                    <span>
                      <Star size={11} />
                      {tpl.maxFeatured === 0
                        ? 'Uniform lineup'
                        : tpl.maxFeatured === 1
                          ? '1 spotlight hero'
                          : `${tpl.maxFeatured} spotlight heroes`}
                    </span>
                    <span>
                      <Scissors size={11} />
                      {tpl.supportsCutouts ? 'Player cutouts' : 'Logo-first (no cutouts)'}
                    </span>
                    <span>
                      <Layers size={11} />
                      {tpl.dimensions.dpi} DPI PNG
                    </span>
                  </div>

                  <div className={styles.galleryFooter}>
                    <div className={styles.gallerySwatches} role="group" aria-label={`Preview ${tpl.name} themes`}>
                      {tpl.themes.map(t => (
                        <button
                          key={t.id}
                          type="button"
                          className={styles.swatchDot}
                          data-active={previewTheme === t.id}
                          title={`Preview ${t.label}`}
                          aria-label={`Preview ${t.label}`}
                          onClick={() => setHoveredThemes(prev => ({ ...prev, [tpl.id]: t.id }))}
                        >
                          <i style={{ background: t.swatch }} />
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      className={isSelected ? styles.button : styles.primary}
                      onClick={() => {
                        onSelect(tpl.id, previewTheme);
                        onClose();
                      }}
                    >
                      {isSelected ? (
                        previewTheme !== activeThemeId ? 'Apply Theme' : <><Check size={13} /> Selected</>
                      ) : (
                        'Use Template'
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
