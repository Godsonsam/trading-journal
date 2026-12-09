// Reads text from an image in the browser with Tesseract.js (free, open source).
// The picture is processed on the device and is not uploaded. On first use the library
// downloads its own program and English language files, so that first run needs internet.
export async function readTextFromImage(dataUrl: string): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(dataUrl);
    return result.data.text;
  } finally {
    await worker.terminate();
  }
}
