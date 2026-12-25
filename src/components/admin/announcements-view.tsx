import { MegaphoneOff } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { AnnouncementForm, ClearAnnouncement } from "@/components/admin/announcement-form";
import { Notice } from "@/components/admin/notice";
import type { Display } from "@/lib/display-preferences";
import styles from "./admin.module.css";

export type AnnouncementRow = { id: string; message: string; tone: string; createdAt: Date; clearedAt: Date | null; author: string | null };

/** Post, replace or clear the site banner, and see what was posted before. `/admin/announcements` loads it. */
export function AnnouncementsView({ live, history, timeZone, display }: { live: AnnouncementRow | null; history: AnnouncementRow[]; timeZone: string; display: Display }) {
  const when = (date: Date) => display.stamp(date, timeZone, "MMM d, h:mm a");

  return <div className={styles.page}>
    <PageHeader title="Announcements" description="A short notice at the top of every signed-in page, for planned maintenance or a known problem. One at a time." />

    <div className={styles.stack}>
      <section aria-labelledby="live-title" className={styles.card}>
        {live ? <>
          <div className={`${styles.head} mb-4`}>
            <div className="min-w-0">
              <h2 id="live-title" className={`${styles.title} flex items-center gap-2.5`}>Live now <Badge variant="success">Showing</Badge></h2>
              <p className={`${styles.small} mt-0.5 wrap-anywhere`}>Posted {when(live.createdAt)}{live.author && ` by ${live.author}`}</p>
            </div>
            <ClearAnnouncement />
          </div>
          <Notice message={live.message} tone={live.tone} />
        </> : <div className="flex items-center gap-3.5"><span aria-hidden="true" className={styles.icon}><MegaphoneOff /></span><div><h2 id="live-title" className={styles.title}>Nothing is showing</h2><p className={styles.sub}>Users see no notice right now.</p></div></div>}
      </section>

      <AnnouncementForm hasLive={Boolean(live)} />

      <section aria-labelledby="earlier-title" className={styles.card}>
        <h2 id="earlier-title" className={styles.title}>Earlier announcements</h2>
        {history.length ? <ol className={styles.plain}>
          {history.map((row) => <li key={row.id} className={`${styles.note} flex-wrap`}>
            <div className="min-w-0 flex-1 basis-72">
              <p className="whitespace-pre-line break-words text-sm leading-6">{row.message}</p>
              <p className={`${styles.small} mt-1 wrap-anywhere`}>{when(row.createdAt)}{row.clearedAt && ` to ${when(row.clearedAt)}`}{row.author && `, by ${row.author}`}</p>
            </div>
            <Badge variant={row.tone === "warning" ? "warning" : "default"}>{row.tone === "warning" ? "Warning" : "Information"}</Badge>
          </li>)}
        </ol> : <p className={`${styles.sub} mt-1`}>None yet.</p>}
      </section>
    </div>
  </div>;
}
