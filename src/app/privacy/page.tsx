import { notFound } from "next/navigation";
import { LegalDocumentContent } from "@/components/legal-document";
import { LegalReading } from "@/components/site/legal-reading";
import { CURRENT_LEGAL_DOCUMENTS, legalDocuments } from "@/lib/legal-documents";
import { getPublicDesign } from "@/lib/public-design";
import { publicMetadata } from "@/lib/public-metadata";

export const metadata = publicMetadata("Privacy Policy | ShiftSentry", CURRENT_LEGAL_DOCUMENTS.privacy.description, "/privacy");

export default async function Page({ searchParams }: { searchParams: Promise<{ version?: string }> }) {
  const documents = legalDocuments((await searchParams).version);
  if (!documents) notFound();
  if (await getPublicDesign() === "new") return <LegalReading documents={documents} kind="privacy" />;
  return <LegalDocumentContent documents={documents} kind="privacy" />;
}
