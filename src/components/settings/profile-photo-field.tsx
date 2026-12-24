"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { removeProfilePhoto, saveProfilePhoto } from "@/app/actions/photo";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import { AutoSaveStatus } from "@/components/ui/use-auto-save";
import { emptySavedFormState, type SavedFormState } from "@/lib/form-state";
import { saveFailure } from "@/lib/save-failure";
import { cn } from "@/lib/utils";

/** The largest file the picker takes. The browser shrinks it before upload. */
export const MAX_PHOTO_FILE_BYTES = 10 * 1024 * 1024;
/** The square the browser sends; the server crops it again to 256px. */
const UPLOAD_EDGE = 512;
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.avif,.heic,.heif";

/**
 * Decodes the chosen file in the browser and redraws its centre square at
 * 512px as a JPEG. That keeps the upload to ~50-100 kB whatever the camera
 * produced (and under the Server Action body limit), lets a browser that can
 * read HEIC send it as JPEG, and drops the original's metadata before it
 * leaves the device. `createImageBitmap` applies the EXIF orientation. The
 * server takes only a JPEG, and still re-encodes it (`normalizeProfilePhoto`).
 */
async function shrinkForUpload(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const edge = Math.min(UPLOAD_EDGE, side);
    const canvas = document.createElement("canvas");
    canvas.width = edge;
    canvas.height = edge;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no 2d context");
    // A transparent PNG would turn black in a JPEG.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, edge, edge);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, edge, edge);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode failed"))), "image/jpeg", 0.9));
  } finally {
    bitmap.close();
  }
}

/**
 * Settings > Profile: the photo. The avatar and the button beside it open the
 * file picker, and a pick uploads at once, like every other setting
 * there (no Save). The new photo shows while it uploads. Remove appears only
 * when there is a photo.
 */
export function ProfilePhotoField({ version, initials }: { version: string | null; initials: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const statusId = useId();
  // The uploading photo, shown until the saved one's new version arrives:
  // it is tied to the version it was picked under, so a newer version hides it.
  const [picked, setPicked] = useState<{ url: string; over: string | null } | null>(null);
  const preview = picked && picked.over === version ? picked.url : null;
  const [state, setState] = useState<SavedFormState>(emptySavedFormState);
  // Not a transition: that would hold every page change until the upload ends.
  const [pending, setPending] = useState(false);

  // Free each preview's object URL once it is replaced or the row unmounts.
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);

  async function send(save: () => Promise<SavedFormState>) {
    setPending(true);
    let result: SavedFormState | null = null;
    try {
      result = await save();
    } catch (error) {
      // A redirect is not a failure: the page is already moving on.
      try { result = { message: saveFailure(error).message, savedAt: null }; } catch { /* leaving */ }
    }
    setPending(false);
    if (result) setState(result);
    return result;
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_PHOTO_FILE_BYTES) { setState({ message: "That photo is over 10 MB. Choose a smaller one.", savedAt: null }); return; }
    const result = await send(async () => {
      let upload: Blob;
      try {
        upload = await shrinkForUpload(file);
      } catch {
        return { message: "This browser can't open that photo. Try a JPG or PNG.", savedAt: null };
      }
      setPicked({ url: URL.createObjectURL(upload), over: version });
      const data = new FormData();
      data.set("photo", upload, "photo.jpg");
      return saveProfilePhoto(emptySavedFormState, data);
    });
    if (result?.message) setPicked(null);
  }

  const hasPhoto = Boolean(preview ?? version);

  return <div role="group" aria-labelledby={`${hintId}-label`} className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
    <span id={`${hintId}-label`} className="sr-only">Profile photo</span>
    <button
      type="button"
      onClick={() => inputRef.current?.click()}
      disabled={pending}
      aria-label={hasPhoto ? "Change profile photo" : `Add profile photo, ${initials}`}
      aria-describedby={`${hintId} ${statusId}`}
      className={cn("group relative size-20 shrink-0 rounded-full outline-none transition-[filter] focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] disabled:cursor-wait", pending && "opacity-70")}
    >
      <ProfileAvatar version={version} src={preview} initials={initials} className="size-full text-2xl" />
      <span aria-hidden="true" className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"><Camera className="size-6" /></span>
    </button>
    <div className="min-w-0 flex-1 basis-52">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={() => inputRef.current?.click()} aria-describedby={hintId} className="h-11 gap-2 sm:h-10"><Camera className="size-4" aria-hidden="true" />{hasPhoto ? "Change photo" : "Add photo"}</Button>
        {hasPhoto && <Button type="button" variant="ghost" disabled={pending} onClick={() => void send(removeProfilePhoto)} className="h-11 sm:h-10">Remove</Button>}
        {!(state.message && !pending) && <span id={statusId}><AutoSaveStatus state={state} pending={pending} queued={false} /></span>}
      </div>
      <p id={hintId} className="mt-1.5 text-[13px] leading-5 text-[var(--muted-foreground)]">JPG, PNG, WebP, GIF or HEIC, up to 10 MB. Only you see it.</p>
      {state.message && !pending && <p id={statusId} role="alert" className="mt-1 text-sm text-[var(--danger)]">{state.message}</p>}
    </div>
    <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ""; }} />
  </div>;
}
