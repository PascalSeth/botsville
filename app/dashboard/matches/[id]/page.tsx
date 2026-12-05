"use client";
import { use } from "react";
import MatchStatsWorkspace from "./MatchStatsWorkspace";
export default function MatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <MatchStatsWorkspace matchId={id} />;
}
