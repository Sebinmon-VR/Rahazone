import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { getToken } from './api';
import { API_URL } from './config';
import type { Doc } from './types';

/**
 * Downloads a document to the app's cache and opens it in the phone's viewer.
 * The sign-in token travels in a header, so it never ends up in a browser's history.
 */
export async function openDocument(doc: Doc): Promise<void> {
  const url = `${API_URL}/api/documents/${doc.id}/download`;
  const token = getToken() || '';

  if (Platform.OS === 'web') {
    globalThis.open?.(`${url}?inline=1&token=${encodeURIComponent(token)}`, '_blank');
    return;
  }

  // Keep the extension so the viewer recognises the file type.
  const safeName = doc.original_name.replace(/[^\w.\-]+/g, '_').slice(-80) || 'document';
  const target = new File(Paths.cache, `rz-${doc.id}-${safeName}`);
  let file: File;
  try {
    file = await File.downloadFileAsync(url, target, { headers: { Authorization: `Bearer ${token}` }, idempotent: true });
  } catch {
    throw new Error('Could not download the document. Check your connection and try again.');
  }

  const mimeType = doc.mime_type || undefined;
  try {
    if (await File.canPreview(file)) {
      await File.preview(file);
      return;
    }
  } catch {
    /* no viewer for this type: offer the share sheet instead */
  }
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: doc.title });
  else throw new Error('No app on this phone can open this type of file.');
}
