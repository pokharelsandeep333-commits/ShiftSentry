/**
 * Added to the session cookies wherever they are written: the proxy, the server,
 * the two sign-in routes and the browser. In production they travel over HTTPS
 * only. Development runs on plain http.
 */
export const SESSION_COOKIE = { secure: process.env.NODE_ENV === "production" };
