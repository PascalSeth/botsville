type Job = { resolve: (blob: Blob) => void; reject: (error: Error) => void; progress: (message: string) => void };

export function createPortraitProcessor() {
  let worker: Worker | null = null;
  let sequence = 0;
  const jobs = new Map<number, Job>();
  const completed = new Map<string, Blob>();
  function dispose() {
    worker?.terminate(); worker = null;
    jobs.forEach(job => job.reject(new Error('Cutout processing cancelled.'))); jobs.clear();
  }
  function process(source: string, progress: (message: string) => void) {
    const cached = completed.get(source);
    if (cached) return Promise.resolve(cached);
    if (!worker) {
      worker = new Worker(new URL('./portrait-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<{ id: number; status: string; message?: string; blob?: Blob }>) => {
        const data = event.data;
        const job = jobs.get(data.id);
        if (!job) return;
        if (data.status === 'progress') job.progress(data.message || 'Removing background…');
        else { jobs.delete(data.id); if (data.status === 'complete' && data.blob) job.resolve(data.blob); else job.reject(new Error(data.message || 'Could not remove the background.')); }
      };
      worker.onerror = () => {
        jobs.forEach(job => job.reject(new Error('The cutout tool could not start. Please try again.'))); jobs.clear();
        worker?.terminate(); worker = null;
      };
    }
    const id = ++sequence;
    progress('Queued for background removal…');
    return new Promise<Blob>((resolve, reject) => {
      jobs.set(id, { resolve: blob => {
        if (completed.size >= 16) completed.delete(completed.keys().next().value!);
        completed.set(source, blob); resolve(blob);
      }, reject, progress });
      worker!.postMessage({ id, source });
    });
  }
  return { process, dispose };
}
