import "server-only";
import { cache } from "react";
import { listHomeSlides } from "@repo/api-client/server";
import { publicClient } from "@/lib/api/public";

const SLIDES_TTL = 60;

/** Active landing-page slides, in the admin's order. */
export const getHomeSlides = cache(async () => {
  const { data, response } = await listHomeSlides({
    client: publicClient(SLIDES_TTL),
  });
  if (!response) throw new Error("list slides: API unreachable");
  if (!data) throw new Error(`list slides: API responded ${response.status}`);
  return data.data;
});
