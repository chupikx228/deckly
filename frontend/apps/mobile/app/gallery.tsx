import { GalleryScreen } from '@/screens/gallery';
import { Screen } from '@/shared/ui';

export default function GalleryRoute() {
  return (
    <Screen scrollable>
      <GalleryScreen />
    </Screen>
  );
}
