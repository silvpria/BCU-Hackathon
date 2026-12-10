import type { Metadata } from "next";
import { ReplayTool } from "@/components/ReplayTool";

export const metadata: Metadata = { title: "Replay & reports · Care Home Monitor" };

export default function ReplayPage() {
  return <ReplayTool />;
}
