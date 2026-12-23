"use client";
import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Button, Dialog, Field, Switch, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { useStore } from "@/lib/chat/store";
import { db } from "@/lib/db";
import { explain } from "@/lib/errors";
import { shrink, upload } from "@/lib/images";
import type { Conversation } from "@/lib/types";
import { GroupFace } from "./bits";
import { PeoplePicker } from "./people-picker";

type Picture = { blob: Blob; url: string };

/** Creates a group, or edits `group`. */
export function GroupDialog({ open, onClose, group, onDone }: { open: boolean; onClose: () => void; group?: Conversation; onDone?: (id: string) => void }) {
  return <Dialog open={open} onClose={onClose} title={group ? "Edit group" : "New group"}><Form {...{ onClose, group, onDone }} /></Dialog>;
}

function Form({ group, onClose, onDone }: { group?: Conversation; onClose: () => void; onDone?: (id: string) => void }) {
  const { community, toast } = useApp();
  const store = useStore();
  const [name, setName] = useState(group?.name ?? "");
  const [description, setDescription] = useState(group?.description ?? "");
  const [invite, setInvite] = useState(group?.members_can_invite ?? false);
  const [people, setPeople] = useState<string[]>([]);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [cleared, setCleared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unnamed, setUnnamed] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const url = picture?.url;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const blob = await shrink(f);
      setPicture({ blob, url: URL.createObjectURL(blob) });
      setCleared(false);
    } catch { toast("That picture can't be used. Choose a PNG, JPEG, WebP, GIF or AVIF up to 15 MB.", "bad"); }
  };
  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setUnnamed(true);
    setBusy(true);
    setError(null);
    try {
      if (group) {
        const old = group.image_path;
        const image_path = picture ? await upload("group-images", group.id, picture.blob) : cleared ? null : old;
        await api.updateGroup(group.id, { name: trimmed, description, image_path, members_can_invite: invite });
        if (old && old !== image_path) void db().storage.from("group-images").remove([old]);
        void store.refresh();
      } else {
        const id = await api.createGroup(trimmed, description, people);
        // the group's folder only exists once the group does
        if (picture) {
          try {
            await api.updateGroup(id, { name: trimmed, description, members_can_invite: false, image_path: await upload("group-images", id, picture.blob) });
          } catch { toast("The group is ready, but its picture didn't upload. You can add it from the details.", "bad"); }
        }
        void store.refresh();
        onDone?.(id);
      }
      onClose();
    } catch (e) { setError(explain(e)); setBusy(false); }
  };

  const shownUrl = picture ? picture.url : cleared ? null : undefined;
  const hasPicture = !!picture || (!!group?.image_path && !cleared);
  return (
    <form className="grid gap-5 pt-2" onSubmit={(e) => { e.preventDefault(); if (!busy) void save(); }}>
      <div className="flex items-center gap-5 px-3">
        {group || picture ? <GroupFace c={group ?? { image_path: null, member_ids: people }} size={72} preview={shownUrl} />
          : <span aria-hidden className="grid size-[72px] rounded-full bg-press place-items-center text-accent"><ImagePlus className="size-6" /></span>}
        <div className="flex flex-wrap gap-2">
          <Button look="quiet" size="sm" className="w-auto!" onClick={() => file.current?.click()}>{hasPicture ? "Change picture" : "Add a picture"}</Button>
          {hasPicture && <Button look="bare" size="sm" className="w-auto!" onClick={() => { setPicture(null); setCleared(true); }}>Remove</Button>}
        </div>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" className="sr-only" tabIndex={-1} aria-label="Group picture"
          onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <Field label="Name" value={name} onChange={(e) => { setName(e.target.value); setUnnamed(false); }} maxLength={60} error={unnamed ? "Give the group a name." : null} data-autofocus autoComplete="off" />
      <TextArea label="Description, optional" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={280} rows={2} />
      {group ? <div className="px-5"><Switch checked={invite} onChange={setInvite} label="Members can add people" hint="Otherwise only the owner and admins can" /></div>
        : <PeoplePicker chosen={people} onChange={setPeople} room={(community?.max_group_size ?? 50) - 1} />}
      {error && <p role="alert" className="px-5 text-sm text-bad">{error}</p>}
      <Button type="submit" className="w-full" busy={busy}>{group ? "Save" : "Create group"}</Button>
    </form>
  );
}
