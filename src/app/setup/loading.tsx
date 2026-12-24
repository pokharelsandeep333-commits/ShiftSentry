import { SetupFrame } from "@/components/setup/frame";
import { StageGround } from "@/components/setup/stage";

export default function SetupLoading() {
  return <SetupFrame stage={<StageGround />}><p role="status" className="sr-only">Loading your setup</p></SetupFrame>;
}
