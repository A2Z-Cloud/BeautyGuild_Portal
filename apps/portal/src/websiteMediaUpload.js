// Shared by the register photo and business logo/gallery uploads (website-sync-portal-spec.md section 3.1), which
// both upload-and-save in one request (no separate save step, unlike SchoolProfilePanel's two-step pattern) - kept
// here rather than duplicated in both components. Limits match the backend route (websiteMedia.js) exactly, so a
// bad file is refused in the browser instead of waiting on a round trip.
export const WEBSITE_MEDIA_MAX_BYTES = 8 * 1024 * 1024;
export const WEBSITE_MEDIA_ACCEPT = 'image/png,image/jpeg,image/webp';
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const GALLERY_MAX = 4;

export function imageFileProblem(file) {
  if (!ALLOWED_MIME_TYPES.has(file.type)) return 'Choose a PNG, JPEG or WEBP image.';
  if (file.size > WEBSITE_MEDIA_MAX_BYTES) return 'The image must be under 8MB. Please try again.';
  return '';
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error || new Error('Could not read the image.'));
    reader.readAsDataURL(file);
  });
}
