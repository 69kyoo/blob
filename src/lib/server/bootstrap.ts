import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { ACCESS, PUBLISHABLE_KEY, SUPABASE_URL } from "./session";
import type { Access, CommunitySettings, Profile, Settings } from "../types";

export type Bootstrap = { me: Profile; settings: Settings; access: Access; community: CommunitySettings | null };

/** Everything the first paint needs, read as the signed-in member. null when nobody is signed in. */
export const getBootstrap = cache(async (): Promise<Bootstrap | null> => {
  const token = (await cookies()).get(ACCESS)?.value;
  if (!token) return null;
  const db = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { accessToken: async () => token });
  const [access, settings, community] = await Promise.all([
    db.rpc("my_access"),
    db.from("user_settings").select("*").maybeSingle(),
    db.from("community_settings").select("*").maybeSingle(),
  ]);
  if (access.error) {
    if (access.status === 401) return null;
    throw new Error("Supabase could not be reached: " + access.error.message);
  }
  if (!settings.data) return null;
  const me = await db.from("profiles").select("*").eq("id", settings.data.user_id).maybeSingle();
  if (!me.data) return null;
  return { me: me.data, settings: settings.data, access: access.data, community: community.data };
});
