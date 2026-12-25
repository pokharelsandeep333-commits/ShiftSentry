"use client";

import { useActionState, useEffect } from "react";
import type { StaticImageData } from "next/image";
import { setPublicDesign } from "@/app/actions/admin";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { useToast } from "@/components/ui/toast-provider";
import { useActionForm } from "@/components/ui/use-action-form";
import { emptySavedFormState, type SavedFormState } from "@/lib/form-state";
import type { PublicDesign } from "@/lib/public-design-memory";
import { keepForm } from "@/lib/save-failure";
import currentPicture from "./design-current.webp";
import newPicture from "./design-new.webp";
import styles from "./admin.module.css";

/** The pictures are each design's landing page, 1280 by 800, in the light theme. */
const DESIGNS: { value: PublicDesign; name: string; detail: string; picture: StaticImageData }[] = [
  { value: "new", name: "New design", detail: "The December 2026 redesign. Visitors get this one unless you choose the other.", picture: newPicture },
  { value: "current", name: "Previous design", detail: "The public pages as they were before the redesign.", picture: currentPicture },
];

const save = keepForm<SavedFormState>(setPublicDesign, ({ message }) => ({ message, savedAt: null }));

/** Which design every visitor sees on the public pages. `/admin/design` loads it. */
export function DesignView({ live }: { live: PublicDesign }) {
  const [state, dispatch] = useActionState(save, emptySavedFormState);
  const onSubmit = useActionForm(dispatch);
  const { toast } = useToast();
  useEffect(() => {
    if (state.savedAt) toast("Public site design changed");
  }, [state.savedAt, toast]);

  return <div className={styles.page}>
    <PageHeader title="Site design" description="The landing page, sign-in, legal pages, guides, About and the account email pages change together. Visitors see your choice the next time they open one." />
    <form action={dispatch} onSubmit={onSubmit}>
      <ul className={styles.designs}>
        {DESIGNS.map(({ value, name, detail, picture }) => <li key={value} data-design={value} data-live={value === live ? "" : undefined} className={styles.design}>
          {/* eslint-disable-next-line @next/next/no-img-element -- already the size it is shown at, in a small format */}
          <img src={picture.src} width={picture.width} height={picture.height} alt={`The landing page in the ${name.toLowerCase()}`} />
          <div>
            <h2 className={styles.title}>{name}</h2>
            <p className={`${styles.sub} mt-1`}>{detail}</p>
          </div>
          <div className={styles.choice}>
            {value === live ? <Badge variant="success">Live now</Badge>
              : <SubmitButton name="design" value={value} variant="outline" label="Use this design" pendingLabel="Switching…" />}
          </div>
        </li>)}
      </ul>
      {state.message && <p role="alert" className={`${styles.problem} mt-5`}>{state.message}</p>}
    </form>
  </div>;
}
