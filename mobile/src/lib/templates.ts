import type { ImageSourcePropType } from 'react-native';

import { coverSource, type Branding } from './branding';

/**
 * Stock photographs that stand in wherever the office has not added a picture of its own, so a
 * screen is never bare. They ship inside the app. A real photograph always wins: add one on the
 * website (a unit's or project's "Add photo", or Settings → App appearance).
 *
 * The photographs are from Unsplash, free to use under the Unsplash licence: Bonnie Meisels
 * (shopfront), Aleksi Tappura (office), Luke Chesser (interior), Philipp Henzler (skyline),
 * Patrik Göthe (atrium), Sarah Holmes (tower).
 */
const TEMPLATES: ImageSourcePropType[] = [
  require('../../assets/templates/shopfront.jpg'),
  require('../../assets/templates/office.jpg'),
  require('../../assets/templates/interior.jpg'),
  require('../../assets/templates/skyline.jpg'),
  require('../../assets/templates/atrium.jpg'),
  require('../../assets/templates/tower.jpg'),
];

/** The stock photograph for the sign-in screen and for anyone who is not looking at one unit. */
const GENERAL = TEMPLATES[3];

/** A stock photograph for a unit: always the same one for the same unit, and varied between units. */
export const templateFor = (unitId: number) => TEMPLATES[Math.abs(Math.trunc(unitId) || 0) % TEMPLATES.length];

/** The picture across the top of the app: the office's own if it has added one, else a stock one. */
export const appPicture = (branding: Branding | null): ImageSourcePropType => coverSource(branding) ?? GENERAL;
