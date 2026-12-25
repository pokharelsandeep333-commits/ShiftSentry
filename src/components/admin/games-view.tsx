import Link from "next/link";
import { Crown, Gamepad2 } from "lucide-react";
import { formatDistanceStrict } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { PlayerAvatar } from "@/components/game/player-avatar";
import { ModerationButton } from "@/components/admin/moderation-button";
import type { ModerationRoom } from "@/lib/admin-games";
import styles from "./admin.module.css";

const PHASE: Record<string, string> = { DEALING: "Dealing", CLUES: "Clues", DISCUSSION: "Talking", VOTING: "Voting", GUESSING: "Final guess", REVEAL: "Reveal", ENDED: "Between rounds" };

function phaseOf(room: ModerationRoom) {
  if (room.status === "LOBBY") return { label: "In lobby", variant: "muted" as const };
  return { label: room.roundStatus ? PHASE[room.roundStatus] ?? room.roundStatus : "Playing", variant: "default" as const };
}

/**
 * Live Imposter rooms for moderation, each a ticket: the room on the stub, its
 * players beside it. Names and seats only: nothing from inside a round is
 * loaded. Each seat links to its account, so an admin can go from an abusive
 * name to disabling the account behind it.
 */
export function GamesView({ rooms, now }: { rooms: ModerationRoom[]; now: Date }) {
  return <div className={styles.page}>
    <PageHeader title="Games" description="Live Imposter rooms. Reset a name or remove a player who breaks the Terms' acceptable-use rules, or end a room. Every action is in the audit log." />

    {rooms.length ? <ul className={styles.stack}>
      {rooms.map((room) => {
        const phase = phaseOf(room);
        return <li key={room.id} className={styles.ticket}>
          <div className={styles.stub}>
            <Badge variant={phase.variant}>{phase.label}</Badge>
            <h2 aria-label={`Room ${room.code.split("").join(" ")}`} className={styles.code}>{room.code}</h2>
            <p className={styles.small}>{room.seats.length} player{room.seats.length === 1 ? "" : "s"}<br />Started {formatDistanceStrict(room.createdAt, now, { addSuffix: true })}</p>
            <div className="mt-auto pt-2"><ModerationButton kind="end" roomId={room.id} code={room.code} label="End room" question={`End room ${room.code}?`} detail="It ends for everyone in it, and any round in play is closed. It can't be reopened." /></div>
          </div>

          <ul className="min-w-0 self-center">
            {room.seats.map((seat) => <li key={seat.userId} className={styles.seat}>
              <PlayerAvatar userId={seat.userId} name={seat.name} present={seat.present} />
              <span className={styles.seatName}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[0.9375rem] font-semibold">{seat.name}</span>
                  {seat.userId === room.hostId && <Crown className="size-3.5 shrink-0 text-[var(--primary)]" aria-label="Host" />}
                </span>
                {seat.email ? <Link href={`/admin/users/${seat.userId}`} className="block truncate rounded text-[0.8125rem] text-[var(--muted-foreground)] outline-none transition-colors hover:text-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--primary)]">{seat.email}</Link> : <span className={`${styles.small} block`}>Deleted account</span>}
              </span>
              <span className="ml-auto flex shrink-0 items-center">
                <ModerationButton kind="reset" roomId={room.id} code={room.code} userId={seat.userId} label="Reset name" question={`Reset "${seat.name}"?`} detail="Their name in this room becomes Player N. They can rename again; disable the account if it keeps happening." />
                <ModerationButton kind="remove" roomId={room.id} code={room.code} userId={seat.userId} label="Remove" question={`Remove ${seat.name} from ${room.code}?`} detail={seat.userId === room.hostId ? "They leave the room and the host role passes to another player. Their turn and votes are settled so the round can go on." : "They leave the room. Their turn and votes are settled so the round can go on. They could rejoin with the code."} />
              </span>
            </li>)}
          </ul>
        </li>;
      })}
    </ul> : <div className={`${styles.card} ${styles.empty}`}><span aria-hidden="true" className={styles.icon}><Gamepad2 /></span>No live rooms right now.</div>}
  </div>;
}
