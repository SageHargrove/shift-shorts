/** Phones and tablets have their own volume buttons and no keys, and iPhones ignore a page that tries to change the sound. */
export const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches
