/** The viewer's photo URL for a version from `getProfilePhotoVersion`. */
export const photoSrc = (version: string) => `/profile-photo?v=${encodeURIComponent(version)}`;
