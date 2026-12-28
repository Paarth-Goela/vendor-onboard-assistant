"use client";
import { useSyncExternalStore } from "react";

/** This site's address, for links we show. Empty on the server, filled in the browser, with no mismatch. */
export function useOrigin(): string {
  return useSyncExternalStore(
    () => () => {},
    () => location.origin,
    () => "",
  );
}
