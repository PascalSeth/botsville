"use client";

import type { Worker } from "tesseract.js";
import {
  mlbbTextCells,
  parseScoreboard,
  readStatCell,
  type OcrRow,
} from "./scoreboard-ocr";
import type { MatchSide } from "./match-performance";

export type ScreenshotLayout = "mlbb" | "columns" | "stacked" | "single";
export async function readScoreboard(
  file: File,
  options: {
    layout: ScreenshotLayout;
    firstSide: MatchSide;
    heroes: string[];
    onProgress: (value: number, message: string) => void;
    signal: AbortSignal;
  },
) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new Error("Choose a PNG, JPG or WebP screenshot.");
  if (file.size > 15 * 1024 * 1024)
    throw new Error("Choose a screenshot smaller than 15 MB.");
  let worker: Worker | undefined;
  let bitmap: ImageBitmap | undefined;
  const abortable = <T>(promise: Promise<T>): Promise<T> =>
    new Promise((resolve, reject) => {
      const cancel = () => reject(new Error("Scan cancelled."));
      if (options.signal.aborted) {
        cancel();
        return;
      }
      options.signal.addEventListener("abort", cancel, { once: true });
      promise
        .then(resolve, reject)
        .finally(() => options.signal.removeEventListener("abort", cancel));
    });
  const abort = () => {
    void worker?.terminate();
  };
  options.signal.addEventListener("abort", abort, { once: true });
  try {
    bitmap = await createImageBitmap(file);
    if (bitmap.width * bitmap.height > 36_000_000)
      throw new Error(
        "This image is too large. Crop it to the scoreboard first.",
      );
    if (options.signal.aborted) throw new Error("Scan cancelled.");
    const { createWorker, PSM } = await import("tesseract.js");
    options.onProgress(0, "Loading the screenshot reader…");
    let part = 0;
    const parts = options.layout === "single" ? 1 : 2;
    worker = await abortable(
      createWorker("eng", 1, {
        workerPath: "/ocr/worker.min.js",
        corePath: "/ocr",
        langPath: "/ocr",
        workerBlobURL: false,
        logger: (info) => {
          if (options.layout !== "mlbb" && info.status === "recognizing text")
            options.onProgress(
              Math.round(((part + info.progress) / parts) * 100),
              `Reading team ${part + 1} of ${parts}…`,
            );
        },
      }).then((created) => {
        if (options.signal.aborted) void created.terminate();
        return created;
      }),
    );
    if (options.signal.aborted) throw new Error("Scan cancelled.");
    if (options.layout === "mlbb") {
      const rows: OcrRow[] = [];
      let completed = 0;
      const readCell = async (
        rect: { x: number; y: number; width: number; height: number },
        digits: boolean,
      ) => {
        if (options.signal.aborted) throw new Error("Scan cancelled.");
        const canvas = document.createElement("canvas");
        const scale = 4;
        canvas.width = Math.round(rect.width * bitmap!.width * scale) + 32;
        canvas.height = Math.round(rect.height * bitmap!.height * scale) + 32;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.filter = "grayscale(1) invert(1) contrast(1.6)";
        ctx.drawImage(
          bitmap!,
          rect.x * bitmap!.width,
          rect.y * bitmap!.height,
          rect.width * bitmap!.width,
          rect.height * bitmap!.height,
          16,
          16,
          canvas.width - 32,
          canvas.height - 32,
        );
        await abortable(
          worker!.setParameters({
            tessedit_pageseg_mode: PSM.SINGLE_LINE,
            tessedit_char_whitelist: digits ? "0123456789" : "",
          }),
        );
        let result = await abortable(worker!.recognize(canvas));
        if (digits && readStatCell(result.data.text) === "") {
          // Highlighted rows can lose thin strokes under contrast enhancement.
          // Retry a rounded, larger grayscale crop, keeping weak guesses empty.
          canvas.width = Math.round(rect.width * bitmap!.width) * 6 + 32;
          canvas.height = Math.round(rect.height * bitmap!.height) * 6 + 32;
          ctx.fillStyle = "white";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.filter = "grayscale(1)";
          ctx.drawImage(
            bitmap!,
            Math.round(rect.x * bitmap!.width),
            Math.round(rect.y * bitmap!.height),
            Math.round(rect.width * bitmap!.width),
            Math.round(rect.height * bitmap!.height),
            16,
            16,
            canvas.width - 32,
            canvas.height - 32,
          );
          const pixels = ctx.getImageData(
            16,
            16,
            canvas.width - 32,
            canvas.height - 32,
          );
          let low = 255,
            high = 0;
          for (let i = 0; i < pixels.data.length; i += 4) {
            low = Math.min(low, pixels.data[i]);
            high = Math.max(high, pixels.data[i]);
          }
          const threshold = low + (high - low) * 0.47;
          for (let i = 0; i < pixels.data.length; i += 4) {
            const value = pixels.data[i] > threshold ? 0 : 255;
            pixels.data[i] = value;
            pixels.data[i + 1] = value;
            pixels.data[i + 2] = value;
          }
          ctx.putImageData(pixels, 16, 16);
          result = await abortable(worker!.recognize(canvas));
          if (result.data.confidence < 60) result.data.text = "";
        }
        completed++;
        options.onProgress(
          Math.round((completed / 40) * 100),
          `Reading player ${Math.ceil(completed / 4)} of 10…`,
        );
        return result.data;
      };
      for (let team = 0; team < 2; team++) {
        for (let row = 0; row < 5; row++) {
          const cells = mlbbTextCells(row, team === 1);
          const name = await readCell(cells.name, false);
          const stats = [];
          for (const cell of cells.stats)
            stats.push(await readCell(cell, true));
          // Keep a legible, unfiltered source row next to the editable scores.
          const source = document.createElement("canvas");
          const sourceWidth = bitmap.width * (team === 0 ? 0.31 : 0.25);
          const sourceHeight = bitmap.height * 0.066;
          source.width = Math.round(sourceWidth * 2);
          source.height = Math.round(sourceHeight * 2);
          source
            .getContext("2d")!
            .drawImage(
              bitmap,
              bitmap.width * (team === 0 ? 0.18 : 0.58),
              bitmap.height * (0.244 + row * 0.128 - 0.033),
              sourceWidth,
              sourceHeight,
              0,
              0,
              source.width,
              source.height,
            );
          rows.push({
            name: name.text.trim().slice(0, 50),
            hero: "",
            kills: readStatCell(stats[0].text),
            deaths: readStatCell(stats[1].text),
            assists: readStatCell(stats[2].text),
            isMvp: false,
            confidence: Math.min(
              name.confidence,
              ...stats.map((value) => value.confidence),
            ),
            side:
              team === 0
                ? options.firstSide
                : options.firstSide === "BLUE"
                  ? "RED"
                  : "BLUE",
            raw: [name.text, ...stats.map((value) => value.text)].join(" | "),
            sourceImage: source.toDataURL("image/png"),
          });
        }
      }
      return { rows, rawText: rows.map((row) => row.raw).join("\n") };
    }
    await abortable(
      worker!.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        preserve_interword_spaces: "1",
      }),
    );
    const rows: OcrRow[] = [];
    let rawText = "";
    for (part = 0; part < parts; part++) {
      if (options.signal.aborted) throw new Error("Scan cancelled.");
      const width =
        options.layout === "columns"
          ? Math.floor(bitmap.width / 2)
          : bitmap.width;
      const height =
        options.layout === "stacked"
          ? Math.floor(bitmap.height / 2)
          : bitmap.height;
      const x = options.layout === "columns" ? part * width : 0,
        y = options.layout === "stacked" ? part * height : 0;
      const scale = Math.min(2, 2400 / width, 2400 / height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Your browser could not open this screenshot.");
      ctx.drawImage(
        bitmap,
        x,
        y,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      const result = await abortable(
        worker!.recognize(canvas, {}, { text: true, blocks: true }),
      );
      const words =
        result.data.blocks?.flatMap((block) =>
          block.paragraphs.flatMap((paragraph) =>
            paragraph.lines.flatMap((line) => line.words),
          ),
        ) ?? [];
      const side =
        part === 0
          ? options.firstSide
          : options.firstSide === "BLUE"
            ? "RED"
            : "BLUE";
      rows.push(...parseScoreboard(words, side, options.heroes));
      rawText += result.data.text + "\n";
    }
    return { rows, rawText };
  } finally {
    options.signal.removeEventListener("abort", abort);
    bitmap?.close();
    await worker?.terminate().catch(() => {});
  }
}
