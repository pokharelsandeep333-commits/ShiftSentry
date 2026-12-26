import { KeyRound, MessageSquare, Scale, Vote, type LucideIcon } from "lucide-react";
import { MIN_PLAYERS_TO_START } from "@/lib/game";

/** The start page's fixed words, shared with its loading skeleton so both take the same room. */
export const GAME_INTRO = `A word game for ${MIN_PLAYERS_TO_START} or more. Everyone shares a secret word except one player, and the rest have to work out who.`;

export const HOW_IT_WORKS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: KeyRound, title: "Get the word", body: "Everyone in the room gets the same secret word. One player, the imposter, doesn't." },
  { icon: MessageSquare, title: "Give a clue", body: "Take turns giving a one-word clue. Say too little and you look suspicious; say too much and you hand it to the imposter." },
  { icon: Vote, title: "Vote", body: "Everyone votes. The imposter wins by surviving the vote, or by naming the word after being caught." },
  { icon: Scale, title: "Ties", body: "If the vote ties, nobody goes out. One more clue each, then vote again. Twice at most, then the imposter takes it." },
];
