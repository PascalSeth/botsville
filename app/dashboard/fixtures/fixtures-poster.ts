import type { FixturePosterOptions } from '@/lib/fixtures';
import { FIXTURE_A4, pngWithDpi } from '@/lib/fixture-print';
import { getFixtureTemplate } from './templates/registry';
import type { FixtureTemplateRenderResult } from './templates/types';

export async function renderFixturesPoster(
  options: FixturePosterOptions,
  signal: AbortSignal,
): Promise<FixtureTemplateRenderResult> {
  const template = getFixtureTemplate(options.templateId);
  const render = await template.loadRenderer();
  return render(options, signal);
}

async function pngBytes(canvas: HTMLCanvasElement, dpi: number) {
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(result => (result ? resolve(result) : reject(new Error('Could not create the PNG.'))), 'image/png'),
  );
  return pngWithDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
}

export async function downloadFixturesPoster(
  pages: HTMLCanvasElement[],
  tournament: string,
  date: string,
  group: string,
  templateId?: string,
) {
  if (!pages.length) throw new Error('Prepare a flyer before exporting.');
  const template = getFixtureTemplate(templateId);
  const dpi = template.dimensions.dpi || FIXTURE_A4.dpi;
  const stem = `${tournament}-${date}-${group}-${template.fileSlug}`
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 150);

  let blob: Blob;
  let filename: string;
  if (pages.length === 1) {
    blob = new Blob([await pngBytes(pages[0], dpi)], { type: 'image/png' });
    filename = `${stem}.png`;
  } else {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    // Encode one page at a time to limit peak memory on mobile devices.
    for (let i = 0; i < pages.length; i++) {
      zip.file(`${stem}-${String(i + 1).padStart(2, '0')}.png`, await pngBytes(pages[i], dpi));
    }
    blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    filename = `${stem}.zip`;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
