"use client";
import { useCallback } from "react";
import { api } from "./api";
import { useApp } from "./app";

export const BLOCK = "Neither of you can write to the other or add the other to a group. You still see each other in groups you share. They aren't told, and you can undo it here or in your settings.";

/** Who I blocked, and a way to change it. True when it worked. */
export function useBlocks() {
  const { access, refreshAccess, fail, toast } = useApp();
  const set = useCallback(async (id: string, name: string, on: boolean) => {
    try {
      await api.setBlock(id, on);
      await refreshAccess().catch(() => {});
      toast(on ? `You blocked ${name}` : `You unblocked ${name}`);
      return true;
    } catch (e) { fail(e); return false; }
  }, [refreshAccess, fail, toast]);
  return { ids: access.blocked, has: (id: string | null | undefined) => !!id && access.blocked.includes(id), set };
}
