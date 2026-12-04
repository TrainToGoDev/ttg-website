export const portraitAccept = 'image/jpeg,image/png,image/webp';

export async function preparePortrait(file: File): Promise<Blob> {
  if (!portraitAccept.split(',').includes(file.type) || file.size > 4 * 1024 * 1024) {
    throw new Error('Choose a JPEG, PNG, or WebP photo up to 4 MiB.');
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This photo could not be opened. Choose another image.');
  });
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the photo.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const portrait = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
    if (!portrait || portrait.type !== 'image/webp') throw new Error('This browser could not prepare a WebP photo.');
    return portrait;
  } finally {
    bitmap.close();
  }
}
