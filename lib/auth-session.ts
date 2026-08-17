import { cookies } from "next/headers";

const ACCESS_TOKEN_COOKIE = "bdo_nw_access_token";
const REFRESH_TOKEN_COOKIE = "bdo_nw_refresh_token";
const USERNAME_COOKIE = "bdo_nw_username";
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

function cookieOptions(maxAge?: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    ...(maxAge == null ? {} : { maxAge }),
  };
}

export type AppSession = {
  accessToken: string;
  username: string;
};

export type RefreshSession = {
  refreshToken: string;
  username: string;
};

export async function getAppSession(): Promise<AppSession | null> {
  const store = await cookies();
  const accessToken = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const username = store.get(USERNAME_COOKIE)?.value;
  return accessToken && username ? { accessToken, username } : null;
}

export async function getRefreshSession(): Promise<RefreshSession | null> {
  const store = await cookies();
  const refreshToken = store.get(REFRESH_TOKEN_COOKIE)?.value;
  const username = store.get(USERNAME_COOKIE)?.value;
  return refreshToken && username ? { refreshToken, username } : null;
}

export async function setAppSession(
  accessToken: string,
  refreshToken: string,
  username: string,
  expiresIn: number,
) {
  const store = await cookies();
  const lifetime = Number.isFinite(expiresIn) ? Math.floor(expiresIn) : 0;
  const accessMaxAge = Math.max(1, Math.min(lifetime > 60 ? lifetime - 30 : lifetime, 7 * 24 * 60 * 60));
  store.set(ACCESS_TOKEN_COOKIE, accessToken, cookieOptions(accessMaxAge));
  store.set(REFRESH_TOKEN_COOKIE, refreshToken, cookieOptions(REFRESH_COOKIE_MAX_AGE));
  store.set(USERNAME_COOKIE, username, cookieOptions(REFRESH_COOKIE_MAX_AGE));
}

export async function clearAppSession() {
  const store = await cookies();
  store.set(ACCESS_TOKEN_COOKIE, "", cookieOptions(0));
  store.set(REFRESH_TOKEN_COOKIE, "", cookieOptions(0));
  store.set(USERNAME_COOKIE, "", cookieOptions(0));
}
