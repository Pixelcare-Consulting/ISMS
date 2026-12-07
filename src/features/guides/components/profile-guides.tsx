"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { DeleteConfirmDialog } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteGuideAction } from "@/features/guides/actions/guide.actions";
import { GUIDE_VIDEO_ACCEPT } from "@/features/guides/constants";
import type { GuideDto } from "@/features/guides/services/guide.service";
import { SettingsSection } from "@/features/settings/components/settings-section";

interface ProfileGuidesProps {
  guides: GuideDto[];
  canManage: boolean;
}

export function ProfileGuides({ guides, canManage }: ProfileGuidesProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<GuideDto | null>(null);
  const [deleting, setDeleting] = useState<GuideDto | null>(null);
  const [playing, setPlaying] = useState<GuideDto | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"video" | "link">("video");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pending, startTransition] = useTransition();

  function openCreate() {
    setEditing(null);
    setTitle("");
    setKind("video");
    setUrl("");
    setFile(null);
    setOpen(true);
  }

  function openEdit(guide: GuideDto) {
    setEditing(guide);
    setTitle(guide.title);
    setKind(guide.kind);
    setUrl(guide.url ?? "");
    setFile(null);
    setOpen(true);
  }

  function save() {
    const body = new FormData();
    if (editing) body.set("id", editing.id);
    body.set("title", title);
    body.set("kind", kind);
    body.set("url", url);
    if (kind === "video" && file) body.set("file", file);

    startTransition(async () => {
      const response = await fetch("/api/guides", { method: "POST", body });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        toast.error(result?.error ?? "Could not save guide");
        return;
      }
      toast.success(editing ? "Guide updated" : "Guide added");
      setOpen(false);
      router.refresh();
    });
  }

  function confirmDelete() {
    if (!deleting) return;
    startTransition(async () => {
      const result = await deleteGuideAction(deleting.id);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Guide deleted");
      setDeleting(null);
      router.refresh();
    });
  }

  return (
    <SettingsSection title="Guides" description="Videos and links for how to use Finden.">
      {canManage ? (
        <div className="mb-4 flex justify-end">
          <Button type="button" size="sm" onClick={openCreate}>
            Add guide
          </Button>
        </div>
      ) : null}

      {guides.length === 0 ? (
        <p className="text-sm text-muted-foreground">No guides yet.</p>
      ) : (
        <ul className="divide-y">
          {guides.map((guide) => (
            <li key={guide.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium">{guide.title}</p>
                <p className="text-sm text-muted-foreground">{guide.kind === "video" ? "Video" : "Link"}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {canManage ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => openEdit(guide)}>
                    Edit
                  </Button>
                ) : null}
                {canManage ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => setDeleting(guide)}>
                    Delete
                  </Button>
                ) : null}
                {guide.kind === "video" ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => setPlaying(guide)}>
                    Open
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" asChild>
                    <a href={guide.url ?? "#"} target="_blank" rel="noopener noreferrer">
                      Open
                    </a>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit guide" : "Add guide"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="guide-title">Title</Label>
              <Input id="guide-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="guide-kind">Type</Label>
              <select
                id="guide-kind"
                className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                value={kind}
                onChange={(event) => {
                  const next = event.target.value === "link" ? "link" : "video";
                  setKind(next);
                  if (next === "link") setFile(null);
                }}
              >
                <option value="video">Video</option>
                <option value="link">Link</option>
              </select>
            </div>
            {kind === "video" ? (
              <div className="space-y-2">
                <Label htmlFor="guide-file">Video</Label>
                <Input
                  id="guide-file"
                  type="file"
                  accept={GUIDE_VIDEO_ACCEPT}
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                <p className="text-xs text-muted-foreground">
                  MP4 or WebM, up to 100 MB.
                  {editing?.kind === "video" ? " Leave this empty to keep the current video." : ""}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="guide-url">Link</Label>
                <Input
                  id="guide-url"
                  type="url"
                  value={url}
                  placeholder="https://"
                  onChange={(event) => setUrl(event.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" onClick={save} disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(playing)}
        onOpenChange={(next) => {
          if (!next) setPlaying(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{playing?.title ?? "Guide"}</DialogTitle>
          </DialogHeader>
          {playing ? (
            <video
              key={playing.id}
              src={`/api/guides/${playing.id}`}
              controls
              autoPlay
              playsInline
              className="w-full max-h-[70vh] rounded-md bg-black"
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
        title="Delete guide?"
        description={
          deleting
            ? `Remove “${deleting.title}”? This cannot be undone.`
            : "Remove this guide? This cannot be undone."
        }
        onConfirm={confirmDelete}
        pending={pending}
      />
    </SettingsSection>
  );
}
