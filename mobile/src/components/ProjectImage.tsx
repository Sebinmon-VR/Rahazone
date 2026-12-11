import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Modal, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fade } from '@/components/blocks';
import { T } from '@/components/ui';
import { getToken } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { initials } from '@/lib/format';
import { NAVY, useColors } from '@/lib/theme';

type Pictured = { name: string; image_url?: string | null };

/**
 * Photographs are private to the people who hold the project, so each request is signed in.
 * Phones send the token in a header; a browser image cannot, so there it rides on the link.
 */
export function sourceOf(url: string) {
  const token = getToken() || '';
  return Platform.OS === 'web'
    ? { uri: `${API_URL}${url}&token=${encodeURIComponent(token)}` }
    : { uri: `${API_URL}${url}`, headers: { Authorization: `Bearer ${token}` } };
}

/** Small square picture for a list row; the project's initials stand in when there is none. */
export function ProjectThumb({ project, size = 56 }: { project: Pictured; size?: number }) {
  const c = useColors();
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size, borderRadius: Math.round(size * 0.22), backgroundColor: c.fill };
  if (project.image_url && !failed) {
    return <Image source={sourceOf(project.image_url)} style={box} resizeMode="cover" onError={() => setFailed(true)} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
      <T v={size >= 56 ? 'heading' : 'smallStrong'} dim={3}>{initials(project.name)}</T>
    </View>
  );
}

/**
 * The project's photograph across the top of its page, fading into the page so the title begins
 * on its foot. Tap to see the whole photograph. Renders nothing without one.
 */
export function ProjectCover({ project }: { project: Pictured }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!project.image_url || failed) return null;
  const source = sourceOf(project.image_url);

  return (
    <>
      {/* The margins take up the page's own top padding and let the title rise onto the faded foot. */}
      <Pressable onPress={() => setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel={`Photograph of ${project.name}`}
        style={{ height: 220, marginTop: -12, marginBottom: -36, backgroundColor: NAVY, overflow: 'hidden' }}>
        <Image source={source} resizeMode="cover" onError={() => setFailed(true)} accessibilityIgnoresInvertColors
          style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />
        <Fade shade={false} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable onPress={() => setOpen(false)} accessibilityLabel="Close photograph" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', justifyContent: 'center' }}>
          <Image source={source} resizeMode="contain" style={{ width: '100%', height: '80%' }} accessibilityIgnoresInvertColors />
          <View style={{ position: 'absolute', top: insets.top + 12, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={22} color="#ffffff" />
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
