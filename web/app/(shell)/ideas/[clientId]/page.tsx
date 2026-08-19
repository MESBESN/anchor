import { IdeaDetail } from "@/components/ideas/IdeaDetail";

export const metadata = { title: "Idea — Anchor" };

export default function IdeaPage({ params }: { params: { clientId: string } }) {
  return <IdeaDetail clientId={params.clientId} />;
}
